// Vital definitions, thresholds and simulation helpers.
export const METRICS = {
  hr:   { label: 'Heart rate',       unit: 'bpm',  short: 'HR',   decimals: 0 },
  spo2: { label: 'Oxygen (SpO₂)',    unit: '%',    short: 'SpO₂', decimals: 0 },
  temp: { label: 'Temperature',      unit: '°C',   short: 'Temp', decimals: 1 },
  sys:  { label: 'Systolic BP',      unit: 'mmHg', short: 'SYS',  decimals: 0 },
  dia:  { label: 'Diastolic BP',     unit: 'mmHg', short: 'DIA',  decimals: 0 },
  rr:   { label: 'Respiratory rate', unit: '/min', short: 'RR',   decimals: 0 },
}

// returns 0 = normal, 1 = warning, 2 = critical
export function levelOf(metric, v) {
  switch (metric) {
    case 'hr':   return v < 50 || v > 120 ? 2 : v < 60 || v > 100 ? 1 : 0
    case 'spo2': return v < 90 ? 2 : v < 95 ? 1 : 0
    case 'temp': return v < 35 || v > 38.5 ? 2 : v < 36.1 || v > 37.5 ? 1 : 0
    case 'sys':  return v < 90 || v > 160 ? 2 : v < 100 || v > 130 ? 1 : 0
    case 'dia':  return v < 55 || v > 100 ? 2 : v < 60 || v > 85 ? 1 : 0
    case 'rr':   return v < 10 || v > 25 ? 2 : v < 12 || v > 20 ? 1 : 0
    default:     return 0
  }
}

export const LEVEL_NAME = ['Normal', 'Warning', 'Critical']
export const LEVEL_TEXT = ['text-ok', 'text-amber', 'text-coral']
export const LEVEL_BG = ['bg-ok-soft text-ok', 'bg-amber-soft text-amber', 'bg-coral-soft text-coral']

export function overallLevel(vitals) {
  if (!vitals) return 0
  return Math.max(0, ...Object.keys(METRICS).map((m) => levelOf(m, vitals[m])))
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const jitter = (s) => (Math.random() - 0.5) * 2 * s

// Baselines by clinical condition, used when a patient is admitted.
export const BASELINES = {
  Stable:   { hr: 76,  spo2: 98, temp: 36.8, sys: 118, dia: 76, rr: 16 },
  Guarded:  { hr: 104, spo2: 93, temp: 37.8, sys: 138, dia: 88, rr: 21 },
  Critical: { hr: 124, spo2: 88, temp: 38.7, sys: 88,  dia: 52, rr: 27 },
}

// One simulation step: gentle random walk pulled back toward the baseline.
export function nextVitals(prev, base) {
  const step = (k, s, lo, hi, d = 0) => {
    const pulled = prev[k] + (base[k] - prev[k]) * 0.15 + jitter(s)
    return Number(clamp(pulled, lo, hi).toFixed(d))
  }
  return {
    hr: step('hr', 3, 35, 170),
    spo2: step('spo2', 0.8, 78, 100),
    temp: step('temp', 0.08, 34, 41, 1),
    sys: step('sys', 3, 70, 190),
    dia: step('dia', 2, 40, 120),
    rr: step('rr', 1, 6, 36),
  }
}
