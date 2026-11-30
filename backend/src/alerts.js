// Same thresholds as the frontend (src/lib/vitals.js). 0 = normal, 1 = warning, 2 = critical.
const METRICS = ['hr', 'spo2', 'temp', 'sys', 'dia', 'rr'];
function levelOf(metric, v) {
  switch (metric) {
    case 'hr':   return v < 50 || v > 120 ? 2 : v < 60 || v > 100 ? 1 : 0;
    case 'spo2': return v < 90 ? 2 : v < 95 ? 1 : 0;
    case 'temp': return v < 35 || v > 38.5 ? 2 : v < 36.1 || v > 37.5 ? 1 : 0;
    case 'sys':  return v < 90 || v > 160 ? 2 : v < 100 || v > 130 ? 1 : 0;
    case 'dia':  return v < 55 || v > 100 ? 2 : v < 60 || v > 85 ? 1 : 0;
    case 'rr':   return v < 10 || v > 25 ? 2 : v < 12 || v > 20 ? 1 : 0;
    default:     return 0;
  }
}
module.exports = { METRICS, levelOf };
