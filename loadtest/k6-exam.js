import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const SCENARIO = __ENV.SCENARIO || 'steady_exam';
const VUS = Number(__ENV.VUS || 25);
const DURATION = __ENV.DURATION || '5m';

const students = new SharedArray('students', () => {
  const raw = open('./students.csv').trim().split(/\r?\n/);
  const headers = raw[0].split(',');
  return raw.slice(1).map((line) => {
    const cols = line.split(',');
    const item = {};
    headers.forEach((h, i) => {
      item[h.trim()] = (cols[i] || '').trim();
    });
    return item;
  });
});

export const options = {
  scenarios: {
    active:
      SCENARIO === 'login_burst'
        ? { executor: 'per-vu-iterations', vus: VUS, iterations: 1, maxDuration: '2m' }
        : SCENARIO === 'submit_burst'
          ? { executor: 'per-vu-iterations', vus: VUS, iterations: 1, maxDuration: '2m' }
          : { executor: 'ramping-vus', startVUs: 1, stages: [
              { duration: '30s', target: VUS },
              { duration: DURATION, target: VUS },
              { duration: '15s', target: 0 },
            ] },
  },
  thresholds: {
    http_req_failed: ['rate<0.005'],
    'http_req_duration{op:save}': ['p(95)<500', 'p(99)<1500'],
    'http_req_duration{op:submit}': ['p(95)<3000', 'p(99)<8000'],
    'http_req_duration{op:login}': ['p(95)<5000'],
  },
};

function getCsrfToken(jar) {
  const cookies = jar.cookiesForURL(BASE_URL);
  return cookies.csrftoken && cookies.csrftoken[0] ? cookies.csrftoken[0] : '';
}

function login(user) {
  const jar = http.cookieJar();
  http.get(`${BASE_URL}/login/`, { tags: { op: 'login_page' } });
  const csrf = getCsrfToken(jar);
  const res = http.post(
    `${BASE_URL}/login/`,
    { username: user.username, password: user.password },
    {
      headers: {
        Accept: 'application/json',
        'X-CSRFToken': csrf,
        Referer: `${BASE_URL}/login/`,
      },
      tags: { op: 'login' },
    }
  );
  check(res, {
    'login 200': (r) => r.status === 200 && r.json('success') === true,
  });
  return res.status === 200;
}

export default function () {
  const student = students[(__VU - 1) % students.length];
  if (!login(student)) return;
  if (SCENARIO === 'login_burst') return;

  const quizId = Number(__ENV.QUIZ_ID || student.quiz_id);
  http.get(`${BASE_URL}/api/v1/student/quizzes/`, { tags: { op: 'quiz_list' } });
  http.get(`${BASE_URL}/api/v1/student/quizzes/${quizId}/`, { tags: { op: 'quiz_detail' } });

  const jar = http.cookieJar();
  const startRes = http.post(
    `${BASE_URL}/api/v1/student/quizzes/${quizId}/start/`,
    JSON.stringify({ password: '' }),
    {
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': getCsrfToken(jar),
        Referer: `${BASE_URL}/`,
      },
      tags: { op: 'start' },
    }
  );
  if (!check(startRes, { 'start 200': (r) => r.status === 200 })) return;
  const attemptId = startRes.json('attempt_id');

  const takeRes = http.get(`${BASE_URL}/api/v1/student/attempts/${attemptId}/take/`, {
    tags: { op: 'take' },
  });
  if (!check(takeRes, { 'take 200': (r) => r.status === 200 })) return;
  const questions = takeRes.json('questions') || [];

  if (SCENARIO !== 'submit_burst') {
    let seq = 0;
    for (const q of questions) {
      seq += 1;
      const body = { question_id: q.id, client_sequence: seq };
      if ((q.question_type === 'multiple_choice' || q.question_type === 'true_false') && q.choices && q.choices.length) {
        if (q.allow_multiple) body.choice_ids = [q.choices[0].id];
        else body.choice_id = q.choices[0].id;
      } else {
        body.text_answer = 'answer';
      }

      const saveRes = http.post(
        `${BASE_URL}/api/v1/student/attempts/${attemptId}/save/`,
        JSON.stringify(body),
        {
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': getCsrfToken(jar),
            Referer: `${BASE_URL}/`,
          },
          tags: { op: 'save' },
        }
      );
      check(saveRes, { 'save 200': (r) => r.status === 200 });
      sleep(30 + Math.random() * 30);
    }
  }

  // Matches StudentQuizTake.tsx 0-15s auto-submit jitter
  sleep(Math.random() * 15);
  const submitRes = http.post(
    `${BASE_URL}/api/v1/student/attempts/${attemptId}/submit/`,
    JSON.stringify({}),
    {
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': getCsrfToken(jar),
        Referer: `${BASE_URL}/`,
      },
      tags: { op: 'submit' },
    }
  );
  check(submitRes, { 'submit 200': (r) => r.status === 200 && r.json('success') === true });
  http.get(`${BASE_URL}/api/v1/student/attempts/${attemptId}/result/`, { tags: { op: 'result' } });
}
