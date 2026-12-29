import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../data/nutrients'
import { buildAnalysisBundle, buildWellnessInsight } from './analysis'

describe('private analysis bundle', () => {
  it('retains unknowns, coverage, provenance, and stable evidence references', () => {
    const date = '2026-06-15'
    const days = { [date]: { date, waterMl: 1000, events: [{ id: 'food-1', type: 'meal', time: '12:00', nutrients: { proteinG: 10 }, source: 'label', estimateStatus: 'label' }] } }
    const bundle = buildAnalysisBundle(days, defaultSettings, { endDate: date, windowDays: 7 })
    expect(bundle.coverage.recordedDays).toBe(1)
    expect(bundle.summary.waterAverageMl).toBe(1000)
    expect(bundle.summary.nutrientAverages.fibreG).toBeNull()
    expect(bundle.records[0]).toMatchObject({ id: 'food-1', source: 'label', estimateStatus: 'label' })
    expect(bundle.daily.at(-1).recordIds).toContain('food-1')
    expect(bundle.daily[0].waterMl).toBeNull()
  })

  it('gives a gentle empty-state next action rather than inventing a pattern', () => {
    const insight = buildWellnessInsight({}, defaultSettings, '2026-06-15')
    expect(insight.evidence).toEqual([])
    expect(insight.coverage.recordedDays).toBe(0)
    expect(insight.action).toBe('Record one small thing.')
  })

  it('uses day-weighted energy means and references each original event', () => {
    const days = {
      '2026-06-13': { date: '2026-06-13', bodyEvents: [{ id: 'a', kind: 'energy', score: 2 }, { id: 'b', kind: 'energy', score: 4 }] },
      '2026-06-14': { date: '2026-06-14', bodyEvents: [{ id: 'c', kind: 'energy', score: 6 }] },
      '2026-06-15': { date: '2026-06-15', bodyEvents: [{ id: 'd', kind: 'energy', score: 9 }] },
    }
    const insight = buildWellnessInsight(days, defaultSettings, '2026-06-15')
    expect(insight.coverage.energy.average).toBe(6)
    expect(insight.coverage.energy.count).toBe(3)
    expect(insight.evidence.flatMap((item) => item.recordIds)).toEqual(['a', 'b', 'c', 'd'])
    expect(insight.body).not.toMatch(/caused|because|diagnos/i)
  })

  it('combines mental check-ins with legacy scores while retaining actual evidence IDs', () => {
    const days = {
      '2026-06-13': { date: '2026-06-13', bodyEvents: [{ id: 'check-in-a', kind: 'wellbeing', mood: 8, energy: 2, stress: 6 }] },
      '2026-06-14': { date: '2026-06-14', bodyEvents: [{ id: 'legacy-energy', kind: 'energy', score: 4 }, { id: 'check-in-b', kind: 'wellbeing', mood: null, energy: 8, stress: 4 }] },
      '2026-06-15': { date: '2026-06-15', bodyEvents: [{ id: 'check-in-c', kind: 'wellbeing', mood: 6, energy: 10, stress: null }] },
    }
    const bundle = buildAnalysisBundle(days, defaultSettings, { endDate: '2026-06-15', windowDays: 7 })
    expect(bundle.coverage.energy.average).toBe(6)
    expect(bundle.summary.moodAverage).toBe(7)
    expect(bundle.summary.stressAverage).toBe(5)
    expect(bundle.coverage.mood.count).toBe(2)
    expect(bundle.coverage.stress.recordIds).toEqual(['check-in-a', 'check-in-b'])
    expect(bundle.daily.at(-1).wellbeing).toEqual({ mood: 6, energy: 10, stress: null, hunger: null })
    const insight = buildWellnessInsight(days, defaultSettings, '2026-06-15')
    expect(insight.evidence.flatMap((item) => item.recordIds)).toEqual(['check-in-a', 'legacy-energy', 'check-in-b', 'check-in-c'])
  })

  it('includes hydration records and uses actual IDs with an explicit legacy fallback', () => {
    const days = {
      '2026-06-13': { date: '2026-06-13', waterMl: 500, hydrationEvents: [{ id: 'drink-a', amountMl: 250, time: '09:00' }, { id: 'drink-b', amountMl: 250, time: '12:00' }] },
      '2026-06-14': { date: '2026-06-14', waterMl: 250, hydrationEvents: [{ id: 'drink-c', amountMl: 250, time: '10:00' }] },
      '2026-06-15': { date: '2026-06-15', waterMl: 1000 },
    }
    const bundle = buildAnalysisBundle(days, defaultSettings, { endDate: '2026-06-15', windowDays: 7 })
    expect(bundle.records.filter((record) => record.recordGroup === 'hydrationEvents').map((record) => record.id)).toEqual(['drink-a', 'drink-b', 'drink-c'])
    const insight = buildWellnessInsight(days, defaultSettings, '2026-06-15')
    expect(insight.evidence).toEqual([
      { date: '2026-06-13', metric: 'waterMl', recordIds: ['drink-a', 'drink-b'] },
      { date: '2026-06-14', metric: 'waterMl', recordIds: ['drink-c'] },
      { date: '2026-06-15', metric: 'waterMl', recordIds: ['legacy:2026-06-15:waterMl'] },
    ])
  })

  it('supports mood-only mental check-ins without requiring an energy measurement', () => {
    const days = Object.fromEntries(['2026-06-13', '2026-06-14', '2026-06-15'].map((date, index) => [date, { date, bodyEvents: [{ id: `mood-${index}`, kind: 'wellbeing', mood: 6, energy: null, stress: null }] }]))
    const insight = buildWellnessInsight(days, defaultSettings, '2026-06-15')
    expect(insight.body).toContain('mood check-ins average 6/10 across 3 recorded days')
    expect(insight.evidence.flatMap((item) => item.recordIds)).toEqual(['mood-0', 'mood-1', 'mood-2'])
  })
})
