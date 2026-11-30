<script setup>
import { computed, reactive, ref, nextTick, onUnmounted } from 'vue'
import { vocab, state, wordsByKey } from '../stores/vocab.js'
import { vocabDisplay } from '../lib/vocabBuild.js'
import { checkAnswer, sample, shuffle } from '../lib/quiz.js'
import { answerReminders } from '../lib/phrases.js'
import { ASPECT_LABEL, MOTION_LABEL } from '../lib/phraseContext.js'
import { governmentLabels } from '../lib/verbGovernment.js'
import { posLabel } from '../lib/spellPrompt.js'
import { resetHint } from '../stores/keyboard.js'
import { speak, speechSupported } from '../lib/speech.js'
import { atRisk, lost, state as progressState, stateOf } from '../stores/progress.js'
import { lastAttemptAt } from '../lib/progression.js'
import CelebrationBurst from '../components/CelebrationBurst.vue'
import SpeakButton from '../components/SpeakButton.vue'
import WordFacts from '../components/WordFacts.vue'
import { hasWordFacts } from '../lib/wordFacts.js'

// How long the celebration plays before auto-advancing to the next question.
const CELEBRATE_MS = 1000

const ready = computed(() => vocab.value.length > 0)

const LEVELS = [
  { id: 'easy', label: 'Easy · match', help: 'Pair up Russian and English.' },
  {
    id: 'type',
    label: 'Type it',
    help: 'Type the answer — tap the keyboard’s 💡 if you need a hint.',
  },
]

// How many pairs to show on the easy-mode matching board at once.
const BOARD_PAIRS = 5

const level = ref(null)
const direction = ref('ru-en') // or 'en-ru'
const score = reactive({ right: 0, total: 0 })

const current = ref(null)
const answered = ref(false)
const wasCorrect = ref(false)
const typed = ref('')
const inputEl = ref(null)
const celebrating = ref(false)
let advanceTimer = null

// Easy-mode matching board: two independently-shuffled columns of the same
// words. The player taps one Russian and one English item to clear a pair.
const boardLeft = ref([]) // Russian column
const boardRight = ref([]) // English column
const selectedLeft = ref(null) // word id picked in the left column
const selectedRight = ref(null) // word id picked in the right column
const matched = reactive(new Set()) // ids of cleared pairs
const wrongLeft = ref(null) // transient "wrong" flash markers
const wrongRight = ref(null)
let wrongTimer = null

// Easy-mode "listen & match": hide the Russian spellings and read each word
// aloud when it's tapped, turning the matching board into a listening drill.
const hideSpellings = ref(false)
const canSpeak = speechSupported()

// Resolve a shaped word's display number (singular / plural / mixed) into the
// `ru`/`en` this drill shows. Done once per drawn word — a single-word prompt or
// each board tile — so both matching columns and the reveal agree on the number.
function withDisplay(w) {
  if (!w) return w
  const { ru, en } = vocabDisplay(w)
  return { ...w, ru, en }
}

// English answers may be arrays; show the first as the canonical prompt/answer.
const promptOf = (w) => (direction.value === 'ru-en' ? w.ru : firstEn(w))
const answerOf = (w) => (direction.value === 'ru-en' ? w.en : w.ru)
const displayAnswer = (w) => (direction.value === 'ru-en' ? firstEn(w) : w.ru)
function firstEn(w) {
  return Array.isArray(w.en) ? w.en[0] : w.en
}

// Same-spelling forms whose stress carries the meaning (сто́ит vs стои́т). When
// the current word has any, we surface a reminder after it's answered.
const heteronyms = computed(() => current.value?.heteronyms ?? [])

// Verbs linked to their aspect partner (говори́ть ↔ сказа́ть) get a reminder
// after answering, so the pair is learned as a unit rather than as two
// unrelated words with similar glosses.
const aspectPair = computed(() => current.value?.aspectPair ?? null)

// Verbs of motion carry a second link: the other imperfective of their pair
// (идти́ ↔ ходи́ть). It is the same "two verbs, one gloss" problem as aspect —
// and the one an English gloss hides completely — so it gets the same reminder.
const motionPair = computed(() => current.value?.motionPair ?? null)

