import { expect, test } from 'claude-code/testing'

import type { Account, RowPart, View } from '../types'
import { EMPTY_VIEW, SAME_RESET_MS, identityFromProfile, withSignIn } from './model'
import { END_CELLS, columnsOf, endText, fiveHourLine, groupAccounts, orgWord, resetCounter, seatLine, seatText, seatWord, usageLine } from './accounts-layout'

const NOW = Date.parse('2026-11-08T16:40:00Z')
const MINUTE = 60_000
const READ_AT = Date.parse('2026-11-08T16:34:00Z')
const WIDTH = 82
/** The column `[ X ]` and the `resets` block start on, at WIDTH. */
const END_COLUMN = WIDTH - END_CELLS

/** A time `d` days, `h` hours and `m` minutes after NOW. */
const ahead = (d: number, h: number, m: number) => new Date(NOW + ((d * 24 + h) * 60 + m) * MINUTE).toISOString()
const text = (parts: readonly RowPart[]) => parts.map(p => p.text).join('')

const GMAIL = 'andres.tuul@gmail.com'
const PERSONAL: Account = { id: '2', slot: '/h/.claude/accounts/2', email: GMAIL, orgId: 'o-own', orgName: `${GMAIL}'s Organization`, plan: 'max', planName: 'Ultra' }
const LUTSO: Account = { id: '3', slot: '/h/.claude/accounts/3', email: GMAIL, orgId: 'o-lutso', orgName: 'Lutso', plan: 'team', seatTier: 'team_standard' }
const LUTSO_HEALTH: Account = { id: '4', slot: '/h/.claude/accounts/4', email: GMAIL, orgId: 'o-health', orgName: 'Lutso Health', plan: 'team', seatTier: 'team_premium' }
const OTHER: Account = { id: '5', slot: '/h/.claude/accounts/5', email: 'other@example.com', orgName: 'Acme', plan: 'pro' }

const ids = (accounts: readonly Account[]) => accounts.map(a => a.id)
const groupsOf = (accounts: readonly Account[]) => groupAccounts(accounts).map(g => ({ header: g.header, ids: ids(g.accounts) }))

/** A view of `accounts`, each read at READ_AT with a week 100% used and a Fable week 88% used, both resetting in 5d 14h. */
function viewOf(accounts: Account[], change: Partial<View> = {}): View {
  const reading = { sevenDay: { pct: 100, resetsAt: ahead(5, 14, 0) }, fable: { pct: 88, resetsAt: ahead(5, 14, 0) }, noFiveHour: true as const, at: READ_AT }
  return {
    ...EMPTY_VIEW,
    accounts,
    activeId: accounts[0]?.id ?? '1',
    health: Object.fromEntries(accounts.map(a => [a.id, { kind: 'ok' as const }])),
    readings: Object.fromEntries(accounts.map(a => [a.id, reading])),
    noFiveHour: Object.fromEntries(accounts.map(a => [a.id, true])),
    readAt: Object.fromEntries(accounts.map(a => [a.id, READ_AT])),
    ...change,
  }
}

// ---------------------------------------------------------------- groups

test('one email with one login is one header and one seat', () => {
  expect(groupsOf([PERSONAL])).toEqual([{ header: GMAIL, ids: ['2'] }])
})

test('one email with a Personal and a Lutso login is one header and two seats', () => {
  expect(groupsOf([PERSONAL, LUTSO])).toEqual([{ header: GMAIL, ids: ['2', '3'] }])
})

test('one email with all three organizations is one header and three seats in store order', () => {
  expect(groupsOf([PERSONAL, LUTSO, LUTSO_HEALTH])).toEqual([{ header: GMAIL, ids: ['2', '3', '4'] }])
  expect(groupsOf([LUTSO_HEALTH, PERSONAL, LUTSO])).toEqual([{ header: GMAIL, ids: ['4', '2', '3'] }])
})

test('an email with an organization left out lists the ones it has, whichever is missing', () => {
  expect(groupsOf([LUTSO, LUTSO_HEALTH])).toEqual([{ header: GMAIL, ids: ['3', '4'] }])
  expect(groupsOf([PERSONAL, LUTSO])).toEqual([{ header: GMAIL, ids: ['2', '3'] }])
  expect(groupsOf([PERSONAL, LUTSO_HEALTH])).toEqual([{ header: GMAIL, ids: ['2', '4'] }])
})

test('logins added one by one grow the group in store order, each step the same one header', () => {
  const steps = [[PERSONAL], [PERSONAL, LUTSO], [PERSONAL, LUTSO, LUTSO_HEALTH]]
  expect(steps.map(accounts => groupsOf(accounts).map(g => g.ids))).toEqual([[['2']], [['2', '3']], [['2', '3', '4']]])
})

