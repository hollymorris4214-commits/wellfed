import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../data/nutrients'
import { weekLens, wellbeingNote, latestObserved } from './weekLens'

const end = '2027-01-03'
const lens = (days) => weekLens(days, defaultSettings, end)
const meal = (nutrients, name = 'Oats') => ({ nutrients, name, type: 'meal' })
const check = (...scores) => ({
  bodyEvents: scores.map((energy) => ({ kind: 'wellbeing', energy })),
})

describe('rolling home overview', () => {
  it('covers local calendar dates across a year boundary and ignores future days', () => {
    const week = lens({ '2027-01-04': check(8) })
    expect(week.dates[0]).toBe('2026-12-28')
    expect(week.dates.at(-1)).toBe(end)
    expect(week.recordedDays).toBe(0)
  })
  it('keeps explicitly recorded zeroes, skips unknowns and compares non-overlapping weeks', () => {
    const week = lens({
      '2026-12-27': { events: [meal({ proteinG: 13 })] },
      '2026-12-28': { events: [meal({ proteinG: 0 })] },
      '2026-12-29': { events: [meal({ proteinG: '' })] },
      [end]: { events: [meal({ proteinG: 12, caloriesKcal: 200 })] },
    })
    expect(week.overview[0]).toMatchObject({
      id: 'proteinG',
      average: 6,
      count: 2,
      previous: 13,
      previousCount: 1,
      values: [0, null, null, null, null, null, 12],
    })
    expect(week.food).toHaveLength(1)
  })
  it('averages multiple check-ins within a day and waits for evidence at both ends', () => {
    const days = {
      '2026-12-28': check(2, 4),
      '2026-12-29': check(5),
      [end]: check(10),
    }
    const energy = lens(days).overview[0]
    expect(energy.average).toBe(6)
    expect(wellbeingNote(lens(days).body)).toBeNull()
    expect(
      wellbeingNote(lens({ ...days, '2027-01-02': check(6) }).body),
    ).toContain('4.0/10 in the first three days and 8.0/10')
  })
  it('shows water-only weeks and does not treat unobserved defaults as logs', () => {
    const week = lens({
      '2026-12-29': { waterMl: 0 },
      [end]: { waterMl: 0, observations: { waterMl: true } },
    })
    expect(week.overview).toHaveLength(1)
    expect(week.overview[0]).toMatchObject({
      id: 'water',
      average: 0,
      count: 1,
    })
  })
  it('counts food sources by distinct date, includes supplements in totals and deduplicates plants', () => {
    const oats = { ...meal({ ironMg: 2 }), plantFoods: [' Oats', 'oats'] }
    const supplement = {
      type: 'supplement',
      name: 'Iron',
      nutrients: { ironMg: 8 },
    }
    const week = lens({
      '2026-12-29': { events: [oats, oats, supplement] },
      [end]: { events: [oats, supplement] },
    })
    expect(week.plants).toEqual(['oats'])
    expect(week.overview[0]).toMatchObject({
      id: 'ironMg',
      average: 11,
      source: 'Oats contributed iron on 2 days.',
    })
  })
  it('finds a previous observed date without treating cycle-only records as nutrition', () => {
    expect(
      latestObserved(
        {
          '2026-12-01': check(5),
          '2026-12-02': { cycleDay: 3 },
          [end]: check(7),
        },
        defaultSettings,
        end,
      ),
    ).toBe('2026-12-01')
  })
})
