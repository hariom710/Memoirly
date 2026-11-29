import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

function runCsrf(
  app: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  return new Promise((resolve, reject) => {
    app.csrfProtection(request, reply, (error?: Error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

/** Native clients send no ambient cookies, so there is nothing to forge. */
export async function csrfUnlessNative(
  app: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (request.headers['x-client-type'] === 'native' && !request.headers.cookie) return;
  await runCsrf(app, request, reply);
}

export async function csrfUnlessBearer(
  app: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const authorization = request.headers.authorization;
  // A bearer token is only CSRF-free when the request carries no ambient cookie.
  // With a cookie present, browser-origin CSRF is possible, so verify the token.
  if (
    typeof authorization === 'string' &&
    authorization.startsWith('Bearer ') &&
    !request.headers.cookie
  ) return;
  await runCsrf(app, request, reply);
}
