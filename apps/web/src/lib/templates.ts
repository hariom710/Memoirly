export interface JournalTemplate {
  id: string;
  name: string;
  body: string;
  builtIn: boolean;
  updatedAt?: string;
  version?: number;
}

/** Public defaults, deliberately not encrypted — they contain no personal text. */
const DEFAULTS: Array<Pick<JournalTemplate, 'id' | 'name' | 'body'>> = [
  { id: 'builtin-daily-reflection', name: 'Daily reflection', body: '## Daily reflection\n\n**What happened today?**\n\n\n**How did I feel?**\n\n\n**What did I learn?**\n\n' },
  { id: 'builtin-gratitude', name: 'Gratitude', body: '## Gratitude\n\n- One thing I am grateful for:\n- A small moment I enjoyed:\n- Someone I appreciate:\n' },
  { id: 'builtin-dreams', name: 'Dreams', body: '## Dream journal\n\n**Dream:**\n\n\n**People and places:**\n\n\n**How it felt:**\n\n' },
  { id: 'builtin-travel', name: 'Travel', body: '## Travel log\n\n**Where I went:**\n\n\n**What I noticed:**\n\n\n**A detail to remember:**\n\n' },
  { id: 'builtin-personal-goals', name: 'Personal goals', body: '## Personal goals\n\n**Goal:**\n\n\n**Why it matters:**\n\n\n**Next step:**\n\n' },
  { id: 'builtin-morning', name: 'Morning journal', body: '## Morning journal\n\n**How I slept:**\n\n\n**Today I intend to:**\n\n' },
  { id: 'builtin-evening', name: 'Evening reflection', body: '## Evening reflection\n\n**What went well:**\n\n\n**What was hard:**\n\n\n**Tomorrow:**\n\n' },
  { id: 'builtin-free-writing', name: 'Free writing', body: '## Free writing\n\n' },
];

export const BUILT_IN_TEMPLATES: JournalTemplate[] = DEFAULTS.map((template) => ({ ...template, builtIn: true }));