test('logins of one email apart in the store form one group at the first one\'s place, the other emails after it', () => {
  expect(groupsOf([PERSONAL, OTHER, LUTSO])).toEqual([
    { header: GMAIL, ids: ['2', '3'] },
    { header: 'other@example.com', ids: ['5'] },
  ])
  expect(groupsOf([OTHER, PERSONAL, LUTSO])).toEqual([
    { header: 'other@example.com', ids: ['5'] },
    { header: GMAIL, ids: ['2', '3'] },
  ])
})

test('emails that differ in case or outer spaces are one group, headed by the first as stored', () => {
  const upper: Account = { ...LUTSO, email: ` ${GMAIL.toUpperCase()} ` }
  expect(groupsOf([PERSONAL, upper])).toEqual([{ header: GMAIL, ids: ['2', '3'] }])
  expect(groupsOf([upper, PERSONAL])).toEqual([{ header: ` ${GMAIL.toUpperCase()} `, ids: ['3', '2'] }])
})

test('logins with no email are a group each, headed as the row names them', () => {
  const normal: Account = { id: '1', slot: '' }
  const waiting: Account = { id: '6', slot: '/h/.claude/accounts/6' }
  const nulled = { id: '7', slot: '/h/.claude/accounts/7', email: null } as unknown as Account
  const blank: Account = { id: '8', slot: '/h/.claude/accounts/8', email: '  ' }
  expect(groupsOf([normal, waiting, nulled, blank, PERSONAL])).toEqual([
    { header: 'your normal account', ids: ['1'] },
    { header: 'not signed in yet', ids: ['6'] },
    { header: 'not signed in yet', ids: ['7'] },
    { header: 'not signed in yet', ids: ['8'] },
    { header: GMAIL, ids: ['2'] },
  ])
})

// ---------------------------------------------------------------- the words

test('the seat word is the seat tier less its team_ or enterprise_, capitalised', () => {
  const word = (seatTier: string) => seatWord({ seatTier }, false)
  expect([word('team_standard'), word('team_premium'), word('enterprise_standard'), word('standard')]).toEqual(['Standard', 'Premium', 'Standard', 'Standard'])
})

test('with no seat tier the seat word is the plan name, else nothing', () => {
  expect(seatWord({ planName: 'Ultra' }, false)).toBe('Ultra')
  expect(seatWord({ plan: 'max', tier: 'default_claude_max_5x' }, false)).toBe('Max')
  expect(seatWord({ plan: 'max' }, true)).toBe('Ultra')
  expect(seatWord({ plan: 'team' }, false)).toBe('Team')
  expect(seatWord({}, false)).toBe('')
  expect(seatWord({ seatTier: '' , planName: 'Ultra' }, false)).toBe('Ultra')
  expect(seatWord({ seatTier: 'team_', planName: 'Ultra' }, false)).toBe('Ultra')
  expect(seatWord({ seatTier: '   ', planName: 'Ultra' }, false)).toBe('Ultra')
  expect(seatWord({ seatTier: ' team_standard ' }, false)).toBe('Standard')
})

test('the seat tier outranks the plan name', () => {
  expect(seatWord({ seatTier: 'team_premium', planName: 'Team', plan: 'team' }, false)).toBe('Premium')
})

test('the org word is Personal for the organization named for the login\'s own email, the company otherwise, else nothing', () => {
  expect(orgWord(PERSONAL)).toBe('Personal')
  expect(orgWord({ email: GMAIL, orgName: `  ${GMAIL.toUpperCase()}'S ORGANIZATION ` })).toBe('Personal')
  expect(orgWord(LUTSO_HEALTH)).toBe('Lutso Health')
  expect(orgWord({ email: GMAIL, orgName: ' Lutso ' })).toBe('Lutso')
  expect(orgWord({ email: GMAIL })).toBe('')
  expect(orgWord({ email: GMAIL, orgName: '  ' })).toBe('')
})

// ---------------------------------------------------------------- the reset counter

test('the reset counter is minutes under an hour', () => {
  const counter = (m: number) => resetCounter(NOW + m * MINUTE, NOW)
  expect([counter(27), counter(0), counter(59), counter(-5)]).toEqual(['27m', '0m', '59m', '0m'])
})

test('the reset counter is hours and minutes from an hour to under ten hours', () => {
  const counter = (m: number) => resetCounter(NOW + m * MINUTE, NOW)
  expect([counter(60), counter(561), counter(599)]).toEqual(['1h 0m', '9h 21m', '9h 59m'])
})

test('the reset counter is whole hours from ten hours to a day, the day included', () => {
  const counter = (m: number) => resetCounter(NOW + m * MINUTE, NOW)
  expect([counter(600), counter(630), counter(1430), counter(1440)]).toEqual(['10h', '11h', '24h', '24h'])
})

