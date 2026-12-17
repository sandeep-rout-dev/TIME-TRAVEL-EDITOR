import type { ReactNode } from 'react'
import { Demo } from '../landing/Demo.tsx'
import { Headline } from '../landing/Headline.tsx'
import { Sharing } from '../landing/Sharing.tsx'
import { Action, Frame } from './Frame.tsx'
import { NUMBERS } from './numbers.ts'

const QUESTIONS: [string, ReactNode][] = [
  ['Where is my writing kept?', <>Your documents are kept in this browser, on this device. There is no account, and nothing you write is sent anywhere. They are gone if you clear this site’s data, and a browser may also clear them when the device runs very low on space. So download the whole history of anything important. The file opens again here or in another browser.</>],
  ['How is this different from undo?', <>In most editors, going back and typing something new throws away what you had undone. Here the old text stays as its own branch, and you can return to it, compare with it or merge it.</>],
  ['How is this different from Git?', <>Git keeps the versions you decide to commit, and compares line by line. Rootline keeps versions while you write, with no commands, and compares by word, which suits prose. Git is built for working together; Rootline is for one writer on one device.</>],
  ['Does it work without a connection?', <>Yes. After your first visit, the whole site is stored in your browser and opens without a connection.</>],
  ['How long can a document be?', <>It was tested with a 1 MB text and 7,600 versions, which is longer than most novels. Typing and dragging stayed quick, with an occasional dropped frame. Opening a document that long takes a few seconds.</>],
  ['Which browsers does it support?', <>It has been tested in Chrome. Other current browsers should work, but have not been checked yet.</>],
]

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-title`} className="mx-auto mt-24 max-w-6xl scroll-mt-6 px-5 sm:mt-32">
    <h2 id={`${id}-title`} className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
    {children}
  </section>
)

export function Landing() {
  return (
    <Frame>
      <main id="main">
        <Headline>
          <p className="mt-5 max-w-[46ch] text-lg text-soft sm:text-xl">Rootline is a text editor where you can revisit, branch and search every moment of your writing.</p>
          <p className="mt-7"><Action href="/app">Start writing</Action></p>
        </Headline>

        <Section id="try" title="Go back, then write from there">
          <p className="mt-3 mb-7 max-w-[60ch] text-lg text-soft">This is the real editor. Drag along a line to travel through the story, stop anywhere, and type. What you had stays on its own line, and a new one begins.</p>
          <Demo />
        </Section>

        <Section id="how" title="How it works">
          <div className="mt-7 grid items-center gap-x-16 gap-y-10 lg:grid-cols-2">
            <div className="max-w-[58ch] space-y-4 text-lg">
              <p>Saving a full copy for every change would fill your device. So Rootline keeps the text as a tree of small pieces.</p>
              <p>When you change a word, it makes a new piece, and a new path from that piece up to the top. Everything else is <strong className="font-semibold">shared</strong> with the version before.</p>
              <p>Each version is one pointer to the top of its tree. Going back in time means following an older pointer.</p>
              <p><a href="/under-the-hood" className="font-semibold text-action underline underline-offset-4">See the tree of your own document</a></p>
            </div>
            <Sharing />
          </div>
        </Section>

        <Section id="numbers" title="Measured">
          <dl className="mt-8 grid gap-x-12 gap-y-10 md:grid-cols-3">
            {NUMBERS.map((n) => (
              <div key={n.value} className="border-t-[6px] border-action pt-4">
                <dt className="font-mono text-[clamp(2rem,4.4vw,2.9rem)] leading-tight tracking-tight">{n.value}</dt>
                <dd className="mt-2 text-lg text-soft">{n.what}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-8 max-w-[70ch] text-soft">On one laptop (AMD Ryzen 7 8840HS, Node 26), with simulated writing. <a href="/docs/benchmarks" className="font-semibold text-action underline underline-offset-4">How it was measured</a></p>
        </Section>

        <Section id="questions" title="Questions">
          <div className="mt-6 max-w-[75ch] divide-y divide-line border-y border-line">
            {QUESTIONS.map(([q, a]) => (
              <details key={q} className="group py-1">
                <summary className="flex cursor-pointer items-center justify-between gap-4 py-3 text-lg font-semibold marker:content-none [&::-webkit-details-marker]:hidden">{q}<span aria-hidden="true" className="text-2xl font-normal text-soft group-open:rotate-45">+</span></summary>
                <p className="pb-4 text-lg text-soft">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-12"><Action href="/app">Start writing</Action></p>
        </Section>
      </main>
    </Frame>
  )
}
