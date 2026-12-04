import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { HOME, HOUR, NOW, PANE_PROPS, SLOT2, SLOT3, asDrawn, blob, drawnKeyed, fresh, lineAsShown, slots as slotsOf, start, test, world } from './flow-harness'
import type { Drawn } from './flow-harness'
import { PANE_COLUMNS } from './view'
import { keychainItem } from './model'
import { REMOVE_CELLS, USE_CELLS } from './accounts-layout'

// The accounts pane groups logins under their email and draws each as a seat line, a usage line and a 5-hour line, on
// columns that hold across every group (hooks/accounts-layout.ts).

/** The pane's row width: its columns less the accounts box's frame (view.tsx's SECTION_FRAME). */
const ROW_WIDTH = PANE_COLUMNS - 4

/** The cells the end of a steady seat line and the resets block of a usage line take. */
const END_CELLS = 14

const keyOf = (n: Drawn) => String(n.props?.key ?? '')

const SLOT4 = `${HOME}/.claude/accounts/4`
const SLOT5 = `${HOME}/.claude/accounts/5`
const GMAIL = 'andres.tuul@gmail.com'
const OTHER = 'other@example.com'

/**
 * The operator's accounts: the gmail address in three organizations (Personal Ultra, Lutso `team_standard`, Lutso Health
 * `team_premium`), one login at another address between the first two, and login 3 in use.
 */
async function operatorsAccounts($: Engine, on: Parameters<typeof world>[0]) {
  const { pane } = await operatorsPane($, on)
  const tree = await pane.drawn()
  await pane.unmount()
  return tree
}

/** The Chrome extension's side of the operator's accounts: the login it is signed in to, the logins a browser answered as, and its profiles. */
type ChromeSide = { account: string; answered: string[]; extensions: string[] }

/** The operator's accounts with the pane mounted on them, and the world it ran in; Claude in Chrome in the window where `chrome` is given. */
async function operatorsPane($: Engine, on: Parameters<typeof world>[0], chrome?: ChromeSide) {
  const w = fresh()
  const slots = { '2': SLOT2, '5': SLOT5, '3': SLOT3, '4': SLOT4 }
  for (const [id, slot] of Object.entries(slots)) w.keychain[await keychainItem(slot)] = blob(`tok-${id}`)
  w.env = { CLAUDE_SECURESTORAGE_CONFIG_DIR: SLOT3 }
  w.owners = { 'tok-2': GMAIL, 'tok-3': GMAIL, 'tok-4': GMAIL, 'tok-5': OTHER }
  w.orgNames = { 'tok-2': `${GMAIL}'s Organization`, 'tok-3': 'Lutso', 'tok-4': 'Lutso Health', 'tok-5': `${OTHER}'s Organization` }
  w.planNames = { 'tok-2': 'Ultra', 'tok-5': 'Ultra' }
  w.seatTiers = { 'tok-3': 'team_standard', 'tok-4': 'team_premium' }
  w.usage = { 'tok-2': [null, 100, 88], 'tok-5': [null, 50, 20], 'tok-3': [40, 100, 88], 'tok-4': [20, 100, 88] }
  // Each login's Fable week resets with its week, so no counter stands beside a Fable percent.
  const weeks = { 'tok-2': NOW + 5 * 24 * HOUR + 14 * HOUR, 'tok-5': NOW + 5 * 24 * HOUR + 17 * HOUR, 'tok-3': NOW + 10.5 * HOUR, 'tok-4': NOW + 9 * HOUR + 22 * 60_000 }
  w.weekResets = Object.fromEntries(Object.entries(weeks).map(([token, at]) => [token, new Date(at).toISOString()]))
  w.fableResetsBy = w.weekResets
  const account = (id: string, email: string) => ({ id, slot: slots[id as keyof typeof slots], email })
  if (chrome !== undefined) w.chrome = { extensions: chrome.extensions.map(id => slots[id as keyof typeof slots]) }
  const chromeStore = chrome === undefined ? {} : { 'chrome-account': chrome.account, 'chrome-accounts': chrome.answered }
  const store = { accounts: [account('2', GMAIL), account('5', OTHER), account('3', GMAIL), account('4', GMAIL)], 'rotate-to': 'off', ...chromeStore }
  const clock = world(on, w, store)
  await start($, clock)
  await clock.advance(61_000)
  const pane = await $.ui.mount({ plugin: 'account-rotator', surface: 'terminal', component: 'Pane', requestId: 'claude-accounts', props: { ...PANE_PROPS, bodyColumns: PANE_COLUMNS } })
  return { pane, w, clock }
}

