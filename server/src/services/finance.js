// Pure business rules (no database access) so they can be unit-tested in isolation.
// All money is handled as integer cents.

export const ACCOUNT_TYPES = ['current', 'savings'];
export const BCRYPT_COST = 12;                       // SR-1.1
export const LOCK_MS = 15 * 60_000;                  // SR-1.2: lock for 15 minutes ...
export const FAIL_WINDOW_MS = 5 * 60_000;            // ... after 3 failures inside 5 minutes
export const MAX_FAILS = 3;
export const OVERDRAFT_LIMIT = 50_000;               // SR-2.1: current accounts may go to -$500.00
export const SAVINGS_MIN = 10_000;                   // SR-2.3: savings must keep $100.00
export const INTEREST_RATE = 0.025;                  // SR-2.2: r = 2.5 % per year

export const ERR = {
  INSUFFICIENT: 'ERR_INSUFFICIENT_FUNDS',
  BELOW_MIN: 'ERR_BELOW_MIN_BALANCE',
  FROZEN: 'ERR_ACCOUNT_FROZEN',
};
export const MSG = {
  [ERR.INSUFFICIENT]: 'Insufficient funds for this transaction',
  [ERR.BELOW_MIN]: 'Savings accounts must keep a minimum balance of $100.00',
  [ERR.FROZEN]: 'This account is frozen',
};

/** Lowest balance (in cents) an account of this type may reach after a debit. */
export const lowestAllowedBalance = (type) => (type === 'savings' ? SAVINGS_MIN : -OVERDRAFT_LIMIT);

/** Can `cents` be debited from a balance? -> { ok: true, balance } or { ok: false, code } */
export function checkDebit(type, balance, cents) {
  const after = balance - cents;
  if (type === 'savings') {
    if (after < 0) return { ok: false, code: ERR.INSUFFICIENT };
    if (after < SAVINGS_MIN) return { ok: false, code: ERR.BELOW_MIN };
    return { ok: true, balance: after };
  }
  if (after < -OVERDRAFT_LIMIT) return { ok: false, code: ERR.INSUFFICIENT };
  return { ok: true, balance: after };
}

/** Mongo filter that re-checks the floor inside the atomic update, so concurrent debits cannot overdraw. */
export const debitFilter = (type, cents) => ({ balance: { $gte: lowestAllowedBalance(type) + cents } });

/** SR-2.2: I = B * (r / 12). B is the lowest balance held during the month. */
export const monthlyInterest = (balance) => (balance > 0 ? Math.round((balance * INTEREST_RATE) / 12) : 0);

/** True on the last calendar day of the month (UTC). */
export function isLastDayOfMonth(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1)).getUTCDate() === 1;
}

/** SR-1.2: 3 failed sign-ins within 5 minutes lock the account for 15 minutes. */
export function afterFailedLogin(state = {}, now = Date.now()) {
  const inWindow = state.firstFailAt && now - state.firstFailAt <= FAIL_WINDOW_MS;
  const failed = inWindow ? (state.failed || 0) + 1 : 1;
  const firstFailAt = inWindow ? state.firstFailAt : now;
  const locked = failed >= MAX_FAILS;
  return { failed, firstFailAt, locked, lockUntil: locked ? now + LOCK_MS : undefined };
}

export const isLocked = (state = {}, now = Date.now()) => !!state.lockUntil && now < state.lockUntil;
