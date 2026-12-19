/** "10:30" → minutes after midnight */
const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** True when `now` is inside opening hours; handles closing after midnight (18:00–02:00). */
export function isOpen(open: string, close: string, now = new Date()): boolean {
  const t = now.getHours() * 60 + now.getMinutes()
  const o = mins(open)
  const c = mins(close)
  if (o === c) return true
  return o < c ? t >= o && t < c : t >= o || t < c
}
