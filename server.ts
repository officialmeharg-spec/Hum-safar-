import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load public Firebase web config strictly for projectId token verification (no IAM needed).
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'))
  : {};

const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId || undefined });
const adminAuth = getAuth(firebaseAdminApp);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    frameguard: false,
  })
);

// Preserve raw body for webhook HMAC verification
app.use(
  express.json({
    limit: '1mb',
    verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: false }));

// API Rate Limiting
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});

const paymentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Payment endpoint rate limit reached.' },
});

app.use('/api', apiLimiter);

// --- Server-Side In-Memory State (Authoritative Real-Time Coordination) ---
interface RoomSeat {
  index: number;
  uid: string | null;
  name: string;
  photoURL: string;
  muted: boolean;
  role: 'host' | 'cohost' | 'speaker';
}

interface RoomPkState {
  active: boolean;
  opponentName: string;
  hostScore: number;
  opponentScore: number;
  endsAt: number;
}

interface ActiveRoomState {
  roomId: string;
  hostId: string;
  title: string;
  hostPhoto: string;
  roomMode: 'party' | 'live';
  roomType: 'public' | 'private';
  theme: 'royal' | 'velvet' | 'twilight' | 'rose';
  maxSeats: number;
  passwordHash: string | null;
  moderators: Set<string>;
  mutedUsers: Set<string>;
  bannedUsers: Set<string>;
  lockedSeats: Set<number>;
  pkState: RoomPkState;
  participants: Map<
    string,
    {
      uid: string;
      name: string;
      photoURL: string;
      frame?: string;
      level?: number;
      isCoinSeller?: boolean;
      sellerLabel?: string;
    }
  >;
  seats: RoomSeat[];
}

const roomStates = new Map<string, ActiveRoomState>();
const roomPasswordHashes = new Map<string, string>();
const processedPaymentRefs = new Set<string>();

// Persisted server-side Coin Seller password hashes (never returned to clients)
const SELLER_AUTH_FILE = path.resolve(process.cwd(), 'data', 'seller-auth.json');
function loadSellerHashes(): Record<string, string> {
  try {
    if (fs.existsSync(SELLER_AUTH_FILE)) {
      return JSON.parse(fs.readFileSync(SELLER_AUTH_FILE, 'utf-8')) as Record<string, string>;
    }
  } catch {
    // ignore corrupt file
  }
  return {};
}
function saveSellerHashes(map: Record<string, string>) {
  try {
    fs.mkdirSync(path.dirname(SELLER_AUTH_FILE), { recursive: true });
    fs.writeFileSync(SELLER_AUTH_FILE, JSON.stringify(map, null, 2), 'utf-8');
  } catch {
    // ignore disk error
  }
}
const sellerPasswordHashes = new Map<string, string>(Object.entries(loadSellerHashes()));

// --- Password Hashing Helper ---
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 32);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

// --- Firebase ID Token Auth Middleware ---
interface AuthedRequest extends Request {
  user?: { uid: string; email?: string; emailVerified?: boolean; name?: string };
  rawBody?: Buffer;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
      name: decoded.name,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

// --- Integration Status (boolean flags only, never expose secrets) ---
function getIntegrationStatus() {
  return {
    jazzcash: Boolean(
      process.env.JAZZCASH_MERCHANT_ID &&
        process.env.JAZZCASH_PASSWORD &&
        process.env.JAZZCASH_INTEGRITY_SALT
    ),
    easypaisa: Boolean(process.env.EASYPAISA_STORE_ID && process.env.EASYPAISA_HASH_KEY),
    stripe: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET),
    agora: Boolean(process.env.AGORA_APP_ID && process.env.AGORA_APP_CERTIFICATE),
    livekit: Boolean(
      process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET
    ),
  };
}

// --- REST Routes ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'humsafar-server' });
});

app.get('/api/integrations/status', (_req, res) => {
  const status = getIntegrationStatus();
  res.json({
    payments: {
      jazzcash: {
        configured: status.jazzcash,
        requiredEnv: ['JAZZCASH_MERCHANT_ID', 'JAZZCASH_PASSWORD', 'JAZZCASH_INTEGRITY_SALT'],
      },
      easypaisa: {
        configured: status.easypaisa,
        requiredEnv: ['EASYPAISA_STORE_ID', 'EASYPAISA_HASH_KEY'],
      },
      stripe: {
        configured: status.stripe,
        requiredEnv: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
      },
    },
    rtc: {
      builtinWebRtc: true,
      agora: {
        configured: status.agora,
        requiredEnv: ['AGORA_APP_ID', 'AGORA_APP_CERTIFICATE'],
      },
      livekit: {
        configured: status.livekit,
        requiredEnv: ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'],
      },
    },
  });
});

// Room private password setup (scrypt hashed server-side)
const setRoomPwdSchema = z.object({
  roomId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  password: z.string().min(4).max(64),
});

app.post('/api/rooms/set-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = setRoomPwdSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid room ID or password (4–64 chars).' });
    return;
  }
  const hashed = hashPassword(parsed.data.password);
  roomPasswordHashes.set(parsed.data.roomId, hashed);
  const existing = roomStates.get(parsed.data.roomId);
  if (existing && existing.hostId === req.user!.uid) {
    existing.passwordHash = hashed;
  }
  res.json({ ok: true });
});

// Admin Panel secondary passcode check (SHA-256 timing-safe, authenticated)
const DEFAULT_ADMIN_CODE_SHA256 =
  '1ed2de3eee925127448e1b3ab0f38eff2a19104d804e41037799eeccf85599f6'; // sha256('alig0014')
