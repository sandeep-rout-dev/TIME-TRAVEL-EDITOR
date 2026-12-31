/** The views that are loaded only when the Studio is opened. */
import type { Project } from '@rootline/core'
import type { Steps } from '../timeline/steps.ts'
import { Branches } from './Branches.tsx'
import { Dna } from './Dna.tsx'
import { Statistics } from './Statistics.tsx'
import type { StudioView } from './StudioBar.tsx'
import { Versions } from './Versions.tsx'

export default function Views({ view, project, steps, shown, head, tip, file, writable, onFile, onDna, onLook, onBranch, onCompare, onName }: {
  view: StudioView; project: Project; steps: Steps; shown: number; head: number; /** The end of the branch on screen. */ tip: number; file: number | null; writable: boolean
  onFile(file: number): void; onDna(file: number): void; onLook(entry: number): void; onBranch(entry: number): void; onCompare(entry: number): void; onName(entry: number): void
}) {
  if (view === 'branches') return <Branches {...{ project, steps, shown, head, writable, onLook, onBranch, onCompare, onName }} />
  if (view === 'dna') return <Dna {...{ project, steps, file, tip, shown, onFile, onLook }} />
  if (view === 'versions') return <Versions {...{ project, steps, file, shown, onFile, onLook }} />
  return <Statistics project={project} steps={steps} onFile={onDna} />
}
