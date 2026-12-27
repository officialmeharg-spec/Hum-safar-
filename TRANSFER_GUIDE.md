# HUMSAFAR — Complete Project Transfer & Backup Guide

This backup contains the full **HUMSAFAR** source code, frontend, backend, assets, images, Firebase/Firestore schema & rules, dependencies, environment variable names, and build/deployment configuration.

---

## 1. What Is Included in `humsafar-full-backup.zip`

- **Frontend (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 SPA (Home, Mine/Party/Live, Live Rooms with 8-mic stage & WebRTC voice/video, 3D Casino Games Lounge, Profile, Settings, Wallet, Offline Coin Seller Agent, Agency Center, Host Center, Admin Panel, Inbox, Store, VIP, Level System, Ranking, CP/Friend, Official Notice).
- **Backend (`server.ts`)**: Express + WebSocket (`ws`) signaling server for real-time room mics, locking, global gift/win banners, presence, payment webhooks, and auth verification.
- **Public Assets & Images (`public/`, `favicon.ico`)**: Event banners, animated frames/patti, mic skins, uploaded static assets, and favicon.
- **Uploaded Media (`data/media-images/`)**: Previously uploaded media assets referenced by the app.
- **Firebase & Database Config**:
  - `firebase-applet-config.json` (public web Firebase project config from original account)
  - `firebase-blueprint.json` (database schema blueprint)
  - `firestore.rules` (complete Firestore security rules)
- **Dependencies & Build Configuration**:
  - `package.json`, `bun.lock`
  - `vite.config.ts`, `tsconfig.json`, `eslint.config.mjs`
  - `index.html`, `metadata.json`, `.gitignore`, `.env.example`
- **This Guide**: `TRANSFER_GUIDE.md`

### Excluded for Security & Size
- `node_modules/` (reinstall via `npm install`)
- `dist/` (rebuild via `npm run build`)
- `.git/`, `.aistudio/`
- `data/seller-auth.json` (excluded because it stores local password hashes — offline coin sellers can reset passwords on the new instance)
- Any real `.env` secret files (only `.env.example` with variable names is included)

---

## 2. How to Transfer to Another Google AI Studio Account

### Option A — GitHub Import (Recommended)
1. Click the **GitHub** button in AI Studio to push this project to a GitHub repository.
2. Sign into your **new Google account** and open Google AI Studio.
3. Import that GitHub repository into AI Studio Build (or upload the extracted files from `humsafar-full-backup.zip`).
4. In the new account, ask AI Studio to set up Firebase/Firestore (or attach your new Firebase project).

### Option B — Remix / Share
1. Click the **Remix** or **Share** action in AI Studio.
2. Open the link from your **new Google account** and remix it into your own workspace (note: Firestore stays tied to the project you configure).

### Option C — Manual ZIP Upload / Local Development
1. Download `humsafar-full-backup.zip` from the root of the **Files** panel.
2. Unzip it on your computer or upload/push it to your new repository.
3. Run:
   ```bash
   npm install
   cp .env.example .env
   npm run build
   npm run start
   ```
   For development mode:
   ```bash
   npm run dev
   ```
   The server runs on **port 3000** (`http://localhost:3000`).

---

## 3. Setting Up Firebase / Firestore in the New Account

1. **Create or Provision Firestore** in your new Google Cloud / Firebase project.
2. **Replace `firebase-applet-config.json`** with the new project's web config (if moving away from `skillful-epoch-p5zxv`).
3. **Enable Firebase Authentication** (Google Sign-In provider) and add your new preview/production domain under **Authentication → Settings → Authorized domains**.
4. **Deploy Security Rules**: Deploy `firestore.rules` to your new Firestore database.
   - Make sure to review all Firestore security rules before launching publicly.
5. **Admin Access Emails**:
   - The Admin Panel is currently restricted to:
     - `officialmeharg@gmail.com`
     - `bilal.butt0002@gmail.com`
   - Update those emails in both `src/` and `firestore.rules` if your new account uses a different admin email.
6. **Initialize Catalog**:
   - After signing in as an Admin on the new deployment, open **Admin Panel → Seed** to create initial coin packages, gifts, and global settings in the new Firestore database.

> **Important:** Firestore database documents (users, wallets, rooms, agencies, messages, gift history) live inside Google Cloud project `skillful-epoch-p5zxv`, **not** inside the ZIP file. To copy live database records to a new Firebase project, export/import them via Google Cloud Console → Firestore → Import/Export.

---

## 4. Environment Variable Names (No Secrets Included)

Configure these in your new account's secrets manager or `.env` file (see `.env.example`):

- `GEMINI_API_KEY` — Server-side Gemini API key (optional / AI Studio injected)
- `APP_URL` — Public URL of the deployed app
- `ADMIN_PANEL_CODE` — Secret unlock code for the Admin Panel
- `PORT` — Server port (default `3000`)
- `NODE_ENV` — `development` or `production`
- `DISABLE_HMR` — Set `true` in AI Studio iframe previews
- **Optional Payment Gateways (Server-Side)**:
  - `JAZZCASH_MERCHANT_ID`, `JAZZCASH_PASSWORD`, `JAZZCASH_INTEGRITY_SALT`, `JAZZCASH_SANDBOX`
  - `EASYPAISA_STORE_ID`, `EASYPAISA_HASH_KEY`, `EASYPAISA_SANDBOX`
  - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- **Optional Managed SFU Video Providers**:
  - `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`
  - `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`

---

## 5. Build & Deployment Scripts (`package.json`)

- **Install dependencies**: `npm install`
- **Development server**: `npm run dev` (`tsx server.ts`)
- **Type check / Lint**: `npm run lint` (`tsc --noEmit`)
- **Production build**: `npm run build` (`vite build && esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server.mjs`)
- **Production start**: `npm run start` (`node dist/server.mjs`)

---

## 6. Note on the Previous Cloud Run Deployment Error

The previous error (`MaxRegionsPerProject`, `tokens_avail=0`) occurred on Google Cloud project `skillful-epoch-p5zxv`. Moving the app to a fresh Google account/project with available Cloud Run region quota resolves that deployment block without any code changes.
