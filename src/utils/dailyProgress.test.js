import { expect, it } from 'vitest'
import { dailyProgress } from './dailyProgress'
const settings = {
  waterTargetMl: 2000,
  nutrientTargets: { proteinG: 100, fibreG: 25 },
}
function progress(
  waterMl,
  proteinG,
  fibreG,
  caloriesKcal,
  overrides = {},
  hour = 20,
) {
  const nutrients = { proteinG, fibreG, caloriesKcal }
  return dailyProgress(
    {
      waterMl,
      nutrients,
      observations: { waterMl: waterMl != null },
      observedNutrients: Object.fromEntries(
        Object.entries(nutrients).map(([key, v]) => [key, v != null]),
      ),
    },
    { ...settings, ...overrides },
    2000,
    hour,
  )
}
it('never shows the low portrait before noon, even with a tiny first drink', () => {
  for (const hour of [0, 7, 8, 9, 11.99]) {
    expect(progress(0, null, null, null, {}, hour).image).toBe('calm')
    expect(progress(50, null, null, null, {}, hour).image).not.toBe('low')
  }
})
it('changes the portrait with local time without changing logged progress', () => {
  const at = (hour) => progress(500, 25, 6.25, 500, {}, hour)
  expect(at(11)).toMatchObject({
    percent: 25,
    expectedPercent: 25,
    image: 'bright',
    label: 'On track',
  })
  expect(at(14)).toMatchObject({
    percent: 25,
    expectedPercent: 50,
    image: 'calm',
  })
  expect(at(22)).toMatchObject({
    percent: 25,
    expectedPercent: 100,
    image: 'low',
  })
})
it('keeps empty days neutral and distinguishes explicit zero', () => {
  expect(progress()).toMatchObject({ percent: null, image: 'calm' })
  expect(progress(0)).toMatchObject({ percent: 0, image: 'low' })
})
it('caps each goal, preserving gaps and giving all four equal weight', () => {
  expect(progress(5000)).toMatchObject({ percent: 25, image: 'low' })
  expect(progress(1000, 50, 12.5, 1000)).toMatchObject({
    percent: 50,
    image: 'calm',
  })
  expect(progress(2000, 100, 25, 1600)).toMatchObject({
    percent: 95,
    image: 'bright',
  })
})
it('honours a separate calorie minimum and excludes disabled goals', () => {
  expect(
    progress(0, 100, 25, 1600, { minimumCalories: 1600, waterTargetMl: 0 })
      .percent,
  ).toBe(100)
})
