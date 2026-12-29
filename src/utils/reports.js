import { cycleHistory } from './cycle'
import {
  BRISTOL_TYPE_IDS,
  bowelEventDetailText,
  bowelMechanicsText,
  bowelQualitySignalLine,
  bowelTrendInsightLines,
  createBowelDistribution,
  getBristolType,
  getBowelEventQuality,
  getMostCommonBowelType,
} from '../data/bowel'
import {
  CALORIE_STREAMS,
  NUTRIENTS,
  WEEKDAY_KEYS,
  getNutrients,
} from '../data/nutrients'
import {
  PCOS_DIGESTION_ISSUES,
  PCOS_INSULIN_RESISTANCE_OPTIONS,
  PCOS_PRIORITIES,
  PCOS_STRESS_PATTERNS,
  pcosCheckinLine,
  pcosDayInsightLines,
  pcosDaySignalLines,
  pcosEventContextLine,
  pcosPeriodInsightLines,
  pcosPeriodSignalLines,
} from '../data/pcos'
import {
  BODY_COMPOSITION_METRICS,
  MOVEMENT_RECOVERY_METRICS,
  getMovementMetricValue,
  hasTrackedValue,
} from '../data/health'
import {
  formatDate,
  formatMonth,
  formatWeekRange,
  getMonthDates,
  getWeekDates,
  getWeekdayKey,
  parseDateKey,
  todayKey,
} from './date'
import { ensureDay } from './storage'

const round = (value, digits = 1) => {
  if (value === null || value === undefined || value === '')
    return 'not recorded'
  const factor = 10 ** digits
  return Math.round((Number(value) || 0) * factor) / factor
}

const recordedAmount = (value, digits = 1) =>
  isKnownNumber(value) ? round(value, digits) : '—'

const alcoholUnitsText = (value) => {
  if (value === null || value === undefined) return 'not recorded'
  const rounded = round(value)
  return `${rounded} ${rounded === 1 ? 'unit' : 'units'}`
}

const calorieStreamTotalsFromEvents = (events = []) => {
  const streams = CALORIE_STREAMS.reduce((totals, stream) => {
    totals[stream.id] = 0
    return totals
  }, {})
  let total = 0

  events.forEach((event) => {
    total += Number(event.nutrients?.caloriesKcal) || 0
    CALORIE_STREAMS.forEach((stream) => {
      streams[stream.id] += Number(event.nutrients?.[stream.id]) || 0
    })
  })

  return { total, streams }
}

const calorieStreamLines = (source) => {
  const total = Number(source?.total ?? source?.caloriesKcal) || 0
  const streams = source?.streams ?? source ?? {}
  const streamText = CALORIE_STREAMS.map(
    (stream) => `- ${stream.label}: ${recordedAmount(streams[stream.id])} kcal`,
  ).join('\n')

  return `- True total calories: ${recordedAmount(total)} kcal\n${streamText}`
}

const energyBalanceText = (value) => {
  const amount = Number(value) || 0
  if (amount > 0) return `${recordedAmount(amount)} kcal room in plan`
  if (amount < 0) return `${recordedAmount(Math.abs(amount))} kcal above plan`
  return 'on plan'
}

const sortBowelEvents = (events = []) =>
  [...events].sort((a, b) =>
    `${a.date ?? ''}${a.time}`.localeCompare(`${b.date ?? ''}${b.time}`),
  )

const sortBodyEvents = (events = []) =>
  [...events].sort((a, b) =>
    `${a.date ?? ''}${a.time}`.localeCompare(`${b.date ?? ''}${b.time}`),
  )

const sortGlp1DoseEvents = (events = []) =>
  [...events].sort((a, b) =>
    `${a.date ?? ''}${a.time}`.localeCompare(`${b.date ?? ''}${b.time}`),
  )

const resolveNutrients = (settingsOrNutrients) =>
  Array.isArray(settingsOrNutrients)
    ? settingsOrNutrients
    : getNutrients(settingsOrNutrients)

const SPICE_AND_HERB_PLANTS = new Set([
  'basil',
  'black pepper',
  'cardamom',
  'cayenne',
  'chilli',
  'chili',
  'cinnamon',
  'clove',
  'coriander',
  'cumin',
  'dill',
  'fennel',
  'garlic powder',
  'ginger',
  'long pepper',
  'mint',
  'nutmeg',
  'oregano',
  'paprika',
  'parsley',
  'pepper',
  'rosemary',
  'sage',
  'thyme',
  'turmeric',
])

const BOTANICAL_EXTRACT_PLANTS = new Set([
  'black tea',
  'cacao',
  'cocoa',
  'coffee',
  'green tea',
  'maritime pine bark',
  'pine bark',
  'tea',
])

const isKnownNumber = (value) =>
  typeof value !== 'boolean' &&
  value !== null &&
  value !== undefined &&
  value !== '' &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0

const hasFoodData = (day) => (day?.events ?? []).length > 0

export const isMetricObserved = (day, metric) => {
  if (day?.observations?.[metric] === true) return true
  if (Number(day?.[metric]) > 0) return true
  if (metric === 'waterMl') return false
  return (day?.events ?? []).some((event) => isKnownNumber(event[metric]))
}

export const hasAnyDayData = (day) =>
  Boolean(day?.period || day?.cycleDay) ||
  hasFoodData(day) ||
  (day?.bowelEvents ?? []).length > 0 ||
  (day?.bodyEvents ?? []).length > 0 ||
  (day?.glp1Doses ?? []).length > 0 ||
  (day?.bodyCompositionEntries ?? []).length > 0 ||
  (day?.healthCheckpoints ?? []).length > 0 ||
  MOVEMENT_RECOVERY_METRICS.some(
    (metric) =>
      getMovementMetricValue(day?.movementRecovery, metric.id) !== null,
  ) ||
  ['waterMl', 'caffeineMg', 'alcoholUnits'].some((metric) =>
    isMetricObserved(day, metric),
  )

export const emptyNutrients = (settingsOrNutrients) =>
  resolveNutrients(settingsOrNutrients).reduce((totals, nutrient) => {
    totals[nutrient.id] = 0
    return totals
  }, {})

const coverageFor = (items, predicate) => {
  const observed = items.filter(predicate)
  return {
    count: observed.length,
    dates: observed.map((item) => item.date),
    eligibleDays: items.length,
    completeDays: observed.filter(
      (item) => item.day?.completeness === 'complete',
    ).length,
  }
}

const averageObserved = (items, predicate, value) => {
  const observed = items.filter(predicate)
  return observed.length
    ? observed.reduce((sum, item) => sum + value(item), 0) / observed.length
    : null
}

export const summarizeDayItems = (items, nutrients) => {
  const nutrientAverages = {}
  const foodNutrientAverages = {}
  const supplementNutrientAverages = {}
  const nutrientCoverage = {}
  nutrients.forEach((nutrient) => {
    const id = nutrient.id
    const observed = (item) => Boolean(item.totals.observedNutrients[id])
    nutrientCoverage[id] = coverageFor(items, observed)
    nutrientAverages[id] = averageObserved(
      items,
      observed,
      (item) => item.totals.nutrients[id],
    )
    foodNutrientAverages[id] = averageObserved(
      items,
      (item) => item.totals.observedFoodNutrients[id],
      (item) => item.totals.foodNutrients[id],
    )
    supplementNutrientAverages[id] = averageObserved(
      items,
      (item) => item.totals.observedSupplementNutrients[id],
      (item) => item.totals.supplementNutrients[id],
    )
  })
  const metrics = ['waterMl', 'caffeineMg', 'alcoholUnits', 'plantServings']
  const coverage = Object.fromEntries(
    metrics.map((metric) => [
      metric,
      coverageFor(items, (item) => item.totals.observations[metric]),
    ]),
  )
  coverage.nutrients = nutrientCoverage
  const metricAverage = (metric) =>
    averageObserved(
      items,
      (item) => item.totals.observations[metric],
      (item) => item.totals[metric],
    )
  return {
    count: items.filter((item) => hasAnyDayData(item.day)).length,
    foodDays: items.filter((item) => hasFoodData(item.day)).length,
    completeDays: items.filter((item) => item.day?.completeness === 'complete')
      .length,
    caloriesAverage: nutrientAverages.caloriesKcal,
    waterAverage: metricAverage('waterMl'),
    caffeineAverage: metricAverage('caffeineMg'),
    alcoholAverage: metricAverage('alcoholUnits'),
    plantServingsAverage: metricAverage('plantServings'),
    nutrientAverages,
    foodNutrientAverages,
    supplementNutrientAverages,
    coverage,
  }
}

const dataStatusForDay = (item, currentDate = todayKey()) => {
  if (item.date > currentDate) return 'future / not started'
  if (!hasAnyDayData(item.day))
    return item.date === currentDate
      ? 'today / not started'
      : 'past / no logged data'
  if (item.day?.completeness === 'complete') return 'completed logged day'
  return hasFoodData(item.day) ? 'partial day' : 'partial / non-food data only'
}

const dataFlagLines = (daily, currentDate = todayKey()) =>
  daily
    .map(
      (item) =>
        `- ${item.weekday} ${item.date}: ${dataStatusForDay(item, currentDate)}`,
    )
    .join('\n')

