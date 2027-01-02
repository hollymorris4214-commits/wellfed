import { PagedList } from './Pocket'
import { usePhone } from '../utils/usePhone'
import Art from './Art'
import { useContext, useState } from 'react'
import { PortraitContext } from './portraitContext'
import Dialog from './Dialog'
import { buildFoodEntry } from '../utils/food-entry'
import { timeNow } from '../utils/date'

const numberOrUnknown = (value) =>
  value === '' || value == null ? null : Number(value)
const FOOD_FIELDS = [
  ['caloriesKcal', 'Energy', 'kcal'],
  ['proteinG', 'Protein', 'g'],
  ['fibreG', 'Fibre', 'g'],
]

export default function QuickEntry({
  mode,
  date,
  nutrients,
  item,
  pantryOnly = false,
  onClose,
  onSaveFood,
  onSaveWater,
  onSaveStool,
  onSaveCheckIn,
}) {
  const phone = usePhone()
  const [notePage, setNotePage] = useState(false)
  const [foodPage, setFoodPage] = useState('meal')
  const food = mode === 'food' || mode === 'supplement'
  const { current } = useContext(PortraitContext)
  const [name, setName] = useState(item?.name ?? '')
  const [time, setTime] = useState(item?.time ?? timeNow())
  const [entryDate, setEntryDate] = useState(item?.date ?? date)
  const [entryType, setEntryType] = useState(
    item?.type ?? (mode === 'supplement' ? 'supplement' : 'meal'),
  )
  const [satiety, setSatiety] = useState(item?.satietyScore ?? '')
  const [cycleDay, setCycleDay] = useState(item?.cycleDay ?? '')
  const [amount, setAmount] = useState('250')
  const [quantity, setQuantity] = useState(item?.quantity ?? '1')
  const [unit, setUnit] = useState(item?.unit ?? 'portion')
  const [values, setValues] = useState(item?.nutrients ?? {})
  const [plants, setPlants] = useState((item?.plantFoods ?? []).join(', '))
  const [plantServings, setPlantServings] = useState(item?.plantServings ?? '')
  const [caffeine, setCaffeine] = useState(item?.caffeineMg ?? '')
  const [alcohol, setAlcohol] = useState(item?.alcoholUnits ?? '')
  const [source, setSource] = useState(item?.estimateStatus ?? 'unknown')
  const [sourceChanged, setSourceChanged] = useState(false)
  const [sourceNotes, setSourceNotes] = useState(item?.sourceNotes ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [stool, setStool] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [mood, setMood] = useState('')
  const [energy, setEnergy] = useState('')
  const [hunger, setHunger] = useState('')
  const [stress, setStress] = useState('')
  const [error, setError] = useState('')
  const title = food
    ? pantryOnly
      ? 'A regular for your pantry'
      : item?.id
        ? 'Edit your food note'
        : mode === 'supplement'
          ? 'Note a supplement'
          : 'What did you have?'
    : mode === 'water'
      ? 'A little water break'
      : mode === 'stool'
        ? 'How did it go?'
        : 'How are you feeling?'

  const submit = (event) => {
    event.preventDefault()
    setError('')
    try {
      if (food) {
        if (!name.trim())
          throw new Error('Give this entry a name so you can find it again.')
        if (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0)
          throw new Error('Use a portion amount greater than zero.')
        const nutrientValues = Object.fromEntries(
          nutrients.map((nutrient) => [
            nutrient.id,
            numberOrUnknown(values[nutrient.id]),
          ]),
        )
        const draft = {
          ...item,
          type: entryType,
          name: name.trim(),
          date: entryDate,
          time,
          nutrients: nutrientValues,
          plantFoods: plants
            .split(',')
            .map((plant) => plant.trim())
            .filter(Boolean),
          plantServings: numberOrUnknown(plantServings),
          caffeineMg: numberOrUnknown(caffeine),
          alcoholUnits: numberOrUnknown(alcohol),
          satietyScore: satiety === '' ? '' : Number(satiety),
          cycleDay: cycleDay === '' ? '' : Number(cycleDay),
          sourceNotes,
          notes,
        }
        if (!item || sourceChanged) draft.estimateStatus = source
        const entry = buildFoodEntry(draft, {
          previous: item ?? null,
          nutrients,
          quantity: Number(quantity),
          unit,
          ...(!item || sourceChanged
            ? { source: source === 'unknown' ? 'manual' : source }
            : {}),
        })
        onSaveFood(entry, {
          pantryOnly,
          previousEvent: item?.date ? item : null,
        })
      } else if (mode === 'water') {
        const ml = Number(amount)
        if (!Number.isFinite(ml) || ml <= 0 || ml > 10000)
          throw new Error('Enter an amount between 1 and 10,000 ml.')
        onSaveWater(ml)
      } else if (mode === 'stool') {
        if (!stool)
          throw new Error(
            'Choose the closest description. It does not have to be exact.',
          )
        onSaveStool({
          type: Number(stool),
          strainScore: difficulty,
          notes,
          time,
        })
      } else {
        if (!hunger && !mood && !energy && !stress && !notes.trim())
          throw new Error('Choose one feeling or leave a short note.')
        onSaveCheckIn({
          hunger: numberOrUnknown(hunger),
          mood: numberOrUnknown(mood),
          energy: numberOrUnknown(energy),
          stress: numberOrUnknown(stress),
          notes,
          time,
        })
      }
      onClose()
    } catch (problem) {
      setError(problem.message)
    }
  }

  return (
    <Dialog label={title} onClose={onClose} className="quick-entry-dialog">
      <div className="dialog-heading">
        <div>
          <p className="eyebrow">
            {food
              ? 'Nourishment'
              : mode === 'stool'
                ? 'Digestion'
                : mode === 'water'
                  ? 'Hydration'
                  : 'Mind & body'}
          </p>
          <h2>
            <Art
              name={
                {
                  food: 'meal',
                  supplement: 'vitamins',
                  water: 'water',
                  stool: 'stool4',
                  checkin: 'pond',
                }[mode] || 'journal'
              }
            />
            {title}
          </h2>
        </div>
        <button
          data-autofocus={phone && !food ? true : undefined}
          className="text-button close-button"
          onClick={onClose}
          aria-label="Close entry"
          type="button"
        >
          Close ×
        </button>
      </div>
      <form
        data-food={phone && food ? foodPage : undefined}
        onInvalid={(event) => {
          setNotePage(false)
          if (food) {
            const el = event.target
            setFoodPage(
              el.closest('.nutrition-fold')
                ? 'nutrition'
                : el.closest('.more-nutrients')
                  ? 'extra'
                  : el.closest('.entry-details')
                    ? 'context'
                    : 'meal',
            )
            setError('Check the highlighted entry before saving.')
          }
        }}
        onSubmit={submit}
        data-note={phone && notePage}
      >
        {food && (
          <>
            {phone && (
              <select
                aria-label="Food entry section"
                className="food-page"
                value={foodPage}
                onChange={(e) => setFoodPage(e.target.value)}
              >
                <option value="meal">Food, amount & time</option>
                <option value="nutrition">Nutrition & source</option>
                <option value="context">Plants, drinks & context</option>
                <option value="extra">More nutrients</option>
              </select>
            )}
            <label className="entry-name">
              <span>Food or supplement</span>
              <input
                autoFocus
                required
                maxLength={180}
                placeholder={
                  mode === 'supplement'
                    ? 'e.g. My usual magnesium'
                    : 'e.g. Porridge with blueberries'
                }
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div className="form-row">
              <label>
                <span>Amount</span>
                <input
                  min="0.01"
                  step="any"
                  type="number"
                  inputMode="decimal"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </label>
              <label>
                <span>Unit</span>
                <input
                  maxLength={40}
                  value={unit}
                  onChange={(event) => setUnit(event.target.value)}
                />
              </label>
              <label>
                <span>Time</span>
                <input
                  type="time"
                  required
                  value={time}
                  onChange={(event) => setTime(event.target.value)}
                />
              </label>
            </div>
            <div className="nutrition-fold">
              <p className="field-hint">
                A name is enough to start. Numbers below are totals for this
                whole amount, not per unit. Leave anything you don’t know blank.
              </p>
              <div className="form-row nutrient-basics">
                {FOOD_FIELDS.map(([id, label, unitLabel]) => (
                  <label key={id}>
                    <span>
                      {label} <small>{unitLabel}</small>
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="Not known"
                      value={values[id] ?? ''}
                      onChange={(event) =>
                        setValues({ ...values, [id]: event.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
              <label>
                <span>Where do these numbers come from?</span>
                <select
                  value={source}
                  onChange={(event) => {
                    setSource(event.target.value)
                    setSourceChanged(true)
                  }}
                >
                  {!['unknown', 'label', 'measured', 'estimated'].includes(
                    source,
                  ) && (
                    <option value={source}>
                      Keep existing source ({source})
                    </option>
                  )}
                  <option value="unknown">Not known yet / just a note</option>
                  <option value="label">Packaging or a nutrition label</option>
                  <option value="measured">Measured recipe</option>
                  <option value="estimated">An estimate</option>
                </select>
              </label>
            </div>
            <details className="entry-details" open={phone}>
              <summary>Plants, drinks, context & more nutrients</summary>
              <div className="form-row">
                <label>
                  <span>Date</span>
                  <input
                    required
                    type="date"
                    value={entryDate}
                    onChange={(event) => setEntryDate(event.target.value)}
                  />
                </label>
                <label>
                  <span>Entry type</span>
                  <select
                    value={entryType}
                    onChange={(event) => setEntryType(event.target.value)}
                  >
                    <option value="meal">Meal</option>
                    <option value="snack">Snack</option>
                    <option value="supplement">Supplement</option>
                  </select>
                </label>
                <label>
                  <span>
                    Fullness after eating <small>1–10, optional</small>
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    max="10"
                    step="1"
                    value={satiety}
                    onChange={(event) => setSatiety(event.target.value)}
                  />
                </label>
              </div>
              <div className="form-row">
                <label>
                  <span>
                    Cycle day <small>optional</small>
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    max="366"
                    step="1"
                    value={cycleDay}
                    onChange={(event) => setCycleDay(event.target.value)}
                  />
                </label>
                <label className="span-two">
                  <span>
                    Nutrition source notes <small>optional</small>
                  </span>
                  <textarea
                    rows="2"
                    value={sourceNotes}
                    onChange={(event) => setSourceNotes(event.target.value)}
                  />
                </label>
              </div>
              <label>
                <span>Plants in this meal, separated by commas</span>
                <input
                  placeholder="Oats, blueberries, walnuts"
                  value={plants}
                  onChange={(event) => setPlants(event.target.value)}
                />
              </label>
              <div className="form-row">
                <label>
                  <span>Plant servings</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="Not known"
                    value={plantServings}
                    onChange={(event) => setPlantServings(event.target.value)}
                  />
                </label>
                <label>
                  <span>
                    Caffeine <small>mg</small>
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="Not known"
                    value={caffeine}
                    onChange={(event) => setCaffeine(event.target.value)}
                  />
                </label>
                <label>
                  <span>
                    Alcohol <small>UK units</small>
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="Not known"
                    value={alcohol}
                    onChange={(event) => setAlcohol(event.target.value)}
                  />
                </label>
              </div>
              <PagedList
                size={6}
                items={nutrients.filter(
                  (n) => !FOOD_FIELDS.some(([id]) => id === n.id),
                )}
              >
                {(slice) => (
                  <div className="more-nutrients">
                    {slice.map((nutrient) => (
                      <label key={nutrient.id}>
                        <span>
                          {nutrient.label} <small>{nutrient.unit}</small>
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          placeholder="Not known"
                          value={values[nutrient.id] ?? ''}
                          onChange={(event) =>
                            setValues({
                              ...values,
                              [nutrient.id]: event.target.value,
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                )}
              </PagedList>
            </details>
          </>
        )}
        {mode === 'water' && (
          <>
            <p>Whatever your glass looks like, the little top-ups count.</p>
            <div className="amount-options" aria-label="Water amounts">
              {[150, 250, 500, 750].map((ml) => (
                <button
                  type="button"
                  key={ml}
                  aria-pressed={amount === String(ml)}
                  onClick={() => setAmount(String(ml))}
                >
                  {ml} ml
                </button>
              ))}
            </div>
            <label>
              <span>Amount in millilitres</span>
              <input
                autoFocus={!phone}
                type="number"
                inputMode="decimal"
                min="1"
                max="10000"
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </label>
          </>
        )}
        {mode === 'stool' && (
          <>
            <p>Choose the closest Bristol stool description.</p>
            <div className="stool-options">
              {[
                'Separate hard lumps',
                'Lumpy sausage',
                'Sausage with cracks',
                'Smooth and soft',
                'Soft blobs',
                'Fluffy or mushy',
                'Watery',
              ].map((label, index) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={stool === String(index + 1)}
                  onClick={() => setStool(String(index + 1))}
                >
                  <Art name={'stool' + (index + 1)} />
                  <strong>{index + 1}</strong>
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div className="form-row">
              <label>
                <span>How much effort?</span>
                <select
                  value={difficulty}
                  onChange={(event) => setDifficulty(event.target.value)}
                >
                  <option value="">Not noted</option>
                  <option value="1">Easy · 1/10</option>
                  <option value="4">Some effort · 4/10</option>
                  <option value="7">Difficult · 7/10</option>
                  <option value="10">Very difficult · 10/10</option>
                </select>
              </label>
              <label>
                <span>Time</span>
                <input
                  type="time"
                  required
                  value={time}
                  onChange={(event) => setTime(event.target.value)}
                />
              </label>
            </div>
          </>
        )}
        {mode === 'checkin' && (
          <>
            <p>No right answer. Just a small note about this moment.</p>
            {[
              [
                'Mood',
                mood,
                setMood,
                [
                  'Low',
                  'A little flat',
                  'Somewhere between',
                  'Quite good',
                  'Good',
                ],
              ],
              [
                'Energy',
                energy,
                setEnergy,
                ['Drained', 'Low', 'Steady', 'Lively', 'Full of energy'],
              ],
              [
                'Hunger',
                hunger,
                setHunger,
                ['Not hungry', 'Slight', 'Moderate', 'Very hungry', 'Ravenous'],
              ],
              [
                'Stress',
                stress,
                setStress,
                [
                  'At ease',
                  'A little',
                  'Moderate',
                  'Quite a lot',
                  'Overwhelming',
                ],
              ],
            ].map(([label, value, change, words]) => (
              <fieldset className="feeling-scale" key={label}>
                <legend>
                  <Art
                    name={
                      {
                        Mood: 'pond',
                        Energy: 'sunrise',
                        Stress: 'grasses',
                        Hunger: 'bread',
                      }[label]
                    }
                  />
                  {label}
                  {phone && value && (
                    <span className="scale-word" aria-live="polite">
                      {words[Number(value) / 2 - 1]}
                    </span>
                  )}
                </legend>
                {label === 'Mood' && (
                  <div className="mood-scenes">
                    {['low', 'calm', 'bright']
                      .filter((name) => !current.images || current.images[name])
                      .map((name) => (
                        <Art key={name} name={name} />
                      ))}
                  </div>
                )}
                <div>
                  {words.map((word, index) => (
                    <button
                      type="button"
                      aria-pressed={value === String((index + 1) * 2)}
                      aria-label={
                        phone
                          ? label +
                            ' ' +
                            (index + 1) * 2 +
                            ' out of 10, ' +
                            word
                          : undefined
                      }
                      key={word}
                      onClick={() =>
                        change(
                          value === String((index + 1) * 2)
                            ? ''
                            : String((index + 1) * 2),
                        )
                      }
                    >
                      <span>{(index + 1) * 2}/10</span>
                      {phone ? null : word}
                    </button>
                  ))}
                </div>
                {phone && (
                  <div className="scale-limits">
                    <span>{words[0]}</span>
                    <span>{words.at(-1)}</span>
                  </div>
                )}
              </fieldset>
            ))}
          </>
        )}
        {mode !== 'water' && (
          <label className="optional-entry-note">
            <span>
              {mode === 'checkin'
                ? 'Anything on your mind?'
                : 'A note, if you like'}{' '}
              <small>optional</small>
            </span>
            <textarea
              rows="2"
              maxLength={2000}
              placeholder={
                mode === 'checkin'
                  ? 'What made today feel the way it did?'
                  : 'Anything you would like to remember'
              }
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-footer">
          {phone && mode !== 'water' && (
            <button type="button" onClick={() => setNotePage(!notePage)}>
              {notePage ? '‹ Entry' : notes ? 'Edit note' : '+ Note'}
            </button>
          )}
          <span>
            {food
              ? 'Blank means unknown, never zero.'
              : 'A small observation is enough.'}
          </span>
          <button className="primary-action" type="submit">
            {pantryOnly
              ? 'Save to pantry'
              : item?.id
                ? 'Save changes'
                : 'Save note'}{' '}
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      </form>
    </Dialog>
  )
}
