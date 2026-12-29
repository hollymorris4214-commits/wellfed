import { it, expect } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import {
  ukSeason,
  portraitSource,
  portraitStore,
  stockPortraits,
} from './portraits'
import { existsSync } from 'node:fs'
it.each([
  ['2028-03-01T00:00:00Z', 'winter', 'spring'],
  ['2028-05-31T23:00:00Z', 'spring', 'summer'],
  ['2028-08-31T23:00:00Z', 'summer', 'autumn'],
  ['2028-12-01T00:00:00Z', 'autumn', 'winter'],
])('changes season at UK midnight %s', (date, before, after) => {
  expect(ukSeason(new Date(Date.parse(date) - 1))).toBe(before)
  expect(ukSeason(new Date(date))).toBe(after)
})
it('includes every portrait state in the app', () => {
  for (const p of stockPortraits)
    for (const state of ['low', 'calm', 'bright', 'body']) {
      expect(existsSync(portraitSource(p, state, 'public/'))).toBe(true)
    }
})
it('remembers selection and custom pictures separately from the journal', async () => {
  const db = new IDBFactory()
  const custom = {
    id: 'a',
    label: 'Example',
    images: { calm: 'picture', low: 'sleepy' },
  }
  await portraitStore({ add: custom, select: 'a' }, db)
  const { current } = await portraitStore(null, db)
  expect(current).toEqual(custom)
  expect(portraitSource(current, 'bright')).toBe('picture')
  expect(portraitSource(current, 'low')).toBe('sleepy')
  await portraitStore({ select: 'rowan' }, db)
  expect((await portraitStore(null, db)).current.label).toBe('Rowan')
  expect(
    (await portraitStore({ remove: 'a', select: 'original' }, db)).profiles,
  ).toEqual(stockPortraits)
  expect((await db.databases()).map((d) => d.name)).toEqual([
    'wellfed-appearance',
  ])
})

it('keeps a local name without changing the original journal key', async () => {
  const db = new IDBFactory()
  await portraitStore({ rename: { id: 'original', label: 'Example' } }, db)
  expect((await portraitStore(null, db)).current).toMatchObject({
    id: 'original',
    label: 'Example',
  })
})
