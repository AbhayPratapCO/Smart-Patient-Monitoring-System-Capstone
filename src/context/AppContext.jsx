import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { SEED_PATIENTS } from '../data/seed'
import { BASELINES, METRICS, levelOf, nextVitals } from '../lib/vitals'
import { USE_MOCK, api, getSocket } from '../services/api'

const AppContext = createContext(null)
export const useApp = () => useContext(AppContext)

const DOCTOR = { name: 'Dr. Ayush Sahu', role: 'Consultant Physician', username: 'ayush.sahu' }
export const DEMO_PASSWORD = 'doctor123'

const load = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage unavailable */ }
}
const uid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => load('spms.user', null))
  const [patients, setPatients] = useState(() => (USE_MOCK ? load('spms.patients', SEED_PATIENTS) : []))
  const [alerts, setAlerts] = useState([])
  const [live, setLive] = useState({}) // patientId -> { current, history }
  const [online, setOnline] = useState(USE_MOCK) // live mode: is the backend reachable?

  const patientsRef = useRef(patients)
  const liveRef = useRef({})
  const lastLevel = useRef({})

  useEffect(() => { patientsRef.current = patients; if (USE_MOCK) save('spms.patients', patients) }, [patients])
  useEffect(() => { save('spms.user', user) }, [user])

  // ---------- Live mode: data comes from the backend (REST + Socket.IO) ----------
  const pickVitals = (r) => Object.fromEntries(Object.keys(METRICS).map((m) => [m, r[m]]))

  const refresh = useCallback(async () => {
    const [p, a] = await Promise.all([api.get('/patients'), api.get('/alerts')])
    setPatients(p.data)
    setAlerts(a.data)
    const admitted = p.data.filter((x) => x.status === 'Admitted')
    const hist = await Promise.all(
      admitted.map((x) => api.get(`/patients/${x.id}/vitals`, { params: { limit: 40 } })
        .then((r) => [x.id, r.data]).catch(() => [x.id, []]))
    )
    setLive((prev) => {
      const next = { ...prev }
      hist.forEach(([id, rows]) => {
        if (!rows.length || next[id]) return
        const history = rows.map((r) => ({ t: r.ts, ...pickVitals(r) }))
        next[id] = { current: pickVitals(rows[rows.length - 1]), history }
      })
      return next
    })
    setOnline(true)
  }, [])

  useEffect(() => {
    if (USE_MOCK || !user) return undefined
    const socket = getSocket()
    refresh().catch(() => setOnline(false))

    const onVitals = (v) => setLive((prev) => {
      const old = prev[v.patientId]
      const history = [...(old?.history ?? []), { t: v.ts, ...pickVitals(v) }].slice(-40)
      return { ...prev, [v.patientId]: { current: pickVitals(v), history } }
    })
    const onAlert = (al) => setAlerts((a) => (a.some((x) => x.id === al.id) ? a : [al, ...a].slice(0, 200)))
    const onPatient = (np) => setPatients((list) => (list.some((p) => p.id === np.id) ? list.map((p) => (p.id === np.id ? np : p)) : [np, ...list]))
    const onAlertsChanged = () => api.get('/alerts').then((r) => setAlerts(r.data)).catch(() => {})
    const onReset = () => { setLive({}); refresh().catch(() => {}) }
    const onConnect = () => { setOnline(true); refresh().catch(() => {}) }
    const onDisconnect = () => setOnline(false)

    socket.on('vitals', onVitals)
    socket.on('alert', onAlert)
    socket.on('patient:update', onPatient)
    socket.on('alerts:changed', onAlertsChanged)
    socket.on('reset', onReset)
    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    return () => {
      socket.off('vitals', onVitals); socket.off('alert', onAlert); socket.off('patient:update', onPatient)
      socket.off('alerts:changed', onAlertsChanged); socket.off('reset', onReset)
      socket.off('connect', onConnect); socket.off('disconnect', onDisconnect)
    }
  }, [user, refresh])

  // Optimistic update locally, then tell the server; if the server call fails, re-sync from it.
  const remote = useCallback((call) => {
    if (USE_MOCK) return
    call().catch((e) => { console.error(e); refresh().catch(() => setOnline(false)) })
  }, [refresh])

  // ---------- Demo mode: simulated vitals feed in the browser ----------
  useEffect(() => {
    if (!USE_MOCK) return undefined
    const tick = () => {
      const next = {}
      const fresh = []
      patientsRef.current.filter((p) => p.status === 'Admitted').forEach((p) => {
        const base = BASELINES[p.condition] ?? BASELINES.Stable
        let prev = liveRef.current[p.id]
        if (!prev) {
          // Prefill a short history so charts are never empty.
          let cur = { ...base }
          const history = []
          for (let i = 20; i > 0; i--) {
            cur = nextVitals(cur, base)
            history.push({ t: Date.now() - i * 2000, ...cur })
          }
          prev = { current: cur, history }
        }
        const current = nextVitals(prev.current, base)
        const history = [...prev.history, { t: Date.now(), ...current }].slice(-40)
        next[p.id] = { current, history }

        Object.keys(METRICS).forEach((m) => {
          const lvl = levelOf(m, current[m])
          const key = `${p.id}:${m}`
          const was = lastLevel.current[key] ?? 0
          if (lvl > 0 && lvl > was) {
            fresh.push({
              id: uid('a'), patientId: p.id, patientName: p.name, bed: p.bed,
              metric: m, value: current[m], level: lvl, at: Date.now(), acked: false,
            })
          }
          lastLevel.current[key] = lvl
        })
      })
      liveRef.current = next
      setLive(next)
      if (fresh.length) setAlerts((a) => [...fresh, ...a].slice(0, 200))
    }
    tick()
    const id = setInterval(tick, 2000)
    return () => clearInterval(id)
  }, [])

  // Returns true/false. In live mode it throws if the server cannot be reached.
  const login = useCallback(async (username, password) => {
    if (USE_MOCK) {
      if (username.trim().toLowerCase() === DOCTOR.username && password === DEMO_PASSWORD) {
        setUser(DOCTOR)
        return true
      }
      return false
    }
    try {
      const r = await api.post('/auth/login', { username, password })
      localStorage.setItem('spms.token', r.data.token)
      setUser({ ...DOCTOR, ...r.data.user })
      return true
    } catch (e) {
      if (e.response?.status === 401) return false
      throw e
    }
  }, [])
  const logout = useCallback(() => {
    try { localStorage.removeItem('spms.token') } catch { /* ignore */ }
    setUser(null)
  }, [])

  const addPatient = useCallback((data) => {
    const num = patientsRef.current.length + 1001
    const patient = {
      ...data,
      id: `P-${num}`,
      status: 'Admitted',
      admittedOn: new Date().toISOString(),
      doctor: DOCTOR.name,
      medications: data.medications ?? [],
      notes: [],
    }
    setPatients((list) => [patient, ...list])
    remote(() => api.post('/patients', patient))
    return patient.id
  }, [remote])

  const update = (id, fn) => setPatients((list) => list.map((p) => (p.id === id ? fn(p) : p)))

  const dischargePatient = useCallback((id) => {
    update(id, (p) => ({ ...p, status: 'Discharged', dischargedOn: new Date().toISOString() }))
    setAlerts((a) => a.map((x) => (x.patientId === id ? { ...x, acked: true } : x)))
    remote(() => api.post(`/patients/${id}/discharge`))
  }, [remote])
  const addNote = useCallback((id, text) => {
    const note = { id: uid('n'), at: new Date().toISOString(), by: DOCTOR.name, text }
    update(id, (p) => ({ ...p, notes: [note, ...p.notes] }))
    remote(() => api.post(`/patients/${id}/notes`, note))
  }, [remote])
  const addMedication = useCallback((id, med) => {
    const full = { id: uid('m'), given: false, ...med }
    update(id, (p) => ({ ...p, medications: [...p.medications, full] }))
    remote(() => api.post(`/patients/${id}/medications`, full))
  }, [remote])
  const toggleMedication = useCallback((id, medId) => {
    const cur = patientsRef.current.find((p) => p.id === id)?.medications.find((m) => m.id === medId)
    const given = !cur?.given
    update(id, (p) => ({ ...p, medications: p.medications.map((m) => (m.id === medId ? { ...m, given } : m)) }))
    remote(() => api.patch(`/patients/${id}/medications/${medId}`, { given }))
  }, [remote])
  const removeMedication = useCallback((id, medId) => {
    update(id, (p) => ({ ...p, medications: p.medications.filter((m) => m.id !== medId) }))
    remote(() => api.delete(`/patients/${id}/medications/${medId}`))
  }, [remote])

  const ackAlert = useCallback((id) => {
    setAlerts((a) => a.map((x) => (x.id === id ? { ...x, acked: true } : x)))
    remote(() => api.post(`/alerts/${id}/ack`))
  }, [remote])
  const ackAll = useCallback(() => {
    setAlerts((a) => a.map((x) => ({ ...x, acked: true })))
    remote(() => api.post('/alerts/ack-all'))
  }, [remote])

  const resetDemo = useCallback(() => {
    liveRef.current = {}
    lastLevel.current = {}
    setLive({})
    setAlerts([])
    if (USE_MOCK) setPatients(SEED_PATIENTS)
    else remote(() => api.post('/reset'))
  }, [remote])

  const value = useMemo(
    () => ({
      user, login, logout, patients, live, alerts, online,
      addPatient, dischargePatient, addNote, addMedication, toggleMedication, removeMedication,
      ackAlert, ackAll, resetDemo,
    }),
    [user, login, logout, patients, live, alerts, online, addPatient, dischargePatient, addNote, addMedication,
      toggleMedication, removeMedication, ackAlert, ackAll, resetDemo]
  )
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
