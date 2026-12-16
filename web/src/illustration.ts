import type { Plant } from './data.ts'
import { t } from './i18n.ts'
import { el } from './ui.ts'

// Stylised technology diagrams. The silhouettes do not depict named facilities.
const station = {
  nuclear:
    '<path d="M56 134V91a27 27 0 0 1 54 0v43M110 101h55v33H45v-20h11M165 134q22-45 12-91h43q-10 46 12 91Z"/><path d="M177 52h43M62 88h42M120 112h35m-35 9h35"/>',
  thermal:
    '<path d="M66 134V92h29l26-17v17l26-17v17h12v42Zm93 0 5-95h15l5 95Zm31 0 4-76h15l5 76Z"/><path d="M164 51h16m-17 10h17m13 8h17m-17 9h17M77 106h72m-72 12h72"/>',
  hydro:
    '<path d="M48 77h184v14H48ZM60 91l-12 45h28l6-45Zm53 0-5 45h28V91Zm55 0 6 45h28l-12-45ZM72 77V53h40v24m40 0V53h40v24M48 68h184"/><path d="M95 95q0 26-9 37m17-37q0 27-6 37m50-37 4 37m4-37 7 37"/>',
  pumped_storage:
    '<path d="M30 50h92v15H30Zm14 15v20h55V65m-10 20 64 46h72v-28h-53v15l-73-53M43 40h66m36 102h91m-78 7h68M150 76V35l-9 10m9-10 9 10m20-10v42l-9-10m9 10 9-10"/>',
  solar: '',
  wind: '',
  biomass: '',
  biogas: '',
  waste: '',
}

export function illustration(plant: Plant) {
  const block = el('div', 'illustration')
  const fallback = () => {
    block.innerHTML = `<svg viewBox="0 0 300 180" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <circle cx="92" cy="58" r="36" fill="white" opacity=".8"/>
    <path d="M0 108 70 60 124 102 208 26 300 102V180H0Z" fill="currentColor" opacity=".16"/>
    <path d="M0 124 55 95 141 134 241 74 300 99V180H0Z" fill="currentColor" opacity=".26"/>
    <g fill="#f8fcfc" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">${station[plant.source_type]}</g>
    <path d="M0 117Q65 139 133 134T300 114V180H0Z" fill="currentColor" opacity=".75"/>
    <path d="M0 151Q80 127 171 146T300 133V180H0Z" fill="currentColor"/>
    <path d="M66 154h67m-38 7h53m25-8h32" stroke="white" opacity=".45" stroke-width="2"/>
    </svg>`
  }
  if (plant.image) {
    const img = el('img')
    img.alt = t('details.image', { plant: plant.name })
    img.onerror = fallback
    img.src = plant.image
    block.append(img)
  } else fallback()
  return block
}
