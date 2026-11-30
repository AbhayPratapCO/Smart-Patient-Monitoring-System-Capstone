// Simulated bedside sensors. Publishes vitals for every admitted patient over MQTT (no hardware needed).
// Same random-walk model the frontend used in demo mode.
require('dotenv').config();
const mqtt = require('mqtt');
const { SEED_PATIENTS } = require('./seed');

const API = process.env.API_URL || `http://localhost:${process.env.PORT || 5000}`;
const MQTT_URL = process.env.MQTT_URL || `mqtt://127.0.0.1:${process.env.MQTT_BROKER_PORT || 1883}`;
const INTERVAL = Number(process.env.SIM_INTERVAL_MS || 2000);

const BASELINES = {
  Stable:   { hr: 76,  spo2: 98, temp: 36.8, sys: 118, dia: 76, rr: 16 },
  Guarded:  { hr: 104, spo2: 93, temp: 37.8, sys: 138, dia: 88, rr: 21 },
  Critical: { hr: 124, spo2: 88, temp: 38.7, sys: 88,  dia: 52, rr: 27 },
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const jitter = (s) => (Math.random() - 0.5) * 2 * s;
function nextVitals(prev, base) {
  const step = (k, s, lo, hi, d = 0) => Number(clamp(prev[k] + (base[k] - prev[k]) * 0.15 + jitter(s), lo, hi).toFixed(d));
  return { hr: step('hr', 3, 35, 170), spo2: step('spo2', 0.8, 78, 100), temp: step('temp', 0.08, 34, 41, 1),
    sys: step('sys', 3, 70, 190), dia: step('dia', 2, 40, 120), rr: step('rr', 1, 6, 36) };
}

let patients = SEED_PATIENTS.filter((p) => p.status === 'Admitted');
const state = {};
async function refreshPatients() {
  try {
    const r = await fetch(`${API}/api/patients`);
    patients = (await r.json()).filter((p) => p.status === 'Admitted');
  } catch { /* keep last known list */ }
}

const client = mqtt.connect(MQTT_URL);
client.on('connect', () => {
  console.log(`[sim] publishing every ${INTERVAL}ms -> ${MQTT_URL} (patients from ${API})`);
  refreshPatients();
  setInterval(refreshPatients, 10000);
  setInterval(() => {
    for (const p of patients) {
      const base = BASELINES[p.condition] || BASELINES.Stable;
      state[p.id] = nextVitals(state[p.id] || { ...base }, base);
      client.publish(`patients/${p.id}/vitals`, JSON.stringify({ patientId: p.id, ...state[p.id], ts: Date.now() }));
    }
  }, INTERVAL);
});
client.on('error', (e) => console.error('[sim] error:', e.message));
