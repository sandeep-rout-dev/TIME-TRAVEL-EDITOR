import { Component, type ReactNode } from 'react'
import { Button } from './index.tsx'

/** If drawing a page fails, React removes all of it. This says so instead, and offers a way back. */
export class Boundary extends Component<{ children: ReactNode }, { problem: string | null }> {
  override state = { problem: null as string | null }

  static getDerivedStateFromError(e: unknown) {
    return { problem: e instanceof Error ? e.message : String(e) }
  }

  override render() {
    if (this.state.problem === null) return this.props.children
    return (
      <main className="mx-auto flex h-full max-w-lg flex-col justify-center gap-3 p-6">
        <h1 className="text-2xl font-semibold">Something went wrong on this page</h1>
        <p className="text-soft">Your writing is being saved as usual. Opening the document again should bring everything back. ({this.state.problem})</p>
        <div className="mt-2 flex gap-2">
          <Button kind="primary" onClick={() => location.reload()}>Open the document again</Button>
          <Button onClick={() => location.assign('/app')}>See your documents</Button>
        </div>
      </main>
    )
  }
}
