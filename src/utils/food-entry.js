import { NUTRIENTS } from '../data/nutrients'
import { parseWellFedEvent, serializeEventToTemplate } from './parser'
import { createId } from './storage'

const definedFields = (value) =>
  Object.fromEntries(
    Object.entries(value ?? {}).filter(([, field]) => field !== undefined),
  )

/**
 * Build a validated food note without losing fields outside the quick editor.
 * Nutrient values describe the whole stated amount; this helper does not scale them.
 * Omitted options preserve the previous event. Explicit null nutrient values clear
 * an amount to unknown, while an explicit numeric zero remains a known zero.
 */
export function buildFoodEntry(draft, options = {}) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
    throw new Error('A food note must contain named fields.')
  }
  const { previous = null, nutrients = NUTRIENTS } = options
  if (
    draft.nutrients !== undefined &&
    (draft.nutrients === null ||
      typeof draft.nutrients !== 'object' ||
      Array.isArray(draft.nutrients))
  ) {
    throw new Error('Nutrient amounts must be named values.')
  }
  const candidate = {
    ...definedFields(previous),
    ...definedFields(draft),
    nutrients: {
      ...definedFields(previous?.nutrients),
      ...definedFields(draft.nutrients),
    },
  }
  const quantity = options.quantity ?? candidate.quantity ?? 1
  if (
    quantity === '' ||
    !Number.isFinite(Number(quantity)) ||
    Number(quantity) <= 0
  ) {
    throw new Error('Use an amount greater than zero.')
  }
  const unit =
    String(options.unit ?? candidate.unit ?? 'portion').trim() || 'portion'
  const source =
    options.source !== undefined
      ? options.source
      : (candidate.source ?? 'unknown')
  const estimateStatus =
    draft.estimateStatus !== undefined
      ? draft.estimateStatus
      : options.source !== undefined
        ? options.source
        : (candidate.estimateStatus ?? 'unknown')
  const notes = candidate.notes ?? ''
  const sourceNotes = candidate.sourceNotes ?? ''
  if (typeof notes !== 'string' || typeof sourceNotes !== 'string') {
    throw new Error('Notes and source notes must be text.')
  }
  for (const [label, value] of [
    ['Food name', candidate.name],
    ['Event type', candidate.type],
    ['Date', candidate.date],
    ['Time', candidate.time],
    ['Unit', unit],
    ['Source', source],
    ['Estimate status', estimateStatus],
    ...(candidate.plantFoods ?? []).map((plant) => ['Plant name', plant]),
  ]) {
    if (value != null && /[\r\n]/.test(String(value))) {
      throw new Error(
        `${label} must fit on one line. Extra context belongs in notes.`,
      )
    }
  }
  if (candidate.plantFoods != null && !Array.isArray(candidate.plantFoods)) {
    throw new Error('Plant foods must be a list of names.')
  }

  // Multiline notes are user content, not additional template fields. Keep them
  // out of the line parser so text such as "protein_g: 20" cannot alter a value.
  const parsed = parseWellFedEvent(
    serializeEventToTemplate(
      {
        ...candidate,
        source,
        estimateStatus,
        notes: '',
        sourceNotes: '',
      },
      nutrients,
    ),
    nutrients,
  )
  const now = new Date().toISOString()
  const entry = {
    ...candidate,
    ...parsed,
    nutrients: { ...candidate.nutrients, ...parsed.nutrients },
    notes,
    sourceNotes,
    id: previous?.id ?? createId(),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    quantity: Number(quantity),
    unit,
    source,
    estimateStatus,
    timezone:
      candidate.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
  entry.rawText = serializeEventToTemplate(entry, nutrients)
  return entry
}
