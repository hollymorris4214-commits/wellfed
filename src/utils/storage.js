import { defaultSettings, normalizeCustomNutrients } from '../data/nutrients'
import {
  PCOS_DIGESTION_ISSUES,
  PCOS_INSULIN_RESISTANCE_OPTIONS,
  PCOS_PRIORITIES,
  PCOS_STRESS_PATTERNS,
} from '../data/pcos'
import { emptyMovementRecovery, normaliseMovementRecovery } from '../data/health'
import { getWeekdayKey, isBeforeDateKey, todayKey } from './date'

const SETTINGS_KEY = 'wellfed_settings_v1'
const DAYS_KEY = 'wellfed_days_v1'
const RESTORE_SAFETY_KEY = 'wellfed_restore_safety_backup_v1'
const SNAPSHOT_KEY = 'wellfed_snapshot_v2'
let cachedSnapshot = null

const safeJsonParse = (value, fallback) => {
  try {
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

const readLocal = (key) => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key)
  } catch {
    return null
  }
}

export const setCachedSnapshot = (snapshot) => {
  cachedSnapshot = snapshot ? structuredClone(snapshot) : null
}

export const readLegacySnapshot = (storage = typeof localStorage === 'undefined' ? null : localStorage) => {
  if (!storage) {
    return { days: {}, settings: {}, exists: false }
  }
  const combined = storage.getItem(SNAPSHOT_KEY)
  if (combined) {
    const snapshot = JSON.parse(combined)
    if (snapshot?.app !== 'WellFed' || snapshot.version !== 2) {
      throw new Error('The browser backup has an unsupported format. Export it before resetting storage.')
    }
    return { ...snapshot, exists: true }
  }
  const days = storage.getItem(DAYS_KEY)
  const settings = storage.getItem(SETTINGS_KEY)
  return {
    days: days ? JSON.parse(days) : {},
    settings: settings ? JSON.parse(settings) : {},
    exists: Boolean(days || settings),
  }
}

const initialSnapshot = () => cachedSnapshot || safeJsonParse(readLocal(SNAPSHOT_KEY), null)

const normalizeGlp1Settings = (settings = {}) => ({
  ...defaultSettings.glp1,
  ...(settings.glp1 ?? {}),
  enabled: Boolean(settings.glp1?.enabled),
  medication: ['Ozempic', 'Wegovy', 'Mounjaro'].includes(settings.glp1?.medication)
    ? settings.glp1.medication
    : defaultSettings.glp1.medication,
  proteinFloorG:
    Number(settings.glp1?.proteinFloorG) || defaultSettings.glp1.proteinFloorG,
  trackInjectionSite:
    settings.glp1?.trackInjectionSite ?? defaultSettings.glp1.trackInjectionSite,
})

const normalizeColaStretchSettings = (settings = {}) => ({
  ...defaultSettings.colaStretch,
  ...(settings.colaStretch ?? {}),
  enabled: settings.colaStretch?.enabled ?? defaultSettings.colaStretch.enabled,
  keywords: Array.isArray(settings.colaStretch?.keywords)
    ? settings.colaStretch.keywords
        .map((keyword) => String(keyword).trim())
        .filter(Boolean)
    : defaultSettings.colaStretch.keywords,
})

const normalizePcosSettings = (settings = {}) => {
  const source = settings.pcos ?? {}
  return {
    ...defaultSettings.pcos,
    ...source,
    enabled: Boolean(source.enabled),
    priorities: Array.isArray(source.priorities)
      ? source.priorities.filter((id) =>
          PCOS_PRIORITIES.some((option) => option.id === id),
        )
      : [],
    medicationsSupplements: String(source.medicationsSupplements ?? '').trim(),
    insulinResistance: PCOS_INSULIN_RESISTANCE_OPTIONS.some(
      (option) => option.id === source.insulinResistance,
    )
      ? source.insulinResistance
      : defaultSettings.pcos.insulinResistance,
    cycleTrackingElsewhere:
      source.cycleTrackingElsewhere === 'no' ? 'no' : 'yes',
    digestionIssue: PCOS_DIGESTION_ISSUES.some(
      (option) => option.id === source.digestionIssue,
    )
      ? source.digestionIssue
      : '',
    stressEatingPattern: PCOS_STRESS_PATTERNS.some(
      (option) => option.id === source.stressEatingPattern,
    )
      ? source.stressEatingPattern
      : '',
  }
}

