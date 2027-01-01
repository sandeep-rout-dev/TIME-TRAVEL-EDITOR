/**
 * Turns a question about the history into something that can be looked up. A small grammar: it
 * takes out times, then verbs, and what is left are the words to look for.
 */

export type Action = 'deleted' | 'written' | 'changed' | 'created' | 'renamed' | 'restored' | 'merged' | 'worked' | 'failed' | 'spent' | 'most'
export interface Span { from: number; to: number; said: string }
export interface Question {
  time: Span | null
  action: Action
  /** Whether the question names what happened. If not, every change counts. */
  named: boolean
  /** The moment before it is wanted. */
  before: boolean
  /** What to look for, as it was written. Quoted words stay together. */
  words: string[]
  /** Words that the question itself calls a file. */
  files: string[]
  line: number | null
}

const MIN = 60_000
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const MONTH = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join('|')
/** The hours of a day that people call by a name. Some nights end on the next day. */
const PARTS: Record<string, [number, number]> = { morning: [5, 12], afternoon: [12, 18], evening: [17, 24], night: [20, 29] }

const midnight = (ms: number, days = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime() }
const hour = (day: number, h: number, m = 0) => { const d = new Date(day); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime() }

/** A day, or null if there is none such, like 31 February. */
function date(year: number, month: number, day: number): number | null {
  const d = new Date(year, month, day)
  return d.getMonth() === month && d.getDate() === day ? d.getTime() : null
}
const clockOf = (h: string, m: string | undefined, half: string | undefined): [number, number] | null => {
  const [hh, mm] = [half ? (Number(h) % 12) + (half === 'pm' ? 12 : 0) : Number(h), Number(m ?? 0)]
  return hh < 24 && mm < 60 ? [hh, mm] : null
}
/** What can stand before a day. */
const PRE = '(?:(?:since|before|after|until|on|from|the|last|this|in|during) )*'
const TIME = '(\\d{1,2})(?:[:.](\\d\\d))?(?: ?(am|pm))?'

