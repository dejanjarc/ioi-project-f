import '@fontsource-variable/ibm-plex-sans'
import '@fontsource/ibm-plex-serif/latin-400.css'
import '@fontsource/ibm-plex-serif/latin-ext-400.css'
import '@fontsource/ibm-plex-serif/latin-600.css'
import '@fontsource/ibm-plex-serif/latin-ext-600.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-ext-400.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import '@fontsource/ibm-plex-mono/latin-ext-600.css'
import '@awesome.me/webawesome/dist/components/button-group/button-group.js'
import './style.css'
import { createDialog } from './app/dialog.ts'
import type { ReportingYears } from './app/reporting-year.ts'
import type { Section } from './app/sections.ts'
import { prepareSources } from './sources.ts'
import { init, setLanguage, t, type Language } from './i18n.ts'
import prepareMap from './sections/map/index.ts'
import prepareNational from './sections/national/index.ts'
import { button, el, get, icon } from './ui.ts'

async function start() {
  try {
    document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'light'
  } catch {}

  await init()
  const main = get('main')
  const dialog = createDialog(change)
  const controller = new AbortController()

  function change(language: Language) {
    setLanguage(language)
    refresh()
    dialog.refresh('.languages [aria-pressed=true]')
    if (!dialog.open) {
      get('header').querySelector<HTMLButtonElement>('.languages [aria-pressed=true]')?.focus()
    }
  }

  main.textContent = t('ui.loading')
  const mapSection = prepareMap(change, () => reportingYears)
  const [map, national, sourcesDialog] = await Promise.all([
    mapSection,
    prepareNational(mapSection, () => updateMap(year), () => reportingYears),
    prepareSources(),
  ])
  const years = [...new Set([...(map.years ?? []), ...(national.years ?? [])])].sort(
    (a, b) => b - a,
  )
  let year = years[0] ?? new Date().getFullYear()
  let yearRequest = 0
  const reportingYears: ReportingYears = {
    available: years,
    current: () => year,
    async select(next) {
      const request = ++yearRequest
      if (next === year) return
      await Promise.all([map.loadYear(next), national.loadYear(next)])
      if (request !== yearRequest || controller.signal.aborted) return
      year = next
      refresh()
      dialog.refresh('.reporting-year select')
    },
  }
  await Promise.all([map.loadYear(year), national.loadYear(year)])
  main.replaceChildren()

  function mount(id: string, section: Section) {
    const root = el('section')
    root.id = id
    main.append(root)
    return section.mount(root, dialog.show, controller.signal)
  }

  const updateMap = mount('explore', map)
  const updateNational = national.mount(
    get('#national', map.container),
    dialog.show,
    controller.signal,
  )
  const views = [updateMap, updateNational]
  const projectLink = get('.project-link')
  const sourcesLink = button('', () => dialog.show(sourcesDialog(year)), 'sources')
  projectLink.before(sourcesLink)
  projectLink.prepend(icon('github'))

  function refresh() {
    get('footer strong').textContent = t('ui.group')
    sourcesLink.textContent = t('ui.sources')
    projectLink.setAttribute('aria-label', t('ui.projectLink'))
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
