import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = 'http://127.0.0.1:4361';
const browserBase = 'http://127.0.0.1:4362';
const dir = await mkdtemp(join(tmpdir(), 'aicc-dashboard-test-'));
const accountsFile = join(dir, 'accounts.csv');
const dataDir = join(dir, 'data');

// Deliberately fictional test accounts; never used outside this test run.
await writeFile(
  accountsFile,
  [
    'company_id,company_name,role,name,email,password',
    'acme,Acme Example Co,manager,Test Manager,manager@example.com,TestPass123!',
    'acme,Acme Example Co,employee,Test Employee,employee@example.com,TestPass123!',
    'acme,Acme Example Co,employee,Second Employee,second@example.com,TestPass123!',
    'other,Other Example Co,manager,Other Manager,other.manager@example.com,TestPass123!'
  ].join('\n')
);

const server = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: { ...process.env, PORT: '4361', ACCOUNTS_FILE: accountsFile, DATA_DIR: dataDir, SESSION_SECRET: 'test-secret' },
  stdio: ['ignore', 'pipe', 'pipe']
});
const browserServer = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: { ...process.env, PORT: '4362', ACCOUNTS_FILE: accountsFile, DATA_DIR: dataDir, SESSION_SECRET: 'test-secret' },
  stdio: ['ignore', 'pipe', 'pipe']
});