test('the pane groups the gmail address\' three logins under one bold email, the other address after it, in first-seen order', async ($, on) => {
  const tree = await operatorsAccounts($, on)
  const heads = drawnKeyed(tree, 'head-')
  expect(heads.map(keyOf)).toEqual(['head-2', 'head-5'])
  expect(heads.map(h => lineAsShown(h, ROW_WIDTH).trim())).toEqual([GMAIL, OTHER])
  // The header is brighter than the seats under it: bold, never dim.
  for (const head of heads) {
    const [text] = (head.children ?? []).map(asDrawn)
    expect([keyOf(head), text?.props?.bold, text?.props?.dimColor]).toEqual([keyOf(head), true, undefined])
  }
  expect(drawnKeyed(asDrawn(drawnKeyed(tree, 'group-2')[0]), 'seat-').map(keyOf)).toEqual(['seat-2', 'seat-3', 'seat-4'])
  expect(drawnKeyed(asDrawn(drawnKeyed(tree, 'group-5')[0]), 'seat-').map(keyOf)).toEqual(['seat-5'])
})

test('on every seat line the seat words start on one column, the organizations on one, and [ X ] on the column resets starts on', async ($, on) => {
  const tree = await operatorsAccounts($, on)
  const seats = drawnKeyed(tree, 'seat-').map(s => lineAsShown(s, ROW_WIDTH))
  expect(seats.map(s => s.split(/ {2,}/)[0])).toEqual(['Ultra', 'Standard', 'Premium', 'Ultra'])
  expect(seats.map(s => s.search(/\S/))).toEqual([0, 0, 0, 0])
  // The widest seat word, Standard, and three cells.
  expect(seats.map(s => s.slice(11).search(/\S/))).toEqual([0, 0, 0, 0])
  expect(seats.map(s => s.slice(11).split(/ {2,}/)[0])).toEqual(['Personal', 'Lutso', 'Lutso Health', 'Personal'])
  expect(seats.map(s => s.length)).toEqual([ROW_WIDTH, ROW_WIDTH, ROW_WIDTH, ROW_WIDTH])
  const buttons = seats.map(s => s.slice(ROW_WIDTH - END_CELLS))
  expect(buttons).toEqual(['[ X ]  [ Use ]', '[ X ] ● in use', '[ X ]  [ Use ]', '[ X ]  [ Use ]'])
  const resets = drawnKeyed(tree, 'usage-').map(u => lineAsShown(u, ROW_WIDTH))
  expect(resets.map(u => u.indexOf('resets'))).toEqual([ROW_WIDTH - END_CELLS, ROW_WIDTH - END_CELLS, ROW_WIDTH - END_CELLS, ROW_WIDTH - END_CELLS])
})

test('every steady seat line ends in a Box of one column gap, its X cell 5 wide and its use slot 8 wide, right-aligned', async ($, on) => {
  const tree = await operatorsAccounts($, on)
  const seats = drawnKeyed(tree, 'seat-')
  expect(seats.length).toBe(4)
  for (const seat of seats) {
    const id = keyOf(seat).slice('seat-'.length)
    const [end, x, slot] = [drawnKeyed(seat, 'end-')[0], drawnKeyed(seat, 'x-')[0], drawnKeyed(seat, 'slot-')[0]]
    expect([id, end?.props?.columnGap, end?.props?.flexGrow, end?.props?.justifyContent]).toEqual([id, 1, 1, 'flex-end'])
    expect([id, x?.props?.minWidth]).toEqual([id, REMOVE_CELLS])
    expect([id, slot?.props?.minWidth, slot?.props?.justifyContent]).toEqual([id, USE_CELLS, 'flex-end'])
    expect([REMOVE_CELLS, USE_CELLS]).toEqual([5, 8])
  }
})

test('every reset counter ends on the pane\'s last column, as minutes, hours and minutes, hours, or days and hours', async ($, on) => {
  const tree = await operatorsAccounts($, on)
  const lines = (prefix: string) => drawnKeyed(tree, prefix).map(l => lineAsShown(l, ROW_WIDTH))
  const [usage, five] = [lines('usage-'), lines('five-')]
  expect(usage.map(u => u.length)).toEqual([ROW_WIDTH, ROW_WIDTH, ROW_WIDTH, ROW_WIDTH])
  expect(usage.map(u => u.slice(ROW_WIDTH - END_CELLS).trim())).toEqual(['resets  5d 14h', 'resets     10h', 'resets  9h 21m', 'resets  5d 17h'])
  // The Ultra logins have no 5-hour window, so only the two Team seats draw its line.
  expect(drawnKeyed(tree, 'five-').map(keyOf)).toEqual(['five-3', 'five-4'])
  expect(five.map(f => f.indexOf('resets'))).toEqual([ROW_WIDTH - END_CELLS, ROW_WIDTH - END_CELLS])
  expect(five.map(f => f.length)).toEqual([ROW_WIDTH, ROW_WIDTH])
  expect(five.map(f => f.slice(ROW_WIDTH - END_CELLS).trim())).toEqual(['resets  1h 59m', 'resets  1h 59m'])
})

// ---------------------------------------------------------------- Claude in Chrome in Accounts

