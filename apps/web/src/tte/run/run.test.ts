import { javascriptLanguage } from '@codemirror/lang-javascript'
import { describe, expect, test } from 'vitest'
import { hintFor, modulesOf, syntaxAt } from './modules.ts'
import { say, show, table } from './show.ts'

const { parser } = javascriptLanguage
const files = (all: Record<string, string>) => new Map(Object.entries(all).map(([k, v]) => [k, () => v]))
const made = (all: Record<string, string>, entry: string) => {
  const r = modulesOf(parser, files(all), entry)
  return 'problem' in r ? r.problem : r.modules.map((m) => [m.path, m.code])
}

describe('putting modules together', () => {
  test('each file once, what is imported first, and only the names replaced', () => {
    expect(made({
      'src/index.js': "import { a } from './a.js'\nimport './b'\nexport * from '../lib/index.js'\nconst x = await import('./a.js') // './no.js'",
      'src/a.js': 'export const a = 1', 'src/b.js': "import { a } from '/src/a.js'", 'lib/index.js': '', 'unused.js': '',
    }, 'src/index.js')).toEqual([
      ['src/a.js', ['export const a = 1']], ['src/b.js', ["import { a } from '", 0, "'"]], ['lib/index.js', ['']],
      ['src/index.js', ["import { a } from '", 0, "'\nimport '", 1, "'\nexport * from '", 2, "'\nconst x = await import('", 0, "') // './no.js'"]],
    ])
  })

  test('JSON is a module too', () => {
    expect(made({ 'a.js': "import d from './d.json' with { type: 'json' }\nd", 'd.json': '{"x":"</script>"}' }, 'a.js')).toEqual([
      ['d.json', ['export default JSON.parse("{\\"x\\":\\"</script>\\"}")']], ['a.js', ["import d from '", 0, "'", '\nd']],
    ])
    expect(made({ 'a.js': "import d from './d.json'", 'd.json': '{x}' }, 'a.js')).toMatchObject({ path: 'd.json' })
  })

  test('what cannot be imported is named, with its place', () => {
    const say = (code: string, more = {}) => made({ 'src/a.js': `\n${code}`, ...more }, 'src/a.js') as { message: string; line: number; path: string }
    expect(say("import _ from 'lodash'")).toMatchObject({ path: 'src/a.js', line: 2, message: expect.stringContaining('“lodash” is a package') })
    expect(say("import _ from 'https://x.y/z.js'").message).toContain('network')
    expect(say("import _ from 'node:fs'").message).toContain('belongs to Node')
    expect(say("import _ from './b.js'").message).toContain('There is no file “src/b.js”')
    expect(say("import _ from '../../b.js'").message).toContain('There is no file')
    expect(say("import _ from './b.ts'", { 'src/b.ts': '' }).message).toContain('not JavaScript')
    expect(say("import _ from './b.js'", { 'src/b.js': "import './a.js'" }).message).toContain('src/a.js → src/b.js → src/a.js')
  })

  test('the place of a mistake in the writing', () => {
    expect(syntaxAt(parser, 'const a = 1\nconst b = ;\n')).toBe(2)
    expect(syntaxAt(parser, 'const a = 1\n')).toBe(null)
  })

  test('hints for code from another place', () => {
    expect(hintFor('ReferenceError: require is not defined')).toContain('import')
    expect(hintFor("ReferenceError: Can't find variable: document")).toContain('without a page')
    expect(hintFor('ReferenceError: jobs is not defined')).toBe(null)
    expect(hintFor('TypeError: x')).toBe(null)
  })
})

describe('values as text', () => {
  test('plain ones', () => {
    expect([1, -0, 'a', true, null, undefined, 5n, Symbol('s')].map((v) => show(v))).toEqual(['1', '-0', 'a', 'true', 'null', 'undefined', '5n', 'Symbol(s)'])
  })

  test('objects, lists, and classes', () => {
    class Queue { items = [{ item: 'resize', priority: 0 }] }
    expect(show({ a: 1, 'b-c': ['x', [1]], f() {}, Q: Queue })).toBe('{ a: 1, "b-c": ["x", [1]], f: [function f], Q: [class Queue] }')
    expect(show(new Queue())).toBe('Queue { items: [{ item: "resize", priority: 0 }] }')
    expect(show([])).toBe('[]')
    expect(show({})).toBe('{}')
    expect(show([1, , 3])).toBe('[1, empty, 3]') // eslint-disable-line no-sparse-arrays
    expect(show(new Map([['a', { b: 1 }]]))).toBe('Map(1) { "a" => { b: 1 } }')
    expect(show(new Set([1, 'x']))).toBe('Set(2) { 1, "x" }')
    expect(show(new Uint8Array([1, 2]))).toBe('Uint8Array(2) [1, 2]')
    expect(show(Object.create(null))).toBe('without a prototype {}')
    expect(show(new Date(0))).toBe('1970-01-01T00:00:00.000Z')
    expect(show(new TypeError('no'))).toBe('TypeError: no')
  })

  test('long ones are broken into lines, and very long ones cut', () => {
    expect(show({ aaaaaaaaaaaaaaaaaaaaaaaaa: 'x'.repeat(30), b: 'y'.repeat(30) })).toBe(`{\n  aaaaaaaaaaaaaaaaaaaaaaaaa: "${'x'.repeat(30)}",\n  b: "${'y'.repeat(30)}"\n}`)
    expect(show(Array.from({ length: 150 }, (_, i) => i))).toContain('… 50 more')
    expect(show('x'.repeat(20_000)).length).toBeLessThan(10_100)
  })

  test('circles, depth, and code hidden in a value', () => {
    const a: Record<string, unknown> = { b: { c: { d: { e: 1 } } } }
    a.self = a
    expect(show(a)).toBe('{ b: { c: { d: [Object] } }, self: [itself] }')
    let ran = false
    const trap = { get x() { ran = true; return 1 }, toString() { ran = true; return '' }, toJSON() { ran = true } }
    expect(show(trap)).toContain('x: getter {}')
    expect(ran).toBe(false)
    expect(show(new Proxy({}, { ownKeys() { throw new Error('no') } }))).toBe('[cannot be shown]')
  })

  test('what console.log makes of its arguments', () => {
    expect(say(['a', 1, 'b'])).toBe('a 1 b')
    expect(say(['%s is %d%%, %c%o', 'x', '5', 'color:red', { a: 'b' }, 'more'])).toBe('x is 5%, { a: "b" } more')
    expect(say(['100%'])).toBe('100%')
    expect(say([])).toBe('')
  })

  test('tables', () => {
    expect(table([{ a: 1, b: 'x' }, { a: 22 }])).toBe('   a   b\n─  ──  ───\n0  1   "x"\n1  22')
    expect(table(['p', 'q'])).toBe('   value\n─  ─────\n0  "p"\n1  "q"')
  })
})
