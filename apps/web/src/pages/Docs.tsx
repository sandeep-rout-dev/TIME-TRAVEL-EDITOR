import type { ReactNode } from 'react'
import { Comparison, MEASURED } from '../charts/Comparison.tsx'
import { Frame, SOURCE } from './Frame.tsx'
import { TABLES } from './numbers.ts'

const PAGES = [['/docs', 'Architecture'], ['/docs/algorithms', 'Algorithms'], ['/docs/benchmarks', 'Benchmarks']] as const
const file = (path: string) => `${SOURCE}/blob/main/${path}`

function Doc({ at, lead, children }: { at: (typeof PAGES)[number][0]; lead: string; children: ReactNode }) {
  const title = PAGES.find(([p]) => p === at)![1]
  return (
    <Frame>
      <div className="docs">
        <nav aria-label="Docs">{PAGES.map(([path, name]) => <a key={path} href={path} aria-current={path === at ? 'page' : undefined}>{name}</a>)}</nav>
        <main id="main" className="doc">
          <h1>{title}</h1>
          <p className="lead">{lead}</p>
          {children}
        </main>
      </div>
    </Frame>
  )
}

const Cost = ({ children }: { children: ReactNode }) => <p className="cost"><strong>Cost:</strong> {children}</p>

export function Architecture() {
  return (
    <Doc at="/docs" lead="TTE has one idea at its centre: the engine remembers everything, and the rest of the program only shows or stores what it says.">
      <h2>The parts</h2>
      <pre>{`page                                        worker
editor  ⇄  history engine  ── changes ──▶  browser storage
  ▲            │          ◀── confirmed ──
  └─ changes ──┘`}</pre>
      <ul>
        <li><strong>The engine</strong> is written from scratch in TypeScript, with no other libraries. It holds every version of every file and answers every question about them.</li>
        <li><strong>The editor</strong> is CodeMirror, with its own undo switched off. What you type goes to the engine. When you travel, the engine sends back only the difference.</li>
        <li><strong>The worker</strong> is a second thread. It reads, checks and writes projects, so a long history never freezes the page.</li>
      </ul>

      <h2>One history for all files</h2>
      <p>Every file has its own history of versions. Above them, the project has a history of <em>steps</em>. A step says what happened, such as an edit, a new name or a deleted file, and which version of every file belongs to that moment. So going back to a step brings the whole project back.</p>
      <p>A step does not copy the list of files. The list is a small tree as well, and two neighbouring steps share almost all of it.</p>
      <p>Looking at a moment and going there are two things. While you drag the timeline, the project stays where it is. Only “Restore” and “Branch from here” change it, and both add to the history without removing anything.</p>

      <h2>Why each part runs where it does</h2>
      <p>A page can do one thing at a time. Anything that takes longer than a frame makes typing stutter, so slow work belongs in another thread. But threads talk by messages, and waiting for an answer takes time too.</p>
      <p>So the living history stays on the page, where a key press takes the engine a few microseconds. Reading and checking a long history takes much longer, so that happens in the worker. It sends the result in pieces, and the page puts them together in steps of about 8 ms.</p>
      <p>Searching was planned for the worker as well. Measuring showed that one version takes a fraction of a millisecond, so the page does it in steps of about 4 ms between frames. That saves keeping a second copy of the history.</p>

      <h2>Saving</h2>
      <p>Changes are saved 500 ms after you stop typing, at least every 3 seconds while you type, and when you leave the tab. Only new nodes are written, and the text, the steps and the summary go into one transaction, so a crash cannot separate them. The page counts something as saved once the worker confirms it, so a failed save loses nothing: the next one includes everything again.</p>
      <p>Only one tab can write to a project. Others open it read-only and can take over when the first one closes.</p>

      <h2>When something is damaged</h2>
      <p>Every stored node carries a checksum of its content and of the nodes below it. If a check fails, that file keeps its versions up to the damaged one, and every other file keeps everything. If a step of the project itself is damaged, the history ends before it. What is left out is set aside for download instead of being deleted.</p>

      <h2>Line endings</h2>
      <p>Inside, every line ends in one way. TTE remembers how a file you bring in was written, and downloads it that way again. If a file mixes two kinds, all its lines get the kind that most of them had.</p>

      <h2>Running code</h2>
      <p>JavaScript of your project runs in a frame of its own. The browser gives that frame no origin, so it has no access to anything this site has stored, and its policy allows no connection to anywhere, not even to this site. Inside it, a worker runs the code. A worker can be ended whatever it does, so an endless loop ends after 5 seconds and never freezes the page.</p>
      <p>Files import each other as modules do. Packages, TypeScript and the page’s own elements are not there. The code runs as it was at the moment on screen, and every run begins with a new frame.</p>
      <p>Each run is recorded with its step. After an error, TTE can run earlier steps until it finds two neighbours: one that ended without an error, and the next one that did not. If something broke and was repaired more than once, it finds one of the places.</p>

      <h2>Questions</h2>
      <p>“Ask” is a small grammar and not a language model. It takes the times out of a question, then what happened, and looks for the words that are left in the recorded steps. It shows how it understood the question, and every answer is a list of moments to go to.</p>

      <h2>Your privacy</h2>
      <p>The site contacts nobody else. Fonts and code come from the site itself, and your code never leaves the browser unless you download them.</p>
      <p className="more"><a href={file('docs/DECISIONS.md')}>Every design decision, with the alternatives</a></p>
    </Doc>
  )
}

