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

/** The time a question is about, and the question without it. */
function takeTime(q: string, now: number): { time: Span | null; rest: string } {
  let rest = q
  const said: string[] = []
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(rest)
    if (!m) return null
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`
    said.push(m[0].trim().replace(/^(?:in|on|from|during) (?:the )?/, '').replace(/\s+/g, ' '))
    return m
  }
  const done = (from: number, to: number) => ({ time: { from, to, said: said.join(' ') }, rest })

  const ago = take(/\b(?:(?:in|during|within|over) )?(?:the )?(?:last|past) (?:(\d{1,4}|an?|few|couple of) )?(minute|hour|day|month)s?\b/)
  if (ago) {
    const n = /^\d/.test(ago[1] ?? '') ? Number(ago[1]) : ago[1] === 'few' ? 3 : ago[1] === 'couple of' ? 2 : 1
    return done(now - n * { minute: MIN, hour: 60 * MIN, day: 1440 * MIN, month: 43_200 * MIN }[ago[2] as 'day'], now)
  }
  const monday = midnight(now, -((new Date(now).getDay() + 6) % 7))
  const week = take(/\b(?:in |during )?(this|last) week\b/)
  if (week) return week[1] === 'this' ? done(monday, now) : done(midnight(monday, -7), monday)

  // ---- a day
  let day: number | null = null
  const date = take(/\b(?:on |from )?(\d{4})-(\d\d)-(\d\d)\b/) ?? null
  const dayFirst = date ? null : take(new RegExp(`\\b(?:on |from )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\\b`))
  const monthFirst = date || dayFirst ? null : take(new RegExp(`\\b(?:on |from )?(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?\\b`))
  if (date) day = new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3])).getTime()
  else if (dayFirst || monthFirst) {
    const [d, name] = dayFirst ? [dayFirst[1]!, dayFirst[2]!] : [monthFirst![2]!, monthFirst![1]!]
    const month = MONTHS.findIndex((m) => m.startsWith(name.slice(0, 3)))
    const year = new Date(now).getFullYear()
    day = new Date(year, month, Number(d)).getTime()
    if (day > now) day = new Date(year - 1, month, Number(d)).getTime()
  } else {
    const name = take(new RegExp(`\\b(?:on |last |this |from )*(${DAYS.join('|')})\\b`))
    if (name) day = midnight(now, -(((new Date(now).getDay() - DAYS.indexOf(name[1]!) + 6) % 7) + 1))
  }
  let part: [number, number] | null = null
  if (day === null) {
    const near = take(/\b(?:from |since )?(yesterday|today|tonight|last night|this (?:morning|afternoon|evening))\b/)
    if (near) {
      const since = near[0].startsWith('since')
      const name = near[1]!
      day = name === 'yesterday' || name === 'last night' ? midnight(now, -1) : midnight(now)
      part = name === 'tonight' || name === 'last night' ? PARTS.night! : PARTS[name.replace('this ', '')] ?? null
      if (since) return done(day, now)
    }
  }
  if (day !== null && !part) part = PARTS[take(/\b(?:in the |at )?(morning|afternoon|evening|night)\b/)?.[1] ?? ''] ?? null

  // ---- a time of that day
  const clock = take(/\b(at|around|about|before|after|since|until|by) (\d{1,2})(?:[:.](\d\d))?(?: ?(am|pm))?\b(?!\.?\w)/)
  if (clock) {
    const [, how, h, m, half] = clock
    const hh = half ? (Number(h) % 12) + (half === 'pm' ? 12 : 0) : Number(h)
    const mm = Number(m ?? 0)
    if (hh < 24 && mm < 60) {
      const t = hour(day ?? midnight(now), hh, mm)
      const end = Math.min(now, midnight(t, 1))
      if (how === 'before' || how === 'until' || how === 'by') return done(midnight(t), t)
      if (how === 'after' || how === 'since') return done(t, end)
      return done(t - 20 * MIN, t + 20 * MIN)
    }
    rest = q
  }
  if (day === null) return { time: null, rest: clock ? q : rest }
  if (part) return done(hour(day, part[0]), Math.min(hour(day, part[1]), Math.max(now, day)))
  return done(day, Math.min(now, midnight(day, 1)))
}

/** From the most telling to the least. The first that fits counts. */
const ACTIONS: [Action, RegExp][] = [
  ['most', /\b(?:most|busiest)\b/],
  ['spent', /\bhow (?:long|much time|many (?:hours|minutes))\b/],
  ['failed', /\b(?:breaks?|broken?|fail(?:s|ed|ing)?|errors?|crash(?:es|ed)?|stop(?:ped)? working)\b/],
  ['worked', /\b(?:works?|worked|working|runs?|ran)\b(?! on)/],
  ['deleted', /\b(?:delet(?:e|es|ed|ing|ion)|remov(?:e|es|ed|ing|al)|lost|lose|gone|go|went|disappear(?:s|ed)?|vanish(?:ed)?|dropped)\b/],
  ['renamed', /\b(?:renam(?:e|es|ed|ing)|moved?|moving)\b/],
  ['restored', /\b(?:restor(?:e|es|ed|ing))\b/],
  ['merged', /\b(?:merg(?:e|es|ed|ing))\b/],
  ['created', /\b(?:creat(?:e|es|ed|ing)|new files?)\b/],
  ['written', /\b(?:wr(?:ite|ites|ote|itten|iting)|add(?:s|ed|ing)?|typed?|typing|came|come|appear(?:s|ed)?|introduced?)\b/],
  ['changed', /\b(?:chang(?:e|es|ed|ing)|edit(?:s|ed|ing)?|modif(?:y|ies|ied|ying)|touched|updated?|did|do|done|happen(?:s|ed)?|worked on|history)\b/],
]

const EMPTY = new Set(('a an and all any are as at be been but by can code contains could did do does every find first for from function functions get give had has have having he her his how i if in into is it its just last latest line lines list made make me method methods moment moments my of on one only or our out over part please project say see show since so some something step steps tell text that the their them then there these they thing things this those time times to up us used uses version versions was we were what when where which who why will with would you your using use named called snapshot ever never').split(' '))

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
  // What stays of the other verbs says nothing about what to look for.
  for (const [, re] of ACTIONS) if (named) text = text.replace(new RegExp(re, 'g'), ' ')
  const files = [...text.matchAll(/([\p{L}\p{N}_$./-]+) (?:modules?|files?|folders?|components?|class)\b/gu)].map((m) => m[1]!).filter((w) => !EMPTY.has(w))
  const words = text.split(' ').filter((w) => w && !/^(?:modules?|files?|folders?|components?|class|before|after)$/.test(w)).map((w) => w.replace(/^[^\p{L}\p{N}_$#./]+|[^\p{L}\p{N}_$)\]}]+$/gu, '')).filter((w) => w && !EMPTY.has(w) && !/^['’]?s$/.test(w))
  // Call-like writing stays together with the word before it: "get size()".
  return { time, action, named, before, words: [...quoted, ...joinCalls(words, lower)], files, line: line ? Number(line[1]) : null }
}

/** "get size()" is one thing and not two, and "get" alone would have been left out as an empty word. */
function joinCalls(words: string[], text: string): string[] {
  return words.map((w) => (w.endsWith('()') && text.includes(`get ${w}`) ? `get ${w}` : w))
}
