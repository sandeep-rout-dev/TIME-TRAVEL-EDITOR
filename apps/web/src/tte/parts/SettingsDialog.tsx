import { useState } from 'react'
import { Dialog, Switch } from '../../ui/index.tsx'
import { changeSettings, LIMITS, useSettings } from '../settings.ts'
import { getTheme, setTheme, type Theme } from '../theme.ts'

const THEMES: [Theme, string][] = [['dark', 'Dark'], ['light', 'Light'], ['system', 'Like the system']]

export function SettingsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const s = useSettings()
  const [theme, set] = useState(getTheme)
  return (
    <Dialog open={open} onClose={onClose} title="Settings">
      <div className="mt-4 grid gap-5">
        <fieldset>
          <legend className="mb-2 text-soft">Theme</legend>
          <div className="flex flex-wrap gap-2">
            {THEMES.map(([v, text]) => (
              <button key={v} type="button" className={`b ${v === theme ? 'main' : ''}`} aria-pressed={v === theme} onClick={() => { setTheme(v); set(v) }}>{text}</button>
            ))}
          </div>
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
