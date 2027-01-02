import { PagedList, Pages, PocketTool, JournalMenu } from './components/Pocket'
import { usePhone } from './utils/usePhone'
import { PhoneSections } from './components/PhoneActions'
import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import './fieldbook.css'
import WellnessHome, { DayMark } from './components/WellnessHome'
import QuickEntry from './components/QuickEntry'
import Dialog from './components/Dialog'
import TrendsOverview from './components/TrendsOverview'
import { createWellFedPersistence } from './utils/persistence'
import { buildAnalysisBundle, buildWellnessInsight } from './utils/analysis'
import Art from './components/Art'
import { cycleHistory } from './utils/cycle'
import './cycle.css'
import './illustrations.css'
import Portraits, { ProfilePicker } from './components/Portraits'
import './phone.css'
import './pocket.css'
import { ukSeason } from './utils/portraits'
import {
  HealthView,
  MovementRecoveryPanel,
  MovementTrendPanel,
  WorkoutPicker,
} from './HealthTracking'
import {
  BREATH_RELAXATION_OPTIONS,
  BRISTOL_TYPE_IDS,
  BRISTOL_TYPES,
  EMPTYING_QUALITY_OPTIONS,
  TOILET_TIME_OPTIONS,
  YES_NO_OPTIONS,
  bowelEventDetailText,
  bowelMechanicsText,
  bowelQualitySignalLine,
  getBristolType,
  getBowelEventQuality,
  summariseBowelQuality,
} from './data/bowel'
import {
  PCOS_DIGESTION_ISSUES,
  PCOS_EATING_DRIVERS,
  PCOS_INSULIN_RESISTANCE_OPTIONS,
  PCOS_PHASES,
  PCOS_POST_MEAL_RESPONSES,
  PCOS_PRIORITIES,
  PCOS_STRESS_PATTERNS,
  PCOS_SYMPTOMS,
  normalisePcosEventContext,
  pcosCheckinLine,
  pcosEventContextLine,
} from './data/pcos'
import {
  CALORIE_STREAMS,
  CALORIE_STREAM_IDS,
  NUTRIENT_GROUPS,
  WEEKDAY_KEYS,
  createCustomNutrient,
  getNutrients,
} from './data/nutrients'
import {
  collectExerciseNames,
  measurementKey,
  normaliseMovementRecovery,
  optionalNumber,
} from './data/health'
import {
  addDays,
  dateKeyFromDate,
  formatDate,
  formatMonth,
  getMonthDates,
  getMonthKey,
  getWeekdayKey,
  parseDateKey,
  timeNow,
  todayKey,
} from './utils/date'
import {
  archiveStaleDays,
  clearRestoreSafetyBackup,
  createId,
  ensureDay,
  exportBackup,
  loadDays,
  loadRestoreSafetyBackup,
  loadSettings,
  normalizeBackup,
  normalizeSettings,
  saveRestoreSafetyBackup,
} from './utils/storage'
import {
  buildTemplatePrompt,
  parseWellFedEvent,
  serializeEventToTemplate,
} from './utils/parser'
import {
  buildCsvExport,
  buildDailyReport,
  buildMonthlyReport,
  buildWeeklyReport,
  getDayTotals,
  getMonthSummary,
  getWeekSummary,
} from './utils/reports'

const TABS = [
  { id: 'dashboard', label: 'Home' },
  { id: 'today', label: 'Journal' },
  { id: 'week', label: 'Trends' },
  { id: 'pantry', label: 'Pantry' },
  { id: 'settings', label: 'More' },
]
const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-AU', { month: 'long' }).format(
    new Date(2026, index, 1),
  ),
)
const CRAVING_OPTIONS = [
  'sweet',
  'salty',
  'crunchy',
  'cold',
  'hot',
  'oily',
  'soda',
  'bread',
  'tangy',
  'sour',
]
const GLP1_MEDICATIONS = ['Ozempic', 'Wegovy', 'Mounjaro']
const GLP1_CADENCES = ['weekly', 'daily']
const GLP1_INJECTION_SITES = ['abdomen', 'thigh', 'upper arm', 'other']
const GLP1_SEVERITIES = ['mild', 'moderate', 'strong']
const GLP1_SYMPTOMS = [
  { id: 'nausea', label: 'Nausea' },
  { id: 'reflux', label: 'Reflux / heartburn' },
  { id: 'vomiting', label: 'Vomiting' },
  { id: 'diarrhoea', label: 'Diarrhoea' },
  { id: 'constipation', label: 'Constipation discomfort' },
  { id: 'dizzy', label: 'Lightheaded / dizzy' },
  { id: 'injectionSite', label: 'Injection site reaction' },
]
const BREAKDOWN_NUTRIENT_IDS = new Set([
  ...CALORIE_STREAM_IDS,
  'animalProteinG',
  'plantProteinG',
  'solubleFibreG',
  'insolubleFibreG',
  'saturatedFatG',
  'monounsaturatedFatG',
  'polyunsaturatedFatG',
  'transFatG',
  'omega3AlaG',
  'omega3EpaG',
  'omega3DhaG',
  'preformedVitaminAUg',
  'provitaminACarotenoidsUg',
  'hemeIronMg',
  'nonhemeIronMg',
])

const initialiseApp = (profile) => {
  let settings = profile === 'original' ? loadSettings() : normalizeSettings()
  const loadedDays = profile === 'original' ? loadDays() : {}
  const archived = archiveStaleDays(loadedDays)
  const current = todayKey()
  const nextDays = {
    ...archived.days,
    [current]: ensureDay(archived.days, current, settings),
  }

  if (!settings.pantryBackfilledAt) {
    settings = {
      ...backfillPantryFromDays(settings, nextDays),
      pantryBackfilledAt: new Date().toISOString(),
    }
  }

  return {
    settings,
    days: nextDays,
    archivedDates: archived.archivedDates,
  }
}

const createBackupSummary = (days = {}, settings = {}) => {
  const dayRecords = Object.values(days ?? {})
  return {
    bodyEvents: dayRecords.reduce(
      (total, day) =>
        total +
        (day.bodyEvents?.length ?? 0) +
        (day.bowelEvents?.length ?? 0) +
        (day.glp1Doses?.length ?? 0),
      0,
    ),
    bodyCompositionEntries: dayRecords.reduce(
      (total, day) => total + (day.bodyCompositionEntries?.length ?? 0),
      0,
    ),
    healthCheckpoints: dayRecords.reduce(
      (total, day) => total + (day.healthCheckpoints?.length ?? 0),
      0,
    ),
    workouts: dayRecords.reduce(
      (total, day) =>
        total +
        (day.bodyEvents ?? []).filter((event) => event.kind === 'workout')
          .length,
      0,
    ),
    customNutrients: settings.customNutrients?.length ?? 0,
    days: dayRecords.length,
    foodEvents: dayRecords.reduce(
      (total, day) => total + (day.events?.length ?? 0),
      0,
    ),
    pantryItems: settings.pantryItems?.length ?? 0,
    supplementPresets: settings.supplementPresets?.length ?? 0,
  }
}

const formatBackupTime = (timestamp) => {
  const exportedAt = timestamp ? new Date(timestamp) : null
  if (!exportedAt || Number.isNaN(exportedAt.getTime())) return 'Unknown date'
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(exportedAt)
}

const formatAmount = (value, digits = 0) => {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value) || 0
  return new Intl.NumberFormat('en-AU', {
    maximumFractionDigits: digits,
  }).format(number)
}

const formatNutrientAmount = (value, unit = '', digits = 1) => {
  const cleanUnit = String(unit ?? '').trim()
  return `${formatAmount(value, digits)}${cleanUnit ? ` ${cleanUnit}` : ''}`
}

const formatSignedAmount = (value, digits = 0) => {
  const number = Number(value) || 0
  return `${number > 0 ? '+' : ''}${formatAmount(number, digits)}`
}

const formatUnitCount = (value) => {
  const number = Number(value) || 0
  return `${formatAmount(number, 1)} ${number === 1 ? 'unit' : 'units'}`
}

const calorieBalanceText = (consumed, target) => {
  const delta = (Number(consumed) || 0) - (Number(target) || 0)
  if (delta > 0) return `${formatAmount(delta)} kcal above plan`
  if (delta < 0) return `${formatAmount(Math.abs(delta))} kcal room in plan`
  return 'on plan'
}

const calorieBalanceClass = (consumed, target) => {
  const delta = (Number(consumed) || 0) - (Number(target) || 0)
  if (delta > 0) return 'over'
  if (delta < 0) return 'under'
  return 'even'
}

const energyTargetForDay = (day, settings) => {
  if (Number(day?.calorieTarget)) return Number(day.calorieTarget)
  const weekdayTarget = Number(
    day?.date ? settings.dailyCalorieGoals?.[getWeekdayKey(day.date)] : 0,
  )
  if (weekdayTarget) return weekdayTarget
  return Number(settings.nutrientTargets?.caloriesKcal) || 0
}

const percentOf = (value, target) => {
  if (!target) return 0
  return Math.max(0, Math.min(100, (Number(value) / Number(target)) * 100))
}

const normalizeTrackerText = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const trackerKeywordMatches = (text, keyword) => {
  const normalizedKeyword = normalizeTrackerText(keyword)
  if (!normalizedKeyword) return false
  if (normalizedKeyword.includes(' ')) return text.includes(normalizedKeyword)
  return new RegExp(`(^|\\s)${normalizedKeyword}(\\s|$)`).test(text)
}

const eventMatchesCola = (event, keywords = []) => {
  const text = normalizeTrackerText(
    [event.name, event.notes, event.rawText].filter(Boolean).join(' '),
  )
  return keywords.some((keyword) => trackerKeywordMatches(text, keyword))
}

const dayHasFoodEntries = (day) => (day?.events ?? []).length > 0

const dayHasColaEvent = (day, keywords) =>
  (day?.events ?? []).some((event) => eventMatchesCola(event, keywords))

const colaTrackerLevel = (count) => {
  if (count >= 30) return 'tree'
  if (count >= 14) return 'bloom'
  if (count >= 7) return 'plant'
  if (count >= 3) return 'sprout'
  if (count >= 1) return 'seed'
  return 'rest'
}

const buildColaStretch = (days, dateKey, settings) => {
  const tracker = settings.colaStretch ?? {}
  const keywords = tracker.keywords?.length
    ? tracker.keywords
    : ['coca-cola', 'coca cola', 'coke', 'cola']
  const currentDate = todayKey()
  const selectedDay = days[dateKey]
  const selectedHasFood = dayHasFoodEntries(selectedDay)
  const selectedHasCola = dayHasColaEvent(selectedDay, keywords)
  let cursor = dateKey
  let count = 0

  for (let step = 0; step < 370; step += 1) {
    if (parseDateKey(cursor).getTime() > parseDateKey(currentDate).getTime()) {
      break
    }

    const day = days[cursor]
    if (!dayHasFoodEntries(day)) {
      if (cursor === dateKey && cursor === currentDate) {
        cursor = addDays(cursor, -1)
        continue
      }
      break
    }

    if (dayHasColaEvent(day, keywords)) break
    count += 1
    cursor = addDays(cursor, -1)
  }

  const loggedDates = Object.values(days)
    .filter((day) => day?.date && dayHasFoodEntries(day))
    .filter(
      (day) =>
        parseDateKey(day.date).getTime() <= parseDateKey(dateKey).getTime(),
    )
    .sort((a, b) => a.date.localeCompare(b.date))

  let best = 0
  let run = 0
  let previousDate = ''
  loggedDates.forEach((day) => {
    if (previousDate && day.date !== addDays(previousDate, 1)) {
      run = 0
    }
    run = dayHasColaEvent(day, keywords) ? 0 : run + 1
    best = Math.max(best, run)
    previousDate = day.date
  })

  return {
    best,
    count,
    dateKey,
    isToday: dateKey === currentDate,
    level: colaTrackerLevel(count),
    selectedHasCola,
    selectedHasFood,
  }
}

const sortEvents = (events) =>
  [...events].sort((a, b) =>
    `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`),
  )

const sortDoses = (events) =>
  [...events].sort((a, b) =>
    `${a.date ?? ''}${a.time}`.localeCompare(`${b.date ?? ''}${b.time}`),
  )

const getCalendarCells = (monthKey) => {
  const dates = getMonthDates(monthKey)
  const firstDate = parseDateKey(dates[0])
  const day = firstDate.getDay()
  const leadingDays = day === 0 ? 6 : day - 1
  const cells = []

  for (let index = leadingDays; index > 0; index -= 1) {
    cells.push({
      date: addDays(dates[0], -index),
      outside: true,
    })
  }

  dates.forEach((date) => cells.push({ date, outside: false }))

  while (cells.length % 7 !== 0) {
    cells.push({
      date: addDays(cells.at(-1).date, 1),
      outside: true,
    })
  }

  return cells
}

const downloadTextFile = (filename, text, type) => {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  window.setTimeout(() => {
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }, 1000)
}

const formatShortTimestamp = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

const formatPantryDate = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'saved'
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'short',
  }).format(date)
}

const normalizePantryText = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')

const normalizePantryPlants = (plants = []) =>
  [
    ...new Set(
      (Array.isArray(plants) ? plants : [])
        .map((plant) => normalizePantryText(plant))
        .filter(Boolean),
    ),
  ].sort()

const pantryKeyForEvent = (event, nutrients) =>
  JSON.stringify({
    type: normalizePantryText(event.type || 'meal'),
    name: normalizePantryText(event.name),
    plantFoods: normalizePantryPlants(event.plantFoods),
    plantServings: event.plantServings ?? null,
    caffeineMg: event.caffeineMg ?? null,
    alcoholUnits: event.alcoholUnits ?? null,
    nutrients: nutrients.map((nutrient) => [
      nutrient.id,
      event.nutrients?.[nutrient.id] == null
        ? null
        : Number(event.nutrients[nutrient.id]),
    ]),
  })

const pantryKeyCandidatesForItem = (item, nutrients) =>
  [item.key, pantryKeyForEvent(item, nutrients)].filter(Boolean)

const pantryItemFromEvent = (
  event,
  nutrients,
  now = new Date().toISOString(),
) => ({
  id: createId(),
  key: pantryKeyForEvent(event, nutrients),
  type: event.type || 'meal',
  name: event.name,
  plantFoods: [
    ...new Set(
      (event.plantFoods ?? [])
        .map((plant) => String(plant).trim())
        .filter(Boolean),
    ),
  ],
  plantServings: event.plantServings ?? null,
  caffeineMg: event.caffeineMg ?? null,
  alcoholUnits: event.alcoholUnits ?? null,
  nutrients: nutrients.reduce((values, nutrient) => {
    values[nutrient.id] =
      event.nutrients?.[nutrient.id] == null
        ? null
        : Number(event.nutrients[nutrient.id])
    return values
  }, {}),
  quantity: event.quantity ?? 1,
  unit: event.unit ?? 'portion',
  source: event.source ?? 'manual',
  estimateStatus: event.estimateStatus ?? 'unknown',
  notes: event.notes ?? '',
  sourceEventId: event.id,
  timesLogged: 1,
  createdAt: now,
  updatedAt: now,
})

