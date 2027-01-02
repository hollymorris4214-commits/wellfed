import { usePhone } from '../utils/usePhone'
import { useState } from 'react'
import Art from './Art'
import Dialog from './Dialog'
import { formatDate } from '../utils/date'

export function Pages({ page, total, change }) {
  if (total < 2) return null
  return (
    <nav className="pocket-pages" aria-label="Pages">
      <button
        type="button"
        disabled={page === 0}
        aria-label="Previous page"
        onClick={() => change(page - 1)}
      >
        ‹
      </button>
      <span aria-live="polite">
        {page + 1} / {total}
      </span>
      <button
        type="button"
        disabled={page >= total - 1}
        aria-label="Next page"
        onClick={() => change(page + 1)}
      >
        ›
      </button>
    </nav>
  )
}

export function PocketTool({ title, art, children, actions }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        className="pocket-tool"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Art name={art} />
        {title}
      </button>
      {open && (
        <Dialog
          label={title}
          className="pocket-sheet"
          onClose={() => setOpen(false)}
        >
          <header>
            <h2>{title}</h2>
            <button data-autofocus onClick={() => setOpen(false)}>
              Done
            </button>
          </header>
          {actions}
          {children}
        </Dialog>
      )}
    </>
  )
}

const tools = [
  ['timeline', 'Timeline', 'clock'],
  ['body', 'Body notes', 'body'],
  ['nutrients', 'Nutrients', 'citrus'],
  ['fluids', 'Drinks', 'water'],
  ['plants', 'Plants', 'growth'],
  ['movement', 'Movement', 'boots'],
  ['plan', 'Daily goals', 'sunrise'],
  ['bank', 'Energy plan', 'meal'],
  ['import', 'Import', 'journal'],
  ['notes', 'Notes', 'chamomile'],
  ['pantry', 'Regulars', 'pantry'],
  ['summary', 'Summary', 'basket'],
]
export function JournalMenu({
  page,
  change,
  today,
  todayKey,
  selectDate,
  prev,
  next,
  log,
  onComplete,
}) {
  const current = today.date === todayKey
  if (page)
    return (
      <div className="journal-back">
        <button onClick={() => change('')}>‹ Journal</button>
        <span>{formatDate(today.date)}</span>
      </div>
    )
  return (
    <section className="journal-menu">
      <div className="pocket-date">
        <button aria-label="Previous day" onClick={prev}>
          ‹
        </button>
        <label>
          <strong>Journal</strong>
          <span>{formatDate(today.date, { year: 'numeric' })} ▾</span>
          <input
            type="date"
            aria-label="Journal date"
            max={todayKey}
            value={today.date}
            onChange={(e) => {
              if (e.target.value && e.target.value <= todayKey)
                selectDate(e.target.value)
            }}
          />
        </label>
        <button aria-label="Next day" disabled={current} onClick={next}>
          ›
        </button>
      </div>
      <div className="pocket-tools">
        {tools
          .filter(
            ([key]) => current || !['notes', 'pantry', 'summary'].includes(key),
          )
          .map(([key, title, art]) => (
            <button
              className="pocket-tool"
              key={key}
              onClick={() => change(key)}
            >
              <Art name={art} />
              {title}
            </button>
          ))}
      </div>
      {current ? (
        <div className="journal-shortcuts">
          <button onClick={() => log('food')}>+ Food</button>
          <button onClick={() => log('stool')}>+ Stool</button>
          <button onClick={() => log('checkin')}>+ Check in</button>
        </div>
      ) : (
        <button onClick={() => selectDate(todayKey)}>Return to today</button>
      )}
      <button
        className="complete-date"
        aria-pressed={today.completeness === 'complete'}
        onClick={onComplete}
      >
        {today.completeness === 'complete'
          ? '✓ Day complete · Reopen'
          : 'Mark day complete'}
      </button>
    </section>
  )
}

export function PagedList({ items, size, children }) {
  const phone = usePhone()
  const [selected, setSelected] = useState(0)
  if (!phone) return children(items)
  const count = Math.ceil(items.length / size)
  const page = Math.max(0, Math.min(selected, count - 1))
  return (
    <>
      {children(items.slice(page * size, (page + 1) * size))}
      <Pages page={page} total={count} change={setSelected} />
    </>
  )
}
