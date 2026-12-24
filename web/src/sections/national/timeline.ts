import { mixPeriods, type Hour, type MixScale, type MixPeriod } from './data.ts'

/** Match the selected local hour, keeping the offset when the hour repeats. */
function hourIndex(rows: MixPeriod[], preferred: string) {
  const clock = preferred.slice(11, 16)
  const exact = rows.findIndex((row) => row.local.slice(11) === preferred.slice(11))
  if (exact !== -1) return exact
  const next = rows.findIndex((row) => row.local.slice(11, 16) >= clock)
  return next === -1 ? Math.max(0, rows.length - 1) : next
}

export function timelineFor(days: Map<string, Hour[]>, monthlyOil?: ReadonlyMap<string, number | null>) {
  const periodCache = new Map<string, MixPeriod[]>()
  function periodsFor(year: number, scale: MixScale, day: string) {
    const key = scale === 'hour' ? day : `${year}/${scale}`
    const cached = periodCache.get(key)
    if (cached) return cached
    const periods = mixPeriods(days, year, scale, day, monthlyOil)
    periodCache.set(key, periods)
    return periods
  }

  return (year: number, scale: MixScale, day: string, preferredHour: string) => {
    const periods = day.startsWith(`${year}-`) && days.has(day) ? periodsFor(year, scale, day) : []
    const selected =
      scale === 'hour'
        ? hourIndex(periods, preferredHour)
        : periods.findIndex((row) => day.startsWith(row.key))
    const end =
      scale === 'day'
        ? Math.min(periods.length, 90 * (Math.floor(Math.max(0, selected) / 90) + 1))
        : periods.length
    const windowStart = scale === 'day' ? Math.max(0, end - 90) : 0
    const rows = periods.slice(windowStart, end)
    const cursor = Math.max(0, Math.min(rows.length - 1, selected - windowStart))
    return { periods, windowStart, rows, cursor }
  }
}
