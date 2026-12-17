import { Headline } from '../landing/Headline.tsx'
import { Action, Frame } from './Frame.tsx'

export function Landing() {
  return (
    <Frame>
      <main id="main">
        <Headline>
          <p className="mt-5 max-w-[46ch] text-lg text-soft sm:text-xl">Rootline is a text editor where you can revisit, branch and search every moment of your writing.</p>
          <p className="mt-7"><Action href="/app">Start writing</Action></p>
        </Headline>
      </main>
    </Frame>
  )
}