export function Algorithms() {
  return (
    <Doc at="/docs/algorithms" lead="The methods behind each feature, with a small example and what each one costs. Here n is the length of the text, and k the number of edits between two versions.">
      <h2>A tree of text that never changes</h2>
      <p>The text is cut into pieces of up to 256 characters, held by a balanced tree called a <em>rope</em>. Nodes are never modified. An edit makes a new piece and a new path to the top, and points to the old nodes for everything else. This is <em>path copying</em>.</p>
      <pre>{`version 7          version 8 changes "in" to "back"
    ●                   ◆
   ╱ ╲                 ╱ ╲
  ●   ●               ●   ◆      ● shared   ◆ new
 ╱╲   ╱╲             ╱╲   ╱╲
The tide came in   The tide came back`}</pre>
      <Cost>O(log n) time and new nodes per edit. Opening any version is O(1): it is one pointer.</Cost>

      <h2>Versions and branches</h2>
      <p>Key presses are grouped into versions by pauses and by words. Versions form a graph: typing at an old version adds another child to it, which is a new branch. To compare two branches, the engine needs their newest common ancestor. Each version remembers its ancestors 1, 2, 4, 8 … steps back, so it can climb in jumps.</p>
      <Cost>O(log V) to find a common ancestor among V versions.</Cost>

      <h2>Comparing two versions</h2>
      <p>Every node knows which version made it. Walking down a newer version, any node older than the other version must be shared, so everything under it can be skipped. Only the pieces around the edits are left, and those are compared word by word with Myers’ algorithm.</p>
      <p>An insertion can often be described in two ways: added after a full stop, or before it. TTE always chooses the later place. Otherwise two branches could describe the same spot differently, and shared text would look changed.</p>
      <Cost>O(k log n), instead of O(n) for reading both texts.</Cost>

      <h2>Searching through time</h2>
      <p>How often does “size” occur in version 900? As often as in version 899, plus or minus what happened near the edit between them. So the first version is read in full, and every other only around its edit.</p>
      <Cost>O(V · k log n) for all versions.</Cost>

      <h2>Merging</h2>
      <p>Both branches are compared with the newest step they have in common, file by file. A file that only one of them changed is taken from there. If both changed it, the text is merged by whole lines: where only one side changed, that change is taken, and where they differ, you decide.</p>
      <p>Other things are questions too: a file deleted on one side and edited on the other, or renamed in two ways. Two new files with one name are both kept, and one gets the name of its branch.</p>
      <Cost>O(k log n).</Cost>

      <h2>Grouping steps</h2>
      <p>Typing makes a step for every word or two. Drawn one by one, they would hide what happened. Steps in one file with pauses of less than a minute become one point on the timeline, for up to five minutes. Dragging still goes through every step.</p>

      <h2>Following a line</h2>
      <p>The heatmap, the deleted lines and Code DNA all ask one question: what became of this line? TTE reads the versions of a file once, oldest first, one for each point of the timeline. Where two versions differ, an old and a new line count as the same line if they share at least half of their words. Lines without a partner are new, or deleted.</p>
      <p>That is a rule of thumb. A line that was rewritten completely counts as deleted and new.</p>
      <Cost>O(lines) for each point that changed the file, in slices of a few milliseconds.</Cost>

      <h2>Finding damage</h2>
      <p>The checksum of a node covers its text, or the checksums of the two nodes below it. The top one therefore covers a whole version, and one wrong character anywhere changes it. Git and other systems use the same idea, known as a <em>Merkle tree</em>.</p>
      <Cost>O(1) per new node when saving.</Cost>
      <p className="more"><a href={file('docs/LEARN.md')}>The full notes</a> <a href="/under-the-hood">See it in your own files</a></p>
    </Doc>
  )
}

