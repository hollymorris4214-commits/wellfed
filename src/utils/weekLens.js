import { getNutrients } from '../data/nutrients'
import { addDays } from './date'
import { getDayTotals } from './reports'
import { mean, METRICS } from './trendMetrics'

const known = (values) => values.filter(Number.isFinite)
function series(id, label, unit, art, values, target) {
  const current = values.slice(7)
  const recorded = known(current)
  const previous = known(values.slice(0, 7))
  return {
    id,
    label,
    unit,
    art,
    values: current,
    count: recorded.length,
    average: mean(recorded),
    previous: mean(previous),
    previousCount: previous.length,
    target: Number(target) > 0 ? Number(target) : null,
  }
}

const icons = {
  proteinG: 'protein',
  fibreG: 'fibre',
  vitaminCMg: 'citrus',
  water: 'water',
  mood: 'pond',
  energy: 'sunrise',
  stress: 'grasses',
  sleep: 'moon4',
  stool: 'stool4',
  hunger: 'bread',
}
const priority = [
  'ironMg',
  'vitaminDUg',
  'magnesiumMg',
  'vitaminCMg',
  'calciumMg',
]
function rank(row) {
  const i = priority.indexOf(row.id)
  return i < 0 ? priority.length : i
}

// Give each date equal weight even when several check-ins were logged.
export function weekLens(days, settings, end) {
  const nutrients = getNutrients(settings)
  const dates = Array.from({ length: 14 }, (_, i) => addDays(end, i - 13))
  const totals = dates.map((key) => getDayTotals(days[key], nutrients))
  const food = nutrients
    .filter((n) => ['macros', 'minerals', 'vitamins'].includes(n.group))
    .map((n) => {
      const name = n.label.replace(/^Total /, '')
      return {
        ...series(
          n.id,
          name.charAt(0).toUpperCase() + name.slice(1),
          n.unit.replace(/^ug/, 'µg'),
          icons[n.id] ?? (n.group === 'macros' ? 'meal' : 'vitamins'),
          totals.map((t) =>
            t.observedNutrients[n.id] ? t.nutrients[n.id] : null,
          ),
          settings.nutrientTargets?.[n.id],
        ),
        group: n.group,
      }
    })
  for (const row of food) {
    if (!row.count) continue
    const sources = new Map()
    for (const date of dates.slice(7)) {
      for (const event of days[date]?.events ?? []) {
        const amount = Number(event.nutrients?.[row.id])
        const name = event.name?.trim()
        if (
          !name ||
          !Number.isFinite(amount) ||
          amount <= 0 ||
          event.type === 'supplement'
        )
          continue
        const key = name.toLowerCase()
        const source = sources.get(key) ?? { name, dates: new Set(), amount: 0 }
        source.dates.add(date)
        source.amount += amount
        sources.set(key, source)
      }
    }
    const repeated = [...sources.values()]
      .filter((item) => item.dates.size >= 2)
      .sort((a, b) => b.amount - a.amount)[0]
    if (repeated)
      row.source =
        repeated.name +
        ' contributed ' +
        row.label.toLowerCase() +
        ' on ' +
        repeated.dates.size +
        ' days.'
  }
  const micros = food
    .filter((n) => n.group !== 'macros')
    .sort((a, b) => b.count - a.count || rank(a) - rank(b))
  const body = Object.entries(METRICS).map(([id, metric]) =>
    series(
      id,
      metric.label,
      metric.unit,
      icons[id],
      dates.map((key) => metric.read(days[key])),
      id === 'water' ? settings.waterTargetMl : null,
    ),
  )
  const all = [...food, ...body]
  const primary = ['proteinG', 'fibreG', micros[0].id, 'mood', 'energy']
  const overview = [
    ...primary.map((id) => all.find((n) => n.id === id)),
    ...body.filter((n) => !primary.includes(n.id)),
    ...food.filter((n) => !primary.includes(n.id)),
  ]
    .filter((row) => row.count)
    .slice(0, 5)
  const plants = [
    ...new Set(totals.slice(7).flatMap((t) => t.uniquePlants)),
  ].sort()
  const recordedDays = dates
    .slice(7)
    .filter(
      (_, i) =>
        all.some((n) => n.values[i] != null) ||
        totals[i + 7].uniquePlants.length,
    ).length
  return {
    dates: dates.slice(7),
    plants,
    recordedDays,
    overview,
    body,
    food: [...micros, ...food.filter((n) => n.group === 'macros')].filter(
      (n) => n.count,
    ),
  }
}

// Compare the ends of this week only when both have multiple days of check-ins.
export function wellbeingNote(rows) {
  for (const id of ['energy', 'mood']) {
    const row = rows.find((r) => r.id === id)
    const start = known(row.values.slice(0, 3)),
      end = known(row.values.slice(4))
    if (start.length < 2 || end.length < 2) continue
    const a = mean(start),
      b = mean(end)
    return (
      row.label +
      ' averaged ' +
      a.toFixed(1) +
      '/10 in the first three days and ' +
      b.toFixed(1) +
      '/10 in the last three.'
    )
  }
  return null
}

export function latestObserved(days, settings, before) {
  const nutrients = getNutrients(settings).filter((n) =>
    ['macros', 'minerals', 'vitamins'].includes(n.group),
  )
  return Object.keys(days)
    .filter((key) => key < before)
    .sort()
    .reverse()
    .find((key) => {
      const day = days[key]
      if (Object.values(METRICS).some((m) => Number.isFinite(m.read(day))))
        return true
      if (!day?.events?.length) return false
      const totals = getDayTotals(day, nutrients)
      return (
        totals.uniquePlants.length > 0 ||
        Object.keys(totals.observedNutrients).length > 0
      )
    })
}