test('the reset counter is days and hours past a day', () => {
  const counter = (m: number) => resetCounter(NOW + m * MINUTE, NOW)
  expect([counter(1441), counter(1470), counter((5 * 24 + 14) * 60), counter((6 * 24 + 23) * 60)]).toEqual(['1d 0h', '1d 1h', '5d 14h', '6d 23h'])
})

test('the reset counter rounds a half minute up and reads an ISO time as its instant', () => {
  expect(resetCounter(NOW + 27 * MINUTE + 30_000, NOW)).toBe('28m')
  expect(resetCounter(ahead(0, 9, 21), NOW)).toBe('9h 21m')
})

// ---------------------------------------------------------------- the columns

test('the seat column is the widest seat word and 3, the org column the widest org word and 2, over every login in the pane', () => {
  const view = viewOf([PERSONAL, LUTSO, LUTSO_HEALTH])
  expect(columnsOf(view)).toEqual({ seat: 'Standard'.length + 3, org: 'Lutso Health'.length + 2 })
})

test('a column is 0 where every word in it is empty', () => {
  const bare: Account = { id: '9', slot: '/h/.claude/accounts/9', email: 'bare@example.com' }
  expect(columnsOf(viewOf([bare]))).toEqual({ seat: 0, org: 0 })
  expect(columnsOf(viewOf([{ ...bare, planName: 'Pro' }]))).toEqual({ seat: 'Pro'.length + 3, org: 0 })
  expect(columnsOf(viewOf([{ ...bare, orgName: 'Acme' }]))).toEqual({ seat: 0, org: 'Acme'.length + 2 })
})

test('every seat line puts its seat word, org word and state on the same columns', () => {
  const view = viewOf([PERSONAL, LUTSO, LUTSO_HEALTH, OTHER])
  const lines = view.accounts.map(a => text(seatLine(view, a, WIDTH, 'UTC').parts))
  const [seat, org] = [11, 14]
  expect(lines).toEqual([
    `${'Ultra'.padEnd(seat)}${'Personal'.padEnd(org)}updated 16:34`,
    `${'Standard'.padEnd(seat)}${'Lutso'.padEnd(org)}updated 16:34`,
    `${'Premium'.padEnd(seat)}${'Lutso Health'.padEnd(org)}updated 16:34`,
    `${'Pro'.padEnd(seat)}${'Acme'.padEnd(org)}updated 16:34`,
  ])
})

test('the columns hold across the pane, not just inside one email\'s group', () => {
  const view = viewOf([OTHER, PERSONAL])
  const [one, two] = view.accounts.map(a => text(seatLine(view, a, WIDTH, 'UTC').parts))
  expect(one?.indexOf('updated')).toBe(two?.indexOf('updated'))
})

// ---------------------------------------------------------------- the seat line

test('the state keeps its tone: a sign-in needed and a failed read are warnings', () => {
  const failure = { why: 'the usage call answered HTTP 429 (retry after 60 s)', at: READ_AT + 5 * MINUTE }
  const view = viewOf([PERSONAL, LUTSO], { health: { '2': { kind: 'ok' }, '3': { kind: 'login-needed', why: 'sign-in expired' } }, checkErrors: { '2': failure } })
  const failed = seatLine(view, PERSONAL, WIDTH, 'UTC').parts
  expect(text(failed)).toContain('16:39 Failed to update (HTTP 429)')
  expect(failed.some(p => p.tone === 'warning')).toBe(true)
  const needed = seatLine(view, LUTSO, WIDTH, 'UTC').parts
  expect(needed.at(-1)).toEqual({ text: '⚠ sign in needed', tone: 'warning' })
})

test('a seat line too long for the width shrinks its org and failure words, never the seat word or the end block', () => {
  const long: Account = { ...LUTSO, orgName: 'A Very Long Organization Name Incorporated Worldwide' }
  const failure = { why: 'the usage call answered HTTP 429 (retry after 60 s)', at: READ_AT + 5 * MINUTE }
  const view = viewOf([long], { checkErrors: { '3': failure }, nextAt: { '3': READ_AT + 11 * MINUTE } })
  const line = seatLine(view, long, 80, 'UTC')
  const left = text(line.parts)
  expect([...left].length).toBeLessThanOrEqual(80 - line.end.cells - 2)
  expect(left.startsWith('Standard   ')).toBe(true)
  expect(left).toContain('…')
  expect(endText(line.end)).toBe('[ X ] ● in use')
})

