import type { DataSource } from './data-source.js';

/** Narrow source contract for the shared Time Capsule screen (local + server). */
export type CapsuleSource = Pick<DataSource,
  'listTimeCapsules' | 'createTimeCapsule' | 'updateTimeCapsule' | 'openTimeCapsule' |
  'moveToTrash' | 'listTrash' | 'restoreFromTrash' | 'permanentlyDeleteTrash'>;
