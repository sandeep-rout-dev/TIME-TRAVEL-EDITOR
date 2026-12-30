/** Every reading page: the start page and the docs. */
import { plain } from '../offline/pages.ts'
import { Algorithms, Architecture, Benchmarks } from './Docs.tsx'
import { NOWHERE, type SitePage, START } from './front.tsx'

export const PAGES: Record<string, SitePage> = {
  '/': START,
  '/docs': { title: 'Architecture · TTE', description: 'How TTE keeps every step of a project, and why each part runs where it does.', Page: Architecture },
  '/docs/algorithms': { title: 'Algorithms · TTE', description: 'Path copying, structural diff, search through time, merging and grouping, explained with small examples.', Page: Algorithms },
  '/docs/benchmarks': { title: 'Benchmarks · TTE', description: 'What was measured, how, on which machine, and where the limits are.', Page: Benchmarks },
}

export const pageAt = (path: string): SitePage => PAGES[plain(path)] ?? NOWHERE
