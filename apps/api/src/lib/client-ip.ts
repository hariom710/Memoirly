import type { FastifyRequest } from 'fastify';
import type { Config } from '../config.js';

/**
 * Resolve the client IP explicitly. Forwarded headers are ignored unless
 * TRUST_PROXY_HOPS is a positive hop count or a list of trusted proxy addresses.
 * Fastify's own trustProxy stays false so request.ip is always the socket peer.
 */
export function clientIp(request: FastifyRequest, config: Config): string {
  if (config.trustProxyHops === 0 && config.trustedProxies.length === 0) return request.ip;
  const forwarded = request.headers['x-forwarded-for'];
  if (typeof forwarded !== 'string') return request.ip;
  const parts = forwarded.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return request.ip;

  if (config.trustProxyHops > 0) {
    return parts.length >= config.trustProxyHops
      ? parts[parts.length - config.trustProxyHops]!
      : request.ip;
  }

  // Address list: walk right-to-left through trusted proxies, return the first
  // address that is not one of them.
  let index = parts.length - 1;
  while (index >= 0 && config.trustedProxies.includes(parts[index]!)) index -= 1;
  return index >= 0 ? parts[index]! : parts[0]!;
}
