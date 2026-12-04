import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { HOUR, NOW, PANE_PROPS, SLOT3, asDrawn, blob, drawnKeyed, fresh, lineAsShown, start, test, world } from './flow-harness'
import { PANE_COLUMNS } from './view'
import { fingerprint, keychainItem } from './model'
import type { Account, Holder } from '../types'

// A login's holder is reused while its token stands, so a holder saved before the seat was read names none. A Team or
// Enterprise login asks the profile once more for it, and a holder that asked is marked `seatRead`, never asked again.

const ROW_WIDTH = PANE_COLUMNS - 4
const EMAIL = 'three@example.com'

/** Login 3, signed in under `plan`, its holder stored for its current token as `holder` says; one check run. */
async function seatWorld($: Engine, on: Parameters<typeof world>[0], plan: string, holder: Partial<Holder>, more: Record<string, unknown> = {}) {
  const w = fresh()
  w.keychain[await keychainItem(SLOT3)] = blob('tok-3', NOW + 6 * HOUR, plan)
  w.usage['tok-3'] = [40, 60, 10]
  w.seatTiers = { 'tok-3': 'team_standard' }
  const named = { token: await fingerprint('refresh-tok-3'), who: { email: EMAIL, orgId: `org-${EMAIL}`, plan }, ...holder }
  const store = new Map<string, unknown>(Object.entries({ accounts: [{ id: '3', slot: SLOT3, email: EMAIL }], 'rotate-to': 'off', 'holder:3': named, ...more }))
  const clock = world(on, w, store)
  await start($, clock)
  await clock.advance(61_000)
  return { w, store, clock }
}

const accountOf = (store: Map<string, unknown>) => (store.get('accounts') as Account[]).find(a => a.id === '3')
const holderOf = (store: Map<string, unknown>) => store.get('holder:3') as Holder | undefined

async function seatLine($: Engine): Promise<string> {
  const pane = await $.ui.mount({ plugin: 'account-rotator', surface: 'terminal', component: 'Pane', requestId: 'claude-accounts', props: { ...PANE_PROPS, bodyColumns: PANE_COLUMNS } })
  const tree = await pane.drawn()
  await pane.unmount()
  return lineAsShown(asDrawn(drawnKeyed(tree, 'seat-')[0]), ROW_WIDTH)
}

test('a Team login whose holder names no seat reads its profile once: the account and the holder keep the seat, the pane says Standard', async ($, on) => {
  const { w, store } = await seatWorld($, on, 'team', {})
  expect(w.profileCalls).toEqual(['tok-3'])
  expect(accountOf(store)?.seatTier).toBe('team_standard')
  expect(holderOf(store)?.seatRead).toBe(true)
  expect(await seatLine($)).toMatch(/^Standard/)
})

test('a second check of a Team login whose seat was read makes no further profile call', async ($, on) => {
  const { w, clock, store } = await seatWorld($, on, 'team', {})
  await clock.advance(12 * 60_000)
  expect(w.profileCalls).toEqual(['tok-3'])
  expect(accountOf(store)?.seatTier).toBe('team_standard')
})

test('a Team login whose holder is marked seatRead and names no seat makes no profile call', async ($, on) => {
  const { w, store } = await seatWorld($, on, 'team', { seatRead: true })
  expect(w.profileCalls ?? []).toEqual([])
  expect(holderOf(store)?.seatRead).toBe(true)
})

test('a Max login with an old holder makes no profile call', async ($, on) => {
  const { w } = await seatWorld($, on, 'max', {})
  expect(w.profileCalls ?? []).toEqual([])
})

test('a profile re-read under the same token is no new sign-in: the usage due time stands', async ($, on) => {
  const due = { next: NOW + 5 * HOUR, fails: 0, v: 1 }
  const { w, store } = await seatWorld($, on, 'team', {}, { 'usage-due:3': due })
  expect(w.profileCalls).toEqual(['tok-3'])
  expect(store.get('usage-due:3')).toEqual(due)
})
