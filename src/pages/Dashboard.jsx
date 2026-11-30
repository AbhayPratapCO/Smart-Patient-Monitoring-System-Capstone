import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Badge, Empty, PageTitle, VitalValue } from '../components/ui'
import { allBeds } from '../data/seed'
import { METRICS, levelOf, overallLevel, LEVEL_BG } from '../lib/vitals'
import { fmtTime } from '../lib/format'

export default function Dashboard() {
  const { patients, live, alerts } = useApp()
  const admitted = patients.filter((p) => p.status === 'Admitted')
  const rows = admitted
    .map((p) => ({ p, v: live[p.id]?.current, lvl: overallLevel(live[p.id]?.current) }))
    .sort((a, b) => b.lvl - a.lvl)
  const critical = rows.filter((r) => r.lvl === 2).length
  const warning = rows.filter((r) => r.lvl === 1).length
  const free = allBeds().length - admitted.length
  const recent = alerts.filter((a) => !a.acked).slice(0, 6)

  const stats = [
    ['Admitted', admitted.length],
    ['Critical now', critical],
    ['Needs attention', warning],
    ['Free beds', free],
  ]

  return (
    <>
      <PageTitle title="Ward overview">
        <span className="text-sm text-ink/60">Updates every 2 seconds</span>
      </PageTitle>

      <dl className="mb-6 grid grid-cols-2 divide-line rounded-lg bg-white md:grid-cols-4 md:divide-x">
        {stats.map(([label, n]) => (
          <div key={label} className="p-4">
            <dd className="text-3xl font-extrabold tabular-nums">{n}</dd>
            <dt className="text-sm text-ink/60">{label}</dt>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <section aria-labelledby="watch">
          <h2 id="watch" className="mb-2 text-lg font-bold">Patients, most urgent first</h2>
          {rows.length === 0 ? (
            <Empty>No admitted patients. <Link className="font-bold text-teal-dark underline" to="/patients/new">Admit a patient</Link> to start monitoring.</Empty>
          ) : (
            <div className="overflow-x-auto rounded-lg bg-white">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-line text-ink/60">
                  <tr>
                    <th className="p-3 font-semibold">Patient</th>
                    {['hr', 'spo2', 'temp', 'rr'].map((m) => <th key={m} className="p-3 font-semibold">{METRICS[m].short}</th>)}
                    <th className="p-3 font-semibold">Blood pressure</th>
                    <th className="p-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ p, v, lvl }) => (
                    <tr key={p.id} className="border-b border-line last:border-0 hover:bg-mist/60">
                      <td className="p-3">
                        <Link to={`/patients/${p.id}`} className="font-bold text-teal-dark hover:underline">{p.name}</Link>
                        <div className="text-xs text-ink/60">Bed {p.bed} · {p.age} yrs</div>
                      </td>
                      {v ? (
                        <>
                          {['hr', 'spo2', 'temp', 'rr'].map((m) => <td key={m} className="p-3"><VitalValue metric={m} value={v[m]} /></td>)}
                          <td className="p-3 tabular-nums">
                            <VitalValue metric="sys" value={v.sys} /> / <VitalValue metric="dia" value={v.dia} />
                          </td>
                        </>
                      ) : <td className="p-3 text-ink/50" colSpan={5}>Connecting to monitor…</td>}
                      <td className="p-3"><Badge level={lvl} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="recent">
          <h2 id="recent" className="mb-2 text-lg font-bold">Open alerts</h2>
          {recent.length === 0 ? (
            <Empty>All clear. No unacknowledged alerts.</Empty>
          ) : (
            <ul className="space-y-2">
              {recent.map((a) => (
                <li key={a.id} className="rounded-lg bg-white p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <Link to={`/patients/${a.patientId}`} className="font-bold hover:underline">{a.patientName}</Link>
                    <span className={`rounded-full px-2 text-xs font-bold ${LEVEL_BG[a.level]}`}>{a.level === 2 ? 'Critical' : 'Warning'}</span>
                  </div>
                  <p className="text-ink/70">{METRICS[a.metric].label} reached {a.value} {METRICS[a.metric].unit}</p>
                  <p className="text-xs text-ink/50">{fmtTime(a.at)}</p>
                </li>
              ))}
            </ul>
          )}
          <Link to="/alerts" className="mt-3 inline-block text-sm font-bold text-teal-dark underline">See all alerts</Link>
        </section>
      </div>
    </>
  )
}
