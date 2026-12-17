/** The reading pages: the start page and the docs. */
import type { ComponentType } from 'react'
import { Algorithms, Architecture, Benchmarks } from './Docs.tsx'
import { plain } from '../offline/pages.ts'
import { Action, Frame } from './Frame.tsx'
import { Landing } from './Landing.tsx'

interface SitePage { title: string; description: string; Page: ComponentType }

const ABOUT = 'A text editor where you can revisit, branch and search every moment of your writing.'

export const PAGES: Record<string, SitePage> = {
  '/': { title: 'Rootline: every draft is still here', description: ABOUT, Page: Landing },
  '/docs': { title: 'Architecture · Rootline', description: 'How Rootline keeps every version of a text, and why each part runs where it does.', Page: Architecture },
  '/docs/algorithms': { title: 'Algorithms · Rootline', description: 'Path copying, structural diff, search through time, merging and word ages, explained with small examples.', Page: Algorithms },
  '/docs/benchmarks': { title: 'Benchmarks · Rootline', description: 'What was measured, how, on which machine, and where the limits are.', Page: Benchmarks },
}

const NOWHERE: SitePage = { title: 'No page here · Rootline', description: ABOUT, Page: Nowhere }

export const pageAt = (path: string): SitePage => PAGES[plain(path)] ?? NOWHERE

function Nowhere() {
  return (
    <Frame>
      <main id="main" className="mx-auto max-w-2xl px-5 py-24">
        <h1 className="text-3xl font-semibold tracking-tight">There is no page here</h1>
        <p className="mt-3 max-w-prose text-soft">The address may be mistyped, or the page may have moved. Your documents are not affected: they are kept in this browser.</p>
        <p className="mt-6 flex flex-wrap gap-3"><Action href="/">Go to the start page</Action><Action href="/app" quiet>See your documents</Action></p>
      </main>
    </Frame>
  )
}
