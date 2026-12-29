import { describe, expect, it } from 'vitest'
import { NUTRIENTS } from '../data/nutrients'
import { buildTemplatePrompt, isValidEventDate, isValidEventTime, parseWellFedEvent, serializeEventToTemplate } from './parser'

const event = (overrides = {}) => ({
  type: 'meal', name: 'Oats', date: '2026-06-15', time: '08:30',
  plantFoods: ['oats'], plantServings: 1, caffeineMg: 0, alcoholUnits: 0,
  nutrients: Object.fromEntries(NUTRIENTS.map((nutrient) => [nutrient.id, 0])),
  ...overrides,
})

describe('WellFed event import', () => {
  it('continues to read a complete V1 block with explicit zeros', () => {
    const parsed = parseWellFedEvent(serializeEventToTemplate(event()))
    expect(parsed.nutrients.proteinG).toBe(0)
    expect(parsed.caffeineMg).toBe(0)
    expect(parsed.plantFoods).toEqual(['oats'])
  })

  it('preserves omitted, blank, and unknown nutrients separately from confirmed zero', () => {
    const parsed = parseWellFedEvent('WELLFED_EVENT_V1\ntype: meal\nname: Lunch\ndate: 2026-06-15\ntime: 12:00\nprotein_g: 0\nfibre_g: unknown\nvitamin_d_ug:')
    expect(parsed.nutrients.proteinG).toBe(0)
    expect(parsed.nutrients.fibreG).toBeNull()
    expect(parsed.nutrients.vitaminDUg).toBeNull()
    expect(parsed.nutrients.caloriesKcal).toBeNull()
    expect(parsed.alcoholUnits).toBeNull()
  })

  it.each([
    { date: '2026-02-31' }, { date: '2025-02-29' }, { date: '2026-13-01' },
    { time: '99:99' }, { time: '24:00' }, { time: '12:60' },
    { nutrients: { proteinG: -5 } }, { caffeineMg: -1 }, { alcoholUnits: -1 },
    { plantServings: -1 }, { satietyScore: 'abc' }, { cycleDay: -1 },
  ])('rejects invalid values: %j', (overrides) => {
    expect(() => parseWellFedEvent(serializeEventToTemplate(event(overrides)))).toThrow()
  })

  it('supports leap days and valid time boundaries', () => {
    expect(isValidEventDate('2024-02-29')).toBe(true)
    expect(isValidEventDate('2026-02-29')).toBe(false)
    expect(isValidEventTime('00:00')).toBe(true)
    expect(isValidEventTime('23:59')).toBe(true)
  })

  it('round-trips provenance and unknown nutrients without inventing zeros', () => {
    const parsed = parseWellFedEvent(serializeEventToTemplate(event({
      nutrients: { proteinG: 12, fibreG: null }, source: 'label', estimateStatus: 'label', sourceNotes: 'Packet label',
    })))
    expect(parsed.nutrients.fibreG).toBeNull()
    expect(parsed.source).toBe('label')
    expect(parsed.estimateStatus).toBe('label')
    expect(parsed.sourceNotes).toBe('Packet label')
    expect(buildTemplatePrompt({ date: '2026-06-15', time: '12:00' })).toContain('Leave unknown nutrient fields blank')
  })
})
