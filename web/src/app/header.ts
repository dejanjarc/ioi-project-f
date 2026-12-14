import { t, type Language } from '../i18n.ts'
import { button, el, get, icon, languages } from '../ui.ts'

interface HeaderOptions {
  years: readonly number[]
  selectedYear: number
  changeYear(year: number): void
  change(language: Language): void
  showSources(): void
}

export function createHeader() {
  const header = get('header')
  const root = document.documentElement
  let dismiss = () => {}
  document.addEventListener('pointerdown', (event) => {
    if (event.target instanceof Node && !header.contains(event.target)) dismiss()
  })

  return function renderHeader({ years, selectedYear, changeYear, change, showSources }: HeaderOptions) {
    const mark = el('div', 'brand')
    mark.append(icon('bolt'))

    const year = el('label', 'year-select')
    const select = el('select')
    select.setAttribute('aria-label', t('ui.year'))
    for (const available of years) select.add(new Option(String(available)))
    select.value = String(selectedYear)
    select.disabled = !years.length
    select.onchange = () => {
      changeYear(Number(select.value))
      toggle(false)
    }
    year.append(icon('calendar'), select, icon('down'))

    const sources = button(t('ui.sources'), showSources, 'sources', 'info')
    sources.append(el('span', '', t('ui.sources')))

    const nav = el('nav', 'settings')
    nav.id = 'settings'
    const menu = button(t('ui.menu'), () => toggle(!nav.classList.contains('open')), 'menu', 'menu')
    menu.setAttribute('aria-controls', nav.id)

    function toggle(open: boolean) {
      nav.classList.toggle('open', open)
      menu.setAttribute('aria-expanded', String(open))
      menu.replaceChildren(icon(open ? 'close' : 'menu'))
    }
    toggle(false)

    const theme = button(
      '',
      () => {
        root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
        try {
          localStorage.setItem('theme', root.dataset.theme)
        } catch {}
        syncTheme()
      },
      'theme',
    )

    function syncTheme() {
      const dark = root.dataset.theme === 'dark'
      const label = t(dark ? 'ui.light' : 'ui.dark')
      theme.title = label
      theme.setAttribute('aria-label', label)
      theme.replaceChildren(icon(dark ? 'sun' : 'moon'), el('span', '', label))
    }
    syncTheme()
    if (years.length) nav.append(year)
    nav.append(sources, theme, languages(change))
    header.replaceChildren(mark, el('h1', '', t('ui.title')), menu, nav)
    header.onkeydown = (event) => {
      if (event.key === 'Escape' && nav.classList.contains('open')) {
        event.preventDefault()
        toggle(false)
        menu.focus()
      }
    }
    nav.addEventListener('focusout', (event) => {
      if (event.relatedTarget instanceof Node && !header.contains(event.relatedTarget)) toggle(false)
    })

    dismiss = () => {
      if (nav.classList.contains('open')) toggle(false)
    }
  }
}
