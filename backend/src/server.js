require('dotenv').config();
const net = require('net');
const http = require('http');
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const mqtt = require('mqtt');
const { Server } = require('socket.io');
const db = require('./db');
const { METRICS, levelOf } = require('./alerts');

const PORT = process.env.PORT || 5000;
const ORIGIN = (process.env.CLIENT_ORIGIN || '*') === '*' ? true : process.env.CLIENT_ORIGIN.split(',');
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret';
const REQUIRE_AUTH = process.env.REQUIRE_AUTH === 'true';
const BROKER_PORT = Number(process.env.MQTT_BROKER_PORT || 1883);

const app = express();
app.use(cors({ origin: ORIGIN }));
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: ORIGIN } });

// ---------- metrics (for the paper's results section) ----------
const metrics = { startedAt: Date.now(), messages: 0, latencySum: 0, latencyMax: 0, latencies: [] };
function recordLatency(ms) {
  metrics.messages++; metrics.latencySum += ms; metrics.latencyMax = Math.max(metrics.latencyMax, ms);
  metrics.latencies.push(ms);
  if (metrics.latencies.length > 2000) metrics.latencies.shift();
}
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

// ---------- auth ----------
const DOCTOR = { name: 'Dr. Ayush Sahu', role: 'Consultant Physician', username: 'ayush.sahu' };
const DOCTOR_PASSWORD = 'doctor123';
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  if (String(username || '').trim().toLowerCase() !== DOCTOR.username || password !== DOCTOR_PASSWORD)
    return res.status(401).json({ error: 'Invalid credentials' });
  res.json({ token: jwt.sign({ username: DOCTOR.username }, JWT_SECRET, { expiresIn: '8h' }), user: DOCTOR });
});
function auth(req, res, next) {
  if (!REQUIRE_AUTH) return next();
  try { jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Unauthorized' }); }
}
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: e.message }); });
const publish = (p) => io.emit('patient:update', p);

// ---------- REST ----------
app.get('/api/health', (_req, res) => res.json({ ok: true, storage: db.getMode() }));

app.get('/api/patients', auth, wrap(async (_req, res) => res.json(await db.listPatients())));
app.get('/api/patients/:id', auth, wrap(async (req, res) => {
  const p = await db.getPatient(req.params.id);
  p ? res.json(p) : res.status(404).json({ error: 'Not found' });
}));
app.post('/api/patients', auth, wrap(async (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.age) return res.status(400).json({ error: 'name and age are required' });
  const p = await db.addPatient(b);
  publish(p);
  res.status(201).json(p);
}));
app.post('/api/patients/:id/discharge', auth, wrap(async (req, res) => {
  const p = await db.mutatePatient(req.params.id, (x) => ({ ...x, status: 'Discharged', dischargedOn: new Date().toISOString() }));
  if (!p) return res.status(404).json({ error: 'Not found' });
  await db.ackAlerts({ patientId: p.id });
  publish(p); io.emit('alerts:changed');
  res.json(p);
}));
app.post('/api/patients/:id/notes', auth, wrap(async (req, res) => {
  const { id, text, by } = req.body || {};
  if (!text) return res.status(400).json({ error: 'text is required' });
  const note = { id: id || db.uid('n'), at: new Date().toISOString(), by: by || DOCTOR.name, text };
  const p = await db.mutatePatient(req.params.id, (x) => ({ ...x, notes: [note, ...(x.notes || [])] }));
  if (!p) return res.status(404).json({ error: 'Not found' });
  publish(p); res.status(201).json(note);
}));
app.post('/api/patients/:id/medications', auth, wrap(async (req, res) => {
  const { id, name, dose, frequency } = req.body || {};
  if (!name) return res.status(400).json({ error: 'name is required' });
  const med = { id: id || db.uid('m'), given: false, name, dose: dose || '–', frequency: frequency || '–' };
  const p = await db.mutatePatient(req.params.id, (x) => ({ ...x, medications: [...(x.medications || []), med] }));
  if (!p) return res.status(404).json({ error: 'Not found' });
  publish(p); res.status(201).json(med);
}));
app.patch('/api/patients/:id/medications/:medId', auth, wrap(async (req, res) => {
  const given = !!(req.body || {}).given;
  const p = await db.mutatePatient(req.params.id, (x) => ({ ...x, medications: (x.medications || []).map((m) => (m.id === req.params.medId ? { ...m, given } : m)) }));
  if (!p) return res.status(404).json({ error: 'Not found' });
  publish(p); res.json(p);
}));
app.delete('/api/patients/:id/medications/:medId', auth, wrap(async (req, res) => {
  const p = await db.mutatePatient(req.params.id, (x) => ({ ...x, medications: (x.medications || []).filter((m) => m.id !== req.params.medId) }));
  if (!p) return res.status(404).json({ error: 'Not found' });
  publish(p); res.json(p);
}));
app.get('/api/patients/:id/vitals', auth, wrap(async (req, res) => {
  const rows = await db.getReadings(req.params.id, Math.min(Number(req.query.limit) || 40, 500));
  res.json(rows);
}));

