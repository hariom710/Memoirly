import type { CryptoProvider } from '@memoirly/crypto';

export const VAULT_FORMAT_VERSION = 1;
export const RECORD_FORMAT_VERSION = 1;
export const RECORD_FORMAT_VERSION_V2 = 2;
export const BACKUP_FORMAT_VERSION = 1;
export const HEADER_KEY = 'header';
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
export const VAULT_ID_BYTES = 16;
export const SALT_BYTES = 16;
export const KEY_BYTES = 32;
/** Replaces the old fixed 5 MB gate. Still bounded: no unlimited imports. */
export const MAX_BACKUP_BYTES = 512 * 1024 * 1024;
export const LEGACY_MAX_BACKUP_BYTES = 5 * 1024 * 1024;
/** Single encrypted record (and future attachment) ceiling. */
export const MAX_RECORD_BYTES = 25 * 1024 * 1024;
/** Streaming framing unit for large records and backups. */
export const BACKUP_CHUNK_BYTES = 1024 * 1024;
/** Bounds work even when the total byte cap is raised. */
export const MAX_BACKUP_RECORDS = 20_000;

export const KDF_BOUNDS = {
  m: { min: 8192, max: 262144 },
  t: { min: 1, max: 10 },
  p: { min: 1, max: 8 },
} as const;

export interface VaultHeader {
  formatVersion: 1;
  vaultId: string;
  kdf: { m: number; t: number; p: number; hashLength: 32; salt: string };
  wrappedDek: string;
  wrappedDekRecovery: string;
}

export interface Entry {
  date?: string;
  content?: string;
  food?: string;
  updatedAt: string;
  /** Stable opaque id for v2 records; absent on legacy one-per-day entries. */
  id?: string;
  title?: string;
  tags?: string[];
  category?: string;
  mood?: string;
  favourite?: boolean;
  pinned?: boolean;
  /** Record kind; absent means legacy `entry`. */
  kind?: string;
  /** Canonical body format; absent means legacy plain text. */
  contentFormat?: string;
  createdAt?: string;
  /** Optional list of attached attachment IDs. */
  attachments?: string[];
  /** Opening date for Time Capsules (yyyy-mm-dd). */
  openingDate?: string;
  /** Set when a Time Capsule has been opened; prevents duplicate opening. */
  openedAt?: string;
  /** Deterministic id of the ordinary entry produced by opening this capsule. */
  openedEntryId?: string;
  /** List of entry IDs in this Collection. */
  entryIds?: string[];
  /** Description for Collections. */
  description?: string;
  /** Cover attachment ID for Collections. */
  coverAttachmentId?: string;
}

export interface NewEntryInput {
  title?: string;
  content: string;
  contentFormat?: string;
  food?: string;
  tags?: string[];
  category?: string;
  mood?: string;
  favourite?: boolean;
  pinned?: boolean;
  /** Opaque attachment ids owned by this entry (ciphertext records elsewhere). */
  attachments?: string[];
}

export const ENTRY_KIND = 'entry';
export const DRAFT_KIND = 'draft';
export const REVISION_KIND = 'revision';
export const TRASH_KIND = 'trash';
export const TEMPLATE_KIND = 'template';
export const MOOD_KIND = 'mood';
export const HABIT_KIND = 'habit';
export const MEAL_KIND = 'meal';
export const SLEEP_KIND = 'sleep';
export const GOAL_KIND = 'goal';
export const GRATITUDE_KIND = 'gratitude';
export const DREAM_KIND = 'dream';
export const EXPENSE_KIND = 'expense';
export const TASK_KIND = 'task';
export const MILESTONE_KIND = 'milestone';
export const TIMELINE_KIND = 'timeline';
export const ATTACHMENT_KIND = 'attachment';
export const ATTACHMENT_CHUNK_KIND = 'attachment-chunk';
/** Time Capsule records; not ordinary journal entries. */
export const TIMECAPSULE_KIND = 'timecapsule';
/** Memory Collection records; not ordinary journal entries. */
export const COLLECTION_KIND = 'collection';
/** All v2 record kinds the backup importer knows how to re-encrypt. */
/** Encrypted private user profile; never written outside the vault. */
export const PROFILE_KIND = 'profile';
export const ALL_RECORD_KINDS = [ENTRY_KIND, DRAFT_KIND, REVISION_KIND, TRASH_KIND, TEMPLATE_KIND, MOOD_KIND, HABIT_KIND, MEAL_KIND, SLEEP_KIND, GOAL_KIND, GRATITUDE_KIND, DREAM_KIND, EXPENSE_KIND, TASK_KIND, MILESTONE_KIND, TIMELINE_KIND, ATTACHMENT_KIND, ATTACHMENT_CHUNK_KIND, TIMECAPSULE_KIND, COLLECTION_KIND, PROFILE_KIND] as const;
export const MAX_ENTRY_BODY_BYTES = 1_048_576;

