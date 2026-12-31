const hasNumber = (value) =>
  value !== '' && value != null && Number.isFinite(Number(value))
export const mean = (values) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null
export const METRICS = {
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
              (event.kind === 'energy' && hasNumber(event.score)) ||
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
