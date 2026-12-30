/** A zip file, stored without compression: small enough here, and every system opens it. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})
const crc32 = (data: Uint8Array) => ~data.reduce((c, b) => TABLE[(c ^ b) & 255]! ^ (c >>> 8), ~0) >>> 0

const NAMES_IN_UTF8 = 1 << 11

export function zip(files: readonly (readonly [path: string, content: string | Uint8Array])[], at = new Date()): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1)
  const date = ((Math.max(1980, at.getFullYear()) - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()
  const parts = files.map(([path, content]) => {
    const [name, data] = [encoder.encode(path), typeof content === 'string' ? encoder.encode(content) : content]
    // What both of a file's headers have in common.
    const facts = new DataView(new ArrayBuffer(26))
    ;[20, NAMES_IN_UTF8, 0, time, date].forEach((v, i) => facts.setUint16(i * 2, v, true))
    ;[crc32(data), data.length, data.length].forEach((v, i) => facts.setUint32(10 + i * 4, v, true))
    facts.setUint16(22, name.length, true)
    return { name, data, facts: new Uint8Array(facts.buffer) }
  })
  const body = parts.reduce((n, p) => n + 30 + p.name.length + p.data.length, 0)
  const list = parts.reduce((n, p) => n + 46 + p.name.length, 0)
  const out = new Uint8Array(body + list + 22)
  const view = new DataView(out.buffer)
  let here = 0
  let entry = body
  for (const { name, data, facts } of parts) {
    view.setUint32(entry, 0x02014b50, true)
    view.setUint16(entry + 4, 20, true)
    out.set(facts, entry + 6)
    view.setUint32(entry + 42, here, true)
    out.set(name, entry + 46)
    entry += 46 + name.length
    view.setUint32(here, 0x04034b50, true)
    out.set(facts, here + 4)
    out.set(name, here + 30)
    out.set(data, here + 30 + name.length)
    here += 30 + name.length + data.length
  }
  view.setUint32(entry, 0x06054b50, true)
  view.setUint16(entry + 8, parts.length, true)
  view.setUint16(entry + 10, parts.length, true)
  view.setUint32(entry + 12, list, true)
  view.setUint32(entry + 16, body, true)
  return out
}
