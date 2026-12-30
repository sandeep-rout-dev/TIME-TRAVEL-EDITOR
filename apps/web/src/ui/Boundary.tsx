import { Component, type ReactNode } from 'react'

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
        <p className="text-soft">Your work is being saved as usual. Opening the project again should bring everything back. ({this.state.problem})</p>
        <div className="mt-2 flex gap-2">
          <button type="button" className="b main" onClick={() => location.reload()}>Open the project again</button>
          <button type="button" className="b" onClick={() => location.assign('/app')}>See your projects</button>
        </div>
      </main>
    )
  }
}