test('a login with no organization word draws no ellipsis where it would stand when the line shrinks', () => {
  const bare: Account = { id: '9', slot: '/h/.claude/accounts/9', email: 'bare@example.com', planName: 'Pro' }
  const failure = { why: 'the usage call answered HTTP 429 (retry after 60 s)', at: READ_AT + 5 * MINUTE }
  const view = viewOf([bare], { checkErrors: { '9': failure }, nextAt: { '9': READ_AT + 11 * MINUTE } })
  // At 64 the line is over its 48 cells after the cause's short form, so the shrink reaches the organization's step.
  const line = seatLine(view, bare, 64, 'UTC')
  expect(text(line.parts)).toContain('Failed to update')
  expect(text(line.parts)).not.toContain('…')
  expect(line.parts.some(p => p.shrink === 'company')).toBe(false)
})

test('a seat line that fits is left whole', () => {
  const view = viewOf([PERSONAL, LUTSO])
  const line = seatLine(view, LUTSO, WIDTH, 'UTC')
  expect(text(line.parts)).toBe(`${'Standard'.padEnd(11)}${'Lutso'.padEnd(10)}updated 16:34`)
})

// ---------------------------------------------------------------- the end block

test('the steady end block is 14 cells: [ X ], one cell, then a use slot of 8 right-aligned', () => {
  const view = viewOf([PERSONAL, LUTSO])
  const use = seatLine(view, LUTSO, WIDTH, 'UTC').end
  const inUse = seatLine(view, PERSONAL, WIDTH, 'UTC').end
  expect([endText(use), use.cells]).toEqual(['[ X ]  [ Use ]', END_CELLS])
  expect([endText(inUse), inUse.cells]).toEqual(['[ X ] ● in use', END_CELLS])
})

test('Claude Code\'s own login has no X: its six cells stay blank so its slot lines up', () => {
  const normal: Account = { id: '1', slot: '', email: GMAIL, orgName: `${GMAIL}'s Organization`, plan: 'max', planName: 'Ultra' }
  const view = viewOf([normal, LUTSO], { activeId: '3' })
  const end = seatLine(view, normal, WIDTH, 'UTC').end
  expect([endText(end), end.cells]).toEqual([`${' '.repeat(7)}[ Use ]`, END_CELLS])
  const active = seatLine(viewOf([normal]), normal, WIDTH, 'UTC').end
  expect(endText(active)).toBe(`${' '.repeat(6)}● in use`)
})

test('a row whose X waits for a second press, or that shows Sign in, signing in or Connecting Chrome, widens its end to the left', () => {
  const base = viewOf([PERSONAL, LUTSO])
  const end = (change: Partial<View>, a: Account) => seatLine({ ...base, ...change }, a, WIDTH, 'UTC').end
  const pressing = end({ removing: '3' }, LUTSO)
  expect([endText(pressing), pressing.cells]).toEqual(['[ Press again to remove ]  [ Use ]', 25 + 1 + 8])
  const signIn = end({ health: { '2': { kind: 'ok' }, '3': { kind: 'login-needed', why: 'expired' } } }, LUTSO)
  expect([endText(signIn), signIn.cells]).toEqual(['[ X ] [ Sign in ]', 5 + 1 + 11])
  const signing = end({ health: { '2': { kind: 'ok' }, '3': { kind: 'logging-in', since: NOW } } }, LUTSO)
  expect([endText(signing), signing.cells]).toEqual([`${' '.repeat(6)}◌ signing in…`, 6 + 13])
  const connecting = end({ chromeConnecting: '2' }, PERSONAL)
  expect([endText(connecting), connecting.cells]).toEqual(['[ X ] ◌ Connecting Chrome…', 5 + 1 + 20])
})

test('a login that is neither in use nor in good health offers no Use, its slot blank', () => {
  const base = viewOf([PERSONAL, LUTSO], { health: {} })
  expect(endText(seatLine(base, LUTSO, WIDTH, 'UTC').end)).toBe('[ X ]'.padEnd(END_CELLS))
})

test('every steady seat line stands [ X ] on column W - 14, and the whole line is W cells', () => {
  const normal: Account = { id: '1', slot: '', email: 'normal@example.com', plan: 'max', planName: 'Ultra' }
  const view = viewOf([normal, PERSONAL, LUTSO, LUTSO_HEALTH, OTHER])
  const lines = view.accounts.map(a => seatText(seatLine(view, a, WIDTH, 'UTC'), WIDTH))
  expect(lines.map(l => [...l].length)).toEqual([WIDTH, WIDTH, WIDTH, WIDTH, WIDTH])
  expect(lines.slice(1).map(l => l.indexOf('[ X ]'))).toEqual([END_COLUMN, END_COLUMN, END_COLUMN, END_COLUMN])
  expect(lines[0]?.slice(END_COLUMN)).toBe(`${' '.repeat(6)}● in use`)
})

