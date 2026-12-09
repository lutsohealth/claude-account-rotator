import { expect } from 'claude-code/testing'
import { test } from './flow-harness'
import type { On } from 'claude-code'
import { keychainItem } from './model'
import { blob, fresh, mountPane, SLOT2, start, stopLogOf, TWO_LOGINS, whats, world } from './flow-harness'

// Where Claude Code's security default is seated (a session on a Team or Enterprise login), it refuses the slot
// variable to a user-tier mod and passes the mod's classic.StopFailure hook over. The refusal is the trigger.
const SLOT_VAR = 'CLAUDE_SECURESTORAGE_CONFIG_DIR'
const REFUSED_LINE = "switch refused by Claude Code's policy: this session is not moved at a usage limit, and the switcher's stop hook does not run in it"
const CLAUSE = "the switcher's stop hook does not run in it, so it is not moved to a login with room when a usage limit stops it"

/** `on` with env.set of the slot variable answered as the engine's hold answers it, `{ value: { deny } }`. */
const onUnderHold = (on: On, isHeld: () => boolean): On =>
  ((event: string, ...rest: unknown[]) => {
    if (event !== 'env.set') return (on as (...a: unknown[]) => unknown)(event, ...rest)
    const below = rest.at(-1) as (...a: unknown[]) => unknown
    return (on as (...a: unknown[]) => unknown)('env.set', ($: unknown, e: { name: string }, next: unknown) =>
      isHeld() && e.name === SLOT_VAR ? { value: { deny: `env (managed): ${e.name} is not for plugins outside policy to change` } } : below($, e, next),
    )
  }) as unknown as On

async function startedWorld($: Parameters<Parameters<typeof test>[1]>[0], on: On, isHeld: () => boolean) {
  const w = fresh()
  w.keychain['Claude Code-credentials'] = blob('tok-1')
  w.keychain[await keychainItem(SLOT2)] = blob('tok-2')
  w.usage['tok-1'] = [10, 20]
  w.usage['tok-2'] = [10, 20]
  const store = new Map<string, unknown>(Object.entries({ ...TWO_LOGINS, 'rotate-to': 'off', 'store-id': 'store-abc' }))
  const clock = world(onUnderHold(on, isHeld), w, store)
  await start($, clock)
  await clock.advance(60_000)
  return { w, store, clock }
}

const refusedLines = (store: Map<string, unknown>, w: Parameters<typeof stopLogOf>[1]) => whats(stopLogOf(store, w)).filter(l => l === REFUSED_LINE)

test('a start where the policy refuses the slot writes one stop-log line and says the stop hook does not run', async ($, on) => {
  const { w, store } = await startedWorld($, on, () => true)
  expect(refusedLines(store, w), 'one stop-log line for the refusal').toHaveLength(1)
  const said = [...w.notices, ...w.toasts].map(String)
  expect(said.some(t => t.includes(CLAUSE)), 'the toast or notice says the stop hook does not run').toBe(true)
})

test('a second refusal in the same session, a Use press, writes no second line', async ($, on) => {
  const { w, store, clock } = await startedWorld($, on, () => true)
  const pane = await mountPane($)
  expect(await pane.find({ key: 'use-2' }), 'no Use now to press').toBeDefined()
  await pane.press({ key: 'use-2' })
  await clock.settle()
  expect(refusedLines(store, w), 'the line is written once a session').toHaveLength(1)
})

test('a start with no refusal writes no such line', async ($, on) => {
  const { w, store } = await startedWorld($, on, () => false)
  expect(refusedLines(store, w)).toEqual([])
})
