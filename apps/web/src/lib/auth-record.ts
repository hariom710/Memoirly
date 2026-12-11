import * as opaque from '@serenity-kit/opaque';
import { post, put } from './api.js';

/** Rotate an OPAQUE credential after its vault key wrapper changed. */
export async function rotateAuthRecord(secret: string, kind: 'password' | 'recovery'): Promise<void> {
  await opaque.ready;
  const registration = opaque.client.startRegistration({ password: secret });
  const { registrationResponse } = await post<{ registrationResponse: string }>(
    '/account/auth-record/start',
    { registrationRequest: registration.registrationRequest, kind },
  );
  const { registrationRecord } = opaque.client.finishRegistration({
    clientRegistrationState: registration.clientRegistrationState,
    registrationResponse,
    password: secret,
  });
  await put('/account/auth-record', { registrationRecord, kind });
}