const verifyAdminCodeSchema = z.object({
  code: z.string().min(1).max(64),
});

app.post('/api/admin/verify-code', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = verifyAdminCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Access code is required.' });
    return;
  }
  const envCode = process.env.ADMIN_PANEL_CODE;
  const expectedHex = envCode
    ? crypto.createHash('sha256').update(envCode.trim().toLowerCase()).digest('hex')
    : DEFAULT_ADMIN_CODE_SHA256;
  const providedHex = crypto
    .createHash('sha256')
    .update(parsed.data.code.trim().toLowerCase())
    .digest('hex');
  const match =
    expectedHex.length === providedHex.length &&
    crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(providedHex, 'hex'));
  if (!match) {
    res.status(403).json({ ok: false, error: 'Invalid admin access code.' });
    return;
  }
  const ownerEmail = (req.user?.email || '').toLowerCase();
  res.json({
    ok: true,
    isOwnerEmail:
      ownerEmail === 'officialmeharg@gmail.com' || ownerEmail === 'bilal.butt0002@gmail.com',
  });
});

// --- Secure Agency CNIC Verification Store (Never exposes raw CNIC numbers) ---
const AGENCY_CNIC_FILE = path.resolve(process.cwd(), 'data', 'agency-cnic.json');
interface StoredCnicRecord {
  uid: string;
  agencyId: string;
  cnicMasked: string;
  cnicLast4: string;
  cnicHash: string;
  status: 'pending' | 'verified' | 'rejected';
  submittedAt: number;
  verifiedAt?: number;
}
function loadCnicRecords(): Record<string, StoredCnicRecord> {
  try {
    if (fs.existsSync(AGENCY_CNIC_FILE)) {
      return JSON.parse(fs.readFileSync(AGENCY_CNIC_FILE, 'utf-8')) as Record<string, StoredCnicRecord>;
    }
  } catch {
    // ignore corrupt file
  }
  return {};
}
function saveCnicRecords(map: Record<string, StoredCnicRecord>) {
  try {
    fs.mkdirSync(path.dirname(AGENCY_CNIC_FILE), { recursive: true });
    fs.writeFileSync(AGENCY_CNIC_FILE, JSON.stringify(map, null, 2), 'utf-8');
  } catch {
    // ignore disk error
  }
}

const cnicSubmitSchema = z.object({
  agencyId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  cnic: z.string().min(13).max(20),
});

app.post('/api/agency/cnic/submit', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = cnicSubmitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Please provide a valid 13-digit CNIC number.' });
    return;
  }
  const digits = parsed.data.cnic.replace(/\D/g, '');
  if (digits.length !== 13) {
    res.status(400).json({ ok: false, error: 'CNIC must contain exactly 13 digits (XXXXX-XXXXXXX-X).' });
    return;
  }
  const last4 = digits.slice(-4);
  const cnicMasked = `*****-****${digits.slice(9, 12)}-${digits.slice(12)}`;
  const cnicHash = hashPassword(digits);
  const key = `${parsed.data.agencyId}_${req.user!.uid}`;
  const all = loadCnicRecords();
  all[key] = {
    uid: req.user!.uid,
    agencyId: parsed.data.agencyId,
    cnicMasked,
    cnicLast4: last4,
    cnicHash,
    status: 'pending',
    submittedAt: Date.now(),
  };
  saveCnicRecords(all);
  res.json({ ok: true, cnicMasked, cnicLast4: last4 });
});

app.get('/api/agency/cnic/records', requireAuth, (req: AuthedRequest, res: Response) => {
  const reqEmail = (req.user?.email || '').toLowerCase();
  const isOwner =
    reqEmail === 'officialmeharg@gmail.com' || reqEmail === 'bilal.butt0002@gmail.com';
  const all = loadCnicRecords();
  const rows = Object.entries(all)
    .filter(([, rec]) => isOwner || rec.uid === req.user!.uid)
    .map(([key, rec]) => ({
      key,
      uid: rec.uid,
      agencyId: rec.agencyId,
      cnicMasked: rec.cnicMasked,
      cnicLast4: rec.cnicLast4,
      status: rec.status,
      submittedAt: rec.submittedAt,
    }));
  res.json({ ok: true, records: rows });
});

// --- Media Upload Storage (Custom HD Gift Videos 60-day TTL & Profile/Banner Images) ---
const GIFT_VIDEOS_DIR = path.resolve(process.cwd(), 'data', 'gift-videos');
const MEDIA_IMAGES_DIR = path.resolve(process.cwd(), 'data', 'media-images');
const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

function cleanupExpiredGiftVideos() {
  try {
    if (!fs.existsSync(GIFT_VIDEOS_DIR)) return;
    const now = Date.now();
    for (const file of fs.readdirSync(GIFT_VIDEOS_DIR)) {
      const fullPath = path.join(GIFT_VIDEOS_DIR, file);
      const stat = fs.statSync(fullPath);
      if (now - stat.mtimeMs > SIXTY_DAYS_MS) {
        fs.unlinkSync(fullPath);
      }
    }
  } catch {
    // ignore cleanup errors
  }
}
cleanupExpiredGiftVideos();
setInterval(cleanupExpiredGiftVideos, 60 * 60 * 1000);

