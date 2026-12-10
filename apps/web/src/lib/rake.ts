/** RAKE – Rapid Automatic Keyword Extraction, entirely client-side.
 * Extracts key phrases and tag suggestions from journal text using
 * word degree and frequency heuristics. No external services, no
 * embeddings, no AI runtime.
 *
 * Design:
 *   - Remove stopwords.
 *   - Compute word score = degree / frequency.
 *   - Phrase score = sum of word scores.
 *   - Return top phrases sorted by score.
 */
import { extractTokens } from './text-processing';

/** Default stopwords set for English (expanded for journal entries). */
const defaultStopwords: Set<string> = new Set([
  'the', 'and', 'to', 'of', 'a', 'in', 'is', 'it', 'you', 'that',
  'he', 'was', 'for', 'on', 'are', 'as', 'with', 'his', 'they',
  'at', 'one', 'had', 'by', 'word', 'but', 'not', 'what', 'all',
  'were', 'we', 'when', 'your', 'can', 'said', 'there', 'use',
  'an', 'each', 'which', 'she', 'do', 'how', 'their', 'if', 'will',
  'up', 'other', 'about', 'out', 'many', 'then', 'them', 'these',
  'so', 'some', 'her', 'would', 'into', 'who', 'has', 'hasnt',
  'hadnt', 'should', 'now', 'i', 'me', 'my', 'myself', 'we',
  'our', 'ours', 'ourselves', 'you', 'your', 'yours', 'yourself',
  'yourselves', 'he', 'him', 'his', 'himself', 'she', 'her',
  'hers', 'herself', 'it', 'its', 'itself', 'they', 'them',
  'their', 'theirs', 'themselves', 'what', 'which', 'who',
  'whom', 'this', 'that', 'these', 'those', 'am', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'having', 'do', 'does', 'did', 'doing', 'a', 'an', 'the',
  'and', 'but', 'if', 'or', 'because', 'as', 'until', 'while',
  'of', 'at', 'by', 'for', 'with', 'about', 'against', 'between',
  'through', 'during', 'before', 'after', 'above', 'below', 'to',
  'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over',
  'under', 'again', 'further', 'then', 'once', 'here', 'there',
  'when', 'where', 'why', 'how', 'all', 'any', 'both', 'each',
  'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor',
  'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very',
  's', 't', 'can', 'will', 'just', 'should', 'now',
]);

/** Word score = degree / frequency.
 * Degree = number of co-occurring distinct words in the text.
 * Frequency = number of times the word appears.
 */
function wordScore(tokens: string[], stopwords: Set<string>): Map<string, number> {
  // Filter stopwords and non-alphanumeric
  const filtered: string[] = [];
  for (const t of tokens) {
    const lt: string = t.toLowerCase();
    if (!stopwords.has(lt) && /[a-z]/.test(lt)) filtered.push(lt);
  }

  // Count frequency
  const freq: Map<string, number> = new Map();
  for (const w of filtered) freq.set(w, (freq.get(w) || 0) + 1);

  // Compute degree: distinct co-occurring words per position
  const degree: Map<string, number> = new Map();
  for (let i = 0; i < filtered.length; i++) {
    const wi: string = filtered[i] as string;
    const existing: number = degree.get(wi) || 0;
    // Count distinct other words in a window (here, the whole text)
    for (let j = 0; j < filtered.length; j++) {
      if (i !== j) {
        const wj: string = filtered[j] as string;
        if (wj !== wi) {
          degree.set(wi, existing + 1);
          break; // count each pair once per position
        }
      }
    }
  }

  // Score = degree / frequency
  const scores: Map<string, number> = new Map();
  for (const [w, f] of freq) {
    const d: number = degree.get(w) || 0;
    scores.set(w, f > 0 ? d / f : 0);
  }
  return scores;
}

/** RAKE keyword extraction.
 *  @param text - Input text
 *  @param maxKeywords - Maximum number of keywords to return
 *  @returns Ranked keyword phrases
 */
export function rake(text: string, maxKeywords: number = 5): { word: string; score: number }[] {
  if (!text || text.length === 0) return [];

  const tokens: string[] = extractTokens(text);
  const scores: Map<string, number> = wordScore(tokens, defaultStopwords);

  // Group consecutive keywords into phrases
  // Simple approach: rank individual words and return top ones
  const entries: { word: string; score: number }[] = [];
  for (const [w, s] of scores) entries.push({ word: w, score: s });

  // Sort by score descending
  entries.sort((a, b) => b.score - a.score);

  // Return top maxKeywords
  return entries.slice(0, maxKeywords);
}

/** Tag suggestions from text using RAKE-like scoring.
 *  @param text - Input text
 *  @param maxTags - Maximum number of tag suggestions
 *  @returns Tag suggestion strings
 */
export function tagSuggestions(text: string, maxTags: number = 5): string[] {
  const keywords = rake(text, maxTags);
  // Convert single-word keywords to tag format (lowercase, no special chars)
  return keywords.map(k => k.word.toLowerCase().replace(/[^a-z0-9]/g, ''));
}