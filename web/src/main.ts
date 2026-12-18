import '@fontsource-variable/dm-sans'
import './style.css'
import { createDialog } from './app/dialog.ts'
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
    dialog.translate()
    if (!dialog.open) {
      get('header').querySelector<HTMLButtonElement>('.languages [aria-pressed=true]')?.focus()
    }
  }

  main.textContent = t('ui.loading')
  const mapSection = prepareMap(
    () => updateNational(year),
    change,
    () => dialog.show(sourcesDialog(year)),
  )
  const [map, national, sourcesDialog] = await Promise.all([
    mapSection,
    prepareNational(mapSection, () => updateMap(year)),
    prepareSources(),
  ])
  const years = [...new Set([...(map.years ?? []), ...(national.years ?? [])])].sort(
    (a, b) => b - a,
  )
  const year = years[0] ?? new Date().getFullYear()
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
  projectLink.prepend(icon('github'))

  function refresh() {
    get('footer strong').textContent = t('ui.group')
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