const cleanPlantName = (plant) =>
  String(plant ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')

const collectPlantCategoriesFromEvents = (events = []) => {
  const categories = {
    whole: new Set(),
    herbsSpices: new Set(),
    botanicalExtracts: new Set(),
  }

  events.forEach((event) => {
    ;(event.plantFoods ?? []).forEach((plant) => {
      const cleaned = cleanPlantName(plant)
      if (!cleaned) return

      if (
        event.type === 'supplement' ||
        cleaned.includes('extract') ||
        cleaned.includes('bark') ||
        BOTANICAL_EXTRACT_PLANTS.has(cleaned)
      ) {
        categories.botanicalExtracts.add(cleaned)
        return
      }

      if (SPICE_AND_HERB_PLANTS.has(cleaned)) {
        categories.herbsSpices.add(cleaned)
        return
      }

      categories.whole.add(cleaned)
    })
  })

  return {
    whole: [...categories.whole].sort(),
    herbsSpices: [...categories.herbsSpices].sort(),
    botanicalExtracts: [...categories.botanicalExtracts].sort(),
  }
}

const plantCategoryLines = (categories) => `Whole plant foods: ${
  categories.whole.length
} (${plantListLine(categories.whole)})
Herbs/spices: ${categories.herbsSpices.length} (${plantListLine(
  categories.herbsSpices,
)})
Botanical extracts/supplement plants: ${
  categories.botanicalExtracts.length
} (${plantListLine(categories.botanicalExtracts)})`

const nutrientLabel = (nutrients, id) =>
  nutrients.find((nutrient) => nutrient.id === id)?.label ?? id

const buildSteeringSummary = ({
  averages,
  plantServingsAverage,
  uniquePlantCount,
  uniquePlantTarget,
  waterAverage,
  settings,
  nutrients,
}) => {
  const recorded = ['proteinG', 'fibreG']
    .filter((id) => isKnownNumber(averages[id]))
    .map(
      (id) =>
        `${nutrientLabel(nutrients, id)} ${recordedAmount(averages[id])}g`,
    )
  if (waterAverage !== null)
    recorded.push(`fluids ${recordedAmount(waterAverage)}ml`)
  if (plantServingsAverage !== null)
    recorded.push(`plant servings ${recordedAmount(plantServingsAverage)}`)
  const strong = []
  const needs = []
  const limits = []
  const compare = (label, value, target, lower = 0.8) => {
    if (!isKnownNumber(value) || !(Number(target) > 0)) return
    const proportion = Number(value) / Number(target)
    if (proportion >= 0.9) strong.push(label)
    else if (proportion < lower) needs.push(label)
  }
  compare('fluids', waterAverage, settings.waterTargetMl)
  compare(
    'daily plant servings',
    plantServingsAverage,
    settings.dailyPlantServingsTarget,
  )
  if (uniquePlantTarget && uniquePlantCount > 0)
    compare('plant diversity', uniquePlantCount, uniquePlantTarget, 0.7)
  for (const id of [
    'proteinG',
    'fibreG',
    'omega3G',
    'vitaminAUg',
    'vitaminDUg',
    'vitaminEMg',
    'vitaminCMg',
    'calciumMg',
    'ironMg',
    'magnesiumMg',
    'zincMg',
    'potassiumMg',
    'seleniumUg',
  ]) {
    compare(
      nutrientLabel(nutrients, id),
      averages[id],
      settings.nutrientTargets?.[id],
    )
  }
  for (const id of ['freeSugarG', 'saturatedFatG', 'transFatG', 'sodiumMg']) {
    if (!isKnownNumber(averages[id])) continue
    const target = Number(settings.nutrientTargets?.[id]) || 0
    const value = Number(averages[id])
    if (!target && value > 0)
      limits.push(`${nutrientLabel(nutrients, id)} present`)
    else if (target && value > target)
      limits.push(`${nutrientLabel(nutrients, id)} above reference`)
    else if (target && value >= target * 0.85)
      limits.push(`${nutrientLabel(nutrients, id)} near reference`)
  }
  const comparisonList = (items) =>
    items.length ? items.join(', ') : 'no observed comparisons to flag'
  return `Recorded averages/totals: ${recorded.length ? recorded.join(', ') : 'not enough recorded values yet'}.
Plant names recorded: ${uniquePlantCount}.
Strong signal (recorded amounts near your chosen references): ${comparisonList(strong)}
Needs steering (recorded amounts below your chosen references): ${comparisonList(needs)}
Limit nutrients to watch: ${comparisonList(limits)}
These describe logged entries, not necessarily full intake. Missing and incomplete days cannot establish a nutrient shortfall; use the coverage and day-status notes before offering advice.`
}

export const getDayTotals = (day, settingsOrNutrients) => {
  const nutrients = resolveNutrients(settingsOrNutrients)
  const totals = emptyNutrients(nutrients)
  const foodNutrients = emptyNutrients(nutrients)
  const supplementNutrients = emptyNutrients(nutrients)
  const observedNutrients = {}
  const observedFoodNutrients = {}
  const observedSupplementNutrients = {}
  const nutrientCompleteness = {}
  let plantServings = 0
  let eventCaffeineMg = 0
  let eventAlcoholUnits = 0
  const uniquePlants = new Set()

  ;(day?.events ?? []).forEach((event) => {
    nutrients.forEach((nutrient) => {
      const known = isKnownNumber(event.nutrients?.[nutrient.id])
      const value = known ? Number(event.nutrients[nutrient.id]) : 0
      if (known) {
        observedNutrients[nutrient.id] = true
        if (event.type === 'supplement')
          observedSupplementNutrients[nutrient.id] = true
        else observedFoodNutrients[nutrient.id] = true
      }
      totals[nutrient.id] += value
      if (event.type === 'supplement') {
        supplementNutrients[nutrient.id] += value
      } else {
        foodNutrients[nutrient.id] += value
      }
    })
    plantServings += Number(event.plantServings) || 0
    eventCaffeineMg += Number(event.caffeineMg) || 0
    eventAlcoholUnits += Number(event.alcoholUnits) || 0
    ;(event.plantFoods ?? []).forEach((plant) => {
      const cleaned = plant.trim().toLowerCase()
      if (/[a-z]/i.test(cleaned)) uniquePlants.add(cleaned)
    })
  })

  const bodyEvents = sortBodyEvents(day?.bodyEvents ?? [])
  nutrients.forEach(({ id }) => {
    const events = day?.events ?? []
    nutrientCompleteness[id] = {
      knownEvents: events.filter((event) =>
        isKnownNumber(event.nutrients?.[id]),
      ).length,
      totalEvents: events.length,
    }
  })

  return {
    nutrients: totals,
    foodNutrients,
    supplementNutrients,
    observedNutrients,
    observedFoodNutrients,
    observedSupplementNutrients,
    nutrientCompleteness,
    observations: {
      waterMl: isMetricObserved(day, 'waterMl'),
      caffeineMg: isMetricObserved(day, 'caffeineMg'),
      alcoholUnits: isMetricObserved(day, 'alcoholUnits'),
      plantServings: (day?.events ?? []).some((event) =>
        isKnownNumber(event.plantServings),
      ),
    },
    plantServings,
    uniquePlants: [...uniquePlants].sort(),
    waterMl: Number(day?.waterMl) || 0,
    caffeineMg: (Number(day?.caffeineMg) || 0) + eventCaffeineMg,
    alcoholUnits: (Number(day?.alcoholUnits) || 0) + eventAlcoholUnits,
    caloriesConsumed: totals.caloriesKcal,
    calorieStreams: CALORIE_STREAMS.reduce((streams, stream) => {
      streams[stream.id] = totals[stream.id] ?? 0
      return streams
    }, {}),
    bowelEvents: sortBowelEvents(day?.bowelEvents ?? []),
    bodyEvents,
    workouts: bodyEvents.filter((event) => event.kind === 'workout'),
    movementRecovery: day?.movementRecovery ?? {},
    glp1Doses: sortGlp1DoseEvents(day?.glp1Doses ?? []),
  }
}

const getEnergyTargetForDay = (day, settings, dateKey = day?.date) => {
  if (Number(day?.calorieTarget)) {
    return Number(day.calorieTarget)
  }
  const weekdayTarget = Number(
    dateKey ? settings.dailyCalorieGoals?.[getWeekdayKey(dateKey)] : 0,
  )
  if (weekdayTarget) return weekdayTarget
  return Number(settings.nutrientTargets?.caloriesKcal) || 0
}

const getTargetForDate = (days, settings, dateKey) =>
  getEnergyTargetForDay(days[dateKey], settings, dateKey)

export const getWeekSummary = (days, settings, dateKey) => {
  const nutrients = getNutrients(settings)
  const currentDate = todayKey()
  const dateKeys = getWeekDates(dateKey)
  const daily = dateKeys.map((key, index) => ({
    date: key,
    weekday: WEEKDAY_KEYS[index],
    day: days[key],
    totals: getDayTotals(days[key], nutrients),
    calorieTarget: getTargetForDate(days, settings, key),
  }))
  const eligible = daily.filter((item) => item.date <= currentDate)
  const completedLoggedDays = eligible.filter(
    (item) => item.date < currentDate && item.day?.completeness === 'complete',
  )
  const todayLoggedDay =
    eligible.find(
      (item) => item.date === currentDate && hasAnyDayData(item.day),
    ) ?? null
  const toDateLoggedDays = eligible.filter((item) => hasAnyDayData(item.day))
  const futureDays = daily.filter((item) => item.date > currentDate)
  const completedMetrics = summarizeDayItems(completedLoggedDays, nutrients)
  const toDateMetrics = summarizeDayItems(eligible, nutrients)
  // Extrapolation only uses days the user has explicitly marked complete.
  const projectionMetrics = completedMetrics
  const futurePlannedBudget = futureDays.reduce(
    (sum, item) => sum + item.calorieTarget,
    0,
  )
  const weeklyBudget = daily.reduce((sum, item) => sum + item.calorieTarget, 0)
  const caloriesConsumed = eligible.reduce(
    (sum, item) => sum + item.totals.caloriesConsumed,
    0,
  )
  const uniquePlants = new Set(
    eligible.flatMap((item) => item.totals.uniquePlants),
  )
  const bowelEvents = eligible.flatMap((item) => item.totals.bowelEvents)
  const bodyEvents = eligible.flatMap((item) => item.totals.bodyEvents)
  const glp1Doses = eligible.flatMap((item) => item.totals.glp1Doses)
  return {
    dateKeys,
    label: formatWeekRange(dateKey),
    daily,
    weeklyBudget,
    caloriesConsumed,
    caloriesRemaining: weeklyBudget - caloriesConsumed,
    currentDate,
    completedLoggedDays,
    todayLoggedDay,
    toDateLoggedDays,
    futureDays,
    completedMetrics,
    toDateMetrics,
    projectionMetrics,
    futurePlannedBudget,
    remainingAfterFuturePlanned:
      weeklyBudget - caloriesConsumed - futurePlannedBudget,
    dataFlags: daily.map((item) => ({
      date: item.date,
      weekday: item.weekday,
      status: dataStatusForDay(item, currentDate),
    })),
    coverage: toDateMetrics.coverage,
    waterAverage: toDateMetrics.waterAverage,
    caffeineTotal: eligible.reduce(
      (sum, item) => sum + item.totals.caffeineMg,
      0,
    ),
    caffeineAverage: toDateMetrics.caffeineAverage,
    alcoholTotal: eligible.reduce(
      (sum, item) =>
        sum + item.totals.observations.alcoholUnits
          ? item.totals.alcoholUnits
          : null,
      0,
    ),
    alcoholAverage: toDateMetrics.alcoholAverage,
    plantServingsTotal: eligible.reduce(
      (sum, item) => sum + item.totals.plantServings,
      0,
    ),
    plantServingsAverage: toDateMetrics.plantServingsAverage,
    uniquePlants: [...uniquePlants].sort(),
    nutrientAverages: toDateMetrics.nutrientAverages,
    foodNutrientAverages: toDateMetrics.foodNutrientAverages,
    supplementNutrientAverages: toDateMetrics.supplementNutrientAverages,
    fullWeekNutrientAverages: toDateMetrics.nutrientAverages,
    fullWeekFoodNutrientAverages: toDateMetrics.foodNutrientAverages,
    fullWeekSupplementNutrientAverages:
      toDateMetrics.supplementNutrientAverages,
    bowelEvents: sortBowelEvents(bowelEvents),
    bowelDistribution: createBowelDistribution(bowelEvents),
    mostCommonBowelType: getMostCommonBowelType(bowelEvents),
    daysWithBowelEntries: eligible.filter(
      (item) => item.totals.bowelEvents.length,
    ).length,
    bodyEvents: sortBodyEvents(bodyEvents),
    glp1Doses: sortGlp1DoseEvents(glp1Doses),
  }
}

export const getMonthSummary = (days, settings, monthKey) => {
  const nutrients = getNutrients(settings)
  const currentDate = todayKey()
  const dateKeys = getMonthDates(monthKey)
  const existing = dateKeys.map((date) => {
    const day = ensureDay(days, date, settings)
    return { date, day, totals: getDayTotals(day, nutrients) }
  })
  const eligible = existing.filter((item) => item.date <= currentDate)
  const metrics = summarizeDayItems(eligible, nutrients)
  const uniquePlants = new Set(
    eligible.flatMap((item) => item.totals.uniquePlants),
  )
  const bowelEvents = eligible.flatMap((item) => item.totals.bowelEvents)
  const bodyEvents = eligible.flatMap((item) => item.totals.bodyEvents)
  const glp1Doses = eligible.flatMap((item) => item.totals.glp1Doses)
  const targetDays = eligible.length ? eligible : existing
  const calorieTargetAverage =
    targetDays.reduce(
      (sum, item) => sum + getTargetForDate(days, settings, item.date),
      0,
    ) / (targetDays.length || 1)
  return {
    label: formatMonth(monthKey),
    dateKeys,
    eventDays: metrics.foodDays,
    observedDays: metrics.count,
    completeDays: metrics.completeDays,
    coverage: metrics.coverage,
    dataFlags: existing.map((item) => ({
      date: item.date,
      weekday: getWeekdayKey(item.date),
      status: dataStatusForDay(item, currentDate),
    })),
    nutrientAverages: metrics.nutrientAverages,
    foodNutrientAverages: metrics.foodNutrientAverages,
    supplementNutrientAverages: metrics.supplementNutrientAverages,
    uniquePlants: [...uniquePlants].sort(),
    waterAverage: metrics.waterAverage,
    caffeineTotal: eligible.reduce(
      (sum, item) => sum + item.totals.caffeineMg,
      0,
    ),
    caffeineAverage: metrics.caffeineAverage,
    alcoholTotal: eligible.reduce(
      (sum, item) =>
        sum + item.totals.observations.alcoholUnits
          ? item.totals.alcoholUnits
          : null,
      0,
    ),
    alcoholAverage: metrics.alcoholAverage,
    plantServingsAverage: metrics.plantServingsAverage,
    calorieTargetAverage,
    bowelEvents: sortBowelEvents(bowelEvents),
    bowelDistribution: createBowelDistribution(bowelEvents),
    mostCommonBowelType: getMostCommonBowelType(bowelEvents),
    daysWithBowelEntries: eligible.filter(
      (item) => item.totals.bowelEvents.length,
    ).length,
    bodyEvents: sortBodyEvents(bodyEvents),
    glp1Doses: sortGlp1DoseEvents(glp1Doses),
  }
}

const nutrientLines = (
  totals,
  targets,
  nutrients = NUTRIENTS,
  targetOverrides = {},
) =>
  [...nutrients]
    .sort((a, b) => {
      if (a.id === 'caloriesKcal') return 1
      if (b.id === 'caloriesKcal') return -1
      return 0
    })
    .map((nutrient) => {
      if (!isKnownNumber(totals[nutrient.id]))
        return `- ${nutrient.label}: not recorded`
      const value = round(totals[nutrient.id])
      const target = round(targetOverrides[nutrient.id] ?? targets[nutrient.id])
      if (!target) {
        return `- ${nutrient.label}: ${value}${nutrient.unit}`
      }
      const percent = target ? Math.round((value / target) * 100) : 0
      return `- ${nutrient.label}: ${value}${nutrient.unit} / ${target}${nutrient.unit} (${percent}%)`
    })
    .join('\n')

const bowelEventLines = (events = []) =>
  sortBowelEvents(events)
    .map((event) => {
      const quality = getBowelEventQuality(event)
      const details = bowelEventDetailText(event)
      const mechanics = bowelMechanicsText(event)
      return `- ${event.time} Type ${event.type} appearance; ${quality.label}; ${details}${
        mechanics ? `; mechanics: ${mechanics}` : ''
      }${event.notes ? `; notes: ${event.notes}` : ''}`
    })
    .join('\n')

const bodyEventLabel = (event) => {
  const notes = event.notes ? ` (${event.notes})` : ''
  if (event.kind === 'wellbeing')
    return `${
      ['mood', 'energy', 'stress', 'hunger']
        .filter((key) => event[key] != null)
        .map((key) => `${key} ${event[key]}/10`)
        .join(', ') || 'wellbeing note'
    }${notes}`
  if (event.kind === 'hunger') return `hunger ${event.score}/10${notes}`
  if (event.kind === 'energy') return `energy ${event.score}/10${notes}`
  if (event.kind === 'workout') {
    return `workout: ${event.workoutType || 'Workout'}, ${recordedAmount(
      event.durationMinutes,
    )} minutes, RPE ${event.rpe}/10${
      event.pilatesSubtype ? `, ${event.pilatesSubtype}` : ''
    }${notes}`
  }
  if (event.kind === 'foodNoise') return `food noise ${event.score}/10`
  if (event.kind === 'craving') return `craving signal: ${event.label}`
  if (event.kind === 'glp1Symptom') {
    return `GLP-1 tolerability: ${event.label ?? event.symptom} ${event.severity}`
  }
  if (event.kind === 'pcosContext') {
    return `PCOS context: ${pcosCheckinLine(event)}`
  }
  return event.kind
}

const bodyEventLines = (events = []) =>
  sortBodyEvents(events)
    .map((event) => `- ${event.time} ${bodyEventLabel(event)}`)
    .join('\n')

const movementRecoveryLines = (movement = {}) => {
  const lines = MOVEMENT_RECOVERY_METRICS.map((metric) => {
    const value = getMovementMetricValue(movement, metric.id)
    return value === null
      ? null
      : `- ${metric.label}: ${recordedAmount(value, metric.digits)} ${metric.unit}`
  }).filter(Boolean)
  return lines.length
    ? lines.join('\n')
    : '- No movement or recovery metrics logged.'
}

const workoutPerformanceText = (event) => {
  const parts = []
  const exercises = event.performance?.strengthExercises ?? []
  if (exercises.length) {
    parts.push(
      exercises
        .map(
          (exercise) =>
            `${exercise.name}${hasTrackedValue(exercise.load) ? ` ${exercise.load}${exercise.loadUnit || ''}` : ''}${hasTrackedValue(exercise.sets) ? ` ${exercise.sets} sets` : ''}${hasTrackedValue(exercise.repetitions) ? ` x ${exercise.repetitions} reps` : ''}`,
        )
        .join('; '),
    )
  }
  const cardio = event.performance?.cardio
  if (cardio) {
    if (hasTrackedValue(cardio.distance)) {
      parts.push(`${cardio.distance} ${cardio.distanceUnit || 'km'}`)
    }
    if (hasTrackedValue(cardio.averageHeartRate)) {
      parts.push(`average HR ${cardio.averageHeartRate} bpm`)
    }
    if (hasTrackedValue(cardio.maximumHeartRate)) {
      parts.push(`maximum HR ${cardio.maximumHeartRate} bpm`)
    }
    if (cardio.paceOrSpeed) parts.push(cardio.paceOrSpeed)
  }
  const pilates = event.performance?.pilates
  if (pilates) {
    if (pilates.classLevelType) parts.push(pilates.classLevelType)
    if (pilates.springsResistance)
      parts.push(`springs ${pilates.springsResistance}`)
    if (pilates.instructor) parts.push(`instructor ${pilates.instructor}`)
    if (pilates.performanceNotes) parts.push(pilates.performanceNotes)
  }
  return parts.length ? `; ${parts.join('; ')}` : ''
}

const workoutLines = (events = []) => {
  const workouts = sortBodyEvents(events).filter(
    (event) => event.kind === 'workout',
  )
  if (!workouts.length) return '- No workouts logged.'
  return workouts
    .map((event) =>
      `- ${event.date ?? ''} ${event.time} ${event.workoutType}: ${recordedAmount(
        event.durationMinutes,
      )} min, RPE ${event.rpe}/10${
        event.pilatesSubtype ? `, ${event.pilatesSubtype}` : ''
      }${workoutPerformanceText(event)}${
        event.notes ? `; notes: ${event.notes}` : ''
      }`.trim(),
    )
    .join('\n')
}

const periodMovementLines = (days, dateKeys) =>
  MOVEMENT_RECOVERY_METRICS.map((metric) => {
    const values = dateKeys
      .map((date) =>
        getMovementMetricValue(days[date]?.movementRecovery, metric.id),
      )
      .filter((value) => value !== null)
    if (!values.length) return `- ${metric.label}: not logged`
    return `- ${metric.label}: ${recordedAmount(
      values.reduce((sum, value) => sum + value, 0) / values.length,
      metric.digits,
    )} ${metric.unit} average across ${values.length} logged ${
      values.length === 1 ? 'day' : 'days'
    }`
  }).join('\n')

const hungerEventLines = (events = []) => {
  const hungerEvents = sortBodyEvents(events).filter(
    (event) => event.kind === 'hunger',
  )
  if (!hungerEvents.length) return '- No hunger events logged.'
  return hungerEvents
    .map(
      (event) =>
        `- ${event.time} hunger ${event.score}/10${
          event.notes ? ` (${event.notes})` : ''
        }`,
    )
    .join('\n')
}

const mealSatiationLines = (events = []) => {
  const foodEvents = sortBodyEvents(events)
  if (!foodEvents.length) return '- No food events logged.'
  return foodEvents
    .map(
      (event) =>
        `- ${event.time} ${event.name}: ${
          event.satietyScore ? `${event.satietyScore}/10` : 'not logged'
        }`,
    )
    .join('\n')
}

const inferredSatietyLines = (foodEvents = [], bodyEvents = []) => {
  const hungerEvents = sortBodyEvents(bodyEvents).filter(
    (event) => event.kind === 'hunger',
  )
  if (hungerEvents.length < 2) {
    return '- Not enough hunger-event timing yet to infer satiety patterns.'
  }

  const lines = sortBodyEvents(foodEvents)
    .map((event) => {
      const eventMinutes = timeMinutes(event.time)
      if (eventMinutes === null) return null
      const nextHunger = hungerEvents.find((hunger) => {
        const hungerMinutes = timeMinutes(hunger.time)
        return hungerMinutes !== null && hungerMinutes > eventMinutes
      })
      if (!nextHunger) return null
      const hungerMinutes = timeMinutes(nextHunger.time)
      const hoursLater = round((hungerMinutes - eventMinutes) / 60)
      return `- ${event.time} ${event.name}: next hunger ${nextHunger.time}, ${hoursLater}h later, ${nextHunger.score}/10`
    })
    .filter(Boolean)

  return lines.length
    ? lines.join('\n')
    : '- Hunger events are logged, but none after food events yet.'
}

const bodyEventSummary = (events = []) => {
  const hunger = events.filter((event) => event.kind === 'hunger')
  const energy = events.filter((event) => event.kind === 'energy')
  const workouts = events.filter((event) => event.kind === 'workout')
  const foodNoise = events.filter((event) => event.kind === 'foodNoise')
  const cravings = events.filter((event) => event.kind === 'craving')
  const glp1Symptoms = events.filter((event) => event.kind === 'glp1Symptom')
  const pcosContexts = events.filter((event) => event.kind === 'pcosContext')
  const avg = (items) =>
    items.length
      ? round(
          items.reduce((sum, event) => sum + (Number(event.score) || 0), 0) /
            items.length,
        )
      : null

  return {
    hungerAverage: avg(hunger),
    energyAverage: avg(energy),
    workoutMinutes: workouts.reduce(
      (total, event) => total + (Number(event.durationMinutes) || 0),
      0,
    ),
    foodNoiseAverage: avg(foodNoise),
    cravings: [
      ...new Set(cravings.map((event) => event.label).filter(Boolean)),
    ],
    glp1Symptoms,
    pcosContexts,
    counts: {
      hunger: hunger.length,
      energy: energy.length,
      workout: workouts.length,
      foodNoise: foodNoise.length,
      craving: cravings.length,
      glp1Symptom: glp1Symptoms.length,
      pcosContext: pcosContexts.length,
    },
  }
}

const glp1Enabled = (settings) => Boolean(settings.glp1?.enabled)

const glp1ProteinFloor = (settings) =>
  Number(settings.glp1?.proteinFloorG) || 100

const glp1ProfileLine = (settings) => {
  const profile = settings.glp1 ?? {}
  return `${profile.medication || 'GLP-1'} ${
    profile.dose ? profile.dose : 'dose not set'
  }, ${profile.cadence || 'weekly'}${
    profile.cadence === 'weekly' && profile.doseDay
      ? ` on ${profile.doseDay}`
      : ''
  }`
}

const glp1DoseLines = (doses = []) => {
  if (!doses.length) return '- No GLP-1 dose logged in this period.'
  return sortGlp1DoseEvents(doses)
    .map((event) =>
      `- ${event.date ?? ''} ${event.time} ${event.medication}: ${
        event.dose || 'dose not set'
      }${event.site ? `, site ${event.site}` : ''}`.trim(),
    )
    .join('\n')
}

const daysBetweenDateKeys = (fromDate, toDate) =>
  Math.max(
    0,
    Math.round(
      (parseDateKey(toDate).getTime() - parseDateKey(fromDate).getTime()) /
        86400000,
    ),
  )

const allGlp1DoseEventsFromDays = (days, fallbackDay) => {
  if (!days) return sortGlp1DoseEvents(fallbackDay?.glp1Doses ?? [])
  return sortGlp1DoseEvents(
    Object.values(days).flatMap((day) => day?.glp1Doses ?? []),
  )
}

const glp1DoseContext = (date, doses = [], settings) => {
  const sorted = sortGlp1DoseEvents(doses)
  const dosesToday = sorted.filter((event) => event.date === date)
  const latestDose = sorted.filter((event) => (event.date ?? '') <= date).at(-1)
  const usualDoseDay =
    settings.glp1?.cadence === 'weekly' &&
    settings.glp1?.doseDay === getWeekdayKey(date)

  return {
    daysSinceDose: latestDose?.date
      ? daysBetweenDateKeys(latestDose.date, date)
      : null,
    dosesToday,
    latestDose,
    usualDoseDay,
  }
}

const glp1DailyDoseContextLines = (day, settings, doses = []) => {
  const context = glp1DoseContext(day.date, doses, settings)
  const latestLine = context.latestDose
    ? `${context.latestDose.date} ${context.latestDose.time} ${
        context.latestDose.medication
      }${context.latestDose.dose ? ` ${context.latestDose.dose}` : ''}`
    : 'no prior dose logged'

  return `Jab day: ${
    context.dosesToday.length
      ? 'yes, dose logged today'
      : 'no logged dose today'
  }
Usual dose day: ${context.usualDoseDay ? 'yes' : 'no'}
Days since last logged dose: ${
    context.daysSinceDose === null ? 'not available' : context.daysSinceDose
  }
Latest logged dose: ${latestLine}`
}

const glp1SymptomEvents = (events = []) =>
  sortBodyEvents(events).filter((event) => event.kind === 'glp1Symptom')

const glp1SymptomSummaryLines = (events = []) => {
  const symptoms = glp1SymptomEvents(events)
  if (!symptoms.length) return '- No GLP-1 tolerability notes logged.'

  const counts = symptoms.reduce((summary, event) => {
    const label = event.label ?? event.symptom ?? 'GLP-1 note'
    const severity = event.severity ?? 'unspecified'
    const key = `${label} (${severity})`
    summary[key] = (summary[key] ?? 0) + 1
    return summary
  }, {})

  return Object.entries(counts)
    .map(([label, count]) => `- ${label}: ${count}`)
    .join('\n')
}

const average = (values = []) =>
  values.length
    ? values.reduce((sum, value) => sum + (Number(value) || 0), 0) /
      values.length
    : 0

const glp1ReportFlags = ({
  bodyEvents = [],
  bowelEvents = [],
  proteinValues = [],
  settings,
  waterValues = [],
}) => {
  const flags = []
  const proteinFloor = glp1ProteinFloor(settings)
  const missedProteinDays = proteinValues.filter(
    (value) => Number(value) < proteinFloor,
  ).length
  const symptoms = glp1SymptomEvents(bodyEvents)
  const strongSymptoms = symptoms.filter((event) => event.severity === 'strong')
  const vomitingEvents = symptoms.filter(
    (event) => event.symptom === 'vomiting',
  )
  const typeOneTwo = bowelEvents.filter((event) => Number(event.type) <= 2)
  const waterAverage = average(waterValues)

  if (proteinValues.length && missedProteinDays) {
    flags.push(
      `Protein floor missed on ${missedProteinDays} logged ${
        missedProteinDays === 1 ? 'day' : 'days'
      } (${proteinFloor}g floor).`,
    )
  }

  if (waterValues.length && waterAverage < settings.waterTargetMl * 0.8) {
    flags.push(
      `Fluid average below support anchor: ${recordedAmount(waterAverage)}ml/day against ${settings.waterTargetMl}ml anchor.`,
    )
  }

  if (
    typeOneTwo.length >= 3 ||
    (bowelEvents.length && typeOneTwo.length / bowelEvents.length >= 0.5)
  ) {
    flags.push(
      `Constipation-pattern bowel signal: ${typeOneTwo.length} Type 1-2 events out of ${bowelEvents.length}.`,
    )
  }

  if (strongSymptoms.length) {
    flags.push(`Strong tolerability notes logged: ${strongSymptoms.length}.`)
  }

  if (vomitingEvents.length) {
    flags.push(`Vomiting logged: ${vomitingEvents.length} event(s).`)
  }

  if (strongSymptoms.length || vomitingEvents.length) {
    flags.push(
      'Medical check-in context: repeated vomiting, dehydration signs, severe abdominal pain, or persistent strong GI symptoms should be discussed with the prescriber.',
    )
  }

  return flags.length
    ? flags.map((flag) => `- ${flag}`).join('\n')
    : '- No GLP-1 report flags from logged data.'
}

const glp1DailySection = (day, totals, settings, days) => {
  if (!glp1Enabled(settings)) return ''
  const proteinFloor = glp1ProteinFloor(settings)
  const allDoses = allGlp1DoseEventsFromDays(days, day)
  return `
## GLP-1 Support
Medication profile: ${glp1ProfileLine(settings)}
Dose context:
${glp1DailyDoseContextLines(day, settings, allDoses)}
Protein floor: ${recordedAmount(totals.nutrients.proteinG)}g / ${proteinFloor}g
Dose logs today:
${glp1DoseLines(totals.glp1Doses)}
Tolerability notes:
${glp1SymptomSummaryLines(totals.bodyEvents)}
Report flags:
${glp1ReportFlags({
  bodyEvents: totals.bodyEvents,
  bowelEvents: totals.bowelEvents,
  proteinValues: totals.observedNutrients.proteinG
    ? [totals.nutrients.proteinG]
    : [],
  settings,
  waterValues: totals.observations.waterMl ? [totals.waterMl] : [],
})}`
}

const glp1PeriodSection = ({
  bodyEvents,
  bowelEvents,
  doses,
  label,
  proteinValues,
  settings,
  waterValues,
}) => {
  if (!glp1Enabled(settings)) return ''
  const proteinFloor = glp1ProteinFloor(settings)
  const metDays = proteinValues.filter(
    (value) => Number(value) >= proteinFloor,
  ).length
  const doseDates = new Set(doses.map((event) => event.date).filter(Boolean))
  return `
## GLP-1 Support
Medication profile: ${glp1ProfileLine(settings)}
${label} protein floor: ${metDays} / ${proteinValues.length} logged food days met ${proteinFloor}g
Dose days logged: ${doseDates.size}
Dose logs:
${glp1DoseLines(doses)}
Tolerability notes:
${glp1SymptomSummaryLines(bodyEvents)}
Report flags:
${glp1ReportFlags({
  bodyEvents,
  bowelEvents,
  proteinValues,
  settings,
  waterValues,
})}`
}

const pcosEnabled = (settings) => Boolean(settings.pcos?.enabled)

const pcosOptionLabel = (options, id, fallback = 'not set') =>
  options.find((option) => option.id === id)?.label ?? fallback

const pcosProfileLines = (settings) => {
  const profile = settings.pcos ?? {}
  const priorities = (profile.priorities ?? [])
    .map((id) => pcosOptionLabel(PCOS_PRIORITIES, id, id))
    .join(', ')
  return `Priorities: ${priorities || 'not set'}
Known insulin resistance: ${pcosOptionLabel(
    PCOS_INSULIN_RESISTANCE_OPTIONS,
    profile.insulinResistance,
  )}
Cycle tracked elsewhere: ${profile.cycleTrackingElsewhere === 'no' ? 'no' : 'yes'}
Typical digestion context: ${pcosOptionLabel(
    PCOS_DIGESTION_ISSUES,
    profile.digestionIssue,
  )}
Typical stress-eating context: ${pcosOptionLabel(
    PCOS_STRESS_PATTERNS,
    profile.stressEatingPattern,
  )}
Medicines/supplements context: ${
    profile.medicationsSupplements || 'not provided'
  }`
}

const pcosFoodContextLines = (events = []) => {
  const lines = sortBodyEvents(events)
    .map((event) => {
      const context = pcosEventContextLine(event)
      return context ? `- ${event.time} ${event.name}: ${context}` : null
    })
    .filter(Boolean)
  return lines.length ? lines.join('\n') : '- No optional food context logged.'
}

const pcosCheckinLines = (bodyEvents = []) => {
  const lines = sortBodyEvents(bodyEvents)
    .filter((event) => event.kind === 'pcosContext')
    .map((event) =>
      `- ${event.date ?? ''} ${event.time} ${pcosCheckinLine(event)}`.trim(),
    )
  return lines.length
    ? lines.join('\n')
    : '- No optional PCOS context notes logged.'
}

const pcosDailySection = (day, totals, settings) => {
  if (!pcosEnabled(settings)) return ''
  return `
## PCOS Lens
Scope: coaching context only. No diagnosis, ovulation prediction, fertility scoring, or food morality.
Profile:
${pcosProfileLines(settings)}
Automatic steadiness signals:
${pcosDaySignalLines(day.events ?? [])
  .map((line) => `- ${line}`)
  .join('\n')}
Interpretive notes:
${pcosDayInsightLines(day.events ?? [])
  .map((line) => `- ${line}`)
  .join('\n')}
Optional food context:
${pcosFoodContextLines(day.events ?? [])}
Cycle/symptom context:
${pcosCheckinLines(totals.bodyEvents)}`
}

const pcosPeriodSection = ({ bodyEvents, dayRecords, label, settings }) => {
  if (!pcosEnabled(settings)) return ''
  return `
## PCOS Lens
Scope: coaching context only. No diagnosis, fertility prediction, scoring, or carbohydrate restriction.
Profile:
${pcosProfileLines(settings)}
${label} automatic signals:
${pcosPeriodSignalLines(dayRecords)
  .map((line) => `- ${line}`)
  .join('\n')}
Pattern interpretation:
${pcosPeriodInsightLines(dayRecords)
  .map((line) => `- ${line}`)
  .join('\n')}
Optional PCOS context notes:
${pcosCheckinLines(bodyEvents)}`
}

const bowelDistributionLine = (distribution) =>
  BRISTOL_TYPE_IDS.map((id) => `T${id}:${distribution[id] ?? 0}`).join(' ')

const plantListLine = (plants = []) =>
  plants.length ? plants.join(', ') : 'none logged'

const REPORT_LENS =
  'Please analyse through a nutrition-first, body-neutral, anti-diet lens. Consider nourishment, movement, recovery, symptoms, energy, digestion, satiation, hunger timing, training context, curiosity, and self-knowledge together. Treat wearable energy estimates as trend context rather than measured metabolism, and avoid weight-loss judgement.'

const reportMetricLines = (
  metrics,
  fallback = '- Not enough logged days yet.',
) => {
  if (!metrics.count) return fallback

  return `- Protein avg: ${recordedAmount(metrics.nutrientAverages.proteinG)}g/day
- Fibre avg: ${recordedAmount(metrics.nutrientAverages.fibreG)}g/day
- Fluids avg: ${recordedAmount(metrics.waterAverage)}ml/day
- Plant servings avg: ${recordedAmount(metrics.plantServingsAverage)} servings/day
- Caffeine avg: ${recordedAmount(metrics.caffeineAverage)}mg/day
- Alcohol avg: ${alcoholUnitsText(metrics.alcoholAverage)}/day
- Energy context avg: ${recordedAmount(metrics.caloriesAverage)} kcal/day`
}

const todaySoFarLine = (item) => {
  if (!item)
    return '- Today is not part of this report week or has no food data yet.'
  return `- ${item.weekday} so far: ${recordedAmount(
    item.totals.observedNutrients.proteinG
      ? item.totals.nutrients.proteinG
      : null,
  )}g protein, ${recordedAmount(
    item.totals.nutrients.fibreG,
  )}g fibre, ${recordedAmount(item.totals.observations.waterMl ? item.totals.waterMl : null)}ml fluids, ${recordedAmount(
    item.totals.caloriesConsumed,
  )} kcal energy context`
}

const futureDaysLabel = (futureDays) => {
  if (!futureDays.length) return 'none'
  if (futureDays.length === 1) return futureDays[0].weekday
  return `${futureDays[0].weekday}-${futureDays.at(-1).weekday}`
}

const projectionLines = (week) => {
  if (!week.projectionMetrics.count) {
    return '- Not enough logged days to project the full week yet.'
  }

  return `- Projection source: ${week.projectionMetrics.count} logged ${
    week.projectionMetrics.count === 1 ? 'day' : 'days'
  }
- Projected protein: ${recordedAmount(week.projectionMetrics.nutrientAverages.proteinG)}g/day
- Projected fibre: ${recordedAmount(week.projectionMetrics.nutrientAverages.fibreG)}g/day
- Projected fluids: ${recordedAmount(week.projectionMetrics.waterAverage)}ml/day
- Projected energy context: ${recordedAmount(week.projectionMetrics.caloriesAverage === null ? null : week.projectionMetrics.caloriesAverage * 7)} kcal/week`
}

const timeMinutes = (time = '') => {
  const [hours, minutes] = String(time).split(':').map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  return hours * 60 + minutes
}

const hasMixedDryLooseBowelSignal = (events = []) => {
  const sorted = sortBowelEvents(events)
  return sorted.some((event, index) => {
    const type = Number(event.type)
    if (type !== 1 && type !== 5) return false
    const eventMinutes = timeMinutes(event.time)

    return sorted.some((other, otherIndex) => {
      if (otherIndex === index || Number(other.type) !== (type === 1 ? 5 : 1)) {
        return false
      }
      if ((event.date ?? '') !== (other.date ?? '')) return false
      const otherMinutes = timeMinutes(other.time)
      if (eventMinutes === null || otherMinutes === null) return true
      return Math.abs(eventMinutes - otherMinutes) <= 8 * 60
    })
  })
}

const bowelSignalLine = (distribution, total, events = []) => {
  if (!total) return 'No bowel events logged.'
  if (hasMixedDryLooseBowelSignal(events)) {
    return `Mixed bowel pattern: Type 1 and Type 5 appeared close together (${distribution[1] ?? 0} Type 1, ${
      distribution[5] ?? 0
    } Type 5 out of ${total} events). Treat as a mixed transit signal rather than simple constipation or simple looseness. ${bowelQualitySignalLine(events)}`
  }
  return bowelQualitySignalLine(events)
}

const periodEvents = (items) => items.flatMap((item) => item.day?.events ?? [])

export const buildDailyReport = (day, settings, days = null) => {
  const nutrients = getNutrients(settings)
  const totals = getDayTotals(day, nutrients)
  const recordedNutrients = Object.fromEntries(
    nutrients.map(({ id }) => [
      id,
      totals.observedNutrients[id] ? totals.nutrients[id] : null,
    ]),
  )
  const recordedFoodNutrients = Object.fromEntries(
    nutrients.map(({ id }) => [
      id,
      totals.observedFoodNutrients[id] ? totals.foodNutrients[id] : null,
    ]),
  )
  const recordedSupplementNutrients = Object.fromEntries(
    nutrients.map(({ id }) => [
      id,
      totals.observedSupplementNutrients[id]
        ? totals.supplementNutrients[id]
        : null,
    ]),
  )
  const recordedMetric = (id) => (totals.observations[id] ? totals[id] : null)
  const energyTarget = getEnergyTargetForDay(day, settings)
  const calorieTargets = { caloriesKcal: energyTarget }
  const calorieStreams = calorieStreamTotalsFromEvents(day.events ?? [])
  const plantCategories = collectPlantCategoriesFromEvents(day.events ?? [])
  const steeringSummary = buildSteeringSummary({
    averages: recordedNutrients,
    plantServingsAverage: recordedMetric('plantServings'),
    uniquePlantCount: totals.uniquePlants.length,
    uniquePlantTarget: 0,
    waterAverage: recordedMetric('waterMl'),
    settings,
    nutrients,
  })
  const events = (day.events ?? [])
    .map(
      (event) =>
        `- ${event.time} ${event.type}: ${event.name} (${recordedAmount(
          event.nutrients.proteinG,
        )}g protein, ${recordedAmount(event.nutrients.fibreG)}g fibre${
          event.satietyScore ? `, satiation ${event.satietyScore}/10` : ''
        }${
          Number(event.plantServings)
            ? `, ${recordedAmount(event.plantServings)} plant servings`
            : ''
        }${
          Number(event.caffeineMg)
            ? `, ${recordedAmount(event.caffeineMg)}mg caffeine`
            : ''
        }${
          Number(event.alcoholUnits)
            ? `, ${alcoholUnitsText(event.alcoholUnits)} alcohol`
            : ''
        }, ${recordedAmount(event.nutrients.caloriesKcal)} kcal energy context)${
          pcosEnabled(settings) && pcosEventContextLine(event)
            ? ` [PCOS context: ${pcosEventContextLine(event)}]`
            : ''
        }`,
    )
    .join('\n')
  const bowelLines = bowelEventLines(totals.bowelEvents)
  const bowelTrendLines = bowelTrendInsightLines(totals.bowelEvents)
  const reportBodyEvents = pcosEnabled(settings)
    ? totals.bodyEvents
    : totals.bodyEvents.filter((event) => event.kind !== 'pcosContext')
  const bodyLines = bodyEventLines(reportBodyEvents)

  return `# WellFed Daily Report

Date: ${formatDate(day.date, { year: 'numeric' })}
Data status: ${dataStatusForDay({ date: day.date, day })}
Cycle day: ${cycleHistory(days || { [day.date]: day }, day.date).at(day.date).day ?? 'not logged'}
Period: ${[day.period?.start && 'start',day.period?.flow].filter(Boolean).join(', ') || 'not logged'}
Protein: ${recordedAmount(recordedNutrients.proteinG)}g / ${
    settings.nutrientTargets.proteinG
  }g
Fibre: ${recordedAmount(recordedNutrients.fibreG)}g / ${settings.nutrientTargets.fibreG}g
Fluids: ${recordedAmount(recordedMetric('waterMl'))}ml / ${settings.waterTargetMl}ml
Plants: ${recordedAmount(recordedMetric('plantServings'))} servings, ${
    totals.uniquePlants.length
  } unique
Plant foods logged: ${plantListLine(totals.uniquePlants)}
Caffeine: ${recordedAmount(recordedMetric('caffeineMg'))}mg
Alcohol: ${alcoholUnitsText(recordedMetric('alcoholUnits'))}
Energy context: ${recordedAmount(recordedNutrients.caloriesKcal)} / ${energyTarget} kcal
Calorie stream breakdown:
${calorieStreamLines(calorieStreams)}

## Steering Summary
${steeringSummary}

## Plant Diversity Split
${plantCategoryLines(plantCategories)}

## Events
${events || '- No events logged.'}

## Satiation and Hunger Timing
Meal satiation scores:
${mealSatiationLines(day.events ?? [])}
Hunger events timeline:
${hungerEventLines(totals.bodyEvents)}
Inferred satiety patterns:
${inferredSatietyLines(day.events ?? [], totals.bodyEvents)}
${pcosDailySection(day, totals, settings)}

## Body Events
Bowel signal: ${bowelSignalLine(
    createBowelDistribution(totals.bowelEvents),
    totals.bowelEvents.length,
    totals.bowelEvents,
  )}
Bowel trend notes:
${bowelTrendLines.length ? bowelTrendLines.map((line) => `- ${line}`).join('\n') : '- Not enough evacuation-detail pattern yet.'}
${bowelLines || '- No bowel events logged.'}
${bodyLines || '- No hunger or craving signals logged.'}
${glp1DailySection(day, totals, settings, days)}

## Movement & Recovery
Daily metrics:
${movementRecoveryLines(totals.movementRecovery)}
Workouts:
${workoutLines(totals.bodyEvents)}

## Nutrients
${nutrientLines(recordedNutrients, settings.nutrientTargets, nutrients, calorieTargets)}

## Food-Only Nutrients
${nutrientLines(recordedFoodNutrients, settings.nutrientTargets, nutrients, calorieTargets)}

## Supplement-Only Nutrients
${nutrientLines(
  recordedSupplementNutrients,
  settings.nutrientTargets,
  nutrients,
  calorieTargets,
)}

## Notes for ChatGPT
${REPORT_LENS}
Please review this day for nutrition steering, patterns, and any useful adjustments.`
}

export const buildWeeklyReport = (days, settings, dateKey) => {
  const nutrients = getNutrients(settings)
  const week = getWeekSummary(days, settings, dateKey)
  const calorieTargets = { caloriesKcal: week.weeklyBudget / 7 }
  const reportEvents = periodEvents(week.daily)
  const calorieStreams = calorieStreamTotalsFromEvents(reportEvents)
  const plantCategories = collectPlantCategoriesFromEvents(reportEvents)
  const steeringSummary = buildSteeringSummary({
    averages: week.toDateMetrics.nutrientAverages,
    plantServingsAverage: week.toDateMetrics.plantServingsAverage,
    uniquePlantCount: week.uniquePlants.length,
    uniquePlantTarget: settings.weeklyUniquePlantsTarget,
    waterAverage: week.toDateMetrics.waterAverage,
    settings,
    nutrients,
  })
  const dayLines = week.daily
    .map(
      (item) =>
        `- ${item.weekday} ${item.date}: ${recordedAmount(
          item.totals.observedNutrients.proteinG
            ? item.totals.nutrients.proteinG
            : null,
        )}g protein, ${recordedAmount(item.totals.observedNutrients.fibreG ? item.totals.nutrients.fibreG : null)}g fibre, ${recordedAmount(
          item.totals.observations.waterMl ? item.totals.waterMl : null,
        )}ml fluids, ${recordedAmount(item.totals.observations.caffeineMg ? item.totals.caffeineMg : null)}mg caffeine, ${recordedAmount(
          item.totals.observations.alcoholUnits
            ? item.totals.alcoholUnits
            : null,
        )} alcohol units, ${recordedAmount(item.totals.observedNutrients.caloriesKcal ? item.totals.caloriesConsumed : null)}/${
          item.calorieTarget
        } kcal energy context [${dataStatusForDay(item, week.currentDate)}]`,
    )
    .join('\n')
  const mostCommon = week.mostCommonBowelType
    ? getBristolType(week.mostCommonBowelType)
    : null
  const reportBodyEvents = pcosEnabled(settings)
    ? week.bodyEvents
    : week.bodyEvents.filter((event) => event.kind !== 'pcosContext')
  const bodySummary = bodyEventSummary(reportBodyEvents)
  const bowelTrendLines = bowelTrendInsightLines(week.bowelEvents)
  const glp1ProteinValues = week.daily
    .filter(
      (item) =>
        item.date <= week.currentDate && item.totals.observedNutrients.proteinG,
    )
    .map((item) =>
      item.totals.observedNutrients.proteinG
        ? item.totals.nutrients.proteinG
        : null,
    )
  const glp1WaterValues = week.daily
    .filter(
      (item) =>
        item.date <= week.currentDate && item.totals.observations.waterMl,
    )
    .map((item) =>
      item.totals.observations.waterMl ? item.totals.waterMl : null,
    )

  return `# WellFed Weekly Report

Week: ${week.label}
A dash means not recorded; it does not mean zero.
Report mode summary: completed logged days are averaged separately from today so far. Future days are flagged, not averaged into week-to-date nutrition.
Protein average: ${recordedAmount(week.nutrientAverages.proteinG)}g/day
Fibre average: ${recordedAmount(week.nutrientAverages.fibreG)}g/day
Fluid average: ${recordedAmount(week.waterAverage)}ml/day
Plants: ${week.uniquePlants.length} unique / ${
    settings.weeklyUniquePlantsTarget
  } anchor, ${recordedAmount(week.plantServingsTotal)} servings total
Unique plant list: ${plantListLine(week.uniquePlants)}
Bowel events: ${week.bowelEvents.length} total, ${
    week.daysWithBowelEntries
  } days with entries
Bristol appearance distribution: ${bowelDistributionLine(week.bowelDistribution)}
Most common Bristol appearance: ${
    mostCommon ? `Type ${mostCommon.id} (${mostCommon.label})` : 'not logged'
  }
Body events: hunger ${bodySummary.counts.hunger}, energy ${bodySummary.counts.energy}, workouts ${bodySummary.counts.workout} (${recordedAmount(bodySummary.workoutMinutes)} minutes), craving signals ${bodySummary.counts.craving}, GLP-1 notes ${bodySummary.counts.glp1Symptom}${pcosEnabled(settings) ? `, PCOS context notes ${bodySummary.counts.pcosContext}` : ''}
Average hunger: ${
    bodySummary.hungerAverage === null
      ? 'not logged'
      : `${bodySummary.hungerAverage}/10`
  }
Average energy: ${
    bodySummary.energyAverage === null
      ? 'not logged'
      : `${bodySummary.energyAverage}/10`
  }
Craving signals: ${bodySummary.cravings.length ? bodySummary.cravings.join(', ') : 'none'}
Caffeine: ${recordedAmount(week.caffeineTotal)}mg total, ${recordedAmount(
    week.caffeineAverage,
  )}mg/day
Alcohol: ${alcoholUnitsText(week.alcoholTotal)} total, ${alcoholUnitsText(
    week.alcoholAverage,
  )}/day
Energy context: ${recordedAmount(week.caloriesConsumed)} kcal logged / ${
    week.weeklyBudget
  } kcal weekly plan
Energy plan balance: ${energyBalanceText(week.caloriesRemaining)}
Calorie stream breakdown:
${calorieStreamLines(calorieStreams)}
Remaining planned energy ${futureDaysLabel(week.futureDays)}: ${recordedAmount(
    week.futurePlannedBudget,
  )} kcal
Difference after planned allocations: ${energyBalanceText(
    week.remainingAfterFuturePlanned,
  )}

## Report Modes
### Week-to-date completed days only
${reportMetricLines(week.completedMetrics)}

### Week-to-date including today so far
${reportMetricLines(week.toDateMetrics)}
${todaySoFarLine(week.todayLoggedDay)}

### Full week projection
${projectionLines(week)}

## Steering Summary
${steeringSummary}

## Data Quality Flags
${dataFlagLines(week.daily, week.currentDate)}
Source confidence note: WellFed can flag partial, future, and no-data days. It does not currently distinguish backfilled estimates from fully logged days.

## Plant Diversity Split
${plantCategoryLines(plantCategories)}
${pcosPeriodSection({
  bodyEvents: week.bodyEvents,
  dayRecords: week.daily.map((item) => item.day).filter(Boolean),
  label: 'Week-to-date',
  settings,
})}

## Movement & Recovery
Daily metric averages:
${periodMovementLines(days, week.dateKeys)}
Workouts:
${workoutLines(week.bodyEvents)}

## Bowel Signal
${bowelSignalLine(week.bowelDistribution, week.bowelEvents.length, week.bowelEvents)}
Trend notes:
${bowelTrendLines.length ? bowelTrendLines.map((line) => `- ${line}`).join('\n') : '- Not enough evacuation-detail pattern yet.'}
${glp1PeriodSection({
  bodyEvents: week.bodyEvents,
  bowelEvents: week.bowelEvents,
  doses: week.glp1Doses,
  label: 'Week-to-date',
  proteinValues: glp1ProteinValues,
  settings,
  waterValues: glp1WaterValues,
})}

## Days
${dayLines}

## Nutrient Averages
${nutrientLines(week.nutrientAverages, settings.nutrientTargets, nutrients, calorieTargets)}

## Food-Only Nutrient Averages
${nutrientLines(
  week.foodNutrientAverages,
  settings.nutrientTargets,
  nutrients,
  calorieTargets,
)}

## Supplement-Only Nutrient Averages
${nutrientLines(
  week.supplementNutrientAverages,
  settings.nutrientTargets,
  nutrients,
  calorieTargets,
)}

## Notes for ChatGPT
${REPORT_LENS}
Please review this week for nutrition steering, consistency, and next-week support suggestions.`
}

export const buildMonthlyReport = (days, settings, monthKey) => {
  const nutrients = getNutrients(settings)
  const month = getMonthSummary(days, settings, monthKey)
  const calorieTargets = { caloriesKcal: month.calorieTargetAverage }
  const currentDate = todayKey()
  const monthEvents = month.dateKeys
    .filter((date) => date <= currentDate)
    .flatMap((date) => days[date]?.events ?? [])
  const calorieStreams = calorieStreamTotalsFromEvents(monthEvents)
  const plantCategories = collectPlantCategoriesFromEvents(monthEvents)
  const steeringSummary = buildSteeringSummary({
    averages: month.nutrientAverages,
    plantServingsAverage: month.plantServingsAverage,
    uniquePlantCount: month.uniquePlants.length,
    uniquePlantTarget: settings.weeklyUniquePlantsTarget,
    waterAverage: month.waterAverage,
    settings,
    nutrients,
  })
  const futureDaysInMonth = month.dateKeys.filter((date) => date > currentDate)
  const mostCommon = month.mostCommonBowelType
    ? getBristolType(month.mostCommonBowelType)
    : null
  const reportBodyEvents = pcosEnabled(settings)
    ? month.bodyEvents
    : month.bodyEvents.filter((event) => event.kind !== 'pcosContext')
  const bodySummary = bodyEventSummary(reportBodyEvents)
  const bowelTrendLines = bowelTrendInsightLines(month.bowelEvents)
  const loggedMonthItems = month.dateKeys
    .filter((date) => date <= currentDate)
    .map((date) => ({
      date,
      totals: getDayTotals(days[date], nutrients),
    }))
  const glp1ProteinValues = loggedMonthItems
    .filter((item) => item.totals.observedNutrients.proteinG)
    .map((item) =>
      item.totals.observedNutrients.proteinG
        ? item.totals.nutrients.proteinG
        : null,
    )
  const glp1WaterValues = loggedMonthItems
    .filter((item) => item.totals.observations.waterMl)
    .map((item) => item.totals.waterMl)

  return `# WellFed Monthly Report

Month: ${month.label}
Logged food days: ${month.eventDays} / ${month.dateKeys.length}
Future days excluded from averages: ${futureDaysInMonth.length}
Protein average: ${recordedAmount(month.nutrientAverages.proteinG)}g/day
Fibre average: ${recordedAmount(month.nutrientAverages.fibreG)}g/day
Fluid average: ${recordedAmount(month.waterAverage)}ml/day
Plant serving average: ${recordedAmount(month.plantServingsAverage)} per day
Unique plants this month: ${month.uniquePlants.length}
Unique plant list: ${plantListLine(month.uniquePlants)}
Bowel events: ${month.bowelEvents.length} total, ${
    month.daysWithBowelEntries
  } days with entries
Bristol appearance distribution: ${bowelDistributionLine(month.bowelDistribution)}
Most common Bristol appearance: ${
    mostCommon ? `Type ${mostCommon.id} (${mostCommon.label})` : 'not logged'
  }
Body events: hunger ${bodySummary.counts.hunger}, energy ${bodySummary.counts.energy}, workouts ${bodySummary.counts.workout} (${recordedAmount(bodySummary.workoutMinutes)} minutes), craving signals ${bodySummary.counts.craving}, GLP-1 notes ${bodySummary.counts.glp1Symptom}${pcosEnabled(settings) ? `, PCOS context notes ${bodySummary.counts.pcosContext}` : ''}
Average hunger: ${
    bodySummary.hungerAverage === null
      ? 'not logged'
      : `${bodySummary.hungerAverage}/10`
  }
Average energy: ${
    bodySummary.energyAverage === null
      ? 'not logged'
      : `${bodySummary.energyAverage}/10`
  }
Craving signals: ${bodySummary.cravings.length ? bodySummary.cravings.join(', ') : 'none'}
Caffeine: ${recordedAmount(month.caffeineTotal)}mg total, ${recordedAmount(
    month.caffeineAverage,
  )}mg/day
Alcohol: ${alcoholUnitsText(month.alcoholTotal)} total, ${alcoholUnitsText(
    month.alcoholAverage,
  )}/day
Average energy plan: ${recordedAmount(month.calorieTargetAverage)} kcal/day
Calorie stream breakdown:
${calorieStreamLines(calorieStreams)}

## Steering Summary
${steeringSummary}

## Data Coverage
- Averages use logged food days only, so future blank days do not dilute the month.
- Partial current day is included only if food has been logged.
- Source confidence note: WellFed does not currently distinguish backfilled estimates from fully logged days.

## Plant Diversity Split
${plantCategoryLines(plantCategories)}
${pcosPeriodSection({
  bodyEvents: month.bodyEvents,
  dayRecords: month.dateKeys.map((date) => days[date]).filter(Boolean),
  label: 'Month',
  settings,
})}

## Movement & Recovery
Daily metric averages:
${periodMovementLines(days, month.dateKeys)}
Workouts:
${workoutLines(month.bodyEvents)}

## Bowel Signal
${bowelSignalLine(
  month.bowelDistribution,
  month.bowelEvents.length,
  month.bowelEvents,
)}
Trend notes:
${bowelTrendLines.length ? bowelTrendLines.map((line) => `- ${line}`).join('\n') : '- Not enough evacuation-detail pattern yet.'}
${glp1PeriodSection({
  bodyEvents: month.bodyEvents,
  bowelEvents: month.bowelEvents,
  doses: month.glp1Doses,
  label: 'Month',
  proteinValues: glp1ProteinValues,
  settings,
  waterValues: glp1WaterValues,
})}

## Nutrient Averages
${nutrientLines(month.nutrientAverages, settings.nutrientTargets, nutrients, calorieTargets)}

## Food-Only Nutrient Averages
${nutrientLines(
  month.foodNutrientAverages,
  settings.nutrientTargets,
  nutrients,
  calorieTargets,
)}

## Supplement-Only Nutrient Averages
${nutrientLines(
  month.supplementNutrientAverages,
  settings.nutrientTargets,
  nutrients,
  calorieTargets,
)}

## Notes for ChatGPT
${REPORT_LENS}
Please review this calendar month for nutrition steering, recurring gaps, and realistic support changes for the next month.`
}

const csvEscape = (value) => {
  const text = String(value ?? '')
  if (/[",\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`
  }
  return text
}

export const buildCsvExport = (days, settings) => {
  const cycle = cycleHistory(days, todayKey())
  const nutrients = getNutrients(settings)
  const nutrientHeaders = nutrients.map((nutrient) => nutrient.id)
  const dailyHeaders = [
    'date',
    'cycleDay',
    'archived',
    'calorieTarget',
    'waterMl',
    'caffeineMg',
    'alcoholUnits',
    'plantServings',
    'uniquePlantCount',
    ...MOVEMENT_RECOVERY_METRICS.map((metric) => metric.id),
    ...nutrientHeaders,
    ...nutrientHeaders.map((key) => `food_${key}`),
    ...nutrientHeaders.map((key) => `supplement_${key}`),
    'periodStart', 'periodFlow',
  ]
  const dailyRows = Object.values(days)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => {
      const totals = getDayTotals(day, nutrients)
      return [
        day.date,
        cycle.at(day.date).day ?? '',
        day.archived,
        day.calorieTarget,
        totals.observations.waterMl ? totals.waterMl : '',
        totals.observations.caffeineMg ? totals.caffeineMg : '',
        totals.observations.alcoholUnits ? totals.alcoholUnits : '',
        totals.observations.plantServings ? totals.plantServings : '',
        totals.uniquePlants.length,
        ...MOVEMENT_RECOVERY_METRICS.map(
          (metric) =>
            getMovementMetricValue(day.movementRecovery, metric.id) ?? '',
        ),
        ...nutrientHeaders.map((key) =>
          totals.observedNutrients[key] ? round(totals.nutrients[key], 3) : '',
        ),
        ...nutrientHeaders.map((key) =>
          totals.observedFoodNutrients[key]
            ? round(totals.foodNutrients[key], 3)
            : '',
        ),
        ...nutrientHeaders.map((key) =>
          totals.observedSupplementNutrients[key]
            ? round(totals.supplementNutrients[key], 3)
            : '',
        ),
        day.period?.start ? 'yes' : '', day.period?.flow ?? '',
      ]
    })

  const eventHeaders = [
    'date',
    'time',
    'type',
    'name',
    'satiationScore',
    'plantFoods',
    'plantServings',
    'caffeineMg',
    'alcoholUnits',
    'pcosEatingDriver',
    'pcosPostMealResponses',
    'pcosTreatSatisfactionScore',
    'pcosCravingContinued',
    'pcosContextNotes',
    'notes',
    ...nutrientHeaders,
  ]
  const eventRows = Object.values(days)
    .flatMap((day) =>
      (day.events ?? []).map((event) => [
        event.date,
        event.time,
        event.type,
        event.name,
        event.satietyScore ?? '',
        (event.plantFoods ?? []).join('; '),
        event.plantServings,
        event.caffeineMg ?? '',
        event.alcoholUnits ?? '',
        event.pcosContext?.eatingDriver ?? '',
        (event.pcosContext?.postMealResponses ?? []).join('; '),
        event.pcosContext?.treatSatisfactionScore ?? '',
        event.pcosContext?.cravingContinued ?? '',
        event.pcosContext?.notes ?? '',
        event.notes,
        ...nutrientHeaders.map((key) =>
          isKnownNumber(event.nutrients?.[key])
            ? round(event.nutrients[key], 3)
            : '',
        ),
      ]),
    )
    .sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`))

  const bowelHeaders = [
    'date',
    'time',
    'bristolType',
    'bowelQualitySignal',
    'strainScore',
    'painScore',
    'emptyingQuality',
    'toiletTime',
    'repeatTrips',
    'notes',
    'usedFootstool',
    'leanedForward',
    'breathRelaxationHelped',
    'feltHardDry',
    'feltOutletIssue',
    'tensionNotes',
  ]
  const bowelRows = Object.values(days)
    .flatMap((day) =>
      (day.bowelEvents ?? []).map((event) => {
        const quality = getBowelEventQuality(event)
        return [
          event.date ?? day.date,
          event.time,
          event.type,
          quality.label,
          event.strainScore ?? '',
          event.painScore ?? '',
          event.emptyingQuality ?? '',
          event.toiletTime ?? '',
          event.repeatTrips === true
            ? 'yes'
            : event.repeatTrips === false
              ? 'no'
              : '',
          event.notes ?? '',
          event.mechanics?.footstool ?? '',
          event.mechanics?.leanedForward ?? '',
          event.mechanics?.breathRelaxation ?? '',
          event.mechanics?.hardDry ?? '',
          event.mechanics?.outletIssue ?? '',
          event.mechanics?.tensionNotes ?? '',
        ]
      }),
    )
    .sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`))

  const bodyHeaders = [
    'date',
    'time',
    'kind',
    'score',
    'label',
    'symptom',
    'severity',
    'periodActive',
    'phase',
    'pcosSymptoms',
    'irregularityNote',
    'workoutType',
    'durationMinutes',
    'rpe',
    'pilatesSubtype',
    'workoutPerformance',
    'notes',
  ]
  const bodyRows = Object.values(days)
    .flatMap((day) =>
      (day.bodyEvents ?? []).map((event) => [
        event.date ?? day.date,
        event.time,
        event.kind,
        event.score ?? '',
        event.label ?? '',
        event.symptom ?? '',
        event.severity ?? '',
        event.periodActive ?? '',
        event.phase ?? '',
        (event.symptoms ?? []).join('; '),
        event.irregularityNote ?? '',
        event.workoutType ?? '',
        event.durationMinutes ?? '',
        event.rpe ?? '',
        event.pilatesSubtype ?? '',
        event.performance ? JSON.stringify(event.performance) : '',
        event.notes ?? '',
      ]),
    )
    .sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`))

  const bodyCompositionHeaders = [
    'date',
    'notes',
    ...BODY_COMPOSITION_METRICS.map((metric) => metric.id),
  ]
  const bodyCompositionRows = Object.values(days)
    .flatMap((day) =>
      (day.bodyCompositionEntries ?? []).map((entry) => [
        entry.date ?? day.date,
        entry.notes ?? '',
        ...BODY_COMPOSITION_METRICS.map(
          (metric) => entry.values?.[metric.id] ?? '',
        ),
      ]),
    )
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))

  const checkpointHeaders = [
    'checkpointDate',
    'checkpointType',
    'provider',
    'checkpointNotes',
    'measurementName',
    'value',
    'unit',
    'referenceMin',
    'referenceMax',
    'category',
    'desiredDirection',
    'targetMin',
    'targetMax',
    'measurementNotes',
  ]
  const checkpointRows = Object.values(days)
    .flatMap((day) =>
      (day.healthCheckpoints ?? []).flatMap((checkpoint) =>
        (checkpoint.measurements ?? []).map((measurement) => [
          checkpoint.date ?? day.date,
          checkpoint.type ?? '',
          checkpoint.provider ?? '',
          checkpoint.notes ?? '',
          measurement.name ?? '',
          measurement.value ?? '',
          measurement.unit ?? '',
          measurement.referenceMin ?? '',
          measurement.referenceMax ?? '',
          measurement.category ?? '',
          measurement.direction ?? 'none',
          measurement.targetMin ?? '',
          measurement.targetMax ?? '',
          measurement.notes ?? '',
        ]),
      ),
    )
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))

  const glp1Headers = ['date', 'time', 'medication', 'dose', 'site']
  const glp1Rows = Object.values(days)
    .flatMap((day) =>
      (day.glp1Doses ?? []).map((event) => [
        event.date ?? day.date,
        event.time,
        event.medication,
        event.dose ?? '',
        event.site ?? '',
      ]),
    )
    .sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`))

  const section = (title, headers, rows) =>
    [
      title,
      headers.map(csvEscape).join(','),
      ...rows.map((row) => row.map(csvEscape).join(',')),
    ].join('\n')

  return [
    section('Daily Summary', dailyHeaders, dailyRows),
    '',
    section('Food Events', eventHeaders, eventRows),
    '',
    section('Bowel Events', bowelHeaders, bowelRows),
    '',
    section('Body Events', bodyHeaders, bodyRows),
    '',
    section('Body Composition', bodyCompositionHeaders, bodyCompositionRows),
    '',
    section(
      'Health Checkpoint Measurements',
      checkpointHeaders,
      checkpointRows,
    ),
    '',
    section('GLP-1 Doses', glp1Headers, glp1Rows),
  ].join('\n')
}
