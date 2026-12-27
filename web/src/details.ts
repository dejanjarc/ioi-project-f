import type { DialogView } from './app/dialog.ts'
import { yearPicker, type ReportingYears } from './app/reporting-year.ts'
import { colors, type Dataset, type Plant } from './data.ts'
import { supported, type Series } from './charts/series.ts'
import { ChartState } from './charts/model.ts'
import { number, t } from './i18n.ts'
import { productionGuide } from './sections/map/production-guide.ts'
import { button, el, icon, tooltip } from './ui.ts'
import { illustration } from './illustration.ts'
import { production } from './charts/production.ts'
import { comparison } from './charts/comparison.ts'
import { annualOutput } from './map/layers.ts'
import { plantLinks, measurementBasis, referencesFor } from './sources.ts'

function sourceBadge(plant: Plant, signal: AbortSignal) {
  const name = t(`sources.${plant.source_type}.name`)
  const badge = el('div', 'type')
  const help = el('button', 'type-help')
  const description = el('span', 'type-description', t(`sources.${plant.source_type}.description`))
  description.id = 'type-description'
  description.role = 'tooltip'
  description.hidden = true
  help.type = 'button'
  help.setAttribute('aria-label', t('details.explainType', { source: name }))
  help.setAttribute('aria-describedby', description.id)
  help.append(icon('guide'))

  function hide() {
    description.hidden = true
  }
  help.onpointermove = (event) => {
    if (event.pointerType === 'mouse') description.hidden = false
  }
  help.onfocus = () => {
    if (help.matches(':focus-visible')) description.hidden = false
  }
  help.onclick = (event) => {
    description.hidden = event.pointerType === 'touch' && !description.hidden
  }
  help.onblur = hide
  badge.onpointerleave = (event) => {
    if (event.pointerType === 'mouse') hide()
  }
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.target instanceof Node && !badge.contains(event.target)) hide()
    },
    { signal },
  )
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && !description.hidden) {
        event.preventDefault()
        hide()
      }
    },
    { signal },
  )
  badge.append(icon(plant.source_type), el('strong', '', name), help, description)
  return badge
}

function overview(p: Plant, series: Series, hasAnnual: boolean, signal: AbortSignal) {
  const hero = el('section', 'overview')
  const content = el('div', 'facts')
  const heading = el('h1', '', p.name)
  heading.id = 'plant-title'

  const facts = el('dl')
  const text = (key: 'fuel_or_resource' | 'milestone') =>
    t(`plants.${p.plant_id}.${key}`, {}, p[key])
  const capacityUnit = p.capacity_basis === 'peak' ? 'MWp' : 'MW'
  const resolutions = (['month', 'day', 'hour'] as const).filter((r) => supported(series, r))
  const rows = [
    [t('map.municipality'), p.municipality],
    [t('details.fuel'), text('fuel_or_resource')],
    [
      p.capacity_basis ? t(`details.capacity.${p.capacity_basis}`) : '',
      p.capacity_mw != null ? `${number(p.capacity_mw)} ${capacityUnit}` : '',
    ],
    [t('details.construction'), String(p.construction_start ?? '')],
    [text('milestone'), String(p.milestone_year ?? '')],
    [
      t('details.resolution'),
      [...(hasAnnual ? ['year'] : []), ...resolutions].map((r) => t(`resolution.${r}`).toLowerCase()).join(', '),
    ],
  ]
  for (const [label, value] of rows) {
    if (!value) continue
    const row = el('div')
    row.append(el('dt', '', label), el('dd', '', value))
    facts.append(row)
  }
  content.append(sourceBadge(p, signal), heading, facts)
  hero.append(illustration(p), content)
  return hero
}

