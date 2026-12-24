import '@fontsource-variable/roboto'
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
  const mapSection = prepareMap(change, () => dialog.show(sourcesDialog(year)))
  const [map, national, sourcesDialog] = await Promise.all([
    mapSection,
    prepareNational(mapSection, () => updateMap(year)),
    prepareSources(),
  ])
  const years = [...new Set([...(map.years ?? []), ...(national.years ?? [])])].sort(
    (a, b) => b - a,
  )
  let year = years[0] ?? new Date().getFullYear()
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
  const yearField = el('label', 'reporting-year')
  const yearLabel = el('span')
  const yearSelect = el('select')
  yearSelect.append(...years.map((value) => new Option(String(value))))
  yearSelect.value = String(year)
  yearField.append(yearLabel, yearSelect)
  const yearStatus = el('span', 'reporting-status')
  yearStatus.setAttribute('role', 'status')
  get('.map-tools').prepend(yearField, yearStatus)
  let yearRequest = 0
  let status: 'loading' | 'error' | undefined

  yearSelect.addEventListener('change', async () => {
    const next = Number(yearSelect.value)
    const request = ++yearRequest
    status = 'loading'
    translateYear()
    try {
      await Promise.all([map.loadYear(next), national.loadYear(next)])
      if (request !== yearRequest || controller.signal.aborted) return
      year = next
      status = undefined
      refresh()
    } catch (error) {
      if (request !== yearRequest || controller.signal.aborted) return
      console.error(error)
      yearSelect.value = String(year)
      status = 'error'
      translateYear()
    }
  })
  const projectLink = get('.project-link')
  projectLink.prepend(icon('github'))

  function translateYear() {
    yearLabel.textContent = t('ui.year')
    yearStatus.textContent = status ? t(`ui.${status}`) : ''
  }

  function refresh() {
    get('footer strong').textContent = t('ui.group')
    projectLink.setAttribute('aria-label', t('ui.projectLink'))
    translateYear()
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
