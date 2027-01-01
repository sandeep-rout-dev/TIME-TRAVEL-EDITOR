import { useState } from 'react'
import { Dialog, Switch } from '../../ui/index.tsx'
import { changeSettings, LIMITS, useSettings } from '../settings.ts'
import { getTheme, setTheme, type Theme, THEMES } from '../theme.ts'

/** A few lines of code and the timeline, in the colours of the theme itself. */
const CODE = [['--s-key', 20], ['--s-fn', 46], ['--s-str', 34], ['--s-com', 60]] as const

export function SettingsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const s = useSettings()
  const [theme, set] = useState(getTheme)
  const choose = (t: Theme) => {
    setTheme(t)
    set(t)
  }
  return (
    <Dialog open={open} onClose={onClose} title="Settings">
      <div className="mt-4 grid gap-5">
        <fieldset>
          <legend className="mb-2 text-soft">Theme</legend>
          <div className="themes">
            {THEMES.map(([v, text]) => (
              <button key={v} type="button" aria-pressed={v === theme} onClick={() => choose(v)}>
                <span className="swatch" data-theme={v} aria-hidden="true">{CODE.map(([c, w]) => <i key={c} style={{ '--w': `${w}%`, background: `var(${c})` } as React.CSSProperties} />)}<b /></span>
                <span>{text}</span>
              </button>
            ))}
          </div>
          <button type="button" className={`b small mt-3 ${theme === 'system' ? 'main' : ''}`} aria-pressed={theme === 'system'} onClick={() => choose('system')}>Light or dark like the system</button>
        </fieldset>
        <label className="grid gap-1">
          <span className="flex justify-between"><span>Size of code</span><span className="text-soft">{s.codeSize} px</span></span>
          <input type="range" min={LIMITS.codeSize[0]} max={LIMITS.codeSize[1]} value={s.codeSize} onChange={(e) => changeSettings({ codeSize: Number(e.target.value) })} className="h-6 w-full accent-(--btn)" />
        </label>
        <label className="flex items-center justify-between gap-4">
          <span>Wrap long lines</span>
          <Switch checked={s.wrap} onCheckedChange={(wrap) => changeSettings({ wrap })} />
        </label>
        <label className="grid gap-1">
          <span className="flex justify-between"><span>A pause this long starts a new step in the history</span><span className="shrink-0 text-soft">{s.pause} s</span></span>
          <input type="range" min={LIMITS.pause[0]} max={LIMITS.pause[1]} step={0.5} value={s.pause} onChange={(e) => changeSettings({ pause: Number(e.target.value) })} className="h-6 w-full accent-(--btn)" />
        </label>
      </div>
    </Dialog>
  )
}
