import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { findUserByEmail, toAuthUser, writeAuditLog } from '../db';
import { signToken } from '../auth/jwt';
import { currentUser, requireAuth } from '../auth/middleware';
import { loginSchema } from '../schemas/api.schemas';
import { HttpError } from '../utils/http';

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = findUserByEmail(email);
  const passwordOk = user ? await bcrypt.compare(password, user.password_hash) : false;

  if (!user || !passwordOk) {
    writeAuditLog({ actorId: user?.id ?? null, action: 'auth.login_failed', entity: 'user', entityId: user?.id ?? null, details: { email } });
    // Same message for "no such user" and "wrong password" so emails cannot be probed.
    throw new HttpError(401, 'Incorrect email or password.');
  }

  writeAuditLog({ actorId: user.id, action: 'auth.login', entity: 'user', entityId: user.id });
  res.json({ token: signToken(user), user: toAuthUser(user) });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: currentUser(req) });
});
