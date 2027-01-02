import { Pages } from './Pocket'
import { usePhone } from '../utils/usePhone'
import { useState, useMemo } from 'react'
import {
  addDays,
  formatDate,
  formatMonth,
  getWeekStartKey,
  getMonthDates,
} from '../utils/date'
import { cycleHistory, cycleGroups, observedMean } from '../utils/cycle'
import { buildAnalysisBundle } from '../utils/analysis'
import Dialog from './Dialog'
import Art from './Art'

const short = (date) => formatDate(date, { weekday: null })
function Forecast({ history, today }) {
  const { forecast: f, lengths, last } = history
  if (!f)
    return (
      <p>
        {last
          ? 'One more period start for a first estimate.'
          : 'Log two period starts to estimate the next one.'}
      </p>
    )
  return (
    <p>
      {f.to < today ? 'Past estimate' : 'Next period estimate'} ·{' '}
      <strong>{short(f.date)}</strong>
      {f.from !== f.to && (
        <>
          {' '}
          · recent range {short(f.from)} – {short(f.to)}
        </>
      )}
      {lengths.length === 1 ? ' · one interval so far' : ''}
    </p>
  )
}

export default function Cycle({ days, today, onChange, onTrends }) {
  const phone = usePhone()
  const [selected, select] = useState(null)
  const [month, setMonth] = useState(today.slice(0, 7))
  const history = cycleHistory(days, today)
  const { day, period } = history.at(today)
  const { forecast: f, lengths, length } = history
  const dates = getMonthDates(month)
  const first = getWeekStartKey(dates[0])
  const current = history.at(selected || today)
  const note = current.period
  const changeMonth = (delta) => {
    const date = delta < 0 ? addDays(dates[0], -1) : addDays(dates.at(-1), 1)
    setMonth(date.slice(0, 7))
    select(date)
  }
  const open = () => {
    select(today)
    setMonth(today.slice(0, 7))
  }
  const close = () => select(null)
  const save = (value) => onChange(selected, value)
  const status = period?.flow || 'Period started'
  const offerFlow = period || (history.last && day <= 7)
  return (
    <section className="cycle-strip" aria-label="My cycle">
      <Art
        name={
          'moon' +
          (day ? Math.min(7, Math.floor(((day - 1) * 8) / (length || 28))) : 0)
        }
      />
      <div>
        <h3>
          {day ? 'Cycle day ' + day : 'My cycle'}
          {period ? ' · ' + status : ''}
        </h3>
        {phone ? (
          f && (
            <p>
              {f.to < today ? 'Past estimate' : 'Next estimate'} ·{' '}
              {short(f.date)}
            </p>
          )
        ) : (
          <Forecast history={history} today={today} />
        )}
      </div>
      <div className="cycle-actions">
        {!phone && (
          <button
            className="primary-action"
            onClick={offerFlow ? open : () => onChange(today, { start: true })}
          >
            {period?.flow
              ? 'Edit flow'
              : offerFlow
                ? 'Log flow'
                : 'Period started'}
          </button>
        )}
        <button onClick={open}>Calendar</button>
        <button className="text-button" onClick={onTrends}>
          Patterns ↗
        </button>
      </div>
      {selected && (
        <Dialog
          label="Menstrual calendar"
          onClose={close}
          className="cycle-dialog"
        >
          <header>
            <h2>Menstrual calendar</h2>
            <button onClick={close} data-autofocus>
              Done
            </button>
          </header>
          <Forecast history={history} today={today} />
          <header>
            <button aria-label="Previous month" onClick={() => changeMonth(-1)}>
              ‹
            </button>
            <h3 aria-live="polite">{formatMonth(month)}</h3>
            <button aria-label="Next month" onClick={() => changeMonth(1)}>
              ›
            </button>
          </header>
          <div className="calendar-days">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <span key={i}>{d}</span>
            ))}
            {Array.from({ length: 7 }, (_, i) => addDays(first, i))
              .filter((key) => key < dates[0])
              .map((key) => (
                <span key={key} />
              ))}
            {dates.map((date) => {
              const p = days[date]?.period
              const predicted =
                f && date >= today && date >= f.from && date <= f.to && !p
              const tag = p?.start
                ? 'start'
                : p?.flow === 'Spotting'
                  ? 'spot'
                  : p?.flow
                    ? 'flow'
                    : predicted
                      ? 'estimate'
                      : ''
              return (
                <button
                  key={date}
                  className={tag}
                  aria-current={date === today ? 'date' : undefined}
                  aria-pressed={date === selected}
                  aria-label={[
                    formatDate(date),
                    p?.start ? 'Period start' : '',
                    p?.flow,
                    predicted ? 'Estimated start' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => select(date)}
                >
                  {Number(date.slice(-2))}
                  {predicted && date === f.date ? '*' : ''}
                </button>
              )
            })}
          </div>
          <div className="calendar-key">
            <span>Start</span>
            <span>Flow</span>
            <span>Spotting</span>
            <span>Estimate *</span>
          </div>
          <header>
            <strong>
              {formatDate(selected)}
              {selected <= today && current.day ? ' · Day ' + current.day : ''}
            </strong>
            <button onClick={open}>Today</button>
          </header>
          {selected <= today ? (
            <>
              <div className="flow-choices">
                <button
                  aria-pressed={!!note?.start}
                  onClick={() =>
                    save(
                      note?.start
                        ? note.flow
                          ? { flow: note.flow }
                          : null
                        : {
                            start: true,
                            ...(note?.flow && note.flow !== 'Spotting'
                              ? { flow: note.flow }
                              : {}),
                          },
                    )
                  }
                >
                  Period started
                </button>
                {['Light', 'Medium', 'Heavy', 'Spotting'].map((flow) => (
                  <button
                    key={flow}
                    aria-pressed={note?.flow === flow}
                    onClick={() =>
                      save({
                        start: flow !== 'Spotting' && !!note?.start,
                        flow,
                      })
                    }
                  >
                    {flow}
                  </button>
                ))}
              </div>
              <p role="status">
                {note
                  ? [note.start ? 'Period start' : '', note.flow]
                      .filter(Boolean)
                      .join(' · ')
                  : 'No period note'}
                {note && (
                  <button className="text-button" onClick={() => save(null)}>
                    Clear day
                  </button>
                )}
              </p>
            </>
          ) : (
            <p>Choose today or an earlier date to log a period.</p>
          )}
          <details>
            <summary>How estimates work</summary>
            <p>
              Mark the first day of each period. Add flow only on days you want
              to record. Spotting is separate and replaces a start on the same
              date.
            </p>
            <p>
              The next start uses the median of up to six recent gaps. The
              outline spans the shortest to longest gap. Dates can fall outside
              it, especially with irregular cycles or missing notes.
            </p>
            {length && (
              <p>
                Recent gaps in days, shortest first · {lengths.join(', ')}.
                Median rounded to {length} days.
              </p>
            )}
            <p>
              Moon drawings are decorative. Estimates are for planning only.
              They cannot identify fertile days or guide contraception.
            </p>
          </details>
        </Dialog>
      )}
    </section>
  )
}

