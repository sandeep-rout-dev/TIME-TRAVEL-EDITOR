/** The start page, and what an unknown address shows. The docs load on their own (site.tsx), so the start page stays light. */
import type { ComponentType } from 'react'
import { Action, Frame } from './Frame.tsx'
import { Landing } from './Landing.tsx'

export interface SitePage { title: string; description: string; Page: ComponentType }

const ABOUT = 'A code editor where a whole project can go back to any moment. Branch, compare, merge and search every step. Free, private, and it works offline.'

export const START: SitePage = { title: 'TTE, the Time-Travel Editor: your code, every moment, reversible', description: ABOUT, Page: Landing }
export const NOWHERE: SitePage = { title: 'No page here · TTE', description: ABOUT, Page: Nowhere }

function Nowhere() {
  return (
    <Frame>
      <main id="main" className="land lost">
        <h1>There is no page here</h1>
        <p className="sub">The address may be mistyped, or the page may have moved. Your projects are not affected: they are kept in this browser.</p>
        <p className="cta"><Action href="/">Go to the start page</Action><Action href="/app" quiet>See your projects</Action></p>
      </main>
    </Frame>
  )
}
