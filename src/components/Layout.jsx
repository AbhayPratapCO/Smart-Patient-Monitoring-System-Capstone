import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'

const links = [
  { to: '/', label: 'Ward overview', end: true },
  { to: '/patients', label: 'Patients' },
  { to: '/patients/new', label: 'Admit patient' },
  { to: '/beds', label: 'Beds' },
  { to: '/alerts', label: 'Alerts' },
]

export default function Layout() {
  const { user, logout, alerts, resetDemo, online } = useApp()
  const navigate = useNavigate()
  const open = alerts.filter((a) => !a.acked).length

  const cls = ({ isActive }) =>
    `flex items-center justify-between rounded-md px-3 py-2 text-sm font-semibold transition-colors ${
      isActive ? 'bg-white text-ink' : 'text-white/80 hover:bg-white/10'
    }`

  return (
    <div className="flex min-h-full flex-col md:flex-row">
      <aside className="bg-ink text-white md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0">
        <div className="flex h-full flex-col gap-4 p-4">
          <div>
            <p className="text-lg font-extrabold leading-tight">Sanjeevani Hospital</p>
            <p className="text-xs text-white/60">Patient monitoring · BT209</p>
          </div>
          {!online && (
            <p role="status" className="rounded-md bg-coral px-3 py-2 text-xs font-bold text-white">
              Backend offline. Reconnecting…
            </p>
          )}
          <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label="Main">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={cls}>
                <span className="whitespace-nowrap">{l.label}</span>
                {l.to === '/alerts' && open > 0 && (
                  <span className="ml-2 rounded-full bg-coral px-2 text-xs font-bold text-white">{open}</span>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto hidden space-y-2 border-t border-white/15 pt-4 md:block">
            <p className="text-sm font-bold">{user.name}</p>
            <p className="text-xs text-white/60">{user.role}</p>
            <div className="flex gap-2 pt-1">
              <button className="btn-quiet !px-3 !py-1 text-xs" onClick={() => { logout(); navigate('/login') }}>Sign out</button>
              <button
                className="rounded-md border border-white/25 px-3 py-1 text-xs font-semibold text-white/80 hover:bg-white/10"
                onClick={() => { if (confirm('Reset all patients and alerts to the demo data?')) resetDemo() }}
              >Reset demo</button>
            </div>
          </div>
          <button className="btn-quiet !py-1 text-xs md:hidden" onClick={() => { logout(); navigate('/login') }}>Sign out</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <Outlet />
      </main>
    </div>
  )
}