export function plantDetails(data: Dataset, plant: Plant, years: ReportingYears): DialogView {
  let previous: ChartState | undefined

  return {
    title: () => plant.label,
    render(container, signal, navigate) {
      const year = years.current()
      const series = data.seriesFor(plant.plant_id, year)
      const reported = data.annualFor(plant.plant_id, year)
      const calculated = reported?.value == null ? annualOutput(data, plant, year) : null
      const annual = reported?.value ?? calculated?.value
      const hasMonthly = supported(series, 'month')
      const comparisonMode = plant.source_type === 'pumped_storage' ? 'hours' : 'seasons'
      const state =
        previous?.series === series
          ? previous
          : new ChartState(series, previous?.comparison ?? comparisonMode)
      if (state !== previous) {
        state.yearly = annual != null && (previous?.yearly !== false || !hasMonthly)
        if (previous) {
          if (supported(series, previous.resolution)) state.resolution = previous.resolution
          state.setMonth(`${year}${previous.month.slice(4)}`)
          const date = `${year}${previous.date.slice(4)}`
          if (series.hours.has(date)) state.date = date
          else if (previous.date.endsWith('-02-29') && series.hours.has(`${year}-02-28`))
            state.date = `${year}-02-28`
        }
        previous = state
      }
      const { events } = referencesFor(plant, year)
      const color = colors[plant.source_type]
      container.classList.add('plant-details')
      container.style.setProperty('--source', color)
      const tip = tooltip(container)
      container.addEventListener('wheel', tip.hide, { signal })
      container.addEventListener('touchmove', tip.hide, { signal })

      const main = el('section', 'production')
      const yearControl = yearPicker(years, signal).field
      const extra = el('section')
      const info = el('div', 'context')

      const providers = new Set(series.months.flatMap((d) => (d.source ? [d.source] : [])))
      const annualSources = calculated
        ? providers
        : new Set(reported?.source ? [reported.source] : [])
      const more = button(
        t('details.more'),
        () => navigate(productionGuide(plant.source_type)),
        'read-more',
        'book',
      )
      more.append(more.title)
      const fact = t(`plants.${plant.plant_id}.fact`, {}, '')
      if (fact) info.append(el('strong', '', fact))
      info.append(el('p', '', t(`plants.${plant.plant_id}.context`, {}, plant.context)), more)
      container.append(overview(plant, series, annual != null, signal))

      let summary: HTMLElement | undefined
      if (annual != null) {
        summary = el('div')
        summary.append(el('p', 'annual-output', `${number(annual)} GWh`))
        if (calculated?.partial) summary.append(el('p', 'muted', t('chart.partial')))
        const annualBasis = measurementBasis(annualSources)
        if (annualBasis) summary.append(el('p', 'muted basis', annualBasis))
        const mapBasis = measurementBasis(providers)
        if (
          reported &&
          mapBasis &&
          annualBasis &&
          mapBasis !== annualBasis &&
          series.months.every((month) => month.value !== null)
        ) {
          summary.append(el('p', 'muted', t('details.mapBasis', { basis: mapBasis })))
        }
        if (!hasMonthly) summary.append(el('p', 'muted', t('details.annualOnly', { year })))
      }
      container.append(main, info, extra, plantLinks(plant))

      if (!hasMonthly) extra.remove()
      if (!hasMonthly && !summary) {
        const toolbar = el('div', 'chart-tools')
        toolbar.append(el('h2', '', t('chart.title')), yearControl)
        main.append(toolbar, el('p', 'muted', t('chart.noYear', { year })))
        return
      }

      const annotations = Object.fromEntries(
        Object.entries(events ?? {}).map(([key, event]) => [
          key,
          {
            label: t(`chart.${event.label}`),
            note: t(`chart.${event.note}`),
            maintenance: event.label === 'maintenance',
          },
        ]),
      )
      const charts = { state, color, tip }
      let redrawComparison: (() => void) | undefined
      const basis = measurementBasis(providers)
      const redraw = production(main, {
        ...charts,
        yearControl,
        annual: summary,
        monthlyBasis: basis ? el('p', 'muted basis', basis) : undefined,
        onYearlyChange(yearly) {
          extra.hidden = yearly
          if (!yearly && hasMonthly) {
            if (redrawComparison) redrawComparison()
            else redrawComparison = comparison(extra, charts)
          }
        },
        annotations,
        monthlyOnly: t('chart.monthlyOnly'),
        unavailable: t('chart.unavailable'),
        gapNote: t('chart.gap'),
        negativeNote: t('chart.negative'),
      })
      let width = main.clientWidth
      const observer = new ResizeObserver(() => {
        if (width === main.clientWidth) return
        width = main.clientWidth
        tip.hide()
        redraw()
        if (!state.yearly) redrawComparison?.()
      })
      observer.observe(main)
      signal.addEventListener('abort', () => observer.disconnect(), { once: true })
    },
  }
}
