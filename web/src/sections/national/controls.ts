import { language, t } from '../../i18n.ts'
import { button, el, get } from '../../ui.ts'
import type { GenerationFilter } from '../../state.ts'
import { sourceIds, type SourceId } from './data.ts'

export const label = (source: SourceId) => t(`national.sources.${source}`)

function sourceOptions(short: boolean) {
  const ids = ['', 'hydro', 'thermal', ...sourceIds] as const
  return ids.map((id) => {
    if (!id) return new Option(t('map.allTypes'), id)
    if (id === 'hydro' || id === 'thermal') {
      const source = t(`sources.${id}.name`)
      return new Option(short ? source : t('national.mapOnly', { source }), id)
    }
    return new Option(short ? t(`national.short.${id}`) : label(id), id)
  })
}

export function panelControls(
  root: HTMLElement,
  container: HTMLElement,
  chart: HTMLElement,
  filterSource: (source: GenerationFilter) => void,
) {
  const heading = el('h2')
  heading.id = 'national-title'
  root.setAttribute('aria-labelledby', heading.id)
  const mapSource = el('select', 'map-source')
  get('#filters', container).after(mapSource)
  mapSource.onchange = () => filterSource(mapSource.value as GenerationFilter)
  const sourceField = el('div', 'national-field')
  const sourceLabel = el('label')
  const chartSource = el('select')
  chartSource.id = 'national-chart-source'
  sourceLabel.htmlFor = chartSource.id
  sourceField.append(sourceLabel, chartSource)
  chartSource.addEventListener('change', () => filterSource(chartSource.value as GenerationFilter))
  const jump = button(
    '',
    () => {
      root.classList.remove('collapsed')
      translateToggle()
      root.scrollIntoView({ block: 'start' })
    },
    'chart-link',
  )
  const back = button('', () => container.scrollIntoView({ block: 'start' }), 'map-link')
  const content = el('div', 'national-panel-content')
  content.id = 'national-data'
  content.append(sourceField, chart)
  const toggle = button(
    '',
    () => {
      root.classList.toggle('collapsed')
      translateToggle()
    },
    'national-toggle',
    'back',
  )
  toggle.setAttribute('aria-controls', content.id)

  function translateToggle() {
    const collapsed = root.classList.contains('collapsed')
    toggle.setAttribute('aria-expanded', String(!collapsed))
    toggle.title = t(collapsed ? 'national.expand' : 'national.collapse')
    toggle.setAttribute('aria-label', toggle.title)
  }

  const header = el('div', 'national-header')
  header.append(heading, back, toggle)
  get('.map-keys', container).append(jump)
  root.append(header, content)

  let locale: typeof language | undefined
  function update(filter: GenerationFilter) {
    if (locale !== language) {
      locale = language
      heading.textContent = t('national.heading')
      translateToggle()
      sourceLabel.textContent = t('national.scope')
      jump.textContent = `${t('national.chartLink')} ↓`
      back.textContent = `${t('national.back')} ↑`
      chartSource.replaceChildren(...sourceOptions(false))
      mapSource.setAttribute('aria-label', t('map.filters'))
      mapSource.replaceChildren(...sourceOptions(true))
    }
    for (const select of [chartSource, mapSource]) {
      select.value = filter
      select.classList.toggle('filtered', !!filter)
    }
  }
  return { update, chartSource }
}
