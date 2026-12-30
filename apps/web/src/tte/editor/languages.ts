/** The language of a file, from its name. Each one is a download of its own, made when a file needs it. */
import type { Extension } from '@codemirror/state'

export interface Language { name: string; load?: () => Promise<Extension> }

const js = (name: string, options: { jsx?: boolean; typescript?: boolean }): Language =>
  ({ name, load: async () => (await import('@codemirror/lang-javascript')).javascript(options) })
const HTML: Language = { name: 'HTML', load: async () => (await import('@codemirror/lang-html')).html() }
const CPP: Language = { name: 'C++', load: async () => (await import('@codemirror/lang-cpp')).cpp() }
const MARKDOWN: Language = { name: 'Markdown', load: async () => (await import('@codemirror/lang-markdown')).markdown() }
const PLAIN: Language = { name: 'Plain text' }

const BY_ENDING: Record<string, Language> = {
  js: js('JavaScript', { jsx: true }), mjs: js('JavaScript', {}), cjs: js('JavaScript', {}), jsx: js('JavaScript', { jsx: true }),
  ts: js('TypeScript', { typescript: true }), mts: js('TypeScript', { typescript: true }), tsx: js('TypeScript', { jsx: true, typescript: true }),
  html: HTML, htm: HTML, svg: HTML,
  css: { name: 'CSS', load: async () => (await import('@codemirror/lang-css')).css() },
  json: { name: 'JSON', load: async () => (await import('@codemirror/lang-json')).json() },
  md: MARKDOWN, markdown: MARKDOWN,
  py: { name: 'Python', load: async () => (await import('@codemirror/lang-python')).python() },
  c: { ...CPP, name: 'C' }, cc: CPP, cpp: CPP, cxx: CPP, h: CPP, hpp: CPP,
  java: { name: 'Java', load: async () => (await import('@codemirror/lang-java')).java() },
}

export function languageOf(path: string): Language {
  const ending = /[^/]\.([^./]+)$/.exec(path)?.[1]?.toLowerCase()
  return (ending !== undefined && Object.hasOwn(BY_ENDING, ending) && BY_ENDING[ending]) || PLAIN
}
