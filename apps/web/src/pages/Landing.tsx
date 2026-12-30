import type { ReactNode } from 'react'
import { Demo } from '../tte/landing/Demo.tsx'
import { FORK, LOST, MOMENTS } from '../tte/landing/facts.ts'
import { Action, Frame } from './Frame.tsx'
import { NUMBERS } from './numbers.ts'

const STEPS: [string, string][] = [
  ['Write', 'Open the editor and type. There is no account.'],
  ['It remembers', 'Every small step is kept. Only what changed takes space.'],
  ['Go back', 'Drag, play, or search every version.'],
  ['Branch', 'Change the past without losing the present.'],
  ['Restore', 'Bring back the whole project, or one file.'],
]

const QUESTIONS: [string, ReactNode][] = [
  ['Where is my code kept?', <>In this browser, on this device. There is no account, and nothing you write is sent anywhere. It is gone if you clear this site’s data, and a browser may also clear it when the device runs very low on space. So download a project with its history if it matters. The file opens again here or in another browser.</>],
  ['How is this different from undo?', <>In most editors, going back and typing something new throws away what you had undone. Here it stays as its own branch. And undo here covers the whole project, not one file at a time.</>],
  ['How is this different from Git?', <>Git keeps what you decide to commit. TTE keeps every step while you type, with no commands. Git is built for working together and for whole teams; TTE is for one person on one device. They go well together: download the files and commit them.</>],
  ['Can it run my code?', <>Not yet. It has colours for JavaScript, TypeScript, HTML, CSS, JSON, Markdown, Python, C, C++ and Java. Running JavaScript is planned.</>],
  ['Does it work without a connection?', <>Yes. After your first visit, the whole site is stored in your browser and opens without a connection.</>],
  ['I wrote texts in Rootline, the editor that was here before. Where are they?', <>In your list of projects, with every version, branch and bookmark. Each one is a project with one file. Bookmarks are called snapshots now.</>],
  ['Which browsers does it support?', <>It is tested in Chrome, in Firefox and in WebKit, the engine of Safari, but not in Safari itself.</>],
]

export function Landing() {
  return (
    <Frame>
      <main id="main" className="land">
        <div className="hero">
          <h1><span>Your code.</span><span>Every moment.</span><span className="rev">Reversible.</span></h1>
          <div>
            <p>Travel through the whole history of a project, bring back what you lost, and try another way without giving up the first. A code editor built around time.</p>
            <p className="cta"><Action href="/app">Launch editor</Action><Action href="#demo" quiet>Try it below</Action></p>
          </div>
        </div>
        <Demo />
        <p className="hint">This is the editor itself, with a recorded sample. Drag the timeline.</p>

        <section id="features" aria-labelledby="together" className="sec">
          <h2 id="together">Every file goes back together</h2>
          <p className="sub">One timeline holds the whole project. Pick a moment, and each file returns to what it was. Files you had not created yet disappear until you come back.</p>
          <div className="three">
            {MOMENTS.map((m) => (
              <div key={m.at}>
                <h3 className={'live' in m ? 'is-now' : 'is-past'}>{m.at}{'live' in m && ', live'}</h3>
                <ul>{m.files.map(([path, lines]) => <li key={path} className={lines === null ? 'gone' : ''}><span>{path}</span><small>{lines === null ? 'not there yet' : `${lines} lines`}</small></li>)}</ul>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="branch" className="sec split">
          <div>
            <h2 id="branch">Try the other idea, too</h2>
            <p className="sub">Go back, choose “Branch from here”, and write. What came after stays where it was, ready to compare or merge. If both changed the same lines, you decide which to keep.</p>
          </div>
          <figure className="pane-picture"><Fork /></figure>
        </section>

        <section aria-labelledby="gone" className="sec split">
          <div>
            <h2 id="gone">Deleted is not gone</h2>
            <p className="sub">Search all of time for a piece of code you removed. You see when it came and when it went, and go straight to the moment before.</p>
          </div>
          <figure className="pane-picture found">
            <figcaption>All of time: <b>{LOST.text}</b></figcaption>
            <p><strong className="went">Went</strong> {LOST.went} <span>{LOST.file}</span></p>
            <pre>{LOST.lines.map((l) => <span key={l}>{l}{'\n'}</span>)}</pre>
            <p><strong className="came">Came</strong> {LOST.came} <span>{LOST.file}</span></p>
          </figure>
        </section>

        <section id="how" aria-labelledby="how-title" className="sec">
          <h2 id="how-title">How it works</h2>
          <ol className="how">{STEPS.map(([t, p]) => <li key={t}><h3>{t}</h3><p>{p}</p></li>)}</ol>
          <p className="sub">Each file is kept as a tree of small pieces. A change makes a few new pieces and shares all the others with the version before. That is why every step can be kept, and why going back is only following an older pointer. <a href="/docs">The details</a></p>
        </section>

        <section aria-labelledby="numbers" className="sec">
          <h2 id="numbers">Measured, not promised</h2>
          <dl className="numbers">{NUMBERS.map((n) => <div key={n.value}><dt>{n.value}</dt><dd>{n.what}</dd></div>)}</dl>
          <p className="sub">On one laptop (AMD Ryzen 7 8840HS), with simulated writing. <a href="/docs/benchmarks">How it was measured, and where simpler methods win</a></p>
        </section>

        <section aria-labelledby="questions" className="sec">
          <h2 id="questions">Questions</h2>
          <div className="faq">
            {QUESTIONS.map(([q, a]) => <details key={q}><summary>{q}<span aria-hidden="true">+</span></summary><p>{a}</p></details>)}
          </div>
        </section>

        <section aria-labelledby="end" className="sec closing">
          <h2 id="end">Take control of your coding timeline</h2>
          <Action href="/app">Launch editor</Action>
        </section>
      </main>
    </Frame>
  )
}

/** The branch of the sample, drawn as the timeline draws it. */
function Fork() {
  const main = [40, 120, 200, 340, 470, 600]
  return (
    <svg viewBox="0 0 640 250" role="img" aria-label={`The line main goes on, while the branch ${FORK.name} leaves it at ${FORK.from}`}>
      <g fill="none" strokeWidth={4} strokeLinecap="round"><path d="M40 90H600" stroke="var(--track)" /><path d="M200 90C250 90 230 180 290 180H450" stroke="var(--violet)" /></g>
      {main.map((x) => <circle key={x} cx={x} cy={90} r={8} fill="var(--bg2)" stroke="var(--track)" strokeWidth={4} />)}
      {[300, 450].map((x) => <circle key={x} cx={x} cy={180} r={8} fill="var(--bg2)" stroke="var(--violet)" strokeWidth={4} />)}
      <text x={30} y={54}>main: sort the list</text><text x={470} y={186}>{FORK.name}: another way</text>
      <text x={182} y={136} textAnchor="end" className="at">{FORK.from}</text>
    </svg>
  )
}
