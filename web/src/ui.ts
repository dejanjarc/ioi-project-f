import { language, t, type Language } from './i18n.ts'

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}

export function get<T extends Element = HTMLElement>(selector: string, root: ParentNode = document) {
  const node = root.querySelector<T>(selector)
  if (!node) throw new Error(selector)
  return node
}

/** Paint the filled track after both user input and programmatic selection changes. */
export function syncRange(input: HTMLInputElement) {
  const min = Number(input.min)
  const span = Number(input.max) - min
  const fraction = span > 0 ? (input.valueAsNumber - min) / span : 0
  input.style.setProperty('--progress', `${100 * fraction}%`)
}

const icons = {
  guide: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1-1 2.2m0 3v.1',
  github:
    'M9 19c-4.3 1.4-4.3-2.5-6-3m12 6v-3.9a3.4 3.4 0 0 0-.9-2.6C17 15.2 20 14.1 20 9c0-1.3-.5-2.5-1.3-3.4a4.5 4.5 0 0 0-.1-3.5S17.5 1.8 15 3.5a13 13 0 0 0-6 0C6.5 1.8 5.4 2.1 5.4 2.1a4.5 4.5 0 0 0-.1 3.5A5 5 0 0 0 4 9c0 5.1 3 6.2 5.9 6.5A3.4 3.4 0 0 0 9 18.1V22',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  heat: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0m5 0a5 5 0 1 0 10 0 5 5 0 1 0-10 0m5 0h.1',
  flows: 'M3 7h17m-5-5 5 5-5 5m6 5H4m5 5-5-5 5-5',
  external: 'M14 4h6v6M20 4 9 15M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  menu: 'M3 5h18M3 12h18M3 19h18',
  moon: 'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  reset: 'M4 10V4m0 6h6M4 10a8.2 8.2 0 1 1 1 7',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.4',
  arrow: 'm9 6 6 6-6 6',
  back: 'm15 6-6 6 6 6',
  check: 'm5 12 4 4 10-10',
  cursor: 'M4 3l6 17 2.5-7.5L20 10zM13 13l7 7',
  pin: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  layers: 'm2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  down: 'm6 9 6 6 6-6',
  nuclear:
    'M12 12h.01M21 7c2 4-14 14-18 10S19 3 21 7ZM3 7c-2 4 14 14 18 10S5 3 3 7ZM12 1C6 1 6 23 12 23S18 1 12 1Z',
  hydro: 'M2 7q2.5-3 5 0t5 0 5 0 5 0M2 12q2.5-3 5 0t5 0 5 0 5 0M2 17q2.5-3 5 0t5 0 5 0 5 0',
  thermal:
    'M12 22a8 8 0 0 1-7-12q0 3 3 3C6 9 13 7 11 2q6 3 5 10l3-4c5 9-1 14-7 14ZM12 22q-5-2 0-8 5 6 0 8Z',
  pumped_storage: 'M7 14V3m-4 4 4-4 4 4M17 3v11m-4-4 4 4 4-4M2 19q2.5-3 5 0t5 0 5 0 5 0',
  solar: 'M12 2v2m0 16v2M2 12h2m16 0h2M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
  wind: 'M2 9h12a3 3 0 1 0-3-3M2 14h16a3 3 0 1 1-3 3',
  biomass: 'M4 20 17 7M7 17C1 12 7 3 21 3c0 12-6 18-14 14Z',
  biogas: 'M3 21V12a9 9 0 0 1 18 0v9ZM3 12h18M10 21v-5h4v5',
  waste: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
}

export function icon(name: keyof typeof icons) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('icon')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', icons[name])
  svg.append(path)
  return svg
}

export function button(text: string, action: () => void, cls = '', symbol?: keyof typeof icons) {
  const b = el('button', cls)
  b.type = 'button'
  if (symbol) {
    b.append(icon(symbol))
    b.title = text
    b.setAttribute('aria-label', text)
  } else b.textContent = text
  b.onclick = action
  return b
}

export function languages(change: (lang: Language) => void) {
  const group = el('div', 'segmented languages')
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', t('ui.language'))
  for (const lang of ['en', 'sl'] as const) {
    const b = button(lang.toUpperCase(), () => change(lang))
    b.setAttribute('aria-pressed', String(lang === language))
    group.append(b)
  }
  return group
}

export function dropdown(
  title: string,
  options: [string, string][],
  value: string,
  onChange: (key: string) => void,
) {
  const select = el('select')
  select.setAttribute('aria-label', title)
  for (const [key, text] of options) select.add(new Option(text, key))
  select.value = value
  select.onchange = () => onChange(select.value)
  return select
}

/** Reuse one tooltip per surface and keep its content inside the viewport. */
export function tooltip(parent: HTMLElement) {
  const tip = el('div', 'tooltip')
  tip.hidden = true
  tip.role = 'tooltip'
  parent.append(tip)
  let lastContent = ''
  return {
    show(x: number, y: number, title: string, ...lines: string[]) {
      const content = [title, ...lines].join('\n')
      if (lastContent !== content) {
        tip.replaceChildren(el('strong', '', title), ...lines.map((line) => el('span', '', line)))
        lastContent = content
      }
      tip.hidden = false
      const left = Math.max(8, Math.min(x + 15, innerWidth - tip.offsetWidth - 8))
      const top = y - tip.offsetHeight - 14
      tip.style.left = `${left}px`
      tip.style.top = `${Math.max(8, top < 8 ? Math.min(innerHeight - tip.offsetHeight - 8, y + 18) : top)}px`
    },
    hide() {
      tip.hidden = true
    },
  }
}
