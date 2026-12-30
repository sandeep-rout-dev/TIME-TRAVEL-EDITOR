export function download(name: string, data: string | Uint8Array, type = 'application/octet-stream'): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim() || 'document' })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`
