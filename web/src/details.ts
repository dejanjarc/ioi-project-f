import type { DialogView } from './app/dialog.ts'
import { colors, type Dataset, type Plant } from './data.ts'
import { supported, type Series } from './charts/series.ts'
import { ChartState } from './charts/model.ts'
import { number, t } from './i18n.ts'
import { el, icon, tooltip } from './ui.ts'
import { illustration } from './illustration.ts'
import { production } from './charts/production.ts'
import { comparison } from './charts/comparison.ts'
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
  const resolutions = (['month', 'day', 'hour'] as const).filter((r) => supported(series, r))
  const rows = [
    [t('map.municipality'), p.municipality],
    [t('details.fuel'), text('fuel_or_resource')],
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
  const annual = data.annualFor(plant.plant_id, year)
  const state = new ChartState(series, plant.source_type === 'pumped_storage' ? 'hours' : 'seasons')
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
      const citations = new Set(providers)
      if (annual?.source) citations.add(annual.source)
      info.append(
        el('strong', '', t(`sources.${plant.source_type}.description`)),
        el('p', '', t(`plants.${plant.plant_id}.context`, {}, plant.context)),
      )
      container.append(overview(plant, series, annual?.value != null))

      if (annual?.value != null) {
        const summary = el('section', 'production')
        const value = number(annual.value, { maximumFractionDigits: 6 })
        summary.append(
          el('h2', '', t('details.annualOutput', { year })),
          el('p', 'annual-output', `${value} GWh`),
        )
        const annualBasis = measurementBasis(new Set(annual.source ? [annual.source] : []))
        if (annualBasis) summary.append(el('p', 'muted basis', annualBasis))
        if (annual.source) summary.append(...referenceLinks([annual.source]))
        container.append(summary)
      }
      container.append(main, info, extra, plantLinks(year, plant, citations))

      if (!supported(series, 'month')) {
        const coverage = annual?.value != null ? 'details.annualOnly' : 'chart.noYear'
        main.append(el('p', 'muted', t(coverage, { year })))
        extra.remove()
        return
      }

      const annotations = Object.fromEntries(
        Object.entries(events ?? {}).map(([key, event]) => [
          key,
          { label: t(`chart.${event.label}`), note: t(`chart.${event.note}`) },
        ]),
      )
      const charts = { state, color, tip }
      const redraw = production(main, {
        ...charts,
        annotations,
        monthlyOnly: t('chart.monthlyOnly'),
        unavailable: t('chart.unavailable'),
        gapNote: t('chart.gap'),
        negativeNote: t('chart.negative'),
      })
      const basis = measurementBasis(providers)
      if (basis) main.append(el('p', 'muted basis', basis))

      const redrawComparison = comparison(extra, charts)

      let width = main.clientWidth
      const observer = new ResizeObserver(() => {
        if (width === main.clientWidth) return
        width = main.clientWidth
        tip.hide()
        redraw()
        redrawComparison()
      })
      observer.observe(main)
      signal.addEventListener('abort', () => observer.disconnect(), { once: true })
    },
  }
}