app.get('/api/alerts', auth, wrap(async (_req, res) => res.json(await db.listAlerts())));
app.post('/api/alerts/ack-all', auth, wrap(async (_req, res) => { await db.ackAlerts({}); io.emit('alerts:changed'); res.json({ ok: true }); }));
app.post('/api/alerts/:id/ack', auth, wrap(async (req, res) => { await db.ackAlerts({ id: req.params.id }); io.emit('alerts:changed'); res.json({ ok: true }); }));

app.post('/api/reset', auth, wrap(async (_req, res) => {
  await db.reset();
  Object.keys(lastLevel).forEach((k) => delete lastLevel[k]);
  patientCache.clear();
  io.emit('reset');
  res.json({ ok: true });
}));

app.get('/api/metrics', (_req, res) => {
  const secs = (Date.now() - metrics.startedAt) / 1000;
  res.json({
    messages: metrics.messages,
    throughputMsgPerSec: +(metrics.messages / secs).toFixed(2),
    avgLatencyMs: +(metrics.messages ? metrics.latencySum / metrics.messages : 0).toFixed(2),
    p95LatencyMs: pct(metrics.latencies, 0.95),
    maxLatencyMs: metrics.latencyMax,
    uptimeSec: Math.round(secs),
  });
});

// ---------- MQTT ingest: patients/<id>/vitals ----------
function startBroker() {
  const aedes = require('aedes')();
  net.createServer(aedes.handle).listen(BROKER_PORT, () => console.log(`[mqtt] embedded broker on port ${BROKER_PORT}`));
}

const lastLevel = {};
const patientCache = new Map(); // id -> { p, at }
async function cachedPatient(id) {
  const hit = patientCache.get(id);
  if (hit && Date.now() - hit.at < 5000) return hit.p;
  const p = await db.getPatient(id);
  patientCache.set(id, { p, at: Date.now() });
  return p;
}

async function handleVitals(topic, payload) {
  const receivedAt = Date.now();
  let v;
  try { v = JSON.parse(payload.toString()); } catch { return; }
  const patientId = v.patientId || topic.split('/')[1];
  if (!patientId || typeof v.hr !== 'number') return;
  const ts = v.ts || receivedAt;
  const reading = { patientId, hr: v.hr, spo2: v.spo2, temp: v.temp, sys: v.sys, dia: v.dia, rr: v.rr, ts, receivedAt };
  recordLatency(receivedAt - ts);

  io.emit('vitals', { ...reading, emittedAt: Date.now() });
  db.saveReading(reading).catch((e) => console.error('[db] saveReading', e.message));

  const patient = await cachedPatient(patientId);
  if (!patient || patient.status !== 'Admitted') return;
  for (const m of METRICS) {
    const lvl = levelOf(m, reading[m]);
    const key = `${patientId}:${m}`;
    const was = lastLevel[key] ?? 0;
    if (lvl > 0 && lvl > was) {
      const alert = await db.saveAlert({ patientId, patientName: patient.name, bed: patient.bed, metric: m, value: reading[m], level: lvl, at: Date.now() });
      io.emit('alert', alert);
    }
    lastLevel[key] = lvl;
  }
}
function startMqttClient() {
  const url = process.env.MQTT_URL || `mqtt://127.0.0.1:${BROKER_PORT}`;
  const client = mqtt.connect(url);
  client.on('connect', () => { console.log('[mqtt] connected to', url); client.subscribe('patients/+/vitals'); });
  client.on('message', (t, p) => handleVitals(t, p).catch((e) => console.error('[vitals]', e.message)));
  client.on('error', (e) => console.error('[mqtt] error:', e.message));
}

io.on('connection', (s) => console.log('[ws] client connected', s.id));

(async () => {
  await db.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/spms');
  if (!process.env.MQTT_URL) startBroker();
  setTimeout(startMqttClient, 300);
  server.listen(PORT, () => console.log(`[http] API + WebSocket on http://localhost:${PORT}`));
})();
