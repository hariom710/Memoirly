import type { JournalSource } from './journal-source.js';

export interface DiaryMeta {
  title: string;
  tags: string[];
  category: string;
  mood: string;
  favourite: boolean;
  pinned: boolean;
}

export const EMPTY_DIARY_META: DiaryMeta = {
  title: '', tags: [], category: '', mood: '', favourite: false, pinned: false,
};

const titleFor = (date: string) => `memoirly-diary-meta:${date}`;

/**
 * Diary metadata is persisted as an encrypted v2 draft record. Drafts are not
 * ordinary journal entries, so metadata never appears in browsing or search.
 * Reuses the same encrypted source in server and local modes.
 */
export async function loadDiaryMeta(source: JournalSource, date: string): Promise<DiaryMeta> {
  try {
    const row = (await source.listDrafts(date)).find((draft) => draft.title === titleFor(date));
    if (!row?.content) return { ...EMPTY_DIARY_META };
    const parsed = JSON.parse(row.content) as Partial<DiaryMeta>;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      tags: Array.isArray(parsed.tags) ? parsed.tags.filter((tag): tag is string => typeof tag === 'string') : [],
      category: typeof parsed.category === 'string' ? parsed.category : '',
      mood: typeof parsed.mood === 'string' ? parsed.mood : '',
      favourite: parsed.favourite === true,
      pinned: parsed.pinned === true,
    };
  } catch {
    return { ...EMPTY_DIARY_META };
  }
}

export async function saveDiaryMeta(source: JournalSource, date: string, meta: DiaryMeta): Promise<void> {
  const content = JSON.stringify(meta);
  const row = (await source.listDrafts(date)).find((draft) => draft.title === titleFor(date));
  if (row) {
    await source.updateEntry(row.id, { content });
  } else {
    await source.createEntry(date, {
      title: titleFor(date), content, food: '', tags: [], category: '', mood: '',
      favourite: false, pinned: false, attachments: [],
    });
  }
}
