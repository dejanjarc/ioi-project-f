import { loadRegister, readAsset } from './app/assets.ts'
import type { DialogView } from './app/dialog.ts'
import type { Plant } from './data.ts'
import { date, t } from './i18n.ts'
import { el, icon } from './ui.ts'

type Site = Pick<Plant, 'plant_id' | 'label' | 'location_source' | 'profile_source'>

interface PlantReferences {
  report?: string
  notice?: string
  events?: Record<string, { label: string; note: string }>
}

interface Publication {
  group: string
  url: string
  year?: number
  provider?: string
  note?: string
  licence?: string
}

interface Report {
  annual?: string
  coverage?: string
  monthlyReports?: Record<string, string>
}

interface Catalogue {
  categories: Record<string, string[]>
  publications: Record<string, Publication>
  plants: Record<string, Record<string, PlantReferences>>
  basis: Record<string, string>
  provenance: Record<string, Record<string, Report | string>>
}

let catalogue: Catalogue

export function referencesFor(plant: Site, year: number): PlantReferences {
  return catalogue.plants[plant.plant_id]?.[year] ?? {}
}

export function measurementBasis(providers: Set<string>) {
  const [provider] = providers
  if (providers.size === 1 && catalogue.basis[provider])
    return t(`chart.${catalogue.basis[provider]}`)
}

function link(text: string, href: string) {
  const a = el('a', '', text)
  a.href = href
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  a.append(icon('external'))
  return a
}

function publications(year: number) {
  return Object.entries(catalogue.publications).filter(
    ([, item]) => !item.year || item.year === year,
  )
}

function publicationLink(key: string, item: Publication) {
  const title = t(`ui.references.titles.${key}`, {}, item.provider ?? key)
  return link(item.year ? `${title} ${item.year}` : title, item.url)
}

export function referenceLinks(keys: readonly string[]) {
  return keys.flatMap((key) => {
    const item = catalogue.publications[key]
    return item ? [publicationLink(key, item)] : []
  })
}

class SourceGroup {
  readonly links = new Map<string, HTMLAnchorElement>()
  readonly months: HTMLAnchorElement[] = []
  readonly notes = new Set<string>()

  addPublication(key: string, item: Publication) {
    this.links.set(item.url, publicationLink(key, item))
    if (item.note) this.notes.add(item.note)

    if (item.licence) {
      const licence = catalogue.publications[item.licence]
      if (licence) this.links.set(licence.url, publicationLink(item.licence, licence))
    }
  }

  addLink(title: string, url: string) {
    this.links.set(url, link(title, url))
  }
}

function addReports(group: SourceGroup, year: number) {
  for (const [provider, report] of Object.entries(catalogue.provenance[year] ?? {})) {
    if (typeof report === 'string') continue

    for (const key of ['annual', 'coverage'] as const) {
      const url = report[key]
      if (url) group.addLink(t(`ui.references.${key}`, { provider }), url)
    }

    // Numeric keys like "10" precede zero-padded keys in JavaScript objects.
    const months = Object.entries(report.monthlyReports ?? {})
    months.sort(([a], [b]) => Number(a) - Number(b))
    for (const [month, url] of months) {
      const label = date(`${year}-${month.padStart(2, '0')}`, { month: 'long' })
      group.months.push(link(`${provider} ${label}`, url))
    }
  }
}

/** Keep general publications and plant credits tied to the active reporting year. */
function groupedLinks(year: number, plants: Site[]) {
  const groups = new Map<string, SourceGroup>()

  function group(key: string) {
    const section = groups.get(key) ?? new SourceGroup()
    groups.set(key, section)
    return section
  }

  for (const [key, item] of publications(year)) {
    if (item.group !== 'reports') group(item.group).addPublication(key, item)
  }

  for (const plant of plants) {
    const { notice } = referencesFor(plant, year)
    if (notice)
      group('operators').addLink(t('ui.references.notice', { plant: plant.label }), notice)
    if (plant.location_source) group('locations').addLink(plant.label, plant.location_source)
    if (plant.profile_source) group('history').addLink(plant.label, plant.profile_source)
  }
  return groups
}

function linkList(anchors: Iterable<HTMLAnchorElement>) {
  const list = el('ul', 'source-links')
  for (const anchor of anchors) {
    const item = el('li')
    item.append(anchor)
    list.append(item)
  }
  return list
}

