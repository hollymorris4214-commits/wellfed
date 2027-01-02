import { usePhone } from '../utils/usePhone'
import { PhoneLog } from './PhoneActions'
import Art from './Art'
import DayProgress from './DayProgress'
import './DayProgress.css'
import Cycle from './Cycle'
import WeekLens from './WeekLens'
import { formatDate } from '../utils/date'

const valueText = (value, unit) =>
  value == null
    ? 'Not noted'
    : `${Math.round(value * 10) / 10}${unit ? ` ${unit}` : ''}`
const known = (value) =>
  value !== '' && value != null && Number.isFinite(Number(value))

export function DayMark({ className = '' }) {
  return <Art name="basket" className={'day-mark ' + className} />
}

export function InsightNote({ insight }) {
  if (!insight) return null
  return (
    <aside className="insight-note">
      <p className="eyebrow">
        <Art name="chamomile" />A small thing to try
      </p>
      <h3>{insight.title}</h3>
      <p>{insight.body}</p>
      {insight.action && (
        <p className="insight-action">
          {typeof insight.action === 'string'
            ? insight.action
            : insight.action.text}
        </p>
      )}
      <details>
        <summary>What this is based on</summary>
        <p>
          These are observations from your notes, not an explanation of cause.
        </p>
        <ul>
          {(Array.isArray(insight.evidence) ? insight.evidence : []).map(
            (evidence, index) => (
              <li key={index}>
                {typeof evidence === 'string'
                  ? evidence
                  : (evidence.description ??
                    evidence.text ??
                    `${evidence.date} · ${evidence.metric === 'waterMl' ? 'water' : evidence.metric === 'recorded-day' ? 'daily notes' : evidence.metric}`)}
              </li>
            ),
          )}
        </ul>
      </details>
    </aside>
  )
}