export const createId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export const normalizeSettings = (saved = {}) => {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {}
  const customNutrients = normalizeCustomNutrients(saved.customNutrients)
  const customTargets = customNutrients.reduce((targets, nutrient) => {
    targets[nutrient.id] = Number(saved.nutrientTargets?.[nutrient.id]) || 0
    return targets
  }, {})

  return {
    ...defaultSettings,
    ...saved,
    customNutrients,
    dailyCalorieGoals: {
      ...defaultSettings.dailyCalorieGoals,
      ...(saved.dailyCalorieGoals ?? {}),
    },
    nutrientTargets: {
      ...defaultSettings.nutrientTargets,
      ...customTargets,
      ...(saved.nutrientTargets ?? {}),
    },
    supplementPresets: Array.isArray(saved.supplementPresets)
      ? saved.supplementPresets
      : [],
    pantryItems: Array.isArray(saved.pantryItems) ? saved.pantryItems : [],
    customWorkoutTypes: Array.isArray(saved.customWorkoutTypes)
      ? saved.customWorkoutTypes.map((type) => String(type).trim()).filter(Boolean)
      : [],
    healthMeasurementDefinitions: Array.isArray(
      saved.healthMeasurementDefinitions,
    )
      ? saved.healthMeasurementDefinitions
      : [],
    colaStretch: normalizeColaStretchSettings(saved),
    glp1: normalizeGlp1Settings(saved),
    pcos: normalizePcosSettings(saved),
  }
}

export const loadSettings = () => normalizeSettings(
  initialSnapshot()?.settings ?? safeJsonParse(readLocal(SETTINGS_KEY), {}),
)

export const saveSettings = (settings) => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  if (cachedSnapshot) cachedSnapshot = { ...cachedSnapshot, settings: structuredClone(settings) }
  return { ok: true }
}

export const loadDays = () =>
  initialSnapshot()?.days ?? safeJsonParse(readLocal(DAYS_KEY), {})

export const saveDays = (days) => {
  localStorage.setItem(DAYS_KEY, JSON.stringify(days))
  if (cachedSnapshot) cachedSnapshot = { ...cachedSnapshot, days: structuredClone(days) }
  return { ok: true }
}

export const createDayRecord = (dateKey, settings) => ({
  date: dateKey,
  cycleDay: '',
  waterMl: 0,
  caffeineMg: 0,
  alcoholUnits: 0,
  calorieTarget:
    settings.dailyCalorieGoals[getWeekdayKey(dateKey)] ??
    settings.nutrientTargets.caloriesKcal,
  events: [],
  bowelEvents: [],
  bodyEvents: [],
  glp1Doses: [],
  movementRecovery: emptyMovementRecovery(),
  bodyCompositionEntries: [],
  healthCheckpoints: [],
  archived: false,
})

export const ensureDay = (days, dateKey, settings) => {
  if (days[dateKey]) {
    const day = days[dateKey]
    return {
      ...createDayRecord(dateKey, settings),
      ...day,
      movementRecovery: normaliseMovementRecovery(day.movementRecovery),
      bodyCompositionEntries: Array.isArray(day.bodyCompositionEntries)
        ? day.bodyCompositionEntries
        : [],
      healthCheckpoints: Array.isArray(day.healthCheckpoints)
        ? day.healthCheckpoints
        : [],
    }
  }
  return createDayRecord(dateKey, settings)
}

export const archiveStaleDays = (days) => {
  const current = todayKey()
  const nextDays = { ...days }
  const archivedDates = []

  Object.values(nextDays).forEach((day) => {
    if (day?.date && !day.archived && isBeforeDateKey(day.date, current)) {
      nextDays[day.date] = { ...day, archived: true }
      archivedDates.push(day.date)
    }
  })

  return { days: nextDays, archivedDates }
}

export const exportBackup = (days, settings) => ({
  app: 'WellFed',
  version: 1,
  exportedAt: new Date().toISOString(),
  days,
  settings,
})

