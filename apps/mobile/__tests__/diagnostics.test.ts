import { createNodeProvider } from '@memoirly/crypto/node-provider';
import { formatDiagnostics, runDiagnostics } from '../src/lib/diagnostics.js';

describe('diagnostics self-test logic', () => {
  it('reports PASS for every known-answer check with a correct provider', async () => {
    const results = await runDiagnostics(createNodeProvider(), 'not-a-stored-password');
    const byName = Object.fromEntries(results.map((result) => [result.name, result.status]));
    expect(byName.ARGON2ID_KAT).toBe('PASS');
    expect(byName.HKDF_KAT).toBe('PASS');
    expect(byName.AES_GCM_KAT).toBe('PASS');
    expect(byName.AES_GCM_ENCRYPT_KAT).toBe('PASS');
    expect(byName.WEB_FIXTURE_DECRYPT).toBe('PASS');
    expect(byName.SQLITE_ROUNDTRIP).toBe('PASS');
    expect(byName.SECURE_STORE).toBe('PASS');
    expect(formatDiagnostics(results)).toContain('ARGON2ID_KAT=PASS');
  }, 60_000);
});
