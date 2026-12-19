import { Account } from '../models/index.js';
import { monthlyInterest } from './finance.js';
import { appendLedger, atomic } from './ledger.js';

/**
 * SR-2.2: credit savings interest once per calendar month (idempotent).
 * Returns the number of accounts that received interest.
 */
export async function runMonthlyInterest(now = new Date()) {
  const month = now.toISOString().slice(0, 7);                       // e.g. "2026-11"
  const due = await Account.find({ type: 'savings', lastInterest: { $ne: month } });
  let paid = 0;
  for (const acc of due) {
    const interest = monthlyInterest(acc.monthMin);                  // based on the month's lowest balance
    const credited = await atomic(async (s) => {
      // the lastInterest guard makes a second run in the same month a no-op, even under concurrency
      const a = await Account.findOneAndUpdate(
        { _id: acc._id, lastInterest: { $ne: month } },
        { $inc: { balance: interest }, $set: { lastInterest: month } },
        { new: true, session: s });
      if (!a) return false;
      if (interest > 0) await appendLedger(s, { to: a.number, amount: interest, type: 'interest', note: `Savings interest ${month}`, owners: [a.user], balanceAfter: a.balance });
      await Account.updateOne({ _id: a._id }, { monthMin: a.balance }, { session: s }); // start next month's minimum
      return interest > 0;
    });
    if (credited) paid++;
  }
  return paid;
}
