// ═══════════════════════════════════════════════
// KantaSwara — k6 API Load Test Script
// ═══════════════════════════════════════════════

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// Custom metrics
const errorRate = new Rate('errors');
const agentListDuration = new Trend('agent_list_duration');
const callListDuration = new Trend('call_list_duration');
const leadListDuration = new Trend('lead_list_duration');
const dashboardDuration = new Trend('dashboard_duration');

export const options = {
  scenarios: {
    // Scenario 1: Normal load
    normal_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 20 },
        { duration: '3m', target: 50 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
    // Scenario 2: Spike test
    spike_test: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 5 },
        { duration: '10s', target: 200 },
        { duration: '1m', target: 200 },
        { duration: '10s', target: 5 },
        { duration: '30s', target: 0 },
      ],
      startTime: '6m',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1500'],
    http_req_failed: ['rate<0.05'],
    errors: ['rate<0.1'],
    agent_list_duration: ['p(95)<300'],
    call_list_duration: ['p(95)<500'],
    lead_list_duration: ['p(95)<400'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';
const headers = {
  'Authorization': `Bearer ${__ENV.AUTH_TOKEN}`,
  'Content-Type': 'application/json',
};

export default function () {
  group('Dashboard Load', () => {
    // Simulate dashboard page load (multiple concurrent requests)
    const responses = http.batch([
      ['GET', `${BASE_URL}/api/agents`, null, { headers }],
      ['GET', `${BASE_URL}/api/calls?limit=20&sort=createdAt:desc`, null, { headers }],
      ['GET', `${BASE_URL}/api/leads?limit=20&sort=score:desc`, null, { headers }],
      ['GET', `${BASE_URL}/api/analytics/summary?period=7d`, null, { headers }],
    ]);

    responses.forEach((res, i) => {
      const success = check(res, { [`batch[${i}] status 200`]: (r) => r.status === 200 });
      errorRate.add(!success);
    });

    dashboardDuration.add(Math.max(...responses.map(r => r.timings.duration)));
  });

  sleep(2);

  group('Agent Operations', () => {
    const res = http.get(`${BASE_URL}/api/agents`, { headers });
    agentListDuration.add(res.timings.duration);
    const success = check(res, {
      'agents 200': (r) => r.status === 200,
      'agents has data': (r) => JSON.parse(r.body).data !== undefined,
    });
    errorRate.add(!success);
  });

  sleep(1);

  group('Call History', () => {
    const res = http.get(`${BASE_URL}/api/calls?limit=20`, { headers });
    callListDuration.add(res.timings.duration);
    check(res, { 'calls 200': (r) => r.status === 200 });
  });

  sleep(1);

  group('Lead Management', () => {
    const res = http.get(`${BASE_URL}/api/leads?limit=20`, { headers });
    leadListDuration.add(res.timings.duration);
    check(res, { 'leads 200': (r) => r.status === 200 });
  });

  sleep(2);
}
