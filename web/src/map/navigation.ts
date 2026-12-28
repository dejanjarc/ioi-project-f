import { select, zoom, zoomIdentity, type ZoomTransform } from 'd3'
import { desktop } from '../app/layout.ts'
import { t } from '../i18n.ts'
import type { State } from '../state.ts'
import { button, el, syncRange } from '../ui.ts'

interface NavigationControls {
  bounds: () => [[number, number], [number, number]]
  center: () => [number, number]
  clearHover: () => void
  draw: () => void
  reset: () => void
}

/** Use the same zoom transform for gestures, buttons and region focus. */
export function mapNavigation(
  root: SVGSVGElement,
  nav: HTMLElement,
  signal: AbortSignal,
  state: State,
  controls: NavigationControls,
) {
  const svg = select(root)
  const slider = el('input')
  slider.type = 'range'
  slider.min = '1'
  slider.max = '12'
  slider.step = '0.01'
  function constrain(transform: ZoomTransform) {
    const [[left, top], [right, bottom]] = controls.bounds()
    // Keep the country inside its fitted frame at zoom 1. At higher zoom,
    // stop panning when an outer edge returns to that frame.
    const shift = 1 - transform.k
    const x = Math.max(right * shift, Math.min(left * shift, transform.x))
    const y = Math.max(bottom * shift, Math.min(top * shift, transform.y))
    return zoomIdentity.translate(x, y).scale(transform.k)
  }

  const behavior = zoom<SVGSVGElement, unknown>()
    .filter((event) => {
      if (event.ctrlKey || event.button) return false
      // At country scale a single finger scrolls the page. Pinch to zoom before panning.
      if (!desktop() && state.transform.k === 1 && event.type === 'touchstart')
        return event.touches.length > 1
      return true
    })
    .scaleExtent([1, 12])
    .constrain(constrain)
    .on('start', controls.clearHover)
    .on('zoom', (event) => {
      state.transform = event.transform
      if (slider.valueAsNumber !== state.transform.k) slider.value = String(state.transform.k)
      syncRange(slider)
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          controls.draw()
        })
    })
  let frame = 0
  svg.call(behavior)
  slider.value = String(state.transform.k)
  syncRange(slider)
  slider.oninput = () => svg.call(behavior.scaleTo, Number(slider.value), controls.center())

  function animate(target: ZoomTransform) {
    svg.interrupt()
    const clamped = constrain(target)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches)
      svg.call(behavior.transform, clamped)
    else svg.transition().duration(260).call(behavior.transform, clamped)
  }

  function zoomBy(factor: number) {
    const tr = state.transform
    const k = Math.max(1, Math.min(12, tr.k * factor))
    const [centerX, centerY] = controls.center()
    const [x, y] = tr.invert([centerX, centerY])
    animate(zoomIdentity.translate(centerX - x * k, centerY - y * k).scale(k))
  }

  const zoomIn = button('', () => zoomBy(1.5), '', 'plus')
  const zoomOut = button('', () => zoomBy(1 / 1.5), '', 'minus')
  const reset = button('', controls.reset, 'panel', 'reset')
  const box = el('div', 'panel zoom')
  box.append(zoomIn, slider, zoomOut)
  nav.append(box, reset)

  function translate() {
    slider.setAttribute('aria-label', t('map.zoom'))
    for (const [control, key] of [
      [zoomIn, 'zoomIn'],
      [zoomOut, 'zoomOut'],
      [reset, 'reset'],
    ] as const) {
      control.title = t(`map.${key}`)
      control.setAttribute('aria-label', control.title)
    }
  }

  signal.addEventListener(
    'abort',
    () => {
      svg.interrupt().on('.zoom', null)
      behavior.on('zoom', null).on('start', null)
      cancelAnimationFrame(frame)
    },
    { once: true },
  )

  return {
    animate,
    translate,
    setTransform(target: ZoomTransform) {
      svg.call(behavior.transform, constrain(target))
    },
  }
}
