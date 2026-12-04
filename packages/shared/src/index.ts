import { z } from 'zod/v4';

/** Dates are opaque YYYY-MM-DD strings on both sides of the wire. No Date objects, no timezone shifts. */
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Invalid calendar date');
export const b64urlSchema = z.string().regex(/^[A-Za-z0-9_-]*$/);
export const usernameSchema = z
  .string()
  .min(3)
  .max(32)
  .regex(/^[A-Za-z0-9_.-]+$/);
export const opaqueStringSchema = z.string().min(1);

export const kdfParamsSchema = z.object({
  m: z.number().int().min(8192).max(262144),
  t: z.number().int().min(1).max(10),
  p: z.number().int().min(1).max(8),
  hashLength: z.literal(32),
  salt: b64urlSchema.min(16),
});

export const envelopeSchema = z.object({
  kdf: kdfParamsSchema,
  wrappedDek: b64urlSchema.min(1),
  wrappedDekRecovery: b64urlSchema.min(1),
});

export const registerStartSchema = z.object({
  username: usernameSchema,
  registrationRequest: opaqueStringSchema,
  kind: z.enum(['password', 'recovery']).default('password'),
});

export const registerFinishSchema = z.object({
  username: usernameSchema,
  registrationRecord: opaqueStringSchema,
  recoveryRecord: opaqueStringSchema,
  envelope: envelopeSchema,
});

export const clientTypeSchema = z.enum(['web', 'native']).default('web');

export const loginStartSchema = z.object({
  username: usernameSchema,
  startLoginRequest: opaqueStringSchema,
  kind: z.enum(['password', 'recovery']).default('password'),
  clientType: clientTypeSchema,
});

export const loginFinishSchema = z.object({
  loginId: z.string().uuid(),
  finishLoginRequest: opaqueStringSchema,
});

export const MAX_CONTENT_CT_CHARS = 1_048_576;
export const MAX_FOOD_CT_CHARS = 65_536;

export const entryUpsertSchema = z.object({
  contentCt: b64urlSchema.min(1).max(MAX_CONTENT_CT_CHARS),
  foodCt: b64urlSchema.max(MAX_FOOD_CT_CHARS).nullable(),
  formatVersion: z.number().int().min(1),
});

export const entrySchema = z.object({
  date: dateSchema,
  contentCt: b64urlSchema,
  foodCt: b64urlSchema.nullable(),
  formatVersion: z.number().int(),
  version: z.number().int(),
  updatedAt: z.string(),
});

export const dateListSchema = z.object({
  dates: z.array(dateSchema),
});

/** v2 journal records: the whole entry, including metadata, is ciphertext. */
export const journalKindSchema = z.enum(['entry', 'draft']);
export const journalIdSchema = z.string().uuid();

export const journalEntryUpsertSchema = z.object({
  id: journalIdSchema,
  date: dateSchema,
  kind: journalKindSchema.default('entry'),
  recordCt: b64urlSchema.min(1).max(MAX_CONTENT_CT_CHARS),
  formatVersion: z.number().int().min(2),
});

export const journalEntryUpdateSchema = z.object({
  recordCt: b64urlSchema.min(1).max(MAX_CONTENT_CT_CHARS),
  formatVersion: z.number().int().min(2),
});

export const journalEntrySchema = z.object({
  id: journalIdSchema,
  date: dateSchema,
  kind: z.string(),
  recordCt: b64urlSchema,
  formatVersion: z.number().int(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});

export const journalEntryListSchema = z.object({
  entries: z.array(journalEntrySchema),
});

export const journalRevisionUpsertSchema = z.object({
  id: journalIdSchema,
  entryId: journalIdSchema,
  recordCt: b64urlSchema.min(1).max(MAX_CONTENT_CT_CHARS),
  formatVersion: z.number().int().min(2),
});

export const journalRevisionSchema = z.object({
  id: journalIdSchema,
  entryId: journalIdSchema,
  recordCt: b64urlSchema,
  formatVersion: z.number().int(),
  savedAt: z.string(),
});

export const journalRevisionListSchema = z.object({
  revisions: z.array(journalRevisionSchema),
});

/** Custom templates: name and body are both ciphertext. */
export const journalTemplateUpsertSchema = z.object({
  id: journalIdSchema,
  nameCt: b64urlSchema.min(1).max(MAX_CONTENT_CT_CHARS),
  bodyCt: b64urlSchema.min(1).max(MAX_CONTENT_CT_CHARS),
  formatVersion: z.number().int().min(2),
});

export const journalTemplateSchema = z.object({
  id: journalIdSchema,
  nameCt: b64urlSchema,
  bodyCt: b64urlSchema,
  formatVersion: z.number().int(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const journalTemplateListSchema = z.object({
  templates: z.array(journalTemplateSchema),
});

export const vaultSchema = z.object({
  username: usernameSchema,
  envelope: envelopeSchema,
});

export const changePasswordSchema = z.object({
  wrappedDek: b64urlSchema.min(1),
  envelope: envelopeSchema,
});

export const authRecordSchema = z.object({
  registrationRecord: opaqueStringSchema,
  kind: z.enum(['password', 'recovery']),
});

export const exportSchema = z.object({
  username: usernameSchema,
  envelope: envelopeSchema,
  entries: z.array(entrySchema),
  /** Additive v2 data. Old v1-only readers ignore these fields. */
  journalEntries: z.array(journalEntrySchema).optional(),
  journalTemplates: z.array(journalTemplateSchema).optional(),
});

export const tokenPairSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int().positive(),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(1) });

export const errorSchema = z.object({ error: z.string() });
export const okSchema = z.object({ ok: z.literal(true) });

export type KdfParams = z.infer<typeof kdfParamsSchema>;
export type VaultEnvelopeWire = z.infer<typeof envelopeSchema>;
export type EntryWire = z.infer<typeof entrySchema>;
export type TokenPair = z.infer<typeof tokenPairSchema>;

/** Phase 3 tracker routing metadata. Values remain client-encrypted ciphertext. */
export const TRACKER_KINDS = ['mood', 'habit', 'meal', 'sleep', 'goal', 'gratitude', 'dream', 'expense', 'task', 'milestone', 'timeline'] as const;
export const trackerKindSchema = z.enum(TRACKER_KINDS);
export const trackerIdSchema = z.string().uuid();
export const trackerUpsertSchema = z.object({
  id: trackerIdSchema,
  date: dateSchema,
  kind: trackerKindSchema,
  recordCt: b64urlSchema.min(1).max(MAX_CONTENT_CT_CHARS),
  formatVersion: z.number().int().min(2),
});
export const trackerUpdateSchema = z.object({
  kind: trackerKindSchema,
  recordCt: b64urlSchema.min(1).max(MAX_CONTENT_CT_CHARS),
  formatVersion: z.number().int().min(2),
});
export const trackerSchema = z.object({
  id: trackerIdSchema,
  date: dateSchema,
  kind: trackerKindSchema,
  recordCt: b64urlSchema,
  formatVersion: z.number().int(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const trackerListSchema = z.object({ records: z.array(trackerSchema) });


/** Deterministic id for the ordinary entry produced by opening a capsule.
 * Used by the server so repeated/concurrent opens are idempotent via primary key. */
export function capsuleOpenedEntryId(capsuleId: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < capsuleId.length; i++) {
    const c = capsuleId.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0;
  }
  const hex = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

