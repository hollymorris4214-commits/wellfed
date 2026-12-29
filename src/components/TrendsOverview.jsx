import Art from './Art'
import { CyclePatterns } from './Cycle'
import { useState } from 'react'
import { addDays, formatDate } from '../utils/date'
import { InsightNote } from './WellnessHome'

const hasNumber = (value) =>
  value !== '' && value != null && Number.isFinite(Number(value))
const mean = (values) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null
const METRICS = {
  water: {
    label: 'Water',
    unit: 'ml',
    read: (day) =>
      day?.observations?.waterMl || Number(day?.waterMl) > 0
        ? Number(day?.waterMl) || 0
        : null,
  },
  mood: {
    label: 'Mood',
    unit: '/10',
    read: (day) =>
      mean(
        (day?.bodyEvents ?? [])
          .filter(
            (event) => event.kind === 'wellbeing' && hasNumber(event.mood),
          )
          .map((event) => Number(event.mood)),
      ),
  },
  energy: {
    label: 'Energy',
    unit: '/10',
    read: (day) =>
      mean(
        (day?.bodyEvents ?? [])
          .filter(
            (event) =>
              event.kind === 'energy' ||
              (event.kind === 'wellbeing' && hasNumber(event.energy)),
          )
          .map((event) =>
            Number(event.kind === 'energy' ? event.score : event.energy),
          ),
      ),
  },
  hunger: {
    label: 'Hunger',
    unit: '/10',
    read: (day) =>
      mean(
        (day?.bodyEvents ?? [])
          .flatMap((e) =>
            e.kind === 'hunger'
              ? [e.score]
              : e.kind === 'wellbeing'
                ? [e.hunger]
                : [],
          )
          .filter(hasNumber)
          .map(Number),
      ),
  },
  stress: {
    label: 'Stress',
    unit: '/10',
    read: (day) =>
      mean(
        (day?.bodyEvents ?? [])
          .filter(
            (event) => event.kind === 'wellbeing' && hasNumber(event.stress),
          )
          .map((event) => Number(event.stress)),
      ),
  },
  sleep: {
    label: 'Sleep',
    unit: 'hours',
    read: (day) =>
      hasNumber(day?.movementRecovery?.sleepDurationHours)
        ? Number(day.movementRecovery.sleepDurationHours)
        : null,
  },
  stool: {
    label: 'Stool notes',
    unit: 'notes',
    read: (day) => (day?.bowelEvents?.length ? day.bowelEvents.length : null),
  },
}

export default function TrendsOverview({
  phonePage,
  days,
  settings,
  date,
  insight,
  onExport,
}) {
  const [period, setPeriod] = useState(7)
  const [metric, setMetric] = useState('water')
  if (phonePage === 'cycle')
    return <CyclePatterns days={days} settings={settings} date={date} />
  const definition = METRICS[metric]
  const points = Array.from({ length: period }, (_, index) => {
    const key = addDays(date, index - period + 1)
    return { date: key, value: definition.read(days[key]) }
  })
  const measured = points.filter((point) => point.value != null)
  const average = mean(measured.map((point) => point.value))
  const maximum = Math.max(1, ...measured.map((point) => point.value))
  return (
    <section className="trends-overview">
      <div className="editorial-heading">
        <div>
          <p className="eyebrow">Trends & little discoveries</p>
          <h2>
            <Art name="growth" />
            {phonePage ? 'Daily trends' : 'Listen to your patterns.'}
          </h2>
          <p>What you recorded, with room for what you didn’t.</p>
        </div>
        <button className="secondary-action" onClick={onExport}>
          {phonePage ? 'Export analysis ↗' : 'Download analysis bundle ↗'}
        </button>
      </div>
      <div className="trend-toolbar">
        <label>
          <span>Look at</span>
          <select
            value={metric}
            onChange={(event) => setMetric(event.target.value)}
          >
            {Object.entries(METRICS).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="period-control" aria-label="Trend period">
          {[7, 28].map((value) => (
            <button
              key={value}
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
            >
              {value} days
            </button>
          ))}
        </div>
      </div>
      <div className="trend-chart-heading">
        <h3>{definition.label}, day by day</h3>
        <span>
          {measured.length} of {period} days recorded
        </span>
      </div>
      <div
        className={`fieldbook-chart period-${period}`}
        role="img"
        aria-label={`${definition.label}: ${points.map((point) => `${point.date}: ${point.value == null ? 'not recorded' : point.value + ' ' + definition.unit}`).join('; ')}`}
      >
        {points.map((point, index) => (
          <div
            className={`chart-day ${point.value == null ? 'missing' : ''}`}
            key={point.date}
          >
            <span className="chart-value">
              {point.value == null ? '—' : Math.round(point.value * 10) / 10}
            </span>
            <div className="chart-column">
              <span
                style={{
                  height:
                    point.value == null
                      ? '0%'
                      : `${Math.max(2, (point.value / maximum) * 100)}%`,
                }}
              />
            </div>
            <time>
              {period === 7
                ? formatDate(point.date, { weekday: 'short' }).split(',')[0]
                : index % 4 === 0
                  ? point.date.slice(8)
                  : ''}
            </time>
          </div>
        ))}
      </div>
      <div className="chart-caption">
        <strong>
          {average == null
            ? 'No average yet'
            : `${Math.round(average * 10) / 10} ${definition.unit} on recorded days`}
        </strong>
        <span>
          A dash means no record. A zero is shown only when you recorded zero.
        </span>
      </div>
      {!phonePage && (
        <CyclePatterns days={days} settings={settings} date={date} />
      )}
      <div className="trend-bottom">
        <InsightNote insight={insight} />
        <div className="analysis-explainer">
          <p className="eyebrow">Your notes, made useful</p>
          <h3>The full picture takes a little time.</h3>
          <p>
            Food, digestion, rest and feelings belong together. The analysis
            bundle keeps their dates, sources and gaps intact, so a conversation
            about your patterns starts with the right context.
          </p>
          <p>
            It contains personal records. Download it when you want to review or
            share it; nothing is sent to an AI service automatically.
          </p>
        </div>
      </div>
    </section>
  )
}
