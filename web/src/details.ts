import type { DialogView } from './app/dialog.ts'
import { colors, type Dataset, type Plant } from './data.ts'
import { supported, type Series } from './charts/series.ts'
import { ChartState } from './charts/model.ts'
import { number, t } from './i18n.ts'
import { el, icon, tooltip } from './ui.ts'
import { illustration } from './illustration.ts'
import { production } from './charts/production.ts'
import { comparison } from './charts/comparison.ts'
import { annualOutput } from './map/layers.ts'
import { plantLinks, measurementBasis, referenceLinks, referencesFor } from './sources.ts'

function overview(p: Plant, series: Series, hasAnnual: boolean) {
  const hero = el('section', 'overview')
  const content = el('div', 'facts')
  const type = el('strong', 'type', t(`sources.${p.source_type}.name`))
  type.prepend(icon(p.source_type))
  const heading = el('h1', '', p.name)
  heading.id = 'plant-title'

  const facts = el('dl')
  const text = (key: 'fuel_or_resource' | 'milestone') => t(`plants.${p.plant_id}.${key}`, {}, p[key])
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
      [...(hasAnnual ? ['year'] : []), ...resolutions].map((r) => t(`resolution.${r}`)).join(', '),
    ],
  ]
  for (const [label, value] of rows) {
    if (!value) continue
    const row = el('div')
    row.append(el('dt', '', label), el('dd', '', value))
    facts.append(row)
  }
  content.append(type, heading, facts)
  hero.append(illustration(p), content)
  return hero
}

export function plantDetails(data: Dataset, year: number, plant: Plant): DialogView {
  const series = data.seriesFor(plant.plant_id, year)
  const reported = data.annualFor(plant.plant_id, year)
  const calculated = reported?.value == null ? annualOutput(data, plant, year) : null
  const annual = reported?.value ?? calculated?.value
  const hasMonthly = supported(series, 'month')
  const state = new ChartState(series, plant.source_type === 'pumped_storage' ? 'hours' : 'seasons')
  state.yearly = annual != null
  const { events } = referencesFor(plant, year)

  return {
    title: () => plant.label,
    render(container, signal) {
      const color = colors[plant.source_type]
      container.classList.add('plant-details')
      container.style.setProperty('--source', color)
      const tip = tooltip(container)
      container.addEventListener('wheel', tip.hide, { signal })
      container.addEventListener('touchmove', tip.hide, { signal })

      const main = el('section', 'production')
      const extra = el('section')
      const info = el('div', 'context')

      const providers = new Set(series.months.flatMap((d) => (d.source ? [d.source] : [])))
      const annualSources = calculated ? providers : new Set(reported?.source ? [reported.source] : [])
      const citations = new Set([...providers, ...annualSources])
      info.append(
        el('strong', '', t(`sources.${plant.source_type}.description`)),
        el('p', '', t(`plants.${plant.plant_id}.context`, {}, plant.context)),
      )
      container.append(overview(plant, series, annual != null))

      let summary: HTMLElement | undefined
      if (annual != null) {
        summary = el('div')
        summary.append(el('p', 'annual-output', `${number(annual)} GWh`))
        if (calculated?.partial) summary.append(el('p', 'muted', t('chart.partial')))
        const annualBasis = measurementBasis(annualSources)
        if (annualBasis) summary.append(el('p', 'muted basis', annualBasis))
        summary.append(...referenceLinks([...annualSources]))
        if (!hasMonthly) summary.append(el('p', 'muted', t('details.annualOnly', { year })))
      }
      container.append(main, info, extra, plantLinks(year, plant, citations))

      if (!hasMonthly) extra.remove()
      if (!hasMonthly && !summary) {
        main.append(el('p', 'muted', t('chart.noYear', { year })))
        return
      }

      const annotations = Object.fromEntries(
        Object.entries(events ?? {}).map(([key, event]) => [
          key,
          { label: t(`chart.${event.label}`), note: t(`chart.${event.note}`) },
        ]),
      )
      const charts = { state, color, tip }
      let redrawComparison: (() => void) | undefined
      const basis = measurementBasis(providers)
      const redraw = production(main, {
        ...charts,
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
