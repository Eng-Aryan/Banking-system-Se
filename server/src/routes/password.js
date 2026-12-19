import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { body } from 'express-validator';
import { User } from '../models/index.js';
import { wrap, check, log, strong, authLimit } from '../middleware/index.js';
import { BCRYPT_COST } from '../services/finance.js';
import { sendResetMail } from '../services/mailer.js';
import { env } from '../config/env.js';
const router = Router();
const TTL = 15 * 60_000, COOLDOWN = 60_000;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const SAME = 'If that e-mail is registered, a reset link is on its way. It is valid for 15 minutes.';

// Step 1: ask for a link. The answer is always the same, so nobody can use it to discover which e-mails have accounts.
router.post('/auth/forgot', authLimit, check([body('email').isEmail().normalizeEmail().withMessage('Enter a valid email')]), wrap(async (req, res) => {
  res.json({ ok: true, message: SAME });
  try {   // the work happens after the reply, so response time does not reveal whether the account exists
    const u = await User.findOne({ email: req.body.email });
    if (!u) return;
    if (u.resetExpires && Date.now() - (u.resetExpires.getTime() - TTL) < COOLDOWN) return;   // at most one link per minute
    const token = crypto.randomBytes(32).toString('hex');                                      // only its hash is stored
    await User.updateOne({ _id: u._id }, { resetHash: sha(token), resetExpires: new Date(Date.now() + TTL) });
    await sendResetMail(u.email, u.name, `${env.appUrl}/#reset=${token}`);   // in the #fragment: never sent to servers or logs
    await log(u._id, 'Password reset requested', req);
  } catch (e) { console.error('password reset request failed:', e.message); }
}));

// Step 2: choose a new password. The token is consumed in the same atomic update that sets the password (single use).
router.post('/auth/reset', authLimit, check([body('token').matches(/^[0-9a-f]{64}$/).withMessage('This reset link is invalid or has expired'), strong]), wrap(async (req, res) => {
  const password = await bcrypt.hash(req.body.password, BCRYPT_COST);
  const u = await User.findOneAndUpdate({ resetHash: sha(req.body.token), resetExpires: { $gt: new Date() } },
    { $set: { password, failed: 0 }, $unset: { resetHash: 1, resetExpires: 1, firstFailAt: 1, lockUntil: 1 } });
  if (!u) return res.status(400).json({ error: 'This reset link is invalid or has expired. Request a new one.' });
  await log(u._id, 'Password reset', req); res.json({ ok: true });
}));

export default router;
