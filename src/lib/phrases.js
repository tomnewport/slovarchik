// Pure, framework-free helpers for the phrase drill. The "phrase bank" is the
// set of usage examples every word carries; these helpers turn a target phrase
// into the pieces each level needs — word tokens for the build-the-sentence
// game and a letter-by-letter sequence for the guided keyboard — and grade
// answers leniently, forgiving punctuation, case, stress and the usual ё/е slip.
import { stripStress, foldYo, sameIgnoringHyphens } from './text.js'
import { sample, shuffle } from './quiz.js'

/** Lowercase alphabets offered by the guided keyboards. */
export const RU_LETTERS = [...'абвгдежзийклмнопрстуфхцчшщъыьэюя']
export const EN_LETTERS = [...'abcdefghijklmnopqrstuvwxyz']

/**
 * True when a phrase is written as a question. Detected purely from
 * punctuation: a trailing "?" (allowing closing quotes/brackets after it).
 * Used to surface a visual "this is a question" cue in listen mode, where the
 * learner only hears the phrase and browser TTS rarely renders the rising
 * question intonation clearly (#514).
 * @param {string} phrase
 * @returns {boolean}
 */
export function isQuestion(phrase) {
  return /\?['"»”’)\]]*\s*$/.test(String(phrase ?? '').trim())
}

/** Split a phrase into whitespace-separated word tokens (punctuation kept). */
export function phraseTokens(phrase) {
  return String(phrase ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

/**
 * The lowercase letter/space sequence a learner actually types: stress marks
 * removed, punctuation dropped and whitespace collapsed. ё is *preserved* so the
 * guided keyboard walks the learner through the real letter; the leniency that
 * treats ё/е as equal is applied separately at grading time (see foldYo).
 * @param {string} phrase
 * @returns {string}
 */
export function typingSequence(phrase) {
  return stripStress(String(phrase ?? ''))
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// A hyphen between two letters — part of the word (по-русски, кто-то), as
// opposed to a dash standing between words.
const WORD_HYPHEN = /(?<=\p{L})[-\u2010\u2011](?=\p{L})/gu

/**
 * Like {@link typingSequence}, but keeping the hyphens inside words
 * («мы говорим по-русски»). It is what the on-screen keyboard walks the learner
 * through (it has a hyphen key), and what grading uses to tell an omitted
 * hyphen from a missing word. `typingSequence` itself stays hyphen-free: it
 * keys stored data (the presented-phrase set) that must not change shape.
 * @param {string} phrase
 * @returns {string}
 */
export function keyboardSequence(phrase) {
  return stripStress(String(phrase ?? ''))
    .toLowerCase()
    .replace(WORD_HYPHEN, '-')
    .replace(/[^\p{L}\s-]/gu, '')
    // A hyphen left standing between words (a dash typed as "-") is not part
    // of either word.
    .replace(/(?<!\p{L})-|-(?!\p{L})/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * A translation with its bracketed notes removed. «Как тебя́ зову́т?» is "What
 * is your name? (informal)", and the note tells the learner which "you" the
 * Russian used — it is not part of the translation, so it is never a tile to
 * place nor a word the answer must contain (#783). The feedback still shows the
 * sentence with its note.
 * @param {string} phrase
 * @returns {string}
 */
export function withoutNotes(phrase) {
  return String(phrase ?? '').replace(/\s*\([^)]*\)/g, ' ')
}

/**
 * Strip standalone English articles ("a", "an", "the") from a normalised
 * sequence so that wrong or missing articles in English translations of Russian
 * phrases are never counted as errors (Russian has no articles).
 *
 * `seq` is expected to be the output of {@link typingSequence}: already
 * lowercased, stress-stripped and whitespace-collapsed — so the regex only
 * needs to handle clean lowercase ASCII/Cyrillic input.
 *
 * If the entire phrase collapses to an empty string (e.g. a target of just
 * "a"), the original sequence is returned so that a single-article phrase can
 * still be answered correctly.
 * @param {string} seq
 * @returns {string}
 */
function stripArticles(seq) {
  const stripped = seq.replace(/\b(a|an|the)\b\s*/g, '').replace(/\s+/g, ' ').trim()
  return stripped || seq
}

/**
 * Grade a phrase answer, ignoring punctuation, case, stress, ё/е and English
 * articles (since Russian has no articles, any choice of article is acceptable).
 * `target` may be a single string or a list of accepted renderings (a phrase
 * can have several valid English translations — see `en_alt` in the vocab); the
 * answer is correct if it matches any of them.
 * @param {string} input
 * @param {string|string[]} target
 * @returns {boolean}
 */
export function phraseCorrect(input, target) {
  return matchedTarget(input, target) !== null
}

/** The grading key: hyphens inside words kept, everything else folded. */
function gradingKey(phrase) {
  return foldYo(stripArticles(keyboardSequence(withoutNotes(phrase))))
}

/**
 * The accepted rendering `input` matches, or null. A hyphen inside a word may
 * be typed, spaced or left out — «по русски» and «порусски» both pass for
 * «по-русски» — since a phone keyboard rarely has one handy; the drill then
 * reminds the learner (see {@link omittedHyphens}).
 * @param {string} input
 * @param {string|string[]} target
 * @returns {string|null}
 */
function matchedTarget(input, target) {
  const got = gradingKey(input)
  const targets = Array.isArray(target) ? target : [target]
  return (
    targets.find((t) => {
      const wanted = gradingKey(t)
      if (!wanted.length) return false
      // A hyphen the learner typed where the answer joins the words still
      // folds away, as it always has.
      return got.replace(/-/g, '') === wanted.replace(/-/g, '') || sameIgnoringHyphens(got, wanted)
    }) ?? null
  )
}

/**
 * The hyphenated words of the accepted answer that a *correct* answer wrote
 * without their hyphen — «по русски» for «по-русски». The answer still passes;
 * this is the reminder of where the hyphen goes. Words come back as the target
 * spells them (stress kept, surrounding punctuation dropped), each once.
 * Empty when the answer was wrong or every hyphen was typed.
 * @param {string} input
 * @param {string|string[]} target
 * @returns {string[]}
 */
export function omittedHyphens(input, target) {
  const matched = matchedTarget(input, target)
  if (matched === null) return []
  const typed = new Set(gradingKey(input).split(' '))
  const out = []
  for (const token of phraseTokens(withoutNotes(matched))) {
    const word = token.replace(/^[^\p{L}]+|[^\p{L}\u0301]+$/gu, '')
    const key = foldYo(keyboardSequence(word))
    if (!key.includes('-') || typed.has(key) || out.includes(word)) continue
    out.push(word)
  }
  return out
}

// A word as the reminders see it: letters (stress marks included) joined by
// any hyphens inside it. Everything between two words is that gap's punctuation.
const STRESS = '\u0301\u0341\u00B4\u02CA'
const WORD_RE = new RegExp(`[\\p{L}${STRESS}]+(?:[-\\u2010\\u2011][\\p{L}${STRESS}]+)*`, 'gu')
const ANY_HYPHEN = /[-\u2010\u2011]/g

/** A text's words and the gaps around them (gaps[i] precedes words[i]). */
function wordsAndGaps(text) {
  const s = String(text ?? '')
  const words = []
  const gaps = []
  let last = 0
  for (const m of s.matchAll(WORD_RE)) {
    gaps.push(s.slice(last, m.index))
    words.push(m[0])
    last = m.index + m[0].length
  }
  gaps.push(s.slice(last))
  return { words, gaps }
}

const wordKey = (w) => foldYo(stripStress(w).toLowerCase()).replace(ANY_HYPHEN, '')

/**
 * Line the learner's words up with the answer's: for each answer word, the
 * index of the first typed word it starts at and the index after its last
 * («по русски» is two typed words for one answer word). Null when the two
 * don't line up word for word, which a correct answer always does.
 */
function alignWords(typed, wanted) {
  const spans = []
  let j = 0
  for (const w of wanted) {
    const key = wordKey(w)
    const start = j
    let acc = ''
    while (j < typed.length && acc.length < key.length) acc += wordKey(typed[j++])
    if (acc !== key) return null
    spans.push([start, j])
  }
  return j === typed.length ? spans : null
}

const COMMA = /,/
const DASH = /[—–]|(^|\s)-(\s|$)/
const ANY_DASH = /[—–-]/
const QUOTE = /[«»"“”„]/
const END_MARKS = [
  { re: /\?/, name: 'question mark' },
  { re: /!/, name: 'exclamation mark' },
  { re: /…|\.\.\./, name: 'ellipsis' },
  { re: /\./, name: 'full stop' },
]

/**
 * What a *correct* answer got right but wrote loosely. Grading forgives a
 * missing hyphen (always), and ё typed as е, commas, dashes, quotation marks
 * and the closing punctuation (by ignoring punctuation and folding ё) — the
 * answer passes, and these say what it left out, each as one line:
 * "Mind the comma: зна́ю, что". Empty when the answer was wrong, or right in
 * every one of these. Stress marks, case and English articles are forgiven
 * without a reminder.
 * @param {string} input
 * @param {string|string[]} target
 * @returns {string[]}
 */
export function answerReminders(input, target) {
  const matched = matchedTarget(input, target)
  if (matched === null) return []
  const notes = []
  const hyphens = omittedHyphens(input, target)
  if (hyphens.length) notes.push(`Mind the hyphen: ${hyphens.join(', ')}`)

  const want = wordsAndGaps(withoutNotes(matched))
  const got = wordsAndGaps(input)
  const spans = alignWords(got.words, want.words)
  if (!spans) return notes
  const n = want.words.length
  // The typed gap standing where the answer's gap i stands.
  const gotGap = (i) => (i < n ? got.gaps[spans[i][0]] : got.gaps[got.gaps.length - 1])

  const yo = []
  want.words.forEach((w, i) => {
    const count = (s) => (s.toLowerCase().match(/ё/g) ?? []).length
    const typed = got.words.slice(spans[i][0], spans[i][1]).join('')
    if (count(w) > count(typed)) yo.push(w)
  })
  if (yo.length) notes.push(`Mind the ё: ${[...new Set(yo)].join(', ')}`)

  const commas = []
  const dashes = []
  let quotes = false
  for (let i = 0; i <= n; i++) {
    const wanted = want.gaps[i]
    const typed = gotGap(i)
    if (QUOTE.test(wanted) && !QUOTE.test(typed)) quotes = true
    if (i === 0 || i === n) {
      if (i === 0 && DASH.test(wanted) && !ANY_DASH.test(typed)) dashes.push(`— ${want.words[0]}`)
      continue
    }
    const pair = (mark) => `${want.words[i - 1]}${mark}${want.words[i]}`
    if (COMMA.test(wanted) && !COMMA.test(typed)) commas.push(pair(', '))
    if (DASH.test(wanted) && !ANY_DASH.test(typed)) dashes.push(pair(' — '))
  }
  if (commas.length) notes.push(`Mind the comma: ${commas.join('; ')}`)
  if (dashes.length) notes.push(`Mind the dash: ${dashes.join('; ')}`)
  if (quotes) notes.push('Mind the quotation marks: «…»')

  const end = END_MARKS.find((m) => m.re.test(want.gaps[n]))
  if (end && n > 0 && !end.re.test(gotGap(n))) notes.push(`Mind the ${end.name} at the end`)
  return notes
}

/**
 * Split a normalised, article-stripped sequence into a word → count multiset.
 * @param {string} phrase
 * @returns {Map<string, number>}
 */
function wordBag(phrase) {
  const seq = foldYo(stripArticles(typingSequence(withoutNotes(phrase))))
  const bag = new Map()
  for (const w of seq.split(' ').filter(Boolean)) bag.set(w, (bag.get(w) ?? 0) + 1)
  return bag
}

function sameBag(a, b) {
  if (a.size !== b.size) return false
  for (const [word, count] of a) {
    if (b.get(word) !== count) return false
  }
  return true
}

/**
 * Grade a word-bank "assemble" answer order-insensitively: correct if the
 * answer uses exactly the same multiset of words as the target (or one of its
 * alternates), regardless of order. English word order is far freer than
 * Russian, so when the learner is just placing a fixed bank of tiles — rather
 * than typing a phrase from scratch, where order is the skill being tested —
 * any valid reordering should be accepted rather than only the one curated
 * rendering (see `en_alt`/#267). Punctuation, case, stress, ё/е and articles
 * are folded exactly as in {@link phraseCorrect}.
 * @param {string} input
 * @param {string|string[]} target
 * @returns {boolean}
 */
export function phraseCorrectBagOfWords(input, target) {
  const got = wordBag(input)
  const targets = Array.isArray(target) ? target : [target]
  return targets.some((t) => {
    const wanted = wordBag(t)
    return wanted.size > 0 && sameBag(got, wanted)
  })
}

/**
 * Whether the word being assessed in a phrase-spelling exercise was itself
 * spelled correctly, regardless of mistakes elsewhere in the phrase.
 * `targetTokens` are the word's normalised surface form(s) as they appear in the
 * target phrase (see {@link wordTokensInPhrase}); the answer must contain each of
 * them at least as many times (so a word appearing twice must be right both
 * times). Stress, case and ё/е are folded exactly as in {@link phraseCorrect}.
 *
 * Returns `null` when there are no target tokens to check against, so the caller
 * can fall back to the whole-phrase grade rather than wrongly sparing the word.
 * @param {string} input             the learner's typed answer
 * @param {string[]} [targetTokens]  the assessed word's normalised forms
 * @returns {boolean|null}
 */
export function assessedWordCorrect(input, targetTokens) {
  if (!targetTokens?.length) return null
  const typed = foldYo(typingSequence(input)).split(' ').filter(Boolean)
  const have = new Map()
  for (const t of typed) have.set(t, (have.get(t) ?? 0) + 1)
  const need = new Map()
  for (const t of targetTokens) need.set(t, (need.get(t) ?? 0) + 1)
  for (const [t, n] of need) {
    if ((have.get(t) ?? 0) < n) return false
  }
  return true
}

/**
 * The next character the learner should type given what they have so far.
 * Returns '' once the phrase is complete; ' ' at a word boundary.
 * @param {string} target
 * @param {string} typed   what the learner has typed (lowercase letters/spaces)
 * @returns {string}
 */
export function nextChar(target, typed) {
  // Count only what the sequence holds: a comma or a dash the learner typed
  // (the keyboard has keys for them) must not push the hint out of step.
  const sofar = stripStress(String(typed ?? ''))
    .replace(/[^\p{L}\s-]/gu, '')
    .replace(/(?<!\p{L})-|-(?!\p{L}|$)/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/^ /, '')
  return keyboardSequence(target)[sofar.length] ?? ''
}

/**
 * Keys to highlight on the guided keyboard: the correct next letter plus
 * `extra` random decoys. The space is just another key — it can be the correct
 * next key (a word boundary) or one of the decoys — so it joins `letters` in the
 * candidate pool and the spacebar lights up like any other hint. `rng` is
 * injectable for deterministic tests. Five decoys (six keys lit) keeps the hint
 * a nudge rather than a giveaway now that it's only offered on the second try.
 * @param {string} next
 * @param {string[]} letters
 * @param {number} [extra]
 * @param {() => number} [rng]
 * @returns {string[]}
 */
export function hintKeys(next, letters, extra = 5, rng = Math.random) {
  if (!next) return []
  const pool = [...letters, ' ']
  const decoys = shuffle(
    pool.filter((l) => l !== next),
    rng,
  ).slice(0, Math.max(0, extra))
  return shuffle([next, ...decoys], rng)
}

/** ё/е-folding, case-insensitive character equality — the same leniency the
 * grader applies, so a ё/е slip is never flagged as a spelling error. */
function sameLetter(a, b) {
  return foldYo(String(a).toLowerCase()) === foldYo(String(b).toLowerCase())
}

/**
 * Align a learner's typed attempt against the correct answer and mark where it
 * went wrong — without revealing the correct letters, so a second attempt is
 * still a spelling. Returns one cell per character of the *typed* attempt, plus
 * a gap cell for each letter the learner omitted:
 *
 *   { type: 'ok',    char }  — a character typed correctly
 *   { type: 'wrong', char }  — a wrong or extra character the learner typed
 *   { type: 'gap',   char: '' } — a letter is missing here
 *
 * The number of non-`ok` cells equals the Levenshtein distance between the two
 * strings (substitutions, insertions and deletions each cost 1). ё/е and case
 * are folded so neither counts as an error.
 * @param {string} typed
 * @param {string} answer
 * @returns {Array<{type: 'ok'|'wrong'|'gap', char: string}>}
 */
export function spellingDiff(typed, answer) {
  const a = [...String(typed ?? '')]
  const b = [...String(answer ?? '')]
  const m = a.length
  const n = b.length
  // Full edit-distance matrix so we can backtrace an optimal alignment.
  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i++) d[i][0] = i
  for (let j = 0; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = sameLetter(a[i - 1], b[j - 1]) ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
    }
  }
  /** @type {Array<{type: 'ok'|'wrong'|'gap', char: string}>} */
  const cells = []
  let i = m
  let j = n
  while (i > 0 || j > 0) {
    const match = i > 0 && j > 0 && sameLetter(a[i - 1], b[j - 1])
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (match ? 0 : 1)) {
      cells.push({ type: match ? 'ok' : 'wrong', char: a[i - 1] })
      i--
      j--
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      // An extra character the learner typed that the answer doesn't have.
      cells.push({ type: 'wrong', char: a[i - 1] })
      i--
    } else {
      // A letter the answer has that the learner left out.
      cells.push({ type: 'gap', char: '' })
      j--
    }
  }
  cells.reverse()
  return cells
}

/** Number of single-character edits between the two strings (folding ё/е and
 * case), derived from the {@link spellingDiff} alignment. */
export function spellingDistance(typed, answer) {
  return spellingDiff(typed, answer).filter((c) => c.type !== 'ok').length
}

/** How alike two single words are, 0 (nothing in common) … 1 (identical after
 * folding), from their edit distance relative to the longer word. */
function wordSimilarity(a, b) {
  const max = Math.max(a.length, b.length)
  if (!max) return 1
  return 1 - spellingDistance(a, b) / max
}

/**
 * Pair each target word with the closest not-yet-used typed word whose spelling
 * similarity clears `threshold` (so a misspelt-but-recognisable word still
 * counts as present), and report what's left over: `missing` target words with
 * no partner, and `extra` typed words that matched nothing. Both word lists are
 * expected already normalised (lowercased, stress/ё-folded, article-stripped).
 * @param {string[]} typedWords
 * @param {string[]} targetWords
 * @param {number} [threshold]
 * @returns {{missing: number, extra: number}}
 */
function matchWords(typedWords, targetWords, threshold = 0.5) {
  const used = new Array(typedWords.length).fill(false)
  let missing = 0
  for (const target of targetWords) {
    let bestIdx = -1
    let bestSim = 0
    for (let i = 0; i < typedWords.length; i++) {
      if (used[i]) continue
      const sim = wordSimilarity(typedWords[i], target)
      if (sim > bestSim) {
        bestSim = sim
        bestIdx = i
      }
    }
    if (bestIdx >= 0 && bestSim >= threshold) used[bestIdx] = true
    else missing++
  }
  return { missing, extra: used.filter((u) => !u).length }
}

// Similarity bands (Levenshtein-derived) → the headline shown for a wrong
// answer, best-match first (#523). We never show the percentage; the band name
// is the whole message.
const FEEDBACK_BANDS = [
  { tier: 'almost', min: 0.95, message: 'Almost correct' },
  { tier: 'notQuite', min: 0.8, message: 'Not quite' },
  { tier: 'goodTry', min: 0.7, message: 'Good try' },
  { tier: 'incorrect', min: 0, message: 'Incorrect' },
]

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six']
function countWord(n) {
  return (NUMBER_WORDS[n] ?? String(n)).replace(/^./, (c) => c.toUpperCase())
}

/**
 * Describe *how* a wrong phrase/word answer missed, so the drill can say more
 * than a flat "not quite" (#523). Two measures combine:
 *
 *  1. A Levenshtein similarity band gives the headline — "Almost correct" (≥95%),
 *     "Not quite" (≥80%), "Good try" (≥70%), else "Incorrect" — measured against
 *     whichever accepted rendering the answer is closest to.
 *  2. A word-by-word pass overrides that headline for two structural slips it can
 *     name precisely: the right words in the wrong order (offer a reorder), and
 *     one or more whole words left out.
 *
 * Only meaningful for a *wrong* answer; a correct one still returns a band.
 * `target` may be a single rendering or a list of accepted ones.
 * @param {string} input
 * @param {string|string[]} target
 * @returns {{tier: string, message: string, reorder: boolean, chips: string[]}}
 */
export function phraseFeedback(input, target) {
  const targets = Array.isArray(target) ? target : [target]
  const got = foldYo(stripArticles(typingSequence(input)))

  // Similarity band, measured against the closest accepted rendering.
  let sim = -1
  let closest = ''
  for (const t of targets) {
    const wanted = foldYo(stripArticles(typingSequence(t)))
    if (!wanted.length) continue
    const s = wanted === got ? 1 : 1 - spellingDistance(got, wanted) / Math.max(got.length, wanted.length)
    if (s > sim) {
      sim = s
      closest = wanted
    }
  }
  const band = FEEDBACK_BANDS.find((b) => sim >= b.min) ?? FEEDBACK_BANDS[FEEDBACK_BANDS.length - 1]

  // Right words, wrong order — a reordering, not a respelling. Chips come from
  // the learner's own tokens (ё preserved) since the bag already matches.
  if (phraseCorrectBagOfWords(input, targets) && !phraseCorrect(input, targets)) {
    return {
      tier: 'reorder',
      message: 'Right words, wrong order',
      reorder: true,
      chips: typingSequence(input).split(' ').filter(Boolean),
    }
  }

  // Whole words left out: every target word bar a few is present (misspellings
  // allowed) and the learner typed nothing wrong in their place.
  const targetWords = closest.split(' ').filter(Boolean)
  if (targetWords.length > 1) {
    const { missing, extra } = matchWords(got.split(' ').filter(Boolean), targetWords)
    if (missing >= 1 && extra === 0) {
      return {
        tier: band.tier,
        message: `${countWord(missing)} ${missing === 1 ? 'word' : 'words'} missing`,
        reorder: false,
        chips: [],
      }
    }
  }

  return { tier: band.tier, message: band.message, reorder: false, chips: [] }
}

/**
 * Display tokens for the listening word bank: each word lowercased with
 * surrounding punctuation and stress marks removed (internal apostrophes in
 * contractions like "don't" are kept). Lowercasing everything keeps decoys
 * indistinguishable from the real words — there's no capital-letter tell for
 * the first word of the phrase.
 * @param {string} phrase
 * @returns {string[]}
 */
export function listeningTokens(phrase) {
  return phraseTokens(withoutNotes(phrase))
    .map((w) =>
      stripStress(w)
        .toLowerCase()
        .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''),
    )
    .filter(Boolean)
}

/**
 * Flatten a set of phrases into a deduplicated pool of candidate decoy words,
 * taken from their English side and cleaned like {@link listeningTokens}.
 * @param {Array<{en: string}>} phrases
 * @returns {string[]}
 */
export function listeningWordPool(phrases) {
  const out = new Set()
  for (const p of phrases ?? []) {
    for (const w of listeningTokens(p?.en ?? '')) out.add(w)
  }
  return [...out]
}

/**
 * Build a shuffled word bank for the phrase-assembly (easy) drill: the real
 * tokens of `target` plus enough decoys drawn from `pool` phrases so the total
 * tile count is `factor` × the phrase length (default 2.5×). Decoys are taken
 * from any word that doesn't already appear in the target (case-insensitive).
 * Each tile has `{ id, text, decoy }`. `rng` is injectable for deterministic tests.
 * Alternates in `opts.alts` contribute their tiles too, so an answer the drill
 * would grade as correct can actually be built (#581). Their extra tiles come
 * out of the decoy budget rather than on top: each is already a distractor for
 * the primary reading, and adding them on top would give a phrase with
 * alternates a much larger bank than one without.
 *
 * @param {string}   target  the phrase to assemble
 * @param {string[]} pool    other phrase strings to draw decoy words from
 * @param {number}   [factor]
 * @param {() => number} [rng]
 * @param {{alts?: string[]}} [opts]
 * @returns {Array<{id: number, text: string, decoy: boolean}>}
 */
export function buildAssemblyBank(target, pool, factor = 2.5, rng = Math.random, opts = {}) {
  const primary = phraseTokens(target)
  // Not `bankTokens`: that lowercases for the listening tiles, while these keep
  // the sentence's own capitalisation. Same multiset rule though — if the target
  // needs one "the" and an alternate needs two, the bank needs two.
  const need = new Map()
  for (const w of primary) need.set(w.toLowerCase(), (need.get(w.toLowerCase()) ?? 0) + 1)
  const extraTiles = []
  for (const alt of opts?.alts ?? []) {
    const tokens = phraseTokens(alt)
    const counts = new Map()
    for (const w of tokens) counts.set(w.toLowerCase(), (counts.get(w.toLowerCase()) ?? 0) + 1)
    for (const [key, n] of counts) {
      const already = need.get(key) ?? 0
      if (n <= already) continue
      const cased = tokens.find((w) => w.toLowerCase() === key)
      for (let i = 0; i < n - already; i += 1) extraTiles.push(cased)
      need.set(key, n)
    }
  }
  const words = [...primary, ...extraTiles]
  const decoyCount = Math.round(primary.length * (factor - 1)) - extraTiles.length
  const have = new Set(words.map((w) => w.toLowerCase()))

  const seen = new Set()
  const candidates = []
  for (const phrase of pool ?? []) {
    for (const w of phraseTokens(phrase)) {
      const key = w.toLowerCase()
      if (!have.has(key) && !seen.has(key)) {
        seen.add(key)
        candidates.push(w)
      }
    }
  }

  const decoys = sample(candidates, Math.max(0, decoyCount), rng)
  const tiles = [
    ...words.map((text) => ({ text, decoy: false })),
    ...decoys.map((text) => ({ text, decoy: true })),
  ].map((t, id) => ({ id, ...t }))
  return shuffle(tiles, rng)
}

/**
 * The tiles a bank must offer so that the target phrase — or any of its
 * accepted alternate renderings — can be assembled.
 *
 * A multiset union, not a set union: if the target needs one "the" and an
 * alternate needs two, the bank needs two, or that alternate is unbuildable.
 * The target's own tokens always come first and in order, so a bank built with
 * no alternates is exactly what it was before.
 *
 * This exists because grading accepts `enAlt` while the bank was built from the
 * primary alone, so ~90% of the corpus's alternates could never be assembled by
 * a learner and did nothing at all (#581).
 * @param {string} target     the primary English phrase
 * @param {string[]} [alts]   accepted alternate renderings
 * @returns {string[]}
 */
export function bankTokens(target, alts = []) {
  const tokens = listeningTokens(target)
  const need = new Map()
  for (const w of tokens) need.set(w, (need.get(w) ?? 0) + 1)
  for (const alt of alts ?? []) {
    const counts = new Map()
    for (const w of listeningTokens(alt)) counts.set(w, (counts.get(w) ?? 0) + 1)
    for (const [w, n] of counts) if (n > (need.get(w) ?? 0)) need.set(w, n)
  }
  // The target's tokens in their own order, then whatever the alternates add.
  const extra = []
  const remaining = new Map(need)
  for (const w of tokens) remaining.set(w, remaining.get(w) - 1)
  for (const [w, n] of remaining) for (let i = 0; i < n; i += 1) extra.push(w)
  return [...tokens, ...extra]
}

/**
 * Build a shuffled word bank for the listening drill: every word of the target
 * English phrase plus up to `decoyCount` random decoys drawn from `pool`
 * (skipping any word that already appears in the phrase, so there's never an
 * ambiguous extra copy). Each tile carries a stable `id` so repeated words stay
 * distinct, and a `decoy` flag. `rng` is injectable for deterministic tests.
 *
 * `opts.alts` widens the bank so the accepted alternate renderings are
 * assemblable too — see {@link bankTokens}. Words an alternate adds are not
 * decoys: they spell a translation the drill will mark correct.
 * @param {string} target    the English phrase to rebuild
 * @param {string[]} pool    candidate decoy words
 * @param {number} [decoyCount]
 * @param {() => number} [rng]
 * @param {{alts?: string[]}} [opts]
 * @returns {Array<{id: number, text: string, decoy: boolean}>}
 */
export function buildListeningBank(target, pool, decoyCount = 3, rng = Math.random, opts = {}) {
  const words = bankTokens(target, opts.alts)
  const have = new Set(words)
  const decoys = sample(
    (pool ?? []).filter((w) => !have.has(w)),
    Math.max(0, decoyCount),
    rng,
  )
  const tiles = [
    ...words.map((text) => ({ text, decoy: false })),
    ...decoys.map((text) => ({ text, decoy: true })),
  ].map((t, id) => ({ id, ...t }))
  return shuffle(tiles, rng)
}
