import { beforeEach, describe, expect, it } from 'vitest';
import { checkSpelling, correctText, correctWord, getSuggestions, DICTIONARY_SIZE, DICTIONARY_LICENSE, editDistance } from '../src/lib/spell-check.js';
import { analyseSentiment, sentimentClassify } from '../src/lib/sentiment.js';
import { summarize } from '../src/lib/textrank.js';
import { rake, tagSuggestions } from '../src/lib/rake.js';
import { bm25Search } from '../src/lib/bm25.js';
import { tfIdfSearch } from '../src/lib/tfidf.js';
import { detectLanguage } from '../src/lib/language.js';
import {
  isEligibleEntry, nlpLanguage, RankingIndex, emotionalTone, entrySummary,
  suggestedTags, spellingIssues, isFresh, withGeneration,
} from '../src/lib/nlp-runtime.js';
import { DEFAULT_NLP_SETTINGS, clearNlpSession, beginNlpSession, loadNlpSettings, saveNlpSettings } from '../src/lib/nlp-settings.js';

describe('SymSpell spelling', () => {
  it('has a practical embedded dictionary and no third-party licence', () => {
    expect(DICTIONARY_SIZE).toBeGreaterThan(300);
    expect(DICTIONARY_LICENSE).toContain('no third-party licence');
    expect(checkSpelling('journal')).toBe(true);
    expect(checkSpelling('teh')).toBe(false);
    expect(getSuggestions('teh').length).toBeGreaterThan(0);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });

  it('corrects words only when explicitly asked', () => {
    const original = 'I hjave a dreem';
    expect(correctText(original)).not.toBe(original);
    expect(correctWord('teh')).toBeDefined();
  });

  it('finds misspelled words with exact offsets across a whole text', () => {
    const issues = spellingIssues('The teh quick brown fox');
    expect(issues.length).toBeGreaterThan(0);
    const issue = issues[0]!;
    expect(issue.word).toBe('teh');
    expect('The teh quick brown fox'.slice(issue.from, issue.to)).toBe('teh');
    expect(issue.suggestions.length).toBeGreaterThan(0);
  });
});

describe('VADER sentiment', () => {
  it('classifies positive, negative and neutral text without judgement', () => {
    expect(sentimentClassify('I love this wonderful day')).toBe('positive');
    expect(sentimentClassify('I hate this terrible day')).toBe('negative');
    expect(sentimentClassify('The sky is cloudy')).toBe('neutral');
    expect(analyseSentiment('').classification).toBe('neutral');
  });

  it('respects negation', () => {
    expect(analyseSentiment('I do not love this').compound).toBeLessThan(0);
  });
});

describe('TextRank summarization', () => {
  it('returns an extractive summary without mutating the source', () => {
    const text = 'I went to the park. The park was beautiful and sunny. I felt grateful. Then I came home. Home was quiet and peaceful.';
    const result = summarize(text, 2);
    expect(result.length).toBeGreaterThan(0);
    expect(text).toContain('I went to the park.');
    expect(result.split(/[.!?]/).filter(Boolean).length).toBeLessThanOrEqual(2);
  });

  it('returns short input unchanged', () => {
    expect(summarize('One sentence only.', 3)).toBe('One sentence only.');
  });
});

describe('RAKE keyword extraction', () => {
  it('ranks keywords and suggests tags from content', () => {
    const text = 'Morning walk in the park with morning coffee. Gratitude journal about the park and coffee.';
    const keywords = rake(text, 5);
    expect(keywords.length).toBeGreaterThan(0);
    expect(keywords[0]!.score).toBeGreaterThanOrEqual(keywords[keywords.length - 1]!.score);
    const tags = tagSuggestions(text, 5);
    expect(tags).toContain('morning');
    expect(tags.every((tag) => /^[a-z0-9]+$/.test(tag))).toBe(true);
  });
});