const backfillPantryFromDays = (settings, days) => {
  const nutrients = getNutrients(settings)
  const existingItems = Array.isArray(settings.pantryItems)
    ? settings.pantryItems
    : []
  const pantryItems = [...existingItems]
  const keys = new Map()
  pantryItems.forEach((item, index) => {
    pantryKeyCandidatesForItem(item, nutrients).forEach((key) => {
      keys.set(key, index)
    })
  })
  const events = Object.values(days)
    .flatMap((day) => day?.events ?? [])
    .sort((a, b) =>
      `${a.date ?? ''}${a.time ?? ''}`.localeCompare(
        `${b.date ?? ''}${b.time ?? ''}`,
      ),
    )

  events.forEach((event) => {
    const key = pantryKeyForEvent(event, nutrients)
    const existingIndex = keys.get(key)
    const timestamp =
      event.updatedAt || event.createdAt || new Date().toISOString()

    if (existingIndex !== undefined) {
      pantryItems[existingIndex] = {
        ...pantryItems[existingIndex],
        key,
        timesLogged: (Number(pantryItems[existingIndex].timesLogged) || 1) + 1,
        updatedAt: timestamp,
      }
      return
    }

    pantryItems.push(pantryItemFromEvent(event, nutrients, timestamp))
    keys.set(key, pantryItems.length - 1)
  })

  return {
    ...settings,
    pantryItems: pantryItems.sort((a, b) =>
      (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
    ),
  }
}

function App() {
  return (
    <Portraits>
      {(profile) => <Journal key={profile} profile={profile} />}
    </Portraits>
  )
}
function Journal({ profile }) {
  const [initial] = useState(() => initialiseApp(profile))
  const [settings, setSettings] = useState(initial.settings)
  const [days, setDays] = useState(initial.days)
  const [persistenceStatus, setPersistenceStatus] = useState({
    phase: 'loading',
    local: false,
    pool: false,
    message: 'Opening your fieldbook…',
  })
  const [persistence] = useState(() =>
    createWellFedPersistence({
      profile,
      initial: { days: initial.days, settings: initial.settings },
      onStatus: setPersistenceStatus,
    }),
  )
  const [ready, setReady] = useState(false)
  const [readOnly, setReadOnly] = useState(false)
  const [quickEntry, setQuickEntry] = useState(null)
  const [portionItem, setPortionItem] = useState(null)
  const [undo, setUndo] = useState(null)
  const [showTrendDetail, setShowTrendDetail] = useState(false)
  const [clock, setClock] = useState(() => new Date())
  const season = ukSeason(clock)
  useEffect(() => {
    const refresh = () => setClock(new Date())
    const timer = window.setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const realToday = todayKey()
  const insight = useMemo(
    () => buildWellnessInsight(days, settings, realToday),
    [days, settings, realToday],
  )
  const [restoreSafetyBackup, setRestoreSafetyBackup] = useState(() =>
    loadRestoreSafetyBackup(profile),
  )
  const phone = usePhone()
  const [journalPage, setJournalPage] = useState('')
  const [activeTab, setActiveTab] = useState('dashboard')
  const journalExtra =
    phone &&
    activeTab === 'today' &&
    ['notes', 'pantry', 'summary'].includes(journalPage)
  const [trendPage, setTrendPage] = useState('daily')

  useEffect(() => {
    if (phone) window.scrollTo(0, 0)
  }, [activeTab, phone, journalPage])
  const [draft, setDraft] = useState('')
  const [editingEvent, setEditingEvent] = useState(null)
  const [parserError, setParserError] = useState('')
  const [toast, setToast] = useState(
    initial.archivedDates.length
      ? `${initial.archivedDates.length} past day archived.`
      : '',
  )
  const [templatePreview, setTemplatePreview] = useState(null)
  const [reportPreview, setReportPreview] = useState(null)
  const [backupPreview, setBackupPreview] = useState(null)
  const [flyNonce, setFlyNonce] = useState(0)
  const [presetDraft, setPresetDraft] = useState('')
  const [bodyPickerMode, setBodyPickerMode] = useState(null)
  const [selectedDate, setSelectedDate] = useState(todayKey)
  const [duplicateDraft, setDuplicateDraft] = useState(null)
  const [foodEntryOpen, setFoodEntryOpen] = useState(false)
  const [reportCopied, setReportCopied] = useState(false)
  const [attentionTarget, setAttentionTarget] = useState(null)
  const [updatedMetric, setUpdatedMetric] = useState(null)
  const [templateFeedback, setTemplateFeedback] = useState('')
  const templatePreviewRef = useRef(null)
  const reportPreviewRef = useRef(null)
  const nutrients = useMemo(() => getNutrients(settings), [settings])
  const exerciseNames = useMemo(() => collectExerciseNames(days), [days])
  const currentDate = selectedDate
  const isViewingToday = currentDate === realToday
  const canGoForward = currentDate < realToday
  const currentMonth = getMonthKey(currentDate)

  useEffect(() => {
    let active = true
    persistence
      .load()
      .then((loaded) => {
        if (!active) return
        setDays(loaded.days)
        setSettings(loaded.settings)
        setReadOnly(Boolean(loaded.readOnly))
        setReady(true)
      })
      .catch((error) => {
        if (active) {
          setReadOnly(true)
          setReady(true)
          setPersistenceStatus({
            phase: 'error',
            local: false,
            pool: false,
            message: error.message,
          })
        }
      })
    return () => {
      active = false
      persistence.close()
    }
  }, [persistence])

  useEffect(() => {
    if (!ready || readOnly) return undefined
    persistence.save({ days, settings })
    return undefined
  }, [days, settings, ready, readOnly, persistence])

  useEffect(() => {
    const warnWhileUnsaved = (event) => {
      if (
        persistence.status().phase === 'saving' ||
        (!persistence.status().local && ready)
      ) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warnWhileUnsaved)
    return () => window.removeEventListener('beforeunload', warnWhileUnsaved)
  }, [persistence, ready])

  useEffect(() => {
    if (!undo) return undefined
    const timeout = setTimeout(() => setUndo(null), 12000)
    return () => clearTimeout(timeout)
  }, [undo])

  useEffect(() => {
    if (!toast) return undefined
    const timeout = setTimeout(() => setToast(''), undo ? 12000 : 4500)
    return () => clearTimeout(timeout)
  }, [toast, undo])

  useEffect(() => {
    if (!attentionTarget) return undefined
    const timeout = setTimeout(() => setAttentionTarget(null), 1800)
    return () => clearTimeout(timeout)
  }, [attentionTarget])

  useEffect(() => {
    if (!updatedMetric) return undefined
    const timeout = setTimeout(() => setUpdatedMetric(null), 1300)
    return () => clearTimeout(timeout)
  }, [updatedMetric])

  useEffect(() => {
    if (!reportPreview || !reportPreviewRef.current) return
    setReportCopied(false)
    reportPreviewRef.current.focus()
    reportPreviewRef.current.select()
  }, [reportPreview])

  const today = useMemo(
    () => ensureDay(days, currentDate, settings),
    [currentDate, days, settings],
  )
  const backupSummary = useMemo(
    () => createBackupSummary(days, settings),
    [days, settings],
  )
  const restoreSafetySummary = useMemo(
    () =>
      restoreSafetyBackup
        ? createBackupSummary(
            restoreSafetyBackup.days,
            restoreSafetyBackup.settings,
          )
        : null,
    [restoreSafetyBackup],
  )
  const todayTotals = useMemo(
    () => getDayTotals(today, nutrients),
    [nutrients, today],
  )
  const week = useMemo(
    () => getWeekSummary(days, settings, currentDate),
    [currentDate, days, settings],
  )
  const dashboardDay = useMemo(
    () => ensureDay(days, realToday, settings),
    [days, realToday, settings],
  )
  const dashboardTotals = useMemo(
    () => getDayTotals(dashboardDay, nutrients),
    [dashboardDay, nutrients],
  )

  const selectDate = (dateKey) => {
    setSelectedDate(dateKey)
    setBodyPickerMode(null)
    setTemplatePreview(null)
    setTemplateFeedback('')
    setParserError('')
    setFoodEntryOpen(false)
  }

  const goToPreviousDay = () => {
    selectDate(addDays(currentDate, -1))
  }

  const goToNextDay = () => {
    const nextDate = addDays(currentDate, 1)
    selectDate(nextDate > todayKey() ? todayKey() : nextDate)
  }

  const goToToday = () => {
    selectDate(todayKey())
  }

  const updateDay = (date, updater) => {
    setUndo(null)
    setDays((previous) => {
      const existing = ensureDay(previous, date, settings)
      const updated = updater(existing)
      return {
        ...previous,
        [date]: {
          ...updated,
          date,
        },
      }
    })
  }

  const updateMovementRecovery = (date, updates) => {
    updateDay(date, (day) => ({
      ...day,
      movementRecovery: {
        ...normaliseMovementRecovery(day.movementRecovery),
        ...updates,
        source: 'manual',
        updatedAt: new Date().toISOString(),
      },
    }))
  }

  const saveBodyComposition = ({ date, notes, values }) => {
    const entry = {
      id: createId(),
      date,
      values,
      notes,
      source: 'manual',
      createdAt: new Date().toISOString(),
    }
    updateDay(date, (day) => ({
      ...day,
      bodyCompositionEntries: [...(day.bodyCompositionEntries ?? []), entry],
    }))
    setToast('Body composition saved.')
  }

  const deleteBodyComposition = (entry) => {
    updateDay(entry.date, (day) => ({
      ...day,
      bodyCompositionEntries: (day.bodyCompositionEntries ?? []).filter(
        (item) => item.id !== entry.id,
      ),
    }))
    setToast('Body-composition entry deleted.')
  }

  const saveHealthCheckpoint = (payload) => {
    const definitions = [...(settings.healthMeasurementDefinitions ?? [])]
    const measurements = payload.measurements.map((measurement) => {
      let definition = definitions.find(
        (item) => item.id === measurement.definitionId,
      )
      if (!definition) {
        const candidateKey = measurementKey(measurement)
        definition = definitions.find(
          (item) => measurementKey(item) === candidateKey,
        )
      }

      const definitionValues = {
        name: measurement.name.trim(),
        unit: measurement.unit.trim(),
        category: measurement.category.trim(),
        direction: measurement.direction || 'none',
        targetMin: optionalNumber(measurement.targetMin),
        targetMax: optionalNumber(measurement.targetMax),
      }

      if (definition) {
        definition = { ...definition, ...definitionValues }
        const index = definitions.findIndex((item) => item.id === definition.id)
        definitions[index] = definition
      } else {
        definition = {
          id: createId(),
          ...definitionValues,
          createdAt: new Date().toISOString(),
        }
        definitions.push(definition)
      }

      return {
        id: createId(),
        definitionId: definition.id,
        ...definitionValues,
        value: Number(measurement.value),
        referenceMin: optionalNumber(measurement.referenceMin),
        referenceMax: optionalNumber(measurement.referenceMax),
        notes: measurement.notes.trim(),
      }
    })
    const checkpoint = {
      id: createId(),
      type: payload.type,
      date: payload.date,
      provider: payload.provider,
      notes: payload.notes,
      measurements,
      source: 'manual',
      createdAt: new Date().toISOString(),
    }

    setSettings((previous) => ({
      ...previous,
      healthMeasurementDefinitions: definitions,
    }))
    updateDay(payload.date, (day) => ({
      ...day,
      healthCheckpoints: [...(day.healthCheckpoints ?? []), checkpoint],
    }))
    setToast(`${payload.type} checkpoint saved.`)
  }

  const deleteHealthCheckpoint = (checkpoint) => {
    updateDay(checkpoint.date, (day) => ({
      ...day,
      healthCheckpoints: (day.healthCheckpoints ?? []).filter(
        (item) => item.id !== checkpoint.id,
      ),
    }))
    setToast('Health checkpoint deleted.')
  }

  const fallbackCopyText = (text) => {
    let eventCopied = false
    const copyHandler = (event) => {
      event.clipboardData?.setData('text/plain', text)
      event.preventDefault()
      eventCopied = true
    }

    document.addEventListener('copy', copyHandler)
    const commandCopied = document.execCommand('copy')
    document.removeEventListener('copy', copyHandler)
    if (commandCopied && eventCopied) {
      return true
    }

    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.top = '-1000px'
    textarea.style.left = '-1000px'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)
    return copied
  }

  const copyText = async (
    text,
    message,
    fallbackMessage = 'Copy is blocked. Select the visible text.',
    options = {},
  ) => {
    let copied = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        copied = true
      }
    } catch {
      copied = false
    }

    if (!copied) {
      try {
        copied = fallbackCopyText(text)
      } catch {
        copied = false
      }
    }

    if (options.toast !== false) {
      setToast(copied ? message : fallbackMessage)
    }
    return copied
  }

  const copyTemplateForDate = (
    eventType,
    date = currentDate,
    message = `${eventType} template copied.`,
    fallbackMessage,
  ) => {
    const dayForTemplate = ensureDay(days, date, settings)
    const weekForTemplate = getWeekSummary(days, settings, date)
    const template = buildTemplatePrompt({
      date,
      time: timeNow(),
      cycleDay: dayForTemplate.cycleDay,
      eventType,
      nutrients,
      weeklyPlants: weekForTemplate.uniquePlants,
      weekLabel: weekForTemplate.label,
    })
    setFoodEntryOpen(true)
    setTemplatePreview({
      title: `${eventType[0].toUpperCase()}${eventType.slice(1)} template`,
      text: template,
    })
    setTemplateFeedback(
      `${eventType[0].toUpperCase()}${eventType.slice(1)} template ready.`,
    )
    copyText(template, message, fallbackMessage, { toast: false }).then(
      (copied) => {
        setTemplateFeedback(
          copied
            ? `${eventType[0].toUpperCase()}${eventType.slice(1)} template copied.`
            : `${eventType[0].toUpperCase()}${eventType.slice(1)} template ready. Use Copy again or Select text if clipboard access is blocked.`,
        )
      },
    )
  }

  const copyTemplate = (eventType) => {
    copyTemplateForDate(eventType, currentDate)
  }

  const openTodayJournal = () => {
    setSelectedDate(realToday)
    setActiveTab('today')
  }

  const addDashboardWater = (amountMl = 250) => {
    const hydrationEvent = {
      id: createId(),
      date: realToday,
      time: timeNow(),
      amountMl,
      createdAt: new Date().toISOString(),
    }
    updateDay(realToday, (day) => ({
      ...day,
      waterMl: Math.max(0, (Number(day.waterMl) || 0) + amountMl),
      observations: { ...day.observations, waterMl: true },
      hydrationEvents: [...(day.hydrationEvents ?? []), hydrationEvent],
    }))
    setUndo({ days, settings, label: `${amountMl} ml water added` })
    setUpdatedMetric('fluids')
    setToast(`${amountMl} ml water noted.`)
  }

  const openTodayBodyNote = () => {
    setJournalPage('body')
    setSelectedDate(realToday)
    setActiveTab('today')
    setBodyPickerMode('menu')
    setAttentionTarget({ id: Date.now(), target: 'body' })
    setToast('Body note ready.')
  }

  const markReportCopied = () => {
    setReportCopied(true)
    window.setTimeout(() => setReportCopied(false), 1400)
  }

  const copyVisibleReport = async () => {
    if (!reportPreview) return
    if (reportPreviewRef.current) {
      reportPreviewRef.current.focus()
      reportPreviewRef.current.select()
      try {
        if (document.execCommand('copy')) {
          setToast(`${reportPreview.title} copied.`)
          markReportCopied()
          return
        }
      } catch {
        // Fall through to the async clipboard attempt below.
      }
    }
    const copied = await copyText(
      reportPreview.text,
      `${reportPreview.title} copied.`,
    )
    if (copied) markReportCopied()
  }

  const downloadVisibleReport = () => {
    if (!reportPreview) return
    const slug = reportPreview.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const extension = reportPreview.format === 'json' ? 'json' : 'txt'
    downloadTextFile(
      `wellfed-${slug}-${currentDate}.${extension}`,
      reportPreview.text,
      extension === 'json' ? 'application/json' : 'text/plain',
    )
    setToast(`${reportPreview.title} downloaded.`)
  }

  const removeEventFromDay = (sourceDays, date, eventId) => {
    const day = sourceDays[date]
    if (!day) return sourceDays
    return {
      ...sourceDays,
      [date]: {
        ...day,
        events: (day.events ?? []).filter((event) => event.id !== eventId),
      },
    }
  }

  const upsertEvent = (event, previousEvent) => {
    setUndo(null)
    setDays((previous) => {
      let next = previousEvent
        ? removeEventFromDay(previous, previousEvent.date, previousEvent.id)
        : previous
      const targetDay = ensureDay(next, event.date, settings)
      const nextEvents = sortEvents([...(targetDay.events ?? []), event])

      next = {
        ...next,
        [event.date]: {
          ...targetDay,
          cycleDay: event.cycleDay || targetDay.cycleDay,
          events: nextEvents,
        },
      }

      return next
    })
  }

  const archiveEventToPantry = (event) => {
    setUndo(null)
    const key = pantryKeyForEvent(event, nutrients)
    const now = new Date().toISOString()

    setSettings((previous) => {
      const pantryItems = Array.isArray(previous.pantryItems)
        ? previous.pantryItems
        : []
      const existingIndex = pantryItems.findIndex((item) =>
        pantryKeyCandidatesForItem(item, nutrients).includes(key),
      )

      if (existingIndex >= 0) {
        const existing = pantryItems[existingIndex]
        const updated = {
          ...existing,
          key,
          sourceEventId: event.id,
          notes: event.notes ?? existing.notes ?? '',
          timesLogged: (Number(existing.timesLogged) || 1) + 1,
          updatedAt: now,
        }
        return {
          ...previous,
          pantryItems: [
            updated,
            ...pantryItems.filter((_, index) => index !== existingIndex),
          ],
        }
      }

      return {
        ...previous,
        pantryItems: [
          pantryItemFromEvent(event, nutrients, now),
          ...pantryItems,
        ],
      }
    })
  }

  const logPantryItem = (
    item,
    multiplier = 1,
    destinationDate = currentDate,
  ) => {
    const now = new Date().toISOString()
    const event = {
      id: createId(),
      type: item.type || 'meal',
      name: item.name,
      date: destinationDate,
      time: timeNow(),
      cycleDay: ensureDay(days, destinationDate, settings).cycleDay,
      plantFoods: [...(item.plantFoods ?? [])],
      plantServings:
        item.plantServings == null
          ? null
          : Number(item.plantServings) * multiplier,
      satietyScore: '',
      caffeineMg:
        item.caffeineMg == null ? null : Number(item.caffeineMg) * multiplier,
      alcoholUnits:
        item.alcoholUnits == null
          ? null
          : Number(item.alcoholUnits) * multiplier,
      nutrients: nutrients.reduce((values, nutrient) => {
        values[nutrient.id] =
          item.nutrients?.[nutrient.id] == null
            ? null
            : Number(item.nutrients[nutrient.id]) * multiplier
        return values
      }, {}),
      quantity: (Number(item.quantity) || 1) * multiplier,
      unit: item.unit ?? 'portion',
      source: item.source ?? 'manual',
      estimateStatus: item.estimateStatus ?? 'unknown',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      notes: item.notes ?? 'Logged from pantry.',
      rawText: '',
      createdAt: now,
      updatedAt: now,
    }

    event.rawText = serializeEventToTemplate(event, nutrients)
    upsertEvent(event)
    archiveEventToPantry(event)
    setFlyNonce(Date.now())
    setSelectedDate(event.date)
    setUndo({ days, settings, label: `${event.name} noted` })
    setToast(`${event.name} logged from pantry.`)
  }

  const removePantryItem = (itemId) => {
    setSettings((previous) => ({
      ...previous,
      pantryItems: (previous.pantryItems ?? []).filter(
        (item) => item.id !== itemId,
      ),
    }))
    setUndo({ days, settings, label: 'Pantry item removed' })
    setToast('Pantry item removed.')
  }

  const logEventFromDraft = () => {
    try {
      const parsed = parseWellFedEvent(draft, nutrients)
      const event = {
        ...parsed,
        ...(editingEvent?.pcosContext
          ? { pcosContext: editingEvent.pcosContext }
          : {}),
        id: editingEvent?.id ?? createId(),
        createdAt: editingEvent?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      upsertEvent(event, editingEvent)
      archiveEventToPantry(event)
      setDraft('')
      setEditingEvent(null)
      setParserError('')
      setFlyNonce(Date.now())
      selectDate(event.date)
      setFoodEntryOpen(true)
      setToast(editingEvent ? 'Event updated.' : 'Event logged.')
    } catch (error) {
      setParserError(error.message)
    }
  }

  const editEvent = (event) => {
    setQuickEntry({
      mode: event.type === 'supplement' ? 'supplement' : 'food',
      item: event,
      date: event.date,
    })
  }

  const deleteEvent = (event) => {
    setDays((previous) => removeEventFromDay(previous, event.date, event.id))
    if (editingEvent?.id === event.id) {
      setEditingEvent(null)
      setDraft('')
      setFoodEntryOpen(false)
    }
    setUndo({ days, settings, label: 'Food note removed' })
    setToast('Food note removed.')
  }

  const openDuplicateEvent = (event) => {
    const date = todayKey()
    setDuplicateDraft({
      date,
      event,
      monthKey: getMonthKey(date),
      time: timeNow(),
    })
  }

  const closeDuplicateEvent = () => {
    setDuplicateDraft(null)
  }

  const updateDuplicateDraft = (updates) => {
    setDuplicateDraft((previous) =>
      previous
        ? {
            ...previous,
            ...updates,
          }
        : previous,
    )
  }

  const duplicateEventToDate = () => {
    if (!duplicateDraft?.event) return

    const now = new Date().toISOString()
    const destinationDay = ensureDay(days, duplicateDraft.date, settings)
    const event = {
      ...duplicateDraft.event,
      id: createId(),
      date: duplicateDraft.date,
      time: duplicateDraft.time,
      cycleDay: destinationDay.cycleDay || '',
      plantFoods: [...(duplicateDraft.event.plantFoods ?? [])],
      nutrients: { ...(duplicateDraft.event.nutrients ?? {}) },
      rawText: '',
      satietyScore: '',
      createdAt: now,
      updatedAt: now,
    }
    delete event.pcosContext

    event.rawText = serializeEventToTemplate(event, nutrients)
    upsertEvent(event)
    archiveEventToPantry(event)
    selectDate(event.date)
    setActiveTab('today')
    setDuplicateDraft(null)
    setToast(`${event.name} duplicated.`)
  }

  const logSupplementPreset = (preset) => {
    const event = {
      id: createId(),
      type: 'supplement',
      name: preset.name,
      date: currentDate,
      time: timeNow(),
      cycleDay: today.cycleDay,
      plantFoods: [],
      plantServings: 0,
      caffeineMg: Number(preset.caffeineMg) || 0,
      alcoholUnits: Number(preset.alcoholUnits) || 0,
      nutrients: preset.nutrients,
      notes: preset.notes ?? 'Logged from supplement preset.',
      rawText: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    event.rawText = serializeEventToTemplate(event, nutrients)
    upsertEvent(event)
    archiveEventToPantry(event)
    setFlyNonce(Date.now())
    setToast(`${preset.name} logged.`)
  }

  const saveSupplementPreset = () => {
    try {
      const parsed = parseWellFedEvent(presetDraft, nutrients)
      if (parsed.type !== 'supplement') {
        throw new Error('Supplement presets must use type: supplement.')
      }
      const preset = {
        id: createId(),
        name: parsed.name,
        caffeineMg: parsed.caffeineMg,
        alcoholUnits: parsed.alcoholUnits,
        nutrients: parsed.nutrients,
        notes: parsed.notes,
        rawText: parsed.rawText,
      }
      setSettings((previous) => ({
        ...previous,
        supplementPresets: [...previous.supplementPresets, preset],
      }))
      setPresetDraft('')
      setToast('Supplement preset saved.')
    } catch (error) {
      setToast('Preset not saved.')
      setParserError(error.message)
    }
  }

  const removeSupplementPreset = (presetId) => {
    setSettings((previous) => ({
      ...previous,
      supplementPresets: previous.supplementPresets.filter(
        (preset) => preset.id !== presetId,
      ),
    }))
    setToast('Supplement preset removed.')
  }

  const updateSettings = (updater) => {
    setSettings((previous) => updater(previous))
  }

  const addCustomNutrient = (draft) => {
    try {
      const nutrient = createCustomNutrient(draft)
      const existing = getNutrients(settings)
      if (
        existing.some(
          (item) =>
            item.id === nutrient.id ||
            item.templateKey === nutrient.templateKey,
        )
      ) {
        setToast('That nutrient already exists.')
        return false
      }

      const target = Number(draft.target) || 0
      setSettings((previous) => ({
        ...previous,
        customNutrients: [...(previous.customNutrients ?? []), nutrient],
        nutrientTargets: {
          ...previous.nutrientTargets,
          [nutrient.id]: target,
        },
      }))
      setToast(`${nutrient.label} added.`)
      return true
    } catch (error) {
      setToast(error.message)
      return false
    }
  }

  const removeCustomNutrient = (nutrientId) => {
    setSettings((previous) => {
      const nextTargets = { ...previous.nutrientTargets }
      delete nextTargets[nutrientId]
      return {
        ...previous,
        customNutrients: (previous.customNutrients ?? []).filter(
          (nutrient) => nutrient.id !== nutrientId,
        ),
        nutrientTargets: nextTargets,
      }
    })
    setToast('Custom nutrient removed.')
  }

  const updateCalorieGoalForDate = (date, value) => {
    const calorieTarget = Number(value) || 0
    updateDay(date, (day) => ({
      ...day,
      calorieTarget,
    }))
  }

  const updateFoodEventTime = (event, time) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return

    updateDay(event.date, (day) => {
      const updatedEvents = (day.events ?? []).map((item) => {
        if (item.id !== event.id) return item
        const updated = {
          ...item,
          time,
          updatedAt: new Date().toISOString(),
        }
        return {
          ...updated,
          rawText: serializeEventToTemplate(updated, nutrients),
        }
      })

      return {
        ...day,
        events: sortEvents(updatedEvents),
      }
    })
    setToast('Food time updated.')
  }

  const updateFoodEventSatiety = (event, value) => {
    const satietyScore = value === '' ? '' : Number(value)
    if (
      satietyScore !== '' &&
      (!Number.isInteger(satietyScore) || satietyScore < 1 || satietyScore > 10)
    ) {
      return
    }

    updateDay(event.date, (day) => {
      const updatedEvents = (day.events ?? []).map((item) => {
        if (item.id !== event.id) return item
        const updated = {
          ...item,
          satietyScore,
          updatedAt: new Date().toISOString(),
        }
        return {
          ...updated,
          rawText: serializeEventToTemplate(updated, nutrients),
        }
      })

      return {
        ...day,
        events: sortEvents(updatedEvents),
      }
    })
    setToast(
      satietyScore === ''
        ? 'Satiation cleared.'
        : `Satiation ${satietyScore}/10 saved.`,
    )
  }

  const updateFoodEventPcosContext = (event, context) => {
    const pcosContext = normalisePcosEventContext(context)
    updateDay(event.date, (day) => ({
      ...day,
      events: sortEvents(
        (day.events ?? []).map((item) =>
          item.id === event.id
            ? {
                ...item,
                pcosContext,
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      ),
    }))
    setToast('PCOS context saved.')
  }

  const logBowelEvent = (details) => {
    const payload =
      typeof details === 'object' && details !== null
        ? details
        : { type: details }
    const mechanics = Object.entries(payload.mechanics ?? {}).reduce(
      (summary, [key, value]) => {
        if (value !== '' && value !== null && value !== undefined) {
          summary[key] = value
        }
        return summary
      },
      {},
    )
    const bowelEvent = {
      id: createId(),
      date: currentDate,
      time: payload.time ?? timeNow(),
      type: Number(payload.type),
      ...(payload.strainScore !== undefined && payload.strainScore !== ''
        ? { strainScore: Number(payload.strainScore) }
        : {}),
      ...(payload.painScore !== undefined && payload.painScore !== ''
        ? { painScore: Number(payload.painScore) }
        : {}),
      ...(payload.emptyingQuality
        ? { emptyingQuality: payload.emptyingQuality }
        : {}),
      ...(payload.toiletTime ? { toiletTime: payload.toiletTime } : {}),
      ...(payload.repeatTrips === 'yes'
        ? { repeatTrips: true }
        : payload.repeatTrips === 'no'
          ? { repeatTrips: false }
          : {}),
      ...(payload.notes?.trim() ? { notes: payload.notes.trim() } : {}),
      ...(Object.keys(mechanics).length ? { mechanics } : {}),
      createdAt: new Date().toISOString(),
    }
    updateDay(currentDate, (day) => ({
      ...day,
      bowelEvents: [...(day.bowelEvents ?? []), bowelEvent].sort((a, b) =>
        a.time.localeCompare(b.time),
      ),
    }))
    setBodyPickerMode(null)
    setUndo({ days, settings, label: 'Stool note added' })
    setToast('Digestion note saved.')
  }

  const updateBowelEventTime = (eventId, time) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return

    updateDay(currentDate, (day) => ({
      ...day,
      bowelEvents: (day.bowelEvents ?? [])
        .map((event) =>
          event.id === eventId
            ? {
                ...event,
                time,
                updatedAt: new Date().toISOString(),
              }
            : event,
        )
        .sort((a, b) => a.time.localeCompare(b.time)),
    }))
    setToast('Body time updated.')
  }

  const deleteBowelEvent = (eventId) => {
    updateDay(currentDate, (day) => ({
      ...day,
      bowelEvents: (day.bowelEvents ?? []).filter(
        (event) => event.id !== eventId,
      ),
    }))
    setUndo({ days, settings, label: 'Stool note removed' })
    setToast('Stool note removed.')
  }

  const logBodyScoreEvent = (kind, score, notes = '') => {
    const cleanNotes = notes.trim()
    const event = {
      id: createId(),
      date: currentDate,
      time: timeNow(),
      kind,
      score,
      notes: cleanNotes,
      createdAt: new Date().toISOString(),
    }
    updateDay(currentDate, (day) => ({
      ...day,
      bodyEvents: [...(day.bodyEvents ?? []), event].sort((a, b) =>
        a.time.localeCompare(b.time),
      ),
    }))
    setBodyPickerMode(null)
    setToast(`${bodyEventKindLabel(kind)} ${score}/10 logged.`)
  }

  const logWorkoutEvent = (payload) => {
    const event = {
      id: createId(),
      date: payload.date,
      time: payload.time,
      kind: 'workout',
      workoutType: payload.workoutType,
      durationMinutes: Number(payload.durationMinutes),
      rpe: Number(payload.rpe),
      notes: payload.notes,
      pilatesSubtype: payload.pilatesSubtype,
      performance: payload.performance,
      source: 'manual',
      createdAt: new Date().toISOString(),
    }
    updateDay(payload.date, (day) => ({
      ...day,
      bodyEvents: [...(day.bodyEvents ?? []), event].sort((a, b) =>
        a.time.localeCompare(b.time),
      ),
    }))
    if (payload.customWorkoutType) {
      setSettings((previous) => ({
        ...previous,
        customWorkoutTypes: [
          ...new Set([
            ...(previous.customWorkoutTypes ?? []),
            payload.customWorkoutType,
          ]),
        ],
      }))
    }
    setSelectedDate(payload.date)
    setBodyPickerMode(null)
    setToast(`${payload.workoutType} workout logged.`)
  }

  const logCravingEvent = (craving) => {
    const label = craving.trim()
    if (!label) return
    const event = {
      id: createId(),
      date: currentDate,
      time: timeNow(),
      kind: 'craving',
      label,
      createdAt: new Date().toISOString(),
    }
    updateDay(currentDate, (day) => ({
      ...day,
      bodyEvents: [...(day.bodyEvents ?? []), event].sort((a, b) =>
        a.time.localeCompare(b.time),
      ),
    }))
    setBodyPickerMode(null)
    setToast(`${label} craving logged.`)
  }

  const logGlp1SymptomEvent = (symptomId, severity) => {
    const symptom = GLP1_SYMPTOMS.find((item) => item.id === symptomId)
    if (!symptom || !GLP1_SEVERITIES.includes(severity)) return
    const event = {
      id: createId(),
      date: currentDate,
      time: timeNow(),
      kind: 'glp1Symptom',
      symptom: symptom.id,
      label: symptom.label,
      severity,
      createdAt: new Date().toISOString(),
    }
    updateDay(currentDate, (day) => ({
      ...day,
      bodyEvents: [...(day.bodyEvents ?? []), event].sort((a, b) =>
        a.time.localeCompare(b.time),
      ),
    }))
    setBodyPickerMode(null)
    setToast(`${symptom.label} (${severity}) logged.`)
  }

  const logPcosContextEvent = ({
    irregularityNote = '',
    notes = '',
    periodActive = '',
    phase = '',
    symptoms = [],
  }) => {
    const event = {
      id: createId(),
      date: currentDate,
      time: timeNow(),
      kind: 'pcosContext',
      periodActive,
      phase,
      symptoms: [...symptoms],
      irregularityNote: irregularityNote.trim(),
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    }
    updateDay(currentDate, (day) => ({
      ...day,
      bodyEvents: [...(day.bodyEvents ?? []), event].sort((a, b) =>
        a.time.localeCompare(b.time),
      ),
    }))
    setBodyPickerMode(null)
    setToast('PCOS context noted.')
  }

  const logGlp1Dose = ({ dose, site }) => {
    const profile = settings.glp1 ?? {}
    const event = {
      id: createId(),
      date: currentDate,
      time: timeNow(),
      medication: profile.medication || 'Wegovy',
      dose: String(dose || profile.dose || '').trim(),
      site: String(site || '').trim(),
      createdAt: new Date().toISOString(),
    }
    updateDay(currentDate, (day) => ({
      ...day,
      glp1Doses: sortDoses([...(day.glp1Doses ?? []), event]),
    }))
    setToast(`${event.medication} dose logged.`)
  }

  const updateGlp1DoseTime = (eventId, time) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return

    updateDay(currentDate, (day) => ({
      ...day,
      glp1Doses: sortDoses(
        (day.glp1Doses ?? []).map((event) =>
          event.id === eventId
            ? {
                ...event,
                time,
                updatedAt: new Date().toISOString(),
              }
            : event,
        ),
      ),
    }))
    setToast('Dose time updated.')
  }

  const deleteGlp1Dose = (eventId) => {
    updateDay(currentDate, (day) => ({
      ...day,
      glp1Doses: (day.glp1Doses ?? []).filter((event) => event.id !== eventId),
    }))
    setToast('Dose log removed.')
  }

  const updateBodyEventTime = (eventId, time) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return

    updateDay(currentDate, (day) => ({
      ...day,
      bodyEvents: (day.bodyEvents ?? [])
        .map((event) =>
          event.id === eventId
            ? {
                ...event,
                time,
                updatedAt: new Date().toISOString(),
              }
            : event,
        )
        .sort((a, b) => a.time.localeCompare(b.time)),
    }))
    setToast('Body event time updated.')
  }

  const deleteBodyEvent = (eventId) => {
    updateDay(currentDate, (day) => ({
      ...day,
      bodyEvents: (day.bodyEvents ?? []).filter(
        (event) => event.id !== eventId,
      ),
    }))
    setToast('Body event deleted.')
  }

  const copyReport = (type) => {
    const reportLabels = {
      daily: 'Daily report',
      weekly: 'Weekly report',
      monthly: 'Monthly report',
    }
    let text = ''

    if (type === 'daily') {
      text = buildDailyReport(today, settings, days)
    }
    if (type === 'weekly') {
      text = buildWeeklyReport(days, settings, currentDate)
    }
    if (type === 'monthly') {
      text = buildMonthlyReport(days, settings, currentMonth)
    }
    if (!text) return

    const title = reportLabels[type] ?? 'Report'
    setReportPreview({
      generatedAt: new Date().toISOString(),
      text,
      title,
      type,
    })
    copyText(text, `${title} copied.`).then((copied) => {
      if (copied) markReportCopied()
    })
  }

  const createBackupPayload = () => ({
    filename: `wellfed-backup-${currentDate}.json`,
    generatedAt: new Date().toISOString(),
    text: JSON.stringify(exportBackup(days, settings), null, 2),
  })

  const ensureBackupPreview = () => {
    const payload = backupPreview ?? createBackupPayload()
    setBackupPreview(payload)
    return payload
  }

  const exportJson = () => {
    const payload = createBackupPayload()
    setBackupPreview(payload)
    downloadTextFile(
      payload.filename,
      payload.text,
      'application/json;charset=utf-8',
    )
    setToast('Backup prepared. If no file appears, use Copy or Share.')
  }

  const copyBackupJson = () => {
    const payload = ensureBackupPreview()
    copyText(
      payload.text,
      'Backup copied.',
      'Copy is blocked. The backup text is visible below.',
    )
  }

  const shareBackupJson = async () => {
    const payload = ensureBackupPreview()

    if (!navigator.share) {
      setToast('Share is not available here. Use Copy backup text.')
      return
    }

    try {
      const backupFile =
        typeof File !== 'undefined'
          ? new File([payload.text], payload.filename, {
              type: 'application/json',
            })
          : null

      if (backupFile && navigator.canShare?.({ files: [backupFile] })) {
        await navigator.share({
          files: [backupFile],
          title: 'WellFed backup',
        })
      } else {
        await navigator.share({
          text: payload.text,
          title: 'WellFed backup',
        })
      }

      setToast('Backup shared.')
    } catch (error) {
      if (error?.name !== 'AbortError') {
        setToast('Share was blocked. Use Copy backup text.')
      }
    }
  }

  const exportCsv = () => {
    downloadTextFile(
      `wellfed-export-${currentDate}.csv`,
      buildCsvExport(days, settings),
      'text/csv',
    )
  }

  const restoreBackupObject = async (
    incomingBackup,
    successMessage = 'Backup restored. Undo copy saved.',
  ) => {
    try {
      const backup = normalizeBackup(incomingBackup)
      const importedSettings = backup.settings.pantryBackfilledAt
        ? backup.settings
        : {
            ...backfillPantryFromDays(backup.settings, backup.days),
            pantryBackfilledAt: new Date().toISOString(),
          }
      const safetyBackup = exportBackup(days, settings)
      try {
        saveRestoreSafetyBackup(safetyBackup, profile)
      } catch {
        /* Transactional recovery also retains the previous bytes. */
      }
      await persistence.recover({
        days: backup.days,
        settings: importedSettings,
      })
      setReadOnly(false)
      setReady(true)
      setRestoreSafetyBackup(safetyBackup)
      setSettings(importedSettings)
      setDays(backup.days)
      setToast(successMessage)
      return true
    } catch (error) {
      setToast(error.message)
      return false
    }
  }

  const importBackupText = (text) => {
    if (!text.trim()) {
      setToast('Paste backup text first.')
      return false
    }

    try {
      return restoreBackupObject(JSON.parse(text))
    } catch (error) {
      setToast(error.message)
      return false
    }
  }

  const importJson = async (file) => {
    if (!file) return
    try {
      const text = await file.text()
      await importBackupText(text)
    } catch {
      setToast('Could not read that backup file.')
    }
  }

  const undoLastRestore = async () => {
    const savedBackup = loadRestoreSafetyBackup(profile)
    if (!savedBackup) {
      setToast('No restore undo copy found.')
      setRestoreSafetyBackup(null)
      return
    }

    try {
      const backup = normalizeBackup(savedBackup)
      await persistence.recover(backup)
      setReadOnly(false)
      setSettings(backup.settings)
      setDays(backup.days)
      clearRestoreSafetyBackup(profile)
      setRestoreSafetyBackup(null)
      setToast('Restore undone.')
    } catch (error) {
      setToast(error.message)
    }
  }

  const removeRecord = (entry) => {
    if (entry.category === 'food') return deleteEvent(entry)
    const key =
      entry.category === 'water'
        ? 'hydrationEvents'
        : entry.category === 'stool'
          ? 'bowelEvents'
          : 'bodyEvents'
    updateDay(entry.date || realToday, (day) => ({
      ...day,
      [key]: (day[key] ?? []).filter((item) => item.id !== entry.id),
      ...(key === 'hydrationEvents'
        ? {
            waterMl: Math.max(
              0,
              (Number(day.waterMl) || 0) - Number(entry.amountMl || 0),
            ),
          }
        : {}),
    }))
    setUndo({ days, settings, label: 'Note removed' })
    setToast('Note removed. You can undo this.')
  }
  const downloadRecovery = async () => {
    const archive = await persistence.recoveryArchive()
    const previous = await persistence.recoveryBackup()
    if (!archive && !previous) {
      setToast('No earlier recovery copy is stored.')
      return
    }
    downloadTextFile(
      `wellfed-recovery-${realToday}.json`,
      JSON.stringify({ app: 'WellFedRecovery', archive, previous }, null, 2),
      'application/json',
    )
  }
  const openQuick = (mode, item = null, pantryOnly = false) => {
    if (!ready || readOnly || persistenceStatus.phase === 'conflict') return
    setSelectedDate(realToday)
    setQuickEntry({ mode, item, pantryOnly, date: realToday })
  }
  const saveQuickFood = (event, options) => {
    if (!options.pantryOnly) upsertEvent(event, options.previousEvent)
    if (options.pantryOnly) {
      const saved = {
        ...pantryItemFromEvent(event, nutrients),
        timesLogged: 0,
        favourite: true,
        sourceEventId: null,
      }
      setSettings((previous) => ({
        ...previous,
        pantryItems: [
          saved,
          ...(previous.pantryItems ?? []).filter(
            (item) => item.key !== saved.key,
          ),
        ],
      }))
    } else archiveEventToPantry(event)
    setUndo({
      days,
      settings,
      label: options.pantryOnly
        ? 'Regular saved'
        : options.previousEvent
          ? 'Food note updated'
          : 'Food note added',
    })
    setToast(
      options.pantryOnly
        ? 'Saved for another day.'
        : options.previousEvent
          ? 'Your note is updated.'
          : 'Nourishment noted.',
    )
  }
  const saveCheckIn = (payload) => {
    const entry = {
      ...payload,
      id: createId(),
      kind: 'wellbeing',
      date: realToday,
      createdAt: new Date().toISOString(),
      source: 'manual',
    }
    updateDay(realToday, (day) => ({
      ...day,
      bodyEvents: [...(day.bodyEvents ?? []), entry],
    }))
    setUndo({ days, settings, label: 'Check-in added' })
    setToast('A moment for you, noted.')
  }
  const toggleFavourite = (id) => {
    setUndo(null)
    setSettings((previous) => ({
      ...previous,
      pantryItems: (previous.pantryItems ?? []).map((item) =>
        item.id === id ? { ...item, favourite: !item.favourite } : item,
      ),
    }))
  }
  const exportAnalysis = () => {
    const text = JSON.stringify(
      buildAnalysisBundle(days, settings, { endDate: realToday }),
      null,
      2,
    )
    setReportPreview({
      title: 'Analysis bundle',
      text,
      format: 'json',
      generatedAt: new Date().toISOString(),
    })
    downloadTextFile(
      `wellfed-analysis-${realToday}.json`,
      text,
      'application/json',
    )
    setToast('Analysis bundle ready. You can also copy the visible text.')
  }
  const resolveCopies = async (choice) => {
    try {
      const selected = await persistence[choice]()
      setDays(selected.days)
      setSettings(selected.settings)
      setReadOnly(false)
    } catch (error) {
      setToast(error.message)
    }
  }

  return (
    <div className="app-shell" data-season={season}>
      <header className="app-header">
        <a
          className="brand-lockup"
          href="#today"
          onClick={(event) => {
            event.preventDefault()
            setActiveTab('dashboard')
          }}
          aria-label="WellFed home"
        >
          <DayMark />
          <div>
            <h1>WellFed</h1>
            <p>A daily fieldbook for feeling well</p>
          </div>
        </a>
        <nav className="tab-nav" aria-label="WellFed sections">
          {TABS.map((tab) => (
            <button
              className={
                activeTab === tab.id ||
                (tab.id === 'week' && activeTab === 'month') ||
                (tab.id === 'settings' && activeTab === 'health')
                  ? 'active'
                  : ''
              }
              aria-current={
                activeTab === tab.id ||
                (tab.id === 'week' && activeTab === 'month') ||
                (tab.id === 'settings' && activeTab === 'health')
                  ? 'page'
                  : undefined
              }
              key={tab.id}
              onClick={() => {
                setUndo(null)
                if (phone) {
                  window.scrollTo(0, 0)
                  setTrendPage('daily')
                  setShowTrendDetail(false)
                }
                setJournalPage('')
                setBodyPickerMode(null)
                if (tab.id === 'today') setSelectedDate(realToday)
                setActiveTab(tab.id)
              }}
            >
              <Art
                name={
                  {
                    dashboard: 'sunrise',
                    today: 'journal',
                    week: 'growth',
                    pantry: 'pantry',
                    settings: 'tools',
                  }[tab.id]
                }
              />
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="profile-area">
          <ProfilePicker
            disabled={!ready || persistenceStatus.phase === 'saving'}
          />
          <span
            className={`save-indicator ${persistenceStatus.phase}`}
            role="status"
          >
            <span aria-hidden="true" />
            {persistenceStatus.phase === 'loading'
              ? 'Opening…'
              : persistenceStatus.phase === 'saving'
                ? 'Saving…'
                : persistenceStatus.phase === 'conflict'
                  ? 'Copies need a look'
                  : persistenceStatus.phase === 'error'
                    ? 'Not saved'
                    : persistenceStatus.pool
                      ? 'Saved · private pool'
                      : 'Saved on this device'}
          </span>
        </div>
      </header>
      <a className="skip-link" href="#main-content">
        Skip to your fieldbook
      </a>
      {toast && (
        <div className="toast" role="status">
          {toast}
          {undo && (
            <button
              onClick={() => {
                setDays(undo.days)
                setSettings(undo.settings)
                setUndo(null)
                setToast('Undone. Your earlier notes are back.')
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
      {quickEntry && (
        <QuickEntry
          key={`${quickEntry.mode}-${quickEntry.item?.id ?? 'new'}`}
          {...quickEntry}
          nutrients={nutrients}
          onClose={() => setQuickEntry(null)}
          onSaveFood={saveQuickFood}
          onSaveWater={addDashboardWater}
          onSaveStool={logBowelEvent}
          onSaveCheckIn={saveCheckIn}
        />
      )}
      {portionItem && (
        <PortionDialog
          item={portionItem}
          onClose={() => setPortionItem(null)}
          onSave={(amount) => {
            logPantryItem(portionItem, amount, realToday)
            setPortionItem(null)
          }}
        />
      )}
      {(!ready ||
        readOnly ||
        ['error', 'conflict'].includes(persistenceStatus.phase)) && (
        <section className="storage-notice" role="alert">
          <h2>
            {!ready
              ? 'Opening your fieldbook…'
              : persistenceStatus.phase === 'conflict'
                ? 'Two copies need your attention'
                : 'Your notes need a safe place'}
          </h2>
          <p>{persistenceStatus.message}</p>
          {ready && (
            <div className="button-row">
              <button onClick={exportJson}>Export recovery copy</button>
              <label className="file-button">
                Restore a valid backup
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(event) => {
                    importJson(event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
              </label>
              <button onClick={downloadRecovery}>
                Export preserved storage
              </button>
              {persistenceStatus.phase === 'conflict' && (
                <>
                  <button onClick={() => resolveCopies('usePoolVersion')}>
                    Use private pool copy
                  </button>
                  <button onClick={() => resolveCopies('keepBrowserVersion')}>
                    Keep this browser copy
                  </button>
                </>
              )}
              <button onClick={() => window.location.reload()}>
                Reload saved notes
              </button>
            </div>
          )}
        </section>
      )}
      {duplicateDraft && (
        <DuplicateEventModal
          draft={duplicateDraft}
          onClose={closeDuplicateEvent}
          onDuplicate={duplicateEventToDate}
          updateDraft={updateDuplicateDraft}
        />
      )}

      <main
        id="main-content"
        inert={!ready || readOnly || persistenceStatus.phase === 'conflict'}
      >
        {reportPreview && (
          <section className="report-preview-panel wide-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Report ready</p>
                <h2>{reportPreview.title}</h2>
                {reportPreview.generatedAt && (
                  <p className="quiet">
                    Generated {formatShortTimestamp(reportPreview.generatedAt)}.
                    Ready for your nutrition chat.
                  </p>
                )}
              </div>
              <div className="button-row">
                <button onClick={copyVisibleReport} type="button">
                  {reportCopied ? 'Copied' : 'Copy report'}
                </button>
                <button onClick={downloadVisibleReport} type="button">
                  Download {reportPreview.format === 'json' ? '.json' : '.txt'}
                </button>
                <button onClick={() => setReportPreview(null)} type="button">
                  Hide
                </button>
              </div>
            </div>
            <textarea
              aria-label={reportPreview.title}
              onFocus={(event) => event.target.select()}
              readOnly
              ref={reportPreviewRef}
              value={reportPreview.text}
            />
          </section>
        )}
        {phone && activeTab === 'today' && (
          <JournalMenu
            page={journalPage}
            change={(key) => {
              setJournalPage(key)
              setBodyPickerMode(null)
              if (key === 'import') setFoodEntryOpen(true)
            }}
            today={today}
            todayKey={realToday}
            selectDate={selectDate}
            prev={goToPreviousDay}
            next={goToNextDay}
            log={openQuick}
            onComplete={() =>
              updateDay(currentDate, (d) => ({
                ...d,
                completeness:
                  d.completeness === 'complete' ? 'partial' : 'complete',
              }))
            }
          />
        )}
        {(activeTab === 'dashboard' || journalExtra) && (
          <WellnessHome
            journalPage={journalExtra ? journalPage : null}
            season={season}
            hour={clock.getHours() + clock.getMinutes() / 60}
            day={dashboardDay}
            energyPlan={energyTargetForDay(dashboardDay, settings)}
            onPeriod={(date, period) => {
              updateDay(date, (day) => ({ ...day, period }))
              setUndo({ days, settings, label: 'Period note changed' })
              setToast(period ? 'Period noted.' : 'Period note cleared.')
            }}
            onPatterns={() => {
              setShowTrendDetail(false)
              setTrendPage('cycle')
              setActiveTab('week')
              requestAnimationFrame(() =>
                document.getElementById('cycle-patterns')?.focus(),
              )
            }}
            days={days}
            totals={dashboardTotals}
            settings={settings}
            pantryItems={settings.pantryItems ?? []}
            insight={insight}
            week={getWeekSummary(days, settings, realToday)}
            onLog={openQuick}
            onWater={addDashboardWater}
            onRepeat={(item) => logPantryItem(item, 1, realToday)}
            onAdjust={setPortionItem}
            onJournal={
              phone ? () => setJournalPage('timeline') : openTodayJournal
            }
            onEdit={editEvent}
            onDelete={deleteEvent}
            onRemoveRecord={removeRecord}
            onFavourite={toggleFavourite}
            onComplete={() => {
              updateDay(realToday, (day) => ({
                ...day,
                completeness:
                  day.completeness === 'complete' ? 'partial' : 'complete',
              }))
              setToast('Day coverage updated.')
            }}
          />
        )}
        {!phone && activeTab === 'today' && (
          <div className="journal-title">
            <button
              className="text-button"
              onClick={() => setActiveTab('dashboard')}
            >
              ← Home
            </button>
            <h2>
              <Art name="journal" />
              Your full journal
            </h2>
            <div className="button-row">
              <button
                className="primary-action"
                onClick={() => openQuick('food')}
              >
                Log food +
              </button>
              <button onClick={() => openQuick('stool')}>Stool note</button>
              <button onClick={() => openQuick('checkin')}>How I feel</button>
            </div>
          </div>
        )}
        {activeTab === 'today' &&
          (!phone || (journalPage && !journalExtra)) && (
            <TodayView
              goBody={() => setJournalPage('body')}
              page={phone ? journalPage : null}
              back={() => setJournalPage('')}
              attentionTarget={attentionTarget}
              copyReport={copyReport}
              copyTemplate={copyTemplate}
              canGoForward={canGoForward}
              days={days}
              deleteEvent={deleteEvent}
              deleteBowelEvent={deleteBowelEvent}
              deleteBodyEvent={deleteBodyEvent}
              deleteGlp1Dose={deleteGlp1Dose}
              draft={draft}
              editEvent={editEvent}
              editingEvent={editingEvent}
              exerciseNames={exerciseNames}
              foodEntryOpen={foodEntryOpen}
              flyNonce={flyNonce}
              goToNextDay={goToNextDay}
              goToPreviousDay={goToPreviousDay}
              goToToday={goToToday}
              bodyPickerMode={bodyPickerMode}
              isViewingToday={isViewingToday}
              logBowelEvent={logBowelEvent}
              logBodyScoreEvent={logBodyScoreEvent}
              logCravingEvent={logCravingEvent}
              logEventFromDraft={logEventFromDraft}
              logGlp1Dose={logGlp1Dose}
              logGlp1SymptomEvent={logGlp1SymptomEvent}
              logPcosContextEvent={logPcosContextEvent}
              logWorkoutEvent={logWorkoutEvent}
              logPantryItem={logPantryItem}
              logSupplementPreset={logSupplementPreset}
              openDuplicateEvent={openDuplicateEvent}
              pantryItems={settings.pantryItems ?? []}
              parserError={parserError}
              setDraft={setDraft}
              setEditingEvent={setEditingEvent}
              setFoodEntryOpen={setFoodEntryOpen}
              setParserError={setParserError}
              settings={settings}
              nutrients={nutrients}
              selectVisibleTemplate={() => {
                if (!templatePreviewRef.current) return
                templatePreviewRef.current.focus()
                templatePreviewRef.current.select()
                setTemplateFeedback('Template text selected.')
              }}
              templateFeedback={templateFeedback}
              templatePreview={templatePreview}
              templatePreviewRef={templatePreviewRef}
              today={today}
              todayTotals={todayTotals}
              updateCalorieGoalForDate={updateCalorieGoalForDate}
              updateDay={updateDay}
              updateFoodEventTime={updateFoodEventTime}
              updateFoodEventSatiety={updateFoodEventSatiety}
              updateFoodEventPcosContext={updateFoodEventPcosContext}
              updateBowelEventTime={updateBowelEventTime}
              updateBodyEventTime={updateBodyEventTime}
              updateGlp1DoseTime={updateGlp1DoseTime}
              updateMovementRecovery={updateMovementRecovery}
              week={week}
              setBodyPickerMode={setBodyPickerMode}
              clearTemplatePreview={() => {
                setTemplatePreview(null)
                setTemplateFeedback('')
              }}
              copyVisibleTemplate={() => {
                if (!templatePreview) return
                copyText(
                  templatePreview.text,
                  'Template copied again.',
                  'Copy is blocked. Use Select text, then copy manually.',
                  { toast: false },
                ).then((copied) => {
                  setTemplateFeedback(
                    copied
                      ? 'Template copied.'
                      : 'Copy is blocked. Use Select text, then copy manually.',
                  )
                })
              }}
            />
          )}
        {(activeTab === 'week' || activeTab === 'month') && (
          <>
            {phone && (
              <PhoneSections
                label="Trend views"
                items={[
                  ['daily', 'Daily', 'growth'],
                  ['cycle', 'Cycle', 'moon4'],
                  ['week', 'Week', 'journal'],
                  ['month', 'Month', 'clock'],
                ]}
                value={
                  activeTab === 'month'
                    ? 'month'
                    : showTrendDetail
                      ? 'week'
                      : trendPage
                }
                onChange={(page) => {
                  setTrendPage(page)
                  setActiveTab(page === 'month' ? 'month' : 'week')
                  setShowTrendDetail(page === 'week')
                }}
              />
            )}
            {(!phone || (activeTab !== 'month' && !showTrendDetail)) && (
              <TrendsOverview
                phonePage={phone ? trendPage : null}
                settings={settings}
                days={days}
                date={realToday}
                insight={insight}
                onExport={exportAnalysis}
              />
            )}
            {!phone && (
              <div className="detail-navigation">
                <button
                  aria-expanded={showTrendDetail}
                  onClick={() => {
                    setActiveTab('week')
                    setShowTrendDetail(!showTrendDetail)
                  }}
                >
                  {showTrendDetail ? 'Hide' : 'Show'} detailed nutrition &
                  movement
                </button>
                <button
                  onClick={() =>
                    setActiveTab(activeTab === 'month' ? 'week' : 'month')
                  }
                >
                  {activeTab === 'month' ? 'Weekly detail' : 'Monthly detail'}
                </button>
              </div>
            )}
          </>
        )}
        {activeTab === 'week' && showTrendDetail && (
          <WeekView
            copyReport={copyReport}
            currentDate={currentDate}
            days={days}
            settings={settings}
            updateCalorieGoalForDate={updateCalorieGoalForDate}
          />
        )}
        {activeTab === 'month' && (
          <MonthView
            copyReport={copyReport}
            currentMonth={currentMonth}
            days={days}
            settings={settings}
          />
        )}
        {activeTab === 'health' && (
          <HealthView
            onBack={() => setActiveTab('settings')}
            days={days}
            measurementDefinitions={settings.healthMeasurementDefinitions ?? []}
            onDeleteBodyComposition={deleteBodyComposition}
            onDeleteCheckpoint={deleteHealthCheckpoint}
            onSaveBodyComposition={saveBodyComposition}
            onSaveCheckpoint={saveHealthCheckpoint}
          />
        )}
        {activeTab === 'pantry' && (
          <PantryView
            onAdd={() => openQuick('food', null, true)}
            onAdjust={setPortionItem}
            onFavourite={toggleFavourite}
            logPantryItem={logPantryItem}
            nutrients={nutrients}
            pantryItems={settings.pantryItems ?? []}
            removePantryItem={removePantryItem}
          />
        )}
        {activeTab === 'settings' && (
          <section className="more-intro">
            <p className="eyebrow">Make it yours</p>
            <h2>{phone ? 'Tools & settings' : 'A fieldbook that fits you.'}</h2>
            <p>Keep the notes you find helpful. Leave the rest.</p>
            <div className="button-row">
              <button onClick={() => setActiveTab('health')}>
                <Art name="health" />
                {phone
                  ? 'Health records'
                  : 'Measurements & health checkpoints ↗'}
              </button>
              <button onClick={openTodayBodyNote}>
                <Art name="boots" />
                {phone ? 'Movement & body' : 'Movement & body notes ↗'}
              </button>
            </div>
            <StoragePanel phone={phone}>
              <h3>
                <Art name="backup" />
                Your notes, in safe keeping
              </h3>
              <p>{persistenceStatus.message}</p>
              <p>
                {import.meta.env.DEV && profile === 'original'
                  ? 'Your browser journal is copied to a private pool on this computer. It stays here; no AI service receives it automatically.'
                  : 'Your journal is saved on this device. Export a backup to keep another copy.'}
              </p>
              <div className="button-row">
                <button onClick={exportAnalysis}>
                  Download analysis bundle
                </button>
                <button onClick={exportJson}>Download full backup</button>
                <button onClick={downloadRecovery}>
                  Earlier recovery copies
                </button>
              </div>
            </StoragePanel>
          </section>
        )}
        {activeTab === 'settings' && (
          <SettingsView
            backupPreview={backupPreview}
            backupSummary={backupSummary}
            clearBackupPreview={() => setBackupPreview(null)}
            copyBackupJson={copyBackupJson}
            copyTemplate={copyTemplate}
            exportCsv={exportCsv}
            exportJson={exportJson}
            importBackupText={importBackupText}
            importJson={importJson}
            addCustomNutrient={addCustomNutrient}
            nutrients={nutrients}
            parserError={parserError}
            presetDraft={presetDraft}
            removeSupplementPreset={removeSupplementPreset}
            removeCustomNutrient={removeCustomNutrient}
            saveSupplementPreset={saveSupplementPreset}
            setParserError={setParserError}
            setPresetDraft={setPresetDraft}
            settings={settings}
            restoreSafetyBackup={restoreSafetyBackup}
            restoreSafetySummary={restoreSafetySummary}
            shareBackupJson={shareBackupJson}
            undoLastRestore={undoLastRestore}
            updateSettings={updateSettings}
          />
        )}
      </main>
    </div>
  )
}

function CalorieStreamBar({ totals = {} }) {
  const trueTotal = Number(totals.caloriesKcal ?? totals.total) || 0
  const streamValues = CALORIE_STREAMS.map((stream) => ({
    ...stream,
    value: Number(totals[stream.id]) || 0,
  }))
  const streamTotal = streamValues.reduce(
    (sum, stream) => sum + stream.value,
    0,
  )
  const denominator = Math.max(trueTotal, streamTotal, 1)

  return (
    <div className="calorie-stream-bar" aria-label="Calorie stream breakdown">
      <div className="calorie-stream-track">
        {streamValues.map((stream) => (
          <span
            className={`calorie-stream-segment ${stream.id}`}
            key={stream.id}
            style={{ width: `${(stream.value / denominator) * 100}%` }}
            title={`${stream.label}: ${formatAmount(stream.value)} kcal`}
          />
        ))}
      </div>
      <div className="calorie-stream-legend">
        {streamValues.map((stream) => (
          <span key={stream.id}>
            {stream.shortLabel} {formatAmount(stream.value)} kcal
          </span>
        ))}
      </div>
    </div>
  )
}

function TodayView({
  page,
  back,
  goBody,
  attentionTarget,
  copyReport,
  copyTemplate,
  copyVisibleTemplate,
  clearTemplatePreview,
  bodyPickerMode,
  canGoForward,
  days,
  deleteEvent,
  deleteBowelEvent,
  deleteBodyEvent,
  deleteGlp1Dose,
  draft,
  editEvent,
  editingEvent,
  exerciseNames,
  foodEntryOpen,
  flyNonce,
  goToNextDay,
  goToPreviousDay,
  goToToday,
  isViewingToday,
  logBowelEvent,
  logBodyScoreEvent,
  logCravingEvent,
  logEventFromDraft,
  logGlp1Dose,
  logGlp1SymptomEvent,
  logPcosContextEvent,
  logWorkoutEvent,
  logPantryItem,
  logSupplementPreset,
  nutrients,
  openDuplicateEvent,
  pantryItems,
  parserError,
  selectVisibleTemplate,
  setDraft,
  setEditingEvent,
  setFoodEntryOpen,
  setParserError,
  settings,
  templateFeedback,
  templatePreview,
  templatePreviewRef,
  today,
  todayTotals,
  updateCalorieGoalForDate,
  updateDay,
  updateFoodEventTime,
  updateFoodEventSatiety,
  updateFoodEventPcosContext,
  updateBowelEventTime,
  updateBodyEventTime,
  updateGlp1DoseTime,
  updateMovementRecovery,
  week,
  setBodyPickerMode,
}) {
  const proteinTarget = settings.nutrientTargets.proteinG
  const fibreTarget = settings.nutrientTargets.fibreG
  const calorieTarget = energyTargetForDay(today, settings)
  const caloriesConsumed = Number(todayTotals.caloriesConsumed) || 0
  const waterPercent = percentOf(todayTotals.waterMl, settings.waterTargetMl)
  const weekRemaining = Number(week.caloriesRemaining) || 0
  const weekBankLabel =
    weekRemaining >= 0
      ? `${formatAmount(weekRemaining)} kcal room in plan`
      : `${formatAmount(Math.abs(weekRemaining))} kcal above plan`
  const allEvents = Object.values(days).flatMap((day) => day.events ?? [])
  const todayEvents = sortEvents(today.events ?? [])
  const todayBowelEvents = todayTotals.bowelEvents
  const todayBodyEvents = todayTotals.bodyEvents
  const visibleTodayBodyEvents = settings.pcos?.enabled
    ? todayBodyEvents
    : todayBodyEvents.filter((event) => event.kind !== 'pcosContext')
  const colaStretch = settings.colaStretch?.enabled
    ? buildColaStretch(days, today.date, settings)
    : null
  const [bodyTab, setBodyTab] = useState('bowel')
  const [timelineTab, setTimelineTab] = useState('all')
  const [homeSectionsOpen, setHomeSectionsOpen] = useState({
    bank: false,
    body: Boolean(bodyPickerMode) || page === 'body',
    nutrients: false,
    timeline: false,
  })
  const [pantryPickerOpen, setPantryPickerOpen] = useState(false)
  const foodEntryRef = useRef(null)
  const bodyPanelRef = useRef(null)
  const attentionKind = attentionTarget?.target

  useEffect(() => {
    if (!attentionTarget) return undefined
    const timeout = window.setTimeout(() => {
      const bodyPicker =
        bodyPanelRef.current?.querySelector('.body-event-picker')
      const element =
        attentionKind === 'body'
          ? (bodyPicker ?? bodyPanelRef.current)
          : foodEntryRef.current
      const prefersReducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches
      element?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      })

      if (attentionKind === 'food') {
        const copyButton = foodEntryRef.current?.querySelector(
          '.template-copy-button',
        )
        copyButton?.focus({ preventScroll: true })
      }

      if (attentionKind === 'body') {
        bodyPicker
          ?.querySelector('.body-event-menu button')
          ?.focus({ preventScroll: true })
      }
    }, 120)

    return () => window.clearTimeout(timeout)
  }, [attentionKind, attentionTarget, templatePreviewRef])

  const toggleHomeSection = (section) => {
    if (page) {
      back()
      return
    }
    setHomeSectionsOpen((previous) => ({
      ...previous,
      [section]: !previous[section],
    }))
    if (section === 'body' && homeSectionsOpen.body) {
      setBodyPickerMode(null)
    }
  }
  const adjustDailyMetric = (field, amount) => {
    updateDay(today.date, (day) => ({
      ...day,
      [field]: Math.max(0, (Number(day[field]) || 0) + amount),
      observations: { ...day.observations, [field]: true },
    }))
  }

  return (
    <div className="screen-grid today-grid" data-journal={page}>
      {(!page || page === 'plan') && (
        <section
          className={`focus-panel hero-panel ${
            colaStretch ? 'has-cola-tracker' : ''
          }`}
        >
          <div className="hero-copy">
            <div className="day-nav-row">
              <button
                aria-label="Previous day"
                className="date-arrow"
                onClick={goToPreviousDay}
                type="button"
              >
                {'<'}
              </button>
              <p className="eyebrow">
                {isViewingToday ? 'Today' : 'Selected day'}
              </p>
              {!isViewingToday && (
                <button
                  className="today-jump"
                  onClick={goToToday}
                  type="button"
                >
                  Today
                </button>
              )}
              {canGoForward && (
                <button
                  aria-label="Next day"
                  className="date-arrow"
                  onClick={goToNextDay}
                  type="button"
                >
                  {'>'}
                </button>
              )}
            </div>
            <h2>{formatDate(today.date, { year: 'numeric' })}</h2>
            <div className="mini-form">
              <label>
                <span>Energy plan</span>
                <input
                  inputMode="numeric"
                  min="0"
                  onChange={(event) =>
                    updateCalorieGoalForDate(today.date, event.target.value)
                  }
                  type="number"
                  value={today.calorieTarget}
                />
              </label>
            </div>
          </div>
          {colaStretch && (
            <details className="optional-tracker">
              <summary>Your optional cola tracker</summary>
              <ColaStretchCard stretch={colaStretch} />
            </details>
          )}
          <div className="focus-rings">
            <CycleMoon
              day={today.cycleDay}
              inferred={cycleHistory(days, today.date).at(today.date).day}
              onChange={(value) =>
                updateDay(today.date, (day) => ({
                  ...day,
                  cycleDay: value,
                }))
              }
            />
            <FocusRing
              label="Protein"
              target={proteinTarget}
              unit="g"
              value={todayTotals.nutrients.proteinG}
            />
            <FocusRing
              label="Fibre"
              target={fibreTarget}
              unit="g"
              value={todayTotals.nutrients.fibreG}
            />
          </div>
        </section>
      )}
      {(!page || page === 'fluids') && (
        <PhoneReport
          direct={!!page}
          art="water"
          label="Fluids, caffeine & alcohol"
        >
          <section className="visual-panel intake-panel">
            <div className="intake-grid">
              <IntakeMetric
                actions={[250, 500, 750, -250]}
                icon={<WaterGlass percent={waterPercent} />}
                label="Fluids"
                onAdjust={(amount) => adjustDailyMetric('waterMl', amount)}
                value={`${formatAmount(todayTotals.waterMl)} / ${
                  settings.waterTargetMl
                } ml`}
              />
              <IntakeMetric
                icon={<CappuccinoIcon />}
                label="Caffeine"
                value={`${formatAmount(todayTotals.caffeineMg)} mg`}
              />
              <IntakeMetric
                icon={<WineGlassIcon />}
                label="Alcohol"
                value={formatUnitCount(todayTotals.alcoholUnits)}
              />
            </div>
          </section>
        </PhoneReport>
      )}
      {(!page || page === 'plants') && (
        <PhoneReport direct={!!page} art="growth" label="Plant variety">
          <section className="visual-panel plant-panel">
            <div>
              <p className="eyebrow">Plants</p>
              <p className="quiet">
                {isViewingToday
                  ? 'Current Mon-Sun week'
                  : 'Selected Mon-Sun week'}
              </p>
              <strong>
                {formatAmount(todayTotals.plantServings, 1)} /{' '}
                {settings.dailyPlantServingsTarget} servings
              </strong>
            </div>
            <p className="quiet">
              {week.uniquePlants.length} / {settings.weeklyUniquePlantsTarget}{' '}
              unique this week
            </p>
            <PlantTreeMeter
              plants={week.uniquePlants}
              target={settings.weeklyUniquePlantsTarget}
            />
          </section>
        </PhoneReport>
      )}
      {(!page || page === 'movement') && (
        <details className="movement-disclosure wide-panel" open={!!page}>
          <summary>
            <Art name="boots" />
            Movement & recovery notes
          </summary>
          <MovementRecoveryPanel
            date={today.date}
            movement={today.movementRecovery}
            onChange={(updates) => updateMovementRecovery(today.date, updates)}
            onLogWorkout={() => {
              if (page) goBody()
              setBodyPickerMode('workout')
            }}
          />
        </details>
      )}
      {(!page || page === 'bank') && (
        <HomeCollapsePanel
          className="visual-panel bank-panel"
          eyebrow="Context"
          icon={<BankIcon />}
          isOpen={!!page || homeSectionsOpen.bank}
          onToggle={() => toggleHomeSection('bank')}
          summary={weekBankLabel}
          title="Energy context"
        >
          <strong>
            Weekly plan: {weekBankLabel} / {formatAmount(week.weeklyBudget)}{' '}
            kcal
          </strong>
          <ProgressBar
            target={week.weeklyBudget}
            value={Math.max(0, weekRemaining)}
            variant="bank"
          />
          <p className="quiet">
            {isViewingToday ? 'Today' : 'Selected day'} energy context:{' '}
            {formatAmount(caloriesConsumed)} / {calorieTarget} kcal -{' '}
            {calorieBalanceText(caloriesConsumed, calorieTarget)}
          </p>
        </HomeCollapsePanel>
      )}
      {(!page || page === 'body') && (
        <HomeCollapsePanel
          actions={
            <button
              className="icon-action"
              onClick={() =>
                setBodyPickerMode((mode) => (mode ? null : 'menu'))
              }
              type="button"
            >
              <BodyIcon />
              <span>Log</span>
            </button>
          }
          className={`body-panel wide-panel ${
            attentionKind === 'body' ? 'panel-arrival' : ''
          }`}
          eyebrow="Body events"
          icon={<BodyIcon />}
          isOpen={!!page || homeSectionsOpen.body}
          onToggle={() => toggleHomeSection('body')}
          panelRef={bodyPanelRef}
          summary={`${todayBowelEvents.length + visibleTodayBodyEvents.length} logged`}
          title="Body Event"
        >
          {page && !bodyPickerMode && (
            <PhoneSections
              label="Body records"
              items={[
                ['bowel', 'Digestion'],
                ['body', 'Other notes'],
                ...(settings.glp1?.enabled ? [['dose', 'Medication']] : []),
              ]}
              value={bodyTab}
              onChange={setBodyTab}
            />
          )}
          {(!page || (!bodyPickerMode && bodyTab === 'dose')) &&
            settings.glp1?.enabled && (
              <Glp1SupportCard
                deleteGlp1Dose={deleteGlp1Dose}
                doses={today.glp1Doses ?? []}
                logGlp1Dose={logGlp1Dose}
                proteinToday={todayTotals.nutrients.proteinG}
                settings={settings}
                updateGlp1DoseTime={updateGlp1DoseTime}
              />
            )}
          {bodyPickerMode && (
            <BodyEventPicker
              currentDate={today.date}
              customWorkoutTypes={settings.customWorkoutTypes ?? []}
              exerciseNames={exerciseNames}
              glp1Enabled={settings.glp1?.enabled}
              pcosEnabled={settings.pcos?.enabled}
              logBowelEvent={logBowelEvent}
              logBodyScoreEvent={logBodyScoreEvent}
              logCravingEvent={logCravingEvent}
              logGlp1SymptomEvent={logGlp1SymptomEvent}
              logPcosContextEvent={logPcosContextEvent}
              logWorkoutEvent={logWorkoutEvent}
              mode={bodyPickerMode}
              setMode={setBodyPickerMode}
            />
          )}
          {(!page || (!bodyPickerMode && bodyTab === 'bowel')) && (
            <PagedList items={todayBowelEvents} size={2}>
              {(items) => (
                <BowelTodayTimeline
                  deleteBowelEvent={deleteBowelEvent}
                  events={items}
                  updateBowelEventTime={updateBowelEventTime}
                />
              )}
            </PagedList>
          )}
          {(!page || (!bodyPickerMode && bodyTab === 'body')) && (
            <PagedList items={visibleTodayBodyEvents} size={2}>
              {(items) => (
                <BodyEventTimeline
                  deleteBodyEvent={deleteBodyEvent}
                  events={items}
                  updateBodyEventTime={updateBodyEventTime}
                />
              )}
            </PagedList>
          )}
        </HomeCollapsePanel>
      )}
      {(!page || page === 'import') && (
        <section
          className={`entry-panel ${foodEntryOpen ? 'open' : 'collapsed'} ${
            attentionKind === 'food' ? 'panel-arrival' : ''
          }`}
          ref={foodEntryRef}
        >
          <div className="section-heading food-entry-heading">
            <button
              aria-expanded={foodEntryOpen}
              className="food-entry-title"
              onClick={() =>
                page ? back() : setFoodEntryOpen((open) => !open)
              }
              type="button"
            >
              <MealIcon />
              <span>
                <span className="eyebrow">Log</span>
                <h2>Advanced template import</h2>
              </span>
            </button>
            {foodEntryOpen && (
              <div className="button-row">
                <button
                  className="food-entry-pantry-button"
                  onClick={() => setPantryPickerOpen((open) => !open)}
                  type="button"
                >
                  <PantryIcon />
                  <span>Log from pantry</span>
                </button>
                <button onClick={() => copyTemplate('meal')} type="button">
                  Meal template
                </button>
                <button
                  onClick={() => copyTemplate('supplement')}
                  type="button"
                >
                  Supplement
                </button>
              </div>
            )}
          </div>
          {foodEntryOpen && (
            <div className="food-entry-content">
              {editingEvent && <p className="quiet">Editing loaded event</p>}
              {pantryPickerOpen && (
                <PantryQuickPicker
                  logPantryItem={(item) => {
                    logPantryItem(item)
                    setPantryPickerOpen(false)
                  }}
                  nutrients={nutrients}
                  onClose={() => setPantryPickerOpen(false)}
                  pantryItems={pantryItems}
                />
              )}
              {templatePreview && (
                <div className="template-preview">
                  <div className="section-heading">
                    <div>
                      <p className="eyebrow">Template ready</p>
                      <h3>{templatePreview.title}</h3>
                    </div>
                    <div className="button-row">
                      <button
                        className="template-copy-button"
                        onClick={copyVisibleTemplate}
                        type="button"
                      >
                        Copy again
                      </button>
                      <button onClick={selectVisibleTemplate} type="button">
                        Select text
                      </button>
                      <button onClick={clearTemplatePreview} type="button">
                        Hide
                      </button>
                    </div>
                  </div>
                  <p className="template-preview-guide">
                    Send this prompt to your nutrition chat. Paste back only the
                    returned WELLFED_EVENT_V1 block into Food Event below.
                  </p>
                  <div className="template-flow-hint" aria-hidden="true">
                    <span>Prompt to send</span>
                    <span>Returned block to paste back</span>
                  </div>
                  {templateFeedback && (
                    <p className="template-feedback" aria-live="polite">
                      {templateFeedback}
                    </p>
                  )}
                  <textarea
                    aria-label="Visible WellFed template"
                    readOnly
                    ref={templatePreviewRef}
                    value={templatePreview.text}
                  />
                </div>
              )}
              <textarea
                aria-label="WellFed event template"
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Paste a completed WELLFED_EVENT_V1 block here"
                spellCheck="false"
                value={draft}
              />
              {parserError && <pre className="error-box">{parserError}</pre>}
              <div className="submit-row">
                <button
                  className="primary-action"
                  onClick={logEventFromDraft}
                  type="button"
                >
                  {editingEvent ? 'Update event' : 'Log event'}
                  {flyNonce > 0 && (
                    <span className="flying-bite" key={flyNonce} />
                  )}
                </button>
                {editingEvent && (
                  <button
                    onClick={() => {
                      setEditingEvent(null)
                      setDraft('')
                      setParserError('')
                      setFoodEntryOpen(false)
                      if (page) back()
                    }}
                    type="button"
                  >
                    Cancel
                  </button>
                )}
              </div>
              {settings.supplementPresets.length > 0 && (
                <div className="preset-strip">
                  {settings.supplementPresets.map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => logSupplementPreset(preset)}
                      type="button"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
      {(!page || page === 'timeline') && (
        <HomeCollapsePanel
          actions={
            <button onClick={() => copyReport('daily')} type="button">
              Generate daily
            </button>
          }
          className="timeline-panel"
          eyebrow="Timeline"
          icon={<ClockIcon />}
          isOpen={!!page || homeSectionsOpen.timeline}
          onToggle={() => toggleHomeSection('timeline')}
          summary={`${todayEvents.length + todayBowelEvents.length + visibleTodayBodyEvents.length} events`}
          title="Timeline"
        >
          {page && (
            <PhoneSections
              label="Timeline view"
              items={[
                ['all', 'All events'],
                ['food', 'Edit food'],
              ]}
              value={timelineTab}
              onChange={setTimelineTab}
            />
          )}
          {(!page || timelineTab === 'all') && (
            <DailyEventLedger
              bodyEvents={visibleTodayBodyEvents}
              bowelEvents={todayBowelEvents}
              foodEvents={todayEvents}
            />
          )}
          {(!page || timelineTab === 'food') && (
            <PagedList items={todayEvents} size={1}>
              {(items) => (
                <VineTimeline
                  deleteEvent={deleteEvent}
                  editEvent={editEvent}
                  events={items}
                  openDuplicateEvent={openDuplicateEvent}
                  pcosEnabled={settings.pcos?.enabled}
                  updateFoodEventPcosContext={updateFoodEventPcosContext}
                  updateFoodEventTime={updateFoodEventTime}
                  updateFoodEventSatiety={updateFoodEventSatiety}
                />
              )}
            </PagedList>
          )}
          {!page && allEvents.length === 0 && (
            <p className="empty-note">
              No food events yet. Start with one note.
            </p>
          )}
        </HomeCollapsePanel>
      )}
      {(!page || page === 'nutrients') && (
        <HomeCollapsePanel
          className="nutrient-panel"
          eyebrow="Totals"
          icon={<NutrientIcon />}
          isOpen={!!page || homeSectionsOpen.nutrients}
          onToggle={() => toggleHomeSection('nutrients')}
          summary={`${formatAmount(todayTotals.nutrients.proteinG, 1)}g protein, ${formatAmount(todayTotals.nutrients.fibreG, 1)}g fibre`}
          title="Nutrients"
        >
          <NutrientGroups
            observed={todayTotals.observedNutrients}
            foodTotals={todayTotals.foodNutrients}
            nutrients={nutrients}
            settings={settings}
            supplementTotals={todayTotals.supplementNutrients}
            targetOverrides={{ caloriesKcal: calorieTarget }}
            totals={todayTotals.nutrients}
          />
        </HomeCollapsePanel>
      )}
    </div>
  )
}

function HomeCollapsePanel({
  actions = null,
  children,
  className = '',
  eyebrow,
  icon,
  isOpen,
  onToggle,
  panelRef = null,
  summary,
  title,
}) {
  return (
    <section
      className={`home-collapse-panel ${className} ${
        isOpen ? 'open' : 'collapsed'
      }`}
      ref={panelRef}
    >
      <div className="home-collapse-heading">
        <button
          aria-expanded={isOpen}
          className="home-collapse-toggle"
          onClick={onToggle}
          type="button"
        >
          <span className="home-collapse-icon">{icon}</span>
          <span>
            <span className="eyebrow">{eyebrow}</span>
            <h2>
              <Art
                name={
                  {
                    'Nourishment anchors': 'basket',
                    'PCOS mode': 'moon4',
                    'GLP-1 support': 'health',
                    'Gentle trackers': 'chamomile',
                    'Energy rhythm': 'sunrise',
                    'Supplement presets': 'vitamins',
                    'Vitamins and minerals': 'citrus',
                    'Reference values': 'tools',
                    'Backup and restore': 'backup',
                  }[title] || 'journal'
                }
              />
              {title}
            </h2>
            {summary && <small>{summary}</small>}
          </span>
          <span className="collapse-chevron" aria-hidden="true" />
        </button>
        {isOpen && actions}
      </div>
      {isOpen && <div className="home-collapse-content">{children}</div>}
    </section>
  )
}

function PhoneReport({ children, art, label, direct }) {
  const phone = usePhone()
  if (!phone || direct) return children
  return (
    <PocketTool title={label} art={art}>
      {Array.isArray(children) ? (
        <PagedList items={children} size={2}>
          {(slice) => <div className="report-pair">{slice}</div>}
        </PagedList>
      ) : (
        children
      )}
    </PocketTool>
  )
}
function WeekView({
  copyReport,
  currentDate,
  days,
  settings,
  updateCalorieGoalForDate,
}) {
  const week = getWeekSummary(days, settings, currentDate)
  const nutrients = getNutrients(settings)
  const weekRemaining = Number(week.caloriesRemaining) || 0
  const remainingPercent = percentOf(
    Math.max(0, weekRemaining),
    week.weeklyBudget,
  )
  const weekBankLabel =
    weekRemaining >= 0
      ? `${formatAmount(weekRemaining)} kcal room in plan`
      : `${formatAmount(Math.abs(weekRemaining))} kcal above plan`

  return (
    <div className="screen-grid week-grid">
      <section className="focus-panel wide-panel">
        <div>
          <p className="eyebrow">Week of</p>
          <h2>{week.label}</h2>
        </div>
        <div className={`bank-number ${weekRemaining < 0 ? 'over' : ''}`}>
          <span>{formatAmount(Math.abs(weekRemaining))}</span>
          <small>
            {weekRemaining < 0 ? 'kcal above plan' : 'kcal room in plan'}
          </small>
        </div>
        <ProgressBar
          target={100}
          value={remainingPercent}
          variant={weekRemaining < 0 ? 'bank over-target' : 'bank'}
        />
        <p className="quiet">{weekBankLabel}</p>
      </section>

      <PhoneReport art="sunrise" label="Energy rhythm & weekly report">
        <section className="week-days-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Energy context</p>
              <h2>Energy rhythm</h2>
            </div>
            <button onClick={() => copyReport('weekly')} type="button">
              Generate week
            </button>
          </div>
          <PagedList items={week.daily} size={2}>
            {(slice) => (
              <div className="day-rhythm">
                {slice.map((item) => {
                  const consumed = Number(item.totals.caloriesConsumed) || 0
                  const target = Number(item.calorieTarget) || 0
                  const isFutureDay = item.date > week.currentDate
                  const isTodayDay = item.date === week.currentDate
                  const hasFoodEvents = Boolean(item.day?.events?.length)
                  const balanceClass = isFutureDay
                    ? 'future'
                    : calorieBalanceClass(consumed, target)
                  const balanceText = isFutureDay
                    ? 'Not started'
                    : !hasFoodEvents && !isTodayDay
                      ? 'No food logged'
                      : calorieBalanceText(consumed, target)
                  const progressLabel = isFutureDay
                    ? 'Planned'
                    : isTodayDay
                      ? 'Today so far'
                      : 'Logged'

                  return (
                    <div
                      className={`day-row ${balanceClass} ${
                        isTodayDay ? 'today' : ''
                      }`}
                      key={item.date}
                    >
                      <div>
                        <strong>{item.weekday}</strong>
                        <span>{formatDate(item.date, { weekday: null })}</span>
                        <span className={`calorie-balance ${balanceClass}`}>
                          {balanceText}
                        </span>
                      </div>
                      <ProgressBar
                        label={progressLabel}
                        target={target || 1}
                        unit=" kcal"
                        value={isFutureDay ? 0 : consumed}
                        variant={balanceClass === 'over' ? 'over-target' : ''}
                      />
                      <label>
                        <input
                          inputMode="numeric"
                          min="0"
                          onChange={(event) =>
                            updateCalorieGoalForDate(
                              item.date,
                              event.target.value,
                            )
                          }
                          type="number"
                          value={target}
                        />
                        energy plan
                      </label>
                    </div>
                  )
                })}
              </div>
            )}
          </PagedList>
        </section>
      </PhoneReport>
      <PhoneReport label="Food & drink" art="meal">
        <section className="visual-panel">
          <p className="eyebrow">Protein avg</p>
          <FocusRing
            label="Protein"
            target={settings.nutrientTargets.proteinG}
            unit="g"
            value={week.nutrientAverages.proteinG}
          />
        </section>

        <section className="visual-panel">
          <p className="eyebrow">Fibre avg</p>
          <FocusRing
            label="Fibre"
            target={settings.nutrientTargets.fibreG}
            unit="g"
            value={week.nutrientAverages.fibreG}
          />
        </section>

        <section className="visual-panel plant-panel">
          <p className="eyebrow">Unique plants</p>
          <p className="quiet">Current Mon-Sun week</p>
          <strong>
            {week.uniquePlants.length} / {settings.weeklyUniquePlantsTarget}
          </strong>
          <PlantTreeMeter
            plants={week.uniquePlants}
            target={settings.weeklyUniquePlantsTarget}
          />
        </section>
      </PhoneReport>
      <PhoneReport label="Digestion" art="stool4">
        <section className="visual-panel bowel-summary-panel">
          <p className="eyebrow">Body events</p>
          <BowelWeekPanel pcosEnabled={settings.pcos?.enabled} week={week} />
        </section>
      </PhoneReport>
      <PhoneReport label="Movement & body" art="boots">
        <MovementTrendPanel
          dateKeys={week.dateKeys}
          days={days}
          title="Seven-day signals"
        />
      </PhoneReport>
      <PhoneReport label="Nutrients" art="citrus">
        <section className="nutrient-panel wide-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Week-to-date average</p>
              <h2>Nutrient coverage</h2>
            </div>
          </div>
          <NutrientGroups
            foodTotals={week.foodNutrientAverages}
            nutrients={nutrients}
            settings={settings}
            supplementTotals={week.supplementNutrientAverages}
            targetOverrides={{ caloriesKcal: week.weeklyBudget / 7 }}
            totals={week.nutrientAverages}
          />
        </section>
      </PhoneReport>
    </div>
  )
}

function MonthView({ copyReport, currentMonth, days, settings }) {
  const month = getMonthSummary(days, settings, currentMonth)
  const nutrients = getNutrients(settings)

  return (
    <div className="screen-grid month-grid">
      <section className="focus-panel wide-panel">
        <div>
          <p className="eyebrow">Calendar month</p>
          <h2>{formatMonth(currentMonth)}</h2>
        </div>
        <div className="bank-number">
          <span>{month.eventDays}</span>
          <small>days logged</small>
        </div>
        <button onClick={() => copyReport('monthly')} type="button">
          Generate month
        </button>
      </section>

      <PhoneReport label="Food & drink" art="meal">
        <section className="visual-panel">
          <p className="eyebrow">Protein avg</p>
          <FocusRing
            label="Protein"
            target={settings.nutrientTargets.proteinG}
            unit="g"
            value={month.nutrientAverages.proteinG}
          />
        </section>

        <section className="visual-panel">
          <p className="eyebrow">Fibre avg</p>
          <FocusRing
            label="Fibre"
            target={settings.nutrientTargets.fibreG}
            unit="g"
            value={month.nutrientAverages.fibreG}
          />
        </section>

        <section className="visual-panel">
          <p className="eyebrow">Fluid avg</p>
          <WaterGlass
            percent={percentOf(month.waterAverage, settings.waterTargetMl)}
          />
          <strong>{formatAmount(month.waterAverage)} ml/day</strong>
        </section>

        <section className="visual-panel plant-panel">
          <p className="eyebrow">Plant average</p>
          <strong>
            {formatAmount(month.plantServingsAverage, 1)} servings/day
          </strong>
          <LeafMeter
            count={month.plantServingsAverage}
            target={settings.dailyPlantServingsTarget}
          />
        </section>
      </PhoneReport>
      <PhoneReport label="Digestion" art="stool4">
        <section className="bowel-month-panel wide-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Body events</p>
              <h2>Calendar pattern</h2>
            </div>
          </div>
          <BowelMonthPanel
            days={days}
            month={month}
            pcosEnabled={settings.pcos?.enabled}
          />
        </section>
      </PhoneReport>
      <PhoneReport label="Movement & body" art="boots">
        <MovementTrendPanel
          dateKeys={month.dateKeys}
          days={days}
          title="Monthly signals"
        />
      </PhoneReport>
      <PhoneReport label="Nutrients" art="citrus">
        <section className="nutrient-panel wide-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Report card</p>
              <h2>Nutrient averages</h2>
            </div>
          </div>
          <NutrientGroups
            foodTotals={month.foodNutrientAverages}
            nutrients={nutrients}
            settings={settings}
            supplementTotals={month.supplementNutrientAverages}
            targetOverrides={{ caloriesKcal: month.calorieTargetAverage }}
            totals={month.nutrientAverages}
          />
        </section>
      </PhoneReport>
    </div>
  )
}

const filterPantryItems = (pantryItems, query) => {
  const term = normalizePantryText(query)
  if (!term) return pantryItems

  return pantryItems.filter((item) => {
    const haystack = [
      item.name,
      item.type,
      item.notes,
      ...(item.plantFoods ?? []),
    ]
      .map(normalizePantryText)
      .join(' ')
    return haystack.includes(term)
  })
}

function PantryView({
  onAdd,
  onAdjust,
  onFavourite,
  logPantryItem,
  nutrients,
  pantryItems,
  removePantryItem,
}) {
  const [query, setQuery] = useState('')
  const filteredItems = filterPantryItems(pantryItems, query)
  const hasQuery = Boolean(normalizePantryText(query))
  const phone = usePhone()
  const [shelf, setShelf] = useState('recent')
  const [offset, setOffset] = useState(0)
  const recentItems = pantryItems.slice(0, 4)
  const recentIds = new Set(recentItems.map((item) => item.id))
  const frequentItems = [...pantryItems]
    .filter((item) => !recentIds.has(item.id))
    .sort((a, b) => {
      const countDelta =
        (Number(b.timesLogged) || 1) - (Number(a.timesLogged) || 1)
      if (countDelta) return countDelta
      return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
    })
    .slice(0, 4)

  const available =
    !phone || hasQuery || shelf === 'all'
      ? filteredItems
      : shelf === 'recent'
        ? recentItems
        : shelf === 'favourite'
          ? pantryItems.filter((i) => i.favourite)
          : [...pantryItems].sort(
              (a, b) => (b.timesLogged ?? 1) - (a.timesLogged ?? 1),
            )
  const pageSize = 3
  const pages = Math.ceil(available.length / pageSize)
  const index = Math.min(offset, Math.max(0, pages - 1))
  const shown = phone
    ? available.slice(index * pageSize, (index + 1) * pageSize)
    : available
  return (
    <div className="screen-grid pantry-screen">
      <section className="pantry-panel wide-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Archive</p>
            <h2>
              <Art name="pantry" />
              {phone ? 'The Pantry' : 'The things you come back to.'}
            </h2>
            <p className="quiet">
              {pantryItems.length} reusable{' '}
              {pantryItems.length === 1 ? 'item' : 'items'} saved
            </p>
          </div>
          <button className="primary-action" onClick={onAdd}>
            Add a regular +
          </button>
        </div>
        {pantryItems.length > 0 && (
          <label className="pantry-search">
            <span>Search pantry</span>
            <input
              onChange={(event) => {
                setQuery(event.target.value)
                setOffset(0)
              }}
              placeholder="Coffee, oats, magnesium..."
              type="search"
              value={query}
            />
          </label>
        )}
        {phone && !hasQuery && pantryItems.length > 0 && (
          <PhoneSections
            label="Pantry shelves"
            items={[
              ['recent', 'Recent'],
              ['frequent', 'Frequent'],
              ['favourite', 'Favourites'],
              ['all', 'All'],
            ]}
            value={shelf}
            onChange={(v) => {
              setShelf(v)
              setOffset(0)
            }}
          />
        )}
        {!phone && !hasQuery && pantryItems.length > 0 && (
          <div className="pantry-shelf-stack">
            <PantryShelf
              items={recentItems}
              logPantryItem={logPantryItem}
              nutrients={nutrients}
              title="Recently nourished"
            />
            {frequentItems.length > 0 && (
              <PantryShelf
                items={frequentItems}
                logPantryItem={logPantryItem}
                nutrients={nutrients}
                title="Easy repeats"
              />
            )}
          </div>
        )}
        {!phone && pantryItems.length > 0 && (
          <div className="pantry-library-heading">
            <div>
              <p className="eyebrow">Library</p>
              <h3>{hasQuery ? 'Search results' : 'All pantry'}</h3>
            </div>
            <span>{filteredItems.length} shown</span>
          </div>
        )}
        <div className="pantry-card-grid">
          {shown.map((item) => (
            <PantryItemCard
              item={item}
              key={item.id}
              logPantryItem={logPantryItem}
              nutrients={nutrients}
              removePantryItem={removePantryItem}
              onAdjust={onAdjust}
              onFavourite={onFavourite}
            />
          ))}
        </div>
        {phone && <Pages page={index} total={pages} change={setOffset} />}
        {phone &&
          !hasQuery &&
          shelf === 'favourite' &&
          pantryItems.length > 0 &&
          !shown.length && (
            <p>Tap the star on a pantry item to save it here.</p>
          )}
        {pantryItems.length === 0 && (
          <p className="empty-note">
            Your breakfast regulars, favourite lunches and usual supplements
            belong here. Add one now, then log it in a tap.
            <button className="text-button" onClick={onAdd}>
              Add your first regular ↗
            </button>
          </p>
        )}
        {pantryItems.length > 0 && filteredItems.length === 0 && (
          <p className="empty-note">No pantry items match that search.</p>
        )}
      </section>
    </div>
  )
}

function PantryShelf({ items, logPantryItem, nutrients, title }) {
  if (!items.length) return null

  return (
    <div className="pantry-shelf">
      <div className="pantry-shelf-header">
        <h3>{title}</h3>
        <span>{items.length} quick picks</span>
      </div>
      <div className="pantry-shelf-grid">
        {items.map((item) => (
          <PantryItemCard
            compact
            item={item}
            key={item.id}
            logPantryItem={logPantryItem}
            nutrients={nutrients}
          />
        ))}
      </div>
    </div>
  )
}

function PantryQuickPicker({ logPantryItem, nutrients, onClose, pantryItems }) {
  const [query, setQuery] = useState('')
  const filteredItems = filterPantryItems(pantryItems, query)

  return (
    <div className="pantry-picker">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Pantry</p>
          <h3>Log from pantry</h3>
        </div>
        <button onClick={onClose} type="button">
          Close
        </button>
      </div>
      {pantryItems.length > 0 && (
        <label className="pantry-search">
          <span>Find item</span>
          <input
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search saved foods"
            type="search"
            value={query}
          />
        </label>
      )}
      <PagedList key={query} items={filteredItems} size={2}>
        {(items) => (
          <div className="pantry-picker-grid">
            {items.map((item) => (
              <PantryItemCard
                compact
                item={item}
                key={item.id}
                logPantryItem={logPantryItem}
                nutrients={nutrients}
              />
            ))}
          </div>
        )}
      </PagedList>
      {pantryItems.length === 0 && (
        <p className="empty-note">
          No pantry favourites yet. Saved meals and supplements will live here.
        </p>
      )}
      {pantryItems.length > 0 && filteredItems.length === 0 && (
        <p className="empty-note">Nothing in the pantry matches that search.</p>
      )}
    </div>
  )
}

function PantryItemCard({
  onAdjust,
  onFavourite,
  compact = false,
  item,
  logPantryItem,
  nutrients,
  removePantryItem,
}) {
  const calories = item.nutrients?.caloriesKcal
  const protein = item.nutrients?.proteinG
  const fibre = item.nutrients?.fibreG
  const caffeine = Number(item.caffeineMg) || 0
  const alcohol = Number(item.alcoholUnits) || 0
  const plantServings = Number(item.plantServings) || 0
  const nutrientCount = nutrients.filter(
    (nutrient) => Number(item.nutrients?.[nutrient.id]) > 0,
  ).length
  const phone = usePhone()
  const [expanded, setExpanded] = useState(false)
  const detail = !phone || compact || expanded
  const timesLogged = item.timesLogged == null ? 1 : Number(item.timesLogged)

  return (
    <article className={`pantry-item-card ${compact ? 'compact' : ''}`}>
      <div className="pantry-card-header">
        <div>
          <strong>{item.name}</strong>
          <span>
            {timesLogged === 0
              ? 'Saved for later'
              : timesLogged === 1
                ? 'Logged once'
                : `Logged ${timesLogged} times`}{' '}
            - last {formatPantryDate(item.updatedAt)}
          </span>
        </div>
        {phone && !compact ? (
          <button
            className="pantry-detail"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            aria-label={'Details for ' + item.name}
          >
            {expanded ? 'Less −' : 'Details +'}
          </button>
        ) : (
          <span className="pantry-type-pill">{item.type || 'meal'}</span>
        )}
      </div>
      {detail && (
        <div className="event-chips">
          <span>{formatAmount(protein, 1)}g protein</span>
          <span>{formatAmount(fibre, 1)}g fibre</span>
          {plantServings > 0 && (
            <span>{formatAmount(plantServings, 1)} plants</span>
          )}
          {caffeine > 0 && <span>{formatAmount(caffeine)}mg caffeine</span>}
          {alcohol > 0 && <span>{formatUnitCount(alcohol)} alcohol</span>}
          {!compact && <span>{formatAmount(calories)} kcal</span>}
          {!compact && <span>{nutrientCount} nutrients</span>}
        </div>
      )}
      {detail && !compact && item.plantFoods?.length > 0 && (
        <p className="quiet">{item.plantFoods.join(', ')}</p>
      )}
      <div className="pantry-card-actions">
        {onFavourite && (
          <button
            aria-label={`${item.favourite ? 'Unfavourite' : 'Favourite'} ${item.name}`}
            aria-pressed={Boolean(item.favourite)}
            onClick={() => onFavourite(item.id)}
          >
            {phone
              ? item.favourite
                ? '★'
                : '☆'
              : item.favourite
                ? '★ Favourite'
                : '☆ Favourite'}
          </button>
        )}
        {onAdjust && (
          <button onClick={() => onAdjust(item)}>
            {phone ? 'Portion' : 'Adjust portion'}
          </button>
        )}
        <button
          className="primary-action"
          onClick={() => logPantryItem(item)}
          type="button"
        >
          Log
        </button>
        {detail && removePantryItem && (
          <button
            className="quiet-danger"
            onClick={() => removePantryItem(item.id)}
            type="button"
          >
            Remove
          </button>
        )}
      </div>
    </article>
  )
}

function SettingsAccordion({
  actions = null,
  children,
  defaultOpen = false,
  eyebrow,
  summary,
  title,
}) {
  const phone = usePhone()
  const [isOpen, setIsOpen] = useState(defaultOpen && !phone)
  if (phone)
    return (
      <PocketTool
        title={title}
        actions={actions}
        art={
          {
            'Nourishment anchors': 'basket',
            'PCOS mode': 'moon4',
            'GLP-1 support': 'health',
            'Gentle trackers': 'chamomile',
            'Energy rhythm': 'sunrise',
            'Supplement presets': 'vitamins',
            'Vitamins and minerals': 'citrus',
            'Reference values': 'tools',
            'Backup and restore': 'backup',
          }[title] || 'journal'
        }
      >
        <div className="settings-accordion-content">{children}</div>
      </PocketTool>
    )

  return (
    <section
      className={`settings-panel settings-accordion ${
        isOpen ? 'open' : 'collapsed'
      }`}
    >
      <div className="settings-accordion-heading">
        <button
          aria-expanded={isOpen}
          className="settings-accordion-toggle"
          onClick={() => setIsOpen((previous) => !previous)}
          type="button"
        >
          <span>
            <span className="eyebrow">{eyebrow}</span>
            <h2>
              {phone && (
                <Art
                  name={
                    {
                      'Nourishment anchors': 'basket',
                      'PCOS mode': 'moon4',
                      'GLP-1 support': 'health',
                      'Gentle trackers': 'chamomile',
                      'Energy rhythm': 'sunrise',
                      'Supplement presets': 'vitamins',
                      'Vitamins and minerals': 'citrus',
                      'Reference values': 'tools',
                      'Backup and restore': 'backup',
                    }[title] || 'journal'
                  }
                />
              )}
              {title}
            </h2>
            {(!phone || isOpen) && summary && <small>{summary}</small>}
          </span>
          <span className="collapse-chevron" aria-hidden="true" />
        </button>
        {isOpen && actions}
      </div>
      {isOpen && <div className="settings-accordion-content">{children}</div>}
    </section>
  )
}

function SelectableChipGroup({
  label,
  multiple = false,
  onChange,
  options,
  value,
}) {
  const values = multiple ? (value ?? []) : [value]
  const toggle = (optionId) => {
    if (!multiple) {
      onChange(optionId)
      return
    }
    onChange(
      values.includes(optionId)
        ? values.filter((id) => id !== optionId)
        : [...values, optionId],
    )
  }

  return (
    <fieldset className="selectable-chip-group">
      <legend>{label}</legend>
      <div>
        {options.map((option) => {
          const selected = values.includes(option.id)
          return (
            <button
              aria-pressed={selected}
              className={selected ? 'selected' : ''}
              key={option.id}
              onClick={() => toggle(option.id)}
              type="button"
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function SettingsView({
  addCustomNutrient,
  backupPreview,
  backupSummary,
  clearBackupPreview,
  copyBackupJson,
  copyTemplate,
  exportCsv,
  exportJson,
  importBackupText,
  importJson,
  nutrients,
  parserError,
  presetDraft,
  removeCustomNutrient,
  removeSupplementPreset,
  saveSupplementPreset,
  setParserError,
  setPresetDraft,
  settings,
  restoreSafetyBackup,
  restoreSafetySummary,
  shareBackupJson,
  undoLastRestore,
  updateSettings,
}) {
  const [customDraft, setCustomDraft] = useState({
    group: 'vitamins',
    label: '',
    target: '',
    unit: 'mg',
  })
  const phone = usePhone()
  const [backupPage, setBackupPage] = useState('save')
  const [refGroup, setRefGroup] = useState(0)
  const [restoreDraft, setRestoreDraft] = useState('')
  const grouped = NUTRIENT_GROUPS.map((group) => ({
    ...group,
    nutrients: nutrients
      .filter(
        (nutrient) => nutrient.group === group.id || group.id === 'macros',
      )
      .filter((nutrient) =>
        group.id === 'macros'
          ? nutrient.group === 'energy' || nutrient.group === 'macros'
          : true,
      )
      .sort((a, b) => {
        if (a.id === 'caloriesKcal') return 1
        if (b.id === 'caloriesKcal') return -1
        return 0
      }),
  }))

  return (
    <div className="screen-grid settings-grid">
      <SettingsAccordion
        defaultOpen
        eyebrow="Defaults"
        summary="Fluids, minimum calories, plants and weekly diversity"
        title="Nourishment anchors"
      >
        <div className="settings-grid-inner">
          <label>
            <span>Fluid support ml</span>
            <input
              min="0"
              onChange={(event) =>
                updateSettings((previous) => ({
                  ...previous,
                  waterTargetMl: Number(event.target.value) || 0,
                }))
              }
              type="number"
              value={settings.waterTargetMl}
            />
          </label>
          <label>
            <span>Minimum calories (kcal)</span>
            <input
              type="number"
              min="1"
              placeholder="Use daily energy plan"
              value={settings.minimumCalories ?? ''}
              onChange={(event) => {
                const minimumCalories = Number(event.target.value)
                updateSettings((previous) => ({
                  ...previous,
                  minimumCalories: minimumCalories > 0 ? minimumCalories : '',
                }))
              }}
            />
            <small>
              For the Today illustration only. Leave blank to use your daily
              energy plan.
            </small>
          </label>
          <label>
            <span>Daily plant servings</span>
            <input
              min="0"
              onChange={(event) =>
                updateSettings((previous) => ({
                  ...previous,
                  dailyPlantServingsTarget: Number(event.target.value) || 0,
                }))
              }
              type="number"
              value={settings.dailyPlantServingsTarget}
            />
          </label>
          <label>
            <span>Weekly unique plants</span>
            <input
              min="0"
              onChange={(event) =>
                updateSettings((previous) => ({
                  ...previous,
                  weeklyUniquePlantsTarget: Number(event.target.value) || 0,
                }))
              }
              type="number"
              value={settings.weeklyUniquePlantsTarget}
            />
          </label>
        </div>
      </SettingsAccordion>

      <SettingsAccordion
        eyebrow="Optional lens"
        summary={
          settings.pcos?.enabled
            ? 'PCOS-aware coaching on'
            : 'Meal timing and appetite context'
        }
        title="PCOS mode"
      >
        <div className="pcos-settings">
          <label className="toggle-row">
            <span>
              <strong>PCOS coaching lens</strong>
              <small>
                Adds optional context prompts and PCOS-aware report insights. It
                does not diagnose, predict ovulation, or replace medical care.
              </small>
            </span>
            <input
              checked={Boolean(settings.pcos?.enabled)}
              onChange={(event) =>
                updateSettings((previous) => ({
                  ...previous,
                  pcos: {
                    ...previous.pcos,
                    enabled: event.target.checked,
                  },
                }))
              }
              type="checkbox"
            />
          </label>

          {settings.pcos?.enabled && (
            <div className="pcos-settings-content">
              <SelectableChipGroup
                label="Priorities"
                multiple
                onChange={(priorities) =>
                  updateSettings((previous) => ({
                    ...previous,
                    pcos: {
                      ...previous.pcos,
                      priorities,
                    },
                  }))
                }
                options={PCOS_PRIORITIES}
                value={settings.pcos?.priorities ?? []}
              />
              <div className="pcos-settings-grid">
                <label>
                  <span>Known insulin resistance</span>
                  <select
                    onChange={(event) =>
                      updateSettings((previous) => ({
                        ...previous,
                        pcos: {
                          ...previous.pcos,
                          insulinResistance: event.target.value,
                        },
                      }))
                    }
                    value={settings.pcos?.insulinResistance ?? 'unsure'}
                  >
                    {PCOS_INSULIN_RESISTANCE_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Cycle tracking elsewhere</span>
                  <select
                    onChange={(event) =>
                      updateSettings((previous) => ({
                        ...previous,
                        pcos: {
                          ...previous.pcos,
                          cycleTrackingElsewhere: event.target.value,
                        },
                      }))
                    }
                    value={settings.pcos?.cycleTrackingElsewhere ?? 'yes'}
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </label>
                <label>
                  <span>Typical digestion context</span>
                  <select
                    onChange={(event) =>
                      updateSettings((previous) => ({
                        ...previous,
                        pcos: {
                          ...previous.pcos,
                          digestionIssue: event.target.value,
                        },
                      }))
                    }
                    value={settings.pcos?.digestionIssue ?? ''}
                  >
                    {PCOS_DIGESTION_ISSUES.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Stress-eating pattern</span>
                  <select
                    onChange={(event) =>
                      updateSettings((previous) => ({
                        ...previous,
                        pcos: {
                          ...previous.pcos,
                          stressEatingPattern: event.target.value,
                        },
                      }))
                    }
                    value={settings.pcos?.stressEatingPattern ?? ''}
                  >
                    {PCOS_STRESS_PATTERNS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="pcos-profile-notes">
                <span>Current PCOS medicines or supplements, if useful</span>
                <textarea
                  onChange={(event) =>
                    updateSettings((previous) => ({
                      ...previous,
                      pcos: {
                        ...previous.pcos,
                        medicationsSupplements: event.target.value,
                      },
                    }))
                  }
                  placeholder="Optional context for reports"
                  value={settings.pcos?.medicationsSupplements ?? ''}
                />
              </label>
            </div>
          )}
        </div>
      </SettingsAccordion>

      <SettingsAccordion
        eyebrow="Medication"
        summary={
          settings.glp1?.enabled
            ? `${settings.glp1.medication} support on`
            : 'Optional GLP-1 support mode'
        }
        title="GLP-1 support"
      >
        <div className="glp1-settings">
          <label className="toggle-row">
            <span>
              <strong>GLP-1 support mode</strong>
              <small>
                Report flags only; daily UI adds dose and symptom logging.
              </small>
            </span>
            <input
              checked={Boolean(settings.glp1?.enabled)}
              onChange={(event) =>
                updateSettings((previous) => ({
                  ...previous,
                  glp1: {
                    ...previous.glp1,
                    enabled: event.target.checked,
                  },
                }))
              }
              type="checkbox"
            />
          </label>

          <div className="glp1-settings-grid">
            <label>
              <span>Medication</span>
              <select
                onChange={(event) =>
                  updateSettings((previous) => ({
                    ...previous,
                    glp1: {
                      ...previous.glp1,
                      medication: event.target.value,
                    },
                  }))
                }
                value={settings.glp1?.medication ?? 'Wegovy'}
              >
                {GLP1_MEDICATIONS.map((medication) => (
                  <option key={medication} value={medication}>
                    {medication}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Dose</span>
              <input
                onChange={(event) =>
                  updateSettings((previous) => ({
                    ...previous,
                    glp1: {
                      ...previous.glp1,
                      dose: event.target.value,
                    },
                  }))
                }
                placeholder="e.g. 0.5mg"
                type="text"
                value={settings.glp1?.dose ?? ''}
              />
            </label>
            <label>
              <span>Cadence</span>
              <select
                onChange={(event) =>
                  updateSettings((previous) => ({
                    ...previous,
                    glp1: {
                      ...previous.glp1,
                      cadence: event.target.value,
                    },
                  }))
                }
                value={settings.glp1?.cadence ?? 'weekly'}
              >
                {GLP1_CADENCES.map((cadence) => (
                  <option key={cadence} value={cadence}>
                    {cadence}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Usual dose day</span>
              <select
                onChange={(event) =>
                  updateSettings((previous) => ({
                    ...previous,
                    glp1: {
                      ...previous.glp1,
                      doseDay: event.target.value,
                    },
                  }))
                }
                value={settings.glp1?.doseDay ?? 'Mon'}
              >
                {WEEKDAY_KEYS.map((weekday) => (
                  <option key={weekday} value={weekday}>
                    {weekday}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Protein floor g</span>
              <input
                min="0"
                onChange={(event) =>
                  updateSettings((previous) => ({
                    ...previous,
                    glp1: {
                      ...previous.glp1,
                      proteinFloorG: Number(event.target.value) || 0,
                    },
                  }))
                }
                type="number"
                value={settings.glp1?.proteinFloorG ?? 100}
              />
            </label>
          </div>

          <label className="toggle-row compact">
            <span>
              <strong>Track injection site</strong>
              <small>
                Abdomen, thigh, upper arm, or other when logging a dose.
              </small>
            </span>
            <input
              checked={settings.glp1?.trackInjectionSite ?? true}
              onChange={(event) =>
                updateSettings((previous) => ({
                  ...previous,
                  glp1: {
                    ...previous.glp1,
                    trackInjectionSite: event.target.checked,
                  },
                }))
              }
              type="checkbox"
            />
          </label>
        </div>
      </SettingsAccordion>

      <SettingsAccordion
        eyebrow="Optional"
        summary={
          settings.colaStretch?.enabled
            ? 'Coca-Cola pause visible'
            : 'Coca-Cola pause hidden'
        }
        title="Gentle trackers"
      >
        <label className="toggle-row">
          <span>
            <strong>Show Coca-Cola pause counter</strong>
            <small>
              Counts logged days without Coca-Cola, Coke, or cola in food-event
              names.
            </small>
          </span>
          <input
            checked={settings.colaStretch?.enabled ?? true}
            onChange={(event) =>
              updateSettings((previous) => ({
                ...previous,
                colaStretch: {
                  ...previous.colaStretch,
                  enabled: event.target.checked,
                },
              }))
            }
            type="checkbox"
          />
        </label>
      </SettingsAccordion>

      <SettingsAccordion
        eyebrow="Monday start"
        summary="Quiet weekly energy planning"
        title="Energy rhythm"
      >
        <div className="weekday-grid">
          {WEEKDAY_KEYS.map((weekday) => (
            <label key={weekday}>
              <span>{weekday}</span>
              <input
                min="0"
                onChange={(event) =>
                  updateSettings((previous) => ({
                    ...previous,
                    dailyCalorieGoals: {
                      ...previous.dailyCalorieGoals,
                      [weekday]: Number(event.target.value) || 0,
                    },
                  }))
                }
                type="number"
                value={settings.dailyCalorieGoals[weekday]}
              />
            </label>
          ))}
        </div>
      </SettingsAccordion>

      <SettingsAccordion
        actions={
          <button onClick={() => copyTemplate('supplement')} type="button">
            Copy template
          </button>
        }
        eyebrow="Reusable"
        summary={`${settings.supplementPresets.length} saved`}
        title="Supplement presets"
      >
        <div className="preset-list">
          {settings.supplementPresets.map((preset) => (
            <div className="preset-item" key={preset.id}>
              <strong>{preset.name}</strong>
              <button
                onClick={() => removeSupplementPreset(preset.id)}
                type="button"
              >
                Remove
              </button>
            </div>
          ))}
          {settings.supplementPresets.length === 0 && (
            <p className="empty-note">
              No supplement presets yet. Saved supplements will appear here.
            </p>
          )}
        </div>
        <textarea
          aria-label="Supplement preset template"
          onChange={(event) => {
            setPresetDraft(event.target.value)
            setParserError('')
          }}
          placeholder="Paste a completed type: supplement block to save as a preset"
          spellCheck="false"
          value={presetDraft}
        />
        {parserError && <pre className="error-box">{parserError}</pre>}
        <button
          className="primary-action"
          onClick={saveSupplementPreset}
          type="button"
        >
          Save preset
        </button>
      </SettingsAccordion>

      <SettingsAccordion
        eyebrow="Custom fields"
        summary={`${(settings.customNutrients ?? []).length} added`}
        title="Vitamins and minerals"
      >
        <div className="custom-nutrient-form">
          <label>
            <span>Name</span>
            <input
              onChange={(event) =>
                setCustomDraft((previous) => ({
                  ...previous,
                  label: event.target.value,
                }))
              }
              placeholder="e.g. Myo-inositol"
              type="text"
              value={customDraft.label}
            />
          </label>
          <label>
            <span>Group</span>
            <select
              onChange={(event) =>
                setCustomDraft((previous) => ({
                  ...previous,
                  group: event.target.value,
                }))
              }
              value={customDraft.group}
            >
              <option value="vitamins">Vitamin</option>
              <option value="minerals">Mineral</option>
            </select>
          </label>
          <label>
            <span>Measurement</span>
            <input
              onChange={(event) =>
                setCustomDraft((previous) => ({
                  ...previous,
                  unit: event.target.value,
                }))
              }
              placeholder="mg"
              type="text"
              value={customDraft.unit}
            />
          </label>
          <label>
            <span>Target</span>
            <input
              min="0"
              onChange={(event) =>
                setCustomDraft((previous) => ({
                  ...previous,
                  target: event.target.value,
                }))
              }
              step="any"
              type="number"
              value={customDraft.target}
            />
          </label>
          <button
            className="primary-action"
            onClick={() => {
              if (addCustomNutrient(customDraft)) {
                setCustomDraft({
                  group: 'vitamins',
                  label: '',
                  target: '',
                  unit: 'mg',
                })
              }
            }}
            type="button"
          >
            Add field
          </button>
        </div>
        <div className="custom-nutrient-list">
          {(settings.customNutrients ?? []).map((nutrient) => (
            <div className="custom-nutrient-item" key={nutrient.id}>
              <div>
                <strong>{nutrient.label}</strong>
                <span>
                  {nutrient.group === 'minerals' ? 'Mineral' : 'Vitamin'} -{' '}
                  {nutrient.unit}
                </span>
              </div>
              <button
                onClick={() => removeCustomNutrient(nutrient.id)}
                type="button"
              >
                Remove
              </button>
            </div>
          ))}
          {(settings.customNutrients ?? []).length === 0 && (
            <p className="empty-note">
              No custom fields yet. Add one when there is something you want to
              watch.
            </p>
          )}
        </div>
      </SettingsAccordion>

      <SettingsAccordion
        eyebrow="All nutrients"
        summary="Advanced reference values"
        title="Reference values"
      >
        {phone && (
          <select
            aria-label="Reference group"
            value={refGroup}
            onChange={(e) => setRefGroup(Number(e.target.value))}
          >
            {grouped.map((g, i) => (
              <option value={i} key={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        )}
        {(phone ? grouped.slice(refGroup, refGroup + 1) : grouped).map(
          (group) => (
            <div className="target-group" key={group.id}>
              <h3>{group.label}</h3>
              <PagedList items={group.nutrients} size={6}>
                {(slice) => (
                  <div className="target-grid">
                    {slice.map((nutrient) => (
                      <label key={nutrient.id}>
                        <span>
                          {nutrient.label} ({nutrient.unit})
                        </span>
                        <input
                          min="0"
                          onChange={(event) =>
                            updateSettings((previous) => ({
                              ...previous,
                              nutrientTargets: {
                                ...previous.nutrientTargets,
                                [nutrient.id]: Number(event.target.value) || 0,
                              },
                            }))
                          }
                          step="any"
                          type="number"
                          value={settings.nutrientTargets[nutrient.id]}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </PagedList>
            </div>
          ),
        )}
      </SettingsAccordion>

      <SettingsAccordion
        defaultOpen
        eyebrow="Data"
        summary="Move devices, undo restores, or export spreadsheets"
        title="Backup and restore"
      >
        {phone && (
          <PhoneSections
            label="Backup actions"
            value={backupPage}
            onChange={setBackupPage}
            items={[
              ['save', 'Backup'],
              ['restore', 'Restore'],
              ...(backupPreview ? [['text', 'Text']] : []),
            ]}
          />
        )}
        <div
          className="backup-safety-panel"
          data-page={phone ? backupPage : undefined}
        >
          <div className="backup-safety-copy">
            <h3>Full local backup</h3>
            <p>
              JSON backup includes nutrition, workouts, movement and recovery,
              body composition, health checkpoints, settings, pantry, and report
              source data. Use this to move WellFed between laptop and phone.
            </p>
          </div>

          <div
            className="backup-summary-grid"
            aria-label="Current local data summary"
          >
            <span>
              <strong>{backupSummary.days}</strong>
              <small>days</small>
            </span>
            <span>
              <strong>{backupSummary.foodEvents}</strong>
              <small>food events</small>
            </span>
            <span>
              <strong>{backupSummary.bodyEvents}</strong>
              <small>body notes</small>
            </span>
            <span>
              <strong>{backupSummary.workouts}</strong>
              <small>workouts</small>
            </span>
            <span>
              <strong>{backupSummary.bodyCompositionEntries}</strong>
              <small>composition</small>
            </span>
            <span>
              <strong>{backupSummary.healthCheckpoints}</strong>
              <small>checkpoints</small>
            </span>
            <span>
              <strong>{backupSummary.pantryItems}</strong>
              <small>pantry</small>
            </span>
          </div>

          <div className="button-row">
            <button
              className="primary-action"
              onClick={exportJson}
              type="button"
            >
              Download full backup
            </button>
            <button onClick={copyBackupJson} type="button">
              Copy backup text
            </button>
            <button onClick={shareBackupJson} type="button">
              Share backup
            </button>
            <button onClick={exportCsv} type="button">
              CSV spreadsheet export
            </button>
          </div>

          {backupPreview && (
            <div className="backup-text-panel">
              <div>
                <h3>Backup text</h3>
                <p>
                  If the download button is blocked, copy this text into Notes,
                  email, or a file, then restore it on the other device.
                </p>
              </div>
              <textarea
                aria-label="WellFed JSON backup text"
                readOnly
                spellCheck="false"
                value={backupPreview.text}
              />
              <div className="button-row">
                <button onClick={copyBackupJson} type="button">
                  Copy again
                </button>
                <button onClick={clearBackupPreview} type="button">
                  Hide backup text
                </button>
              </div>
            </div>
          )}

          <div className="restore-safety-card">
            <div>
              <h3>Restore from backup</h3>
              <p>
                Restoring replaces this browser&apos;s local WellFed data.
                Before it replaces anything, WellFed saves an undo copy in this
                browser.
              </p>
            </div>
            <div className="button-row">
              <label className="file-button">
                Restore JSON backup
                <input
                  accept="application/json"
                  onChange={(event) => {
                    importJson(event.target.files?.[0])
                    event.target.value = ''
                  }}
                  type="file"
                />
              </label>
              <button
                disabled={!restoreSafetyBackup}
                onClick={undoLastRestore}
                type="button"
              >
                Undo last restore
              </button>
            </div>
            <div className="restore-text-panel">
              <label>
                <span>Paste backup text</span>
                <textarea
                  onChange={(event) => setRestoreDraft(event.target.value)}
                  placeholder="Paste the full WellFed JSON backup text here"
                  spellCheck="false"
                  value={restoreDraft}
                />
              </label>
              <button
                className="primary-action"
                onClick={async () => {
                  if (await importBackupText(restoreDraft)) {
                    setRestoreDraft('')
                  }
                }}
                type="button"
              >
                Restore pasted backup
              </button>
            </div>
            {restoreSafetyBackup && restoreSafetySummary && (
              <p className="restore-undo-note">
                Undo copy saved from{' '}
                {formatBackupTime(restoreSafetyBackup.exportedAt)}:{' '}
                {restoreSafetySummary.days} days,{' '}
                {restoreSafetySummary.foodEvents} food events.
              </p>
            )}
          </div>
        </div>
      </SettingsAccordion>
    </div>
  )
}

function DuplicateEventModal({ draft, onClose, onDuplicate, updateDraft }) {
  const monthDate = parseDateKey(`${draft.monthKey}-01`)
  const monthIndex = monthDate.getMonth()
  const year = monthDate.getFullYear()
  const years = Array.from({ length: 9 }, (_, index) => year - 4 + index)
  const calendarCells = getCalendarCells(draft.monthKey)
  const timeIsValid = /^\d{2}:\d{2}$/.test(draft.time)

  const updateCalendarMonth = (nextYear, nextMonthIndex) => {
    const selected = parseDateKey(draft.date)
    const lastDay = new Date(nextYear, nextMonthIndex + 1, 0).getDate()
    const nextDate = dateKeyFromDate(
      new Date(nextYear, nextMonthIndex, Math.min(selected.getDate(), lastDay)),
    )

    updateDraft({
      date: nextDate,
      monthKey: getMonthKey(nextDate),
    })
  }

  const selectDate = (date) => {
    updateDraft({
      date,
      monthKey: getMonthKey(date),
    })
  }

  return (
    <Dialog
      label={`Duplicate ${draft.event.name}`}
      onClose={onClose}
      className="duplicate-modal"
    >
      <div className="duplicate-modal-header">
        <div>
          <p className="eyebrow">Duplicate log</p>
          <h2>{draft.event.name}</h2>
          <span>{formatDate(draft.date, { year: 'numeric' })}</span>
        </div>
        <button
          aria-label="Close duplicate dialog"
          onClick={onClose}
          type="button"
        >
          x
        </button>
      </div>

      <div className="calendar-shell">
        <div className="calendar-selectors">
          <label>
            <span>Month</span>
            <select
              onChange={(event) =>
                updateCalendarMonth(year, Number(event.target.value))
              }
              value={monthIndex}
            >
              {MONTH_NAMES.map((monthName, index) => (
                <option key={monthName} value={index}>
                  {monthName}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Year</span>
            <select
              onChange={(event) =>
                updateCalendarMonth(Number(event.target.value), monthIndex)
              }
              value={year}
            >
              {years.map((yearOption) => (
                <option key={yearOption} value={yearOption}>
                  {yearOption}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="calendar-grid" aria-label="Duplicate date picker">
          {WEEKDAY_KEYS.map((weekday) => (
            <span className="calendar-weekday" key={weekday}>
              {weekday}
            </span>
          ))}
          {calendarCells.map((cell) => (
            <button
              aria-pressed={cell.date === draft.date}
              className={[
                'calendar-day',
                cell.outside ? 'outside' : '',
                cell.date === draft.date ? 'selected' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              key={cell.date}
              onClick={() => selectDate(cell.date)}
              type="button"
            >
              {Number(cell.date.slice(-2))}
            </button>
          ))}
        </div>
      </div>

      <div className="duplicate-time-row">
        <label>
          <span>Time</span>
          <input
            onChange={(event) => updateDraft({ time: event.target.value })}
            type="time"
            value={draft.time}
          />
        </label>
        <p>Satiation will be blank on the duplicate.</p>
      </div>

      <div className="duplicate-actions">
        <button onClick={onClose} type="button">
          Cancel
        </button>
        <button
          className="primary-action"
          disabled={!timeIsValid}
          onClick={onDuplicate}
          type="button"
        >
          Duplicate
        </button>
      </div>
    </Dialog>
  )
}

function IntakeMetric({
  actionDigits = 0,
  actions = [],
  icon,
  label,
  onAdjust,
  value,
}) {
  const hasActions = actions.length > 0 && onAdjust
  return (
    <div className={`intake-card ${hasActions ? '' : 'read-only'}`}>
      <div>
        <p className="eyebrow">{label}</p>
        <strong>{value}</strong>
      </div>
      <div className="intake-icon-wrap">{icon}</div>
      {hasActions && (
        <div className="intake-actions">
          {actions.map((amount) => (
            <button key={amount} onClick={() => onAdjust(amount)} type="button">
              {formatSignedAmount(amount, actionDigits)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function CappuccinoIcon() {
  return <Art name="coffee" />
}
function WineGlassIcon() {
  return <Art name="alcohol" />
}
function ClockIcon() {
  return <Art name="clock" />
}
function BankIcon() {
  return <Art name="sunrise" />
}
function NutrientIcon() {
  return <Art name="citrus" />
}
function MealIcon() {
  return <Art name="meal" />
}
function PantryIcon() {
  return <Art name="pantry" />
}
function BodyIcon() {
  return <Art name="body" />
}
function BristolTypeShape({ type }) {
  return <Art className="stool-art" name={'stool' + (type || 4)} />
}
function ScoreAllocator({ help, label, onChange, value }) {
  return (
    <label className="score-allocator">
      <span>
        <strong>{label}</strong>
        <em>{value}/10</em>
      </span>
      <input
        aria-label={`${label} ${value} out of 10`}
        max="10"
        min="0"
        onChange={(event) => onChange(Number(event.target.value))}
        onInput={(event) => onChange(Number(event.currentTarget.value))}
        step="1"
        type="range"
        value={value}
      />
      <small>{help}</small>
    </label>
  )
}

function ChoiceButtonGroup({ label, onChange, options, value }) {
  return (
    <fieldset className="choice-button-group">
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <button
            aria-pressed={value === option.id}
            className={value === option.id ? 'selected' : ''}
            key={option.id}
            onClick={() => onChange(option.id)}
            type="button"
          >
            <strong>{option.label}</strong>
            {option.detail && <small>{option.detail}</small>}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function MechanicsChoiceGroup({ label, onChange, options, value }) {
  return (
    <ChoiceButtonGroup
      label={label}
      onChange={onChange}
      options={options}
      value={value}
    />
  )
}

function BristolPicker({ logBowelEvent, onClose }) {
  const phone = usePhone()
  const [step, setStep] = useState('details')
  const [selectedType, setSelectedType] = useState(null)
  const [strainScore, setStrainScore] = useState(0)
  const [painScore, setPainScore] = useState(0)
  const [emptyingQuality, setEmptyingQuality] = useState('')
  const [toiletTime, setToiletTime] = useState('')
  const [repeatTrips, setRepeatTrips] = useState('')
  const [notes, setNotes] = useState('')
  const [mechanics, setMechanics] = useState({
    footstool: '',
    leanedForward: '',
    breathRelaxation: '',
    hardDry: '',
    outletIssue: '',
    tensionNotes: '',
  })
  const selectedMeta = selectedType ? getBristolType(selectedType) : null
  const canSave = selectedType && emptyingQuality && toiletTime && repeatTrips
  const updateMechanics = (key, value) =>
    setMechanics((current) => ({ ...current, [key]: value }))
  const saveEvent = () => {
    if (!canSave) return
    logBowelEvent({
      type: selectedType,
      strainScore,
      painScore,
      emptyingQuality,
      toiletTime,
      repeatTrips,
      notes,
      mechanics,
    })
  }

  if (selectedType) {
    return (
      <div className="bristol-picker bowel-detail-picker">
        <div className="picker-header">
          <strong>Evacuation details</strong>
          <button
            onClick={() => {
              setSelectedType(null)
              setStep('details')
            }}
            type="button"
          >
            Back
          </button>
        </div>
        <div className={`selected-bristol-card ${selectedMeta.className}`}>
          <BristolTypeShape type={selectedType} />
          <span>
            <strong>Appearance: Type {selectedType}</strong>
            <small>{selectedMeta.label}</small>
          </span>
        </div>
        {phone && (
          <select
            aria-label="Bowel note section"
            value={step}
            onChange={(e) => setStep(e.target.value)}
          >
            <option value="details">Emptying, time & repeat trips</option>
            <option value="scores">Strain, pain & notes</option>
            {strainScore > 5 && <option value="mechanics">Mechanics</option>}
          </select>
        )}
        <div className="bowel-detail-form" data-step={phone ? step : undefined}>
          <ScoreAllocator
            help="0 = no strain, 10 = extreme strain."
            label="Strain"
            onChange={setStrainScore}
            value={strainScore}
          />
          <ScoreAllocator
            help="0 = no pain, 10 = severe pain."
            label="Pain"
            onChange={setPainScore}
            value={painScore}
          />
          <ChoiceButtonGroup
            label="Emptying quality"
            onChange={setEmptyingQuality}
            options={EMPTYING_QUALITY_OPTIONS}
            value={emptyingQuality}
          />
          <ChoiceButtonGroup
            label="Time on toilet"
            onChange={setToiletTime}
            options={TOILET_TIME_OPTIONS}
            value={toiletTime}
          />
          <ChoiceButtonGroup
            label="Repeat trips"
            onChange={setRepeatTrips}
            options={YES_NO_OPTIONS}
            value={repeatTrips}
          />
          {strainScore > 5 && (
            <div className="mechanics-context-panel">
              <p className="eyebrow">Mechanics context</p>
              <div className="mechanics-grid">
                <MechanicsChoiceGroup
                  label="Used footstool / knees elevated"
                  onChange={(value) => updateMechanics('footstool', value)}
                  options={YES_NO_OPTIONS}
                  value={mechanics.footstool}
                />
                <MechanicsChoiceGroup
                  label="Leaned forward"
                  onChange={(value) => updateMechanics('leanedForward', value)}
                  options={YES_NO_OPTIONS}
                  value={mechanics.leanedForward}
                />
                <MechanicsChoiceGroup
                  label="Breath/relaxation helped"
                  onChange={(value) =>
                    updateMechanics('breathRelaxation', value)
                  }
                  options={BREATH_RELAXATION_OPTIONS}
                  value={mechanics.breathRelaxation}
                />
                <MechanicsChoiceGroup
                  label="Felt hard/dry"
                  onChange={(value) => updateMechanics('hardDry', value)}
                  options={YES_NO_OPTIONS}
                  value={mechanics.hardDry}
                />
                <MechanicsChoiceGroup
                  label="Outlet/coordination feel despite soft stool"
                  onChange={(value) => updateMechanics('outletIssue', value)}
                  options={YES_NO_OPTIONS}
                  value={mechanics.outletIssue}
                />
              </div>
              <label className="mechanics-notes">
                <span>Pelvic, hip, jaw, or body tension noticed</span>
                <input
                  onChange={(event) =>
                    updateMechanics('tensionNotes', event.target.value)
                  }
                  placeholder="Optional"
                  type="text"
                  value={mechanics.tensionNotes}
                />
              </label>
            </div>
          )}
          <label className="bowel-notes-field">
            <span>Notes optional</span>
            <input
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Context, timing, anything useful..."
              type="text"
              value={notes}
            />
          </label>
        </div>
        <div className="bowel-detail-actions">
          <button onClick={onClose} type="button">
            Close
          </button>
          <button
            className="primary-action"
            disabled={!canSave}
            onClick={saveEvent}
            type="button"
          >
            Save bowel note
          </button>
        </div>
        {!canSave && (
          <p className="quiet">
            Choose emptying, time, and repeat trips to save the evacuation note.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="bristol-picker">
      <div className="picker-header">
        <strong>Bristol appearance</strong>
        <button onClick={onClose} type="button">
          Close
        </button>
      </div>
      <div className="bristol-options">
        {BRISTOL_TYPES.map((type) => (
          <button
            className={`bristol-option ${type.className}`}
            key={type.id}
            onClick={() => setSelectedType(type.id)}
            type="button"
          >
            <BristolTypeShape type={type.id} />
            <span className="bristol-text">
              <strong>Type {type.id}</strong>
              <span>{type.label}</span>
              <small>{type.tone}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function bodyEventKindLabel(kind) {
  if (kind === 'wellbeing') return 'Mind & energy'
  if (kind === 'hunger') return 'Hunger'
  if (kind === 'energy') return 'Energy'
  if (kind === 'workout') return 'Workout'
  if (kind === 'foodNoise') return 'Food noise'
  if (kind === 'craving') return 'Craving'
  if (kind === 'glp1Symptom') return 'GLP-1'
  if (kind === 'pcosContext') return 'PCOS context'
  return kind
}

function workoutEventSummary(event) {
  const subtype = event.pilatesSubtype ? ` · ${event.pilatesSubtype}` : ''
  return `${event.workoutType || 'Workout'}${subtype} · ${formatAmount(
    event.durationMinutes,
  )} min · RPE ${event.rpe}/10`
}

function Glp1SupportCard({
  deleteGlp1Dose,
  doses,
  logGlp1Dose,
  proteinToday,
  settings,
  updateGlp1DoseTime,
}) {
  const profile = settings.glp1 ?? {}
  const [dose, setDose] = useState(profile.dose ?? '')
  const [site, setSite] = useState(GLP1_INJECTION_SITES[0])
  const proteinFloor = Number(profile.proteinFloorG) || 100
  const proteinMet = Number(proteinToday) >= proteinFloor

  return (
    <div className="glp1-card">
      <div className="glp1-card-header">
        <div>
          <p className="eyebrow">Medication support</p>
          <h3>{profile.medication || 'GLP-1'} mode</h3>
          <p className="quiet">
            Protein floor {formatAmount(proteinFloor)}g -{' '}
            {proteinMet ? 'met today' : 'still gathering'}
          </p>
        </div>
        <span className={`support-pill ${proteinMet ? 'met' : ''}`}>
          {formatAmount(proteinToday, 1)}g protein
        </span>
      </div>

      <div className="glp1-dose-form">
        <label>
          <span>Dose</span>
          <input
            onChange={(event) => setDose(event.target.value)}
            placeholder="e.g. 0.5mg"
            type="text"
            value={dose}
          />
        </label>
        {profile.trackInjectionSite && (
          <label>
            <span>Site</span>
            <select
              onChange={(event) => setSite(event.target.value)}
              value={site}
            >
              {GLP1_INJECTION_SITES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="primary-action"
          onClick={() => logGlp1Dose({ dose, site })}
          type="button"
        >
          Log dose
        </button>
      </div>

      <div className="glp1-dose-strip">
        {doses.length ? (
          doses.map((event) => (
            <div className="glp1-dose-chip" key={event.id}>
              <input
                aria-label={`Time for ${event.medication} dose`}
                className="time-inline-input"
                onChange={(inputEvent) =>
                  updateGlp1DoseTime(event.id, inputEvent.target.value)
                }
                onInput={(inputEvent) =>
                  updateGlp1DoseTime(event.id, inputEvent.currentTarget.value)
                }
                type="time"
                value={event.time}
              />
              <span>
                <strong>{event.medication}</strong>
                <small>
                  {event.dose || 'dose'}
                  {event.site ? `, ${event.site}` : ''}
                </small>
              </span>
              <button
                aria-label={`Delete ${event.medication} dose`}
                onClick={() => deleteGlp1Dose(event.id)}
                type="button"
              >
                x
              </button>
            </div>
          ))
        ) : (
          <p className="quiet">No dose logged for this day yet.</p>
        )}
      </div>
    </div>
  )
}

function PcosContextPicker({ logPcosContextEvent, setMode }) {
  const [periodActive, setPeriodActive] = useState('')
  const [phase, setPhase] = useState('')
  const [symptoms, setSymptoms] = useState([])
  const [irregularityNote, setIrregularityNote] = useState('')
  const [notes, setNotes] = useState('')
  const hasContext =
    periodActive ||
    phase ||
    symptoms.length ||
    irregularityNote.trim() ||
    notes.trim()

  return (
    <div className="body-event-picker pcos-checkin-picker">
      <div className="picker-header">
        <div>
          <strong>PCOS context</strong>
          <small>Optional nutrition context, not cycle prediction.</small>
        </div>
        <button onClick={() => setMode('menu')} type="button">
          Back
        </button>
      </div>
      <SelectableChipGroup
        label="Period active"
        onChange={setPeriodActive}
        options={[
          { id: 'yes', label: 'Yes' },
          { id: 'no', label: 'No' },
          { id: 'unsure', label: 'Unsure' },
        ]}
        value={periodActive}
      />
      <label>
        <span>Approximate phase, if useful</span>
        <select
          onChange={(event) => setPhase(event.target.value)}
          value={phase}
        >
          {PCOS_PHASES.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <SelectableChipGroup
        label="Symptoms worth noting"
        multiple
        onChange={setSymptoms}
        options={PCOS_SYMPTOMS}
        value={symptoms}
      />
      <label>
        <span>Cycle irregularity note</span>
        <input
          onChange={(event) => setIrregularityNote(event.target.value)}
          placeholder="Optional"
          type="text"
          value={irregularityNote}
        />
      </label>
      <label>
        <span>Other context</span>
        <input
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Optional"
          type="text"
          value={notes}
        />
      </label>
      <button
        className="primary-action"
        disabled={!hasContext}
        onClick={() =>
          logPcosContextEvent({
            irregularityNote,
            notes,
            periodActive,
            phase,
            symptoms,
          })
        }
        type="button"
      >
        Save context
      </button>
    </div>
  )
}

function BodyEventPicker({
  currentDate,
  customWorkoutTypes,
  exerciseNames,
  glp1Enabled,
  pcosEnabled,
  logBowelEvent,
  logBodyScoreEvent,
  logCravingEvent,
  logGlp1SymptomEvent,
  logPcosContextEvent,
  logWorkoutEvent,
  mode,
  setMode,
}) {
  const scoreButtons = Array.from({ length: 10 }, (_, index) => index + 1)
  const [hungerNotes, setHungerNotes] = useState('')
  const [energyNotes, setEnergyNotes] = useState('')

  if (mode === 'menu') {
    return (
      <div className="body-event-picker">
        <div className="picker-header">
          <strong>Log body event</strong>
          <button onClick={() => setMode(null)} type="button">
            Close
          </button>
        </div>
        <div className="body-event-menu">
          <button
            aria-label="Log hunger"
            onClick={() => setMode('hunger')}
            type="button"
          >
            <Art name="bread" />
            <strong>Hunger</strong>
          </button>
          <button
            aria-label="Log energy level"
            onClick={() => setMode('energy')}
            type="button"
          >
            <Art name="sunrise" />
            <strong>Energy level</strong>
          </button>
          <button
            aria-label="Log workout"
            onClick={() => setMode('workout')}
            type="button"
          >
            <Art name="boots" />
            <strong>Workout</strong>
          </button>
          <button
            aria-label="Log bowel movement"
            onClick={() => setMode('bowel')}
            type="button"
          >
            <Art name="stool4" />
            <strong>Bowel movement</strong>
          </button>
          <button
            aria-label="Log craving"
            onClick={() => setMode('craving')}
            type="button"
          >
            <Art name="citrus" />
            <strong>Craving</strong>
          </button>
          {glp1Enabled && (
            <button
              aria-label="Log GLP-1 note"
              onClick={() => setMode('glp1Symptom')}
              type="button"
            >
              <Art name="health" />
              <strong>GLP-1 note</strong>
            </button>
          )}
          {pcosEnabled && (
            <button
              aria-label="Log PCOS context"
              onClick={() => setMode('pcosContext')}
              type="button"
            >
              <Art name="moon4" />
              <strong>PCOS context</strong>
            </button>
          )}
        </div>
      </div>
    )
  }

  if (mode === 'bowel') {
    return (
      <BristolPicker
        logBowelEvent={logBowelEvent}
        onClose={() => setMode(null)}
      />
    )
  }

  if (mode === 'workout') {
    return (
      <WorkoutPicker
        currentDate={currentDate}
        customWorkoutTypes={customWorkoutTypes}
        exerciseNames={exerciseNames}
        onBack={() => setMode('menu')}
        onLog={logWorkoutEvent}
      />
    )
  }

  if (mode === 'craving') {
    return (
      <div className="body-event-picker">
        <div className="picker-header">
          <strong>Craving</strong>
          <button onClick={() => setMode('menu')} type="button">
            Back
          </button>
        </div>
        <div className="craving-option-grid">
          {CRAVING_OPTIONS.map((craving) => (
            <button
              key={craving}
              onClick={() => logCravingEvent(craving)}
              type="button"
            >
              {craving}
            </button>
          ))}
        </div>
      </div>
    )
  }

  if (mode === 'glp1Symptom') {
    return (
      <div className="body-event-picker">
        <div className="picker-header">
          <strong>GLP-1 tolerability</strong>
          <button onClick={() => setMode('menu')} type="button">
            Back
          </button>
        </div>
        <div className="glp1-symptom-grid">
          {GLP1_SYMPTOMS.map((symptom) => (
            <button
              key={symptom.id}
              onClick={() => setMode(`glp1Severity:${symptom.id}`)}
              type="button"
            >
              {symptom.label}
            </button>
          ))}
        </div>
      </div>
    )
  }

  if (mode === 'pcosContext') {
    return (
      <PcosContextPicker
        logPcosContextEvent={logPcosContextEvent}
        setMode={setMode}
      />
    )
  }

  if (mode.startsWith('glp1Severity:')) {
    const symptomId = mode.split(':')[1]
    const symptom = GLP1_SYMPTOMS.find((item) => item.id === symptomId)
    return (
      <div className="body-event-picker">
        <div className="picker-header">
          <strong>{symptom?.label ?? 'GLP-1 note'}</strong>
          <button onClick={() => setMode('glp1Symptom')} type="button">
            Back
          </button>
        </div>
        <div className="severity-option-grid">
          {GLP1_SEVERITIES.map((severity) => (
            <button
              key={severity}
              onClick={() => logGlp1SymptomEvent(symptomId, severity)}
              type="button"
            >
              {severity}
            </button>
          ))}
        </div>
      </div>
    )
  }

  if (mode === 'energy') {
    return (
      <div className="body-event-picker">
        <div className="picker-header">
          <strong>Energy</strong>
          <button onClick={() => setMode('menu')} type="button">
            Back
          </button>
        </div>
        <p className="quiet">
          1 depleted, 5 steady, 7 energised, 10 exceptionally energised.
        </p>
        <label className="body-note-field">
          <span>Notes optional</span>
          <input
            onChange={(event) => setEnergyNotes(event.target.value)}
            placeholder="Context, sensations, what was happening..."
            type="text"
            value={energyNotes}
          />
        </label>
        <div className="score-option-grid">
          {scoreButtons.map((score) => (
            <button
              key={score}
              onClick={() => logBodyScoreEvent('energy', score, energyNotes)}
              type="button"
            >
              {score}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="body-event-picker">
      <div className="picker-header">
        <strong>Hunger</strong>
        <button onClick={() => setMode('menu')} type="button">
          Back
        </button>
      </div>
      <p className="quiet">
        1 zero appetite, 5 noticeable, 7 strong, 10 painful or shaky.
      </p>
      <label className="body-note-field">
        <span>Notes optional</span>
        <input
          onChange={(event) => setHungerNotes(event.target.value)}
          placeholder="Context, sensations, what was happening..."
          type="text"
          value={hungerNotes}
        />
      </label>
      <div className="score-option-grid">
        {scoreButtons.map((score) => (
          <button
            key={score}
            onClick={() => logBodyScoreEvent('hunger', score, hungerNotes)}
            type="button"
          >
            {score}
          </button>
        ))}
      </div>
    </div>
  )
}

function BowelTodayTimeline({
  deleteBowelEvent,
  events,
  updateBowelEventTime,
}) {
  if (!events.length) {
    return (
      <div className="bowel-empty">
        <BodyIcon />
        <p className="empty-note">
          No bowel notes yet. Add one when there is something worth noticing.
        </p>
      </div>
    )
  }

  return (
    <div className="bowel-timeline" aria-label="Bowel movement timeline">
      {events.map((event) => {
        const meta = getBristolType(event.type)
        const quality = getBowelEventQuality(event)
        const detailText = bowelEventDetailText(event)
        const mechanicsText = bowelMechanicsText(event)
        return (
          <div
            className={`bowel-chip ${meta.className} quality-${quality.id}`}
            key={event.id}
          >
            <BristolTypeShape type={event.type} />
            <span className="bowel-chip-copy">
              <input
                aria-label={`Time for Type ${event.type}`}
                className="time-inline-input"
                onChange={(inputEvent) =>
                  updateBowelEventTime(event.id, inputEvent.target.value)
                }
                onInput={(inputEvent) =>
                  updateBowelEventTime(event.id, inputEvent.currentTarget.value)
                }
                type="time"
                value={event.time}
              />
              <small>
                <strong>Type {event.type}</strong>
                <em>{quality.label}</em>
              </small>
              <small>{detailText}</small>
              {mechanicsText && <small>{mechanicsText}</small>}
              {event.notes && <small>{event.notes}</small>}
            </span>
            <button
              aria-label={`Delete Type ${event.type} at ${event.time}`}
              onClick={() => deleteBowelEvent(event.id)}
              type="button"
            >
              x
            </button>
          </div>
        )
      })}
    </div>
  )
}

function BodyEventTimeline({ deleteBodyEvent, events, updateBodyEventTime }) {
  if (!events.length) {
    return (
      <p className="empty-note">
        No hunger, energy, workout, craving, or GLP-1 notes yet.
      </p>
    )
  }

  return (
    <div className="body-event-timeline" aria-label="Body event timeline">
      {events.map((event) => (
        <div className={`body-event-chip ${event.kind}`} key={event.id}>
          <span aria-hidden="true" className="body-event-mark">
            {bodyEventKindLabel(event.kind)[0]}
          </span>
          <span>
            <input
              aria-label={`Time for ${bodyEventKindLabel(event.kind)}`}
              className="time-inline-input"
              onChange={(inputEvent) =>
                updateBodyEventTime(event.id, inputEvent.target.value)
              }
              onInput={(inputEvent) =>
                updateBodyEventTime(event.id, inputEvent.currentTarget.value)
              }
              type="time"
              value={event.time}
            />
            <small>
              {event.kind === 'wellbeing'
                ? [
                    event.hunger != null ? `Hunger ${event.hunger}/10` : '',
                    event.mood != null ? `Mood ${event.mood}/10` : '',
                    event.energy != null ? `Energy ${event.energy}/10` : '',
                    event.stress != null ? `Stress ${event.stress}/10` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : event.kind === 'craving'
                  ? event.label
                  : event.kind === 'workout'
                    ? workoutEventSummary(event)
                    : event.kind === 'glp1Symptom'
                      ? `${event.label} ${event.severity}`
                      : event.kind === 'pcosContext'
                        ? pcosCheckinLine(event)
                        : `${bodyEventKindLabel(event.kind)} ${event.score}/10`}
              {event.notes ? ` - ${event.notes}` : ''}
            </small>
          </span>
          <button
            aria-label={`Delete ${bodyEventKindLabel(event.kind)} at ${event.time}`}
            onClick={() => deleteBodyEvent(event.id)}
            type="button"
          >
            x
          </button>
        </div>
      ))}
    </div>
  )
}

function BowelDistributionBars({ distribution }) {
  const max = Math.max(
    1,
    ...BRISTOL_TYPE_IDS.map((id) => distribution[id] ?? 0),
  )

  return (
    <div
      className="bowel-distribution"
      aria-label="Bristol appearance distribution"
    >
      {BRISTOL_TYPE_IDS.map((id) => {
        const count = distribution[id] ?? 0
        const meta = getBristolType(id)
        return (
          <div className={`distribution-bar ${meta.className}`} key={id}>
            <span
              className="distribution-fill"
              style={{ height: `${Math.max(8, (count / max) * 100)}%` }}
            />
            <small>T{id}</small>
            <strong>{count}</strong>
          </div>
        )
      })}
    </div>
  )
}

function ColaStretchCard({ stretch }) {
  const daysLabel = stretch.count === 1 ? 'day' : 'days'
  const levelLabels = {
    rest: 'Ready',
    seed: 'Seed',
    sprout: 'Sprout',
    plant: 'Plant',
    bloom: 'Bloom',
    tree: 'Tree',
  }
  const message = stretch.selectedHasCola
    ? 'Coca-Cola logged on this day. A new stretch can begin with the next logged day.'
    : !stretch.selectedHasFood
      ? stretch.isToday
        ? 'No food logged yet today.'
        : 'No food logged on this day.'
      : stretch.isToday
        ? 'No Coca-Cola logged today so far.'
        : 'No Coca-Cola logged on this day.'

  return (
    <aside
      aria-label="Coca-Cola pause tracker"
      className={`cola-stretch-card level-${stretch.level}`}
    >
      <div className="cola-stretch-scene" aria-hidden="true">
        <div className="cola-can">
          <span />
        </div>
        <div className="stretch-soil" />
        <div className="stretch-plant">
          <span className="leaf leaf-left" />
          <span className="leaf leaf-right" />
          <span className="leaf leaf-top" />
          <span className="bloom-dot" />
        </div>
      </div>
      <div className="cola-stretch-copy">
        <p className="eyebrow">Coca-Cola pause</p>
        <strong>
          {stretch.count} <span>{daysLabel}</span>
        </strong>
        <p>{message}</p>
        <small>
          {levelLabels[stretch.level]} marker
          {stretch.best > 0
            ? ` · best ${stretch.best} ${stretch.best === 1 ? 'day' : 'days'}`
            : ''}
        </small>
      </div>
    </aside>
  )
}

function summariseBodyEvents(events = []) {
  const hunger = events.flatMap((e) =>
    e.kind === 'hunger'
      ? [e]
      : e.kind === 'wellbeing' && e.hunger != null
        ? [{ score: e.hunger }]
        : [],
  )
  const energy = events.flatMap((e) =>
    e.kind === 'energy'
      ? [e]
      : e.kind === 'wellbeing' && e.energy != null
        ? [{ score: e.energy }]
        : [],
  )
  const workouts = events.filter((event) => event.kind === 'workout')
  const foodNoise = events.filter((event) => event.kind === 'foodNoise')
  const cravings = events.filter((event) => event.kind === 'craving')
  const glp1Symptoms = events.filter((event) => event.kind === 'glp1Symptom')
  const pcosContexts = events.filter((event) => event.kind === 'pcosContext')
  const avg = (items) =>
    items.length
      ? Math.round(
          (items.reduce((sum, event) => sum + (Number(event.score) || 0), 0) /
            items.length) *
            10,
        ) / 10
      : null

  return {
    hungerAverage: avg(hunger),
    energyAverage: avg(energy),
    workouts,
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
    total: events.length,
  }
}

function BowelWeekPanel({ pcosEnabled, week }) {
  const mostCommon = week.mostCommonBowelType
    ? getBristolType(week.mostCommonBowelType)
    : null
  const visibleBodyEvents = pcosEnabled
    ? week.bodyEvents
    : week.bodyEvents.filter((event) => event.kind !== 'pcosContext')
  const bodySummary = summariseBodyEvents(visibleBodyEvents)
  const bowelQualitySummary = summariseBowelQuality(week.bowelEvents)

  return (
    <div className="bowel-week-content">
      <div className="bowel-week-summary">
        <strong>{week.bowelEvents.length}</strong>
        <span>
          total, {week.daysWithBowelEntries} / 7 days
          {mostCommon ? `, appearance mode T${mostCommon.id}` : ''}
        </span>
      </div>
      <p className="bowel-quality-line">
        {bowelQualitySignalLine(week.bowelEvents)}
      </p>
      <div className="body-summary-strip">
        <span>{bowelQualitySummary.detailsLogged} with evacuation detail</span>
        <span>{bowelQualitySummary.incompleteEvents} incomplete signals</span>
        <span>{bowelQualitySummary.repeatTripEvents} repeat-trip notes</span>
      </div>
      <div className="bowel-week-strip" aria-label="Seven day bowel pattern">
        {week.daily.map((item) => (
          <div className="bowel-week-day" key={item.date}>
            <strong>{item.weekday}</strong>
            <div>
              {item.totals.bowelEvents.length ? (
                item.totals.bowelEvents.map((event) => {
                  const meta = getBristolType(event.type)
                  const quality = getBowelEventQuality(event)
                  return (
                    <span
                      className={`bowel-dot ${meta.className} quality-${quality.id}`}
                      key={event.id}
                      title={`${event.time} Type ${event.type}: ${quality.label}`}
                    >
                      {event.type}
                    </span>
                  )
                })
              ) : (
                <span className="bowel-dot empty" />
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="body-summary-strip">
        <span>Hunger {bodySummary.hungerAverage ?? '-'}/10</span>
        <span>Energy {bodySummary.energyAverage ?? '-'}/10</span>
        <span>
          {bodySummary.workouts.length} workouts · {bodySummary.workoutMinutes}{' '}
          min
        </span>
        <span>{bodySummary.cravings.length} craving signals</span>
        {bodySummary.glp1Symptoms.length > 0 && (
          <span>{bodySummary.glp1Symptoms.length} GLP-1 notes</span>
        )}
        {bodySummary.pcosContexts.length > 0 && (
          <span>{bodySummary.pcosContexts.length} PCOS notes</span>
        )}
      </div>
      {bodySummary.cravings.length > 0 && (
        <div className="craving-chip-list">
          {bodySummary.cravings.map((craving) => (
            <span key={craving}>{craving}</span>
          ))}
        </div>
      )}
      <BowelDistributionBars distribution={week.bowelDistribution} />
    </div>
  )
}

function BowelMonthPanel({ days, month, pcosEnabled }) {
  const mostCommon = month.mostCommonBowelType
    ? getBristolType(month.mostCommonBowelType)
    : null
  const visibleBodyEvents = pcosEnabled
    ? month.bodyEvents
    : month.bodyEvents.filter((event) => event.kind !== 'pcosContext')
  const bodySummary = summariseBodyEvents(visibleBodyEvents)
  const bowelQualitySummary = summariseBowelQuality(month.bowelEvents)

  return (
    <div className="bowel-month-content">
      <div className="month-stats">
        <div>
          <strong>{month.bowelEvents.length}</strong>
          <span>total</span>
        </div>
        <div>
          <strong>{month.daysWithBowelEntries}</strong>
          <span>days</span>
        </div>
        <div>
          <strong>{mostCommon ? `T${mostCommon.id}` : '-'}</strong>
          <span>appearance</span>
        </div>
        <div>
          <strong>{bodySummary.glp1Symptoms.length}</strong>
          <span>GLP-1 notes</span>
        </div>
        <div>
          <strong>{bodySummary.workouts.length}</strong>
          <span>workouts</span>
        </div>
        {bodySummary.pcosContexts.length > 0 && (
          <div>
            <strong>{bodySummary.pcosContexts.length}</strong>
            <span>PCOS notes</span>
          </div>
        )}
      </div>
      <p className="bowel-quality-line">
        {bowelQualitySignalLine(month.bowelEvents)}
      </p>
      <div className="body-summary-strip">
        <span>{bowelQualitySummary.detailsLogged} with evacuation detail</span>
        <span>{bowelQualitySummary.incompleteEvents} incomplete signals</span>
        <span>{bowelQualitySummary.repeatTripEvents} repeat-trip notes</span>
      </div>
      {bodySummary.cravings.length > 0 && (
        <div className="craving-chip-list">
          {bodySummary.cravings.map((craving) => (
            <span key={craving}>{craving}</span>
          ))}
        </div>
      )}
      <div className="bowel-month-grid" aria-label="Monthly bowel calendar">
        {month.dateKeys.map((date) => {
          const events = days[date]?.bowelEvents ?? []
          return (
            <div className="month-day" key={date}>
              <span>{Number(date.slice(-2))}</span>
              <div>
                {events.slice(0, 3).map((event) => {
                  const meta = getBristolType(event.type)
                  const quality = getBowelEventQuality(event)
                  return (
                    <span
                      className={`bowel-dot ${meta.className} quality-${quality.id}`}
                      key={event.id}
                      title={`${formatDate(date, { weekday: null })} ${event.time} Type ${event.type}: ${quality.label}`}
                    >
                      {event.type}
                    </span>
                  )
                })}
                {events.length > 3 && <small>+{events.length - 3}</small>}
              </div>
            </div>
          )
        })}
      </div>
      <BowelDistributionBars distribution={month.bowelDistribution} />
    </div>
  )
}

function FocusRing({ label, target, unit, value }) {
  const percent = percentOf(value, target)
  return (
    <div className="focus-ring" style={{ '--pct': `${percent}%` }}>
      <div>
        {['Protein', 'Fibre'].includes(label) && (
          <Art name={label.toLowerCase()} />
        )}
        <strong>{formatAmount(value, 1)}</strong>
        <span>{unit}</span>
      </div>
      <p>{label}</p>
    </div>
  )
}

function CycleMoon({ day, inferred, onChange }) {
  return (
    <label className="cycle-orb">
      <Art
        name={
          'moon' + Math.min(7, Math.floor((((inferred || 1) - 1) * 8) / 28))
        }
      />
      <span className="cycle-day-entry">
        <input
          aria-label="Cycle day"
          inputMode="numeric"
          min="1"
          onChange={(event) => onChange(event.target.value)}
          placeholder={String(inferred || 'day')}
          type="number"
          value={day}
        />
      </span>
      <p>Cycle</p>
    </label>
  )
}

function WaterGlass({ percent }) {
  return (
    <div className="water-art">
      <Art name="water" />
      <progress value={percent} max="100" aria-label="Water target" />
    </div>
  )
}

function LeafMeter({ count, target }) {
  const total = Math.max(1, Math.min(12, Math.ceil(target)))
  return (
    <div className="leaf-meter" aria-label={`${count} of ${target}`}>
      {Array.from({ length: total }).map((_, index) => (
        <span
          className={index < Math.round(count) ? 'leaf active' : 'leaf'}
          key={index}
        />
      ))}
    </div>
  )
}

function formatPlantName(plant) {
  return plant
    .split(' ')
    .filter(Boolean)
    .map((word) => `${word[0]?.toUpperCase() ?? ''}${word.slice(1)}`)
    .join(' ')
}

function PlantLedger({ plants }) {
  if (!plants.length) {
    return <p className="empty-note">No weekly plants logged yet.</p>
  }

  return (
    <div className="plant-ledger" aria-label="Unique plants this week">
      {plants.map((plant) => (
        <span key={plant}>{formatPlantName(plant)}</span>
      ))}
    </div>
  )
}

function PlantTreeMeter({ plants, target }) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <div className="plant-tree-meter">
      <button
        aria-expanded={isOpen}
        aria-label={`${plants.length} of ${target} unique weekly plants`}
        className="plant-tree-button"
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        <Art
          className="plant-tree"
          name={
            !plants.length
              ? 'bare'
              : plants.length >= target
                ? 'fruit'
                : plants.length >= target / 2
                  ? 'blossom'
                  : 'autumn'
          }
        />
      </button>
      {isOpen && <PlantLedger plants={plants} />}
    </div>
  )
}

function PcosFoodContextDialog({ event, onClose, onSave }) {
  const initialContext = normalisePcosEventContext(event.pcosContext)
  const [eatingDriver, setEatingDriver] = useState(initialContext.eatingDriver)
  const [postMealResponses, setPostMealResponses] = useState(
    initialContext.postMealResponses,
  )
  const [treatSatisfactionScore, setTreatSatisfactionScore] = useState(
    initialContext.treatSatisfactionScore,
  )
  const [cravingContinued, setCravingContinued] = useState(
    initialContext.cravingContinued,
  )
  const [notes, setNotes] = useState(initialContext.notes)
  const isTreat =
    (Number(event.nutrients?.upfDiscretionaryCaloriesKcal) || 0) > 0

  return (
    <Dialog
      label={`PCOS context for ${event.name}`}
      onClose={onClose}
      className="pcos-context-dialog"
    >
      <div className="pcos-context-header">
        <div>
          <p className="eyebrow">Optional context</p>
          <h2>{event.name}</h2>
          <p>Pattern notes, not judgement.</p>
        </div>
        <button aria-label="Close PCOS context" onClick={onClose} type="button">
          x
        </button>
      </div>
      <SelectableChipGroup
        label="What mainly shaped this food choice?"
        onChange={setEatingDriver}
        options={PCOS_EATING_DRIVERS}
        value={eatingDriver}
      />
      <SelectableChipGroup
        label="What did you notice afterwards?"
        multiple
        onChange={setPostMealResponses}
        options={PCOS_POST_MEAL_RESPONSES}
        value={postMealResponses}
      />
      {isTreat && (
        <div className="pcos-treat-context">
          <label>
            <span>Treat satisfaction</span>
            <select
              onChange={(inputEvent) =>
                setTreatSatisfactionScore(inputEvent.target.value)
              }
              value={treatSatisfactionScore}
            >
              <option value="">Not noted</option>
              {Array.from({ length: 10 }, (_, index) => index + 1).map(
                (score) => (
                  <option key={score} value={score}>
                    {score}/10
                  </option>
                ),
              )}
            </select>
          </label>
          <SelectableChipGroup
            label="Did the craving continue?"
            onChange={setCravingContinued}
            options={[
              { id: 'yes', label: 'Yes' },
              { id: 'no', label: 'No' },
            ]}
            value={cravingContinued}
          />
        </div>
      )}
      <label className="pcos-context-notes">
        <span>Anything else worth remembering?</span>
        <input
          onChange={(inputEvent) => setNotes(inputEvent.target.value)}
          placeholder="Optional"
          type="text"
          value={notes}
        />
      </label>
      <div className="pcos-context-actions">
        <button onClick={onClose} type="button">
          Cancel
        </button>
        <button
          className="primary-action"
          onClick={() =>
            onSave({
              cravingContinued,
              eatingDriver,
              notes,
              postMealResponses,
              treatSatisfactionScore,
            })
          }
          type="button"
        >
          Save context
        </button>
      </div>
    </Dialog>
  )
}

function DailyEventLedger({
  bodyEvents = [],
  bowelEvents = [],
  foodEvents = [],
}) {
  const phone = usePhone()
  const items = [
    ...foodEvents.map((event) => ({ ...event, timelineType: 'food' })),
    ...bodyEvents.map((event) => ({ ...event, timelineType: 'body' })),
    ...bowelEvents.map((event) => ({ ...event, timelineType: 'bowel' })),
  ].sort((a, b) =>
    `${a.time}${a.timelineType}`.localeCompare(`${b.time}${b.timelineType}`),
  )

  if (!items.length) {
    return <p className="empty-note">No daily events yet.</p>
  }

  const detail = (event) => {
    if (event.timelineType === 'food') {
      return `${event.type} · ${formatAmount(event.nutrients?.caloriesKcal)} kcal`
    }
    if (event.timelineType === 'bowel') {
      return `Bowel movement · Type ${event.type}`
    }
    if (event.kind === 'workout') return workoutEventSummary(event)
    if (event.kind === 'craving') return `Craving · ${event.label}`
    if (event.kind === 'glp1Symptom') {
      return `GLP-1 · ${event.label} ${event.severity}`
    }
    if (event.kind === 'pcosContext') return pcosCheckinLine(event)
    if (event.kind === 'wellbeing')
      return [
        event.hunger != null ? `Hunger ${event.hunger}/10` : '',
        event.mood != null ? `Mood ${event.mood}/10` : '',
        event.energy != null ? `Energy ${event.energy}/10` : '',
        event.stress != null ? `Stress ${event.stress}/10` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    return `${bodyEventKindLabel(event.kind)} ${event.score}/10`
  }

  return (
    <div className="daily-event-ledger">
      <p className="eyebrow">Complete chronology</p>
      <PagedList items={items} size={3}>
        {(slice) => (
          <ol aria-label="All daily events in chronological order">
            {slice.map((event) => (
              <li
                className={`${event.timelineType} ${event.kind ?? event.type}`}
                key={`${event.timelineType}-${event.id}`}
              >
                <time>{event.time}</time>
                <span aria-hidden="true" className="ledger-dot" />
                <div>
                  <strong>
                    {event.timelineType === 'food'
                      ? event.name
                      : event.timelineType === 'bowel'
                        ? 'Body event'
                        : bodyEventKindLabel(event.kind)}
                  </strong>
                  <small>{detail(event)}</small>
                  {event.notes &&
                    (phone ? (
                      <details>
                        <summary>Notes</summary>
                        <small>{event.notes}</small>
                      </details>
                    ) : (
                      <small>{event.notes}</small>
                    ))}
                </div>
              </li>
            ))}
          </ol>
        )}
      </PagedList>
    </div>
  )
}

function VineTimeline({
  deleteEvent,
  editEvent,
  events,
  openDuplicateEvent,
  pcosEnabled,
  updateFoodEventPcosContext,
  updateFoodEventSatiety,
  updateFoodEventTime,
}) {
  const [pcosEvent, setPcosEvent] = useState(null)
  if (events.length === 0) {
    return (
      <p className="empty-note">No food events yet. Start with one note.</p>
    )
  }

  return (
    <>
      <div className="vine-scroll">
        <ol className="vine-list" aria-label="Food event vine timeline">
          {events.map((event, index) => (
            <li
              className={`vine-event ${event.type} ${
                index % 2 === 0 ? 'above' : 'below'
              }`}
              key={event.id}
            >
              <div className="event-body">
                <div>
                  <input
                    aria-label={`Time for ${event.name}`}
                    className="event-time-input"
                    onChange={(inputEvent) =>
                      updateFoodEventTime(event, inputEvent.target.value)
                    }
                    onInput={(inputEvent) =>
                      updateFoodEventTime(event, inputEvent.currentTarget.value)
                    }
                    type="time"
                    value={event.time}
                  />
                  <strong>{event.name}</strong>
                  <small>{event.type}</small>
                </div>
                <div className="event-chips">
                  <span>
                    {formatAmount(event.nutrients.proteinG, 1)}g protein
                  </span>
                  <span>{formatAmount(event.nutrients.fibreG, 1)}g fibre</span>
                  {event.satietyScore && (
                    <span>satiation {event.satietyScore}/10</span>
                  )}
                  {event.plantServings > 0 && (
                    <span>{formatAmount(event.plantServings, 1)} plants</span>
                  )}
                  {Number(event.caffeineMg) > 0 && (
                    <span>{formatAmount(event.caffeineMg)}mg caffeine</span>
                  )}
                  {Number(event.alcoholUnits) > 0 && (
                    <span>{formatUnitCount(event.alcoholUnits)} alcohol</span>
                  )}
                  <span>{formatAmount(event.nutrients.caloriesKcal)} kcal</span>
                  {CALORIE_STREAMS.map((stream) => {
                    const value = Number(event.nutrients?.[stream.id]) || 0
                    return value > 0 ? (
                      <span key={stream.id}>
                        {formatAmount(value)} {stream.shortLabel.toLowerCase()}{' '}
                        kcal
                      </span>
                    ) : null
                  })}
                  {pcosEnabled && pcosEventContextLine(event) && (
                    <span className="pcos-context-chip">
                      {pcosEventContextLine(event)}
                    </span>
                  )}
                </div>
                <div className="event-actions">
                  <label className="satiety-control">
                    <span>Satiation</span>
                    <select
                      onChange={(inputEvent) =>
                        updateFoodEventSatiety(event, inputEvent.target.value)
                      }
                      value={event.satietyScore ?? ''}
                    >
                      <option value="">-</option>
                      {Array.from(
                        { length: 10 },
                        (_, scoreIndex) => scoreIndex + 1,
                      ).map((score) => (
                        <option key={score} value={score}>
                          {score}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button onClick={() => editEvent(event)} type="button">
                    Edit
                  </button>
                  <button
                    onClick={() => openDuplicateEvent(event)}
                    type="button"
                  >
                    Duplicate
                  </button>
                  {pcosEnabled && event.type !== 'supplement' && (
                    <button onClick={() => setPcosEvent(event)} type="button">
                      PCOS note
                    </button>
                  )}
                  <button onClick={() => deleteEvent(event)} type="button">
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
      {pcosEvent && (
        <PcosFoodContextDialog
          event={pcosEvent}
          onClose={() => setPcosEvent(null)}
          onSave={(context) => {
            updateFoodEventPcosContext(pcosEvent, context)
            setPcosEvent(null)
          }}
        />
      )}
    </>
  )
}

function ProgressBar({ label, target, unit = '', value, variant = '' }) {
  const percent = percentOf(value, target)
  const hasTarget = Number(target) > 0
  return (
    <div
      className={`progress-wrap ${hasTarget ? 'with-target' : 'tracked-only'} ${variant}`}
    >
      {label && (
        <div className="progress-label">
          <span>{label}</span>
          <span>
            {hasTarget
              ? `${formatNutrientAmount(value, unit)} / ${formatNutrientAmount(
                  target,
                  unit,
                )}`
              : `${formatNutrientAmount(value, unit)} tracked`}
          </span>
        </div>
      )}
      {hasTarget && (
        <div className="progress-track">
          <span style={{ width: `${percent}%` }} />
        </div>
      )}
    </div>
  )
}

function NutrientGroups({
  foodTotals = {},
  observed,
  nutrients,
  settings,
  supplementTotals = {},
  targetOverrides = {},
  totals,
}) {
  return (
    <div className="nutrient-groups">
      {NUTRIENT_GROUPS.map((group) => {
        const groupNutrients = nutrients
          .filter((nutrient) =>
            group.id === 'macros'
              ? nutrient.group === 'energy' || nutrient.group === 'macros'
              : nutrient.group === group.id,
          )
          .sort((a, b) => {
            if (a.group !== b.group) return a.group === 'energy' ? 1 : -1
            if (a.id === 'proteinG' || b.id === 'proteinG')
              return a.id === 'proteinG' ? -1 : 1
            if (a.id === 'fibreG' || b.id === 'fibreG')
              return a.id === 'fibreG' ? -1 : 1
            return 0
          })
        const rowsWithValues = groupNutrients.filter(
          (nutrient) => Number(totals?.[nutrient.id]) > 0,
        ).length

        return (
          <details className="nutrient-group" key={group.id}>
            <summary>
              <h3>{group.label}</h3>
              <span>
                {rowsWithValues
                  ? `${rowsWithValues} with values`
                  : 'waiting for logs'}
              </span>
            </summary>
            <PagedList items={groupNutrients} size={3}>
              {(slice) => (
                <div className="nutrient-bars">
                  {slice.map((nutrient) => {
                    const isObserved = observed
                      ? Boolean(observed[nutrient.id])
                      : totals?.[nutrient.id] != null
                    const foodValue = isObserved
                      ? foodTotals[nutrient.id]
                      : null
                    const supplementValue = isObserved
                      ? supplementTotals[nutrient.id]
                      : null
                    const totalValue = isObserved
                      ? Number(totals?.[nutrient.id])
                      : null
                    const target =
                      targetOverrides[nutrient.id] ??
                      settings.nutrientTargets[nutrient.id]
                    const hasTarget = Number(target) > 0
                    const isBreakdown = BREAKDOWN_NUTRIENT_IDS.has(nutrient.id)
                    const isZeroValue =
                      totalValue === 0 &&
                      Number(foodValue) === 0 &&
                      Number(supplementValue) === 0

                    return (
                      <div
                        className={[
                          'nutrient-row',
                          hasTarget ? '' : 'tracked-only',
                          isBreakdown ? 'breakdown-detail' : '',
                          isZeroValue ? 'zero-value' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        key={nutrient.id}
                      >
                        <ProgressBar
                          label={nutrient.label}
                          target={target}
                          unit={nutrient.unit}
                          value={totalValue}
                          variant={[
                            nutrient.focus ? 'focus' : '',
                            !hasTarget ? 'tracked-only' : '',
                            isBreakdown ? 'breakdown-detail' : '',
                            hasTarget && totalValue > Number(target)
                              ? 'over-target'
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        />
                        {nutrient.id === 'caloriesKcal' && (
                          <CalorieStreamBar totals={totals} />
                        )}
                        <div className="nutrient-source-split">
                          <span>
                            Food{' '}
                            {formatNutrientAmount(foodValue, nutrient.unit)}
                          </span>
                          <span>
                            Supplements{' '}
                            {formatNutrientAmount(
                              supplementValue,
                              nutrient.unit,
                            )}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </PagedList>
          </details>
        )
      })}
    </div>
  )
}

function PortionDialog({ item, onClose, onSave }) {
  const [amount, setAmount] = useState('1')
  return (
    <Dialog
      label={`Portion for ${item.name}`}
      onClose={onClose}
      className="portion-dialog"
    >
      <div className="dialog-heading">
        <div>
          <p className="eyebrow">A familiar favourite</p>
          <h2>{item.name}</h2>
        </div>
        <button className="text-button" onClick={onClose}>
          Close ×
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (Number(amount) > 0 && Number.isFinite(Number(amount)))
            onSave(Number(amount))
        }}
      >
        <p>
          One regular portion is {item.quantity ?? 1} {item.unit ?? 'portion'}.
          All known nutrition scales with your amount; unknown values stay
          unknown.
        </p>
        <label>
          <span>How many regular portions?</span>
          <input
            autoFocus
            required
            type="number"
            min="0.01"
            max="1000"
            step="any"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <div className="dialog-footer">
          <button className="primary-action" type="submit">
            Log this portion ↗
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export default App

function StoragePanel({ phone, children }) {
  return phone ? (
    <PocketTool title="Storage & exports" art="backup">
      {children}
    </PocketTool>
  ) : (
    <div className="private-pool-note">{children}</div>
  )
}