// Verbs whose object isn't the plain accusative carry their government frame
// (звони́ть + dative, зави́сеть от + genitive). Showing it beside the headword
// teaches the frame everywhere the word appears, not just in the government
// drill — the same idea as the aspect-pair reminder above.
const government = computed(() => governmentLabels(current.value?.governs))
// The word record behind the shaped drill word, for the facts panel.
// Does this word have a facts panel worth reading (#586)? A one-second
// auto-advance past a breakdown the learner has barely had time to see wastes
// it, so the answer holds like the other reminders do.
const hasFacts = computed(() =>
  current.value?.id ? hasWordFacts(wordsByKey.value.get(current.value.id), wordsByKey.value) : false,
)
// What a correct typed Russian answer wrote loosely (по русски for по-русски,
// все for всё): passed, with a reminder of what it left out.
const reminders = ref([])
// Anything worth reading after a correct answer holds the auto-advance.
const holdAfterAnswer = computed(
  () =>
    reminders.value.length > 0 ||
    heteronyms.value.length > 0 ||
    aspectPair.value != null ||
    motionPair.value != null ||
    government.value.length > 0 ||
    hasFacts.value,
)

// Build a weighted pool of known (learned+) words for drilling.
// Returns null when no learned words exist yet (new user → fall back to all vocab).
// Weights: 20x for slipped (lost) or at-risk words; 5x for the 25% of remaining
// learned vocab drilled least recently; 1x for everything else.
function buildWeightedPool() {
  const records = progressState.records
  const lostSet = new Set(lost.value)
  const atRiskSet = new Set(atRisk.value)

  const words = vocab.value.filter((w) => {
    const st = stateOf(w.id)
    return st === 'learned' || st === 'mastered' || lostSet.has(w.id)
  })
  if (words.length === 0) return null

  // Find the 25% of non-priority learned words drilled longest ago.
  const nonPriority = words.filter((w) => !lostSet.has(w.id) && !atRiskSet.has(w.id))
  const cutoff = Math.ceil(nonPriority.length * 0.25)
  const sorted = [...nonPriority].sort(
    (a, b) =>
      (lastAttemptAt(records[a.id]?.events) ?? 0) -
      (lastAttemptAt(records[b.id]?.events) ?? 0),
  )
  const staleSet = new Set(sorted.slice(0, cutoff).map((w) => w.id))

  const weights = words.map((w) => {
    if (lostSet.has(w.id) || atRiskSet.has(w.id)) return 20
    if (staleSet.has(w.id)) return 5
    return 1
  })
  return { words, weights }
}

// Weighted pick of a single word (with replacement).
function weightedPickWord() {
  const pool = buildWeightedPool()
  if (!pool) return sample(vocab.value, 1)[0]
  const total = pool.weights.reduce((a, b) => a + b, 0)
  let r = Math.random() * total
  for (let i = 0; i < pool.words.length; i++) {
    r -= pool.weights[i]
    if (r < 0) return pool.words[i]
  }
  return pool.words[pool.words.length - 1]
}

// Weighted sample of n distinct words (without replacement) using reservoir
// scoring: score = -log(U) / weight gives each item a proportional selection
// probability while keeping picks distinct.
function weightedSampleWords(n) {
  const pool = buildWeightedPool()
  if (!pool) return sample(vocab.value, n)
  const scored = pool.words.map((w, i) => ({
    word: w,
    score: -Math.log(Math.random()) / pool.weights[i],
  }))
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, Math.min(n, scored.length)).map((s) => s.word)
}

function start(levelId) {
  level.value = levelId
  score.right = 0
  score.total = 0
  resetHint() // each lesson starts with the keyboard hint off
  if (levelId === 'easy') {
    nextBoard()
  } else {
    nextQuestion()
  }
}

function nextQuestion() {
  clearTimeout(advanceTimer)
  celebrating.value = false
  answered.value = false
  wasCorrect.value = false
  reminders.value = []
  typed.value = ''
  current.value = withDisplay(weightedPickWord())
  nextTick(() => inputEl.value?.focus())
  if (direction.value === 'ru-en') speak(current.value.ru)
}