export default function WellnessHome({
  journalPage,
  season,
  day,
  energyPlan,
  hour,
  days,
  onPeriod,
  onPatterns,
  totals,
  settings,
  pantryItems,
  insight,
  week,
  onLog,
  onWater,
  onRepeat,
  onAdjust,
  onJournal,
  onComplete,
  onEdit,
  onDelete,
  onRemoveRecord,
  onFavourite,
}) {
  const phone = usePhone()
  const panel = journalPage || 'notes'
  const foods = day.events ?? []
  const tree =
    week.uniquePlants.length === 0
      ? 'bare'
      : week.uniquePlants.length >= settings.weeklyUniquePlantsTarget
        ? 'fruit'
        : week.uniquePlants.length >= settings.weeklyUniquePlantsTarget / 2
          ? 'blossom'
          : 'autumn'
  const checkins = (day.bodyEvents ?? []).filter(
    (event) => event.kind === 'wellbeing',
  )
  const lastCheckin = checkins.at(-1)
  const waterKnown =
    Boolean(day.observations?.waterMl) || Number(day.waterMl) > 0
  const observationCount =
    foods.length +
    (day.bowelEvents ?? []).length +
    (day.bodyEvents ?? []).length +
    (day.hydrationEvents ?? []).length
  const favourites = [...pantryItems]
    .sort(
      (a, b) =>
        Number(Boolean(b.favourite)) - Number(Boolean(a.favourite)) ||
        (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
    )
    .slice(0, 3)
  const events = [
    ...foods.map((event) => ({
      ...event,
      category: 'food',
      label: event.name,
    })),
    ...(day.bowelEvents ?? []).map((event) => ({
      ...event,
      category: 'stool',
      label: `Stool · Bristol type ${event.type}`,
    })),
    ...(day.bodyEvents ?? []).map((event) => ({
      ...event,
      category: 'body',
      label:
        event.kind === 'wellbeing'
          ? 'A moment to check in'
          : event.kind === 'workout'
            ? event.workoutType
            : event.kind === 'energy'
              ? 'Energy'
              : event.kind === 'hunger'
                ? 'Hunger'
                : (event.label ?? 'Body note'),
    })),
    ...(day.hydrationEvents ?? []).map((event) => ({
      ...event,
      category: 'water',
      label: `Water · ${event.amountMl} ml`,
    })),
  ].sort((a, b) => b.time.localeCompare(a.time))
  return (
    <div className="fieldbook-home">
      {!journalPage && (
        <>
          {' '}
          <div className="day-heading">
            <div>
              <p className="eyebrow">
                {formatDate(day.date, { weekday: 'long', year: 'numeric' })}
              </p>
              <h2>
                Your week,
                <br />
                <em>at your pace.</em>
              </h2>
              <div className="season-sprig">
                <Art name={season === 'autumn' ? 'autumn-oak' : season} />
                <span>{season}</span>
              </div>
            </div>
            <DayProgress
              hour={hour}
              totals={totals}
              settings={settings}
              energyPlan={energyPlan}
            />
            <div className="day-heading-mark">
              <Art className="day-mark" name={tree} />
              <span>{week.uniquePlants.length} plants since Monday</span>
            </div>
          </div>
          {phone && (
            <PhoneLog
              onLog={onLog}
              onWater={onWater}
              amount={waterKnown ? day.waterMl : null}
              target={settings.waterTargetMl}
              mood={lastCheckin?.mood}
            />
          )}
          <div className="week-and-log">
            <WeekLens days={days} settings={settings} today={day.date} />{' '}
            {!phone && (
              <section
                className="capture-section"
                aria-labelledby="capture-title"
              >
                <div className="section-kicker">
                  <Art name="journal" />
                  <h3 id="capture-title">Make a little note</h3>
                </div>
                <button className="food-capture" onClick={() => onLog('food')}>
                  <span>
                    <Art name="meal" />
                    <strong>Something to eat?</strong>
                  </span>
                  <span className="capture-label">
                    Log food <span aria-hidden="true">↗</span>
                  </span>
                </button>
                <div className="everyday-actions">
                  <button onClick={() => onLog('water')}>
                    <Art name="water" />
                    <strong>Water</strong>
                    <span>A sip or a glass ↗</span>
                  </button>
                  <button onClick={() => onLog('stool')}>
                    <Art name="stool4" />
                    <strong>Stool</strong>
                    <span>A quick gut note ↗</span>
                  </button>
                  <button onClick={() => onLog('checkin')}>
                    <Art
                      name={
                        lastCheckin?.mood == null
                          ? 'body'
                          : lastCheckin.mood < 5
                            ? 'low'
                            : lastCheckin.mood < 8
                              ? 'calm'
                              : 'bright'
                      }
                    />
                    <strong>How I feel</strong>
                    <span>Mind & energy ↗</span>
                  </button>
                </div>
              </section>
            )}
          </div>
          <Cycle
            days={days}
            today={day.date}
            onChange={onPeriod}
            onTrends={onPatterns}
          />
        </>
      )}{' '}
      {(!phone || journalPage) && (
        <div className="fieldbook-columns" data-view={panel}>
          <div className="fieldbook-main">
            <section
              className="familiar-section"
              aria-labelledby="familiar-title"
            >
              <div className="section-kicker">
                <Art name="pantry" />
                <h3 id="familiar-title">The Pantry</h3>
                <button
                  className="text-button"
                  onClick={() => onLog('food', null, true)}
                >
                  Add a regular +
                </button>
              </div>
              {favourites.length ? (
                <div className="familiar-list">
                  {favourites.map((item) => (
                    <div className="familiar-item" key={item.id}>
                      <button
                        className="favourite-button"
                        aria-label={`${item.favourite ? 'Unfavourite' : 'Favourite'} ${item.name}`}
                        aria-pressed={Boolean(item.favourite)}
                        onClick={() => onFavourite(item.id)}
                      >
                        {item.favourite ? '★' : '☆'}
                      </button>
                      <div>
                        <strong>{item.name}</strong>
                        <small>
                          {item.quantity ?? 1} {item.unit ?? 'portion'}
                          {item.estimateStatus === 'estimated'
                            ? ' · estimated'
                            : ''}
                        </small>
                      </div>
                      <button
                        className="text-button"
                        onClick={() => onAdjust(item)}
                      >
                        Portion
                      </button>
                      <button
                        className="repeat-button"
                        onClick={() => onRepeat(item)}
                      >
                        Log again <span aria-hidden="true">↗</span>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="familiar-empty">
                  <span>Save a regular once, then log it in a tap.</span>
                  <button
                    className="text-button"
                    onClick={() => onLog('food', null, true)}
                  >
                    Start your pantry ↗
                  </button>
                </div>
              )}
            </section>
            <section className="daily-thread" aria-labelledby="thread-title">
              <div className="section-kicker">
                <Art name="clock" />
                <h3 id="thread-title">Today’s thread</h3>
                <span className="note-count">
                  {observationCount} {observationCount === 1 ? 'note' : 'notes'}
                </span>
              </div>
              {events.length ? (
                <ol className="thread-list">
                  {events.slice(0, phone ? 3 : 8).map((event) => (
                    <li key={event.id}>
                      <time>{event.time}</time>
                      <div
                        className={`thread-node ${event.category}`}
                        aria-hidden="true"
                      />
                      <div className="thread-content">
                        <strong>{event.label}</strong>
                        {event.category === 'food' && (
                          <span>
                            {known(event.nutrients?.proteinG)
                              ? `${valueText(Number(event.nutrients.proteinG), 'g')} protein`
                              : 'Nutrition not noted'}
                            {event.estimateStatus === 'estimated'
                              ? ' · estimated'
                              : ''}
                          </span>
                        )}
                        {event.kind === 'wellbeing' && (
                          <span>
                            {[
                              event.hunger != null
                                ? `Hunger ${event.hunger}/10`
                                : '',
                              event.mood != null ? `Mood ${event.mood}/10` : '',
                              event.energy != null
                                ? `Energy ${event.energy}/10`
                                : '',
                              event.stress != null
                                ? `Stress ${event.stress}/10`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                        {event.notes && <p>{event.notes}</p>}
                      </div>
                      {event.category === 'food' && (
                        <div className="thread-actions">
                          <button
                            className="text-button"
                            onClick={() => onEdit(event)}
                            aria-label={`Edit ${event.label}`}
                          >
                            Edit
                          </button>
                          <button
                            className="text-button"
                            onClick={() => onDelete(event)}
                            aria-label={`Remove ${event.label}`}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                      {event.category !== 'food' && (
                        <button
                          className="text-button thread-remove"
                          onClick={() => onRemoveRecord(event)}
                          aria-label={`Remove ${event.label}`}
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="thread-empty">
                  <span className="thread-empty-line" aria-hidden="true" />
                  <div>
                    <h4>
                      {phone
                        ? 'Your first note will appear here.'
                        : 'Nothing to catch up on.'}
                    </h4>
                    <p>
                      Your first note can be as simple as a glass of water.
                      There is no perfect way to do this.
                    </p>
                  </div>
                </div>
              )}
              <div className="journal-footer">
                <button className="text-button" onClick={onJournal}>
                  <Art name="journal" />
                  {phone
                    ? events.length > 3
                      ? 'All ' + events.length + ' notes ↗'
                      : 'Timeline ↗'
                    : 'Open the full journal ↗'}
                </button>
                <button
                  className="day-complete"
                  aria-pressed={day.completeness === 'complete'}
                  onClick={onComplete}
                >
                  {day.completeness === 'complete'
                    ? '✓ Day marked complete'
                    : 'Mark day complete'}
                </button>
              </div>
              <p className="field-hint">
                {day.completeness === 'complete'
                  ? 'Marked complete by you. You can still add or change any note.'
                  : 'Your day stays open until you decide it is complete. Gaps are simply gaps.'}
              </p>
            </section>
          </div>
          <aside className="fieldbook-aside">
            {!phone && (
              <section className="water-note">
                <p className="eyebrow">
                  <Art name="water" /> A glass at a time
                </p>
                <div className="water-reading">
                  <strong>
                    {waterKnown
                      ? (Number(day.waterMl) / 1000).toLocaleString('en-GB', {
                          maximumFractionDigits: 2,
                        })
                      : '—'}
                  </strong>
                  <span>
                    {waterKnown ? 'litres noted today' : 'No water noted yet'}
                  </span>
                </div>
                <div
                  className="water-ruler"
                  aria-label={`${day.waterMl ?? 0} ml recorded; reference ${settings.waterTargetMl} ml`}
                >
                  {Array.from({ length: 10 }, (_, index) => (
                    <span
                      key={index}
                      className={
                        Number(day.waterMl) >=
                        ((index + 1) / 10) * settings.waterTargetMl
                          ? 'filled'
                          : ''
                      }
                    />
                  ))}
                </div>
                <p>
                  {settings.waterTargetMl / 1000} L is your chosen reference,
                  not a score.
                </p>
                <div className="water-quick">
                  <button onClick={() => onWater(250)}>+ 250 ml</button>
                  <button
                    className="text-button"
                    onClick={() => onLog('water')}
                  >
                    Another amount ↗
                  </button>
                </div>
              </section>
            )}
            <section className="small-picture">
              <p className="eyebrow">The small picture</p>
              <dl>
                <div>
                  <dt>
                    <Art name="meal" />
                    Nourishment
                  </dt>
                  <dd>
                    {foods.length
                      ? `${foods.length} ${foods.length === 1 ? 'food note' : 'food notes'}`
                      : 'Not noted yet'}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Art name="sunrise" />
                    Energy
                  </dt>
                  <dd>
                    {foods.some((event) => known(event.nutrients?.caloriesKcal))
                      ? valueText(totals.nutrients.caloriesKcal, 'kcal')
                      : 'Not known yet'}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Art name="protein" />
                    Protein
                  </dt>
                  <dd>
                    {foods.some((event) => known(event.nutrients?.proteinG))
                      ? valueText(totals.nutrients.proteinG, 'g')
                      : 'Not known yet'}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Art name="fibre" />
                    Fibre
                  </dt>
                  <dd>
                    {foods.some((event) => known(event.nutrients?.fibreG))
                      ? valueText(totals.nutrients.fibreG, 'g')
                      : 'Not known yet'}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Art className="small-tree" name={tree} />
                    Plants since Monday
                  </dt>
                  <dd>
                    {week.uniquePlants.length
                      ? `${week.uniquePlants.length} different plants`
                      : 'Not noted yet'}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Art name="stool4" />
                    Digestion
                  </dt>
                  <dd>
                    {day.bowelEvents?.length
                      ? `${day.bowelEvents.length} ${day.bowelEvents.length === 1 ? 'stool note' : 'stool notes'}`
                      : 'Not noted yet'}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Art name="pond" />
                    How I feel
                  </dt>
                  <dd>
                    {lastCheckin?.mood != null
                      ? `Mood ${lastCheckin.mood}/10`
                      : checkins.length
                        ? 'Checked in'
                        : 'Not noted yet'}
                  </dd>
                </div>
              </dl>
              <button
                className="text-button"
                onClick={() => onLog('supplement')}
              >
                <Art name="vitamins" />
                Note a supplement ↗
              </button>
            </section>
            <InsightNote insight={insight} />
            <div className="margin-note">
              <span aria-hidden="true">↳</span>
              <p>
                Patterns grow from ordinary days.
                <br />
                Including the messy ones.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