/** The time a question is about, and the question without it. */
function takeTime(q: string, now: number): { time: Span | null; rest: string } {
  let rest = q
  const said: string[] = []
  const take = (re: string): RegExpExecArray | null => {
    const m = new RegExp(`\\b${re}\\b`).exec(rest)
    if (!m) return null
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`
    said.push(m[0].trim().replace(/^(?:in|on|from|during) (?:the )?/, '').replace(/\s+/g, ' '))
    return m
  }
  const done = (from: number, to: number) => ({ time: { from, to, said: said.join(' ') }, rest })
  const none = { time: null, rest: q }
  const amount = (n: string | undefined) => (/^\d/.test(n ?? '') ? Number(n) : n === 'few' ? 3 : n === 'couple of' ? 2 : 1)
  const today = midnight(now)

  const back = take('(?:(?:in|during|within|over) )?(?:the )?(?:last|past) (?:(\\d{1,4}|an?|few|couple of) )?(minute|hour|day|month)s?')
  if (back) return done(now - amount(back[1]) * { minute: MIN, hour: 60 * MIN, day: 1440 * MIN, month: 43_200 * MIN }[back[2] as 'day'], now)
  const ago = take('(\\d{1,4}|an?|a few|a couple of) (minute|hour|day|week)s? ago')
  if (ago) {
    const n = amount(ago[1]!.replace(/^a (?=few|couple)/, ''))
    if (ago[2] === 'day' || ago[2] === 'week') {
      const day = midnight(now, -n * (ago[2] === 'week' ? 7 : 1))
      return done(day, midnight(day, 1))
    }
    const t = now - n * (ago[2] === 'hour' ? 60 * MIN : MIN)
    return done(t - 20 * MIN, Math.min(now, t + 20 * MIN))
  }
  const monday = midnight(now, -((new Date(now).getDay() + 6) % 7))
  const week = take(`${PRE}(this|last) week`) ?? null
  if (week) return week[1] === 'this' || week[0].startsWith('since') ? done(week[1] === 'this' ? monday : midnight(monday, -7), now) : done(midnight(monday, -7), monday)

  // ---- a day
  let day: number | null = null
  let part: [number, number] | null = null
  let words = ''
  const year = new Date(now).getFullYear()
  const iso = take(`${PRE}(\\d{4})-(\\d\\d)-(\\d\\d)`)
  const dayFirst = iso ? null : take(`${PRE}(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})(?: (\\d{4}))?`)
  const monthFirst = iso || dayFirst ? null : take(`${PRE}(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?`)
  if (iso) {
    day = date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
    if (day === null) return none
    words = iso[0]
  } else if (dayFirst || monthFirst) {
    const [d, name, y] = dayFirst ? [dayFirst[1]!, dayFirst[2]!, dayFirst[3]] : [monthFirst![2]!, monthFirst![1]!, monthFirst![3]]
    const month = MONTHS.findIndex((m) => m.startsWith(name.slice(0, 3)))
    day = date(y ? Number(y) : year, month, Number(d))
    if (!y && (day === null || day > now)) day = date(year - 1, month, Number(d))
    if (day === null) return none
    words = (dayFirst ?? monthFirst)![0]
  } else {
    // "may" is also another word, so a month alone needs "in" before it.
    const whole = take(`(since|in|during|from|last) (${MONTH})(?: (\\d{4}))?`)
    if (whole) {
      const month = MONTHS.findIndex((m) => m.startsWith(whole[2]!.slice(0, 3)))
      const y = whole[3] ? Number(whole[3]) : new Date(year, month, 1).getTime() > now ? year - 1 : year
      return done(new Date(y, month, 1).getTime(), whole[1] === 'since' ? now : Math.min(now, new Date(y, month + 1, 1).getTime()))
    }
    const name = take(`${PRE}(${DAYS.join('|')})`)
    if (name) {
      const days = (new Date(now).getDay() - DAYS.indexOf(name[1]!) + 7) % 7
      day = midnight(now, -(days === 0 && /\blast\b/.test(name[0]) ? 7 : days))
      words = name[0]
    }
  }
  if (day === null) {
    const near = take(`${PRE}(yesterday|today|tonight|last night|this (?:morning|afternoon|evening))`) ?? take('(last night|this (?:morning|afternoon|evening))')
    if (near) {
      words = near[0]
      const name = /last night/.test(near[0]) ? 'last night' : near[1]!
      day = name === 'yesterday' || name === 'last night' ? midnight(now, -1) : today
      part = name === 'tonight' || name === 'last night' ? PARTS.night! : PARTS[name.replace('this ', '')] ?? null
    }
  }
  if (day !== null) {
    if (/\bsince\b/.test(words)) return done(day, now)
    if (/\bafter\b/.test(words)) return done(midnight(day, 1), now)
    if (/\b(?:before|until)\b/.test(words)) return done(0, day)
    part ??= PARTS[take('(?:in the |at )?(morning|afternoon|evening|night)')?.[1] ?? ''] ?? null
  }

  // ---- a time of that day
  const on = day ?? today
  const both = take(`between ${TIME} and ${TIME}`)
  if (both) {
    const [a, b] = [clockOf(both[1]!, both[2], both[3] ?? both[6]), clockOf(both[4]!, both[5], both[6])]
    if (!a || !b) return none
    const [from, to] = [hour(on, ...a), hour(on, ...b)]
    return from < to ? done(from, Math.min(Math.max(now, from), to)) : none
  }
  const clock = take(`(at|around|about|before|after|since|until|by) ${TIME}(?!\\.?\\w)`)
  if (clock) {
    const t = clockOf(clock[2]!, clock[3], clock[4])
    if (!t) return none
    const moment = hour(on, ...t)
    const end = Math.min(now, midnight(moment, 1))
    if (/^(?:before|until|by)/.test(clock[1]!)) return done(midnight(moment), moment)
    if (/^(?:after|since)/.test(clock[1]!)) return done(moment, end)
    return done(moment - 20 * MIN, moment + 20 * MIN)
  }
  if (day === null) return none
  if (part) return done(hour(day, part[0]), Math.min(hour(day, part[1]), Math.max(now, day)))
  return done(day, Math.min(now, midnight(day, 1)))
}

/** From the most telling to the least. The first that fits counts. */
const ACTIONS: [Action, RegExp][] = [
  ['most', /\b(?:most(?! (?:recent|new))|busiest)\b/],
  ['spent', /\bhow (?:long|much time|many (?:hours|minutes))\b(?:.*?\b(?:work(?:ed|ing)?|spen[dt])\b(?: on)?)?/],
  ['deleted', /\b(?:delet(?:e|es|ed|ing|ion)|remov(?:e|es|ed|ing|al)|lost|lose|gone|go|went|disappear(?:s|ed)?|vanish(?:ed)?|dropped)\b/],
  ['renamed', /\b(?:renam(?:e|es|ed|ing)|moved?|moving)\b/],
  ['restored', /\b(?:restor(?:e|es|ed|ing))\b/],
  ['merged', /\b(?:merg(?:e|es|ed|ing))\b/],
  ['created', /\b(?:creat(?:e|es|ed|ing)|new files?)\b/],
  ['written', /\b(?:wr(?:ite|ites|ote|itten|iting)|add(?:s|ed|ing)?|typed?|typing|came|come|appear(?:s|ed)?|introduced?)\b/],
  ['failed', /\b(?:breaks?|broken?|fail(?:s|ed|ing)?|errors?|crash(?:es|ed)?|stop(?:ped)? working)\b/],
  ['worked', /\b(?:works?|worked|working|runs?|ran)\b(?! on)/],
  ['changed', /\b(?:chang(?:e|es|ed|ing)|edit(?:s|ed|ing)?|modif(?:y|ies|ied|ying)|touched|updated?|did|do|done|happen(?:s|ed)?|worked on|history)\b/],
]

const EMPTY = new Set(('a an and all any are as at be been but by can code contains could did do does every find first for from function functions get give had has have having he her his how i if in into is it its just last latest line lines list made make me method methods moment moments my of on one only or our out over part please project say see show since so some something step steps tell text that the their them then there these they thing things this those time times to up us used uses version versions was we were what when where which who why will with would you your using use most newest recent recently named called snapshot ever never').split(' '))

export function understand(question: string, now = Date.now()): Question {
  const quoted: string[] = []
  // Quoted words are taken as they are, before anything else is made of them.
  const open = question.replace(/["“”`]([^"“”`]+)["“”`]/g, (_, s: string) => { quoted.push(s.trim()); return ' ' })
  const lower = open.toLowerCase().replace(/[?!]+/g, ' ').replace(/\.(?=\s|$)/g, ' ').replace(/,/g, ' ').replace(/\s+/g, ' ')
  const { time, rest } = takeTime(lower, now)
  const line = /\blines? (?:number )?(\d{1,6})\b/.exec(rest)
  let text = line ? rest.replace(line[0], ' ') : rest
  let action: Action = 'changed'
  let named = false
  for (const [name, re] of ACTIONS) {
    if (!re.test(text)) continue
    if (!named) action = name
    named = true
    if (action === name) text = text.replace(new RegExp(re, 'g'), ' ')
  }
  // "before I deleted": the verb is gone by now, so the word stands alone.
  const before = /\bbefore\b/.test(text)
  // "did" and "changed" say nothing about what to look for. Other verbs may: "the merge function".
  text = text.replace(new RegExp(ACTIONS.find(([name]) => name === 'changed')![1], 'g'), ' ')
  const files = [...text.matchAll(/([\p{L}\p{N}_$./-]+) (?:modules?|files?|folders?|components?|class)\b/gu)].map((m) => m[1]!).filter((w) => !EMPTY.has(w))
  const words = text.split(' ').filter((w) => w && !/^(?:modules?|files?|folders?|components?|class|before|after)$/.test(w)).map((w) => w.replace(/^[^\p{L}\p{N}_$#./]+|[^\p{L}\p{N}_$)\]}]+$/gu, '')).filter((w) => w && !EMPTY.has(w) && !/^['’]?s$/.test(w))
  // Call-like writing stays together with the word before it: "get size()".
  return { time, action, named, before, words: [...quoted, ...joinCalls(words, lower)], files, line: line ? Number(line[1]) : null }
}

/** "get size()" is one thing and not two, and "get" alone would have been left out as an empty word. */
function joinCalls(words: string[], text: string): string[] {
  return words.map((w) => (w.endsWith('()') && text.includes(`get ${w}`) ? `get ${w}` : w))
}
