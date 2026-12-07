import { createHash, randomBytes } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { HttpError } from '../lib/errors.js';
import type { User, UserRepository } from './userRepository.js';

export const SESSION_COOKIE = 'ssw_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Random, unguessable token for cookies and OAuth state. */
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Reads one cookie from the request without a cookie-parser dependency. */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export interface CookieOptions {
  maxAgeMs: number;
  /** Only over HTTPS. Set when the site itself is served over https. */
  secure: boolean;
}

/**
 * httpOnly (no script access) and SameSite=Lax: the browser leaves the cookie off
 * cross-site POST/PATCH/DELETE requests, which is what protects the API from CSRF.
 */
export function setCookie(res: Response, name: string, value: string, opts: CookieOptions) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(opts.maxAgeMs / 1000)}`,
  ];
  if (opts.secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearCookie(res: Response, name: string, secure: boolean) {
  setCookie(res, name, '', { maxAgeMs: 0, secure });
}

/** The logged-in user, set by `loadUser`. */
export function currentUser(res: Response): User | undefined {
  return res.locals.user as User | undefined;
}

/** Like currentUser, for routes behind `requireUser`. */
export function userOf(res: Response): User {
  const user = currentUser(res);
  if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Log in to continue');
  return user;
}

/** Looks up the session cookie and puts the user (if any) in res.locals.user. */
export function loadUser(
  users: UserRepository,
  now: () => Date = () => new Date(),
): RequestHandler {
  return async (req, res, next) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) {
      const user = await users.findSession(hashToken(token), now());
      if (user) res.locals.user = user;
    }
    next();
  };
}

export const requireUser: RequestHandler = (_req, res, next) => {
  if (!currentUser(res)) throw new HttpError(401, 'AUTH_REQUIRED', 'Log in to continue');
  next();
};

/** Starts a session for `userId` and sets the cookie. */
export async function startSession(
  res: Response,
  users: UserRepository,
  userId: number,
  { secure, now = new Date() }: { secure: boolean; now?: Date },
) {
  const token = newToken();
  await users.createSession(
    userId,
    hashToken(token),
    new Date(now.getTime() + SESSION_TTL_MS),
    now,
  );
  setCookie(res, SESSION_COOKIE, token, { maxAgeMs: SESSION_TTL_MS, secure });
}

/** Only same-site paths, so the login cannot be turned into an open redirect. */
export function safeNext(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return undefined;
  if (raw.startsWith('/api/')) return undefined;
  return raw.length <= 200 ? raw : undefined;
}
