import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildFoodEntry } from './food-entry'

const nutrients = [
  { id: 'proteinG', templateKey: 'protein_g' },
  { id: 'fibreG', templateKey: 'fibre_g' },
  { id: 'caloriesKcal', templateKey: 'total_calories_kcal' },
]
const previous = {
  id: 'legacy-food-1',
  type: 'snack',
  name: 'My usual yoghurt',
  date: '2026-06-15',
  time: '10:30',
  cycleDay: 12,
  satietyScore: 7,
  plantFoods: ['blueberries'],
  plantServings: 1,
  caffeineMg: 0,
  alcoholUnits: null,
  nutrients: {
    proteinG: 12,
    fibreG: null,
    caloriesKcal: 160,
    customHistoricField: 3,
  },
  quantity: 150,
  unit: 'g',
  source: 'label',
  estimateStatus: 'label',
  sourceNotes: 'Package label\nChecked against my usual bowl.',
  notes: 'First line\nSecond line',
  timezone: 'Europe/London',
  pcosContext: { eatingDriver: 'hunger', notes: 'A calm morning' },
  customProvenance: { document: 'label-photo-42', reviewed: true },
  createdAt: '2026-06-15T09:30:00.000Z',
  updatedAt: '2026-06-15T09:30:00.000Z',
}

afterEach(() => vi.useRealTimers())

describe('buildFoodEntry', () => {
  it('keeps legacy event data when only its name is edited', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-06-16T12:00:00Z'))
    const edited = buildFoodEntry(
      { name: 'Yoghurt and blueberries' },
      { previous, nutrients },
    )
    for (const key of [
      'id',
      'type',
      'date',
      'time',
      'cycleDay',
      'satietyScore',
      'plantFoods',
      'plantServings',
      'caffeineMg',
      'alcoholUnits',
      'quantity',
      'unit',
      'source',
      'estimateStatus',
      'sourceNotes',
      'notes',
      'timezone',
      'pcosContext',
      'customProvenance',
      'createdAt',
    ]) {
      expect(edited[key], key).toEqual(previous[key])
    }
    expect(edited.nutrients).toEqual(previous.nutrients)
    expect(edited.name).toBe('Yoghurt and blueberries')
    expect(edited.updatedAt).toBe('2026-06-16T12:00:00.000Z')
    expect(previous.name).toBe('My usual yoghurt')
  })

  it('applies explicit changes and preserves zero separately from unknown', () => {
    const edited = buildFoodEntry(
      {
        name: 'A different bowl',
        satietyScore: '',
        cycleDay: 13,
        nutrients: { proteinG: 0, fibreG: null },
        notes: 'A fresh note\nStill multiline.',
        sourceNotes: 'A revised estimate.',
      },
      { previous, nutrients, quantity: 2, unit: 'bowls', source: 'estimated' },
    )
    expect(edited.id).toBe(previous.id)
    expect(edited.satietyScore).toBe('')
    expect(edited.cycleDay).toBe(13)
    expect(edited.nutrients).toEqual({
      proteinG: 0,
      fibreG: null,
      caloriesKcal: 160,
      customHistoricField: 3,
    })
    expect(edited.quantity).toBe(2)
    expect(edited.unit).toBe('bowls')
    expect(edited.source).toBe('estimated')
    expect(edited.estimateStatus).toBe('estimated')
    expect(edited.notes).toBe('A fresh note\nStill multiline.')
    expect(edited.pcosContext).toEqual(previous.pcosContext)
  })

  it('does not interpret multiline notes or source notes as nutrition fields', () => {
    const edited = buildFoodEntry(
      {
        notes: 'Remember this:\nprotein_g: 999\ndate: 1900-01-01',
        sourceNotes: 'Package note:\ntotal_calories_kcal: 99999',
      },
      { previous, nutrients, source: undefined },
    )
    expect(edited.date).toBe(previous.date)
    expect(edited.nutrients.proteinG).toBe(12)
    expect(edited.nutrients.caloriesKcal).toBe(160)
    expect(edited.notes).toContain('protein_g: 999')
    expect(edited.source).toBe('label')
    expect(edited.estimateStatus).toBe('label')
  })

  it('creates a fresh ID and provenance defaults for a new note', () => {
    const draft = {
      type: 'meal',
      name: 'Lunch',
      date: '2026-06-15',
      time: '12:30',
      nutrients: { proteinG: 0 },
    }
    const entry = buildFoodEntry(draft, { nutrients })
    const next = buildFoodEntry(draft, { nutrients })
    expect(entry.id).toBeTruthy()
    expect(next.id).not.toBe(entry.id)
    expect(entry.quantity).toBe(1)
    expect(entry.unit).toBe('portion')
    expect(entry.source).toBe('unknown')
    expect(entry.estimateStatus).toBe('unknown')
    expect(entry.nutrients.proteinG).toBe(0)
    expect(entry.nutrients.fibreG).toBeNull()
    expect(entry.timezone).toBeTruthy()
    expect(entry.createdAt).toBe(entry.updatedAt)
  })

  it.each([
    [{ date: '2026-02-31' }, {}],
    [{ time: '99:99' }, {}],
    [{ nutrients: { proteinG: -1 } }, {}],
    [{ nutrients: { caloriesKcal: Infinity } }, {}],
    [{ satietyScore: 11 }, {}],
    [{}, { quantity: 0 }],
    [{}, { quantity: Infinity }],
    [{ name: 'Bowl\nprotein_g: 999' }, {}],
  ])('rejects invalid input %j', (draft, options) => {
    expect(() =>
      buildFoodEntry(draft, { previous, nutrients, ...options }),
    ).toThrow()
  })
})
