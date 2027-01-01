/** What the page, the locked frame and the worker in it say to each other. */

/** A module of the project. A number stands for the address of an earlier module of the list. */
export interface Module { path: string; code: (string | number)[] }
export interface Job { modules: Module[]; /** Milliseconds. */ limit: number }

/** The name under which the code finds the import that is counted. */
export const IMPORT = 'tte import'

export type Level = 'log' | 'info' | 'warn' | 'error' | 'debug'
export interface Line { level: Level; text: string }
export interface Place { path: string; line: number; column: number }

export interface Result {
  /** `slow`: ended by us, because it took too long. `stopped`: by the user. */
  end: 'ok' | 'error' | 'slow' | 'stopped'
  ms: number
  error?: string
  where?: Place
  /** More was printed than is shown. */
  cut?: boolean
}

export type FromBox = { ready: true } | { began: true } | { lines: Line[] } | { result: Result }
export type ToBox = { job: Job } | { stop: true }

export const LIMIT = 5000
export const MOST_LINES = 2000
export const MOST_TEXT = 200_000
export const MOST_ERROR = 10_000
/** What the worker may need to start, before the limit begins. Milliseconds. */
export const START = 10_000
