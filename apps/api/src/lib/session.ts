import { createHmac, randomBytes } from 'node:crypto';
import type { FastifyReply } from 'fastify';
import { loadConfig } from '../config.js';

const SESSION_TTL_SECONDS = 24 * 60 * 60;

export function newSessionId(): string {
  return randomBytes(32).toString('base64url');
}

/** HMAC with SESSION_SECRET, so a stolen database dump cannot verify a session id offline. */
export function hashSessionId(id: string): string {
  return createHmac('sha256', loadConfig().sessionSecret).update(id).digest('hex');
}

export function sessionExpiry(): Date {
  return new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
}

export function setSessionCookie(reply: FastifyReply, id: string, isProduction: boolean): void {
  void reply.setCookie('sid', id, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(reply: FastifyReply, isProduction: boolean): void {
  void reply.clearCookie('sid', {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: '/',
  });
}
