// End-to-end latency: MQTT publish -> server -> Socket.IO -> client. Usage: npm run bench -- 500
require('dotenv').config();
const mqtt = require('mqtt');
const { io } = require('socket.io-client');
const N = Number(process.argv[2] || 200);
const lat = [];
const socket = io(`http://localhost:${process.env.PORT || 5000}`);
const pub = mqtt.connect(process.env.MQTT_URL || `mqtt://127.0.0.1:${process.env.MQTT_BROKER_PORT || 1883}`);
socket.on('vitals', (v) => { if (v.patientId === 'BENCH') lat.push(Date.now() - v.ts); });

let ready = 0;
const go = () => {
  if (++ready < 2) return; // wait until both the socket and the MQTT client are connected
  let i = 0;
  const t = setInterval(() => {
    pub.publish('patients/BENCH/vitals', JSON.stringify({ patientId: 'BENCH', hr: 75, spo2: 98, temp: 36.8, sys: 118, dia: 76, rr: 16, ts: Date.now() }));
    if (++i >= N) { clearInterval(t); setTimeout(report, 1000); }
  }, 20);
};
socket.on('connect', go);
pub.on('connect', go);

function report() {
  const s = [...lat].sort((a, b) => a - b);
  const avg = s.reduce((a, b) => a + b, 0) / (s.length || 1);
  console.log(`Messages sent: ${N}, received: ${s.length} (loss ${(100 * (N - s.length) / N).toFixed(1)}%)`);
  console.log(`End-to-end latency ms -> avg ${avg.toFixed(2)}, p50 ${s[Math.floor(s.length * 0.5)]}, p95 ${s[Math.floor(s.length * 0.95)]}, max ${s[s.length - 1]}`);
  process.exit(0);
}