const safetyKey = profile => profile && profile !== 'original' ? profile + ':' + RESTORE_SAFETY_KEY : RESTORE_SAFETY_KEY
export const loadRestoreSafetyBackup = (profile) => {
  const saved = safeJsonParse(readLocal(safetyKey(profile)), null)
  if (!saved || saved.app !== 'WellFed' || ![1, 2].includes(saved.version)) return null
  return saved
}

export const saveRestoreSafetyBackup = (backup, profile) => {
  localStorage.setItem(safetyKey(profile), JSON.stringify(backup))
}

export const clearRestoreSafetyBackup = (profile) => {
  localStorage.removeItem(safetyKey(profile))
}

export const normalizeBackup = (backup) => {
  if (!backup || backup.app !== 'WellFed' || ![1, 2].includes(backup.version)) {
    throw new Error('That file does not look like a WellFed backup.')
  }
  if (!backup.days || typeof backup.days !== 'object' || Array.isArray(backup.days)) {
    throw new Error('The backup needs a days object. Your current records have not been changed.')
  }
  if (backup.settings != null && (typeof backup.settings !== 'object' || Array.isArray(backup.settings))) {
    throw new Error('The backup settings must be an object.')
  }
  const recordIds = new Set()
  Object.entries(backup.days).forEach(([date, day]) => {
    const parsedDate = new Date(`${date}T12:00:00Z`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || !day || typeof day !== 'object' || Array.isArray(day) || (day.date && day.date !== date)) {
      throw new Error('A day in the backup has an invalid date or format.')
    }
    const period = day.period
    if (period != null && (
      (period.start != null && typeof period.start !== 'boolean') ||
      (!period.start && !period.flow) ||
      (period.flow != null && !['Light', 'Medium', 'Heavy', 'Spotting'].includes(period.flow)) ||
      (period.start && period.flow === 'Spotting')
    )) throw new Error(`Invalid period note for ${date}.`)
    ;['events', 'bodyEvents', 'bowelEvents', 'hydrationEvents', 'glp1Doses', 'bodyCompositionEntries', 'healthCheckpoints'].forEach((key) => {
      if (day[key] !== undefined && (!Array.isArray(day[key]) || day[key].some((entry) => !entry || typeof entry !== 'object' || Array.isArray(entry)))) {
        throw new Error(`The ${key} entries for ${date} are not valid records.`)
      }
      ;(day[key] ?? []).forEach((entry) => {
        if (!entry.id) return
        if (recordIds.has(entry.id)) throw new Error('The backup contains duplicate record IDs. Your current records have not been changed.')
        recordIds.add(entry.id)
      })
    })
  })

  const customNutrients = normalizeCustomNutrients(backup.settings?.customNutrients)
  const customTargets = customNutrients.reduce((targets, nutrient) => {
    targets[nutrient.id] = Number(backup.settings?.nutrientTargets?.[nutrient.id]) || 0
    return targets
  }, {})

  return {
    days: backup.days && typeof backup.days === 'object' ? backup.days : {},
    settings: {
      ...normalizeSettings(),
      ...(backup.settings ?? {}),
      customNutrients,
      dailyCalorieGoals: {
        ...defaultSettings.dailyCalorieGoals,
        ...(backup.settings?.dailyCalorieGoals ?? {}),
      },
      nutrientTargets: {
        ...defaultSettings.nutrientTargets,
        ...customTargets,
        ...(backup.settings?.nutrientTargets ?? {}),
      },
      supplementPresets: Array.isArray(backup.settings?.supplementPresets)
        ? backup.settings.supplementPresets
        : [],
      pantryItems: Array.isArray(backup.settings?.pantryItems)
        ? backup.settings.pantryItems
        : [],
      customWorkoutTypes: Array.isArray(backup.settings?.customWorkoutTypes)
        ? backup.settings.customWorkoutTypes
        : [],
      healthMeasurementDefinitions: Array.isArray(
        backup.settings?.healthMeasurementDefinitions,
      )
        ? backup.settings.healthMeasurementDefinitions
        : [],
      pantryBackfilledAt: backup.settings?.pantryBackfilledAt ?? '',
      colaStretch: normalizeColaStretchSettings(backup.settings ?? {}),
      glp1: normalizeGlp1Settings(backup.settings ?? {}),
      pcos: normalizePcosSettings(backup.settings ?? {}),
    },
  }
}