// ---------------------------------------------------------------- the usage line

test('the usage line is the operator\'s: usage, a bar and percent, Fable, and resets with the counter ending on column W', () => {
  const view = viewOf([PERSONAL])
  const line = text(usageLine(view, PERSONAL, NOW, WIDTH))
  expect(line.startsWith('usage ▰▰▰▰▰▰▰▰▰▰ 100% Fable ▰▰▰▰▰▰▰▰▰▱  88%')).toBe(true)
  expect(line.endsWith('resets  5d 14h')).toBe(true)
  expect(line.indexOf('resets')).toBe(END_COLUMN)
  expect([...line].length).toBe(WIDTH)
})

test('the resets block is 14 cells with the counter right-aligned in 8, whatever the counter', () => {
  const at = (reset: string): View => {
    const view = viewOf([PERSONAL])
    return { ...view, readings: { '2': { ...view.readings['2']!, sevenDay: { pct: 10, resetsAt: reset }, fable: { pct: 10, resetsAt: reset } } } }
  }
  const lines = [ahead(0, 0, 27), ahead(0, 9, 59), ahead(0, 10, 0), ahead(6, 23, 0)].map(reset => text(usageLine(at(reset), PERSONAL, NOW, WIDTH)))
  expect(lines.map(l => l.slice(END_COLUMN))).toEqual([`resets${'27m'.padStart(8)}`, 'resets  9h 59m', 'resets     10h', 'resets  6d 23h'])
})

test('a Fable reset that differs from the week\'s by the same-reset margin or more is named after the Fable percent', () => {
  const view = viewOf([PERSONAL])
  const withFable = (resetsAt: string): View => ({ ...view, readings: { '2': { ...view.readings['2']!, fable: { pct: 88, resetsAt } } } })
  const week = NOW + ((5 * 24 + 14) * 60) * MINUTE
  const far = text(usageLine(withFable(ahead(1, 3, 14)), PERSONAL, NOW, WIDTH))
  expect(far.startsWith('usage ▰▰▰▰▰▰▰▰▰▰ 100% Fable ▰▰▰▰▰▰▰▰▰▱  88% (1d 3h)')).toBe(true)
  expect(far.slice(END_COLUMN)).toBe('resets  5d 14h')
  const atMargin = text(usageLine(withFable(new Date(week + SAME_RESET_MS).toISOString()), PERSONAL, NOW, WIDTH))
  expect(atMargin).toContain('88% (5d 14h)')
  const under = text(usageLine(withFable(new Date(week + SAME_RESET_MS - 1).toISOString()), PERSONAL, NOW, WIDTH))
  expect(under).not.toContain('(')
})

test('the Fable reset fills the resets block where the week has none', () => {
  const view = viewOf([PERSONAL])
  const r = { ...view.readings['2']!, sevenDay: { pct: 10 }, fable: { pct: 88, resetsAt: ahead(0, 10, 0) } }
  const line = text(usageLine({ ...view, readings: { '2': r } }, PERSONAL, NOW, WIDTH))
  expect(line.slice(END_COLUMN)).toBe('resets     10h')
  expect(line).not.toContain('(')
})

test('a login with no reset ahead draws no resets block and no trailing blanks', () => {
  const view = viewOf([PERSONAL])
  const r = { ...view.readings['2']!, sevenDay: { pct: 10 }, fable: { pct: 20 } }
  const line = text(usageLine({ ...view, readings: { '2': r } }, PERSONAL, NOW, WIDTH))
  expect(line).not.toContain('resets')
  expect(line).toBe(line.trimEnd())
})

test('a plan with no Fable week leaves its cells blank so resets holds its column; Max and Ultra draw a dash', () => {
  const pro: Account = { ...OTHER, plan: 'pro' }
  const view = viewOf([pro])
  const r = { ...view.readings['5']!, fable: undefined }
  const proLine = text(usageLine({ ...view, readings: { '5': r } }, pro, NOW, WIDTH))
  expect(proLine).not.toContain('Fable')
  expect(proLine.indexOf('resets')).toBe(END_COLUMN)
  const ultra = viewOf([PERSONAL])
  const noFable = { ...ultra.readings['2']!, fable: undefined }
  const ultraLine = text(usageLine({ ...ultra, readings: { '2': noFable } }, PERSONAL, NOW, WIDTH))
  expect(ultraLine).toContain(' Fable –')
  expect(ultraLine.indexOf('resets')).toBe(END_COLUMN)
})

test('a login with no reading says so, dim, with no resets block', () => {
  const view = viewOf([PERSONAL], { readings: {} })
  expect(usageLine(view, PERSONAL, NOW, WIDTH)).toEqual([{ text: 'usage – no reading yet', tone: 'dim' }])
})

