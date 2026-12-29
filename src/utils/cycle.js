import { addDays } from './date'

// ISO date keys in UTC keep calendar differences independent of daylight saving.
const distance = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000

export function cycleHistory(days, through) {
  const starts = Object.keys(days)
    .filter((date) => date <= through && days[date]?.period?.start === true)
    .sort()
  const last = starts.at(-1)
  const lengths = starts
    .slice(1)
    .map((date, i) => distance(starts[i], date))
    .slice(-6)
    .sort((a, b) => a - b)
  const n = lengths.length
  const length = n
    ? Math.round(
        (lengths[Math.floor((n - 1) / 2)] + lengths[Math.floor(n / 2)]) / 2,
      )
    : null
  const forecast = n
    ? {
        date: addDays(last, length),
        from: addDays(last, lengths[0]),
        to: addDays(last, lengths[n - 1]),
      }
    : null
  function at(date) {
    const start = starts.findLast((key) => key <= date)
    const manual = Number(days[date]?.cycleDay)
    const count = start ? distance(start, date) + 1 : null
    const day =
      start === date
        ? 1
        : Number.isInteger(manual) && manual > 0
          ? manual
          : count
    return {
      day,
      start,
      period: days[date]?.period ?? null,
      manual: day != null && day === manual && date !== start,
    }
  }
  return { starts, lengths, length, last, forecast, at }
}

export function cycleGroups(daily) {
  return ['1–7', '8–14', '15–21', '22+'].map((label, i) => {
    const entries = daily.filter(
      (row) =>
        row.cycleDay > 0 &&
        Math.min(3, Math.floor((row.cycleDay - 1) / 7)) === i,
    )
    return { label, entries }
  })
}
export function observedMean(entries, read) {
  const values = entries.map(read).filter(Number.isFinite)
  return {
    count: values.length,
    value: values.length
      ? Math.round(
          (10 * values.reduce((sum, x) => sum + x, 0)) / values.length,
        ) / 10
      : null,
  }
}