app.post(
  '/api/gifts/upload-video',
  requireAuth,
  express.raw({ type: ['video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream'], limit: '25mb' }),
  (req: AuthedRequest, res: Response) => {
    const buf = req.body as Buffer;
    if (!buf || !Buffer.isBuffer(buf) || buf.length < 1000) {
      res.status(400).json({ error: 'Please select a valid HD video file (MP4/WebM/MOV).' });
      return;
    }
    if (buf.length > 25 * 1024 * 1024) {
      res.status(413).json({ error: 'Video must be smaller than 25 MB (8–10 seconds).' });
      return;
    }
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const ext = contentType.includes('webm')
      ? 'webm'
      : contentType.includes('quicktime')
      ? 'mov'
      : 'mp4';
    const filename = `cgift_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
    fs.mkdirSync(GIFT_VIDEOS_DIR, { recursive: true });
    fs.writeFileSync(path.join(GIFT_VIDEOS_DIR, filename), buf);
    res.json({
      ok: true,
      videoUrl: `/api/gifts/video/${filename}`,
      expiresAtMs: Date.now() + SIXTY_DAYS_MS,
    });
  }
);

app.get('/api/gifts/video/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  if (!/^cgift_[a-zA-Z0-9_]+\.(mp4|webm|mov)$/.test(filename)) {
    res.status(400).end();
    return;
  }
  const filePath = path.join(GIFT_VIDEOS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  const stat = fs.statSync(filePath);
  if (Date.now() - stat.mtimeMs > SIXTY_DAYS_MS) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // ignore
    }
    res.status(410).end();
    return;
  }
  const mime = filename.endsWith('.webm')
    ? 'video/webm'
    : filename.endsWith('.mov')
    ? 'video/quicktime'
    : 'video/mp4';
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': mime,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, {
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Content-Type': mime,
  });
  fs.createReadStream(filePath).pipe(res);
});

app.post(
  '/api/media/upload-image',
  requireAuth,
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], limit: '5mb' }),
  (req: AuthedRequest, res: Response) => {
    const buf = req.body as Buffer;
    if (!buf || !Buffer.isBuffer(buf) || buf.length < 100) {
      res.status(400).json({ error: 'Please select a valid image file (JPG/PNG/WebP).' });
      return;
    }
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const ext = contentType.includes('png')
      ? 'png'
      : contentType.includes('webp')
      ? 'webp'
      : contentType.includes('gif')
      ? 'gif'
      : 'jpg';
    const filename = `img_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
    fs.mkdirSync(MEDIA_IMAGES_DIR, { recursive: true });
    fs.writeFileSync(path.join(MEDIA_IMAGES_DIR, filename), buf);
    res.json({ ok: true, imageUrl: `/api/media/image/${filename}` });
  }
);

app.get('/api/media/image/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  if (!/^img_[a-zA-Z0-9_]+\.(jpg|png|webp|gif)$/.test(filename)) {
    res.status(400).end();
    return;
  }
  const filePath = path.join(MEDIA_IMAGES_DIR, filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  const mime = filename.endsWith('.png')
    ? 'image/png'
    : filename.endsWith('.webp')
    ? 'image/webp'
    : filename.endsWith('.gif')
    ? 'image/gif'
    : 'image/jpeg';
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(filePath).pipe(res);
});

// Coin Seller Dashboard password endpoints (scrypt-hashed, per-user, timing-safe)
const sellerPasswordSchema = z.object({
  password: z.string().min(4).max(64),
  currentPassword: z.string().min(1).max(64).optional(),
});

app.get('/api/seller/password-status', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ hasPassword: sellerPasswordHashes.has(req.user!.uid) });
});

app.post('/api/seller/set-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = sellerPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Password must be 4–64 characters.' });
    return;
  }
  const uid = req.user!.uid;
  const existing = sellerPasswordHashes.get(uid);
  if (existing && (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, existing))) {
    res.status(403).json({ ok: false, error: 'Current seller password is incorrect.' });
    return;
  }
  sellerPasswordHashes.set(uid, hashPassword(parsed.data.password));
  saveSellerHashes(Object.fromEntries(sellerPasswordHashes.entries()));
  res.json({ ok: true, hasPassword: true });
});

app.post('/api/seller/verify-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = z.object({ password: z.string().min(1).max(64) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Password is required.' });
    return;
  }
  const stored = sellerPasswordHashes.get(req.user!.uid);
  if (!stored) {
    res.status(404).json({ ok: false, error: 'Please set your seller password first.' });
    return;
  }
  if (!verifyPassword(parsed.data.password, stored)) {
    res.status(403).json({ ok: false, error: 'Incorrect seller password.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/admin/seller/set-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = z
    .object({
      sellerUid: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
      password: z.string().min(4).max(64),
      adminCode: z.string().min(1).max(64).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Valid seller UID and password (4+ chars) are required.' });
    return;
  }
  const callerEmail = (req.user?.email || '').toLowerCase();
  const isOwnerEmail =
    callerEmail === 'officialmeharg@gmail.com' || callerEmail === 'bilal.butt0002@gmail.com';
  let codeMatches = false;
  if (parsed.data.adminCode) {
    const envCode = process.env.ADMIN_PANEL_CODE;
    const expectedHex = envCode
      ? crypto.createHash('sha256').update(envCode.trim().toLowerCase()).digest('hex')
      : DEFAULT_ADMIN_CODE_SHA256;
    const providedHex = crypto
      .createHash('sha256')
      .update(parsed.data.adminCode.trim().toLowerCase())
      .digest('hex');
    codeMatches =
      expectedHex.length === providedHex.length &&
      crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(providedHex, 'hex'));
  }
  if (!isOwnerEmail && !codeMatches) {
    res.status(403).json({ ok: false, error: 'Admin authorization required.' });
    return;
  }
  sellerPasswordHashes.set(parsed.data.sellerUid, hashPassword(parsed.data.password));
  saveSellerHashes(Object.fromEntries(sellerPasswordHashes.entries()));
  res.json({ ok: true });
});

// RTC configuration & token endpoint
const rtcTokenSchema = z.object({
  channelName: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  role: z.enum(['host', 'audience']).default('audience'),
});

app.post('/api/rtc/token', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = rtcTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid channel parameters.' });
    return;
  }
  const status = getIntegrationStatus();
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  res.json({
    provider: status.livekit ? 'livekit' : status.agora ? 'agora' : 'webrtc-p2p',
    channelName: parsed.data.channelName,
    uid: req.user!.uid,
    iceServers,
    externalSfuConfigured: status.livekit || status.agora,
  });
});

