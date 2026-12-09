import type { Account, Reading, RowPart, View } from '../types'
import { HAS_FABLE_WEEK, LEAVE_FIVE_HOUR, SAME_RESET_MS, USED_CELLS, cellsOf, companyOf, fitLine1, hasFiveHour, hasNoFiveHour } from './model'
import { isFableSpent, isWeekSpent, planName, reservedAccount, resetAhead, statePart, trimEnd, usedParts, windowPct } from './model'
import type { Reset } from './model'

// ---------------------------------------------------------------- the accounts layout
// What the pane draws for the accounts, apart from the drawing: logins grouped under their email, each as a seat
// line (seat, organization, state, buttons), a usage line and a 5-hour line, on columns that hold across the pane.
// `rowOf` stays the CLI's row; this is the pane's.

/** One email's logins, in store order, under the header the pane draws once. */
export type AccountGroup = { header: string; accounts: Account[] }

/** An email as logins are matched by it; undefined where a login has none. */
function emailKey(a: Account): string | undefined {
  return typeof a.email === 'string' && a.email.trim() !== '' ? a.email.trim().toLowerCase() : undefined
}

/**
 * The logins grouped by email, ignoring case and outer spaces: a group stands where its first login does, and holds its
 * logins in store order. A login with no email is a group of its own, headed by the words `rowOf` uses for it.
 */
export function groupAccounts(accounts: readonly Account[]): AccountGroup[] {
  const byKey = new Map<string, Account[]>()
  for (const a of accounts) {
    const key = emailKey(a) ?? `login:${a.id}`
    byKey.set(key, [...(byKey.get(key) ?? []), a])
  }
  return [...byKey.values()].map(group => {
    const [first] = group
    const header = first === undefined ? '' : emailKey(first) !== undefined ? (first.email ?? '') : first.slot === '' ? 'your normal account' : 'not signed in yet'
    return { header, accounts: group }
  })
}

/** The seat tier's prefixes that name the kind of organization, not the seat. */
const SEAT_PREFIX = /^(team|enterprise)_/

/** The seat word: the seat tier less its kind (`team_standard` is `Standard`), else the plan's name, else nothing. */
export function seatWord(account: Pick<Account, 'seatTier' | 'plan' | 'planName' | 'tier'>, hasNoFive: boolean): string {
  const seat = (account.seatTier ?? '').trim().replace(SEAT_PREFIX, '')
  if (seat !== '') return `${seat.charAt(0).toUpperCase()}${seat.slice(1)}`
  return planName(account, hasNoFive) ?? ''
}

/** The organization word: the company, `Personal` for the organization named for the login's own email, else nothing (not yet read). */
export function orgWord(account: Pick<Account, 'email' | 'orgName'>): string {
  return companyOf(account) ?? (account.orgName?.trim() ? 'Personal' : '')
}

/**
 * The time left until `at` as a reset counter says it, to the minute (a half rounds up): minutes under an hour, hours and
 * minutes under ten hours, whole hours to a day (the day included), then days and hours.
 */
