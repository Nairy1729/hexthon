import { randomBytes } from "node:crypto";

export const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 32 random bytes as base64url: 43 characters, URL-safe, unguessable. */
export function generateShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function shareExpiry(now: Date): Date {
  return new Date(now.getTime() + SHARE_TTL_MS);
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Rejects anything that cannot be a token before it reaches the database. */
export function isWellFormedToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export function isShareActive(expiresAt: Date | null, now: Date): boolean {
  return expiresAt !== null && expiresAt.getTime() > now.getTime();
}

/** The link as shown to the evaluator. Only the Server Action that created it ever returns this. */
export function shareUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/s/${token}`;
}
