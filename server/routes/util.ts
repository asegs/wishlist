import type { NextFunction, Request, Response } from 'express';
import type { User } from '../db.ts';
import { t } from '../copy.ts';

/** The logged-in user (set by middleware in server.ts), if any. */
export const currentUser = (res: Response): User | undefined => res.locals.user;

/** Trimmed non-empty string from a form field, else null. */
export function field(req: Request, name: string, maxLength = 2000): string | null {
  const v = req.body?.[name];
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, maxLength) : null;
}

/** Like field(), but only accepts http(s) URLs (so we never render javascript: links). */
export function urlField(req: Request, name: string): string | null {
  const v = field(req, name);
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

export const notFound = (res: Response) => res.status(404).json({ error: t('errors.notFound') });

/** Like express-openid-connect's requiresAuth(), but answers 401 JSON instead of redirecting. */
export function apiAuth(_req: Request, res: Response, next: NextFunction) {
  if (!currentUser(res)) return res.status(401).json({ error: t('errors.logInFirst') });
  next();
}
