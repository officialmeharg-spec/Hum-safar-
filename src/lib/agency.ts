export const HOST_DAILY_LIVE_TARGET_MINUTES = 180; // 3 hours per day
export const WEEK_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Calculate agency commission rate based on approved host count:
 * - 25 or more approved hosts => 7%
 * - 15 to 24 approved hosts   => 5%
 * - Below 15 approved hosts   => 0%
 */
export function calculateAgencyCommissionRate(approvedHostCount: number): number {
  if (approvedHostCount >= 25) return 7;
  if (approvedHostCount >= 15) return 5;
  return 0;
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isWeekExpired(weekStartedAtMs?: number): boolean {
  if (!weekStartedAtMs || weekStartedAtMs <= 0) return true;
  return Date.now() - weekStartedAtMs >= WEEK_DURATION_MS;
}

export function getWeekRemainingLabel(weekEndsAtMs?: number): string {
  if (!weekEndsAtMs) return '7d 0h left';
  const diff = weekEndsAtMs - Date.now();
  if (diff <= 0) return 'Reset due';
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const mins = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
  if (days > 0) return `${days}d ${hours}h left`;
  return `${hours}h ${mins}m left`;
}

export function formatMinutesToHours(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

/**
 * Validate and mask a 13-digit CNIC number (with or without dashes).
 * Only masked representation (e.g. *****-****123-4) is ever stored in Firestore.
 */
export function maskCnic(raw: string): { valid: boolean; digits: string; masked: string; last4: string } {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 13) {
    return { valid: false, digits, masked: '', last4: '' };
  }
  const last4 = digits.slice(-4);
  const masked = `*****-****${digits.slice(9, 12)}-${digits.slice(12)}`;
  return { valid: true, digits, masked, last4 };
}

export function getPeriodLabel(startMs: number, endMs: number): string {
  const fmt = (ms: number) =>
    new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(startMs)} – ${fmt(endMs)}`;
}
