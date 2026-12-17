/** What every reading page has around it: the header, the footer, and links that look like buttons. */
import type { ReactNode } from 'react'
import { cx } from '../ui/basic.tsx'

export const SOURCE = 'https://github.com/sandeep-rout-dev/TIME-TRAVEL-EDITOR'

/** A link that looks like a button. */
export function Action({ href, quiet, small, children }: { href: string; quiet?: boolean; small?: boolean; children: ReactNode }) {
  return <a href={href} className={cx('inline-flex shrink-0 items-center rounded-control font-semibold whitespace-nowrap', small ? 'h-9 px-3' : 'h-11 px-5 text-base', quiet ? 'border border-control bg-sheet hover:bg-bg' : 'bg-action text-on hover:opacity-90')}>{children}</a>
}

const LINKS = [['/#how', 'How it works'], ['/under-the-hood', 'Under the hood'], ['/docs', 'Docs']] as const

export function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="h-full overflow-y-auto scroll-smooth" id="page">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-control focus:bg-sheet focus:px-3 focus:py-2">Skip to the text</a>
      <header className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 px-5 py-4">
        <a href="/" className="text-lg font-semibold tracking-tight">Rootline</a>
        <nav aria-label="Site" className="order-last flex w-full gap-x-5 sm:order-none sm:ml-auto sm:w-auto">
          {LINKS.map(([href, text]) => <a key={href} href={href} className="py-1.5 whitespace-nowrap text-soft hover:text-ink hover:underline">{text}</a>)}
        </nav>
        <span className="max-sm:ml-auto"><Action href="/app" small>Open the app</Action></span>
      </header>
      {children}
      <footer className="mt-24 border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2 px-5 py-8 text-soft">
          <span className="mr-auto">Rootline, made by Sandeep Rout. Your writing stays in your browser.</span>
          {[...LINKS.slice(1), ['/docs/benchmarks', 'Benchmarks'], [SOURCE, 'Source on GitHub']].map(([href, text]) => <a key={href} href={href} className="hover:text-ink hover:underline">{text}</a>)}
        </div>
      </footer>
    </div>
  )
}
