const localOffset = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Ljubljana',
  timeZoneName: 'longOffset',
})

function offsetAt(instant: number) {
  const offset = localOffset.formatToParts(instant).find((part) => part.type === 'timeZoneName')
  if (!offset) throw new Error('Missing Ljubljana time zone offset')
  return offset.value.slice(3)
}

export function localTimestamp(instant: number) {
  const offset = offsetAt(instant)
  const local = new Date(instant + Number(offset.slice(0, 3)) * 3600000)
  return local.toISOString().slice(0, 19) + offset
}

/** Ljubljana switches after midnight. Step through real hours to retain both autumn offsets. */
export function localDay(day: string) {
  const utc = Date.parse(`${day}T00:00:00Z`)
  function midnight(date: number) {
    return date - Number(offsetAt(date).slice(0, 3)) * 3600000
  }
  const start = midnight(utc)
  const end = midnight(utc + 86400000)
  return Array.from({ length: (end - start) / 3600000 }, (_, i) => start + i * 3600000)
}
