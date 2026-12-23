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
    '<path d="M30 50h92v15H30Zm14 15v20h55V65m-10 20 64 46h72v-28h-53v15l-73-53M43 40h66m36 102h91m-78 7h68"/><path fill="none" d="M150 76V35m-9 10 9-10 9 10M179 35v42m-9-10 9 10 9-10"/>',
  solar:
    '<g class="daylight"><circle cx="92" cy="58" r="18"/><path d="M92 30v-9M64 58h-9m17-20-7-7m47 7 7-7"/></g><path d="M84 135l7-30h12l-6 30m74 0 7-30h12l-6 30M53 119l25-45h150l-25 45Z"/><path d="M61 104h150M70 89h150M108 74l-25 45m55-45-25 45m55-45-25 45m55-45-25 45"/>',
  wind:
    '<path d="M100 136l4-69h5l4 69m61-5 3-44h4l3 44"/><path d="M106 68Q97 48 106 23l3 41q24 6 36 27l-39-19q-16 17-39 19Z"/><circle cx="106" cy="68" r="5"/><path d="M179 86q-17-8-22-25l23 22q10-14 30-10l-28 15q3 14-9 29Z"/><circle cx="179" cy="86" r="4"/>',
  biomass:
    '<path d="M86 134V86h34l28-15v15h23v48Zm69-48 3-42h12l3 90M99 100h44m-44 10h44"/><path d="M63 130V89m0-47L43 78h10L35 104h56L73 78h10Z"/><circle cx="182" cy="119" r="12"/><circle cx="206" cy="119" r="12"/><circle cx="194" cy="98" r="12"/>',
  biogas:
    '<path d="M119 130V91q40-57 80 0v39Zm0-39h80M48 132V96q44-69 88 0v36ZM48 96h88M60 101v29m64-29v29M199 104h18V66h-58v-4"/><path d="M92 103q-17 20 0 22 17-2 0-22Z"/>',
  waste:
    '<path d="M84 134V82l60-23v24h43v51ZM165 83l3-46h12l3 46m-15-34h12M98 95h61m-61 9h61"/><path d="M46 96h52l-6 38H52ZM41 88h61v8H41Zm20 0v-7h21v7m-20 16 2 21m17-21-2 21"/>',
}

export function illustration(plant: Pick<Plant, 'source_type' | 'image' | 'name'>) {
  const block = el('div', 'illustration')
  const fallback = () => {
    block.innerHTML = `<svg viewBox="0 0 300 180" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <circle class="daylight" cx="92" cy="58" r="36" fill="white" opacity=".8"/>
    <path d="M0 108 70 60 124 102 208 26 300 102V180H0Z" fill="currentColor" opacity=".16"/>
    <path d="M0 124 55 95 141 134 241 74 300 99V180H0Z" fill="currentColor" opacity=".26"/>
    <g class="station" fill="#f8fcfc" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">${station[plant.source_type]}</g>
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
