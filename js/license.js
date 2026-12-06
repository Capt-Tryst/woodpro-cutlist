/**
 * Zero-API Offline License Verification for WoodPro.
 *
 * Format: WOOD-AAAA-BBBB-CCCC
 *  - AAAA-BBBB: 8-char Crockford-style payload (no 0/O/1/I/L)
 *  - CCCC: 4-char keyed signature derived synchronously (works on https:// and file://)
 */

const STORAGE_KEY = 'woodpro_pro_license_v1';
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // 31 chars
const APP_SALT = 'WOODPRO_CUTLIST_2026_OFFLINE_KEY_V1';

/**
 * Deterministic 32-bit keyed hash (synchronous, zero WebCrypto dependency).
 */
function keyedHash(input) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const full = `${APP_SALT}::${input}`;
  for (let i = 0; i < full.length; i++) {
    const c = full.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i * 17) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return ((h1 ^ (h2 >>> 13)) >>> 0);
}

export function computeTag(payload8) {
  let hash = keyedHash(payload8);
  let tag = '';
  for (let i = 0; i < 4; i++) {
    tag += ALPHABET[hash % ALPHABET.length];
    hash = Math.floor(hash / ALPHABET.length) ^ (i * 7);
    hash = hash >>> 0;
  }
  return tag;
}

export function normalizeCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function verifyLicenseCode(raw) {
  const code = normalizeCode(raw);
  const match = code.match(/^WOOD-([23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4})-([23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4})-([23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4})$/);
  if (!match) return false;
  const payload8 = `${match[1]}${match[2]}`;
  const expectedTag = computeTag(payload8);
  return match[3] === expectedTag;
}

export function getSavedLicense() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && verifyLicenseCode(parsed.code)) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveLicense(code) {
  const normalized = normalizeCode(code);
  if (!verifyLicenseCode(normalized)) return false;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        code: normalized,
        activatedAt: new Date().toISOString(),
      })
    );
  } catch {
    // ignore
  }
  return true;
}

export function clearLicense() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Checks URL for ?code=WOOD-... (used for Gumroad/LemonSqueezy post-purchase redirect).
 * If valid, saves it and cleans the URL.
 */
export function checkUrlForLicense() {
  try {
    const url = new URL(window.location.href);
    const param = url.searchParams.get('code') || url.searchParams.get('license_key');
    if (param && verifyLicenseCode(param)) {
      saveLicense(param);
      url.searchParams.delete('code');
      url.searchParams.delete('license_key');
      window.history.replaceState({}, document.title, url.toString());
      return normalizeCode(param);
    }
  } catch {
    // ignore
  }
  return null;
}
