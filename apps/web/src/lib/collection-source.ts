import type { DataSource } from './data-source.js';

/** Narrow source contract shared by local and server Collections screens. */
export type CollectionSource = Pick<DataSource,
  'createCollection' | 'listCollections' | 'listCollectionEntries' |
  'addEntryToCollection' | 'removeEntryFromCollection' | 'updateCollection' |
  'deleteCollection' | 'listTrash' | 'restoreFromTrash' | 'permanentlyDeleteTrash'>;