export function resetCounter(at: string | number, now: number): string {
  const minutes = Math.max(0, Math.round(((typeof at === 'string' ? Date.parse(at) : at) - now) / 60_000))
  if (minutes < 60) return `${minutes}m`
  if (minutes < 600) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  const hours = Math.round(minutes / 60)
  if (minutes <= 1440) return `${hours}h`
  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

// ---------------------------------------------------------------- the columns

/** The cells after the longest seat word, and after the longest organization word, before the next column. */
const SEAT_GAP = 3
const ORG_GAP = 2

/** The cells the end block takes at least: `[ X ]`, one cell, then a use slot. Usage lines end in a block of this width. */
export const END_CELLS = 14
export const REMOVE_CELLS = '[ X ]'.length
export const USE_CELLS = END_CELLS - REMOVE_CELLS - 1
/** The cells between a line's text and its end block, at least. */
const LINE_GAP = 2
const RESETS = 'resets'
const COUNTER_CELLS = END_CELLS - RESETS.length

const widest = (words: readonly string[]) => Math.max(0, ...words.map(w => [...w].length))

/** The seat and organization columns: the widest word and its gap, over every login in the pane; 0 where every word is empty. */
export function columnsOf(view: View): { seat: number; org: number } {
  const [seat, org] = [widest(view.accounts.map(a => seatWord(a, hasNoFiveHour(view, a.id)))), widest(view.accounts.map(orgWord))]
  return { seat: seat === 0 ? 0 : seat + SEAT_GAP, org: org === 0 ? 0 : org + ORG_GAP }
}

// ---------------------------------------------------------------- the seat line

/**
 * The end of a seat line: what stands in the Chrome slot (`absent` where Claude in Chrome is not in this window, so the line
 * has no slot), where `[ X ]` does (`blank` for a login that has none), and in the use slot. `cells` is its width: END_CELLS,
 * wider by the Chrome slot and its gap where Chrome is in the window, and where the content is (a second press to remove,
 * Sign in, signing in, Connecting Chrome).
 */
export type SeatEnd = {
  chrome: 'absent' | 'blank' | 'in-use' | 'connecting' | 'connect'
  remove: 'blank' | 'ask' | 'confirm'
  use: 'use' | 'in-use' | 'connecting' | 'sign-in' | 'signing-in' | 'none'
  cells: number
}

/** The Chrome slot's cells, the width of its button `[ Connect Chrome ]`, and the cells between it and `[ X ]`. */
export const CHROME_CELLS = '[ Connect Chrome ]'.length
export const CHROME_GAP = 2

const CHROME_TEXT: Record<SeatEnd['chrome'], string> = {
  absent: '',
  blank: '',
  'in-use': '● Chrome in use',
  connecting: '◌ Connecting…',
  connect: '[ Connect Chrome ]',
}
const REMOVE_TEXT: Record<SeatEnd['remove'], string> = { blank: '', ask: '[ X ]', confirm: '[ Press again to remove ]' }
const USE_TEXT: Record<SeatEnd['use'], string> = {
  use: '[ Use ]',
  'in-use': '● in use',
  connecting: '◌ Connecting Chrome…',
  'sign-in': '[ Sign in ]',
  'signing-in': '◌ signing in…',
  none: '',
}

/**
 * The end block as text: the Chrome slot and its gap where Chrome is in the window, the remove cells, one cell, then the use
 * slot with its content on the right. An end with no `chrome` has no slot.
 */
export function endText(end: Pick<SeatEnd, 'remove' | 'use'> & Partial<Pick<SeatEnd, 'chrome'>>): string {
  const chrome = end.chrome === undefined || end.chrome === 'absent' ? '' : `${CHROME_TEXT[end.chrome].padStart(CHROME_CELLS)}${' '.repeat(CHROME_GAP)}`
  return `${chrome}${REMOVE_TEXT[end.remove].padEnd(REMOVE_CELLS)} ${USE_TEXT[end.use].padStart(USE_CELLS)}`
}

/**
 * Whether Claude in Chrome is in this window, so every seat line has a Chrome slot and Accounts says what Chrome needs: this
 * session has it (or a call told so, or an account is named for the extension, or a browser answered as one) and no call
 * found it absent.
 */
export function isChromeShown(view: View): boolean {
  return view.hasChrome !== false && (view.hasChrome === true || view.chromeAccountId !== undefined || (view.chromeAccountIds?.length ?? 0) > 0)
}

/** What stands in a login's Chrome slot: connecting as it, in use, a press to connect as it, or blank where a press is not on offer. */
function chromeOf(view: View, a: Account): SeatEnd['chrome'] {
  if (!isChromeShown(view)) return 'absent'
  if (view.chromeConnecting === a.id) return 'connecting'
  const link = view.chrome
  if (link?.isPaired === true && (link.as ?? view.chromeAccountId) === a.id) return 'in-use'
  const canTry = view.chromeConnecting === undefined && (!view.isSwitchBlocked || view.activeId === a.id)
  return canTry ? 'connect' : 'blank'
}

/** What ends a login's seat line: its health and use decide the buttons it offers, and Chrome's state its Chrome slot. */
function endOf(view: View, a: Account): SeatEnd {
  const health = view.health[a.id]?.kind
  const chrome = chromeOf(view, a)
  const remove = a.slot === '' || health === 'logging-in' ? 'blank' : view.removing === a.id ? 'confirm' : 'ask'
  const use = ((): SeatEnd['use'] => {
    if (health === 'logging-in') return 'signing-in'
    if (health === 'login-needed') return 'sign-in'
    if (a.id === view.activeId) return view.chromeConnecting === a.id ? (chrome === 'absent' ? 'connecting' : 'none') : 'in-use'
    return health === 'ok' ? 'use' : 'none'
  })()
  return { chrome, remove, use, cells: [...endText({ chrome, remove, use })].length }
}

/** A seat line: its parts, cut to leave its end block room, and the end block, which the pane places at the line's right. */
export type SeatLine = { parts: RowPart[]; end: SeatEnd }

/**
 * A login's seat line for a pane `width` wide: the seat word and the organization on the pane's columns, then the state, so
 * the state starts on one column on every line (Chrome is said in the end block's slot). Too long for the width less its end
 * block and a gap, it shrinks as the row's line 1 does (the failure's cause, the organization, the next try); the seat word
 * and the end block never shrink. `timeZone` names the clock's zone; the machine's own where none is named.
 */
export function seatLine(view: View, a: Account, width: number, timeZone?: string): SeatLine {
  const columns = columnsOf(view)
  const [seat, org] = [seatWord(a, hasNoFiveHour(view, a.id)), orgWord(a)]
  const parts: RowPart[] = [
    { text: seat.padEnd(columns.seat) },
    // An empty organization has no part to shrink: the cut would draw an ellipsis where none stands.
    ...(org === '' ? [] : [{ text: org, shrink: 'company' as const }]),
    { text: ' '.repeat(Math.max(0, columns.org - [...org].length)) },
    ...statePart(view, a, timeZone),
    ...(reservedAccount(view)?.id === a.id ? [{ text: ' · Reserved' }] : []),
  ]
  const end = endOf(view, a)
  return { parts: fitLine1(parts, width - end.cells - LINE_GAP), end }
}

/** A seat line as text across `width` cells, its end block at the right. */
export function seatText(line: SeatLine, width: number): string {
  return `${line.parts.map(p => p.text).join('').padEnd(width - line.end.cells)}${endText(line.end)}`
}

// ---------------------------------------------------------------- the usage and 5-hour lines

/** The labels of the pane's windows: the 5h label is padded to the usage label's cells, so each bar starts at one column. */
const USAGE_LABEL = 'usage'
const FABLE_LABEL = ' Fable'
const FIVE_HOUR_LABEL = '5h'

/** Whether a login's last check failed: its lines are dimmed then, but not for a sign-in that is needed. */
function isFailedRead(view: View, a: Account): boolean {
  return statePart(view, a, undefined)[0]?.tone === 'warning' && view.health[a.id]?.kind !== 'login-needed'
}

const dimmed = (parts: RowPart[]): RowPart[] => parts.map(p => ({ ...p, tone: 'dim' }))

/**
 * A window line: `left`, then where a reset is ahead the block `resets` and its counter right-aligned, END_CELLS wide, ending
 * on column `width` and starting on the column of the seat line's `[ X ]`. With no reset there is no block.
 */
function withResets(left: RowPart[], reset: Reset | undefined, now: number, width: number): RowPart[] {
  if (reset === undefined) return trimEnd(left)
  const pad = { text: ' '.repeat(Math.max(0, width - END_CELLS - cellsOf(left))) }
  return [...left, pad, { text: RESETS }, { text: resetCounter(reset.at, now).padStart(COUNTER_CELLS) }]
}

/** Whether a login's usage line draws a Fable bar: its usage lists a Fable week, or its plan has one. */
function hasFableBar(view: View, a: Account, r: Reading): boolean {
  const plan = planName(a, hasNoFiveHour(view, a.id))
  return r.fable !== undefined || (plan !== undefined && HAS_FABLE_WEEK.test(plan))
}

/**
 * Whether a login's 5-hour window is drawn in the Fable cells of its usage line, with no 5h line of its own: it is known to
 * have the window, is read, and draws no Fable bar to leave those cells to.
 */
function isFiveHourBesideWeek(view: View, a: Account): boolean {
  const r = view.readings[a.id]
  return r !== undefined && hasFiveHour(view, a.id) && !hasFableBar(view, a, r)
}

/**
 * The 5-hour window in the Fable cells: its label padded to the Fable label's width so its bar starts where every Fable bar
 * does, the window used (the warning tone from the line the rotation leaves at, a dim dash while unread), and its reset in
 * parentheses.
 */
function fiveHourBesideWeek(r: Reading, now: number): RowPart[] {
  const label = ` ${FIVE_HOUR_LABEL}`.padEnd(FABLE_LABEL.length)
  const reset = resetAhead(r.fiveHour, now)
  const spent = (windowPct(r.fiveHour, now) ?? 0) >= LEAVE_FIVE_HOUR
  return [...usedParts(label, r.fiveHour, now, spent), ...(reset === undefined ? [] : [{ text: ` (${resetCounter(reset.at, now)})` }])]
}

/**
 * A login's usage line: the week used, then the Fable week used (a Fable bar), or the 5-hour window where the login has one
 * and no Fable bar, else cells kept blank so the resets block holds its column; the reset in parentheses where it is not the
 * week's, and the resets block, the Fable week's where the week has no reset. With no reading, a dim line and no block. A
 * failed read dims it.
 */
export function usageLine(view: View, a: Account, now: number, width: number): RowPart[] {
  const r = view.readings[a.id]
  if (r === undefined) return [{ text: `${USAGE_LABEL} – no reading yet`, tone: 'dim' }]
  const [week, fableReset] = [resetAhead(r.sevenDay, now), resetAhead(r.fable, now)]
  const isOwnReset = week !== undefined && fableReset !== undefined && Math.abs(fableReset.at - week.at) >= SAME_RESET_MS
  const second: RowPart[] = hasFableBar(view, a, r)
    ? [...usedParts(FABLE_LABEL, r.fable, now, isFableSpent(r, now)), ...(isOwnReset ? [{ text: ` (${resetCounter(fableReset.at, now)})` }] : [])]
    : isFiveHourBesideWeek(view, a)
      ? fiveHourBesideWeek(r, now)
      : [{ text: ' '.repeat(`${FABLE_LABEL} `.length + USED_CELLS) }]
  const line = withResets([...usedParts(USAGE_LABEL, r.sevenDay, now, isWeekSpent(r, now, view.weekLeave)), ...second], week ?? fableReset, now, width)
  return isFailedRead(view, a) ? dimmed(line) : line
}

/**
 * A login's 5-hour line, where it is known to have the window (hasFiveHour) and its usage line has a Fable bar to keep the
 * cells of (else the window is drawn there): the window used and its resets block, aligned with the usage line's, in the
 * warning tone from the line the rotation leaves at; a dim `5h –` while unread. A failed read dims it.
 */
export function fiveHourLine(view: View, a: Account, now: number, width: number): RowPart[] | undefined {
  if (!hasFiveHour(view, a.id) || isFiveHourBesideWeek(view, a)) return undefined
  const w = view.readings[a.id]?.fiveHour
  if (w === undefined) return [{ text: `${FIVE_HOUR_LABEL} –`, tone: 'dim' }]
  const used = usedParts(FIVE_HOUR_LABEL.padEnd(USAGE_LABEL.length), w, now, (windowPct(w, now) ?? 0) >= LEAVE_FIVE_HOUR)
  const line = withResets(used, resetAhead(w, now), now, width)
  return isFailedRead(view, a) ? dimmed(line) : line
}