export function Benchmarks() {
  return (
    <Doc at="/docs/benchmarks" lead="What was measured, how, and where the limits are. Every figure on this site comes from here.">
      <h2>How</h2>
      <p>All measurements come from one laptop: AMD Ryzen 7 8840HS, Windows 11, Node 26. The files are written by simulated writers that type, pause, delete, click elsewhere, and sometimes go back and start a branch. Ranges are from several runs. Times change from run to run, so compare sizes, not decimals.</p>
      {TABLES.map((t) => (
        <section key={t.title} aria-label={t.title}>
          <h2>{t.title}</h2>
          <p>{t.note}</p>
          <table>
            <thead><tr><th scope="col">What</th><th scope="col">Result</th></tr></thead>
            <tbody>{t.rows.map(([what, value]) => <tr key={what}><th scope="row">{what}</th><td>{value}</td></tr>)}</tbody>
          </table>
        </section>
      ))}
      {MEASURED.cells.length > 0 && (
        <>
          <h2 id="comparison">Beside simpler methods</h2>
          <p>The two usual ways to keep history are a full copy of every version, and a list of changes to replay. A third keeps the list and adds a full copy every 100 versions. All four replayed the same writing and had to give the same texts.</p>
          <p>No method wins everywhere. In long texts with many versions, TTE opens any version about as fast as changes with regular copies, and uses less memory. A plain list of changes uses the least memory of all. Each step of a scale is ten times the last.</p>
          <Comparison measures={['memory', 'open', 'search', 'file']} />
          <h3>When a simpler method is better</h3>
          <ul>
            <li><strong>Short texts.</strong> Changes with a copy every 100 versions use less memory than TTE and still open any version in a moment.</li>
            <li><strong>Space matters most.</strong> A list of changes takes the least, in memory and as a file. It is slower to open old versions, but for many editors still fast enough.</li>
            <li><strong>Searching.</strong> Lists of changes search every version faster in nearly every case.</li>
            <li><strong>Comparing versions of a short text.</strong> With many versions TTE is the slowest there. It is the fastest with long texts.</li>
            <li><strong>Few versions.</strong> Full copies are the simplest of all, and open at once.</li>
          </ul>
        </>
      )}
      <h2>Limits</h2>
      <ul>
        <li><strong>Opening a very long history takes a second or more,</strong> because every node is read and checked.</li>
        <li><strong>Dragging a large project drops a frame now and then,</strong> most often when the next moment shows another file.</li>
        <li><strong>Speed was measured only in Chrome.</strong> The main steps were also tested in Firefox and in WebKit, the engine of Safari, but not in Safari itself.</li>
        {MEASURED.cells.length > 0
          ? <li><strong>The simpler methods are our own versions of them,</strong> written with care but not taken from a product.</li>
          : <li><strong>Full copies were calculated, not built.</strong> A measured comparison with full copies and with lists of changes is planned.</li>}
      </ul>
      <p className="more"><a href={file('docs/BENCHMARKS.md')}>All results, and how to run them yourself</a></p>
    </Doc>
  )
}