const measures = [
  ['Mood /10', (d) => d.wellbeing.mood],
  ['Energy /10', (d) => d.wellbeing.energy],
  ['Hunger /10', (d) => d.wellbeing.hunger],
  ['Stools logged', (d) => d.stoolsRecorded || null],
  [
    'Bristol 1–2',
    (d) =>
      d.stoolTypes.length ? d.stoolTypes.filter((t) => t <= 2).length : null,
  ],
  [
    'Bristol 3–4',
    (d) =>
      d.stoolTypes.length
        ? d.stoolTypes.filter((t) => t === 3 || t === 4).length
        : null,
  ],
  [
    'Bristol 5–7',
    (d) =>
      d.stoolTypes.length ? d.stoolTypes.filter((t) => t >= 5).length : null,
  ],
  ['Food energy (kcal)', (d) => d.nutrients.caloriesKcal],
  ['Protein (g)', (d) => d.nutrients.proteinG],
  ['Fibre (g)', (d) => d.nutrients.fibreG],
  ['Water (ml)', (d) => d.waterMl],
]
export function CyclePatterns({ days, settings, date }) {
  const phone = usePhone()
  const [page, setPage] = useState(0)
  const groups = useMemo(
    () =>
      cycleGroups(
        buildAnalysisBundle(days, settings, { endDate: date, windowDays: 180 })
          .daily,
      ),
    [days, settings, date],
  )
  return (
    <section className="cycle-patterns" id="cycle-patterns" tabIndex={-1}>
      <p className="eyebrow">Last 180 days</p>
      <h3>Across your cycle</h3>
      {groups.some((g) => g.entries.length) ? (
        <>
          <p>
            Daily averages by cycle day. Small numbers show how many days you
            recorded each measure. Bristol rows count stools by type on days
            with a recorded type.
          </p>
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                {groups.map((g) => (
                  <th scope="col" key={g.label}>
                    {g.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(phone ? measures.slice(page * 4, page * 4 + 4) : measures).map(
                ([label, read]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {groups.map(({ entries, label }) => {
                      const { value, count } = observedMean(entries, read)
                      return (
                        <td key={label}>
                          {value ?? '—'}
                          {count > 0 && <small> {count}d</small>}
                        </td>
                      )
                    })}
                  </tr>
                ),
              )}
            </tbody>
          </table>
          {phone && (
            <Pages
              page={page}
              total={Math.ceil(measures.length / 4)}
              change={setPage}
            />
          )}
          <p>
            Day 1 is a recorded start. Manual day numbers take precedence on
            other dates. Missing starts can stretch the last column. Gaps are
            excluded, meals may be partial and a pattern alone cannot explain a
            cause.
          </p>
        </>
      ) : (
        <p>
          Mark a period start on Home or add a past one in Calendar. Your
          existing mood, digestion, hunger, energy and food notes will line up
          here automatically.
        </p>
      )}
    </section>
  )
}
