import { useState } from 'react'
import { Dialog } from '../ui/index.tsx'
import { getTheme, setTheme, type Theme } from '../ui/theme.ts'
import { changeSettings, LIMITS, useSettings } from './settings.ts'

export function SettingsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const s = useSettings()
  const [theme, pickTheme] = useState<Theme>(getTheme)
  return (
    <Dialog open={open} onClose={onClose} title="Settings">
      <fieldset className="mt-4">
        <legend className="font-semibold">Theme</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <label key={t} className="flex cursor-pointer items-center gap-2 rounded-control border border-control px-3 py-2 has-[:checked]:border-action has-[:checked]:bg-bg">
              <input type="radio" name="theme" className="accent-action" checked={theme === t} onChange={() => { setTheme(t); pickTheme(t) }} />
              {t === 'system' ? 'System' : t === 'light' ? 'Light' : 'Dark'}
            </label>
          ))}
        </div>
      </fieldset>
      <Range label="Text size" unit="px" step={1} limits={LIMITS.textSize} value={s.textSize} onChange={(textSize) => changeSettings({ textSize })} />
      <Range
        label="Start a new version after a pause of" unit="s" step={0.5} limits={LIMITS.pause} value={s.pause} onChange={(pause) => changeSettings({ pause })}
        note="Applies to documents you open from now on. Words and pastes always start their own version."
      />
    </Dialog>
  )
}

function Range({ label, unit, step, limits, value, onChange, note }: {
  label: string; unit: string; step: number; limits: readonly [number, number]; value: number; onChange(v: number): void; note?: string
}) {
  return (
    <label className="mt-5 block">
      <span className="flex justify-between gap-4"><span className="font-semibold">{label}</span><span className="font-mono">{value} {unit}</span></span>
      <input type="range" className="mt-2 w-full accent-action" min={limits[0]} max={limits[1]} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      {note && <span className="text-sm text-soft">{note}</span>}
    </label>
  )
}
