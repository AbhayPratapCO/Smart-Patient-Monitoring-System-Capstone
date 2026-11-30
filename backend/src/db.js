// Storage layer: MongoDB via Mongoose, with an in-memory fallback if MongoDB is unreachable.
const mongoose = require('mongoose');
const { SEED_PATIENTS } = require('./seed');

let mode = 'memory';
const mem = { patients: [], readings: [], alerts: [] };

const Patient = mongoose.model('Patient', new mongoose.Schema({ id: { type: String, unique: true } }, { strict: false }));
const Alert = mongoose.model('Alert', new mongoose.Schema({ id: { type: String, unique: true } }, { strict: false }));
const Reading = mongoose.model('Reading', new mongoose.Schema({
  patientId: { type: String, index: true },
  hr: Number, spo2: Number, temp: Number, sys: Number, dia: Number, rr: Number,
  ts: Number, receivedAt: Number,
  createdAt: { type: Date, default: Date.now, expires: 7 * 86400 }, // readings kept for 7 days
}));

const strip = (d) => {
  if (!d) return d;
  const o = d.toObject ? d.toObject({ minimize: false }) : JSON.parse(JSON.stringify(d));
  delete o._id; delete o.__v; delete o.createdAt; delete o.seq;
  return o;
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

async function connect(uri) {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
    mode = 'mongo';
  } catch (e) {
    console.warn('[db] MongoDB unreachable (' + e.message + ') - using in-memory storage');
  }
  if ((await listPatients()).length === 0) await seed();
  console.log('[db] storage mode:', mode);
}
async function seed() {
  // inserted in reverse so the list (newest first) shows P-1001 first, as in the original frontend
  for (const p of [...SEED_PATIENTS].reverse()) await addPatient(clone(p));
}
let seqCounter = 0;
const nextSeq = () => Date.now() * 1000 + (seqCounter++ % 1000);

async function rawPatients() {
  const rows = mode === 'mongo' ? await Patient.find().lean() : mem.patients.map(clone);
  return rows.sort((a, b) => (b.seq || 0) - (a.seq || 0));
}
async function listPatients() { return (await rawPatients()).map(strip); }
async function rawPatient(id) {
  if (mode === 'mongo') return (await Patient.findOne({ id }).lean()) || null;
  const p = mem.patients.find((x) => x.id === id);
  return p ? clone(p) : null;
}
async function getPatient(id) { return strip(await rawPatient(id)); }
async function addPatient(data) {
  let id = data.id;
  if (!id || (await getPatient(id))) {
    let n = 1001 + (await listPatients()).length;
    while (await getPatient(`P-${n}`)) n++;
    id = `P-${n}`;
  }
  const p = { ...data, id, seq: nextSeq(), status: data.status || 'Admitted', admittedOn: data.admittedOn || new Date().toISOString(),
    medications: data.medications || [], notes: data.notes || [] };
  if (mode === 'mongo') await Patient.create(p);
  else mem.patients.push(clone(p));
  const { seq, ...out } = p;
  return out;
}
async function mutatePatient(id, fn) {
  const cur = await rawPatient(id);
  if (!cur) return null;
  delete cur._id; delete cur.__v;
  const next = { ...fn(clone(cur)), seq: cur.seq };
  if (mode === 'mongo') await Patient.replaceOne({ id }, next);
  else mem.patients[mem.patients.findIndex((x) => x.id === id)] = clone(next);
  return strip(next);
}

async function saveReading(r) {
  if (mode === 'mongo') return void (await Reading.create(r));
  mem.readings.push(r);
  if (mem.readings.length > 5000) mem.readings.shift();
}
async function getReadings(patientId, limit = 40) {
  if (mode === 'mongo') return (await Reading.find({ patientId }).sort({ ts: -1 }).limit(limit).lean()).reverse().map(strip);
  return mem.readings.filter((r) => r.patientId === patientId).slice(-limit).map(clone);
}

async function saveAlert(a) {
  const alert = { id: uid('a'), acked: false, ...a };
  if (mode === 'mongo') await Alert.create(alert);
  else mem.alerts.unshift(clone(alert));
  return alert;
}
async function listAlerts(limit = 200) {
  if (mode === 'mongo') return (await Alert.find().sort({ at: -1 }).limit(limit).lean()).map(strip);
  return mem.alerts.slice(0, limit).map(clone);
}
async function ackAlerts(filter) { // filter: {id} | {patientId} | {} (all)
  if (mode === 'mongo') return void (await Alert.updateMany(filter, { $set: { acked: true } }));
  mem.alerts.forEach((a) => { if (Object.entries(filter).every(([k, v]) => a[k] === v)) a.acked = true; });
}

async function reset() {
  if (mode === 'mongo') await Promise.all([Patient.deleteMany({}), Alert.deleteMany({}), Reading.deleteMany({})]);
  else { mem.patients = []; mem.alerts = []; mem.readings = []; }
  await seed();
}

module.exports = {
  connect, listPatients, getPatient, addPatient, mutatePatient, saveReading, getReadings,
  saveAlert, listAlerts, ackAlerts, reset, uid, getMode: () => mode,
};
