// Load test: many students hitting read endpoints at deadline time.
//   k6 run -e TOKEN=<student jwt> tests/k6/deadline-burst.js
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = {
  stages: [{ duration: '20s', target: 50 }, { duration: '40s', target: 50 }, { duration: '10s', target: 0 }],
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<300'] },
};
const GW = __ENV.GATEWAY_URL || 'http://localhost:8080';
export default function () {
  const h = { headers: { Authorization: `Bearer ${__ENV.TOKEN}` } };
  check(http.get(`${GW}/api/resources`, h), { 'resources 200': (r) => r.status === 200 });
  check(http.get(`${GW}/api/submissions/mine`, h), { 'mine 200': (r) => r.status === 200 });
  sleep(1);
}
