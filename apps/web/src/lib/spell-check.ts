/** SymSpell - lightweight local spelling correction.
 * Client-side only. No external dictionaries, network requests or model downloads.
 *
 * Dictionary: a curated list of common English words. Individual common words
 * are not copyrightable; this curated arrangement is original to Memoirly and
 * carries no third-party licence obligation. It is intentionally small so the
 * installer stays under the 30 MB gate. "Accept word" never mutates the shared
 * dictionary - accepted words live only in the current editor session.
 */
import { extractTokens } from './text-processing';

/** Common English words (lowercase). Keys and values are identical. */
const WORD_LIST = [
  'the','and','to','of','a','in','is','it','you','that','he','was','for','on','are','as','with','his','they','at',
  'one','had','by','word','but','not','what','all','were','we','when','your','can','said','there','use','an','each',
  'which','she','do','how','their','if','will','up','other','about','out','many','then','them','these','so','some',
  'her','would','into','who','has','have','had','should','now','i','me','my','mine','myself','our','ours','us',
  'him','her','hers','its','them','their','theirs','this','those','am','be','been','being','does','did','doing',
  'or','because','until','while','against','between','through','during','before','after','above','below','from',
  'down','off','over','under','again','further','once','here','where','why','any','both','few','more','most',
  'such','no','nor','only','own','same','than','too','very','just','don','should','today','tomorrow','yesterday',
  'feel','felt','feeling','happy','sad','good','bad','great','love','hate','like','nice','day','week','month','year',
  'time','morning','evening','night','work','home','friend','friends','family','mother','father','sister','brother',
  'child','children','dog','cat','book','read','write','writing','wrote','journal','entry','entries','memory','memories',
  'think','thought','know','knew','see','saw','look','looked','go','went','gone','get','got','make','made','take','took',
  'give','gave','come','came','want','wanted','need','needed','try','tried','play','played','run','ran','walk','walked',
  'talk','talked','say','says','tell','told','ask','asked','help','helped','need','new','old','first','last','next',
  'little','big','small','large','long','short','high','low','right','left','young','good','better','best','worse',
  'really','quite','maybe','perhaps','often','always','never','sometimes','usually','again','still','yet','already',
  'very','much','many','lot','lots','some','more','less','most','enough','almost','maybe','around','perhaps',
  'really','totally','definitely','probably','possibly','suddenly','finally','actually','basically','normally',
  'sorry','thanks','thank','please','hello','hi','bye','yes','okay','ok','well','hmm','wow','oh','ah','hey',
  'because','although','though','however','therefore','also','instead','meanwhile','otherwise','besides',
  'really','amazing','wonderful','awesome','terrible','awful','horrible','beautiful','lovely','enjoyed','enjoy',
  'excited','nervous','anxious','calm','peaceful','angry','mad','glad','proud','grateful','thankful','hopeful',
  'tired','exhausted','sick','healthy','strong','weak','busy','free','fun','boring','interesting','important',
  'special','perfect','wrong','right','true','false','sure','certain','maybe','perhaps','doubt','wonder',
  'person','people','man','woman','boy','girl','baby','teacher','student','doctor','nurse','police','driver',
  'city','town','country','school','college','office','store','park','house','room','door','window','street',
  'road','river','mountain','beach','sea','ocean','sky','sun','moon','star','rain','snow','wind','weather',
  'food','meal','breakfast','lunch','dinner','coffee','tea','water','milk','bread','rice','pizza','fruit',
  'apple','banana','orange','vegetable','meat','fish','chicken','egg','sugar','salt','sweet','sour','spicy',
  'red','blue','green','yellow','black','white','brown','gray','orange','purple','pink','dark','light',
  'one','two','three','four','five','six','seven','eight','nine','ten','hundred','thousand','million',
  'monday','tuesday','wednesday','thursday','friday','saturday','sunday','january','february','march','april',
  'may','june','july','august','september','october','november','december','spring','summer','autumn','winter',
] as const;

/** The embedded dictionary: lowercase word -> itself. */
const embeddedDictionary: Record<string, string> = Object.freeze(
  Object.fromEntries(WORD_LIST.map((word) => [word, word])),
);

/** Number of words in the embedded dictionary (for verification/benchmarks). */
export const DICTIONARY_SIZE: number = Object.keys(embeddedDictionary).length;
/** Licence note: curated common English words, original arrangement, no third-party licence. */
export const DICTIONARY_LICENSE = 'Curated common English words; original arrangement; no third-party licence required.' as const;

