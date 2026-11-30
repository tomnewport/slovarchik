import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import RussianKeyboard from './RussianKeyboard.vue'
import { resetHint, setHintAllowed } from '../stores/keyboard.js'

// A Russian input lives in the document; the keyboard follows focus to it.
function makeInput(lang = 'ru') {
  const el = document.createElement('input')
  el.type = 'text'
  if (lang) el.setAttribute('lang', lang)
  document.body.appendChild(el)
  return el
}

afterEach(() => {
  document.body.innerHTML = ''
  resetHint()
})

describe('RussianKeyboard', () => {
  it('stays hidden until a Russian input is focused', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    expect(wrapper.find('.kbd').exists()).toBe(false)

    const input = makeInput()
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.kbd').exists()).toBe(true)
    wrapper.unmount()
  })

  it('ignores non-Russian inputs', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput('en')
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.kbd').exists()).toBe(false)
    wrapper.unmount()
  })

  it('types Cyrillic at the caret and emits input events', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    let lastValue = ''
    input.addEventListener('input', () => (lastValue = input.value))
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    // The ё key leads the layout (top-left, standard ЙЦУКЕН), with the
    // punctuation opposite it; й opens the next row.
    await wrapper.findAll('.kbd-key').find((k) => k.text() === 'й').trigger('click')
    expect(input.value).toBe('й')
    expect(lastValue).toBe('й')

    await wrapper.find('[aria-label="Backspace"]').trigger('click')
    expect(input.value).toBe('')
    wrapper.unmount()
  })

  it('types ё from its dedicated top-left key', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    const yo = wrapper.find('.kbd-yo')
    expect(yo.exists()).toBe(true)
    expect(yo.text()).toBe('ё')
    await yo.trigger('click')
    expect(input.value).toBe('ё')
    wrapper.unmount()
  })

  it('lights the ё key when it is the next letter to type', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    input.dataset.answer = 'всё'
    input.value = 'вс'
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    await wrapper.find('[aria-label="Toggle hint"]').trigger('click')
    expect(wrapper.find('.kbd-yo').classes()).toContain('hint')
    wrapper.unmount()
  })

  it('lights the next letter to type (plus decoys) once the hint is switched on', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    // The field declares the answer it expects via data-answer.
    input.dataset.answer = 'дом'
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    // Nothing is lit until the learner presses the 💡 hint key.
    expect(wrapper.findAll('.kbd-key.hint')).toHaveLength(0)

    await wrapper.find('[aria-label="Toggle hint"]').trigger('click')
    let lit = wrapper.findAll('.kbd-key.hint').map((k) => k.text())
    expect(lit).toContain('д') // the next letter to type …
    expect(lit).toHaveLength(6) // … plus five decoys

    // Typing the first letter advances the hint to the next one.
    input.value = 'д'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await wrapper.vm.$nextTick()
    lit = wrapper.findAll('.kbd-key.hint').map((k) => k.text())
    expect(lit).toContain('о')

    // Switching the hint back off clears every highlight.
    await wrapper.find('[aria-label="Toggle hint"]').trigger('click')
    expect(wrapper.findAll('.kbd-key.hint')).toHaveLength(0)
    wrapper.unmount()
  })

  it('withholds the hint (inert 💡, nothing lit) until it is allowed', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    input.dataset.answer = 'дом'
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    setHintAllowed(false)
    await wrapper.vm.$nextTick()
    const bulb = wrapper.find('[aria-label="Toggle hint"]')
    expect(bulb.attributes('disabled')).toBeDefined()

    // Pressing the disabled hint key does nothing — no keys light up.
    await bulb.trigger('click')
    expect(wrapper.findAll('.kbd-key.hint')).toHaveLength(0)

    // Once allowed, the hint works as before.
    setHintAllowed(true)
    await wrapper.vm.$nextTick() // let the disabled binding clear first
    await bulb.trigger('click')
    expect(wrapper.findAll('.kbd-key.hint').length).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('applies shift for a single capital letter', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    await wrapper.find('[aria-pressed]').trigger('click') // shift on
    const key = (ch) => wrapper.findAll('.kbd-key').find((k) => k.text().toLowerCase() === ch)
    await key('й').trigger('click') // й -> Й
    await key('ц').trigger('click') // ц (shift reset)
    expect(input.value).toBe('Йц')
    wrapper.unmount()
  })

  it('types the punctuation the grader reminds about', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    for (const label of ['Comma', 'Full stop', 'Question mark', 'Exclamation mark', 'Dash']) {
      await wrapper.find(`[aria-label="${label}"]`).trigger('click')
    }
    await wrapper.find('[aria-label="Opening quotation mark"]').trigger('click')
    await wrapper.find('[aria-label="Closing quotation mark"]').trigger('click')
    expect(input.value).toBe(',.?!—«»')
    wrapper.unmount()
  })

  it('types a hyphen from its own key', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    input.value = 'по'
    input.selectionStart = input.selectionEnd = 2
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()

    await wrapper.find('[aria-label="Hyphen"]').trigger('click')
    expect(input.value).toBe('по-')
    wrapper.unmount()
  })

  it('lights the hyphen key when a hyphen is next (по-русски)', async () => {
    const wrapper = mount(RussianKeyboard, { attachTo: document.body })
    const input = makeInput()
    input.dataset.answer = 'Мы говори́м по-ру́сски.'
    input.value = 'мы говорим по'
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await wrapper.vm.$nextTick()
    wrapper.find('[aria-label="Toggle hint"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[aria-label="Hyphen"]').classes()).toContain('hint')
    wrapper.unmount()
  })
})
