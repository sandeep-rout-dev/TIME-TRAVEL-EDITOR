/** What every reading page has around it: the header, the footer, and links that look like buttons. */
import { Moon, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import { Mark } from '../tte/parts/Logo.tsx'
import { setTheme } from '../tte/theme.ts'

export const SOURCE = 'https://github.com/sandeep-rout-dev/TIME-TRAVEL-EDITOR'

/** A link that looks like a button. */
export function Action({ href, quiet, small, children }: { href: string; quiet?: boolean; small?: boolean; children: ReactNode }) {
  return <a href={href} className={`b ${quiet ? '' : 'main'} ${small ? '' : 'large'}`}>{children}</a>
}

const LINKS = [['/#features', 'Features'], ['/#how', 'How it works'], ['/docs', 'Docs'], ['/under-the-hood', 'Under the hood']] as const

export function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="site">
      <a href="#main" className="skip">Skip to the text</a>
      <header className="nav">
        <a href="/" className="logo"><Mark size={24} />TTE</a>
        <nav aria-label="Site">{LINKS.map(([href, text]) => <a key={href} href={href}>{text}</a>)}</nav>
        <button type="button" className="ic" aria-label="Switch between dark and light" title="Switch between dark and light" onClick={() => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light')}><Sun size={18} className="sun" /><Moon size={18} className="moon" /></button>
        <Action href="/app" small>Launch editor</Action>
      </header>
      {children}
      <footer>
        <div>
          <span className="logo"><Mark size={20} />TTE</span>
          <span>Time-Travel Editor, made by Sandeep Rout. Your code stays in your browser.</span>
          {[...LINKS.slice(2), ['/docs/benchmarks', 'Benchmarks'], [SOURCE, 'Source on GitHub']].map(([href, text]) => <a key={href} href={href}>{text}</a>)}
        </div>
      </footer>
    </div>
  )
}