/** Levenshtein edit distance between two strings. */
function editDistance(a: string, b: string): number {
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;
  let prev: number[] = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const curr: number[] = [i];
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = curr;
  }
  return prev[m] ?? 0;
}

/** Generate edit-distance-1 variants. */
function edits1(word: string): string[] {
  const result: string[] = [];
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const n = word.length;
  for (let i = 0; i < n; i++) result.push(word.slice(0, i) + word.slice(i + 1));
  for (let i = 0; i <= n; i++) for (const ch of letters) result.push(word.slice(0, i) + ch + word.slice(i));
  for (let i = 0; i < n; i++) for (const ch of letters) if (ch !== word[i]) result.push(word.slice(0, i) + ch + word.slice(i + 1));
  for (let i = 0; i < n - 1; i++) {
    const swapped = word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
    if (swapped !== word) result.push(swapped);
  }
  return result;
}

/** Generate edit-distance-2 variants by applying edits1 twice. */
function edits2(word: string): string[] {
  const result: string[] = [];
  for (const variant of edits1(word)) {
    for (const second of edits1(variant)) result.push(second);
  }
  return result;
}

/** Escape regex special characters. */
function escapeRegex(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** Correct spelling for all tokens in a text (never used automatically by the UI). */
export function correctText(text: string): string {
  if (!text) return text;
  const tokens = extractTokens(text);
  const corrected: string[] = [];
  for (const token of tokens) {
    const clean = token.replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (!clean) { corrected.push(token); continue; }
    const known = embeddedDictionary[clean];
    if (known) { corrected.push(known); continue; }
    const candidate = edits1(clean).find((variant) => Boolean(embeddedDictionary[variant]));
    corrected.push(candidate ? (embeddedDictionary[candidate] ?? clean) : clean);
  }
  let result = text;
  for (let i = 0; i < corrected.length; i++) {
    const token = tokens[i];
    const value = corrected[i];
    if (token && value) result = result.replace(new RegExp(`(${escapeRegex(token)})`, 'i'), value);
  }
  return result;
}

/** Check if a word is spelled correctly against the embedded dictionary. */
export function checkSpelling(word: string): boolean {
  if (!word) return false;
  const clean = word.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!clean) return false;
  // Exact membership only: near-misses are spelling issues to be surfaced,
  // not silently accepted. Suggestions are handled by getSuggestions().
  return Boolean(embeddedDictionary[clean]);
}

/** Ranked spelling suggestions for a word (level 1 then level 2). */
export function getSuggestions(word: string, maxSuggestions: number = 5): string[] {
  if (!word) return [];
  const clean = word.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!clean) return [];
  const suggestions: string[] = [];
  const add = (value: string | undefined) => {
    if (value && !suggestions.includes(value)) suggestions.push(value);
  };
  add(embeddedDictionary[clean]);
  for (const variant of edits1(clean)) {
    if (suggestions.length >= maxSuggestions) break;
    add(embeddedDictionary[variant]);
  }
  if (suggestions.length < maxSuggestions) {
    // Scanning the small embedded dictionary by edit distance is far cheaper
    // than generating every edit-2 variant for longer words.
    const candidates: Array<{ word: string; distance: number }> = [];
    for (const word of Object.keys(embeddedDictionary)) {
      const distance = editDistance(clean, word);
      if (distance > 0 && distance <= 2) candidates.push({ word, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    for (const candidate of candidates) {
      if (suggestions.length >= maxSuggestions) break;
      add(candidate.word);
    }
  }
  return suggestions.slice(0, maxSuggestions);
}

/** Correct a single word using the SymSpell algorithm. */
export function correctWord(word: string, maxEditDistance: number = 2): string {
  if (!word) return word;
  const clean = word.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!clean) return word;
  const known = embeddedDictionary[clean];
  if (known) return known;
  if (maxEditDistance >= 1) {
    const match = edits1(clean).find((variant) => embeddedDictionary[variant]);
    if (match) return embeddedDictionary[match] ?? word;
  }
  if (maxEditDistance >= 2) {
    const match = edits2(clean).find((variant) => embeddedDictionary[variant]);
    if (match) return embeddedDictionary[match] ?? word;
  }
  return word;
}

/** Levenshtein distance (exported for ranking tests and benchmarks). */
export { editDistance };
