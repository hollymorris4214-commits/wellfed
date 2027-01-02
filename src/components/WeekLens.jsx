import { usePhone } from '../utils/usePhone'
import { Pages } from './Pocket'
import { useMemo, useState } from 'react'
import { formatDate, parseDateKey, addDays } from '../utils/date'
import { weekLens, wellbeingNote, latestObserved } from '../utils/weekLens'
import Art from './Art'
import Dialog from './Dialog'
import './WeekLens.css'

const short = (date) => formatDate(date, { weekday: null })
const number = new Intl.NumberFormat('en-GB', {
  maximumFractionDigits: 3,
  maximumSignificantDigits: 3,
})
const display = (value, unit) =>
  value == null
    ? '—'
    : number.format(value) + (unit.startsWith('/') ? '' : ' ') + unit
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })

function Measure({ row, dates }) {
  const [open, setOpen] = useState(false)
  const peak = Math.max(...row.values, row.unit === '/10' ? 10 : 0, 1e-8)
  return (
    <>
      <button
        className="lens-measure"
        data-kind={row.group ?? 'body'}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span>
          <Art name={row.art} />
          {row.label}
        </span>
        <span className="lens-bars" aria-hidden="true">
          {row.values.map((value, i) => (
            <i key={dates[i]}>
              {value == null ? (
                '–'
              ) : (
                <b
                  style={{
                    height: Math.max(2, Math.round((25 * value) / peak)),
                  }}
                />
              )}
            </i>
          ))}
        </span>
        <span>
          {display(row.average, row.unit)} <span aria-hidden="true">›</span>
        </span>
      </button>
      {open && (
        <Dialog
          label={row.label + ' by day'}
          className="lens-dialog"
          onClose={() => setOpen(false)}
        >
          <button className="goal-close" onClick={() => setOpen(false)}>
            Done
          </button>
          <h2>{row.label}</h2>
          <p>
            {row.count
              ? display(row.average, row.unit) +
                ' per recorded day on average · ' +
                row.count +
                ' of 7 days'
              : 'No values recorded for these dates.'}
          </p>
          {row.source && <p>{row.source}</p>}
          <dl>
            {dates.map((date, i) => (
              <div key={date}>
                <dt>{formatDate(date)}</dt>
                <dd>{display(row.values[i], row.unit)}</dd>
              </div>
            ))}
          </dl>
          {row.target != null && (
            <p>Daily reference · {display(row.target, row.unit)}</p>
          )}
          {row.previousCount > 0 && (
            <p>
              Previous seven days ({short(addDays(dates[0], -7))} –{' '}
              {short(addDays(dates[0], -1))}) averaged{' '}
              {display(row.previous, row.unit)} across {row.previousCount}{' '}
              recorded {row.previousCount === 1 ? 'day' : 'days'}.
            </p>
          )}
          <p>
            {row.group
              ? 'Totals include recorded food and supplements. Partial days can look lower.'
              : row.unit === '/10'
                ? 'Multiple check-ins on the same day are averaged first.'
                : 'Each bar shows the amount noted that day.'}{' '}
            Dashes are left out of averages.
          </p>
        </Dialog>
      )}
    </>
  )
}