// Deal a fresh matching board: a sample of distinct words shown as two columns,
// each shuffled on its own so the rows don't line up.
function nextBoard() {
  clearWrong()
  matched.clear()
  selectedLeft.value = null
  selectedRight.value = null
  const words = weightedSampleWords(Math.min(BOARD_PAIRS, vocab.value.length)).map(withDisplay)
  boardLeft.value = shuffle(words)
  boardRight.value = shuffle(words)
}

function clearWrong() {
  if (wrongTimer) clearTimeout(wrongTimer)
  wrongTimer = null
  wrongLeft.value = null
  wrongRight.value = null
}

function pickLeft(word) {
  if (matched.has(word.id)) return
  speak(word.ru)
  clearWrong()
  selectedLeft.value = selectedLeft.value === word.id ? null : word.id
  resolveMatch()
}

function pickRight(word) {
  if (matched.has(word.id)) return
  clearWrong()
  selectedRight.value = selectedRight.value === word.id ? null : word.id
  resolveMatch()
}

// Once one item is chosen in each column, score the attempt: a hit clears the
// pair, a miss flashes both briefly so the player can try again.
function resolveMatch() {
  if (selectedLeft.value == null || selectedRight.value == null) return
  const left = selectedLeft.value
  const right = selectedRight.value
  score.total += 1
  if (left === right) {
    matched.add(left)
    score.right += 1
    selectedLeft.value = null
    selectedRight.value = null
    if (matched.size === boardLeft.value.length) {
      setTimeout(nextBoard, 500)
    }
  } else {
    wrongLeft.value = left
    wrongRight.value = right
    selectedLeft.value = null
    selectedRight.value = null
    wrongTimer = setTimeout(clearWrong, 600)
  }
}

function leftClass(word) {
  if (matched.has(word.id)) return 'matched'
  if (word.id === selectedLeft.value) return 'selected'
  if (word.id === wrongLeft.value) return 'wrong'
  return ''
}

function rightClass(word) {
  if (matched.has(word.id)) return 'matched'
  if (word.id === selectedRight.value) return 'selected'
  if (word.id === wrongRight.value) return 'wrong'
  return ''
}

function record(correct) {
  if (answered.value) return
  answered.value = true
  wasCorrect.value = correct
  score.total += 1
  if (correct) {
    score.right += 1
    // Celebrate, then move straight to the next question — unless there's a
    // heteronym or aspect-pair reminder to read, in which case wait for the
    // learner to advance.
    celebrating.value = true
    if (!holdAfterAnswer.value) {
      advanceTimer = setTimeout(nextQuestion, CELEBRATE_MS)
    }
  }
  // Read the Russian word aloud once the EN→RU answer is resolved so the
  // learner hears the correct pronunciation alongside the revealed spelling.
  if (direction.value === 'en-ru') speak(current.value.ru)
}

function submitTyped() {
  if (answered.value) {
    nextQuestion()
    return
  }
  const correct = checkAnswer(typed.value, answerOf(current.value))
  reminders.value =
    correct && direction.value === 'en-ru' ? answerReminders(typed.value, answerOf(current.value)) : []
  record(correct)
}

function quit() {
  clearWrong()
  clearTimeout(advanceTimer)
  resetHint()
  celebrating.value = false
  level.value = null
  current.value = null
  boardLeft.value = []
  boardRight.value = []
  matched.clear()
}

onUnmounted(() => {
  clearTimeout(advanceTimer)
  resetHint()
})
</script>

