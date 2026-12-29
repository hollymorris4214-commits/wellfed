import { it, expect } from 'vitest'
import { cycleGroups, cycleHistory, observedMean } from './cycle'
import { buildAnalysisBundle } from './analysis'
import { defaultSettings } from '../data/nutrients'
const start = { period: { start: true } }
it('never infers period starts from spotting, manual numbers or future dates', () => {
  const h = cycleHistory(
    {
      '2026-01-01': start,
      '2026-02-01': { cycleDay: 1 },
      '2026-02-03': { period: { flow: 'Spotting' } },
      '2026-04-01': start,
    },
    '2026-03-01',
  )
  expect(h.forecast).toBeNull()
  expect(h.at('2026-02-01').manual).toBe(true)
  expect(h.at('2026-02-03').day).toBe(34)
})
it('predicts the next start with a median and range and recalculates after a correction', () => {
  const days = { '2026-01-01': start, '2026-01-29': start, '2026-02-28': start }
  expect(cycleHistory(days, '2026-03-01').forecast).toEqual({
    date: '2026-03-29',
    from: '2026-03-28',
    to: '2026-03-30',
  })
  days['2026-02-28'] = { period: null }
  expect(cycleHistory(days, '2026-03-01').forecast.date).toBe('2026-02-26')
})
it('includes starts outside the report window and gives each observed date one vote', () => {
  const days = {
    '2026-03-01': start,
    '2026-03-08': {
      bodyEvents: [
        { kind: 'hunger', score: 4 },
        { kind: 'wellbeing', hunger: 8, mood: 6 },
      ],
      bowelEvents: [{ type: 3 }],
      events: [{ nutrients: { proteinG: 0 } }],
    },
    '2026-03-09': { bodyEvents: [{ kind: 'wellbeing', hunger: 2 }] },
  }
  const { daily } = buildAnalysisBundle(days, defaultSettings, {
    endDate: '2026-03-10',
    windowDays: 3,
  })
  const rows = cycleGroups(daily)[1].entries
  expect(rows[0].cycleDay).toBe(8)
  expect(observedMean(rows, (d) => d.wellbeing.hunger)).toEqual({
    value: 4,
    count: 2,
  })
  expect(observedMean(rows, (d) => d.nutrients.proteinG)).toEqual({
    value: 0,
    count: 1,
  })
  expect(observedMean(rows, (d) => d.stoolsRecorded)).toEqual({
    value: 1,
    count: 1,
  })
})
