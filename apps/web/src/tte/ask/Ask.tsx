import { ArrowUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { moment } from '../format.ts'
import { type Answer, Asking, type Context } from './answer.ts'

const SLICE = 8
const EXAMPLES = ['What did I do today?', 'What did I delete?', 'When did it last work?', 'Which files change most?', 'How long did I work this week?']

/** Questions about the history, answered from the recorded steps and nowhere else. */
export function Ask({ context, shown, onLook }: { context: Omit<Context, 'now'>; shown: number; onLook(entry: number, file?: number): void }) {
  const [text, setText] = useState('')
  const [asked, setAsked] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef(context)
  latest.current = context
  useEffect(() => () => clearTimeout(timer.current), [])

  const ask = (question: string) => {
    clearTimeout(timer.current)
    setText(question)
    setAsked(question)
    setAnswer(null)
    const asking = new Asking(question, { ...latest.current, now: Date.now() })
    const work = () => {
      if (asking.advance(performance.now() + SLICE)) setAnswer(asking.answer())
      else timer.current = setTimeout(work, 0)
    }
    timer.current = setTimeout(work, 0)
  }
  const { project } = context
  return (
    <div className="ask">
      <form onSubmit={(e) => { e.preventDefault(); ask(text) }}>
        <input className="field" type="text" aria-label="Ask about the history" placeholder="Ask about the history" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="ic" aria-label="Ask" title="Ask"><ArrowUp size={16} /></button>
      </form>
      <div role="status">
        {asked && !answer && <p className="text-soft">Looking through the steps</p>}
        {answer && <>
          {answer.understood && <p className="meant">{answer.understood}</p>}
          <p>{answer.says}</p>
        </>}
      </div>
      {answer && answer.hits.length > 0 && (
        <ol>
          {answer.hits.map((h, i) => (
            <li key={i}>
              <button type="button" className={`ev ${h.entry === shown ? 'on' : ''}`} onClick={() => onLook(h.entry, h.file)}>
                <b>{h.text}</b><small>{moment(project.version(h.entry).updatedAt)}</small>
                {h.code && <small className="code">{h.code}</small>}
              </button>
            </li>
          ))}
        </ol>
      )}
      {answer?.more && <p className="text-soft">The newest are shown. A time or a file in the question narrows it down.</p>}
      {(!asked || answer?.help || (answer && answer.hits.length === 0)) && (
        <div className="examples">
          <p className="text-soft">{asked ? 'This works, for example:' : 'Ask when something was written, changed or deleted, in your own words. The answers come from the recorded steps on this device.'}</p>
          {EXAMPLES.map((e) => <button key={e} type="button" onClick={() => ask(e)}>{e}</button>)}
        </div>
      )}
    </div>
  )
}