<template>
  <section v-if="!level" class="grid">
    <h2 style="margin: 0">Vocabulary</h2>
    <div class="row">
      <button
        :class="{ primary: direction === 'ru-en' }"
        @click="direction = 'ru-en'"
      >
        RU → EN
      </button>
      <button
        :class="{ primary: direction === 'en-ru' }"
        @click="direction = 'en-ru'"
      >
        EN → RU
      </button>
    </div>
    <label v-if="canSpeak" class="row" style="gap: 0.5rem; cursor: pointer">
      <input type="checkbox" v-model="hideSpellings" />
      <span>🔊 Listen &amp; match
        <span class="muted">— easy mode: hide Russian, tap to hear</span></span>
    </label>
    <p v-if="!ready && state.status === 'loading'" class="muted">Loading vocabulary…</p>
    <p v-else-if="!ready" class="feedback bad">
      No vocabulary available offline yet — connect once to download it.
    </p>
    <div class="grid">
      <button
        v-for="l in LEVELS"
        :key="l.id"
        class="card"
        style="text-align: left"
        :disabled="!ready"
        @click="start(l.id)"
      >
        <strong>{{ l.label }}</strong>
        <div class="muted">{{ l.help }}</div>
      </button>
    </div>
  </section>

  <section v-else class="grid" style="gap: 1.25rem; position: relative">
    <CelebrationBurst :show="celebrating" />
    <div class="row" style="justify-content: space-between">
      <span class="pill">{{ direction === 'ru-en' ? 'RU → EN' : 'EN → RU' }} · {{ level }}</span>
      <span class="muted">Score: {{ score.right }} / {{ score.total }}</span>
    </div>

    <div v-if="level !== 'easy'" class="card" style="text-align: center">
      <div class="muted">Translate</div>
      <div style="font-size: 2rem; margin: 0.5rem 0" lang="ru">{{ promptOf(current) }}</div>
      <template v-if="direction === 'en-ru'">
        <small v-if="current.note" class="muted">({{ current.note }})</small>
        <small v-else-if="current.ambiguousEn?.length" class="muted">
          (one of {{ current.ambiguousEn.length + 1 }} Russian words for this)
        </small>
        <!-- Which kind of word is wanted, and for a verb which aspect — the
             same prompt line the session's spelling drill shows, and the only
             thing separating an aspect pair's two identical glosses (#527). -->
        <div v-if="current.pos" class="pos">{{ posLabel(current.pos, current.aspect) }}</div>
      </template>
      <SpeakButton v-if="direction === 'ru-en'" :text="promptOf(current)" />
    </div>

    <!-- Easy: tap a Russian word and its English match to clear the pair. -->
    <div v-if="level === 'easy'">
      <p class="muted" style="margin: 0 0 0.75rem">Tap a matching pair to clear it.</p>
      <div class="match">
        <div class="match-col">
          <button
            v-for="word in boardLeft"
            :key="word.id"
            class="match-item"
            :class="leftClass(word)"
            :disabled="matched.has(word.id)"
            :aria-label="hideSpellings ? 'Play word' : undefined"
            @click="pickLeft(word)"
          >
            <span v-if="hideSpellings" aria-hidden="true">🔊</span>
            <span v-else lang="ru">{{ word.ru }}</span>
          </button>
        </div>
        <div class="match-col">
          <button
            v-for="word in boardRight"
            :key="word.id"
            class="match-item"
            :class="rightClass(word)"
            :disabled="matched.has(word.id)"
            @click="pickRight(word)"
          >
            {{ firstEn(word) }}
          </button>
        </div>
      </div>
    </div>

    <!-- Type it: the on-screen keyboard's 💡 reveals the next letter on demand -->
    <form v-else @submit.prevent="submitTyped" class="grid">
      <input
        ref="inputEl"
        v-model="typed"
        type="text"
        :lang="direction === 'en-ru' ? 'ru' : 'en'"
        :data-answer="direction === 'en-ru' && current ? answerOf(current) : null"
        :disabled="answered"
        :placeholder="direction === 'ru-en' ? 'type in English' : 'наберите по-русски'"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
      />
      <button v-if="!answered" type="submit" class="primary">Check</button>
    </form>

    <div v-if="answered" class="grid">
      <p class="feedback" :class="wasCorrect ? 'good' : 'bad'">
        {{ wasCorrect ? '✓ Correct!' : '✗ Answer: ' + displayAnswer(current) }}
        <SpeakButton v-if="!wasCorrect && direction === 'en-ru'" :text="displayAnswer(current)" />
      </p>
      <p v-for="note in wasCorrect ? reminders : []" :key="note" class="muted" style="margin: 0">
        {{ note }}
      </p>
      <p v-if="current.note" class="muted" style="margin: 0">{{ current.note }}</p>
      <!-- Heteronym reminder: same spelling, the stress changes the meaning. -->
      <div v-if="heteronyms.length" class="card heteronym-note">
        <div class="muted" style="margin-bottom: 0.5rem">
          Heteronym — same spelling, but the stress changes the meaning:
        </div>
        <div
          v-for="h in heteronyms"
          :key="h.ru"
          class="row"
          style="gap: 0.5rem; align-items: center"
        >
          <strong lang="ru">{{ h.ru }}</strong>
          <span class="muted">— {{ h.gloss }}</span>
          <SpeakButton :text="h.ru" />
        </div>
      </div>
      <!-- Aspect-pair reminder: learn the imperfective and perfective partners
           as a unit (говори́ть ↔ сказа́ть). -->
      <div v-if="aspectPair" class="card aspect-note">
        <div class="muted" style="margin-bottom: 0.5rem">
          Aspect pair — this verb is {{ ASPECT_LABEL[current.aspect] ?? current.aspect }};
          its {{ ASPECT_LABEL[aspectPair.aspect] ?? aspectPair.aspect }} partner is:
        </div>
        <div class="row" style="gap: 0.5rem; align-items: center">
          <strong lang="ru">{{ aspectPair.ru }}</strong>
          <span class="muted">— {{ aspectPair.gloss }}</span>
          <SpeakButton :text="aspectPair.ru" />
        </div>
      </div>
      <!-- Motion-pair reminder: the determinate/indeterminate partner, and
           which of the two this verb is (идти́ = one trip now, ходи́ть = habit). -->
      <div v-if="motionPair" class="card aspect-note">
        <div class="muted" style="margin-bottom: 0.5rem">
          Verb of motion — this one is
          {{ MOTION_LABEL[current.motion] ?? current.motion }}
          ({{ current.motion === 'det' ? 'one trip, one direction' : 'habitual or there and back' }});
          its {{ MOTION_LABEL[motionPair.motion] ?? motionPair.motion }} partner is:
        </div>
        <div class="row" style="gap: 0.5rem; align-items: center">
          <strong lang="ru">{{ motionPair.ru }}</strong>
          <span class="muted">— {{ motionPair.gloss }}</span>
          <SpeakButton :text="motionPair.ru" />
        </div>
      </div>
      <!-- Government reminder: the case (and preposition) this verb forces on
           its object — the half of the word an English gloss leaves out. -->
      <div v-if="government.length" class="card government-note">
        <div class="muted" style="margin-bottom: 0.5rem">
          Government — this verb needs its object in:
        </div>
        <div class="row" style="gap: 0.5rem; align-items: center">
          <strong lang="ru">{{ current.ru }}</strong>
          <span v-for="frame in government" :key="frame" class="frame">{{ frame }}</span>
        </div>
      </div>
      <!-- About this word (#586): its build, root, origin and family. Only
           here, in the answered block — before the answer a `build` fact would
           spell the word out. -->
      <WordFacts v-if="current?.id" :key="current.id" :word-key="current.id" />
      <!-- Correct answers advance on their own; wrong answers and heteronym /
           pair / government reminders wait for the user. -->
      <div v-if="!wasCorrect || holdAfterAnswer" class="row">
        <button class="primary" @click="nextQuestion">Next →</button>
        <button @click="quit">Change mode</button>
      </div>
    </div>
    <button v-else style="justify-self: start" @click="quit">Change mode</button>
  </section>
</template>

<style scoped>
.heteronym-note {
  border-left: 3px solid #d9a400;
  text-align: left;
}
.aspect-note {
  border-left: 3px solid var(--primary, #4a7dd6);
  text-align: left;
}
.government-note {
  border-left: 3px solid #2e9e6b;
  text-align: left;
}
.frame {
  border: 1px solid var(--muted);
  border-radius: 999px;
  padding: 0.1rem 0.6rem;
  font-size: 0.9em;
}
.pos {
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-size: 0.8rem;
}
</style>