// Payment checkout creation — NEVER simulates payment success!
const checkoutSchema = z.object({
  provider: z.enum(['jazzcash', 'easypaisa', 'stripe']),
  packageId: z.string().min(1).max(128),
  amountUsd: z.number().positive().max(10000),
  currency: z.enum(['USD', 'PKR', 'AED', 'GBP', 'EUR', 'INR']),
  idempotencyKey: z.string().min(8).max(120),
});

app.post(
  '/api/payments/create-checkout',
  paymentLimiter,
  requireAuth,
  (req: AuthedRequest, res: Response) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid checkout payload.' });
      return;
    }

    const { provider, amountUsd, currency, idempotencyKey } = parsed.data;
    const status = getIntegrationStatus();

    if (provider === 'jazzcash' && !status.jazzcash) {
      res.status(503).json({
        error: 'GATEWAY_NOT_CONFIGURED',
        provider: 'jazzcash',
        message: 'JazzCash Merchant API credentials are not configured on the server.',
        missingEnv: ['JAZZCASH_MERCHANT_ID', 'JAZZCASH_PASSWORD', 'JAZZCASH_INTEGRITY_SALT'],
        referenceId: idempotencyKey,
      });
      return;
    }

    if (provider === 'easypaisa' && !status.easypaisa) {
      res.status(503).json({
        error: 'GATEWAY_NOT_CONFIGURED',
        provider: 'easypaisa',
        message: 'Easypaisa Merchant API credentials are not configured on the server.',
        missingEnv: ['EASYPAISA_STORE_ID', 'EASYPAISA_HASH_KEY'],
        referenceId: idempotencyKey,
      });
      return;
    }

    if (provider === 'stripe' && !status.stripe) {
      res.status(503).json({
        error: 'GATEWAY_NOT_CONFIGURED',
        provider: 'stripe',
        message: 'Stripe API credentials are not configured on the server.',
        missingEnv: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
        referenceId: idempotencyKey,
      });
      return;
    }

    // Build signed merchant payload when credentials are configured
    const txnRefNo = `HMS-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (provider === 'jazzcash') {
      const salt = process.env.JAZZCASH_INTEGRITY_SALT!;
      const amountPaisa = Math.round(amountUsd * 278 * 100);
      const rawHashStr = `${salt}&${amountPaisa}&${process.env.JAZZCASH_MERCHANT_ID}&${txnRefNo}`;
      const secureHash = crypto.createHmac('sha256', salt).update(rawHashStr).digest('hex').toUpperCase();
      const endpoint =
        process.env.JAZZCASH_SANDBOX === 'false'
          ? 'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/'
          : 'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/';
      res.json({
        provider: 'jazzcash',
        referenceId: txnRefNo,
        endpoint,
        fields: {
          pp_MerchantID: process.env.JAZZCASH_MERCHANT_ID,
          pp_Amount: String(amountPaisa),
          pp_TxnRefNo: txnRefNo,
          pp_TxnCurrency: 'PKR',
          pp_SecureHash: secureHash,
        },
        note: `Currency selected: ${currency}. Coins are credited only after verified webhook callback.`,
      });
      return;
    }

    if (provider === 'easypaisa') {
      const hashKey = process.env.EASYPAISA_HASH_KEY!;
      const signature = crypto
        .createHmac('sha256', hashKey)
        .update(`${process.env.EASYPAISA_STORE_ID}&${txnRefNo}&${amountUsd}`)
        .digest('hex');
      res.json({
        provider: 'easypaisa',
        referenceId: txnRefNo,
        signature,
        note: 'Submit to Easypaisa Merchant Checkout endpoint. Coins are credited only after verified webhook.',
      });
      return;
    }

    res.json({
      provider: 'stripe',
      referenceId: txnRefNo,
      note: 'Server credentials detected. Wire your Stripe Checkout Session redirect URL and webhook secret to finalize live charges.',
    });
  }
);

// Signed Webhook Verification Endpoints (idempotent, HMAC timing-safe)
app.post('/api/payments/jazzcash/callback', paymentLimiter, (req: AuthedRequest, res: Response) => {
  const salt = process.env.JAZZCASH_INTEGRITY_SALT;
  if (!salt) {
    res.status(503).json({ error: 'JazzCash webhook verification not configured.' });
    return;
  }
  const { pp_TxnRefNo, pp_ResponseCode, pp_Amount, pp_SecureHash } = req.body || {};
  if (!pp_TxnRefNo || !pp_SecureHash) {
    res.status(400).json({ error: 'Missing required callback fields.' });
    return;
  }
  const expected = crypto
    .createHmac('sha256', salt)
    .update(`${salt}&${pp_Amount || ''}&${pp_ResponseCode || ''}&${pp_TxnRefNo}`)
    .digest('hex')
    .toUpperCase();
  const provided = String(pp_SecureHash).toUpperCase();
  if (
    expected.length !== provided.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
  ) {
    res.status(403).json({ error: 'Invalid webhook signature.' });
    return;
  }
  if (processedPaymentRefs.has(String(pp_TxnRefNo))) {
    res.json({ ok: true, duplicate: true });
    return;
  }
  processedPaymentRefs.add(String(pp_TxnRefNo));
  res.json({
    ok: true,
    verified: pp_ResponseCode === '000',
    referenceId: String(pp_TxnRefNo),
    note: 'Verified signature logged. Attach Firebase Admin SDK on an upgraded project to settle Firestore wallets automatically.',
  });
});

app.post('/api/payments/easypaisa/callback', paymentLimiter, (req: AuthedRequest, res: Response) => {
  const hashKey = process.env.EASYPAISA_HASH_KEY;
  if (!hashKey) {
    res.status(503).json({ error: 'Easypaisa webhook verification not configured.' });
    return;
  }
  const { orderId, status, signature } = req.body || {};
  if (!orderId || !signature) {
    res.status(400).json({ error: 'Missing required callback fields.' });
    return;
  }
  const expected = crypto
    .createHmac('sha256', hashKey)
    .update(`${orderId}&${status || ''}`)
    .digest('hex');
  const provided = String(signature);
  if (
    expected.length !== provided.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
  ) {
    res.status(403).json({ error: 'Invalid webhook signature.' });
    return;
  }
  if (processedPaymentRefs.has(String(orderId))) {
    res.json({ ok: true, duplicate: true });
    return;
  }
  processedPaymentRefs.add(String(orderId));
  res.json({ ok: true, verified: status === 'PAID', referenceId: String(orderId) });
});

app.post('/api/payments/stripe/webhook', paymentLimiter, (req: AuthedRequest, res: Response) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    res.status(503).json({ error: 'Stripe webhook secret not configured.' });
    return;
  }
  const sigHeader = req.headers['stripe-signature'];
  if (!sigHeader || typeof sigHeader !== 'string' || !req.rawBody) {
    res.status(400).json({ error: 'Missing Stripe signature header.' });
    return;
  }
  const parts = Object.fromEntries(sigHeader.split(',').map((p) => p.split('=')));
  const timestamp = parts.t;
  const v1 = parts.v1;
  if (!timestamp || !v1) {
    res.status(400).json({ error: 'Malformed Stripe signature.' });
    return;
  }
  const payload = `${timestamp}.${req.rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  if (
    expected.length !== v1.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1))
  ) {
    res.status(403).json({ error: 'Invalid Stripe webhook signature.' });
    return;
  }
  res.json({ received: true });
});

