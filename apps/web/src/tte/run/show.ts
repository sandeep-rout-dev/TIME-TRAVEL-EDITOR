/** Values as text, for what code prints. Never runs code of the value, except names and lengths. */

const DEEP = 3
const MANY = 100
const LONG = 10_000

export function show(value: unknown, depth = 0, above: readonly unknown[] = []): string {
  if (typeof value === 'string') return depth === 0 ? cut(value) : JSON.stringify(cut(value))
  if (typeof value === 'bigint') return `${value}n`
  if (typeof value === 'symbol') return String(value)
  if (Object.is(value, -0)) return '-0'
  if (typeof value !== 'function' && (typeof value !== 'object' || value === null)) return String(value)
  if (above.includes(value)) return '[itself]'
  try {
    if (typeof value === 'function') return /^class\b/.test(Function.prototype.toString.call(value)) ? `[class ${nameOf(value) || 'without a name'}]` : `[function ${nameOf(value) || 'without a name'}]`
    return object(value, depth, [...above, value])
  } catch {
    return '[cannot be shown]'
  }
}

const cut = (s: string) => (s.length > LONG ? `${s.slice(0, LONG)}… (${s.length} characters)` : s)
const nameOf = (f: unknown) => { const d = Object.getOwnPropertyDescriptor(f, 'name'); return typeof d?.value === 'string' ? d.value : '' }

function object(v: object, depth: number, above: readonly unknown[]): string {
  const inner = (x: unknown) => show(x, depth + 1, above)
  const list = (items: string[], all: number) => [...items, ...(all > items.length ? [`… ${all - items.length} more`] : [])]
  const wrap = (before: string, items: string[], [open, close]: [string, string]) => {
    if (items.length === 0) return `${before}${open}${close}`
    const line = `${before}${open}${open === '{' ? ' ' : ''}${items.join(', ')}${open === '{' ? ' ' : ''}${close}`
    if (line.length <= 76 && !line.includes('\n')) return line
    const pad = '  '.repeat(depth + 1)
    return `${before}${open}\n${items.map((i) => pad + i).join(',\n')}\n${'  '.repeat(depth)}${close}`
  }
  if (v instanceof Error) return depth === 0 ? errorText(v) : `[${errorName(v)}]`
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? 'Invalid Date' : v.toISOString()
  if (v instanceof RegExp) return String(RegExp.prototype.toString.call(v))
  if (v instanceof Promise) return 'Promise'
  const proto = Object.getPrototypeOf(v) as object | null
  const made = proto === null ? 'without a prototype' : nameOf(Object.getOwnPropertyDescriptor(proto, 'constructor')?.value)
  if (depth >= DEEP) return Array.isArray(v) ? `[Array(${v.length})]` : `[${made || 'Object'}]`
  if (Array.isArray(v)) {
    const items: string[] = []
    for (let i = 0; i < Math.min(v.length, MANY); i++) items.push(i in v ? inner(read(v, i)) : 'empty')
    return wrap(made === 'Array' ? '' : `${made} `, list(items, v.length), ['[', ']'])
  }
  if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
    const numbers = v as unknown as ArrayLike<number | bigint>
    return wrap(`${made}(${numbers.length}) `, list(Array.from({ length: Math.min(numbers.length, MANY) }, (_, i) => inner(numbers[i])), numbers.length), ['[', ']'])
  }
  if (v instanceof Map) return wrap(`Map(${v.size}) `, list([...v].slice(0, MANY).map(([k, x]) => `${inner(k)} => ${inner(x)}`), v.size), ['{', '}'])
  if (v instanceof Set) return wrap(`Set(${v.size}) `, list([...v].slice(0, MANY).map(inner), v.size), ['{', '}'])
  const keys = Object.keys(v)
  const items = keys.slice(0, MANY).map((k) => `${/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(k) ? k : JSON.stringify(k)}: ${inner(read(v, k))}`)
  return wrap(made === 'Object' ? '' : `${made || 'Object'} `, list(items, keys.length), ['{', '}'])
}

/** A property without running a getter. */
class Getter {}
Object.defineProperty(Getter, 'name', { value: 'getter' })
function read(v: object, key: string | number): unknown {
  const d = Object.getOwnPropertyDescriptor(v, key)
  return d && !('value' in d) ? new Getter() : d?.value
}

const errorName = (e: Error): string => {
  const [name, message] = [e.name, e.message].map((x) => (typeof x === 'string' ? x : ''))
  return message ? `${name || 'Error'}: ${message}` : name || 'Error'
}
export const errorText = errorName

/** What `console.log` and its like make of their arguments. Knows %s, %d, %i, %f, %o, %O, %c and %%. */
export function say(args: readonly unknown[]): string {
  const rest = [...args]
  let first = ''
  if (typeof rest[0] === 'string' && rest.length > 1) {
    first = (rest.shift() as string).replace(/%([sdifoOc%])/g, (all, kind: string) => {
      if (kind === '%') return '%'
      if (rest.length === 0) return all
      const v = rest.shift()
      if (kind === 'c') return ''
      if (kind === 's') return show(v)
      if (kind === 'o' || kind === 'O') return show(v, 1)
      const n = typeof v === 'symbol' ? NaN : kind === 'f' ? parseFloat(String(v)) : kind === 'i' ? parseInt(String(v), 10) : Number(v)
      return String(n)
    })
    return [first, ...rest.map((v) => show(v))].join(' ')
  }
  return rest.map((v) => show(v)).join(' ')
}

/** Rows and columns as lines of text. */
export function table(data: unknown): string {
  if (typeof data !== 'object' || data === null) return show(data)
  const rows = (Array.isArray(data) ? data.map((v, i) => [String(i), v] as const) : Object.keys(data).map((k) => [k, read(data, k)] as const)).slice(0, MANY)
  const columns = [...new Set(rows.flatMap(([, v]) => (typeof v === 'object' && v !== null ? Object.keys(v) : [])))].slice(0, 20)
  const plain = rows.some(([, v]) => typeof v !== 'object' || v === null)
  const head = ['', ...columns, ...(plain ? ['value'] : [])]
  const cells = rows.map(([k, v]) => {
    const inside = typeof v === 'object' && v !== null
    return [k, ...columns.map((c) => (inside && Object.hasOwn(v, c) ? show(read(v, c), 2) : '')), ...(plain ? [inside ? '' : show(v, 1)] : [])]
  })
  const wide = head.map((h, i) => Math.max(h.length, ...cells.map((r) => r[i]!.length)))
  const line = (r: string[]) => r.map((c, i) => c.padEnd(wide[i]!)).join('  ').trimEnd()
  return [line(head), line(wide.map((w) => '─'.repeat(w))), ...cells.map(line)].join('\n')
}
