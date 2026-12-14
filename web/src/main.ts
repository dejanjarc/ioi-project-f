import '@fontsource-variable/dm-sans'
import './style.css'
import { createDialog } from './app/dialog.ts'
import { createHeader } from './app/header.ts'
import type { Section } from './app/sections.ts'
import { prepareSources } from './sources.ts'
import { init, setLanguage, t, type Language } from './i18n.ts'
import prepareMap from './sections/map/index.ts'
import prepareNational from './sections/national/index.ts'
import { button, el, get } from './ui.ts'

async function start() {
  try {
    document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'light'
  } catch {}

  await init()
  const main = get('main')
  const renderHeader = createHeader()
  const dialog = createDialog(change)
  const controller = new AbortController()

  function change(language: Language) {
    setLanguage(language)
    refresh()
    dialog.translate()
    if (!dialog.open) {
      get('header')
        .querySelector<HTMLButtonElement>(
          matchMedia('(max-width:699px)').matches ? '.menu' : '.languages [aria-pressed=true]',
        )
        ?.focus()
    }
  }

  main.textContent = t('ui.loading')
  const [map, national, sourcesDialog] = await Promise.all([
    prepareMap(),
    prepareNational(),
    prepareSources(),
  ])
  const years = [...new Set([...(map.years ?? []), ...(national.years ?? [])])].sort((a, b) => b - a)
  let year = years[0] ?? new Date().getFullYear()
  main.replaceChildren()

  function mount(id: string, section: Section) {
    const root = el('section')
    root.id = id
    main.append(root)
    return section.mount(root, dialog.show, controller.signal)
  }

  const views = [mount('explore', map), mount('national', national)]

  function refresh() {
    renderHeader({
      years,
      selectedYear: year,
      change,
      changeYear(next) {
        year = next
        for (const update of views) update(year)
      },
      showSources: () => dialog.show(sourcesDialog(year)),
    })
    for (const update of views) update(year)
  }
  refresh()
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) controller.abort()
  })
}

start().catch((error) => {
  console.error(error)
  try {
    get('main').replaceChildren(
      el('strong', '', t('ui.error')),
      button(t('ui.retry'), () => location.reload()),
    )
  } catch {
    get('main').textContent = String(error)
  }
})
