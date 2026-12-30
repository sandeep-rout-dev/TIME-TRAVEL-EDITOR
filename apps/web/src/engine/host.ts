/** What a worker needs to answer the page. Free of worker globals, so tests can run it directly. */
import { CorruptDocumentError } from '@rootline/core'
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
