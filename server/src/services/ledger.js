// Append-only, hash-chained ledger (SR-3.4) plus the transaction/error helpers the routes share.
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Txn } from '../models/index.js';

/** A deliberate, client-safe failure: the route answers with `status`, `message` and an optional `code`. */
export class Fail extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

/** Express wrapper: Fail -> JSON { error, code }; anything else goes to the error handler (500). */
export const run = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((e) =>
  e instanceof Fail ? res.status(e.status).json({ error: e.message, ...(e.code ? { code: e.code } : {}) }) : next(e));

/** All-or-nothing: every write made with the session `s` commits together or is rolled back. */
export const atomic = (fn) => mongoose.connection.transaction(fn);

const digest = (r) => crypto.createHash('sha256').update(JSON.stringify([
  r.prev, r.seq, r.chainKey, r.from ?? '', r.to ?? '', r.amount, r.type, r.note ?? '', r.balanceAfter ?? null, (r.owners || []).map(String),
])).digest('hex');

/**
 * Add one entry inside transaction `s`. Each entry stores the hash of the previous one in the same chain,
 * so editing or deleting any row breaks every hash after it. The chain belongs to the account that is debited
 * (or credited, for deposits/interest).
 */
export async function appendLedger(s, { from, to, amount, type, note = '', owners = [], balanceAfter }) {
  const chainKey = from || to;
  const last = await Txn.findOne({ chainKey }).sort({ seq: -1 }).session(s).lean();
  const row = { chainKey, seq: (last?.seq ?? 0) + 1, prev: last?.hash ?? '0'.repeat(64), from, to, amount, type, note, owners, balanceAfter };
  row.hash = digest(row);
  await Txn.create([row], { session: s });
  return row;
}

/** Re-computes every hash of one account's chain. */
export async function verifyChain(number) {
  const rows = await Txn.find({ chainKey: number }).sort({ seq: 1 }).lean();
  let prev = '0'.repeat(64);
  for (const [i, r] of rows.entries()) {
    if (r.seq !== i + 1 || r.prev !== prev || r.hash !== digest(r)) return { valid: false, entries: rows.length, brokenAt: r.seq };
    prev = r.hash;
  }
  return { valid: true, entries: rows.length };
}
