import { cycleHistory } from './cycle'
import { getNutrients } from '../data/nutrients'
import { addDays, todayKey } from './date'
import { getDayTotals, hasAnyDayData, summarizeDayItems } from './reports'
import { isValidEventDate } from './parser'

const knownNumber = (value) => typeof value !== 'boolean' && value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
const rounded = (value) => value == null ? null : Math.round(value * 10) / 10
const average = (values) => values.length ? values.reduce((sum, value) => sum + Number(value), 0) / values.length : null
const evidenceId = (record, date, group, index) => record.id || `legacy:${date}:${group}:${index}`
const dayStatus = (day) => !hasAnyDayData(day) ? 'not-recorded' : day?.completeness === 'complete' ? 'complete' : 'partial'
const scoreFor = (event, kind) => {
  const value = event.kind === 'wellbeing' ? event[kind] : event.kind === kind ? event.score : null
  return knownNumber(value) && Number(value) >= 1 && Number(value) <= 10 ? Number(value) : null
}

const scoreSummary = (items, kind) => {
  const records = items.flatMap(({ date, day }) => (day?.bodyEvents ?? []).map((event, index) => ({
    ...event, date, score: scoreFor(event, kind), recordId: evidenceId(event, date, 'bodyEvents', index),
  }))).filter((event) => event.score !== null)
  const dates = [...new Set(records.map((event) => event.date))]
  // Average daily means, so a day with many check-ins does not outweigh another day.
  const dailyMeans = dates.map((date) => average(records.filter((record) => record.date === date).map((record) => record.score)))
  return { count: dates.length, dates, average: rounded(average(dailyMeans)), recordIds: records.map((record) => record.recordId) }
}

export const buildAnalysisBundle = (days, settings, options = {}) => {
  const endDate = options.endDate ?? todayKey()
  if (!isValidEventDate(endDate)) throw new Error('Analysis end date must be a real calendar date.')
  const windowDays = Math.min(366, Math.max(1, Math.floor(Number(options.windowDays) || 28)))
  const startDate = addDays(endDate, 1 - windowDays)
  const cycle = cycleHistory(days,endDate)
  const nutrients = getNutrients(settings)
  const items = Array.from({ length: windowDays }, (_, index) => {
    const date = addDays(startDate, index)
    const day = days[date]
    return { date, day, totals: getDayTotals(day, nutrients) }
  })
  const metrics = summarizeDayItems(items, nutrients)
  const recorded = items.filter(({ day }) => hasAnyDayData(day))
  const energy = scoreSummary(items, 'energy')
  const hunger = scoreSummary(items, 'hunger')
  const mood = scoreSummary(items, 'mood')
  const stress = scoreSummary(items, 'stress')
  const records = recorded.flatMap(({ date, day }) => ['events', 'bodyEvents', 'bowelEvents', 'hydrationEvents', 'glp1Doses', 'bodyCompositionEntries', 'healthCheckpoints'].flatMap((group) => (day[group] ?? []).map((record, index) => ({
    ...record,
    id: evidenceId(record, date, group, index),
    date,
    recordGroup: group,
    source: record.source ?? 'legacy-unspecified',
    estimateStatus: record.estimateStatus ?? 'unspecified',
  }))))
  return {
    app: 'WellFed',
    type: 'wellfed-analysis',
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    range: { startDate, endDate, windowDays },
    interpretation: {
      missingValues: 'null means unknown or not recorded; numeric zero is a recorded zero',
      averages: 'Each metric uses only its observed dates. Nutrient totals may cover only part of a day or part of its entries.',
      completeness: 'A day is complete only when explicitly marked complete. No missing days are imputed.',
      associations: 'Recorded associations do not establish causes. Generated observations are not diagnoses.',
      legacy: 'Older entries may not have source or estimate metadata; their existing numbers are preserved.',
    },
    coverage: {
      eligibleDays: windowDays,
      recordedDays: recorded.length,
      foodDays: metrics.foodDays,
      completeDays: metrics.completeDays,
      ...metrics.coverage,
      energy,
      hunger,
      mood,
      stress,
    },
    summary: {
      waterAverageMl: rounded(metrics.waterAverage),
      caffeineAverageMg: rounded(metrics.caffeineAverage),
      alcoholAverageUnits: rounded(metrics.alcoholAverage),
      nutrientAverages: Object.fromEntries(Object.entries(metrics.nutrientAverages).map(([key, value]) => [key, rounded(value)])),
      uniquePlants: [...new Set(recorded.flatMap(({ totals }) => totals.uniquePlants))].sort(),
      bowelEvents: recorded.reduce((sum, { day }) => sum + (day.bowelEvents?.length ?? 0), 0),
      energyAverage: energy.average,
      hungerAverage: hunger.average,
      moodAverage: mood.average,
      stressAverage: stress.average,
    },
    daily: items.map(({ date, day, totals }) => ({
      date,
      status: dayStatus(day),
      cycleDay: cycle.at(date).day,
      cycleDaySource: cycle.at(date).manual ? 'manual' : cycle.at(date).start ? 'period-start' : null,
      period: day?.period ?? null,
      stoolsRecorded: day?.bowelEvents?.length ?? null,
      stoolTypes: (day?.bowelEvents ?? []).map(event => Number(event.type)).filter(type => Number.isInteger(type) && type >= 1 && type <= 7),
      waterMl: totals.observations.waterMl ? totals.waterMl : null,
      caffeineMg: totals.observations.caffeineMg ? totals.caffeineMg : null,
      alcoholUnits: totals.observations.alcoholUnits ? totals.alcoholUnits : null,
      nutrients: Object.fromEntries(nutrients.map(({ id }) => [id, totals.observedNutrients[id] ? totals.nutrients[id] : null])),
      nutrientCoverage: totals.nutrientCompleteness,
      movementRecovery: day?.movementRecovery ?? null,
      wellbeing: Object.fromEntries(['mood', 'energy', 'stress', 'hunger'].map((kind) => [kind, scoreSummary([{ date, day }], kind).average])),
      recordIds: records.filter((record) => record.date === date).map((record) => record.id),
    })),
    records,
  }
}