export interface UnlockedKeys {
  vaultId: Uint8Array;
  content: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  food: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  metadata: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  idSubkey: Uint8Array;
}

/** Value type for a mood record. */
export interface MoodValue {
  date: string;
  mood: string;
  intensity?: number;
  notes?: string;
  createdAt: string;
}

/** Value type for a habit record. */
export interface HabitValue {
  date: string;
  name: string;
  recurrence?: string;
  completed?: boolean;
  createdAt: string;
}

/** Value type for a meal record. */
export interface MealValue {
  date: string;
  name: string;
  category?: string;
  timeOfDay?: string;
  notes?: string;
  createdAt: string;
}

/** Value type for a sleep record. */
export interface SleepValue {
  date: string;
  bedtime: string;
  wakeTime: string;
  durationMinutes: number;
  quality?: string;
  createdAt: string;
}

/** Value type for a goal record. */
export interface GoalValue {
  date: string;
  target: string;
  deadline: string;
  progress?: number;
  milestones?: string[];
  createdAt: string;
}

/** Value type for a gratitude record. */
export interface GratitudeValue {
  date: string;
  text: string;
  createdAt: string;
}

/** Value type for a dream record. */
export interface DreamValue {
  date: string;
  recall?: string;
  fragments?: string;
  lucid?: boolean;
  createdAt: string;
}

/** Value type for an expense record. */
export interface ExpenseValue {
  date: string;
  amount: number;
  currency: string;
  category?: string;
  vendor?: string;
  createdAt: string;
}

/** Value type for a task record. */
export interface TaskValue {
  date: string;
  priority?: string;
  completed?: boolean;
  deadline?: string;
  recurrence?: string;
  createdAt: string;
}

/** Value type for a milestone record. */
export interface MilestoneValue {
  date: string;
  title: string;
  achieved?: boolean;
  achievedAt?: string;
  createdAt: string;
}

/** Value type for a timeline record. */
export interface TimelineValue {
  date: string;
  event: string;
  description?: string;
  createdAt: string;
}

/** Value type for an attachment record. The manifest fields bind the chunk set. */
export interface AttachmentValue {
  date: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  thumbnailBase64?: string;
  createdAt: string;
  /** Expected number of chunks, recorded by bindAttachmentManifest. */
  chunkCount?: number;
  /** SHA-256 hex of the whole original file, recorded by bindAttachmentManifest. */
  contentHash?: string;
}

/** Value type for an attachment chunk record. The enclosing record is AES-256-GCM
 * encrypted with a fresh IV and an AAD bound to the vault, record id and kind. */
export interface AttachmentChunkValue {
  /** Owning attachment id; every chunk is bound to it via both value and AAD. */
  attachmentId: string;
  chunkIndex: number;
  totalChunks: number;
  contentHash: string; // hex-encoded SHA-256 hash of this chunk's plaintext
  data: string; // base64url of the chunk bytes; ciphertext only at rest via the record
  aad: string; // base64url identity marker (attachment id + index), authenticated in the record
  name: string;
  sizeBytes: number;
}

/** Maximum bytes per chunk (1 MiB, tuned for bounded-memory processing). */
export const MAX_CHUNK_BYTES = 1_048_576;
/** Maximum total attachment size (50 MiB). */
export const MAX_ATTACHMENT_BYTES = 52_428_800;
/** Maximum number of chunks per attachment (capped at 50 for bounded memory). */
export const MAX_CHUNKS_PER_ATTACHMENT = 50;
