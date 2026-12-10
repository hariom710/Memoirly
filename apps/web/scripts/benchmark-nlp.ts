/** Lightweight NLP benchmark: synthetic collections of 100, 1,000 and 10,000
 * entries. Measures latency and heap usage for all seven client-side algorithms.
 * Run: pnpm exec tsx scripts/benchmark-nlp.ts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { bm25Search } from '../src/lib/bm25.js';
import { tfIdfSearch } from '../src/lib/tfidf.js';
import { summarize } from '../src/lib/textrank.js';
import { rake, tagSuggestions } from '../src/lib/rake.js';
import { analyseSentiment } from '../src/lib/sentiment.js';
import { spellingIssues, RankingIndex } from '../src/lib/nlp-runtime.js';
import { detectLanguage } from '../src/lib/language.js';
import { DICTIONARY_SIZE } from '../src/lib/spell-check.js';
import { saveNlpSettings, DEFAULT_NLP_SETTINGS } from '../src/lib/nlp-settings.js';

// Minimal localStorage shim so the Node benchmark exercises the same
// enabled-feature code paths as the browser (all features on for measuring).
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => { store.set(key, value); },
  removeItem: (key: string) => { store.delete(key); },
  clear: () => { store.clear(); },
};
saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, search: true, related: true });

interface Entry { id: string; content: string; title: string }

const VOCAB = [
  'gratitude', 'morning', 'coffee', 'park', 'walk', 'quiet', 'peaceful', 'sunny',
  'rainy', 'evening', 'friend', 'family', 'work', 'home', 'beautiful', 'wonderful',
  'thought', 'dream', 'journal', 'memory', 'quiet', 'hopeful', 'tired', 'busy',
];

function makeEntries(count: number): Entry[] {
  const entries: Entry[] = [];
  for (let i = 0; i < count; i++) {
    const words: string[] = [];
    for (let j = 0; j < 60; j++) words.push(VOCAB[(i * 7 + j * 13) % VOCAB.length]!);
    const text = words.join(' ');
    entries.push({
      id: `entry-${i}`,
      title: `Entry ${i}`,
      content: `${text}. ${text}. I felt grateful about the morning walk. The park was peaceful and sunny.`,
    });
  }
  return entries;
}

function measure<T>(run: () => T): { ms: number; value: T } {
  const start = performance.now();
  const value = run();
  return { ms: performance.now() - start, value };
}

const results: Record<string, unknown> = {
  generatedAt: new Date().toISOString(),
  dictionarySize: DICTIONARY_SIZE,
  runs: [] as unknown[],
};

for (const count of [100, 1_000, 10_000]) {
  const entries = makeEntries(count);
  const query = 'gratitude morning coffee park';
  const sample = entries[0]!;
  const heapBefore = process.memoryUsage().heapUsed;

  const bm25 = measure(() => bm25Search(query, entries));
  const tfidf = measure(() => tfIdfSearch(query, entries, 5));
  const summary = measure(() => summarize(sample.content, 3));
  const rakeRun = measure(() => rake(sample.content, 5));
  const tags = measure(() => tagSuggestions(sample.content, 5));
  const tone = measure(() => analyseSentiment(sample.content));
  const spelling = measure(() => spellingIssues(sample.content));
  const language = measure(() => detectLanguage(sample.content));
  // Cached vault-scoped index (the path used by the actual UI).
  const index = new RankingIndex(entries);
  const bm25Cached = measure(() => index.rankedSearch(query));
  const tfidfCached = measure(() => index.relatedMemories(entries[1]!.id));

  const heapAfter = process.memoryUsage().heapUsed;
  const run = {
    entries: count,
    bm25Ms: Number(bm25.ms.toFixed(2)),
    bm25CachedMs: Number(bm25Cached.ms.toFixed(2)),
    bm25Results: bm25.value.length,
    tfidfMs: Number(tfidf.ms.toFixed(2)),
    tfidfCachedMs: Number(tfidfCached.ms.toFixed(2)),
    tfidfResults: tfidf.value.length,
    textRankMs: Number(summary.ms.toFixed(2)),
    rakeMs: Number(rakeRun.ms.toFixed(2)),
    tagSuggestionsMs: Number(tags.ms.toFixed(2)),
    sentimentMs: Number(tone.ms.toFixed(2)),
    spellingMs: Number(spelling.ms.toFixed(2)),
    languageMs: Number(language.ms.toFixed(2)),
    heapDeltaMB: Number(((heapAfter - heapBefore) / (1024 * 1024)).toFixed(2)),
  };
  (results.runs as unknown[]).push(run);
  console.log(JSON.stringify(run));
}

mkdirSync('test-results', { recursive: true });
writeFileSync('test-results/nlp-benchmark.json', JSON.stringify(results, null, 2));
console.log('Wrote test-results/nlp-benchmark.json');