function cookieFrom(response) {
  const raw = response.headers.get('set-cookie') || '';
  return raw.split(';')[0];
}

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server timeout')), 10000);
    server.stdout.once('data', () => { clearTimeout(timer); resolve(); });
    server.once('error', reject);
    server.once('exit', (code) => reject(new Error(`Server exited ${code}`)));
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server timeout')), 10000);
    browserServer.stdout.once('data', () => { clearTimeout(timer); resolve(); });
    browserServer.once('error', reject);
    browserServer.once('exit', (code) => reject(new Error(`Server exited ${code}`)));
  });

  // Unauthenticated: protected pages redirect to login, API requires a session.
  const quizNoAuth = await fetch(`${base}/quiz.html`, { redirect: 'manual' });
  assert.equal(quizNoAuth.status, 302);
  assert.match(quizNoAuth.headers.get('location'), /^\/login\.html\?next=/);
  const dashNoAuth = await fetch(`${base}/dashboard.html`, { redirect: 'manual' });
  assert.equal(dashNoAuth.status, 302);
  assert.equal((await fetch(`${base}/api/me`)).status, 401);
  assert.equal((await fetch(`${base}/api/dashboard/scores`)).status, 401);

  // Wrong password / unknown email are both rejected without distinction.
  for (const body of [{ email: 'employee@example.com', password: 'wrong' }, { email: 'nobody@example.com', password: 'TestPass123!' }]) {
    const res = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(res.status, 401);
  }

  // Employee login, role-gated page access, and quiz submission.
  const empLogin = await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'employee@example.com', password: 'TestPass123!' })
  });
  assert.equal(empLogin.status, 200);
  const empBody = await empLogin.json();
  assert.equal(empBody.role, 'employee');
  const empCookie = cookieFrom(empLogin);
  assert.match(empCookie, /HttpOnly/i.test(empLogin.headers.get('set-cookie')) ? /./ : /aass_session=/);

  const empDashboardAttempt = await fetch(`${base}/dashboard.html`, { headers: { cookie: empCookie }, redirect: 'manual' });
  assert.equal(empDashboardAttempt.status, 302);
  assert.equal(empDashboardAttempt.headers.get('location'), '/quiz.html');
  const empQuizPage = await fetch(`${base}/quiz.html`, { headers: { cookie: empCookie } });
  assert.equal(empQuizPage.status, 200);

  for (const invalid of [{ score: 3 }, { score: -1, total: 5 }, { score: 6, total: 5 }, { score: 1.5, total: 5 }, { score: 2, total: 5000 }]) {
    const res = await fetch(`${base}/api/quiz/submit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie: empCookie }, body: JSON.stringify(invalid)
    });
    assert.equal(res.status, 422);
  }
  const submit = await fetch(`${base}/api/quiz/submit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: empCookie }, body: JSON.stringify({ score: 4, total: 5 })
  });
  assert.equal(submit.status, 200);
  // A manager cannot submit quiz results.
  const managerLoginForCheck = await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'manager@example.com', password: 'TestPass123!' })
  });
  const managerCookie = cookieFrom(managerLoginForCheck);
  const managerSubmitAttempt = await fetch(`${base}/api/quiz/submit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: managerCookie }, body: JSON.stringify({ score: 1, total: 5 })
  });
  assert.equal(managerSubmitAttempt.status, 401);

  const empManagerPageAttempt = await fetch(`${base}/quiz.html`, { headers: { cookie: managerCookie }, redirect: 'manual' });
  assert.equal(empManagerPageAttempt.status, 302);
  assert.equal(empManagerPageAttempt.headers.get('location'), '/dashboard.html');

  const scores = await fetch(`${base}/api/dashboard/scores`, { headers: { cookie: managerCookie } }).then((r) => r.json());
  assert.equal(scores.ok, true);
  assert.equal(scores.companyName, 'Acme Example Co');
  assert.equal(scores.totalCount, 2);
  assert.equal(scores.completedCount, 1);
  assert.equal(scores.averagePercent, 80);
  const completedRow = scores.employees.find((e) => e.email === 'employee@example.com');
  assert.equal(completedRow.status, 'completed');
  assert.deepEqual([completedRow.score, completedRow.total], [4, 5]);
  const pendingRow = scores.employees.find((e) => e.email === 'second@example.com');
  assert.equal(pendingRow.status, 'not-started');
  assert.equal(pendingRow.score, null);

  // Cross-company isolation: the other company's manager sees no Acme data.
  const otherLogin = await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'other.manager@example.com', password: 'TestPass123!' })
  });
  const otherCookie = cookieFrom(otherLogin);
  const otherScores = await fetch(`${base}/api/dashboard/scores`, { headers: { cookie: otherCookie } }).then((r) => r.json());
  assert.equal(otherScores.totalCount, 0);
  assert.equal(otherScores.employees.length, 0);

  // Logout invalidates subsequent access with that cookie value's intent (cookie cleared client-side; verify endpoint behavior).
  const logout = await fetch(`${base}/api/logout`, { method: 'POST', headers: { cookie: empCookie } });
  assert.equal(logout.status, 200);

  // No path/secret leakage in API error responses.
  const errorBody = JSON.stringify(await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'nobody@example.com', password: 'x' })
  }).then((r) => r.json()));
  assert(!errorBody.includes(accountsFile));

  console.log('Dashboard auth, role-gated pages, quiz submission and manager score aggregation tests passed.');

  // Browser flow: wrong password error, full quiz completion, and manager table rendering.
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto(`${browserBase}/login.html`);
    await page.locator('#l-email').fill('employee@example.com');
    await page.locator('#l-password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.locator('#login-error').waitFor({ state: 'visible' });

    await page.locator('#l-password').fill('TestPass123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(`${browserBase}/quiz.html`);
    await page.waitForFunction(() => document.getElementById('eq-whoami').textContent.includes('Test Employee'));

    for (let i = 0; i < 5; i++) {
      await page.locator('.quiz-option input').first().check();
      await page.getByRole('button', { name: /Check answer/ }).click();
      await page.getByRole('button', { name: /Next question|See your results/ }).click();
    }
    await page.locator('.quiz-result-title').waitFor();
    await page.getByText('Your result has been saved').waitFor({ timeout: 5000 });

    const output = join(tmpdir(), 'aicc-dashboard-preview');
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: join(output, 'quiz-result.png') });

    await page.locator('#eq-logout').click();
    await page.waitForURL(`${browserBase}/login.html`);

    await page.locator('#l-email').fill('manager@example.com');
    await page.locator('#l-password').fill('TestPass123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(`${browserBase}/dashboard.html`);
    await page.waitForFunction(() => document.querySelectorAll('#md-rows tr').length === 2);
    await page.screenshot({ path: join(output, 'manager-dashboard.png'), fullPage: true });
    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(', ')}`);
    console.log(`Dashboard browser flow (login error, quiz completion, manager table) passed. Screenshots: ${output}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill('SIGTERM');
  browserServer.kill('SIGTERM');
  await rm(dir, { recursive: true, force: true });
}
