import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../data/nutrients'
import {
  buildCsvExport,
  buildDailyReport,
  getDayTotals,
  getMonthSummary,
  getWeekSummary,
} from './reports'

const date = '2026-06-15'
const meal = (id, nutrients) => ({
  id,
  date,
  time: '12:00',
  type: 'meal',
  name: 'Lunch',
  nutrients,
})

describe('observation-aware summaries', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-18T12:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('includes water-only days in weekly and monthly averages', () => {
    const days = { [date]: { date, waterMl: 1000, events: [] } }
    const week = getWeekSummary(days, defaultSettings, date)
    const month = getMonthSummary(days, defaultSettings, '2026-06')
    expect(week.waterAverage).toBe(1000)
    expect(month.waterAverage).toBe(1000)
    expect(week.coverage.waterMl.dates).toEqual([date])
    expect(month.coverage.waterMl.count).toBe(1)
    expect(week.nutrientAverages.proteinG).toBeNull()
  })

  it('includes explicitly recorded zero but excludes default unrecorded zero', () => {
    const days = {
      [date]: { date, waterMl: 1000 },
      '2026-06-16': {
        date: '2026-06-16',
        waterMl: 0,
        observations: { waterMl: true },
      },
      '2026-06-17': { date: '2026-06-17', waterMl: 0 },
    }
    const summary = getWeekSummary(days, defaultSettings, date)
    expect(summary.waterAverage).toBe(500)
    expect(summary.coverage.waterMl.count).toBe(2)
  })

  it('uses each nutrient’s recorded dates and exposes partially known event totals', () => {
    const days = {
      [date]: {
        date,
        events: [
          meal('one', { proteinG: 10, fibreG: null }),
          meal('two', { proteinG: null, fibreG: 4 }),
        ],
      },
      '2026-06-16': {
        date: '2026-06-16',
        events: [meal('three', { proteinG: 0 })],
      },
    }
    const summary = getWeekSummary(days, defaultSettings, date)
    expect(summary.nutrientAverages.proteinG).toBe(5)
    expect(summary.nutrientAverages.fibreG).toBe(4)
    expect(summary.coverage.nutrients.fibreG.count).toBe(1)
    expect(
      getDayTotals(days[date], defaultSettings).nutrientCompleteness.proteinG,
    ).toEqual({ knownEvents: 1, totalEvents: 2 })
  })

  it('does not infer complete intake or extrapolate from a snack', () => {
    const days = { [date]: { date, events: [meal('one', { proteinG: 10 })] } }
    const summary = getWeekSummary(days, defaultSettings, date)
    expect(summary.dataFlags.find((item) => item.date === date).status).toBe(
      'partial day',
    )
    expect(summary.completedLoggedDays).toHaveLength(0)
    expect(summary.projectionMetrics.count).toBe(0)
    days[date].completeness = 'complete'
    expect(
      getWeekSummary(days, defaultSettings, date).completedLoggedDays,
    ).toHaveLength(1)
  })

  it('keeps future entries separate from observed averages', () => {
    const summary = getWeekSummary(
      {
        [date]: { date, waterMl: 1000 },
        '2026-06-20': { date: '2026-06-20', waterMl: 3000 },
      },
      defaultSettings,
      date,
    )
    expect(summary.waterAverage).toBe(1000)
    expect(summary.coverage.waterMl.count).toBe(1)
  })

  it('exports unknown nutrients as blank CSV cells and clearly labels them in reports', () => {
    const day = { date, events: [meal('one', { proteinG: 10, fibreG: null })] }
    expect(buildDailyReport(day, defaultSettings)).toContain(
      'Total fibre: not recorded',
    )
    expect(buildCsvExport({ [date]: day }, defaultSettings)).not.toContain(
      'not recorded',
    )
  })

  it('keeps reference comparisons without treating unknown values as zero', () => {
    const report = buildDailyReport(
      {
        date,
        events: [meal('one', { proteinG: 150, fibreG: null, sodiumMg: 2500 })],
      },
      defaultSettings,
    )
    expect(report).toContain(
      'Strong signal (recorded amounts near your chosen references): Total protein',
    )
    expect(report).toContain('Sodium above reference')
    expect(report).not.toMatch(/Needs steering[^\n]*Total fibre/)
    expect(report).toContain('not necessarily full intake')
  })
})
