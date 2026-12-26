// RNG provably-fair phía server: seed sinh bằng crypto.randomBytes, HMAC bằng node:crypto
import crypto from 'node:crypto';
import { commitOf, drawInts, type FairLogEntry, type HmacFn, type RollPurpose } from '../shared/fair';
import type { Rng } from '../shared/types';

export const nodeHmac: HmacFn = (keyHex, message) =>
  new Uint8Array(crypto.createHmac('sha256', Buffer.from(keyHex, 'hex')).update(message, 'utf8').digest());

export const newServerSeed = () => crypto.randomBytes(32).toString('hex');
export const newClientSeed = () => crypto.randomBytes(12).toString('hex');

export class FairRng implements Rng {
  nonce = 0;
  log: FairLogEntry[] = [];
  turnRef: () => number = () => 0;
  onDraw?: (e: FairLogEntry) => void;

  constructor(
    readonly serverSeed: string,
    readonly clientSeed: string,
  ) {}

  get commit() {
    return commitOf(this.serverSeed);
  }

  draw(purpose: RollPurpose, ranges: number[], label: (values: number[]) => string): number[] {
    const nonce = this.nonce++;
    const values = drawInts(nodeHmac, this.serverSeed, this.clientSeed, nonce, ranges);
    const entry: FairLogEntry = { nonce, purpose, ranges, values, label: label(values), turn: this.turnRef() };
    this.log.push(entry);
    this.onDraw?.(entry);
    return values;
  }
}
