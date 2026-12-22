import { randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.js';

const scrypt = promisify(derive);
export type Identity = { id: string; role: 'fan' | 'admin' };

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64) as Buffer;
  return salt + ':' + hash.toString('hex');
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const actual = await scrypt(password, salt, 64) as Buffer;
  const expected = Buffer.from(hash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function issueToken(user: Identity) {
  return jwt.sign({ role: user.role }, config.JWT_SECRET, {
    subject: user.id, expiresIn: '2h', issuer: 'krikbuzz-live', algorithm: 'HS256',
  });
}
export function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) { res.status(401).json({ error: 'Sign in required' }); return; }
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, {
      issuer: 'krikbuzz-live', algorithms: ['HS256'],
    });
    if (typeof payload === 'string' || !payload.sub ||
      (payload.role !== 'fan' && payload.role !== 'admin')) throw new Error('Invalid token');
    res.locals.user = { id: payload.sub, role: payload.role } satisfies Identity;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid' });
  }
}
export function admin(_req: Request, res: Response, next: NextFunction) {
  if ((res.locals.user as Identity).role !== 'admin') {
    res.status(403).json({ error: 'Admin access required' }); return;
  }
  next();
}
