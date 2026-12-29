export function dailyProgress(totals, settings, energyPlan, hour) {
  const minimum = Number(settings.minimumCalories)
  const goals = [
    ['Protein', 'proteinG', settings.nutrientTargets.proteinG, 'g'],
    ['Fibre', 'fibreG', settings.nutrientTargets.fibreG, 'g'],
    ['Hydration', 'waterMl', settings.waterTargetMl, 'ml'],
    [
      'Minimum calories',
      'caloriesKcal',
      minimum > 0 ? minimum : energyPlan,
      'kcal',
    ],
  ].map(([label, key, target, unit]) => {
    const water = key === 'waterMl'
    const recorded = water
      ? totals.observations.waterMl
      : totals.observedNutrients[key]
    const amount = recorded
      ? water
        ? totals.waterMl
        : totals.nutrients[key]
      : null
    const ratio =
      target > 0 && Number.isFinite(Number(target))
        ? Math.min(1, Math.max(0, amount ?? 0) / target)
        : null
    return { label, amount, target, unit, ratio }
  })
  const active = goals.filter((goal) => goal.ratio !== null)
  const average = active.some((goal) => goal.amount !== null)
    ? active.reduce((sum, goal) => sum + goal.ratio, 0) / active.length
    : null
  // Only the illustration follows the clock. Never scale the daily totals.
  const expected = Math.max(0, Math.min(1, (hour - 8) / 12))
  const onTrack = average != null && average > 0 && average >= expected * 0.8
  const low = hour >= 12 && average != null && average < expected * 0.4
  return {
    goals,
    expectedPercent: Math.round(expected * 100),
    label:
      average === null
        ? 'Daily goals'
        : onTrack
          ? 'On track'
          : hour < 12
            ? 'Easy start'
            : 'Daily progress',
    percent: average === null ? null : Math.floor(average * 100 + 1e-8),
    image: onTrack ? 'bright' : low ? 'low' : 'calm',
  }
}
