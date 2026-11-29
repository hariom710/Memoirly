jest.mock('../src/lib/api.js', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
  },
  api: { putEntry: jest.fn() },
}));

import { ApiError, api } from '../src/lib/api.js';
import { localDb } from '../src/lib/db.js';
import { flushOutbox } from '../src/lib/sync.js';

interface Tables {
  entries: Map<string, Record<string, unknown>>;
  outbox: Map<string, Record<string, unknown>>;
}
const tables = (): Tables =>
  (globalThis as typeof globalThis & { __memoirlyTables: Tables }).__memoirlyTables;

const plaintext = 'a very private sentence';
const ciphertext = 'ENCRYPTED_ONLY_payload';

beforeEach(() => {
  tables().outbox.clear();
  tables().entries.clear();
  jest.clearAllMocks();
});

describe('offline outbox', () => {
  it('stores ciphertext only', () => {
    localDb.queue({ date: '2026-01-02', contentCt: ciphertext, foodCt: null, formatVersion: 1, version: 1 });
    const rows = [...tables().outbox.values()];
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).toContain(ciphertext);
    expect(JSON.stringify(rows)).not.toContain(plaintext);
  });

  it('flushes with If-Match and warns on conflict', async () => {
    localDb.queue({ date: '2026-01-02', contentCt: ciphertext, foodCt: null, formatVersion: 1, version: 1 });
    (api.putEntry as jest.Mock).mockResolvedValueOnce({
      date: '2026-01-02', contentCt: ciphertext, foodCt: null, formatVersion: 1, version: 2, updatedAt: 'now',
    });
    const warnings: string[] = [];
    await flushOutbox('token', (message) => warnings.push(message));
    expect(api.putEntry).toHaveBeenCalledWith('token', '2026-01-02', expect.any(Object), 1);
    expect(tables().outbox.size).toBe(0);
    expect(localDb.entry('2026-01-02')?.version).toBe(2);
    expect(warnings).toEqual([]);

    localDb.queue({ date: '2026-01-03', contentCt: ciphertext, foodCt: null, formatVersion: 1, version: 1 });
    (api.putEntry as jest.Mock).mockRejectedValueOnce(new ApiError(409, 'conflict'));
    await flushOutbox('token', (message) => warnings.push(message));
    expect(warnings[0]).toContain('Conflict detected');
    expect(tables().outbox.size).toBe(1);
  });
});