/** The width of a seat line's Chrome slot, `[ Connect Chrome ]`, and the cells between it and `[ X ]`. */
const CHROME_SLOT = 18
const CHROME_GAP = 2
const SLOT_STATES = /^ *(\[ Connect Chrome \]|● Chrome in use|◌ Connecting…)? *$/

const CHROME_ON_THREE: ChromeSide = { account: '3', answered: ['3'], extensions: ['3'] }

test('with Claude in Chrome in the window every seat line has the Chrome slot two cells before [ X ], and [ X ], resets and updated keep their columns', async ($, on) => {
  const { pane } = await operatorsPane($, on, CHROME_ON_THREE)
  const tree = await pane.drawn()
  await pane.unmount()
  const seats = drawnKeyed(tree, 'seat-').map(s => lineAsShown(s, ROW_WIDTH))
  const xColumn = ROW_WIDTH - END_CELLS
  expect(seats.map(s => s.length)).toEqual([ROW_WIDTH, ROW_WIDTH, ROW_WIDTH, ROW_WIDTH])
  expect(seats.map(s => s.indexOf('[ X ]'))).toEqual([xColumn, xColumn, xColumn, xColumn])
  expect(seats.map(s => s.slice(xColumn - CHROME_GAP, xColumn))).toEqual(['  ', '  ', '  ', '  '])
  const slotsShown = seats.map(s => s.slice(xColumn - CHROME_GAP - CHROME_SLOT, xColumn - CHROME_GAP))
  expect(slotsShown.every(s => SLOT_STATES.test(s) && s.length === CHROME_SLOT)).toBe(true)
  // The slot says Chrome, so no Chrome word stands in the state and every `updated` starts on one column.
  expect(seats.map(s => s.slice(0, xColumn - CHROME_GAP - CHROME_SLOT).includes('Chrome'))).toEqual([false, false, false, false])
  expect(new Set(seats.map(s => s.indexOf('updated'))).size).toBe(1)
  expect(seats.map(s => s.indexOf('updated'))[0]).toBeGreaterThan(0)
  const resets = drawnKeyed(tree, 'usage-').map(u => lineAsShown(u, ROW_WIDTH).indexOf('resets'))
  expect(resets).toEqual([xColumn, xColumn, xColumn, xColumn])
})

test('a login a browser answered as, and one none did, each offer one Connect Chrome button, its key as it was; the login in use says so', async ($, on) => {
  const { pane } = await operatorsPane($, on, { account: '3', answered: ['3', '4'], extensions: ['3', '4'] })
  expect((await pane.find({ key: 'chrome-try-2' }))?.text).toBe('Connect Chrome')
  expect((await pane.find({ key: 'chrome-try-5' }))?.text).toBe('Connect Chrome')
  expect((await pane.find({ key: 'chrome-use-4' }))?.text).toBe('Connect Chrome')
  expect(await pane.find({ key: 'chrome-use-3' })).toBeUndefined()
  expect(await pane.find({ key: 'chrome-try-3' })).toBeUndefined()
  expect((await pane.find({ key: 'chrome-3' }))?.text).toBe('● Chrome in use')
  await pane.unmount()
})

test('pressing Connect Chrome on a login connects Claude in Chrome as it: the window moves there', async ($, on) => {
  const { pane, w, clock } = await operatorsPane($, on, CHROME_ON_THREE)
  expect(slotsOf(w)).toEqual([])
  await pane.press({ key: 'chrome-try-4' })
  await clock.settle()
  expect(slotsOf(w)).toEqual([SLOT4])
  await pane.unmount()
})

test('with no Chrome extension found yet Accounts says which button to press, and no Chrome section is drawn', async ($, on) => {
  const { pane } = await operatorsPane($, on, { account: '3', answered: [], extensions: [] })
  expect(await pane.find({ type: 'Text', text: 'Press Connect Chrome on the account your Chrome extension is signed in to.' })).toBeDefined()
  expect(await pane.find({ key: 'chrome' })).toBeUndefined()
  expect(await pane.find({ key: 'chrome-others' })).toBeUndefined()
  await pane.unmount()
})

test('once a browser answered as a login the hint is gone, and still no Chrome section is drawn', async ($, on) => {
  const { pane } = await operatorsPane($, on, CHROME_ON_THREE)
  expect(await pane.find({ type: 'Text', text: /^Press Connect Chrome on/ })).toBeUndefined()
  expect(await pane.find({ key: 'chrome' })).toBeUndefined()
  await pane.unmount()
})

test('without Claude in Chrome in the window no seat line has a Chrome slot or a Connect Chrome button', async ($, on) => {
  const { pane } = await operatorsPane($, on)
  expect(await pane.find({ key: 'chrome-try-2' })).toBeUndefined()
  expect(await pane.find({ key: 'chrome-2' })).toBeUndefined()
  expect(await pane.find({ key: 'chrome' })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /Not available in this window/ })).toBeUndefined()
  await pane.unmount()
})
