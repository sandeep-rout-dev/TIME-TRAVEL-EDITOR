/** What a worker needs to answer the page. Free of worker globals, so tests can run it directly. */
import { CorruptDocumentError, type FileForm } from '@rootline/core'
import type { FromHost, ToHost } from './client.ts'

/** Offsets count "\n" as the only line end. */
export const normalizeLines = (text: string) => text.replace(/\r\n?/g, '\n')

export function decode(bytes: Uint8Array): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new CorruptDocumentError('this is not a text file or a file with a history')
  }
  if (text.includes('\0')) throw new CorruptDocumentError('this is not a text file or a file with a history')
  return text
}

/** A text file as the editor holds it, and what it takes to write it as it was. */
export function readText(bytes: Uint8Array): { text: string; form: FileForm } {
  const raw = decode(bytes)
  const crlf = raw.split('\r\n').length - 1
  // With both kinds in one file, all lines get the kind that most of them have.
  return {
    text: normalizeLines(raw),
    form: { ...(crlf > raw.split('\n').length - 1 - crlf && { crlf: true }), ...(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf && { bom: true }) },
  }
}

/** Runs each request and sends back its answer, or its error as a name and a message. */
export const respond = (post: (m: FromHost) => void, act: (n: number, op: string, args: unknown[]) => Promise<unknown>) =>
  async ({ n, op, args }: ToHost): Promise<void> => {
    try {
      post({ n, ok: true, value: await act(n, op, args) })
    } catch (e) {
      const { name, message } = e instanceof Error || e instanceof DOMException ? e : new Error(String(e))
      post({ n, ok: false, error: { name, message } })
    }
  }