test('a spent week or Fable bar keeps its warning tone', () => {
  const view = viewOf([PERSONAL])
  const parts = usageLine(view, PERSONAL, NOW, WIDTH)
  expect(parts.filter(p => p.tone === 'warning').map(p => p.text)).toEqual(['▰▰▰▰▰▰▰▰▰▰ 100%'])
  const r = { ...view.readings['2']!, sevenDay: { pct: 10, resetsAt: ahead(5, 14, 0) }, fable: { pct: 96, resetsAt: ahead(5, 14, 0) } }
  const fableSpent = usageLine({ ...view, readings: { '2': r } }, PERSONAL, NOW, WIDTH)
  expect(fableSpent.filter(p => p.tone === 'warning').map(p => p.text)).toEqual(['▰▰▰▰▰▰▰▰▰▰  96%'])
})

test('a failed read dims the usage line, as it dims the rows', () => {
  const failure = { why: 'the usage call answered HTTP 429 (retry after 60 s)', at: READ_AT + 5 * MINUTE }
  const view = viewOf([PERSONAL], { checkErrors: { '2': failure } })
  const parts = usageLine(view, PERSONAL, NOW, WIDTH)
  expect(parts.every(p => p.tone === 'dim')).toBe(true)
  expect(text(parts).indexOf('resets')).toBe(END_COLUMN)
})

// ---------------------------------------------------------------- the 5-hour line

function withFiveHour(pct: number | undefined, resetsAt = ahead(0, 3, 14)): View {
  const view = viewOf([LUTSO], { noFiveHour: { '3': false } })
  const fiveHour = pct === undefined ? undefined : { pct, resetsAt }
  return { ...view, readings: { '3': { ...view.readings['3']!, noFiveHour: undefined, ...(fiveHour === undefined ? {} : { fiveHour }) } } }
}

test('a login with a 5-hour window draws 5h on the usage line\'s columns, its resets block aligned with the usage line\'s', () => {
  const view = withFiveHour(20)
  const [five, usage] = [text(fiveHourLine(view, LUTSO, NOW, WIDTH) ?? []), text(usageLine(view, LUTSO, NOW, WIDTH))]
  expect(five.startsWith('5h    ▰▰▱▱▱▱▱▱▱▱  20%')).toBe(true)
  expect(five.indexOf('▰')).toBe(usage.indexOf('▰'))
  expect(five.slice(END_COLUMN)).toBe('resets  3h 14m')
  expect([...five].length).toBe(WIDTH)
})

test('a login not known to have a 5-hour window draws no 5h line', () => {
  expect(fiveHourLine(viewOf([PERSONAL]), PERSONAL, NOW, WIDTH)).toBeUndefined()
})

test('an unread 5-hour window is a dim dash with no block', () => {
  expect(fiveHourLine(withFiveHour(undefined), LUTSO, NOW, WIDTH)).toEqual([{ text: '5h –', tone: 'dim' }])
})

test('a 5-hour window at the leave line is drawn in the warning tone; a failed read dims it', () => {
  const spent = fiveHourLine(withFiveHour(95), LUTSO, NOW, WIDTH) ?? []
  expect(spent.filter(p => p.tone === 'warning').map(p => p.text)).toEqual(['▰▰▰▰▰▰▰▰▰▰  95%'])
  const failure = { why: 'the usage call answered HTTP 429 (retry after 60 s)', at: READ_AT + 5 * MINUTE }
  const failed = { ...withFiveHour(20), checkErrors: { '3': failure } }
  expect((fiveHourLine(failed, LUTSO, NOW, WIDTH) ?? []).every(p => p.tone === 'dim')).toBe(true)
})

test('a 5-hour window with no reset ahead draws no block', () => {
  const view = withFiveHour(20, ahead(0, 0, 0))
  const line = text(fiveHourLine(view, LUTSO, NOW, WIDTH) ?? [])
  expect(line).not.toContain('resets')
})

// ---------------------------------------------------------------- the 5-hour window in the Fable cells

const FIVE_HOUR_PREFIX = 'usage ▱▱▱▱▱▱▱▱▱▱   1% 5h    ▰▱▱▱▱▱▱▱▱▱   5% (4h 36m)'

/** A Team login whose usage lists no Fable week, read with a week 1% used and, where `fiveHour` is given, that 5-hour window. */
function teamWithoutFable(fiveHour: { pct: number; resetsAt?: string } | undefined, change: Partial<View> = {}): View {
  const view = viewOf([LUTSO], { noFiveHour: { '3': false }, ...change })
  const reading = { sevenDay: { pct: 1, resetsAt: ahead(0, 9, 16) }, ...(fiveHour === undefined ? {} : { fiveHour }), at: READ_AT }
  return { ...view, readings: { '3': reading } }
}

