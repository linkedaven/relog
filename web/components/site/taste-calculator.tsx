'use client'

import { useId, useState } from 'react'

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format: (v: number) => string
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between text-sm">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="font-mono">
          {format(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-foreground"
      />
    </div>
  )
}

export function TasteCalculator() {
  const [g, setG] = useState(0.82)
  const [gap, setGap] = useState(1.1)
  const [n, setN] = useState(12)

  const r = Math.max(0, 1 - gap / 9)
  const usesRatings = n >= 3
  const score = usesRatings ? 0.5 * g + 0.5 * r : g
  const pct = Math.round(score * 100)

  return (
    <div className="glass flex flex-col gap-8 rounded-2xl p-6 md:p-8">
      <div className="flex items-center gap-6">
        <div
          className="flex size-28 shrink-0 items-center justify-center rounded-full transition-[background] duration-300"
          style={{ background: `conic-gradient(var(--primary) 0 ${pct}%, var(--muted) ${pct}% 100%)` }}
          aria-hidden="true"
        >
          <div className="flex size-[5.75rem] items-center justify-center rounded-full bg-card">
            <span className="text-3xl font-semibold tracking-tighter">{pct}</span>
          </div>
        </div>
        <div className="flex flex-col gap-1" aria-live="polite">
          <p className="text-sm text-muted-foreground">Taste score</p>
          <p className="text-pretty font-medium leading-snug">
            {usesRatings
              ? `Genres and ratings both count (n = ${n}).`
              : 'Fewer than 3 shared ratings, so genres alone decide.'}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        <Slider label="Genre overlap g" value={g} min={0} max={1} step={0.01} onChange={setG} format={(v) => v.toFixed(2)} />
        <Slider
          label="Average rating gap"
          value={gap}
          min={0}
          max={9}
          step={0.1}
          onChange={setGap}
          format={(v) => `${v.toFixed(1)} pts → r = ${(1 - v / 9).toFixed(2)}`}
        />
        <Slider label="Shared rated titles n" value={n} min={0} max={40} step={1} onChange={setN} format={(v) => String(v)} />
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Try it: drag the sliders to see how the score in Watchlog&apos;s Compare taste page is formed.
      </p>
    </div>
  )
}