export default function WeekLens({
  days,
  settings,
  today,
  detail = false,
  earlier = false,
}) {
  const phone = usePhone()
  const [expanded, setExpanded] = useState(false)
  const [view, setView] = useState('overview')
  const [historic, setHistoric] = useState(earlier)
  const [group, setGroup] = useState('all')
  const [limit, setLimit] = useState(6)
  const recent = useMemo(
    () => weekLens(days, settings, today),
    [days, settings, today],
  )
  const past = useMemo(() => {
    if (recent.recordedDays) return null
    const last = latestObserved(days, settings, recent.dates[0])
    return last ? weekLens(days, settings, last) : null
  }, [recent, days, settings])
  const last = past?.dates[6]
  const week = historic && past ? past : recent
  const rows =
    view === 'food'
      ? week.food.filter((row) => group === 'all' || row.group === group)
      : week[view].filter((row) => row.count)
  const note =
    view === 'overview'
      ? (wellbeingNote(week.body) ??
        week.overview.find((row) => row.source && row.source.length <= 100)
          ?.source)
      : null
  const { dates, plants } = week
  const tree =
    plants.length >= settings.weeklyUniquePlantsTarget
      ? 'fruit'
      : plants.length >= settings.weeklyUniquePlantsTarget / 2
        ? 'blossom'
        : 'autumn'
  if (phone && !detail)
    return (
      <section className="week-lens glance" aria-label="Last seven days">
        <button className="glance-title" onClick={() => setExpanded(true)}>
          <span>
            {short(dates[0])} – {short(dates[6])}
          </span>
          <strong>Week details ›</strong>
        </button>
        {rows.length > 0 ? (
          <>
            {' '}
            <div className="lens-head">
              <span>Measure</span>
              <span>
                {dates.map((date) => (
                  <time key={date} dateTime={date} title={formatDate(date)}>
                    {weekday.format(parseDateKey(date)).slice(0, 2)}
                  </time>
                ))}
              </span>
              <span>Daily avg.</span>
            </div>
            {rows.map((row) => (
              <Measure key={row.id} row={row} dates={dates} />
            ))}
            <p className="lens-key">
              – No entry · Daily averages include partial days
            </p>
          </>
        ) : (
          <div className="empty-week">
            <Art name="growth" />
            <p>
              {plants.length
                ? plants.length + ' plants recorded this week.'
                : 'Your meals and check-ins will build a seven-day picture here.'}
            </p>
            {last && (
              <button
                onClick={() => {
                  setHistoric(true)
                  setExpanded(true)
                }}
              >
                Earlier notes ›
              </button>
            )}
          </div>
        )}
        {expanded && (
          <Dialog
            label="Week details"
            className="pocket-sheet"
            onClose={() => {
              setExpanded(false)
              setHistoric(false)
            }}
          >
            <header>
              <h2>Your week</h2>
              <button
                data-autofocus
                onClick={() => {
                  setExpanded(false)
                  setHistoric(false)
                }}
              >
                Done
              </button>
            </header>
            <WeekLens
              days={days}
              settings={settings}
              today={today}
              detail
              earlier={historic}
            />
          </Dialog>
        )}
      </section>
    )
  return (
    <section className="week-lens" aria-label="Seven-day overview">
      <div className="lens-top">
        <h3>{historic && last ? 'Earlier notes' : 'Last seven days'}</h3>
        <span>
          {short(dates[0])} – {short(dates[6])}
        </span>
      </div>
      {last && historic && (
        <button
          className="text-button"
          onClick={() => {
            setView('overview')
            setHistoric(false)
          }}
        >
          Back to this week ↗
        </button>
      )}
      {week.recordedDays === 0 ? (
        <div className="lens-empty">
          <Art name="growth" />
          <div>
            <strong>What nourishes you?</strong>
            <p>
              Add nutrients to a meal or check in to see how your nutrients,
              mood and energy vary through the week.
            </p>
            {last && !historic && (
              <button className="text-button" onClick={() => setHistoric(true)}>
                See the week ending{' '}
                {formatDate(last, { weekday: null, year: 'numeric' })} ↗
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="lens-views" role="group" aria-label="Weekly measures">
            {[
              ['overview', 'Overview'],
              ['food', 'Nutrients'],
              ['body', 'Wellbeing'],
            ].map(([key, label]) => (
              <button
                key={key}
                aria-pressed={key === view}
                onClick={() => {
                  setView(key)
                  setLimit(6)
                  setGroup('all')
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {view === 'food' && week.food.length > 0 && (
            <select
              className="nutrient-choice"
              aria-label="Nutrient group"
              value={group}
              onChange={(e) => {
                setGroup(e.target.value)
                setLimit(6)
                setLimit(6)
              }}
            >
              <option value="all">All recorded nutrients</option>
              <option value="macros">Macronutrients</option>
              <option value="vitamins">Vitamins</option>
              <option value="minerals">Minerals</option>
            </select>
          )}
          {!rows.length && view !== 'overview' && (
            <p>
              {view === 'body'
                ? 'Add a check-in, water, sleep or digestion note to see it here.'
                : 'No amounts recorded for this group in these seven days.'}
            </p>
          )}
          {note && <p className="lens-note">{note}</p>}
          {rows.length > 0 && (
            <>
              {' '}
              <div className="lens-head">
                <span>Measure</span>
                <span>
                  {dates.map((date) => (
                    <time key={date} dateTime={date} title={formatDate(date)}>
                      {weekday.format(parseDateKey(date)).slice(0, 2)}
                    </time>
                  ))}
                </span>
                <span>Daily avg.</span>
              </div>
              {rows
                .slice(
                  phone && view === 'food' ? Math.max(0, limit - 6) : 0,
                  view === 'body' ? rows.length : limit,
                )
                .map((row) => (
                  <Measure key={row.id} row={row} dates={dates} />
                ))}
              <p className="lens-key">
                – No entry · Each row has its own scale. Averages include
                partial days.
              </p>
            </>
          )}
          {phone && view === 'food' && (
            <Pages
              page={limit / 6 - 1}
              total={Math.ceil(rows.length / 6)}
              change={(n) => setLimit((n + 1) * 6)}
            />
          )}
          {!phone && view === 'food' && rows.length > limit && (
            <button className="text-button" onClick={() => setLimit(limit + 6)}>
              More nutrients +
            </button>
          )}
          {view === 'overview' && plants.length > 0 && (
            <details className="lens-plants">
              <summary>
                <Art name={tree} />
                {plants.length} different{' '}
                {plants.length === 1 ? 'plant' : 'plants'} in seven days
              </summary>
              <p>{plants.join(', ')}</p>
            </details>
          )}
        </>
      )}
    </section>
  )
}