// --- HTTP Server + Real-Time WebSocket Server ---
const httpServer = http.createServer(app);
const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

interface AuthedSocket extends WebSocket {
  uid?: string;
  displayName?: string;
  photoURL?: string;
  roomId?: string;
  isAlive?: boolean;
}

const userSockets = new Map<string, Set<AuthedSocket>>();

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendToUser(uid: string, payload: unknown) {
  const sockets = userSockets.get(uid);
  if (!sockets) return;
  for (const s of sockets) {
    sendJson(s, payload);
  }
}

function broadcastPresence() {
  const onlineUids = Array.from(userSockets.keys());
  const payload = { type: 'presence:snapshot', onlineUids };
  for (const client of wss.clients) {
    const authed = client as AuthedSocket;
    if (authed.uid) {
      sendJson(authed, payload);
    }
  }
}

function broadcastGlobal(payload: unknown) {
  for (const client of wss.clients) {
    const authed = client as AuthedSocket;
    if (authed.uid) {
      sendJson(authed, payload);
    }
  }
}

function serializeRoom(room: ActiveRoomState) {
  return {
    roomId: room.roomId,
    hostId: room.hostId,
    title: room.title,
    hostPhoto: room.hostPhoto,
    roomMode: room.roomMode,
    roomType: room.roomType,
    hasPassword: Boolean(room.passwordHash),
    theme: room.theme,
    maxSeats: room.maxSeats,
    participants: Array.from(room.participants.values()),
    viewerCount: room.participants.size,
    seats: room.seats,
    mutedUsers: Array.from(room.mutedUsers),
    moderators: Array.from(room.moderators),
    lockedSeats: Array.from(room.lockedSeats),
    pkState: room.pkState,
  };
}

function broadcastToRoom(roomId: string, payload: unknown, excludeUid?: string) {
  const room = roomStates.get(roomId);
  if (!room) return;
  for (const uid of room.participants.keys()) {
    if (excludeUid && uid === excludeUid) continue;
    sendToUser(uid, payload);
  }
}

function ensureRoom(
  roomId: string,
  hostId: string,
  hostName: string,
  hostPhoto: string,
  maxSeats = 12,
  roomMode: 'party' | 'live' = 'party',
  title = '',
  theme: 'royal' | 'velvet' | 'twilight' | 'rose' = 'velvet',
  roomType: 'public' | 'private' = 'public'
): ActiveRoomState {
  let state = roomStates.get(roomId);
  const clamped = Math.min(Math.max(maxSeats, 2), 14);
  if (!state) {
    const seats: RoomSeat[] = Array.from({ length: clamped }, (_, i) => ({
      index: i,
      uid: i === 0 ? hostId : null,
      name: i === 0 ? hostName : '',
      photoURL: i === 0 ? hostPhoto : '',
      muted: false,
      role: i === 0 ? 'host' : 'speaker',
    }));
    state = {
      roomId,
      hostId,
      title,
      hostPhoto,
      roomMode,
      roomType,
      theme,
      maxSeats: clamped,
      passwordHash: roomPasswordHashes.get(roomId) || null,
      moderators: new Set([hostId]),
      mutedUsers: new Set(),
      bannedUsers: new Set(),
      lockedSeats: new Set(),
      pkState: {
        active: false,
        opponentName: '',
        hostScore: 0,
        opponentScore: 0,
        endsAt: 0,
      },
      participants: new Map(),
      seats,
    };
    roomStates.set(roomId, state);
  }
  return state;
}

