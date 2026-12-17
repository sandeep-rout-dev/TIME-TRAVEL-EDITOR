/** The controls that need nothing but React, so reading pages can use them without loading Radix. */
import { type ComponentProps, useSyncExternalStore } from 'react'

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

const kinds = {
  primary: 'bg-action text-on font-semibold hover:opacity-90',
  plain: 'border border-control bg-sheet hover:bg-bg',
  quiet: 'hover:bg-line/60',
  danger: 'bg-danger text-on font-semibold hover:opacity-90',
}

export function Button({ kind = 'plain', icon, className, ...rest }: ComponentProps<'button'> & { kind?: keyof typeof kinds; icon?: boolean }) {
  return (
    <button
      type="button"
      className={cx('inline-flex items-center justify-center gap-2 rounded-control whitespace-nowrap transition-colors duration-150 disabled:opacity-50 h-9', icon ? 'w-9' : 'px-3', kinds[kind], className)}
      {...rest}
    />
  )
}

/** One of a few options, shown side by side. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [NoInfer<T>, string])[]; onChange(v: NoInfer<T>): void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-control border border-control p-0.5">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cx('h-7.5 rounded-[4px] px-2.5', v === value ? 'bg-ink text-bg' : 'hover:bg-bg')}>{text}</button>
      ))}
    </div>
  )
}

/** The one main action and its alternatives look alike until one is chosen. */
export const pressed = 'aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg'

/** Whether the window is at least this many pixels wide. */
export function useWide(px: number): boolean {
  const query = `(min-width: ${px}px)`
  return useSyncExternalStore((fn) => {
    const m = matchMedia(query)
    m.addEventListener('change', fn)
    return () => m.removeEventListener('change', fn)
  }, () => matchMedia(query).matches)
}
