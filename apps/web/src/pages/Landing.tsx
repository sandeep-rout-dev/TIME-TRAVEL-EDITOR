import { Action, Frame } from './Frame.tsx'

export function Landing() {
  return (
    <Frame>
      <main id="main">
        <section className="mx-auto max-w-6xl px-5 pt-10">
          <h1 className="text-5xl font-semibold">Every draft is still here.</h1>
          <p className="mt-5 text-soft">Rootline is a text editor where you can revisit, branch and search every moment of your writing.</p>
          <p className="mt-6"><Action href="/app">Start writing</Action></p>
        </section>
      </main>
    </Frame>
  )
}