export const buildWellnessInsight = (days, settings, date = todayKey()) => {
  const bundle = buildAnalysisBundle(days, settings, { endDate: date, windowDays: 7 })
  const coverage = bundle.coverage
  const today = bundle.daily.find((day) => day.date === date)
  if (!coverage.recordedDays) return {
    title: 'Start wherever you are',
    body: 'A drink, a meal, or a quick note about how you feel is enough to begin. Your patterns can grow from there.',
    action: 'Record one small thing.',
    evidence: [],
    coverage,
  }
  if (coverage.energy.count >= 3) return {
    title: 'Your energy has a story',
    body: `Your energy check-ins average ${coverage.energy.average}/10 across ${coverage.energy.count} recorded days this week. These are your own observations, not a judgement.`,
    action: 'Try another check-in at a similar time tomorrow.',
    evidence: coverage.energy.dates.map((recordDate) => ({ date: recordDate, metric: 'energy', recordIds: bundle.records.filter((record) => record.date === recordDate && scoreFor(record, 'energy') !== null).map((record) => record.id) })),
    coverage,
  }
  const mentalMetric = coverage.mood.count >= 3 ? 'mood' : coverage.stress.count >= 3 ? 'stress' : null
  if (mentalMetric) return {
    title: 'Room for how you feel',
    body: `Your ${mentalMetric} check-ins average ${coverage[mentalMetric].average}/10 across ${coverage[mentalMetric].count} recorded days this week. A number is only part of the picture; your notes can hold the rest.`,
    action: 'Next time, add a sentence about what your day was like.',
    evidence: coverage[mentalMetric].dates.map((recordDate) => ({ date: recordDate, metric: mentalMetric, recordIds: bundle.records.filter((record) => record.date === recordDate && scoreFor(record, mentalMetric) !== null).map((record) => record.id) })),
    coverage,
  }
  if (coverage.waterMl.count >= 3) return {
    title: 'A drinking rhythm is taking shape',
    body: `You recorded water on ${coverage.waterMl.count} of the last 7 days, averaging ${bundle.summary.waterAverageMl} ml on those days. Unrecorded drinks may still be missing.`,
    action: 'Keep a drink nearby and record it when it suits you.',
    evidence: coverage.waterMl.dates.map((recordDate) => {
      const recordIds = bundle.records.filter((record) => record.date === recordDate && record.recordGroup === 'hydrationEvents').map((record) => record.id)
      return { date: recordDate, metric: 'waterMl', recordIds: recordIds.length ? recordIds : [`legacy:${recordDate}:waterMl`] }
    }),
    coverage,
  }
  if (bundle.summary.bowelEvents > 0) return {
    title: 'Body notes belong here too',
    body: `You have ${bundle.summary.bowelEvents} stool ${bundle.summary.bowelEvents === 1 ? 'entry' : 'entries'} this week. Appearance and comfort can be recorded separately, so changes have useful context.`,
    action: 'Add a brief comfort or energy note when you have a moment.',
    evidence: bundle.records.filter((record) => record.recordGroup === 'bowelEvents').map((record) => ({ date: record.date, metric: 'stool', recordIds: [record.id] })),
    coverage,
  }
  return {
    title: today?.status === 'complete' ? 'A day recorded, in your own way' : 'Small notes make a useful picture',
    body: `${coverage.recordedDays} ${coverage.recordedDays === 1 ? 'day has' : 'days have'} something recorded this week. There is no need to fill every field; unknown values stay unknown.`,
    action: 'Next time, reuse a regular meal or add how you feel.',
    evidence: bundle.daily.filter((day) => day.status !== 'not-recorded').map((day) => ({ date: day.date, metric: 'recorded-day', recordIds: day.recordIds })),
    coverage,
  }
}
