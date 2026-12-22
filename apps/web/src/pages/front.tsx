/** The start page, and what an unknown address shows. The docs load on their own (site.tsx), so the start page stays light. */
import type { ComponentType } from 'react'
import { Action, Frame } from './Frame.tsx'
import { Landing } from './Landing.tsx'

export interface SitePage { title: string; description: string; Page: ComponentType }

const ABOUT = 'A text editor where you can revisit, branch and search every moment of your writing.'

export const START: SitePage = { title: 'Rootline: every draft is still here', description: ABOUT, Page: Landing }
export const NOWHERE: SitePage = { title: 'No page here · Rootline', description: ABOUT, Page: Nowhere }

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
