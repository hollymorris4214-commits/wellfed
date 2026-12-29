import { useState } from 'react'
import Art from './Art'
import Dialog from './Dialog'
import { dailyProgress } from '../utils/dailyProgress'

export default function DayProgress({ totals, settings, energyPlan, hour }) {
  const [open, setOpen] = useState(false)
  const { goals, percent, image, label, expectedPercent } = dailyProgress(
    totals,
    settings,
    energyPlan,
    hour,
  )
  return (
    <>
      <button
        className="day-progress"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Art name={image} />
        <span>{label} ↗</span>
        {percent !== null && <small>{percent}% logged</small>}
      </button>
      {open && (
        <Dialog
          label="Daily goals"
          className="goal-dialog"
          onClose={() => setOpen(false)}
        >
          <button className="goal-close" onClick={() => setOpen(false)}>
            Done
          </button>
          <h2>Daily goals</h2>
          <p>
            {hour < 8
              ? 'An easy start. The pace guide begins at 8 am.'
              : 'Pace guide for now · about ' +
                expectedPercent +
                '% of the day’s goals.'}
          </p>
          <p>
            {percent === null
              ? 'Your progress will appear as you log.'
              : percent + '% of today’s goals logged, on average.'}
          </p>
          {goals.map(({ label, target, unit, amount, ratio }) => (
            <div key={label} className="goal-line">
              <strong>{label}</strong>
              <span>
                {amount == null
                  ? 'Not logged'
                  : Math.round(amount * 10) / 10 + ' ' + unit}{' '}
                {ratio === null ? '· No goal' : ' / ' + target + ' ' + unit}
              </span>
              {ratio !== null && (
                <progress aria-label={label} max="1" value={ratio} />
              )}
            </div>
          ))}
          <p>
            The guide rises gradually from 8 am to 8 pm. Each goal counts
            equally, up to 100%. The portrait brightens at 80% of the current
            pace and stays neutral or brighter all morning. It reflects what
            you’ve logged. Your mood check-ins stay separate.
          </p>
          <p>
            {settings.minimumCalories > 0
              ? 'Your calorie minimum is separate from your energy plan.'
              : 'Your daily energy plan is used until you set a separate minimum.'}{' '}
            Change it in More → Nourishment anchors.
          </p>
        </Dialog>
      )}
    </>
  )
}
