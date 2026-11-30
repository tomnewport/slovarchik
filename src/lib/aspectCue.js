// Whether an English sentence tells the learner which ASPECT the Russian takes.
//
// The aspect-contrast drill shows English and asks "imperfective or
// perfective?". English has no aspect, so most tenses leave the question open:
// "You will explain the rule" is as good a prompt for «объясни́шь» as for «бу́дешь
// объясня́ть», and "She explained the task" fits «объясни́ла» and «объясня́ла».
// The drill can only grade a pick the English actually decides, so it follows
// one stated convention:
//
//  - a plain English tense (did, will do, would do, do it!) is the PERFECTIVE —
//    one whole action — because that is how such English is read by default;
//  - the IMPERFECTIVE is asked only where the English says so: a progressive
//    (was / will be doing), a habit (used to, every day, on Mondays, from now
//    on…), a duration (for hours, all evening), or a tense the perfective does
//    not have at all (the present).
//
// So an imperfective sentence with no such cue, and a perfective one whose
// English reads as a process, are left out of the pick stage: either answer
// would be defensible, and grading one as wrong is the confusion this module
// exists to remove. The sentences stay in every other drill.

/**
 * The convention said to the learner, beside each option in the drill's legend.
 * Kept here, next to the rule it describes, so the two cannot drift apart.
 */
export const ASPECT_ENGLISH_CUE = Object.freeze({
  impf: 'English: is / was / will be doing, used to, every day',
  pf: 'English: did, will do',
})

/** Inflection rules naming a form only the imperfective has. */
const IMPF_ONLY_RULES = new Set([
  'verb-present',
  'verb-participle-act-pres',
  'verb-participle-pass-pres',
])

// A progressive (was explaining, will be explaining, won't be coming), a past
// habit (used to), or a continuation (kept / keep on asking).
const PROGRESSIVE =
  /\b(?:am|is|are|was|were|be|been|being|i'm|you're|we're|they're|he's|she's|it's)\s+(?:(?:still|not|always|constantly|just|really|only|all|both|never|often)\s+)*\w+ing\b|\bused\s+to\b|\b(?:keeps?|kept|keeping)\s+(?:on\s+)?\w+ing\b/i

// Repetition, habit and duration: the adverbials the imperfective answers to.
const HABITUAL_OR_DURATIVE = new RegExp(
  [
    String.raw`\b(?:every|each)\s+(?:day|night|morning|evening|afternoon|week|month|year|time|summer|winter|spring|autumn|weekend|lesson|meeting)\b`,
    String.raw`\beveryday\b`,
    String.raw`\b(?:always|often|usually|regularly|sometimes|rarely|seldom|constantly|continually|frequently|occasionally|daily|weekly|nightly|habitually|repeatedly)\b`,
    String.raw`\bnever\b`,
    String.raw`\b(?:on|at)\s+(?:mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays|weekends|weekdays)\b`,
    String.raw`\bin\s+the\s+(?:mornings|evenings|afternoons)\b`,
    String.raw`\bon\s+\w+\s+days\b`,
    String.raw`\b(?:all|the\s+whole)\s+(?:day|night|morning|evening|afternoon|week|month|year|summer|winter|spring|autumn|time|way|life)\b`,
    String.raw`\bfor\s+(?:ages|a\s+long\s+time|a\s+while|long|(?:\w+\s+){0,2}(?:hours?|days?|weeks?|months?|years?))\b`,
    String.raw`\b(?:a\s+long\s+time|more\s+and\s+more|again\s+and\s+again|over\s+and\s+over|time\s+after\s+time|more\s+than\s+once|one\s+after\s+another|little\s+by\s+little|no\s+longer|any\s*more|from\s+now\s+on|from\s+then\s+on|whenever|as\s+a\s+rule|more\s+often|less\s+often)\b`,
    String.raw`\bfrom\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|now|autumn|spring|summer|winter|january|february|march|april|may|june|july|august|september|october|november|december|next\s+\w+|this\s+day)\b`,
    String.raw`\bspen[dt]\s+(?:[\w']+\s+){1,4}\w+ing\b`,
  ].join('|'),
  'i',
)

/** Whether the English reads as a process or continuation (progressive, used to, keep doing). */
export function englishIsProgressive(en) {
  return PROGRESSIVE.test(String(en ?? ''))
}

/**
 * Whether the English says outright that the Russian is imperfective: a
 * progressive, a habit, a repetition or a duration.
 */
export function englishMarksImperfective(en) {
  const s = String(en ?? '')
  return PROGRESSIVE.test(s) || HABITUAL_OR_DURATIVE.test(s)
}

/**
 * Whether a usage sentence can be asked in the aspect pick: does its English
 * decide which aspect the Russian takes, under the convention above?
 *
 * @param {{en?: string, inflectRule?: string|null}} phrase a shaped usage phrase
 * @param {'impf'|'pf'|string|null} aspect the aspect of the verb that owns it —
 *   the answer the drill would grade against
 */
export function aspectDecidedByEnglish(phrase, aspect) {
  const en = phrase?.en
  if (aspect === 'pf') return !englishIsProgressive(en)
  if (aspect !== 'impf') return true
  // An unannotated sentence says nothing about its tense, so nothing here can
  // say it is ambiguous; the corpus annotates all but a handful.
  const rule = phrase?.inflectRule ?? null
  if (!rule || IMPF_ONLY_RULES.has(rule)) return true
  return englishMarksImperfective(en)
}
