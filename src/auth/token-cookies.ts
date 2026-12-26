import type { CookieOptions, Response } from 'express';
import { ACCESS_TOKEN_COOKIE } from '../common/guards/jwt-auth.guard.js';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export const REFRESH_TOKEN_COOKIE = 'refresh_token';

export interface TokenPair {
  /** JWT, valid for 15 minutes. */
  accessToken: string;
  /** Valid for 7 days, can be used once. */
  refreshToken: string;
}

/** `path` decides which requests carry the cookie. Clearing one needs the same path. */
const options = (path: string): CookieOptions => ({
  path,
  httpOnly: true, // no script in the page can read it
  sameSite: 'strict', // left out of requests that another site starts
  secure: process.env.NODE_ENV === 'production', // HTTPS only
});
const accessOptions = () => options('/api/v1');
const refreshOptions = () => options('/api/v1/auth');

/** Express counts maxAge in milliseconds. */
export function setTokenCookies(res: Response, tokens: TokenPair): void {
  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...accessOptions(),
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...refreshOptions(),
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
  });
}

export function clearTokenCookies(res: Response): void {
  res.clearCookie(ACCESS_TOKEN_COOKIE, accessOptions());
  res.clearCookie(REFRESH_TOKEN_COOKIE, refreshOptions());
}
