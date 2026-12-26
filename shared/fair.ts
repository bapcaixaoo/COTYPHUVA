// Provably Fair: HMAC-SHA256(serverSeed, clientSeed:nonce:round) → luồng uint32 → rejection sampling (không lệch)
// Triển khai SHA-256 thuần JS để dùng giống hệt nhau trên server, client (kể cả khi không có Web Crypto).

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
]);

export function sha256(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const len = data.length;
  const total = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(data);
  buf[len] = 0x80;
  const bitLen = len * 8;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 4, bitLen >>> 0);
  dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [A, B, C, D, E, F, G, H] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7));
      const ch = (E & F) ^ (~E & G);
      const t1 = (H + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10));
      const maj = (A & B) ^ (A & C) ^ (B & C);
      const t2 = (S0 + maj) >>> 0;
      H = G; G = F; F = E; E = (D + t1) >>> 0; D = C; C = B; B = A; A = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + A) >>> 0; h[1] = (h[1] + B) >>> 0; h[2] = (h[2] + C) >>> 0; h[3] = (h[3] + D) >>> 0;
    h[4] = (h[4] + E) >>> 0; h[5] = (h[5] + F) >>> 0; h[6] = (h[6] + G) >>> 0; h[7] = (h[7] + H) >>> 0;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, h[i]);
  return out;
}

export const utf8 = (s: string) => new TextEncoder().encode(s);

export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
export const bytesToHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export function hmacSha256(key: Uint8Array, msg: Uint8Array): Uint8Array {
  let k = key.length > 64 ? sha256(key) : key;
  const block = new Uint8Array(64);
  block.set(k);
  const ipad = new Uint8Array(64 + msg.length);
  const opad = new Uint8Array(64 + 32);
  for (let i = 0; i < 64; i++) {
    ipad[i] = block[i] ^ 0x36;
    opad[i] = block[i] ^ 0x5c;
  }
  ipad.set(msg, 64);
  opad.set(sha256(ipad), 64);
  return sha256(opad);
}

export type HmacFn = (keyHex: string, message: string) => Uint8Array;
export const pureHmac: HmacFn = (keyHex, message) => hmacSha256(hexToBytes(keyHex), utf8(message));

export const sha256Hex = (s: Uint8Array) => bytesToHex(sha256(s));
/** cam kết = SHA-256 của serverSeed (dạng bytes của chuỗi hex) */
export const commitOf = (serverSeedHex: string) => bytesToHex(sha256(hexToBytes(serverSeedHex)));

/**
 * Sinh dãy số nguyên không lệch: values[i] ∈ [0, ranges[i]).
 * Mỗi lần random (nonce) có thể rút nhiều số; luồng byte = HMAC(serverSeed, `${clientSeed}:${nonce}:${round}`).
 */
export function drawInts(hmac: HmacFn, serverSeed: string, clientSeed: string, nonce: number, ranges: number[]): number[] {
  const out: number[] = [];
  let round = 0;
  let digest = hmac(serverSeed, `${clientSeed}:${nonce}:${round}`);
  let pos = 0;
  for (const n of ranges) {
    if (n < 1 || n > 0xffffffff) throw new Error('range');
    const limit = Math.floor(0x100000000 / n) * n; // loại phần dư để không lệch
    for (;;) {
      if (pos + 4 > digest.length) {
        round++;
        digest = hmac(serverSeed, `${clientSeed}:${nonce}:${round}`);
        pos = 0;
      }
      const x = ((digest[pos] << 24) | (digest[pos + 1] << 16) | (digest[pos + 2] << 8) | digest[pos + 3]) >>> 0;
      pos += 4;
      if (x < limit) {
        out.push(x % n);
        break;
      }
    }
  }
  return out;
}

export type RollPurpose = 'dice' | 'first' | 'shuffle-chance' | 'shuffle-chest' | 'utility-dice';

export interface FairLogEntry {
  nonce: number;
  purpose: RollPurpose;
  ranges: number[];
  values: number[];
  /** kết quả hiển thị (vd: xúc xắc 3 + 5) */
  label: string;
  turn: number;
}

export interface FairReveal {
  serverSeed: string;
  commit: string;
  clientSeed: string;
  log: FairLogEntry[];
}

export interface VerifyResult {
  commitOk: boolean;
  entries: { nonce: number; ok: boolean; expected: number[]; got: number[]; label: string; purpose: RollPurpose }[];
  allOk: boolean;
}

export function verifyReveal(rev: FairReveal, hmac: HmacFn = pureHmac): VerifyResult {
  const commitOk = commitOf(rev.serverSeed) === rev.commit;
  const entries = rev.log.map((e) => {
    const expected = drawInts(hmac, rev.serverSeed, rev.clientSeed, e.nonce, e.ranges);
    const ok = expected.length === e.values.length && expected.every((v, i) => v === e.values[i]);
    return { nonce: e.nonce, ok, expected, got: e.values, label: e.label, purpose: e.purpose };
  });
  return { commitOk, entries, allOk: commitOk && entries.every((e) => e.ok) };
}

/** Fisher–Yates dựa trên danh sách số đã rút (ranges = [n, n-1, ..., 2]) */
export function shuffleWith<T>(arr: T[], draws: number[]): T[] {
  const a = arr.slice();
  let k = 0;
  for (let i = a.length - 1; i > 0; i--) {
    const j = draws[k++];
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const shuffleRanges = (n: number) => Array.from({ length: Math.max(0, n - 1) }, (_, k) => n - k);
