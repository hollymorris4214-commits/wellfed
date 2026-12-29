import Art from './Art'

export function PhoneSections({ label, items, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="phone-sections">
      {items.map(([id, title, art]) => (
        <button
          key={id}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {art && <Art name={art} />}
          <span>{title}</span>
        </button>
      ))}
    </div>
  )
}

export function PhoneLog({ onLog, onWater, amount, target, mood }) {
  const actions = [
    ['food', 'Food', 'meal'],
    ['water', 'Water', 'water'],
    ['stool', 'Stool', 'stool4'],
    [
      'checkin',
      'Check in',
      mood == null ? 'body' : mood < 5 ? 'low' : mood < 8 ? 'calm' : 'bright',
    ],
  ]
  return (
    <section aria-label="Quick log" className="phone-log">
      <div>
        {actions.map(([mode, label, art]) => (
          <button key={mode} onClick={() => onLog(mode)}>
            <Art name={art} />
            {label}
          </button>
        ))}
      </div>
      <div className="phone-water">
        <button
          onClick={() => onLog('water')}
          aria-label="Water details and other amounts"
        >
          <span>
            {amount == null ? 'Water' : amount + ' ml'}
            {target > 0 ? ' / ' + target + ' ml' : ''}
          </span>
          {target > 0 && (
            <progress
              value={amount ?? 0}
              max={target}
              aria-label="Daily water"
            />
          )}
        </button>
        <button onClick={() => onWater(250)} aria-label="Add 250 ml of water">
          + 250 ml
        </button>
      </div>
    </section>
  )
}