/** The columns a line's bars start on. */
const barColumns = (line: string) => [...line.matchAll(/[▰▱]{10}/g)].map(m => m.index)

test('a login with a 5-hour window and no Fable bar draws the window in the Fable cells, its reset in parentheses, and no 5h line of its own', () => {
  const view = teamWithoutFable({ pct: 5, resetsAt: ahead(0, 4, 36) })
  const line = text(usageLine(view, LUTSO, NOW, WIDTH))
  expect(line.startsWith(FIVE_HOUR_PREFIX)).toBe(true)
  expect(line.slice(END_COLUMN)).toBe('resets  9h 16m')
  expect([...line].length).toBe(WIDTH)
  expect(fiveHourLine(view, LUTSO, NOW, WIDTH)).toBeUndefined()
})

test('the 5-hour bar in the Fable cells starts on the column a Fable bar starts on, in the same pane', () => {
  const team = text(usageLine(teamWithoutFable({ pct: 5, resetsAt: ahead(0, 4, 36) }), LUTSO, NOW, WIDTH))
  const ultra = text(usageLine(viewOf([PERSONAL]), PERSONAL, NOW, WIDTH))
  expect(barColumns(team)).toEqual(barColumns(ultra))
  expect(barColumns(team)).toHaveLength(2)
})

test('a 5-hour window in the Fable cells is a warning from the leave line, and a dim 5h dash in the same cells while unread', () => {
  const spent = usageLine(teamWithoutFable({ pct: 95, resetsAt: ahead(0, 1, 0) }), LUTSO, NOW, WIDTH)
  expect(spent.filter(p => p.tone === 'warning').map(p => p.text)).toEqual(['▰▰▰▰▰▰▰▰▰▰  95%'])
  const unread = usageLine(teamWithoutFable(undefined), LUTSO, NOW, WIDTH)
  expect(unread.filter(p => p.tone === 'dim').map(p => p.text)).toEqual([` 5h    ${'–'.padEnd(15)}`])
  expect(text(unread)).toContain('1% 5h    –')
  expect(fiveHourLine(teamWithoutFable(undefined), LUTSO, NOW, WIDTH)).toBeUndefined()
  const failure = { why: 'the usage call answered HTTP 429 (retry after 60 s)', at: READ_AT + 5 * MINUTE }
  const failed = usageLine(teamWithoutFable({ pct: 5, resetsAt: ahead(0, 4, 36) }, { checkErrors: { '3': failure } }), LUTSO, NOW, WIDTH)
  expect(failed.every(p => p.tone === 'dim')).toBe(true)
})

test('a login with a Fable bar and a 5-hour window keeps the 5h line of its own, and no 5h in its usage line', () => {
  const view = withFiveHour(20)
  expect(fiveHourLine(view, LUTSO, NOW, WIDTH)).toBeDefined()
  expect(text(usageLine(view, LUTSO, NOW, WIDTH))).not.toContain(' 5h ')
})

test('a login with no reading yet and a 5-hour window known keeps its dim 5h line', () => {
  const view = viewOf([LUTSO], { noFiveHour: { '3': false }, readings: {} })
  expect(fiveHourLine(view, LUTSO, NOW, WIDTH)).toEqual([{ text: '5h –', tone: 'dim' }])
})

// ---------------------------------------------------------------- the Chrome slot

const CHROME_SLOT = 18
const CHROME_GAP = 2
const CHROME_WINDOW: Partial<View> = { hasChrome: true, chromeAccountIds: ['3'], chromeAccountId: '3' }

/** The seat lines of PERSONAL (in use) and LUTSO as the pane draws them across WIDTH cells, with `change` on the view. */
function seatLinesWith(change: Partial<View>) {
  const view = viewOf([PERSONAL, LUTSO], change)
  return view.accounts.map(a => seatText(seatLine(view, a, WIDTH, 'UTC'), WIDTH))
}

test('with Claude in Chrome in the window every seat line has an 18-cell Chrome slot, two cells before [ X ], and [ X ] stays on its column', () => {
  const lines = seatLinesWith(CHROME_WINDOW)
  expect(lines.map(l => [...l].length)).toEqual([WIDTH, WIDTH])
  expect(lines.map(l => l.indexOf('[ X ]'))).toEqual([END_COLUMN, END_COLUMN])
  expect(lines.map(l => l.slice(END_COLUMN - CHROME_GAP, END_COLUMN))).toEqual(['  ', '  '])
  expect(lines.map(l => l.slice(END_COLUMN - CHROME_GAP - CHROME_SLOT, END_COLUMN - CHROME_GAP))).toEqual(['[ Connect Chrome ]', '[ Connect Chrome ]'])
  // The resets block of a usage line stands where it does without Chrome.
  expect(text(usageLine(viewOf([PERSONAL], CHROME_WINDOW), PERSONAL, NOW, WIDTH)).indexOf('resets')).toBe(END_COLUMN)
})

