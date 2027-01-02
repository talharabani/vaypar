// Pure TypeScript RFC 6238 TOTP (Google Authenticator compatible, 30s period, 6 digits, SHA-1)

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const DEFAULT_OWNER_SECRET = 'VAYPAROWNER7X5K2M4Q3Z3P5W6N7R2T4';

export function getOwnerTotpSecret(): string {
  const envSecret = process.env.EXPO_PUBLIC_OWNER_TOTP_SECRET;
  const cleaned = (envSecret || DEFAULT_OWNER_SECRET).toUpperCase().replace(/[^A-Z2-7]/g, '');
  return cleaned.length >= 16 ? cleaned : DEFAULT_OWNER_SECRET;
}

export function getOwnerTotpUri(accountName = 'Owner'): string {
  const secret = getOwnerTotpSecret();
  const label = encodeURIComponent(`Vaypar:${accountName}`);
  const issuer = encodeURIComponent('Vaypar');
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

function base32ToBytes(base32: string): Uint8Array {
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

// Pure JS SHA-1 fallback for environments without SubtleCrypto (e.g. non-HTTPS or older RN)
function sha1Bytes(msg: Uint8Array): Uint8Array {
  const ml = msg.length;
  const withOne = new Uint8Array(((ml + 9 + 63) >> 6) << 6);
  withOne.set(msg);
  withOne[ml] = 0x80;
  const bitLen = ml * 8;
  const view = new DataView(withOne.buffer);
  view.setUint32(withOne.length - 4, bitLen >>> 0, false);
  view.setUint32(withOne.length - 8, Math.floor(bitLen / 0x100000000), false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);

  for (let offset = 0; offset < withOne.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 80; i++) {
      const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
      w[i] = ((x << 1) | (x >>> 31)) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = ((((a << 5) | (a >>> 27)) >>> 0) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = ((b << 30) | (b >>> 2)) >>> 0;
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  return out;
}

function hmacSha1(keyBytes: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64;
  let k = keyBytes;
  if (k.length > blockSize) {
    k = sha1Bytes(k);
  }
  const oKeyPad = new Uint8Array(blockSize);
  const iKeyPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    const kb = i < k.length ? k[i] : 0;
    oKeyPad[i] = kb ^ 0x5c;
    iKeyPad[i] = kb ^ 0x36;
  }
  const inner = new Uint8Array(blockSize + message.length);
  inner.set(iKeyPad);
  inner.set(message, blockSize);
  const innerHash = sha1Bytes(inner);

  const outer = new Uint8Array(blockSize + innerHash.length);
  outer.set(oKeyPad);
  outer.set(innerHash, blockSize);
  return sha1Bytes(outer);
}

export function generateTotpCode(secretBase32 = getOwnerTotpSecret(), stepOffset = 0, nowMs = Date.now()): string {
  const key = base32ToBytes(secretBase32);
  const counter = Math.floor(nowMs / 1000 / 30) + stepOffset;
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const hmac = hmacSha1(key, msg);
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const otp = binCode % 1000000;
  return String(otp).padStart(6, '0');
}

export function verifyTotpCode(inputCode: string, secretBase32 = getOwnerTotpSecret(), nowMs = Date.now()): boolean {
  const clean = (inputCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  // Allow -1, 0, +1 30-second windows for slight clock drift
  for (const offset of [-1, 0, 1]) {
    if (generateTotpCode(secretBase32, offset, nowMs) === clean) {
      return true;
    }
  }
  return false;
}

async function fetchServerTimeMs(): Promise<number | null> {
  const candidates: string[] = [];
  if (typeof window !== 'undefined' && window.location?.origin) {
    candidates.push(window.location.origin);
  }
  const supaUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (supaUrl) {
    candidates.push(`${supaUrl.replace(/\/$/, '')}/auth/v1/health`);
  }

  for (const url of candidates) {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
      const res = await fetch(url, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller?.signal,
      });
      if (timer) clearTimeout(timer);
      const dateHeader = res.headers.get('date');
      if (dateHeader) {
        const parsed = Date.parse(dateHeader);
        if (!Number.isNaN(parsed)) return parsed;
      }
    } catch {
      // Try next time source
    }
  }
  return null;
}

export async function verifyTotpCodeAsync(
  inputCode: string,
  secretBase32 = getOwnerTotpSecret(),
): Promise<{ valid: boolean; source: 'local' | 'server' | 'none' }> {
  const clean = (inputCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return { valid: false, source: 'none' };

  if (verifyTotpCode(clean, secretBase32, Date.now())) {
    return { valid: true, source: 'local' };
  }

  // Fallback to server UTC time in case the user's device clock/year is skewed
  const serverNow = await fetchServerTimeMs();
  if (serverNow !== null) {
    for (const offset of [-2, -1, 0, 1, 2]) {
      if (generateTotpCode(secretBase32, offset, serverNow) === clean) {
        return { valid: true, source: 'server' };
      }
    }
  }

  return { valid: false, source: 'none' };
}

export function getTotpSecondsRemaining(nowMs = Date.now()): number {
  return 30 - (Math.floor(nowMs / 1000) % 30);
}
