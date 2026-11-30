import { LEVEL_BG, LEVEL_NAME, LEVEL_TEXT, METRICS, levelOf } from '../lib/vitals'
import { fmtValue } from '../lib/format'

export function PageTitle({ title, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      {children}
    </div>
  )
}

export function Badge({ level }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${LEVEL_BG[level]}`}>{LEVEL_NAME[level]}</span>
}

export function VitalValue({ metric, value }) {
  const lvl = levelOf(metric, value)
  return <span className={`font-bold tabular-nums ${LEVEL_TEXT[lvl]}`}>{fmtValue(value, METRICS[metric].decimals)}</span>
}

export function Empty({ children }) {
  return <p className="rounded-md border border-dashed border-line bg-white p-6 text-center text-sm text-ink/60">{children}</p>
}