function disclosure(key: string, title: string, expanded: Set<string>) {
  const row = el('details')
  row.dataset.group = key
  row.open = expanded.has(key)
  row.ontoggle = () => {
    if (!row.isConnected) return
    if (row.open) expanded.add(key)
    else expanded.delete(key)
  }
  const summary = el('summary', '', title)
  summary.append(icon('down'))
  row.append(summary)
  return row
}

function appendGroup(row: HTMLElement, group: SourceGroup) {
  for (const note of group.notes) row.append(el('p', 'muted', t(note)))
  if (group.links.size) row.append(linkList(group.links.values()))
  if (group.months.length) row.append(linkList(group.months))
}

/** List each year with operating reports in the catalogue. */
function operatingReports(expanded: Set<string>) {
  const reports = disclosure('reports', t('ui.references.reports'), expanded)
  const years = new Set(
    Object.keys(catalogue.provenance)
      .filter((key) => /^\d{4}$/.test(key))
      .map(Number),
  )
  const dated = new Map<number, SourceGroup>()
  const undated = new SourceGroup()
  for (const [key, item] of Object.entries(catalogue.publications)) {
    if (item.group !== 'reports') continue
    if (!item.year) {
      undated.addPublication(key, item)
      continue
    }
    years.add(item.year)
    const group = dated.get(item.year) ?? new SourceGroup()
    group.addPublication(key, item)
    dated.set(item.year, group)
  }
  appendGroup(reports, undated)
  for (const year of [...years].sort((a, b) => b - a)) {
    const group = dated.get(year) ?? new SourceGroup()
    addReports(group, year)
    if (!group.links.size && !group.months.length) continue
    const row = disclosure(`reports-${year}`, String(year), expanded)
    row.className = 'source-year'
    appendGroup(row, group)
    reports.append(row)
  }
  if (reports.childElementCount > 1) return reports
}

function sourceDirectory(year: number, plants: Site[], expanded: Set<string>) {
  const directory = el('div', 'source-directory')
  const groups = groupedLinks(year, plants)

  directory.append(el('p', 'muted', t('ui.basis')))
  for (const [category, keys] of Object.entries(catalogue.categories)) {
    const section = el('section', 'source-category')
    const heading = el('h2', '', t(`ui.references.${category}`, {}, category))
    heading.prepend(icon(category === 'electricity' ? 'bolt' : 'layers'))
    section.append(heading)

    if (category === 'electricity') {
      const mix = disclosure('production-mix', t('national.heading'), expanded)
      for (const note of ['credit', 'intro', 'oilEstimate', 'nekScope']) {
        mix.append(el('p', 'muted', t(`national.${note}`)))
      }
      section.append(mix)
    }

    for (const key of keys) {
      if (key === 'reports') {
        const reports = operatingReports(expanded)
        if (reports) section.append(reports)
        continue
      }
      const group = groups.get(key)
      if (!group || (!group.links.size && !group.months.length)) continue

      const row = disclosure(key, t(`ui.references.${key}`, {}, key), expanded)
      appendGroup(row, group)
      section.append(row)
    }
    if (section.querySelector('details')) directory.append(section)
  }
  return directory
}

/** Keep plant footers limited to the providers and events behind the displayed series. */
export function plantLinks(year: number, plant: Plant, providers: Set<string>) {
  const section = el('section', 'references')
  const list = el('div', 'links')
  const report = referencesFor(plant, year)
  section.append(el('h2', '', t('ui.sources')))

  const group = new SourceGroup()
  for (const [key, item] of publications(year)) {
    const provider = item.provider ?? key
    if (providers.has(provider) || provider === report.report) group.addPublication(key, item)
  }

  for (const note of group.notes) section.append(el('p', '', t(note)))
  list.append(...group.links.values())
  if (plant.location_source) list.append(link(t('ui.location'), plant.location_source))
  if (plant.profile_source) list.append(link(t('details.profileSource'), plant.profile_source))
  if (report.notice) list.append(link(t('details.notice'), report.notice))
  section.append(list)
  return section
}

export async function prepareSources() {
  const [register, text] = await Promise.all([
    loadRegister(),
    readAsset(new URL('../../data/references.json', import.meta.url)),
  ])
  catalogue = JSON.parse(text)
  const sites = register.features.map((point) => point.properties)

  return function sourcesDialog(year: number): DialogView {
    const expanded = new Set(['generation', 'maps'])
    return {
      title: () => t('ui.sources'),
      compact: true,
      render(article) {
        article.append(sourceDirectory(year, sites, expanded))
      },
    }
  }
}
