/** Shared controls in the shadcn/ui style: Radix behaviour, our tokens. */
import { type ComponentProps, type ReactNode, useSyncExternalStore } from 'react'
import { Dialog as D, DropdownMenu as M, Switch as S, Tooltip as T } from 'radix-ui'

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

export function Input({ className, ...rest }: ComponentProps<'input'>) {
  return <input className={cx('h-9 rounded-control border border-control bg-sheet px-3 w-full', className)} {...rest} />
}

/** A tooltip never holds the only name of a control: give icon buttons an aria-label as well. */
export function Tip({ text, children }: { text: ReactNode; children: ReactNode }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content sideOffset={6} className="z-50 rounded-control bg-ink text-bg px-2 py-1 text-[13px] shadow-float">{text}</T.Content>
      </T.Portal>
    </T.Root>
  )
}
export const TipProvider = ({ children }: { children: ReactNode }) => <T.Provider delayDuration={400}>{children}</T.Provider>

export function Dialog({ open, onClose, title, description, children, flush, ...rest }: {
  open: boolean; onClose(): void; title: string; description?: ReactNode; children?: ReactNode; /** No padding around the content. */ flush?: boolean
} & Pick<ComponentProps<typeof D.Content>, 'onCloseAutoFocus' | 'onOpenAutoFocus'>) {
  return (
    <D.Root open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-veil pop" />
        <D.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cx('fixed z-50 left-1/2 top-[18vh] -translate-x-1/2 w-[min(92vw,460px)] max-h-[74vh] overflow-y-auto rounded-panel border border-line bg-sheet shadow-float pop', !flush && 'p-5')}
          {...rest}
        >
          <D.Title className={cx('text-lg font-semibold', flush && 'px-4 py-3')}>{title}</D.Title>
          {description && <D.Description asChild><div className="mt-1 text-soft">{description}</div></D.Description>}
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

export function Menu({ trigger, children, align = 'end' }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end' }) {
  return (
    <M.Root modal={false}>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content align={align} sideOffset={6} className="z-50 min-w-48 rounded-panel border border-line bg-sheet p-1 shadow-float pop">{children}</M.Content>
      </M.Portal>
    </M.Root>
  )
}
export function MenuItem({ className, ...rest }: ComponentProps<typeof M.Item>) {
  return <M.Item className={cx('flex items-center gap-2 rounded-control px-3 py-1.5 outline-none data-[highlighted]:bg-bg data-[disabled]:opacity-50', className)} {...rest} />
}

export function Switch(props: ComponentProps<typeof S.Root>) {
  return (
    <S.Root {...props} className="relative h-6 w-11 shrink-0 rounded-full bg-control data-[state=checked]:bg-action transition-colors duration-150">
      <S.Thumb className="block size-5 translate-x-0.5 rounded-full bg-sheet transition-transform duration-150 data-[state=checked]:translate-x-[22px]" />
    </S.Root>
  )
}

export function Notice({ children, actions, tone = 'info', ...rest }: { children: ReactNode; actions?: ReactNode; tone?: 'info' | 'problem' } & Omit<ComponentProps<'div'>, 'children'>) {
  return (
    <div role={tone === 'problem' ? 'alert' : 'status'} className={cx('flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2', tone === 'problem' ? 'bg-del' : 'bg-bg')} {...rest}>
      <div className="min-w-0 flex-1 basis-64">{children}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