function resizeRoomSeats(room: ActiveRoomState, nextMaxSeats: number) {
  const clamped = Math.min(Math.max(nextMaxSeats, 2), 14);
  if (clamped > room.seats.length) {
    for (let i = room.seats.length; i < clamped; i++) {
      room.seats.push({
        index: i,
        uid: null,
        name: '',
        photoURL: '',
        muted: false,
        role: 'speaker',
      });
    }
  } else if (clamped < room.seats.length) {
    room.seats = room.seats.slice(0, clamped);
  }
  room.maxSeats = clamped;
}

function leaveRoom(ws: AuthedSocket) {
  if (!ws.roomId || !ws.uid) return;
  const room = roomStates.get(ws.roomId);
  if (room) {
    room.participants.delete(ws.uid);
    for (const seat of room.seats) {
      if (seat.uid === ws.uid && seat.role !== 'host') {
        seat.uid = null;
        seat.name = '';
        seat.photoURL = '';
        seat.muted = false;
      }
    }
    broadcastToRoom(room.roomId, {
      type: 'room:state',
      room: serializeRoom(room),
    });
    if (room.participants.size === 0) {
      roomStates.delete(ws.roomId);
    }
  }
  ws.roomId = undefined;
}

wss.on('connection', (socket) => {
  const ws = socket as AuthedSocket;
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', async (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const type = String(msg.type || '');

    // 1. Authenticate WebSocket via verified Firebase ID token
    if (type === 'auth') {
      const token = String(msg.token || '');
      if (!token) {
        sendJson(ws, { type: 'auth:error', error: 'Missing token.' });
        return;
      }
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        ws.uid = decoded.uid;
        ws.displayName = String(msg.displayName || decoded.name || 'Member').slice(0, 80);
        ws.photoURL = String(msg.photoURL || decoded.picture || '').slice(0, 600);
        if (!userSockets.has(ws.uid)) {
          userSockets.set(ws.uid, new Set());
        }
        userSockets.get(ws.uid)!.add(ws);
        sendJson(ws, { type: 'auth:ok', uid: ws.uid });
        broadcastPresence();
      } catch {
        sendJson(ws, { type: 'auth:error', error: 'Invalid Firebase ID token.' });
      }
      return;
    }

    // All subsequent events require authenticated socket
    if (!ws.uid) {
      sendJson(ws, { type: 'error', error: 'Authenticate first.' });
      return;
    }

    // 2. One-to-One WebRTC Call Signaling
    if (
      type === 'call:invite' ||
      type === 'call:accept' ||
      type === 'call:reject' ||
      type === 'call:end' ||
      type === 'webrtc:offer' ||
      type === 'webrtc:answer' ||
      type === 'webrtc:ice'
    ) {
      const targetUid = String(msg.toUid || '');
      if (!targetUid) return;
      sendToUser(targetUid, {
        ...msg,
        fromUid: ws.uid,
        fromName: ws.displayName,
        fromPhoto: ws.photoURL,
      });
      return;
    }

    // 3. Direct Chat Typing / Read / Notification Relay
    if (type === 'chat:typing' || type === 'chat:read' || type === 'notify:push') {
      const targetUid = String(msg.toUid || '');
      if (!targetUid) return;
      sendToUser(targetUid, {
        ...msg,
        fromUid: ws.uid,
        fromName: ws.displayName,
      });
      return;
    }

    // 4. Live Room Events
    if (type === 'room:join') {
      const roomId = String(msg.roomId || '').slice(0, 128);
      const hostId = String(msg.hostId || ws.uid).slice(0, 128);
      const hostName = String(msg.hostName || ws.displayName || 'Host').slice(0, 80);
      const hostPhoto = String(msg.hostPhoto || '').slice(0, 600);
      const maxSeats = Number(msg.maxSeats || 12);
      const roomMode: 'party' | 'live' = msg.roomMode === 'live' ? 'live' : 'party';
      const roomType: 'public' | 'private' = msg.roomType === 'private' ? 'private' : 'public';
      const rawTheme = String(msg.theme || 'velvet');
      const theme: 'royal' | 'velvet' | 'twilight' | 'rose' =
        rawTheme === 'royal' || rawTheme === 'twilight' || rawTheme === 'rose' ? rawTheme : 'velvet';
      const password = String(msg.password || '');
      const equippedFrame = String(msg.equippedFrame || '').slice(0, 60);
      const equippedEntry = String(msg.equippedEntry || '').slice(0, 60);
      const level = Math.min(100, Math.max(0, Math.floor(Number(msg.level || 0))));
      const title = String(msg.title || '').slice(0, 100);
      const isCoinSeller = Boolean(msg.isCoinSeller);
      const sellerLabel = String(msg.sellerLabel || 'COIN SELLER').slice(0, 32);

      if (!roomId) return;
      const room = ensureRoom(roomId, hostId, hostName, hostPhoto, maxSeats, roomMode, title, theme, roomType);

      if (room.bannedUsers.has(ws.uid)) {
        sendJson(ws, { type: 'room:error', error: 'You have been removed from this room.' });
        return;
      }

      if (room.passwordHash && ws.uid !== room.hostId && !room.moderators.has(ws.uid)) {
        if (!password || !verifyPassword(password, room.passwordHash)) {
          sendJson(ws, { type: 'room:error', error: 'ROOM_PASSWORD_REQUIRED' });
          return;
        }
      }

      if (ws.roomId && ws.roomId !== roomId) {
        leaveRoom(ws);
      }
      ws.roomId = roomId;
      room.participants.set(ws.uid, {
        uid: ws.uid,
        name: ws.displayName || 'Member',
        photoURL: ws.photoURL || '',
        frame: equippedFrame,
        level,
        isCoinSeller,
        sellerLabel: isCoinSeller ? sellerLabel : '',
      });
      broadcastToRoom(roomId, { type: 'room:state', room: serializeRoom(room) });
      if (equippedEntry) {
        broadcastToRoom(roomId, {
          type: 'room:entry',
          uid: ws.uid,
          name: ws.displayName || 'Member',
          entryId: equippedEntry,
          frameId: equippedFrame,
        });
      }
      return;
    }

    if (type === 'room:settings:update') {
      const room = ws.roomId ? roomStates.get(ws.roomId) : undefined;
      if (!room) return;
      const isMod = room.hostId === ws.uid || room.moderators.has(ws.uid);
      if (!isMod) return;
      if (typeof msg.maxSeats === 'number') {
        resizeRoomSeats(room, msg.maxSeats);
      }
      if (msg.roomMode === 'party' || msg.roomMode === 'live') {
        room.roomMode = msg.roomMode;
      }
      if (msg.roomType === 'public' || msg.roomType === 'private') {
        room.roomType = msg.roomType;
        if (msg.roomType === 'public') {
          room.passwordHash = null;
          roomPasswordHashes.delete(room.roomId);
        }
      }
      if (msg.theme === 'royal' || msg.theme === 'velvet' || msg.theme === 'twilight' || msg.theme === 'rose') {
        room.theme = msg.theme;
      }
      if (typeof msg.title === 'string' && msg.title.trim().length >= 2) {
        room.title = msg.title.trim().slice(0, 100);
      }
      if (typeof msg.hostPhoto === 'string') {
        room.hostPhoto = msg.hostPhoto.trim().slice(0, 600);
      }
      if (typeof msg.lockAllSeats === 'boolean') {
        if (msg.lockAllSeats) {
          for (const s of room.seats) {
            room.lockedSeats.add(s.index);
          }
        } else {
          room.lockedSeats.clear();
        }
      }
      broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoom(room) });
      return;
    }

    if (type === 'room:seat:lock') {
      const room = ws.roomId ? roomStates.get(ws.roomId) : undefined;
      if (!room) return;
      const isMod = room.hostId === ws.uid || room.moderators.has(ws.uid);
      if (!isMod) return;
      const seatIndex = Number(msg.seatIndex);
      if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= room.maxSeats) return;
      const lock = Boolean(msg.locked);
      if (lock) room.lockedSeats.add(seatIndex);
      else room.lockedSeats.delete(seatIndex);
      broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoom(room) });
      return;
    }

    if (type === 'room:pk:update') {
      const room = ws.roomId ? roomStates.get(ws.roomId) : undefined;
      if (!room) return;
      const isMod = room.hostId === ws.uid || room.moderators.has(ws.uid);
      if (!isMod) return;
      const action = String(msg.action || '');
      if (action === 'start') {
        const durationSec = Math.min(900, Math.max(60, Number(msg.durationSec || 300)));
        room.pkState = {
          active: true,
          opponentName: String(msg.opponentName || 'PK Challenger').slice(0, 40),
          hostScore: 0,
          opponentScore: 0,
          endsAt: Date.now() + durationSec * 1000,
        };
      } else if (action === 'score') {
        if (room.pkState.active) {
          room.pkState.hostScore += Math.max(0, Number(msg.hostDelta || 0));
          room.pkState.opponentScore += Math.max(0, Number(msg.opponentDelta || 0));
        }
      } else if (action === 'end') {
        room.pkState = {
          active: false,
          opponentName: '',
          hostScore: 0,
          opponentScore: 0,
          endsAt: 0,
        };
      }
      broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoom(room) });
      return;
    }

    if (type === 'room:leave') {
      leaveRoom(ws);
      return;
    }

    if (type === 'room:seat:take') {
      const room = ws.roomId ? roomStates.get(ws.roomId) : undefined;
      if (!room) return;
      const seatIndex = Number(msg.seatIndex);
      const seat = room.seats.find((s) => s.index === seatIndex);
      if (!seat || (seat.uid && seat.uid !== ws.uid)) return;
      const isMod = room.hostId === ws.uid || room.moderators.has(ws.uid);
      if (room.lockedSeats.has(seatIndex) && !isMod) {
        sendJson(ws, { type: 'room:error', error: 'This mic seat is locked by the host.' });
        return;
      }
      // Clear ANY previous seat held by this user (including host seat 0) so nobody appears on two mics
      for (const s of room.seats) {
        if (s.uid === ws.uid) {
          s.uid = null;
          s.name = '';
          s.photoURL = '';
          s.muted = false;
          s.role = 'speaker';
        }
      }
      seat.uid = ws.uid;
      seat.name = ws.displayName || 'Speaker';
      seat.photoURL = ws.photoURL || '';
      seat.muted = room.mutedUsers.has(ws.uid);
      seat.role = ws.uid === room.hostId ? 'host' : room.moderators.has(ws.uid) ? 'cohost' : 'speaker';
      broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoom(room) });
      return;
    }

    if (type === 'room:seat:leave') {
      const room = ws.roomId ? roomStates.get(ws.roomId) : undefined;
      if (!room) return;
      for (const s of room.seats) {
        if (s.uid === ws.uid) {
          s.uid = null;
          s.name = '';
          s.photoURL = '';
          s.muted = false;
          s.role = 'speaker';
        }
      }
      broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoom(room) });
      return;
    }

    if (type === 'room:mod:action') {
      const room = ws.roomId ? roomStates.get(ws.roomId) : undefined;
      if (!room) return;
      const isMod = room.hostId === ws.uid || room.moderators.has(ws.uid);
      if (!isMod) return;
      const action = String(msg.action || '');
      const targetUid = String(msg.targetUid || '');
      if (!targetUid || targetUid === room.hostId) return;

      if (action === 'mute') {
        room.mutedUsers.add(targetUid);
        for (const s of room.seats) if (s.uid === targetUid) s.muted = true;
      } else if (action === 'unmute') {
        room.mutedUsers.delete(targetUid);
        for (const s of room.seats) if (s.uid === targetUid) s.muted = false;
      } else if (action === 'kick') {
        room.bannedUsers.add(targetUid);
        room.participants.delete(targetUid);
        for (const s of room.seats) {
          if (s.uid === targetUid) {
            s.uid = null;
            s.name = '';
            s.photoURL = '';
            s.muted = false;
          }
        }
        sendToUser(targetUid, { type: 'room:kicked', roomId: room.roomId });
      } else if (action === 'promote_mod' && room.hostId === ws.uid) {
        room.moderators.add(targetUid);
        for (const s of room.seats) if (s.uid === targetUid) s.role = 'cohost';
      } else if (action === 'demote_mod' && room.hostId === ws.uid) {
        room.moderators.delete(targetUid);
        for (const s of room.seats) if (s.uid === targetUid) s.role = 'speaker';
      }
      broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoom(room) });
      return;
    }

    if (type === 'global:game:win') {
      const coins = Number(msg.coins || 0);
      if (coins >= 1_000_000) {
        broadcastGlobal({
          type: 'global:slide',
          slide: {
            id: `game_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            kind: 'game',
            senderName: String(msg.senderName || ws.displayName || 'Player').slice(0, 60),
            senderPhoto: String(msg.senderPhoto || ws.photoURL || '').slice(0, 600),
            gameName: String(msg.gameName || 'Room Game').slice(0, 40),
            coins: Math.floor(coins),
            timestamp: Date.now(),
          },
        });
      }
      return;
    }

    if (type === 'room:chat' || type === 'room:reaction' || type === 'room:gift') {
      const roomId = ws.roomId;
      const giftPayload = msg.gift as
        | { id?: string; giftName?: string; coins?: number; receiverName?: string; animationType?: string }
        | undefined;
      if (type === 'room:gift' && giftPayload && Number(giftPayload.coins || 0) >= 1_000_000) {
        broadcastGlobal({
          type: 'global:slide',
          slide: {
            id: String(giftPayload.id || `gift_${Date.now()}`),
            kind: 'gift',
            senderName: String(ws.displayName || 'Member').slice(0, 60),
            senderPhoto: String(ws.photoURL || '').slice(0, 600),
            receiverName: String(giftPayload.receiverName || 'Host').slice(0, 60),
            giftName: String(giftPayload.giftName || 'Luxury Gift').slice(0, 50),
            animationType: String(giftPayload.animationType || 'universe'),
            coins: Math.floor(Number(giftPayload.coins || 0)),
            timestamp: Date.now(),
          },
        });
      }
      if (!roomId) return;
      const room = roomStates.get(roomId);
      const participant = room?.participants.get(ws.uid);
      if (type === 'room:gift' && room?.pkState?.active) {
        const giftCoins = Number(giftPayload?.coins || 0);
        if (giftCoins > 0) {
          room.pkState.hostScore += giftCoins;
          broadcastToRoom(roomId, { type: 'room:state', room: serializeRoom(room) });
        }
      }
      broadcastToRoom(roomId, {
        ...msg,
        fromUid: ws.uid,
        fromName: ws.displayName,
        fromLevel: participant?.level ?? Number(msg.level || 0),
        fromIsSeller: participant?.isCoinSeller ?? Boolean(msg.isCoinSeller),
        fromSellerLabel: participant?.sellerLabel || String(msg.sellerLabel || ''),
        timestamp: Date.now(),
      });
      return;
    }

    if (type === 'room:webrtc:offer' || type === 'room:webrtc:answer' || type === 'room:webrtc:ice') {
      const targetUid = String(msg.toUid || '');
      if (!targetUid || !ws.roomId) return;
      sendToUser(targetUid, {
        ...msg,
        fromUid: ws.uid,
      });
      return;
    }

    if (type === 'room:voice:ready' || type === 'room:voice:speaking') {
      if (!ws.roomId) return;
      broadcastToRoom(
        ws.roomId,
        {
          type,
          fromUid: ws.uid,
          active: Boolean(msg.active),
        },
        ws.uid
      );
      return;
    }
  });

  ws.on('close', () => {
    leaveRoom(ws);
    if (ws.uid) {
      const set = userSockets.get(ws.uid);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(ws.uid);
        }
      }
      broadcastPresence();
    }
  });
});

// Keep-alive heartbeat (only cleans stale sockets, never fakes updates)
const heartbeat = setInterval(() => {
  for (const client of wss.clients) {
    const ws = client as AuthedSocket;
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

wss.on('close', () => clearInterval(heartbeat));

// Mount Vite in dev, static dist in prod
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname);
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HUMSAFAR server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
