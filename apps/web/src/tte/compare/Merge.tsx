import { type FileChoice, type FileMerge, openQuestions, type Project, type ProjectMergePlan, type Resolution } from '@rootline/core'
import { Check, X } from 'lucide-react'
import { useId } from 'react'
import { plural } from '../../engine/app.ts'

export type Choices = ReadonlyMap<number, FileChoice>

/** The choices as the merge needs them: whole lines, so a text of one's own ends like the lines it replaces. */
export const finished = (plan: ProjectMergePlan, choices: Choices): Choices => new Map([...choices].map(([file, c]) => {
  const conflicts = plan.files.find((f) => f.file === file)?.text?.conflicts
  const text = c.text?.map((r, i) => {
    const k = conflicts?.[i]
    return r && typeof r === 'object' && r.text && !r.text.endsWith('\n') && k && (k.ours || k.theirs).endsWith('\n') ? { text: `${r.text}\n` } : r
  })
  return [file, text ? { ...c, text } : c]
}))

/** What a merge brings, file by file, and the questions it leaves. */
export function Merge({ project, plan, branches, onBranch, choices, onChoices, onMerge, onClose }: {
  project: Project; plan: ProjectMergePlan | null
  branches: readonly { tip: number; name: string }[]; onBranch(tip: number): void
  choices: Choices; onChoices(c: Choices): void; onMerge(): void; onClose(): void
}) {
  const [ours, theirs] = plan ? [plan.ours, plan.theirs].map((id) => project.lineName(project.lineOf(id))) as [string, string] : ['', '']
  const left = plan?.files.reduce((n, f) => n + openQuestions(f, choices.get(f.file)), 0) ?? 0
  const set = (file: number, change: FileChoice) => onChoices(new Map(choices).set(file, { ...choices.get(file), ...change }))
  return (
    <section className="cmp" aria-label="Merge">
      <header>
        <h2 className="font-medium">Merge</h2>
        {branches.length > 0 && (
          <select className="field !w-auto" aria-label="Branch to merge" value={plan?.theirs} onChange={(e) => onBranch(Number(e.target.value))}>
            {branches.map((b) => <option key={b.tip} value={b.tip}>{b.name}</option>)}
          </select>
        )}
        {plan && <p>into <b className="font-medium">{ours}</b></p>}
        <span className="ml-auto flex items-center gap-2">
          <span role="status" className="text-soft">{plan && (left > 0 ? `${plural(left, 'question')} left` : 'Ready to merge')}</span>
          <button type="button" className="b small main" disabled={!plan || left > 0} onClick={onMerge}>Merge</button>
          <button type="button" className="ic" aria-label="Close merge" title="Close" onClick={onClose}><X size={17} /></button>
        </span>
      </header>
      {!plan ? <p className="blank">There is no other branch to merge.</p> : (
        <div className="mergebody" tabIndex={0} role="region" aria-label="What the merge brings">
          {plan.files.length === 0 && <p className="text-soft">Both branches have the same files already. Merging only records that they belong together.</p>}
          {plan.files.map((f) => <FileCard key={f.file} f={f} ours={ours} theirs={theirs} choice={choices.get(f.file) ?? {}} onChoice={(c) => set(f.file, c)} />)}
        </div>
      )}
    </section>
  )
}

function FileCard({ f, ours, theirs, choice, onChoice }: { f: FileMerge; ours: string; theirs: string; choice: FileChoice; onChoice(c: FileChoice): void }) {
  const path = (f.ours ?? f.theirs)!.path
  const open = openQuestions(f, choice)
  const asked = f.presence || f.name || (f.text?.conflicts.length ?? 0) > 0
  const plain = !f.ours ? `New from ${theirs}` : !f.theirs ? `Deleted on ${theirs}` : f.text ? 'Changed on both, in different places' : f.path !== f.ours.path && f.version === f.ours.version ? `Renamed on ${theirs} to ${f.path}` : `Changed on ${theirs}`
  return (
    <article className="card" aria-label={path}>
      <h3><span className="font-mono">{path}</span>{asked ? open > 0 ? <em>{plural(open, 'question')}</em> : <em className="ok"><Check size={13} />Settled</em> : <em className="ok">{plain}</em>}</h3>
      {f.presence && (
        <Pick legend={f.presence.ours ? `You changed it, ${theirs} deleted it.` : `You deleted it, ${theirs} changed it.`} value={choice.presence} onPick={(presence) => onChoice({ presence })}
          options={[['ours', f.presence.ours ? 'Keep it' : 'Leave it deleted'], ['theirs', f.presence.theirs ? 'Bring it back' : 'Delete it']]} />
      )}
      {f.name && <Pick legend="It was renamed on both branches." value={choice.name} onPick={(name) => onChoice({ name })} options={[['ours', f.name.ours], ['theirs', f.name.theirs]]} />}
      {f.text?.conflicts.map((c, i) => {
        const now = choice.text?.[i] ?? null
        const pick = (r: Resolution) => onChoice({ text: Array.from({ length: f.text!.conflicts.length }, (_, k) => (k === i ? r : choice.text?.[k] ?? null)) })
        return (
          <div key={i} className="conflict">
            <div className="two">
              <figure className={now === 'ours' || now === 'both' ? 'on' : ''}><figcaption>{ours}, yours</figcaption><pre tabIndex={0}>{c.ours.replace(/\n$/, '') || <i>nothing here</i>}</pre></figure>
              <figure className={now === 'theirs' || now === 'both' ? 'on' : ''}><figcaption>{theirs}</figcaption><pre tabIndex={0}>{c.theirs.replace(/\n$/, '') || <i>nothing here</i>}</pre></figure>
            </div>
            <Pick legend={`Place ${i + 1} of ${f.text!.conflicts.length}`} value={typeof now === 'object' && now ? 'own' : now ?? undefined}
              onPick={(v) => pick(v === 'own' ? { text: c.ours || c.theirs } : v)} options={[['ours', 'Keep yours'], ['theirs', 'Take theirs'], ['both', 'Keep both'], ['own', 'Write it yourself']]} />
            {typeof now === 'object' && now && <textarea className="field" aria-label="Your own text for this place" rows={Math.min(12, now.text.split('\n').length + 1)} value={now.text} spellCheck={false} onChange={(e) => pick({ text: e.target.value })} />}
          </div>
        )
      })}
    </article>
  )
}

function Pick<T extends string>({ legend, value, options, onPick }: { legend: string; value: T | undefined; options: readonly (readonly [T, string])[]; onPick(v: T): void }) {
  const name = useId()
  return (
    <fieldset className="pick">
      <legend>{legend}</legend>
      {options.map(([v, text]) => <label key={v} className={v === value ? 'on' : ''}><input type="radio" name={name} checked={v === value} onChange={() => onPick(v)} />{text}</label>)}
    </fieldset>
  )
}