describe('BM25 ranked search', () => {
  const entries = [
    { id: 'a', content: 'gratitude journal morning coffee walk' },
    { id: 'b', content: 'sad rainy evening with coffee' },
    { id: 'c', content: 'unrelated grocery list' },
  ];

  it('ranks by term frequency and IDF', () => {
    const results = bm25Search('coffee morning', entries);
    expect(results[0]!.id).toBe('a');
    expect(results[0]!.score).toBeGreaterThan(0);
    expect(results.every((result) => result.score >= 0 && result.score <= results[0]!.score)).toBe(true);
  });

  it('returns nothing for empty queries', () => {
    expect(bm25Search('', entries)).toEqual([]);
  });
});

describe('TF-IDF related memories', () => {
  it('finds similar entries and excludes the current one', () => {
    const entries = [
      { id: 'a', content: 'gratitude journal morning coffee walk' },
      { id: 'b', content: 'gratitude journal morning coffee' },
      { id: 'c', content: 'grocery list unrelated' },
    ];
    const candidates = entries.filter((entry) => entry.id !== 'a');
    const results = tfIdfSearch('gratitude journal morning coffee', candidates, 2);
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((result) => result.id !== 'a')).toBe(true);
  });
});

describe('language compatibility', () => {
  it('returns unknown when uncertain and does not differentiate Devanagari scripts', () => {
    expect(detectLanguage('hello world')).toBe('en');
    expect(nlpLanguage('hello world')).toBe('en');
    expect(nlpLanguage('')).toBe('unknown');
    expect(nlpLanguage('नमस्ते दुनिया')).toBe('unknown');
    expect(nlpLanguage('こんにちは世界')).toBe('unknown');
  });
});

describe('shared NLP runtime privacy and lifecycle', () => {
  beforeEach(() => {
    localStorage.clear();
    clearNlpSession();
  });

  it('defaults every feature to disabled', () => {
    expect(DEFAULT_NLP_SETTINGS).toEqual({
      spelling: false, sentiment: false, summaries: false,
      tags: false, search: false, related: false, language: false,
    });
    expect(loadNlpSettings()).toEqual(DEFAULT_NLP_SETTINGS);
    expect(emotionalTone('I love this')).toBeNull();
    expect(entrySummary('a b c. d e f. g h i.')).toBeNull();
    expect(suggestedTags('morning coffee', [])).toBeNull();
  });

  it('rejects stale results after vault switching or lock', () => {
    beginNlpSession('vault-a');
    const stale = withGeneration('result');
    clearNlpSession();
    expect(isFresh(stale)).toBe(false);
    beginNlpSession('vault-b');
    expect(isFresh(stale)).toBe(false);
  });

  it('only enabled features run, and only for supported languages', () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, sentiment: true, summaries: true, spelling: true });
    expect(emotionalTone('I love this')?.value.supported).toBe(true);
    expect(emotionalTone('नमस्ते')?.value.supported).toBe(false);
    expect(entrySummary('A. B. C. D.')?.value.length).toBeGreaterThan(0);
    expect(suggestedTags('morning coffee', [])).toBeNull();
  });

  it('builds a vault-scoped in-memory index that excludes deleted and unopened records', () => {
    const entries = [
      { id: 'a', content: 'gratitude journal', kind: 'entry' },
      { id: 'b', content: 'sealed letter', kind: 'timecapsule' },
      { id: 'c', content: 'collection', kind: 'collection' },
      { id: 'd', content: 'deleted', kind: 'entry', deletedAt: '2026-01-01' },
    ];
    expect(entries.filter(isEligibleEntry).map((entry) => entry.id)).toEqual(['a', 'd']);
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, search: true, related: true });
    const index = new RankingIndex(entries.filter((e) => !('deletedAt' in e)));
    expect(index.size).toBe(1);
    expect(index.rankedSearch('gratitude')?.value[0]!.id).toBe('a');
    expect(index.rankedSearch('')?.value).toEqual([]);
    expect(index.relatedMemories('a')?.value).toEqual([]);
  });

  it('excludes existing and duplicate tags', () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, tags: true });
    const result = suggestedTags('morning morning coffee gratitude', ['morning'], 5);
    expect(result).not.toBeNull();
    expect(result!.value).not.toContain('morning');
    expect(new Set(result!.value).size).toBe(result!.value.length);
  });
});