test('the Chrome slot says connecting, Chrome in use, or nothing, right-aligned in its 18 cells', () => {
  const slot = (change: Partial<View>) => seatLinesWith({ ...CHROME_WINDOW, ...change }).map(l => l.slice(END_COLUMN - CHROME_GAP - CHROME_SLOT, END_COLUMN - CHROME_GAP))
  expect(slot({ chromeConnecting: '3' })).toEqual([' '.repeat(CHROME_SLOT), '◌ Connecting…'.padStart(CHROME_SLOT)])
  expect(slot({ chrome: { isPaired: true, as: '3' } })).toEqual(['[ Connect Chrome ]', '● Chrome in use'.padStart(CHROME_SLOT)])
  // The paired login falls back to the one picked for Chrome where the link names none.
  expect(slot({ chrome: { isPaired: true } })).toEqual(['[ Connect Chrome ]', '● Chrome in use'.padStart(CHROME_SLOT)])
  // A window that can't switch offers the button on the login in use only; the rest keep their cells blank.
  expect(slot({ isSwitchBlocked: true })).toEqual(['[ Connect Chrome ]', ' '.repeat(CHROME_SLOT)])
})

test('the seat line says Chrome in the slot only: no Chrome word stands in its state, so every updated starts on one column', () => {
  const view = viewOf([PERSONAL, LUTSO], CHROME_WINDOW)
  const parts = view.accounts.map(a => text(seatLine(view, a, WIDTH, 'UTC').parts))
  expect(parts.some(p => p.includes('Chrome'))).toBe(false)
  expect(parts.map(p => p.indexOf('updated'))).toEqual([parts[0]?.indexOf('updated'), parts[0]?.indexOf('updated')])
  expect(parts[1]).toBe(`${'Standard'.padEnd(11)}${'Lutso'.padEnd(10)}updated 16:34`)
})

test('without Claude in Chrome in the window the seat line has no slot: its lines are the ones a view with no Chrome draws', () => {
  const plain = seatLinesWith({})
  expect(seatLinesWith({ hasChrome: false, chromeAccountId: '3', chromeAccountIds: ['3'] })).toEqual(plain)
  expect(plain.map(l => l.slice(END_COLUMN))).toEqual(['[ X ] ● in use', '[ X ]  [ Use ]'])
  expect(plain.map(l => l.includes('Chrome'))).toEqual([false, false])
})

// ---------------------------------------------------------------- the data change

test('identityFromProfile reads organization.seat_tier, a non-empty string only', () => {
  const body = (seat: unknown) => ({ account: { email: GMAIL }, organization: { uuid: 'o-lutso', name: 'Lutso', plan_display_name: 'Team', seat_tier: seat } })
  expect(identityFromProfile(body('team_standard'))).toEqual({ email: GMAIL, orgId: 'o-lutso', orgName: 'Lutso', planName: 'Team', seatTier: 'team_standard' })
  expect(identityFromProfile(body(''))).not.toHaveProperty('seatTier')
  expect(identityFromProfile(body(7))).not.toHaveProperty('seatTier')
  expect(identityFromProfile(body('   '))).not.toHaveProperty('seatTier')
  expect(identityFromProfile(body(' team_standard '))?.seatTier).toBe('team_standard')
  expect(identityFromProfile(body(undefined))).not.toHaveProperty('seatTier')
})

test('a new sign-in never wears the last one\'s seat: withSignIn drops seatTier with the plan name and tier', () => {
  const held: Account = { id: '3', slot: '/h/.claude/accounts/3', email: GMAIL, planName: 'Team', tier: 'default_raven', seatTier: 'team_standard' }
  const next = withSignIn(held, { email: GMAIL, orgName: 'Lutso Health' })
  expect(next).toEqual({ id: '3', slot: '/h/.claude/accounts/3', email: GMAIL, orgName: 'Lutso Health' })
  expect(withSignIn(held, { email: GMAIL, seatTier: 'team_premium' }).seatTier).toBe('team_premium')
})

test('the pane marks the reserved login by its email and org, and the Team seat of the same email is not marked', () => {
  const view = viewOf([PERSONAL, LUTSO], { reserved: { by: `${GMAIL}|o-own`, keepPercent: 10 } })
  const [one, two] = view.accounts.map(a => text(seatLine(view, a, WIDTH, 'UTC').parts))
  expect([one?.includes(' · Reserved'), two?.includes(' · Reserved')]).toEqual([true, false])
})
