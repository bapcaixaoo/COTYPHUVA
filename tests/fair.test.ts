import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { commitOf, drawInts, pureHmac, shuffleRanges, shuffleWith, verifyReveal, sha256, bytesToHex, utf8 } from '../shared/fair';
import { FairRng, nodeHmac, newServerSeed } from '../server/fairRng';

describe('provably fair', () => {
  it('SHA-256 thuần JS khớp node:crypto', () => {
    for (const s of ['', 'abc', 'Cờ Tỷ Phú 🎲', 'x'.repeat(1000)]) {
      expect(bytesToHex(sha256(utf8(s)))).toBe(crypto.createHash('sha256').update(s, 'utf8').digest('hex'));
    }
  });

  it('HMAC thuần JS khớp node:crypto', () => {
    const key = newServerSeed();
    for (let i = 0; i < 50; i++) {
      const msg = `seed|abc:${i}:0`;
      expect(bytesToHex(pureHmac(key, msg))).toBe(bytesToHex(nodeHmac(key, msg)));
    }
  });

  it('xúc xắc phân bố đều (chi-square)', () => {
    const seed = newServerSeed();
    const counts = new Array(6).fill(0);
    const N = 60000;
    for (let n = 0; n < N / 2; n++) {
      const [a, b] = drawInts(nodeHmac, seed, 'client', n, [6, 6]);
      counts[a]++;
      counts[b]++;
    }
    const exp = N / 6;
    const chi = counts.reduce((acc, c) => acc + (c - exp) ** 2 / exp, 0);
    expect(chi).toBeLessThan(20.5); // df=5, p≈0.001
  });

  it('xáo bài là hoán vị hợp lệ', () => {
    const seed = newServerSeed();
    const d = drawInts(nodeHmac, seed, 'c', 1, shuffleRanges(16));
    const deck = shuffleWith([...Array(16).keys()], d);
    expect([...deck].sort((a, b) => a - b)).toEqual([...Array(16).keys()]);
  });

  it('kiểm chứng sau ván: đúng thì OK, sửa thì phát hiện', () => {
    const rng = new FairRng(newServerSeed(), 'alice|bob');
    for (let i = 0; i < 30; i++) rng.draw('dice', [6, 6], (v) => `${v[0] + 1}+${v[1] + 1}`);
    const reveal = { serverSeed: rng.serverSeed, commit: rng.commit, clientSeed: rng.clientSeed, log: rng.log };
    expect(verifyReveal(reveal).allOk).toBe(true);
    const tampered = structuredClone(reveal);
    tampered.log[5].values = [5, 5];
    const r = verifyReveal(tampered);
    expect(r.allOk).toBe(false);
    expect(r.entries[5].ok).toBe(false);
    expect(verifyReveal({ ...reveal, commit: commitOf(newServerSeed()) }).commitOk).toBe(false);
  });
});
