import { describe, it, expect } from 'vitest'

import {
  ASPECT_ENGLISH_CUE,
  aspectDecidedByEnglish,
  englishIsProgressive,
  englishMarksImperfective,
} from './aspectCue.js'

describe('englishMarksImperfective', () => {
  it.each([
    'You will be explaining the rule step by step.',
    "I'll be waiting for your call.",
    'The professor was explaining a difficult topic.',
    'We used to walk in the park.',
    'He kept asking the same question.',
    'Will you be doing your exercises every morning?',
    'On Saturdays, the children will play football in the yard.',
    'From Monday I will get up earlier.',
    'From now on I will address you by your name.',
    'The law forbade this for many years.',
    'These trees will grow for many more years.',
    'She spent a long time choosing a dress.',
    'She warned us more than once.',
    'In the evenings stars will appear in the sky.',
    'I will not ask you about this any more.',
  ])('reads %j as imperfective', (en) => {
    expect(englishMarksImperfective(en)).toBe(true)
  })

  it.each([
    'You will explain the rule step by step.',
    'I will explain the problem to you.',
    'She explained the reason for being late.',
    'If I were you, I would explain more slowly.',
    'Close the door.',
    'They believed in success.',
  ])('leaves %j open', (en) => {
    expect(englishMarksImperfective(en)).toBe(false)
  })
})

describe('englishIsProgressive', () => {
  it('is the progressive / used to / keep doing subset only', () => {
    expect(englishIsProgressive('He was reading.')).toBe(true)
    expect(englishIsProgressive('We used to live here.')).toBe(true)
    expect(englishIsProgressive('She will say everything tomorrow.')).toBe(false)
    // A habit adverbial is an imperfective cue, but it is not a progressive.
    expect(englishIsProgressive('He often says that.')).toBe(false)
  })
})

describe('aspectDecidedByEnglish', () => {
  // The two sentences from the reported screen: the imperfective one has no
  // cue, so asking it beside "I will explain the problem to you" made both
  // plain futures look the same and graded one of them wrong.
  const impfFuture = {
    en: 'You will explain the rule step by step.',
    inflectRule: 'verb-future',
  }
  const pfFuture = { en: 'I will explain the problem to you.', inflectRule: 'verb-future' }

  it('drops an imperfective future the English does not mark', () => {
    expect(aspectDecidedByEnglish(impfFuture, 'impf')).toBe(false)
    expect(
      aspectDecidedByEnglish({ ...impfFuture, en: 'You will be explaining the rule.' }, 'impf'),
    ).toBe(true)
  })

  it('keeps a plain perfective future: plain English is the perfective', () => {
    expect(aspectDecidedByEnglish(pfFuture, 'pf')).toBe(true)
  })

  it('drops a perfective whose English reads as a process', () => {
    expect(aspectDecidedByEnglish({ en: 'He was saying goodbye.', inflectRule: 'verb-past' }, 'pf')).toBe(false)
  })

  it('keeps every imperfective present: the perfective has none', () => {
    expect(aspectDecidedByEnglish({ en: 'I explain the rule.', inflectRule: 'verb-present' }, 'impf')).toBe(true)
  })

  it('drops cue-less imperfective past, conditional and imperative', () => {
    for (const [en, inflectRule] of [
      ['She explained the task.', 'verb-past'],
      ['I would explain more slowly.', 'verb-conditional'],
      ['Explain it again.', 'verb-imperative'],
    ]) {
      expect(aspectDecidedByEnglish({ en, inflectRule }, 'impf'), en).toBe(false)
    }
  })

  it('cannot judge an unannotated sentence, so keeps it', () => {
    expect(aspectDecidedByEnglish({ en: 'He speaks Russian.' }, 'impf')).toBe(true)
  })

  it('has nothing to say about a word with no aspect', () => {
    expect(aspectDecidedByEnglish({ en: 'anything' }, null)).toBe(true)
  })

  it('states the convention it applies', () => {
    expect(ASPECT_ENGLISH_CUE.impf).toMatch(/will be doing/)
    expect(ASPECT_ENGLISH_CUE.pf).toMatch(/will do/)
  })
})
