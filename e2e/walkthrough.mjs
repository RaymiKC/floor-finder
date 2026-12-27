import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const WEB_URL = (process.env.FLOORFINDER_WEB_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
const DEMO_WEB_PORT = Number(process.env.FLOORFINDER_DEMO_WEB_PORT || 5174);
const DEMO_WEB_URL = (
  process.env.FLOORFINDER_DEMO_WEB_URL || `http://127.0.0.1:${DEMO_WEB_PORT}`
).replace(/\/$/, '');
const API_ORIGIN = (process.env.FLOORFINDER_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const API = `${API_ORIGIN}/api`;
const HEADLESS = process.env.WALKTHROUGH_HEADED !== '1';
const REUSE_SERVERS = process.env.FLOORFINDER_REUSE_SERVERS === '1';

const ARTIFACT_DIR = path.join(ROOT, 'ai_support_docs', '09-artifacts', 'walkthrough');
const SHOT_DIR = path.join(ARTIFACT_DIR, 'screenshots');
mkdirSync(SHOT_DIR, { recursive: true });

const startedAt = new Date();
const checks = [];
const screenshots = [];
const browserErrors = [];
const expectedNetworkFailures = [];
let currentStep = 'setup';
let browserVersion = 'unknown';
let currentPage = null;

function loadDemoPassword() {
  if (process.env.FLOORFINDER_DEMO_PASSWORD) return process.env.FLOORFINDER_DEMO_PASSWORD;
  try {
    const envPath = path.join(ROOT, 'backend', '.env');
    if (existsSync(envPath)) {
      for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
        const match = /^\s*DEMO_USER_PASSWORD\s*=\s*(.*)\s*$/.exec(line);
        if (match) return match[1].trim().replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {
    // Fall back to the public demo-only default below.
  }
  return 'FloorFinder!Demo2026';
}

const DEMO_PASSWORD = loadDemoPassword();
// Synthetic fixtures for the local walkthrough only. They are never written to reports.
const DUMMY_SMTP_SECRET = 'E2E!SmtpSecret2026';
const TEST_ADMIN_PASSWORD = 'Walkthrough!Admin2026';

function log(message) {
  console.log(message);
}

function setStep(step) {
  currentStep = step;
  log(`\n[${step}]`);
}

function check(condition, name, detail = '') {
  const passed = Boolean(condition);
  checks.push({ step: currentStep, name, passed, detail });
  if (!passed) {
    log(`  FAIL - ${name}${detail ? ` (${detail})` : ''}`);
    throw new Error(`${currentStep}: ${name}${detail ? ` (${detail})` : ''}`);
  }
  log(`  ok - ${name}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const finish = (value) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(700);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function waitForHttp(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await sleep(400);
  }
  throw new Error(`Timed out waiting for ${url} (${lastError})`);
}

function startProcess(name, command, args, cwd, env) {
  const logs = [];
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const capture = (chunk) => {
    const text = chunk.toString();
    logs.push(text);
    if (logs.length > 80) logs.shift();
  };
  child.stdout?.on('data', capture);
  child.stderr?.on('data', capture);
  child.once('error', (error) => logs.push(`spawn error: ${error.message}`));
  return { name, child, logs };
}

function killProcessTree(proc) {
  if (!proc?.child || proc.child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(proc.child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    proc.child.kill('SIGTERM');
  }
}

async function stopProcess(proc, port) {
  killProcessTree(proc);
  if (!port) return true;
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    if (!(await isPortOpen(port))) return true;
    await sleep(200);
  }
  return !(await isPortOpen(port));
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

async function apiLogin(email, password) {
  const response = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: email, password }).toString(),
  });
  if (!response.ok) throw new Error(`API login failed (${response.status})`);
  return response.json();
}

async function apiSearch(params) {
  const query = new URLSearchParams({
    city: params.city,
    flooring_type: params.flooring_type,
    area_sqft: String(params.area_sqft),
    waste_percent: String(params.waste_percent),
  });
  if (params.sort) query.set('sort', params.sort);
  const response = await fetch(`${API}/offers/search?${query.toString()}`);
  if (!response.ok) throw new Error(`Search API failed (${response.status})`);
  return response.json();
}

async function apiGetPlatformSettings(token) {
  const response = await fetch(`${API}/admin/platform-settings`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Non-JSON failures are reported by status and raw text length only.
  }
  return { status: response.status, text, body };
}

async function apiPatchPlatformSettings(token, payload) {
  const response = await fetch(`${API}/admin/platform-settings`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Non-JSON failures are reported by status and raw text length only.
  }
  return { status: response.status, text, body };
}

async function resetDemoViaApi() {
  try {
    const admin = await apiLogin('admin@floorfinder.demo', DEMO_PASSWORD);
    const response = await fetch(`${API}/demo/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.access_token}` },
    });
    if (!response.ok) return false;
    const data = await response.json();
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

async function cleanupTestLotsViaApi() {
  let deactivated = 0;
  try {
    const retailer = await apiLogin('retailer@floorfinder.demo', DEMO_PASSWORD);
    const headers = { Authorization: `Bearer ${retailer.access_token}` };
    const locationsResponse = await fetch(`${API}/retailer/locations`, { headers });
    if (!locationsResponse.ok) return 0;
    const locations = await locationsResponse.json();
    for (const location of locations) {
      const inventoryResponse = await fetch(`${API}/retailer/locations/${location.id}/inventory`, {
        headers,
      });
      if (!inventoryResponse.ok) continue;
      const inventory = await inventoryResponse.json();
      for (const lot of inventory.lots ?? []) {
        const isTestLot = /^E2E\s/.test(lot.name ?? '') || /^E2E/.test(lot.sku ?? '');
        if (isTestLot && lot.is_active !== false) {
          const response = await fetch(`${API}/retailer/lots/${lot.id}`, {
            method: 'DELETE',
            headers,
          });
          if (response.ok) deactivated += 1;
        }
      }
    }
  } catch {
    // Best-effort cleanup only.
  }
  return deactivated;
}

function buildState() {
  const stamp = Date.now().toString(36).toUpperCase();
  return {
    stamp,
    testName: 'Walkthrough Tester',
    testEmail: `walkthrough.${Date.now()}@floorfinder.demo`,
    testPassword: 'Walkthrough!Pass2026',
    testAdminEmail: `walkthrough.admin.${Date.now()}@floorfinder.demo`,
    testAdminPassword: TEST_ADMIN_PASSWORD,
    testAdminId: null,
    settingsBaseline: null,
    lotName: `E2E Test Lot ${stamp}`,
    lotSku: `E2E-${stamp}`,
    csvLotName: `E2E CSV Lot ${stamp}`,
    csvSku: `E2ECSV-${stamp}`,
    pickupCode: null,
    csvPath: null,
  };
}

async function screenshot(page, name, { fullPage = false } = {}) {
  const filename = `${name}.png`;
  await page.screenshot({ path: path.join(SHOT_DIR, filename), fullPage });
  screenshots.push({ name, file: `screenshots/${filename}`, fullPage });
  log(`  shot - ${filename}`);
}

async function waitForImages(page) {
  await page.waitForFunction(() =>
    Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0),
  );
}

async function waitForPageIdle(page) {
  await page
    .waitForFunction(
      () =>
        document.querySelector(
          '#main h1, #main .spinner, #main .offer-card--skeleton, #main .search-loading, #main .state-card',
        ) !== null,
      undefined,
      { timeout: 15000 },
    )
    .catch(() => {});
  await page.locator('#main h1').first().waitFor({ timeout: 15000 }).catch(() => {});
  await page
    .waitForFunction(
      () =>
        !document.querySelector(
          '#main .spinner, #main .offer-card--skeleton, #main .search-loading',
        ),
      undefined,
      { timeout: 12000 },
    )
    .catch(() => {});
  await page.waitForTimeout(150);
}

async function waitForStock(page, lotName, onHand, held, available) {
  await page.waitForFunction(
    ({ lotName, onHand, held, available }) => {
      const card = [...document.querySelectorAll('.lot-card')].find((element) =>
        element.innerText.includes(lotName),
      );
      if (!card) return false;
      const stock = card.querySelector('.stock-metrics')?.innerText ?? '';
      const compact = stock.replace(/\s+/g, ' ').toLowerCase();
      return (
        new RegExp(`on hand\\s*${onHand}\\b`).test(compact) &&
        new RegExp(`held\\s*${held}\\b`).test(compact) &&
        new RegExp(`available\\s*${available}\\b`).test(compact)
      );
    },
    { lotName, onHand, held, available },
    { timeout: 12000 },
  );
}

async function fillStable(page, locator, value) {
  await locator.fill(value);
  // Let React commit the controlled input value before typing into the next field.
  await page.waitForTimeout(50);
  const current = await locator.inputValue().catch(() => null);
  if (current !== value) {
    await locator.fill(value);
    await page.waitForTimeout(50);
  }
}

async function fillLogin(page, email, password) {
  await fillStable(page, page.locator('#auth-email'), email);
  await fillStable(page, page.locator('#auth-password'), password);
  await page.locator('form.auth-form button[type=submit]').click();
}

async function signOutViaHeader(page) {
  await page.locator('.account-button.user-chip').click();
  const menu = page.locator('#account-menu');
  await menu.waitFor();
  await menu.getByRole('button', { name: /Sign out/ }).click();
  await page.locator('.account-button.user-chip').waitFor({ state: 'detached', timeout: 15000 });
  const pathname = new URL(page.url()).pathname;
  if (pathname === '/login' || pathname === '/register') {
    // Signing out from a guarded route can land on /login via the role guard;
    // return to the public home so the guest header is visible again.
    await page.goto(`${WEB_URL}/`, { waitUntil: 'domcontentloaded' });
    await waitForPageIdle(page);
  }
  await page.getByRole('link', { name: 'Sign in' }).waitFor({ timeout: 15000 });
}

async function ensureSignedOut(page) {
  if ((await page.locator('.account-button.user-chip').count()) > 0) {
    await signOutViaHeader(page);
  } else {
    await page.getByRole('link', { name: 'Sign in' }).waitFor({ timeout: 15000 });
  }
}

function secretField(page, key) {
  return page
    .locator(`#settings-${key}`)
    .locator(
      'xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " settings-secret ")][1]',
    );
}

function fieldWrapper(page, id) {
  return page
    .locator(`#${id}`)
    .locator(
      'xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " field ")][1]',
    );
}

async function waitForToastGone(page) {
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
}

async function withExpectedHttp(page, spec, action) {
  page.__expectedHttp = spec;
  try {
    await action();
  } finally {
    await sleep(150);
    if (page.__expectedHttp === spec) page.__expectedHttp = null;
  }
}

function attachErrorCollection(page) {
  page.__expectedHttp = null;
  page.on('pageerror', (error) => {
    browserErrors.push(`pageerror: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    const url = message.location()?.url || '';
    const expected = page.__expectedHttp;
    if (
      expected &&
      new RegExp(`status of ${expected.status}\\b`).test(text) &&
      (!expected.urlPart || url.includes(expected.urlPart))
    ) {
      expectedNetworkFailures.push(`${expected.label}: HTTP ${expected.status}`);
      return;
    }
    if (
      /Failed to load resource: the server responded with a status of 401/.test(text) &&
      /\/api\/auth\/refresh$/.test(url)
    ) {
      expectedNetworkFailures.push('guest /api/auth/refresh: HTTP 401');
      return;
    }
    browserErrors.push(`console: ${text} (${url})`);
  });
}

async function visitPage(page, route, expectedHeading, expectedTexts = []) {
  await page.goto(`${WEB_URL}${route}`, { waitUntil: 'domcontentloaded' });
  await waitForPageIdle(page);
  const heading = page.locator('#main h1').first();
  await heading.waitFor({ timeout: 15000 });
  const headingText = (await heading.innerText()).trim();
  check(
    headingText === expectedHeading,
    `${route} renders heading "${expectedHeading}"`,
    headingText,
  );
  if (expectedTexts.length > 0) {
    const body = await page.locator('#main').innerText();
    const missing = expectedTexts.filter((item) => !body.includes(item));
    check(
      missing.length === 0,
      `${route} shows the expected content`,
      `missing: ${missing.join(', ')}`,
    );
  }
}

async function checkNoOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    width: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  check(
    metrics.scrollWidth <= metrics.width,
    `${label}: no horizontal overflow (${metrics.scrollWidth} <= ${metrics.width})`,
  );
}

async function measureTapTargets(page) {
  return page.evaluate(() => {
    const selector =
      'a[href], button, input, select, textarea, summary, [role="tab"], [role="button"], label.checkbox-field';
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        Number(style.opacity) === 0
      ) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const shouldSkip = (el) => {
      if (el.closest('.skip-link')) return true;
      if (el.matches('input[type="hidden"]')) return true;
      if (el.matches('input[type="checkbox"], input[type="radio"]') && el.closest('label')) {
        return true;
      }
      if (el.matches('a')) {
        if (
          el.closest(
            'p, li, .legal-content, .trust-list, .checkbox-field, .auth-hint, .profile-note, .legal-footer',
          )
        ) {
          return true;
        }
        if (el.classList.contains('text-link') && !el.closest('.info-tile__links')) return true;
      }
      return false;
    };
    const nodes = Array.from(document.querySelectorAll(selector));
    const issues = [];
    const seen = new Set();
    let total = 0;
    for (const el of nodes) {
      if (shouldSkip(el) || !isVisible(el)) continue;
      total += 1;
      const rect = el.getBoundingClientRect();
      if (rect.width < 43.5 || rect.height < 43.5) {
        const cls =
          typeof el.className === 'string'
            ? el.className.trim().split(/\s+/).slice(0, 2).join('.')
            : '';
        const text = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('name') || el.getAttribute('type') || '')
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 40);
        const key = `${el.tagName.toLowerCase()}|${cls}|${text}|${Math.round(rect.width)}|${Math.round(rect.height)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        issues.push({
          tag: el.tagName.toLowerCase(),
          cls,
          text,
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
        });
      }
    }
    return { total, issues };
  });
}

async function checkTapTargets(page, label) {
  const { total, issues } = await measureTapTargets(page);
  const detail = issues
    .slice(0, 4)
    .map((item) => `${item.tag}${item.cls ? `.${item.cls}` : ''} "${item.text}" ${item.width}x${item.height}`)
    .join('; ');
  check(
    issues.length === 0,
    `${label}: ${total} interactive controls meet the 44px tap-target minimum`,
    detail,
  );
}

async function visitMobileRoute(page, route, baseLabel, { tap = false } = {}) {
  await page.goto(`${WEB_URL}${route}`, { waitUntil: 'domcontentloaded' });
  await waitForPageIdle(page);
  await page.locator('#main h1').first().waitFor({ timeout: 15000 });
  await page
    .waitForFunction(() => !document.querySelector('#main .state-card .spinner'), undefined, {
      timeout: 10000,
    })
    .catch(() => {});
  await checkNoOverflow(page, `${baseLabel} ${route}`);
  if (tap) await checkTapTargets(page, `${baseLabel} ${route}`);
}

async function runDesktopWalkthrough(page, state, context) {
  // ------------------------------------------------------------------ public
  setStep('Public - Home and production chrome');
  await page.goto(`${WEB_URL}/`, { waitUntil: 'domcontentloaded' });
  await waitForPageIdle(page);
  await page.locator('#hero-title').waitFor();
  await page.locator('select[name=city]').waitFor();
  await waitForImages(page);
  await screenshot(page, 'desktop-01-home');
  check(
    (await page.locator('#hero-title').innerText()) ===
      'Find your perfect floor, right around the corner.',
    'public search landing renders',
  );
  check(await page.getByRole('link', { name: 'Sign in' }).isVisible(), 'guest header shows Sign in');
  check(
    (await page.locator('nav[aria-label="Demo role switcher"]').count()) === 0 &&
      (await page.getByRole('button', { name: 'Open demo guide' }).count()) === 0 &&
      (await page.locator('.site-footer__demo').count()) === 0 &&
      !(await page.locator('.site-footer').innerText()).includes('Prototype demo'),
    'production UI hides demo chrome',
  );
  check(
    (await page.locator('select[name=city]').inputValue()) === 'Mississauga' &&
      (await page.locator('select[name=type]').inputValue()) === 'Engineered hardwood' &&
      (await page.locator('input[name=area]').inputValue()) === '500' &&
      (await page.locator('select[name=waste]').inputValue()) === '10',
    'sample search defaults are loaded',
  );

  setStep('Public - Search validation and submit');
  await fillStable(page, page.locator('input[name=area]'), '');
  await page.getByRole('button', { name: 'Find flooring' }).click();
  await page.getByText('Enter a project area greater than 0 sq. ft.').waitFor();
  check(true, 'empty area is rejected with inline validation');
  await fillStable(page, page.locator('input[name=area]'), '500');
  await page.getByRole('button', { name: 'Find flooring' }).click();
  await page.waitForURL(/\/offers\?city=/);

  // ------------------------------------------------------------------ offers
  setStep('Public - Offers list, lowest total and sorting');
  await page.locator('.offer-card').first().waitFor();
  await waitForImages(page);
  await screenshot(page, 'desktop-02-offers', { fullPage: true });
  check(
    (await page.locator('#main h1').innerText()).trim() === '3 lots are ready for your project.',
    'three matching offers are shown',
  );
  check((await page.locator('.offer-card').count()) === 3, 'offers list contains three cards');
  const firstCard = page.locator('.offer-card').first();
  const firstCardText = await firstCard.innerText();
  const firstCardLower = firstCardText.toLowerCase();
  check(
    firstCardLower.includes('natural oak') &&
      firstCardText.includes('$2,200') &&
      firstCardLower.includes('lowest total') &&
      firstCardText.includes('$110') &&
      firstCardText.includes('$2,090'),
    'Natural Oak is badged Lowest total at $2,200 with $110 deposit and $2,090 balance',
    firstCardText.replace(/\s+/g, ' ').slice(0, 200),
  );

  await page.getByLabel('Sort offers').selectOption('availability');
  await page.waitForFunction(
    () => document.querySelector('.offer-card h2')?.textContent?.trim() === 'Smoked Walnut',
  );
  check(true, 'sort by most stock moves Smoked Walnut first');
  await page.getByLabel('Sort offers').selectOption('price');
  await page.waitForFunction(
    () => document.querySelector('.offer-card h2')?.textContent?.trim() === 'Natural Oak',
  );
  check(true, 'sort by lowest total restores Natural Oak first');

  setStep('Public - Offer detail');
  await firstCard.getByRole('link', { name: /View deal/ }).click();
  await page.waitForURL(/\/offers\/1\?/);
  await page.getByRole('button', { name: /Sign in to reserve \$110/ }).waitFor();
  await waitForImages(page);
  await screenshot(page, 'desktop-03-offer-detail', { fullPage: true });
  const guestDetail = await page.locator('.detail-page').innerText();
  check(
    guestDetail.includes('22 boxes') &&
      guestDetail.includes('$2,200') &&
      guestDetail.includes('$110'),
    'reserve screen shows 22 boxes, $2,200 total and $110 deposit',
  );
  check(
    guestDetail.includes('$2,090') && guestDetail.includes('550 sq. ft.'),
    'balance and coverage are shown',
  );
  check(
    !(await page.locator('.sticky-bar').isVisible()),
    'sticky reserve bar stays hidden on desktop',
  );

  // ------------------------------------------------------------ public pages
  setStep('Public - Store directory and store detail');
  await visitPage(page, '/stores', 'Stores near you.', [
    'Westside Floors',
    'Oak & Grain',
    'Studio Plank',
    'Brampton',
    'Mississauga',
  ]);
  await waitForImages(page);
  await screenshot(page, 'desktop-04-stores', { fullPage: true });
  check((await page.locator('.store-card').count()) === 6, 'store directory lists six stores');
  await page.locator('.filter-chips').getByRole('button', { name: 'Brampton' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.store-card').length === 3);
  check(true, 'city filter narrows the directory to Brampton stores');
  await page.locator('.filter-chips').getByRole('button', { name: 'All cities' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.store-card').length === 6);
  check(true, 'clearing the city filter restores all stores');

  await page.locator('.store-card', { hasText: 'Westside Floors' }).first().getByRole('link', { name: /View store/ }).click();
  await page.waitForURL(/\/stores\/westside-mississauga/);
  await page.locator('#main h1', { hasText: 'Westside Floors' }).waitFor();
  await page.locator('.store-lots').waitFor();
  await waitForImages(page);
  await screenshot(page, 'desktop-05-store-detail', { fullPage: true });
  const storeDetailText = await page.locator('#main').innerText();
  check(
    storeDetailText.includes('Available lots') &&
      storeDetailText.includes('Natural Oak') &&
      storeDetailText.includes('Coastal Oak') &&
      storeDetailText.includes('Get directions'),
    'store detail lists its active lots and pickup details',
  );
  check((await page.locator('.store-lots .offer-card').count()) === 2, 'Westside Mississauga shows two active lots');

  setStep('Public - Trust, help and legal pages');
  await visitPage(page, '/how-it-works', 'Local flooring, with no surprises.', [
    'Four simple steps',
    'Your total, explained',
    'Holds, pickup codes and refunds',
  ]);
  await visitPage(page, '/for-stores', 'Move slow stock without a listing fee.', [
    'How it works for your store',
    'Simple catalogue tools',
    'Commission, recorded once',
  ]);
  await visitPage(page, '/faq', 'Frequently asked questions.', [
    'For shoppers',
    'Payments and refunds',
    'For stores',
    'How do I pick up my flooring?',
  ]);
  check((await page.locator('details.faq-item').count()) >= 10, 'FAQ renders its question accordion');
  await visitPage(page, '/contact', 'We are here to help.', [
    'hello@floorfinder.ca',
    'Keep your pickup code private',
    'Are you a store?',
  ]);
  await visitPage(page, '/terms', 'Terms of service', [
    'Using FloorFinder',
    'Deposits, payments and refunds',
    'Pickup',
  ]);
  await visitPage(page, '/privacy', 'Privacy policy', [
    'What we collect',
    'Cookies and sessions',
    'Your choices',
  ]);

  // ------------------------------------------------------- auth / register
  setStep('Auth - Production login, wrong password and registration');
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
  await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
  check(
    (await page.locator('.demo-accounts').count()) === 0 &&
      (await page.locator('.auth-note').count()) === 0 &&
      (await page.locator('.demo-account').count()) === 0,
    'production login hides demo accounts, cards and demo notes',
  );
  check(
    (await page.locator('.auth-aside').innerText()).includes('Local stock, clear totals.'),
    'production login shows the trust aside',
  );
  await screenshot(page, 'desktop-06-login');

  await page.locator('#auth-email').fill('shopper@floorfinder.demo');
  await page.locator('#auth-password').fill('Wrong!Password1');
  await withExpectedHttp(
    page,
    { status: 401, urlPart: '/api/auth/login', label: 'wrong password login' },
    async () => {
      await page.locator('form.auth-form button[type=submit]').click();
      await page.locator('.inline-error').waitFor();
    },
  );
  check(
    (await page.locator('.inline-error').innerText()).includes('Incorrect email or password.'),
    'wrong password shows a generic error',
  );

  await page.getByRole('tab', { name: 'Create customer account' }).click();
  await fillStable(page, page.locator('#register-full-name'), state.testName);
  await fillStable(page, page.locator('#auth-email'), state.testEmail);
  await fillStable(page, page.locator('#auth-password'), state.testPassword);
  await fillStable(page, page.locator('#auth-confirm-password'), state.testPassword);
  await page.locator('#auth-terms').check();
  await page.locator('form.auth-form button[type=submit]').click();
  await page.waitForURL(`${WEB_URL}/`, { timeout: 15000 });
  await page.locator('.account-button.user-chip').waitFor();
  const chipText = await page.locator('.account-button.user-chip').innerText();
  check(
    chipText.includes(state.testName) && chipText.includes('Customer'),
    'new customer is registered and signed in',
  );

  setStep('Auth - Refresh cookie and browser storage');
  const cookies = await context.cookies();
  const refreshCookie = cookies.find((cookie) => cookie.name === 'ff_refresh');
  check(
    Boolean(refreshCookie) &&
      refreshCookie.httpOnly === true &&
      refreshCookie.sameSite === 'Lax' &&
      refreshCookie.path === '/api/auth',
    'refresh cookie is set HttpOnly, SameSite=Lax, scoped to /api/auth',
  );
  check(
    Boolean(refreshCookie) && refreshCookie.secure === false,
    'refresh cookie is non-secure in local development',
  );
  const storageBefore = await page.evaluate(() =>
    JSON.stringify({ local: Object.entries(localStorage), session: Object.entries(sessionStorage) }),
  );
  check(
    !/eyJ[a-zA-Z0-9_-]{10,}/.test(storageBefore) &&
      !/access_token|refresh_token|bearer/i.test(storageBefore),
    'no access token is persisted in localStorage or sessionStorage',
  );

  const [refreshResponse] = await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/auth/refresh'), {
      timeout: 10000,
    }),
    page.reload({ waitUntil: 'domcontentloaded' }),
  ]);
  await page.locator('.account-button.user-chip').waitFor();
  check(refreshResponse.status() === 200, 'refresh endpoint renews the session after reload (200)');
  const chipAfterReload = await page.locator('.account-button.user-chip').innerText();
  check(
    chipAfterReload.includes(state.testName) && chipAfterReload.includes('Customer'),
    'signed-in customer survives a full page reload via the refresh cookie',
  );

  // ---------------------------------------------------------------- account
  setStep('Customer - Account settings');
  await page.goto(`${WEB_URL}/account`, { waitUntil: 'domcontentloaded' });
  await page.locator('h1', { hasText: 'Account settings' }).waitFor();
  check(
    (await page.locator('#account-email').inputValue()) === state.testEmail,
    'account page shows the signed-in email',
  );
  await fillStable(page, page.locator('#account-phone'), '(905) 555-0199');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.locator('.form-success').waitFor();
  check(true, 'customer can save profile contact details');
  await waitForToastGone(page);
  await screenshot(page, 'desktop-07-account');

  // -------------------------------------------------------------- reservation
  setStep('Customer - Reserve and pickup pass');
  await page.goto(`${WEB_URL}/`, { waitUntil: 'domcontentloaded' });
  await waitForPageIdle(page);
  await page.locator('#hero-title').waitFor();
  await page.getByRole('button', { name: 'Find flooring' }).click();
  await page.waitForURL(/\/offers\?city=/);
  await page.locator('.offer-card').first().waitFor();
  await page.locator('.offer-card').first().getByRole('link', { name: /View deal/ }).click();
  await page.waitForURL(/\/offers\/1\?/);
  await page.getByRole('button', { name: /Reserve 22 boxes for \$110/ }).waitFor();
  await waitForImages(page);
  await page.getByRole('button', { name: /Reserve 22 boxes for \$110/ }).click();
  await page.waitForURL(/\/reservation\/FF-10245/);
  await page.locator('.pickup-pass').waitFor();
  await waitForImages(page);
  await waitForToastGone(page);
  await screenshot(page, 'desktop-08-reservation', { fullPage: true });
  const reservationText = await page.locator('.reservation-page').innerText();
  check(
    reservationText.includes('FF-10245') &&
      reservationText.includes('22 boxes') &&
      reservationText.includes('$2,200') &&
      reservationText.includes('$110') &&
      reservationText.includes('$2,090'),
    'pickup pass shows FF-10245 and the full price breakdown',
  );
  check(
    reservationText.includes('Your flooring is on hold.') &&
      reservationText.toLowerCase().includes('reservation created'),
    'confirmation flow states the hold is active',
  );
  check(
    reservationText.includes(
      'Deposit is collected in store at pickup. No online payment is needed for this reservation.',
    ),
    'manual payment provider explains the in-store deposit',
  );
  const pickupPassText = await page.locator('.pickup-pass').innerText();
  check(
    pickupPassText.includes('Reserved') && pickupPassText.includes('Deposit due in store'),
    'pickup pass shows Reserved and Deposit due in store badges',
  );
  const pickupCodeText = (await page.locator('.pickup-code').innerText())
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  check(/^[A-Z0-9]{8}$/.test(pickupCodeText), 'pickup pass shows an 8-character pickup code');
  state.pickupCode = pickupCodeText;
  check(
    ((await page.locator('.pickup-pass__qr').getAttribute('src')) || '').startsWith(
      'data:image/svg+xml',
    ),
    'pickup pass renders a QR code',
  );

  setStep('Customer - My reservations');
  await page.getByRole('link', { name: 'View in My reservations' }).click();
  await page.waitForURL(/\/account\/reservations/);
  await page.locator('.reservation-card').first().waitFor();
  await waitForImages(page);
  await waitForToastGone(page);
  await screenshot(page, 'desktop-09-my-reservations', { fullPage: true });
  const reservationCardText = await page.locator('.reservation-card').first().innerText();
  check(
    reservationCardText.includes('FF-10245') &&
      reservationCardText.includes('Natural Oak') &&
      reservationCardText.includes('Reserved') &&
      reservationCardText.includes('$2,200'),
    'My reservations lists the new hold',
  );
  check(
    await page
      .locator('.reservation-card')
      .first()
      .getByRole('link', { name: /Show pickup code/ })
      .isVisible(),
    'active reservation offers Show pickup code',
  );
  check(
    (await page.locator('.filter-chips').getByRole('button', { name: /Active/ }).innerText()).includes(
      '1',
    ),
    'active filter count shows one reservation',
  );
  const storageAfterReservation = await page.evaluate(() =>
    JSON.stringify({ local: Object.entries(localStorage), session: Object.entries(sessionStorage) }),
  );
  check(
    !/eyJ[a-zA-Z0-9_-]{10,}/.test(storageAfterReservation) &&
      !/access_token|refresh_token|bearer/i.test(storageAfterReservation),
    'reservation flow stores no tokens in localStorage or sessionStorage',
  );

  // ---------------------------------------------------------------- retailer
  setStep('Retailer - Sign in, assigned store and active hold');
  await signOutViaHeader(page);
  await page.goto(`${WEB_URL}/login?next=/retailer`, { waitUntil: 'domcontentloaded' });
  await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
  await fillLogin(page, 'retailer@floorfinder.demo', DEMO_PASSWORD);
  await page.waitForURL((url) => url.pathname === '/retailer');
  await page.locator('.pickup-entry-card').waitFor();
  await page.locator('.hold-card').first().waitFor();
  await waitForImages(page);
  await waitForToastGone(page);
  await screenshot(page, 'desktop-10-retailer-pickups', { fullPage: true });
  check(
    (await page.locator('.assigned-store').innerText()).includes('Westside Floors — Mississauga'),
    'retailer is scoped to the assigned store',
  );
  check(
    (await page.locator('.account-button.user-chip').innerText()).includes('Retailer'),
    'retailer session is shown in the header',
  );
  const holdText = await page.locator('.hold-card').first().innerText();
  check(
    holdText.includes('FF-10245') &&
      holdText.includes('Natural Oak') &&
      holdText.includes('22 boxes held') &&
      holdText.includes(state.testName),
    'retailer sees the active FF-10245 hold with customer and boxes',
  );
  check(
    !holdText.includes(state.pickupCode) &&
      !holdText.includes(state.pickupCode.replace(/(.{4})(?=.)/, '$1 ')),
    'retailer hold card does not expose the customer pickup code',
  );
  check(
    (await page.locator('select[aria-label="Store location"]').count()) === 0,
    'retailer has no store switcher for other stores',
  );

  setStep('Retailer - Reservation view omits pickup code');
  await page.goto(`${WEB_URL}/reservation/FF-10245`, { waitUntil: 'domcontentloaded' });
  await page.locator('.pickup-pass').waitFor();
  await page.locator('.pickup-pass__retailer-note').waitFor();
  await waitForImages(page);
  await screenshot(page, 'desktop-11-retailer-reservation-view', { fullPage: true });
  const retailerPassText = await page.locator('.pickup-pass').innerText();
  check(
    retailerPassText.includes('Pickup codes are shown to the customer only.'),
    'retailer pickup pass explains codes are customer-only',
  );
  check(
    !retailerPassText.includes(state.pickupCode) &&
      !retailerPassText.includes(state.pickupCode.replace(/(.{4})(?=.)/, '$1 ')) &&
      (await page.locator('.pickup-code').count()) === 0,
    'retailer pickup pass does not render the customer pickup code',
  );
  check(
    (await page.getByRole('button', { name: 'Cancel reservation' }).count()) === 0,
    'retailer pickup pass hides the customer cancel action',
  );
  await page.getByRole('link', { name: /Open retailer workspace/ }).first().click();
  await page.waitForURL(/\/retailer\?.*ref=FF-10245/);
  await page.locator('.pickup-entry-card').waitFor();

  setStep('Retailer - Catalogue and held-stock protection');
  await page.locator('.workspace-tabs').getByRole('link', { name: 'Catalogue' }).click();
  await page.waitForURL(/\/retailer\?.*tab=catalogue/);
  const naturalLot = page.locator('.lot-card', { hasText: 'Natural Oak' });
  await naturalLot.waitFor();
  await waitForImages(page);
  await waitForStock(page, 'Natural Oak', 30, 22, 8);
  check(true, 'Natural Oak shows 30 on hand / 22 held / 8 available');
  check(
    (await naturalLot.innerText()).includes('22 boxes are held for active reservations.'),
    'catalogue explains the active hold on Natural Oak',
  );
  await waitForToastGone(page);
  await screenshot(page, 'desktop-12-retailer-catalogue', { fullPage: true });

  await naturalLot.getByRole('button', { name: 'Edit quantity' }).click();
  const stockDialog = page.locator('dialog[open]');
  await stockDialog.waitFor();
  await fillStable(page, stockDialog.locator('#edit-stock-input'), '21');
  await stockDialog.getByRole('button', { name: 'Save quantity' }).click();
  await stockDialog.locator('.inline-error').waitFor();
  check(
    (await stockDialog.locator('.inline-error').innerText()).includes(
      '22 boxes are held for active reservations and stay protected',
    ),
    'stock edit below held boxes is rejected',
  );
  await screenshot(page, 'desktop-13-held-stock-protected');
  await stockDialog.getByRole('button', { name: 'Cancel' }).click();
  await stockDialog.waitFor({ state: 'detached' });

  await naturalLot.getByRole('button', { name: 'Deactivate', exact: true }).click();
  const deactivateDialog = page.locator('dialog[open]');
  await deactivateDialog.waitFor();
  const deactivateText = await deactivateDialog.innerText();
  check(
    deactivateText.includes('Deactivate Natural Oak?') &&
      deactivateText.includes(
        '22 boxes are held on this lot. Cancel or complete pickups first, then deactivate it.',
      ),
    'deactivate explains that active holds block removal',
  );
  check(
    await deactivateDialog.getByRole('button', { name: 'Deactivate lot' }).isDisabled(),
    'deactivate lot is disabled while boxes are held',
  );
  await screenshot(page, 'desktop-14-deactivate-blocked');
  await deactivateDialog.getByRole('button', { name: 'Keep lot active' }).click();
  await deactivateDialog.waitFor({ state: 'detached' });

  setStep('Retailer - Pickup code confirmation');
  await page.locator('.workspace-tabs').getByRole('link', { name: /Pickups/ }).click();
  await page.waitForURL(/\/retailer\?.*tab=pickups/);
  await page.locator('.pickup-entry-card').waitFor();
  const pickupInput = page.locator('#pickup-code');
  await fillStable(page, pickupInput, 'ZZZZZZZZ');
  await withExpectedHttp(
    page,
    { status: 404, urlPart: '/api/retailer/pickups/confirm', label: 'invalid pickup code' },
    async () => {
      await page.getByRole('button', { name: 'Confirm pickup' }).click();
      await page.locator('.pickup-entry-card .inline-error').waitFor();
    },
  );
  check(
    (await page.locator('.pickup-entry-card .inline-error').innerText()).includes(
      'That code does not match a reservation at Westside Floors. Check the code and try again.',
    ),
    'wrong pickup code is rejected',
  );
  await screenshot(page, 'desktop-15-pickup-wrong-code');
  await fillStable(page, pickupInput, state.pickupCode);
  await page.getByRole('button', { name: 'Confirm pickup' }).click();
  await page.locator('.receipt-card').waitFor();
  await waitForToastGone(page);
  const receiptText = await page.locator('.receipt-card').innerText();
  check(
    receiptText.includes('FF-10245 · 22 boxes') &&
      receiptText.includes('$2,200') &&
      receiptText.includes('Sale complete. Commission was recorded once on this pickup.'),
    'customer pickup code completes the sale and shows the receipt',
  );
  check(
    receiptText.toLowerCase().includes('stock remaining') &&
      receiptText.includes('8 boxes available'),
    'receipt shows 8 boxes remaining after pickup',
  );
  await screenshot(page, 'desktop-16-pickup-confirmed', { fullPage: true });
  await page.locator('.activity-row').first().waitFor();
  const activityText = await page.locator('.activity-row').first().innerText();
  check(
    activityText.includes('FF-10245') && activityText.includes('Picked up'),
    'completed reservation appears in recent activity as Picked up',
  );
  check(
    (await page.locator('.hold-card').count()) === 0 &&
      (await page.getByText('No reservations waiting at this store.').count()) > 0,
    'active hold is released from the pickup queue',
  );

  await page.locator('.workspace-tabs').getByRole('link', { name: 'Catalogue' }).click();
  await page.waitForURL(/\/retailer\?.*tab=catalogue/);
  await waitForStock(page, 'Natural Oak', 8, 0, 8);
  check(true, 'Natural Oak stock is 8 on hand / 0 held / 8 available after pickup');

  // -------------------------------------------------------- catalogue CRUD
  setStep('Retailer - Create, edit, stock and sold-out test lot');
  await page.getByRole('button', { name: 'Add lot' }).click();
  const lotDialog = page.locator('dialog[open]');
  await lotDialog.waitFor();
  check(
    (await lotDialog.locator('#lot-modal-title').innerText()).trim() === 'Add a lot',
    'add lot dialog opens',
  );
  await lotDialog.getByRole('button', { name: 'Add lot' }).click();
  await lotDialog.locator('.inline-error').waitFor();
  check(
    (await lotDialog.locator('.inline-error').innerText()).includes(
      'Please fix the highlighted fields.',
    ),
    'add lot validates required fields',
  );
  await fillStable(page, lotDialog.locator('#lot-name'), state.lotName);
  await fillStable(page, lotDialog.locator('#lot-type'), 'Laminate');
  await fillStable(page, lotDialog.locator('#lot-price'), '2.75');
  await fillStable(page, lotDialog.locator('#lot-sqft'), '25');
  await fillStable(page, lotDialog.locator('#lot-on-hand'), '12');
  await fillStable(page, lotDialog.locator('#lot-deal-tag'), 'Clearance');
  await fillStable(page, lotDialog.locator('#lot-image-url'), '/images/flooring/silver-oak.webp');
  await fillStable(page, lotDialog.locator('#lot-sku'), state.lotSku);
  await fillStable(
    page,
    lotDialog.locator('#lot-description'),
    'Temporary validation lot created by the Playwright walkthrough.',
  );
  await screenshot(page, 'desktop-17-add-lot-dialog');
  await lotDialog.getByRole('button', { name: 'Add lot' }).click();
  await lotDialog.waitFor({ state: 'detached' });
  const testLot = page.locator('.lot-card', { hasText: state.lotName });
  await testLot.waitFor();
  await waitForStock(page, state.lotName, 12, 0, 12);
  check(
    (await testLot.innerText()).includes(`SKU ${state.lotSku}`),
    'new lot is created with its SKU and 12 available boxes',
  );
  await waitForToastGone(page);

  const lamSearchBefore = await apiSearch({
    city: 'Mississauga',
    flooring_type: 'Laminate',
    area_sqft: 100,
    waste_percent: 10,
  });
  const foundTestLot = lamSearchBefore.offers.find((offer) => offer.name === state.lotName);
  check(
    Boolean(foundTestLot) && foundTestLot.available_boxes === 12,
    'new lot appears in public shopper search with 12 available boxes',
  );

  await testLot.getByRole('button', { name: 'Edit lot' }).click();
  const editLotDialog = page.locator('dialog[open]');
  await editLotDialog.waitFor();
  check(
    (await editLotDialog.locator('#lot-modal-title').innerText()).trim() === `Edit ${state.lotName}`,
    'edit lot dialog opens with the lot data',
  );
  await fillStable(page, editLotDialog.locator('#lot-price'), '2.95');
  await fillStable(page, editLotDialog.locator('#lot-description'), 'Updated validation lot.');
  await editLotDialog.getByRole('button', { name: 'Save changes' }).click();
  await editLotDialog.waitFor({ state: 'detached' });
  await page.waitForFunction(
    ({ name }) => {
      const card = [...document.querySelectorAll('.lot-card')].find((element) =>
        element.innerText.includes(name),
      );
      return Boolean(card?.innerText.includes('$2.95'));
    },
    { name: state.lotName },
  );
  check(true, 'edit lot saves the new price');

  const testLotAfterEdit = page.locator('.lot-card', { hasText: state.lotName });
  await testLotAfterEdit.getByRole('button', { name: 'Edit quantity' }).click();
  const stockDialog2 = page.locator('dialog[open]');
  await stockDialog2.waitFor();
  await fillStable(page, stockDialog2.locator('#edit-stock-input'), '15');
  await stockDialog2.getByRole('button', { name: 'Save quantity' }).click();
  await stockDialog2.waitFor({ state: 'detached' });
  await waitForStock(page, state.lotName, 15, 0, 15);
  check(true, 'stock edit updates the test lot to 15 available boxes');

  await testLotAfterEdit.getByRole('button', { name: 'Mark sold out' }).click();
  const soldOutDialog = page.locator('dialog[open]');
  await soldOutDialog.waitFor();
  check(
    (await soldOutDialog.innerText()).includes(`Mark ${state.lotName} as sold out?`),
    'sold-out confirmation opens for the test lot',
  );
  await soldOutDialog.getByRole('button', { name: 'Mark sold out' }).click();
  await soldOutDialog.waitFor({ state: 'detached' });
  await waitForStock(page, state.lotName, 0, 0, 0);
  check(
    (await testLotAfterEdit.innerText()).includes('Sold out'),
    'test lot is marked sold out with zero stock',
  );
  await waitForToastGone(page);

  await testLotAfterEdit.getByRole('button', { name: 'Deactivate', exact: true }).click();
  const deactivate2 = page.locator('dialog[open]');
  await deactivate2.waitFor();
  check(
    (await deactivate2.innerText()).includes(`Deactivate ${state.lotName}?`),
    'deactivate confirmation opens for the test lot',
  );
  await deactivate2.getByRole('button', { name: 'Deactivate lot' }).click();
  await deactivate2.waitFor({ state: 'detached' });
  await page.waitForFunction(
    ({ name }) => {
      const card = [...document.querySelectorAll('.lot-card')].find((element) =>
        element.innerText.includes(name),
      );
      return Boolean(card?.innerText.includes('Inactive') && card?.innerText.includes('Reactivate'));
    },
    { name: state.lotName },
  );
  check(true, 'test lot is deactivated and hidden from shopper search');
  await waitForToastGone(page);

  setStep('Retailer - CSV import with valid and invalid rows');
  state.csvPath = path.join(os.tmpdir(), `floorfinder-lot-import-${state.stamp}.csv`);
  const csvHeader =
    'name,flooring_type,price_per_sqft,sqft_per_box,on_hand_boxes,deal_tag,image_url,description,sku';
  const csvValidRow = `"${state.csvLotName}",Laminate,2.65,25,9,Overstock,/images/flooring/silver-oak.webp,Imported validation lot,${state.csvSku}`;
  const csvInvalidRow = `"E2E Invalid Row",Laminate,0,25,9,Overstock,/images/flooring/silver-oak.webp,Invalid price,E2EBAD${state.stamp}`;
  writeFileSync(state.csvPath, `${csvHeader}\r\n${csvValidRow}\r\n${csvInvalidRow}\r\n`, 'utf8');

  await page.getByRole('button', { name: 'Import CSV' }).click();
  const importDialog = page.locator('dialog[open]');
  await importDialog.waitFor();
  await importDialog.locator('#import-file').setInputFiles(state.csvPath);
  await screenshot(page, 'desktop-18-import-dialog');
  await importDialog.getByRole('button', { name: 'Import lots' }).click();
  await importDialog.locator('.import-result').waitFor();
  const importText = await importDialog.locator('.import-result').innerText();
  const countsText = (await importDialog.locator('.import-result__counts').innerText()).replace(
    /\s+/g,
    ' ',
  );
  check(
    /created\s+1\b/i.test(countsText) &&
      /updated\s+0\b/i.test(countsText) &&
      /errors\s+1\b/i.test(countsText),
    'CSV import reports one row created and one row rejected',
  );
  check(
    importText.includes('Row 3') &&
      importText.includes('price_per_sqft') &&
      importText.includes('Fix these rows and upload the file again. Other valid rows were saved.'),
    'CSV import identifies the invalid row while keeping valid rows',
  );
  await screenshot(page, 'desktop-19-import-result');
  await importDialog.getByRole('button', { name: 'Done' }).click();
  await importDialog.waitFor({ state: 'detached' });
  const csvLot = page.locator('.lot-card', { hasText: state.csvLotName });
  await csvLot.waitFor();
  await waitForStock(page, state.csvLotName, 9, 0, 9);
  check(
    (await csvLot.innerText()).includes(`SKU ${state.csvSku}`),
    'valid CSV row creates the imported lot with 9 available boxes',
  );
  await waitForToastGone(page);

  await csvLot.getByRole('button', { name: 'Deactivate', exact: true }).click();
  const csvDeactivate = page.locator('dialog[open]');
  await csvDeactivate.waitFor();
  await csvDeactivate.getByRole('button', { name: 'Deactivate lot' }).click();
  await csvDeactivate.waitFor({ state: 'detached' });
  await page.waitForFunction(
    ({ name }) => {
      const card = [...document.querySelectorAll('.lot-card')].find((element) =>
        element.innerText.includes(name),
      );
      return Boolean(card?.innerText.includes('Inactive'));
    },
    { name: state.csvLotName },
  );
  check(true, 'imported test lot is deactivated to keep shopper data clean');
  await waitForToastGone(page);

  const lamSearchAfter = await apiSearch({
    city: 'Mississauga',
    flooring_type: 'Laminate',
    area_sqft: 100,
    waste_percent: 10,
  });
  check(
    !lamSearchAfter.offers.some((offer) => offer.name.startsWith('E2E')),
    'deactivated test lots do not appear in shopper search',
  );

  // ------------------------------------------------------------------- admin
  setStep('Admin - Overview and metrics');
  await signOutViaHeader(page);
  await page.goto(`${WEB_URL}/login?next=/admin`, { waitUntil: 'domcontentloaded' });
  await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
  await fillLogin(page, 'admin@floorfinder.demo', DEMO_PASSWORD);
  await page.waitForURL((url) => url.pathname === '/admin');
  await page.locator('.kpi-grid').waitFor();
  await waitForToastGone(page);
  await screenshot(page, 'desktop-20-admin-overview', { fullPage: true });
  check(
    (await page.getByRole('button', { name: /Open demo guide/ }).count()) === 0 &&
      (await page.locator('.role-switch').count()) === 0,
    'production admin workspace has no demo guide or role switcher',
  );
  const kpiText = async (label) =>
    page.locator('.kpi-card', { hasText: label }).first().innerText();
  const kpiReservations = await kpiText('Reservations');
  const kpiSales = await kpiText('Completed sales');
  const kpiCommission = await kpiText('Commission earned');
  const kpiPending = await kpiText('Pending commission');
  check(
    /\b1\b/.test(kpiReservations) && kpiReservations.includes('0 active · 1 picked up'),
    'overview shows one completed reservation',
  );
  check(
    kpiSales.includes('$2,200') && kpiSales.includes('1 confirmed pickup'),
    'overview shows $2,200 in completed sales',
  );
  check(
    kpiCommission.includes('$110') && kpiCommission.includes('5% of completed sales'),
    'overview shows $110 commission earned',
  );
  check(kpiPending.includes('$0'), 'pending commission is $0 after pickup');
  const recentItem = page.locator('.overview-recent__item').first();
  await recentItem.waitFor();
  const recentText = await recentItem.innerText();
  check(
    recentText.includes('FF-10245') &&
      recentText.includes('Natural Oak') &&
      recentText.includes('Picked up') &&
      recentText.includes('$2,200'),
    'overview latest reservations shows the completed FF-10245 sale',
  );

  setStep('Admin - Idempotent pickup confirmation');
  const adminAuth = await apiLogin('admin@floorfinder.demo', DEMO_PASSWORD);
  const retailerAuth = await apiLogin('retailer@floorfinder.demo', DEMO_PASSWORD);
  const repeatConfirm = await fetch(`${API}/retailer/pickups/confirm`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${retailerAuth.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ pickup_code: state.pickupCode }),
  });
  check(repeatConfirm.status === 200, 'repeat pickup confirmation returns 200 (idempotent)');
  const repeatPayload = await repeatConfirm.json();
  check(
    repeatPayload.reservation?.status === 'completed',
    'repeat confirmation still reports the reservation as completed',
  );
  const overviewAfterRepeat = await (
    await fetch(`${API}/admin/overview`, {
      headers: { Authorization: `Bearer ${adminAuth.access_token}` },
    })
  ).json();
  check(
    overviewAfterRepeat.metrics.commission_earned === 110 &&
      overviewAfterRepeat.metrics.completed_sales_total === 2200 &&
      overviewAfterRepeat.metrics.completed_count === 1,
    'commission stays $110 and sales stay $2,200 after repeat confirm',
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.kpi-grid').waitFor();
  check(
    (await kpiText('Commission earned')).includes('$110') &&
      (await page.locator('.overview-recent__item').count()) === 1,
    'admin overview still shows $110 and one referral after reload',
  );

  setStep('Admin - Stores tab');
  await page.locator('.workspace-tabs').getByRole('link', { name: /Stores/ }).click();
  await page.waitForURL(/\/admin\?.*tab=stores/);
  await page.getByRole('heading', { name: 'Stores', exact: true }).waitFor();
  await page.locator('.admin-card-grid').waitFor();
  const storeCards = page.locator('.admin-card-grid .admin-item-card');
  check((await storeCards.count()) >= 6, 'Stores tab lists the store network');
  const storesTabText = await page.locator('.admin-card-grid').innerText();
  check(
    storesTabText.includes('Westside Floors') &&
      storesTabText.includes('Oak & Grain') &&
      storesTabText.includes('Studio Plank'),
    'Stores tab lists the seed stores',
  );
  check(await page.getByRole('button', { name: 'Add store' }).isVisible(), 'Stores tab exposes Add store');
  await screenshot(page, 'desktop-21-admin-stores');

  setStep('Admin - Accounts tab');
  await page.locator('.workspace-tabs').getByRole('link', { name: /Accounts/ }).click();
  await page.waitForURL(/\/admin\?.*tab=accounts/);
  await page.getByRole('heading', { name: 'Retailer and admin accounts' }).waitFor();
  await page.locator('.admin-card-grid').waitFor();
  const accountsTabText = await page.locator('.admin-card-grid').innerText();
  check(
    accountsTabText.includes('retailer@floorfinder.demo') &&
      accountsTabText.includes('admin@floorfinder.demo') &&
      accountsTabText.includes(state.testEmail),
    'Accounts tab lists the demo retailer, admin and the new customer',
  );
  check(
    await page.getByRole('button', { name: 'Create account' }).isVisible(),
    'Accounts tab exposes Create account',
  );
  await screenshot(page, 'desktop-22-admin-accounts');

  setStep('Admin - Ledger and CSV export');
  await page.locator('.workspace-tabs').getByRole('link', { name: /Ledger/ }).click();
  await page.waitForURL(/\/admin\?.*tab=ledger/);
  await page.locator('.referral-table tbody tr').first().waitFor();
  check((await page.locator('.referral-table tbody tr').count()) === 1, 'ledger contains one reservation');
  const ledgerRow = page.locator('.referral-table tbody tr').first();
  const ledgerRowText = await ledgerRow.innerText();
  const ledgerRowLower = ledgerRowText.toLowerCase();
  check(
    ledgerRowText.includes('FF-10245') &&
      ledgerRowText.includes('Natural Oak') &&
      ledgerRowText.includes('Westside Floors') &&
      ledgerRowText.includes('$2,200') &&
      ledgerRowText.includes('$110') &&
      ledgerRowLower.includes('earned') &&
      ledgerRowText.includes('Picked up'),
    'ledger row shows the completed FF-10245 sale and $110 earned commission',
    ledgerRowText.replace(/\s+/g, ' ').slice(0, 200),
  );
  check(
    ledgerRowText.includes(state.testEmail),
    'ledger row includes the customer email',
  );
  check(
    (await ledgerRow.getByRole('link', { name: 'View' }).count()) === 1 &&
      (await ledgerRow.getByRole('button', { name: /Refund/ }).count()) === 0,
    'manual in-store deposit correctly offers no refund action',
  );
  await screenshot(page, 'desktop-23-admin-ledger', { fullPage: true });

  const exportButton = page.locator('button:has-text("Export CSV"):visible').first();
  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  check(
    download.suggestedFilename() === 'floorfinder-reservations.csv',
    'ledger export downloads floorfinder-reservations.csv',
  );
  const downloadPath = await download.path();
  const csvText = readFileSync(downloadPath, 'utf8');
  check(
    csvText.includes('reference,status,payment_status,commission_state') &&
      csvText.includes('FF-10245') &&
      csvText.includes('completed') &&
      csvText.includes('earned') &&
      csvText.includes('2200') &&
      csvText.includes(state.testEmail),
    'exported CSV contains the completed reservation, commission and customer email',
  );
  await waitForToastGone(page);

  // ---------------------------------------------------- platform settings
  setStep('Admin - Platform settings tab and fields');
  const baselinePlatform = await apiGetPlatformSettings(adminAuth.access_token);
  check(
    baselinePlatform.status === 200 && Boolean(baselinePlatform.body),
    'platform administrator can read platform settings via API',
  );
  const initialSettings = baselinePlatform.body;
  state.settingsBaseline = {
    reservationHoldMinutes: initialSettings.values.reservation_hold_minutes,
    loginMaxAttempts: initialSettings.values.login_max_attempts,
    smtpPassword: initialSettings.secrets.smtp_password,
  };
  check(
    initialSettings.values.reservation_hold_minutes === 30 &&
      initialSettings.values.login_max_attempts === 5,
    'platform settings start at the seeded defaults (30 hold minutes, 5 login attempts)',
  );
  check(
    Object.keys(initialSettings.secrets.stripe_secret_key).sort().join(',') ===
      'configured,overridden' &&
      Object.keys(initialSettings.secrets.stripe_webhook_secret).sort().join(',') ===
        'configured,overridden' &&
      Object.keys(initialSettings.secrets.smtp_password).sort().join(',') ===
        'configured,overridden',
    'secret states expose only configured and overridden flags',
  );
  check(
    initialSettings.secrets.stripe_secret_key.configured === false &&
      initialSettings.secrets.stripe_webhook_secret.configured === false &&
      initialSettings.secrets.smtp_password.configured === false,
    'Stripe and SMTP secrets start unset in local development',
  );

  const platformSettingsTab = page
    .locator('.workspace-tabs')
    .getByRole('link', { name: /Platform settings/ });
  await platformSettingsTab.waitFor();
  check(await platformSettingsTab.isVisible(), 'platform admin sees the Platform settings tab');
  await platformSettingsTab.click();
  await page.waitForURL(/\/admin\?.*tab=settings/);
  await page.locator('.platform-settings').waitFor();
  await page.getByRole('heading', { name: 'Platform settings', exact: true }).waitFor();
  await checkNoOverflow(page, 'desktop /admin?tab=settings');

  const platformPanelText = await page.locator('.platform-settings').innerText();
  check(
    [
      'Payments',
      'Reservation holds',
      'Email notifications',
      'Rate limits and logging',
      'Recent setting changes',
    ].every((heading) => platformPanelText.includes(heading)),
    'platform settings renders payments, holds, email, limits and audit headings',
  );
  const settingsFieldIds = [
    'settings-payments-provider',
    'settings-frontend-url',
    'settings-stripe_secret_key',
    'settings-stripe_webhook_secret',
    'settings-hold-minutes',
    'settings-smtp-host',
    'settings-smtp-port',
    'settings-smtp-username',
    'settings-smtp-password',
    'settings-smtp-from',
    'settings-smtp-starttls',
    'settings-login_max_attempts',
    'settings-login_ip_max_attempts',
    'settings-login_window_seconds',
    'settings-register_max_attempts',
    'settings-register_window_seconds',
    'settings-password_reset_max_attempts',
    'settings-password_reset_window_seconds',
    'settings-log-level',
  ];
  const missingSettingsFields = [];
  for (const id of settingsFieldIds) {
    if (!(await page.locator(`#${id}`).isVisible())) missingSettingsFields.push(id);
  }
  check(
    missingSettingsFields.length === 0,
    'platform settings renders every expected field',
    `missing: ${missingSettingsFields.join(', ')}`,
  );
  check(
    (await page.locator('#settings-hold-minutes').inputValue()) ===
      String(initialSettings.values.reservation_hold_minutes) &&
      (await page.locator('#settings-login_max_attempts').inputValue()) ===
        String(initialSettings.values.login_max_attempts) &&
      (await page.locator('#settings-payments-provider').inputValue()) ===
        initialSettings.values.payments_provider &&
      (await page.locator('#settings-frontend-url').inputValue()) ===
        initialSettings.values.frontend_url,
    'settings fields show the current server values',
  );
  for (const key of ['stripe_secret_key', 'stripe_webhook_secret']) {
    const secretState = initialSettings.secrets[key];
    const expectedLabel = !secretState.configured
      ? 'Not set'
      : secretState.overridden
        ? 'Configured in panel'
        : 'Configured by environment';
    check(
      (await secretField(page, key).locator('.secret-state').innerText()).trim() ===
        expectedLabel &&
        (await page.locator(`#settings-${key}`).getAttribute('type')) === 'password' &&
        (await page.locator(`#settings-${key}`).inputValue()) === '',
      `${key} shows its configured state without exposing a value`,
    );
  }
  const initialHistory = await page.locator('.settings-history').innerText();
  check(
    initialSettings.history.length === 0
      ? initialHistory.includes('No platform setting changes recorded yet.')
      : (await page.locator('.settings-history__item').count()) > 0,
    'audit history section renders its initial state',
  );

  setStep('Admin - Platform settings update and audit history');
  await fillStable(page, page.locator('#settings-hold-minutes'), '45');
  await fillStable(page, page.locator('#settings-login_max_attempts'), '7');
  const savePlatformButton = page.getByRole('button', { name: 'Save platform settings' });
  check(!(await savePlatformButton.isDisabled()), 'Save platform settings enables after edits');
  const [settingsSaveResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/platform-settings') &&
        response.request().method() === 'PATCH',
    ),
    savePlatformButton.click(),
  ]);
  const settingsSaveBody = await settingsSaveResponse.json();
  check(settingsSaveResponse.status() === 200, 'saving platform settings returns 200');
  await page
    .getByText('Platform settings saved. New requests use them immediately.')
    .waitFor();
  check(true, 'platform settings save shows the success toast');
  check(
    settingsSaveBody.values.reservation_hold_minutes === 45 &&
      settingsSaveBody.values.login_max_attempts === 7,
    'saved values are 45 hold minutes and 7 login attempts',
  );
  check(
    settingsSaveBody.overridden_keys.includes('reservation_hold_minutes') &&
      settingsSaveBody.overridden_keys.includes('login_max_attempts'),
    'changed keys are reported as overridden',
  );
  check(
    (await page.locator('#settings-hold-minutes').inputValue()) === '45' &&
      (await page.locator('#settings-login_max_attempts').inputValue()) === '7',
    'form shows the saved hold and login values',
  );
  check(
    (await fieldWrapper(page, 'settings-login_max_attempts')
      .locator('.override-tag')
      .innerText()
    )
      .toLowerCase()
      .includes('saved in panel'),
    'login attempts field shows the Saved in panel override tag',
  );
  const historyAfterUpdate = await page.locator('.settings-history').innerText();
  const historyAfterUpdateLower = historyAfterUpdate.toLowerCase();
  check(
    historyAfterUpdateLower.includes('reservation_hold_minutes') &&
      historyAfterUpdateLower.includes('login_max_attempts') &&
      historyAfterUpdateLower.includes('updated') &&
      historyAfterUpdate.includes('admin@floorfinder.demo'),
    'audit history records both updated keys and the acting admin',
  );
  const settingsAfterUpdate = await apiGetPlatformSettings(adminAuth.access_token);
  check(
    settingsAfterUpdate.status === 200 &&
      settingsAfterUpdate.body.values.reservation_hold_minutes === 45 &&
      settingsAfterUpdate.body.values.login_max_attempts === 7,
    'API GET reflects the new 45 hold minutes and 7 login attempts',
  );
  await waitForToastGone(page);

  setStep('Admin - Platform settings write-only secrets');
  const smtpSecretField = secretField(page, 'smtp-password');
  await fillStable(page, page.locator('#settings-smtp-password'), DUMMY_SMTP_SECRET);
  const [secretSaveResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/platform-settings') &&
        response.request().method() === 'PATCH',
    ),
    page.getByRole('button', { name: 'Save platform settings' }).click(),
  ]);
  const secretSaveText = await secretSaveResponse.text();
  const secretSaveBody = JSON.parse(secretSaveText);
  check(secretSaveResponse.status() === 200, 'saving the SMTP secret returns 200');
  check(
    secretSaveBody.secrets.smtp_password.configured === true &&
      secretSaveBody.secrets.smtp_password.overridden === true,
    'SMTP password is reported configured and overridden',
  );
  check(!secretSaveText.includes(DUMMY_SMTP_SECRET), 'PATCH response never contains the secret value');
  await page
    .getByText('Platform settings saved. New requests use them immediately.')
    .waitFor();
  const domAfterSecretSave = await page.content();
  const textAfterSecretSave = await page.locator('body').innerText();
  check(
    !domAfterSecretSave.includes(DUMMY_SMTP_SECRET) &&
      !textAfterSecretSave.includes(DUMMY_SMTP_SECRET),
    'saved secret is absent from the page DOM and rendered text',
  );
  check(
    (await page.locator('#settings-smtp-password').inputValue()) === '',
    'SMTP secret input clears after saving',
  );
  check(
    (await smtpSecretField.locator('.secret-state').innerText()).includes('Configured in panel'),
    'SMTP password field shows Configured in panel',
  );
  const settingsAfterSecret = await apiGetPlatformSettings(adminAuth.access_token);
  check(
    settingsAfterSecret.status === 200 &&
      !settingsAfterSecret.text.includes(DUMMY_SMTP_SECRET) &&
      settingsAfterSecret.body.secrets.smtp_password.configured === true &&
      settingsAfterSecret.body.secrets.smtp_password.overridden === true &&
      settingsAfterSecret.body.overridden_keys.includes('smtp_password'),
    'API GET reports smtp_password configured and overridden without returning the value',
  );
  check(
    Object.keys(settingsAfterSecret.body.secrets.smtp_password).sort().join(',') ===
      'configured,overridden',
    'smtp_password secret state exposes only configured and overridden flags',
  );
  const historyAfterSecret = await page.locator('.settings-history').innerText();
  check(
    historyAfterSecret.toLowerCase().includes('smtp_password') &&
      !historyAfterSecret.includes(DUMMY_SMTP_SECRET),
    'audit history records smtp_password without the secret value',
  );
  await waitForToastGone(page);
  await screenshot(page, 'desktop-27-platform-settings', { fullPage: true });

  const clearSmtpButton = smtpSecretField.getByRole('button', { name: /Clear stored override/ });
  check(await clearSmtpButton.isVisible(), 'SMTP password exposes Clear stored override');
  const [secretClearResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/platform-settings') &&
        response.request().method() === 'PATCH',
    ),
    clearSmtpButton.click(),
  ]);
  const secretClearBody = await secretClearResponse.json();
  check(secretClearResponse.status() === 200, 'clearing the SMTP secret override returns 200');
  await page
    .getByText('SMTP password stored override cleared. The environment value applies again.')
    .waitFor();
  check(true, 'clearing the SMTP secret shows the cleared toast');
  check(
    secretClearBody.secrets.smtp_password.configured ===
      initialSettings.secrets.smtp_password.configured &&
      secretClearBody.secrets.smtp_password.overridden === false &&
      !secretClearBody.overridden_keys.includes('smtp_password'),
    'clearing the SMTP secret restores the environment state',
  );
  check(
    (await smtpSecretField.locator('.secret-state').innerText()).trim() ===
      (initialSettings.secrets.smtp_password.configured
        ? 'Configured by environment'
        : 'Not set') &&
      (await smtpSecretField
        .getByRole('button', { name: /Clear stored override/ })
        .count()) === 0 &&
      (await page.locator('#settings-smtp-password').inputValue()) === '',
    'SMTP secret field returns to its environment state with no stored override',
  );
  const historyAfterClear = await page.locator('.settings-history').innerText();
  check(
    historyAfterClear.toLowerCase().includes('smtp_password') &&
      historyAfterClear.toLowerCase().includes('cleared') &&
      !historyAfterClear.includes(DUMMY_SMTP_SECRET),
    'audit history records the smtp_password clear without the secret value',
  );
  await waitForToastGone(page);

  setStep('Admin - Platform settings restore values');
  await fillStable(
    page,
    page.locator('#settings-hold-minutes'),
    String(state.settingsBaseline.reservationHoldMinutes),
  );
  await fillStable(
    page,
    page.locator('#settings-login_max_attempts'),
    String(state.settingsBaseline.loginMaxAttempts),
  );
  const restorePlatformButton = page.getByRole('button', { name: 'Save platform settings' });
  const [restoreResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/platform-settings') &&
        response.request().method() === 'PATCH',
    ),
    restorePlatformButton.click(),
  ]);
  check(restoreResponse.status() === 200, 'restoring platform values returns 200');
  await page
    .getByText('Platform settings saved. New requests use them immediately.')
    .waitFor();
  const restoredBody = await restoreResponse.json();
  check(
    restoredBody.values.reservation_hold_minutes ===
      state.settingsBaseline.reservationHoldMinutes &&
      restoredBody.values.login_max_attempts === state.settingsBaseline.loginMaxAttempts,
    'hold minutes and login attempts are restored to their original values',
  );
  const settingsAfterRestore = await apiGetPlatformSettings(adminAuth.access_token);
  check(
    settingsAfterRestore.body.values.reservation_hold_minutes === 30 &&
      settingsAfterRestore.body.values.login_max_attempts === 5 &&
      settingsAfterRestore.body.secrets.smtp_password.configured === false &&
      settingsAfterRestore.body.secrets.smtp_password.overridden === false,
    'API GET confirms restored values and cleared SMTP secret',
  );
  const historyAfterRestore = await page.locator('.settings-history').innerText();
  const restoreHistoryLower = historyAfterRestore.toLowerCase();
  check(
    (restoreHistoryLower.match(/reservation_hold_minutes/g) ?? []).length >= 2 &&
      (restoreHistoryLower.match(/login_max_attempts/g) ?? []).length >= 2 &&
      restoreHistoryLower.includes('cleared') &&
      restoreHistoryLower.includes('updated'),
    'audit history has update and clear entries for the validation changes',
  );
  await waitForToastGone(page);

  setStep('Admin - Platform settings non-platform admin restrictions');
  const createAdminResponse = await fetch(`${API}/admin/users`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminAuth.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: state.testAdminEmail,
      full_name: 'Walkthrough Admin',
      password: state.testAdminPassword,
      role: 'admin',
    }),
  });
  const createdAdmin = await createAdminResponse.json();
  state.testAdminId = createdAdmin.id ?? null;
  check(
    (createAdminResponse.status === 200 || createAdminResponse.status === 201) &&
      createdAdmin.role === 'admin' &&
      createdAdmin.is_platform_admin === false,
    'test admin account is created without platform administrator access',
  );
  const testAdminAuth = await apiLogin(state.testAdminEmail, state.testAdminPassword);
  const nonPlatformGet = await apiGetPlatformSettings(testAdminAuth.access_token);
  check(
    nonPlatformGet.status === 403 &&
      nonPlatformGet.body?.detail === 'Platform administrator access is required.',
    'non-platform admin receives 403 when reading platform settings',
  );
  const nonPlatformPatch = await apiPatchPlatformSettings(testAdminAuth.access_token, {
    reservation_hold_minutes: 60,
  });
  check(
    nonPlatformPatch.status === 403 &&
      nonPlatformPatch.body?.detail === 'Platform administrator access is required.',
    'non-platform admin receives 403 when updating platform settings',
  );
  const verifyUnchanged = await apiGetPlatformSettings(adminAuth.access_token);
  check(
    verifyUnchanged.body.values.reservation_hold_minutes === 30,
    'blocked non-platform update did not change platform settings',
  );

  await signOutViaHeader(page);
  await page.goto(`${WEB_URL}/login?next=${encodeURIComponent('/admin?tab=settings')}`, {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
  await fillLogin(page, state.testAdminEmail, state.testAdminPassword);
  await page.waitForURL((url) => url.pathname === '/admin');
  await page.locator('.kpi-grid').waitFor();
  await waitForToastGone(page);
  const nonPlatformTabs = await page.locator('.workspace-tabs .workspace-tab').allInnerTexts();
  check(
    !nonPlatformTabs.some((label) => label.toLowerCase().includes('platform settings')),
    'non-platform admin does not see the Platform settings tab',
  );
  check(
    (await page.locator('.platform-settings').count()) === 0 &&
      (await page.locator('.kpi-grid').isVisible()) &&
      (await page.locator('.workspace-tab.is-active').innerText()).trim() === 'Overview',
    'non-platform admin visiting ?tab=settings falls back to the overview',
  );
  await signOutViaHeader(page);

  // -------------------------------------------------------- forgot / reset
  setStep('Password help - Forgot password and reset pages');
  await ensureSignedOut(page);
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
  await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await page.waitForURL(/\/forgot-password/);
  await page.locator('h1', { hasText: 'Forgot your password?' }).waitFor();
  await fillStable(page, page.locator('#forgot-email'), 'shopper@floorfinder.demo');
  const [forgotResponse] = await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/auth/forgot-password')),
    page.getByRole('button', { name: 'Send reset link' }).click(),
  ]);
  await page.locator('.success-panel').waitFor();
  const forgotBody = await forgotResponse.json();
  check(
    forgotResponse.status() === 202 &&
      forgotBody.detail ===
        'If an account exists for that email, a password reset link has been sent.',
    'forgot-password returns the generic 202 response',
  );
  const forgotText = await page.locator('.auth-card').innerText();
  check(
    forgotText.includes('Check your email.') &&
      forgotText.includes('If an account exists for that email, we sent a reset link.') &&
      !/token=|reset-password\?/i.test(forgotText),
    'forgot-password confirmation reveals no token or reset link',
  );
  await screenshot(page, 'desktop-24-forgot-password');

  await page.getByRole('button', { name: 'Use a different email' }).click();
  await fillStable(page, page.locator('#forgot-email'), `nobody.${state.stamp.toLowerCase()}@example.com`);
  const [forgotUnknownResponse] = await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/auth/forgot-password')),
    page.getByRole('button', { name: 'Send reset link' }).click(),
  ]);
  await page.locator('.success-panel').waitFor();
  const forgotUnknownBody = await forgotUnknownResponse.json();
  check(
    forgotUnknownResponse.status() === 202 && forgotUnknownBody.detail === forgotBody.detail,
    'unknown email receives the same generic response',
  );

  await page.getByRole('button', { name: 'Use a different email' }).click();
  await fillStable(page, page.locator('#forgot-email'), 'not-an-email');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await page.locator('#forgot-email-error').waitFor();
  check(
    (await page.locator('#forgot-email-error').innerText()).includes(
      'Enter the email address for your account.',
    ),
    'forgot-password validates the email field',
  );

  await page.goto(`${WEB_URL}/reset-password`, { waitUntil: 'domcontentloaded' });
  await page.locator('.state-card--error').waitFor();
  check(
    (await page.locator('.state-card--error').innerText()).includes(
      'That reset link is invalid or has expired.',
    ),
    'reset-password without a token shows the invalid link state',
  );
  await screenshot(page, 'desktop-25-reset-password-missing-token');

  await page.goto(`${WEB_URL}/reset-password?token=not-a-real-token`, { waitUntil: 'domcontentloaded' });
  await page.locator('#reset-password').waitFor();
  await fillStable(page, page.locator('#reset-password'), 'NewWalkthrough!Pass2026');
  await fillStable(page, page.locator('#reset-confirm-password'), 'NewWalkthrough!Pass2026');
  await withExpectedHttp(
    page,
    { status: 400, urlPart: '/api/auth/reset-password', label: 'invalid reset token' },
    async () => {
      await page.getByRole('button', { name: 'Save new password' }).click();
      await page.locator('.state-card--error').waitFor();
    },
  );
  check(
    (await page.locator('.state-card--error').innerText()).includes(
      'That reset link is invalid or has expired.',
    ),
    'reset-password rejects an invalid token with the safe error state',
  );
  await screenshot(page, 'desktop-26-reset-password-token-error');
}

async function runDemoModePass(browser, startedProcesses) {
  setStep('Demo mode - Demo chrome and guidance');
  if (await isPortOpen(DEMO_WEB_PORT)) {
    throw new Error(`Port ${DEMO_WEB_PORT} is already in use; cannot start the demo-mode web server.`);
  }
  const viteBin = path.join(ROOT, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(viteBin)) {
    throw new Error('Frontend dependencies are missing. Run npm install in frontend first.');
  }
  const demoWeb = startProcess(
    'web-demo',
    process.execPath,
    [
      viteBin,
      '--host',
      '127.0.0.1',
      '--port',
      String(DEMO_WEB_PORT),
      '--strictPort',
      '--bypass-lock',
    ],
    path.join(ROOT, 'frontend'),
    { VITE_DEMO_MODE: 'true' },
  );
  startedProcesses.push(demoWeb);
  log(`  launched demo-mode Vite process ${demoWeb.child.pid}`);
  await waitForHttp(DEMO_WEB_URL);

  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  currentPage = page;
  attachErrorCollection(page);
  try {
    await page.goto(`${DEMO_WEB_URL}/`, { waitUntil: 'domcontentloaded' });
    await waitForPageIdle(page);
    await page.locator('#hero-title').waitFor();
    await page.locator('nav[aria-label="Demo role switcher"]').waitFor();
    check(
      await page.locator('nav[aria-label="Demo role switcher"]').isVisible(),
      'demo mode shows the role switcher',
    );
    check(
      await page.getByRole('button', { name: 'Open demo guide' }).isVisible(),
      'demo mode shows the demo guide button',
    );
    check(
      (await page.locator('.site-footer').innerText()).includes(
        'Prototype demo · Sample stores · No real payments',
      ),
      'demo mode footer labels the prototype data',
    );
    await screenshot(page, 'desktop-demo-01-home-chrome');

    await page.getByRole('button', { name: 'Open demo guide' }).click();
    const guide = page.locator('dialog[open]');
    await guide.waitFor();
    const guideText = await guide.innerText();
    check(
      guideText.includes('Five screens. One sample order.') &&
        guideText.includes('Demo reset is available when signed in as Admin.'),
      'demo guide opens and restricts reset for guests',
    );
    await screenshot(page, 'desktop-demo-02-guide');
    await guide.getByRole('button', { name: 'Close dialog' }).click();
    await guide.waitFor({ state: 'detached' });

    await page.goto(`${DEMO_WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
    check((await page.locator('.demo-account').count()) === 3, 'demo login shows three demo role cards');
    await screenshot(page, 'desktop-demo-03-login');
    await page.getByRole('button', { name: 'Use admin demo email' }).click();
    check(
      (await page.locator('#auth-email').inputValue()) === 'admin@floorfinder.demo',
      'demo role card fills the admin email',
    );
    await fillStable(page, page.locator('#auth-password'), DEMO_PASSWORD);
    await page.locator('form.auth-form button[type=submit]').click();
    await page.waitForURL((url) => url.pathname === '/admin');
    await page.locator('.kpi-grid').waitFor();
    await waitForToastGone(page);
    await page.getByRole('button', { name: 'Open demo guide' }).click();
    const adminGuide = page.locator('dialog[open]');
    await adminGuide.waitFor();
    check(
      await adminGuide.getByRole('button', { name: /Reset demo/ }).isVisible(),
      'demo mode signed-in admin sees the Reset demo control',
    );
    await screenshot(page, 'desktop-demo-04-admin-guide');
    await adminGuide.getByRole('button', { name: 'Close dialog' }).click();
    await adminGuide.waitFor({ state: 'detached' });
    await signOutViaHeader(page);
    await waitForToastGone(page);
  } finally {
    await context.close();
    const stopped = await stopProcess(demoWeb, DEMO_WEB_PORT);
    log(stopped ? '  stopped demo-mode Vite server' : `  WARNING: demo-mode Vite server still listening on ${DEMO_WEB_PORT}`);
    const index = startedProcesses.indexOf(demoWeb);
    if (index >= 0) startedProcesses.splice(index, 1);
  }
}

const GUEST_MOBILE_ROUTES = [
  '/',
  '/offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10',
  '/offers/2?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10',
  '/stores',
  '/stores/westside-mississauga',
  '/how-it-works',
  '/for-stores',
  '/faq',
  '/contact',
  '/terms',
  '/privacy',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
];

const CUSTOMER_MOBILE_ROUTES = [
  '/',
  '/offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10',
  '/offers/2?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10',
  '/account',
  '/account/reservations',
  '/reservation/FF-10245',
];

const RETAILER_MOBILE_ROUTES = ['/retailer', '/retailer?tab=catalogue', '/retailer?tab=store', '/account'];

const ADMIN_MOBILE_ROUTES = [
  '/admin',
  '/admin?tab=stores',
  '/admin?tab=accounts',
  '/admin?tab=ledger',
  '/admin?tab=settings',
  '/account',
  '/stores',
];

async function runMobileOverflowSet(page, routes, baseLabel, tapRoutes = []) {
  const tapSet = new Set(tapRoutes);
  for (const route of routes) {
    await visitMobileRoute(page, route, baseLabel, { tap: tapSet.has(route) });
  }
}

async function runMobilePass(browser, state) {
  setStep('Mobile - 390px guest home, drawer and sticky offer action');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
  });
  const page = await context.newPage();
  currentPage = page;
  attachErrorCollection(page);
  await page.goto(`${WEB_URL}/`, { waitUntil: 'domcontentloaded' });
  await waitForPageIdle(page);
    await page.locator('#hero-title').waitFor();
    await waitForImages(page);
    await screenshot(page, 'mobile-390-01-home');
    await checkNoOverflow(page, 'mobile 390 /');
    await checkTapTargets(page, 'mobile 390 /');

    const menuButton = page.getByRole('button', { name: 'Open menu' });
    await menuButton.click();
    const drawer = page.locator('#mobile-menu [role="dialog"]');
    await drawer.waitFor();
    check((await menuButton.getAttribute('aria-expanded')) === 'true', 'mobile menu button reports expanded');
    const drawerText = await drawer.innerText();
    check(
      ['Search', 'Stores', 'How it works', 'For stores', 'Sign in', 'Create account', 'FAQ', 'Contact', 'Terms', 'Privacy'].every(
        (label) => drawerText.includes(label),
      ),
      'mobile drawer lists navigation, auth and policy links',
    );
    await screenshot(page, 'mobile-390-02-drawer');
    await checkTapTargets(page, 'mobile 390 open drawer');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'detached' });
    check((await menuButton.getAttribute('aria-expanded')) === 'false', 'Escape closes the mobile drawer');
    const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    check(focusedLabel === 'Open menu', 'focus returns to the menu button after the drawer closes');

    setStep('Mobile - 390px guest routes, offer detail and sticky bar');
    await visitMobileRoute(page, '/offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10', 'mobile 390', { tap: true });
    await waitForImages(page);
    await screenshot(page, 'mobile-390-03-offers');
    await visitMobileRoute(page, '/offers/2?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10', 'mobile 390');
    await page
      .locator('.sticky-bar .btn')
      .filter({ hasText: 'Sign in to reserve $127.88' })
      .waitFor();
    await waitForImages(page);
    const guestSticky = page.locator('.sticky-bar');
    check(await guestSticky.isVisible(), 'offer detail shows the sticky mobile action bar');
    const guestStickyBox = await guestSticky.boundingBox();
    check(
      Boolean(guestStickyBox) &&
        guestStickyBox.y + guestStickyBox.height <= 845 &&
        guestStickyBox.height >= 44,
      'guest sticky action bar is pinned inside the viewport',
    );
    const guestStickyButton = guestSticky.locator('.btn');
    check(
      (await guestStickyButton.innerText()).includes('Sign in to reserve $127.88'),
      'guest sticky action prompts sign in with the deposit',
    );
    const guestStickyButtonBox = await guestStickyButton.boundingBox();
    check(
      Boolean(guestStickyButtonBox) && guestStickyButtonBox.height >= 43.5,
      'guest sticky primary button meets the 44px tap-target minimum',
    );
    await screenshot(page, 'mobile-390-04-offer-detail-sticky');
    await checkTapTargets(page, 'mobile 390 offer detail');

    for (const route of GUEST_MOBILE_ROUTES) {
      if (route === '/' || route.startsWith('/offers')) continue;
      await visitMobileRoute(page, route, 'mobile 390', {
        tap: ['/stores', '/stores/westside-mississauga', '/login', '/register'].includes(route),
      });
    }
    await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
    await screenshot(page, 'mobile-390-05-login');
    await page.goto(`${WEB_URL}/register`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1', { hasText: 'Start reserving local floors.' }).waitFor();
    await checkNoOverflow(page, 'mobile 390 /register');
    await checkTapTargets(page, 'mobile 390 /register');

    setStep('Mobile - 360px guest routes');
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${WEB_URL}/`, { waitUntil: 'domcontentloaded' });
    await waitForPageIdle(page);
    await page.locator('#hero-title').waitFor();
    await waitForImages(page);
    await screenshot(page, 'mobile-360-01-home');
    await checkNoOverflow(page, 'mobile 360 /');
    await checkTapTargets(page, 'mobile 360 /');
    for (const route of GUEST_MOBILE_ROUTES) {
      if (route === '/') continue;
      await visitMobileRoute(page, route, 'mobile 360', {
        tap: [
          '/offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10',
          '/offers/2?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10',
          '/login',
        ].includes(route),
      });
    }
    await page.setViewportSize({ width: 390, height: 844 });

    setStep('Mobile - Customer login, reservations and pickup pass');
    await page.goto(`${WEB_URL}/login?next=/account/reservations`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
    await fillLogin(page, state.testEmail, state.testPassword);
    await page.waitForURL((url) => url.pathname === '/account/reservations');
    await page.locator('.reservation-card').first().waitFor();
    await waitForImages(page);
    await waitForToastGone(page);
    await screenshot(page, 'mobile-390-06-my-reservations', { fullPage: true });
    await checkNoOverflow(page, 'mobile 390 /account/reservations');
    await checkTapTargets(page, 'mobile 390 /account/reservations');
    const bottomNav = page.locator('nav[aria-label="Customer navigation"]');
    check(await bottomNav.isVisible(), 'customer mobile bottom navigation is visible');
    const bottomLinks = await bottomNav.locator('a').allInnerTexts();
    check(
      bottomLinks.map((label) => label.trim()).join('|') === 'Search|Stores|Reservations|Account',
      'bottom navigation shows Search, Stores, Reservations and Account',
    );
    check(
      (await page.locator('.reservation-card').first().innerText()).includes('FF-10245'),
      'mobile My reservations lists FF-10245',
    );
    await page.locator('.reservation-card').first().getByRole('link', { name: /View details/ }).click();
    await page.waitForURL(/\/reservation\/FF-10245/);
    await page.locator('.pickup-pass').waitFor();
    await waitForImages(page);
    await waitForToastGone(page);
    await screenshot(page, 'mobile-390-07-reservation', { fullPage: true });
    await checkNoOverflow(page, 'mobile 390 /reservation/FF-10245');
    await checkTapTargets(page, 'mobile 390 /reservation/FF-10245');
    check(
      (await page.locator('.pickup-code').innerText()).replace(/[^A-Za-z0-9]/g, '') ===
        state.pickupCode,
      'completed reservation still shows the customer pickup code',
    );
    const reservationSticky = page.locator('.sticky-bar');
    check(await reservationSticky.isVisible(), 'reservation shows a sticky mobile action bar');
    const reservationStickyButton = reservationSticky.locator('.btn');
    check(
      (await reservationStickyButton.innerText()).includes('Get directions'),
      'completed reservation sticky action offers directions',
    );
    const reservationStickyBox = await reservationStickyButton.boundingBox();
    check(
      Boolean(reservationStickyBox) && reservationStickyBox.height >= 43.5,
      'reservation sticky primary action meets the 44px tap-target minimum',
    );
    await page.goto(`${WEB_URL}/account`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1', { hasText: 'Account settings' }).waitFor();
    await checkNoOverflow(page, 'mobile 390 /account');
    await checkTapTargets(page, 'mobile 390 /account');

    await page.setViewportSize({ width: 360, height: 800 });
    await runMobileOverflowSet(page, CUSTOMER_MOBILE_ROUTES, 'mobile 360', [
      '/account/reservations',
      '/reservation/FF-10245',
    ]);
    await page.goto(`${WEB_URL}/reservation/FF-10245`, { waitUntil: 'domcontentloaded' });
    await page.locator('.pickup-pass').waitFor();
    await waitForImages(page);
    await screenshot(page, 'mobile-360-02-reservation');
    await page.setViewportSize({ width: 390, height: 844 });

    setStep('Mobile - Retailer workspace at 390px and 360px');
    await signOutViaHeader(page);
    await page.goto(`${WEB_URL}/login?next=/retailer`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
    await fillLogin(page, 'retailer@floorfinder.demo', DEMO_PASSWORD);
    await page.waitForURL((url) => url.pathname === '/retailer');
    await page.locator('.pickup-entry-card').waitFor();
    await waitForImages(page);
    await waitForToastGone(page);
    await screenshot(page, 'mobile-390-08-retailer-pickups', { fullPage: true });
    await checkNoOverflow(page, 'mobile 390 /retailer');
    await checkTapTargets(page, 'mobile 390 /retailer');
    await page.goto(`${WEB_URL}/retailer?tab=catalogue`, { waitUntil: 'domcontentloaded' });
    await page.locator('.lot-card').first().waitFor();
    await waitForImages(page);
    await screenshot(page, 'mobile-390-09-retailer-catalogue', { fullPage: true });
    await checkNoOverflow(page, 'mobile 390 /retailer?tab=catalogue');
    await checkTapTargets(page, 'mobile 390 /retailer?tab=catalogue');
    await visitMobileRoute(page, '/retailer?tab=store', 'mobile 390', { tap: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await runMobileOverflowSet(page, RETAILER_MOBILE_ROUTES, 'mobile 360', [
      '/retailer',
      '/retailer?tab=catalogue',
    ]);
    await page.setViewportSize({ width: 390, height: 844 });

    setStep('Mobile - Admin workspace at 390px and 360px');
    await signOutViaHeader(page);
    await page.goto(`${WEB_URL}/login?next=/admin`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
    await fillLogin(page, 'admin@floorfinder.demo', DEMO_PASSWORD);
    await page.waitForURL((url) => url.pathname === '/admin');
    await page.locator('.kpi-grid').waitFor();
    await waitForToastGone(page);
    await screenshot(page, 'mobile-390-10-admin-overview', { fullPage: true });
    await checkNoOverflow(page, 'mobile 390 /admin');
    await checkTapTargets(page, 'mobile 390 /admin');
    for (const route of ['/admin?tab=stores', '/admin?tab=accounts', '/admin?tab=ledger', '/account', '/stores']) {
      await visitMobileRoute(page, route, 'mobile 390', { tap: route === '/admin?tab=ledger' });
    }
    await page.goto(`${WEB_URL}/admin?tab=ledger`, { waitUntil: 'domcontentloaded' });
    await page.locator('.ledger-card').first().waitFor();
    await waitForToastGone(page);
    await screenshot(page, 'mobile-390-11-admin-ledger', { fullPage: true });
    check(
      (await page.locator('.ledger-card').first().innerText()).includes('FF-10245'),
      'mobile ledger card shows FF-10245',
    );
    check(
      await page.locator('button.ledger-export-mobile').isVisible(),
      'mobile ledger exposes Export CSV',
    );
    await visitMobileRoute(page, '/admin?tab=settings', 'mobile 390', { tap: true });
    await page.locator('.platform-settings').waitFor();
    await waitForToastGone(page);
    await screenshot(page, 'mobile-390-12-platform-settings', { fullPage: true });
    check(
      (await page.locator('.platform-settings').innerText()).includes('Recent setting changes'),
      'mobile platform settings panel renders for the platform admin',
    );
    await page.setViewportSize({ width: 360, height: 800 });
    await runMobileOverflowSet(page, ADMIN_MOBILE_ROUTES, 'mobile 360', [
      '/admin',
      '/admin?tab=ledger',
      '/admin?tab=settings',
    ]);
    await page.setViewportSize({ width: 390, height: 844 });
    await signOutViaHeader(page);
  await context.close();
}

async function runCleanupAndFinalReset(state) {
  setStep('Cleanup - Admin demo reset and clean data verification');
  const deactivated = await cleanupTestLotsViaApi();
  check(
    deactivated === 0,
    `test lots were already deactivated before cleanup (${deactivated} extra deactivated)`,
  );
  check(await resetDemoViaApi(), 'admin-only API demo reset restores the seeded demo state');

  const searchAfter = await apiSearch({
    city: 'Mississauga',
    flooring_type: 'Engineered hardwood',
    area_sqft: 500,
    waste_percent: 10,
    sort: 'price',
  });
  const naturalAfter = searchAfter.offers.find((offer) => offer.name === 'Natural Oak');
  check(
    naturalAfter?.on_hand_boxes === 30 &&
      naturalAfter?.held_boxes === 0 &&
      naturalAfter?.available_boxes === 30,
    'demo reset restores Natural Oak to 30 on hand / 0 held / 30 available',
  );
  const vinylAfter = await apiSearch({
    city: 'Mississauga',
    flooring_type: 'Vinyl plank',
    area_sqft: 500,
    waste_percent: 10,
  });
  const coastalAfter = vinylAfter.offers.find((offer) => offer.name === 'Coastal Oak');
  check(
    coastalAfter?.on_hand_boxes === 60 && coastalAfter?.available_boxes === 60,
    'demo reset restores Coastal Oak to 60 available boxes',
  );
  const lamAfter = await apiSearch({
    city: 'Mississauga',
    flooring_type: 'Laminate',
    area_sqft: 100,
    waste_percent: 10,
  });
  check(
    !lamAfter.offers.some((offer) => offer.name.startsWith('E2E')),
    'no active E2E test lot appears in shopper search after cleanup',
  );

  const adminAuthFinal = await apiLogin('admin@floorfinder.demo', DEMO_PASSWORD);
  const overviewAfterReset = await (
    await fetch(`${API}/admin/overview`, {
      headers: { Authorization: `Bearer ${adminAuthFinal.access_token}` },
    })
  ).json();
  check(
    overviewAfterReset.metrics.total_reservations === 0 &&
      overviewAfterReset.metrics.commission_earned === 0 &&
      overviewAfterReset.metrics.completed_sales_total === 0,
    'demo reset clears reservations, sales and commission',
  );

  const retailerAuthFinal = await apiLogin('retailer@floorfinder.demo', DEMO_PASSWORD);
  const inventoryFinal = await (
    await fetch(`${API}/retailer/locations/1/inventory`, {
      headers: { Authorization: `Bearer ${retailerAuthFinal.access_token}` },
    })
  ).json();
  const e2eLots = (inventoryFinal.lots ?? []).filter(
    (lot) => /^E2E\s/.test(lot.name ?? '') || /^E2E/.test(lot.sku ?? ''),
  );
  check(
    e2eLots.length >= 2 && e2eLots.every((lot) => lot.is_active === false),
    'walkthrough test lots exist only as inactive catalogue entries',
  );

  const platformFinal = await apiGetPlatformSettings(adminAuthFinal.access_token);
  check(
    platformFinal.status === 200 &&
      platformFinal.body.values.reservation_hold_minutes === 30 &&
      platformFinal.body.values.login_max_attempts === 5 &&
      platformFinal.body.secrets.smtp_password.configured === false &&
      platformFinal.body.secrets.smtp_password.overridden === false &&
      !platformFinal.body.overridden_keys.includes('smtp_password'),
    'platform settings values are restored to the seeded defaults and the SMTP secret override is cleared',
  );
  check(
    ['reservation_hold_minutes', 'login_max_attempts', 'smtp_password'].every((key) =>
      platformFinal.body.history.some((item) => item.key === key),
    ),
    'platform settings audit history keeps entries for the validation changes',
  );

  if (state?.testAdminId) {
    const deactivateResponse = await fetch(`${API}/admin/users/${state.testAdminId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAuthFinal.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ is_active: false }),
    });
    const deactivatedAdmin = await deactivateResponse.json();
    check(
      deactivateResponse.status === 200 &&
        deactivatedAdmin.is_active === false &&
        deactivatedAdmin.is_platform_admin === false,
      'non-platform validation admin account is suspended after the test',
    );
  } else {
    check(false, 'test admin account id was captured during the platform settings run');
  }
}

function writeReport({ status, error, durationMs, serverModes }) {
  const passed = checks.filter((item) => item.passed).length;
  const failed = checks.filter((item) => !item.passed).length;
  const expectedSummary = Object.entries(
    expectedNetworkFailures.reduce((accumulator, item) => {
      accumulator[item] = (accumulator[item] ?? 0) + 1;
      return accumulator;
    }, {}),
  ).map(([label, count]) => ({ label, count }));

  const report = {
    generatedAt: new Date().toISOString(),
    startedAt: startedAt.toISOString(),
    durationMs,
    status,
    error: error ?? null,
    command: 'cd e2e; npm run walkthrough',
    webUrl: WEB_URL,
    demoWebUrl: DEMO_WEB_URL,
    apiOrigin: API_ORIGIN,
    browser: browserVersion,
    serverModes,
    flow: {
      productionUi: 'VITE_DEMO_MODE=false',
      demoModePass: 'VITE_DEMO_MODE=true',
      mobileWidths: [390, 360],
      paymentsProvider: 'manual',
      environment: 'development',
    },
    totals: { checks: checks.length, passed, failed },
    checks,
    screenshots,
    browserErrors,
    expectedNetworkFailures: expectedSummary,
    redaction: 'No passwords, access tokens, refresh cookies or connection strings included.',
  };
  writeFileSync(
    path.join(ARTIFACT_DIR, 'e2e-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  );

  const lines = [
    '# FloorFinder Playwright walkthrough report (production flows)',
    '',
    `- **Generated:** ${report.generatedAt}`,
    `- **Status:** ${status === 'passed' ? 'PASSED' : 'FAILED'}`,
    `- **Duration:** ${(durationMs / 1000).toFixed(1)} s`,
    `- **Browser:** ${browserVersion}`,
    `- **Frontend:** ${WEB_URL} (production UI, VITE_DEMO_MODE=false)`,
    `- **Demo-mode pass:** ${DEMO_WEB_URL} (VITE_DEMO_MODE=true)`,
    `- **API:** ${API_ORIGIN} (ENVIRONMENT=development, PAYMENTS_PROVIDER=manual)`,
    `- **Servers:** API ${serverModes.api}, web ${serverModes.web}`,
    `- **Checks:** ${passed}/${checks.length} passed`,
    `- **Command:** \`cd e2e; npm run walkthrough\``,
    '',
    'Redaction check: No secrets included. Reports contain URLs, outcomes and counts only. Demo emails appear in checks; passwords, access tokens, refresh cookie values and database credentials are never written.',
    '',
  ];
  if (error) {
    lines.push('## Failure', '', '```text', error, '```', '');
  }
  const stepSummaries = [];
  const stepIndex = new Map();
  for (const item of checks) {
    let entry = stepIndex.get(item.step);
    if (!entry) {
      entry = { step: item.step, passed: 0, failed: 0, names: [] };
      stepIndex.set(item.step, entry);
      stepSummaries.push(entry);
    }
    if (item.passed) entry.passed += 1;
    else entry.failed += 1;
    entry.names.push(item.passed ? item.name : `FAIL: ${item.name}`);
  }
  lines.push(
    '## Checks by step',
    '',
    '| # | Step | Passed | Failed | Checks |',
    '| --- | --- | --- | --- | --- |',
    ...stepSummaries.map(
      (entry, index) =>
        `| ${index + 1} | ${entry.step.replace(/\|/g, '/')} | ${entry.passed} | ${entry.failed} | ${entry.names.join('; ').replace(/\|/g, '/')} |`,
    ),
    '',
    `Per-check records, details and timing: \`e2e-report.json\` (${checks.length} checks).`,
    '',
    '## Screenshots',
    '',
    ...screenshots.map((shot) => `- [${shot.name}](${shot.file})`),
    '',
    '## Expected network responses',
    '',
  );
  if (expectedSummary.length > 0) {
    lines.push(
      'These non-2xx responses are deliberate and are excluded from the console-error assertion:',
      '',
      ...expectedSummary.map((item) => `- ${item.label} (${item.count})`),
      '',
    );
  } else {
    lines.push('None recorded.', '');
  }
  if (browserErrors.length > 0) {
    lines.push('## Browser errors', '', ...browserErrors.map((item) => `- ${item}`), '');
  } else {
    lines.push('## Browser errors', '', 'None recorded.', '');
  }
  lines.push(
    '## Notes',
    '',
    '- The walkthrough starts fresh API, production Vite and demo-mode Vite servers, and stops every process it spawned in a `finally` block (including on failure). Existing listeners on ports 8000 or 5173 fail fast unless `FLOORFINDER_REUSE_SERVERS=1`.',
    '- The main flow runs with `VITE_DEMO_MODE=false`; the production UI check asserts no demo guide, role switcher or demo account cards.',
    '- The demo-mode pass starts a second Vite server with `VITE_DEMO_MODE=true` and verifies demo guidance plus the admin reset control.',
    '- Mobile checks run at 390x844 and 360x800 for guest, customer, retailer and admin routes, including drawer Escape handling, sticky actions and 44px tap targets.',
    '- Test lots created by the walkthrough are deactivated before the admin API demo reset. Demo reset restores seed stock and clears reservations; it does not remove registered validation customers or inactive non-seed lots.',
    '- The platform settings section changes hold minutes (30 -> 45 -> 30) and login attempts (5 -> 7 -> 5), verifies audit history, sets and clears a synthetic SMTP secret without exposing it in the DOM or API responses, checks Stripe secret configured state, and verifies a non-platform admin receives 403 and sees no Platform settings tab.',
    '- Non-secret platform override rows restored to their defaults can remain marked Saved in panel because the platform settings API has no endpoint to clear non-secret overrides; the effective values match the seeded defaults.',
    '- The validation non-platform admin account is suspended after the run. No secrets are written to this report.',
    '',
  );
  writeFileSync(path.join(ARTIFACT_DIR, 'e2e-report.md'), lines.join('\n'), 'utf8');
}

async function main() {
  const startedProcesses = [];
  const ownedPorts = new Set();
  let browser;
  let failure = null;
  let status = 'passed';
  let state = null;
  const serverModes = { api: 'pending', web: 'pending' };
  const start = Date.now();

  try {
    setStep('Setup - Clean screenshots and launch fresh API and web app');
    for (const file of readdirSync(SHOT_DIR)) {
      if (file.toLowerCase().endsWith('.png')) rmSync(path.join(SHOT_DIR, file), { force: true });
    }
    state = buildState();
    log(`  test customer email: ${state.testEmail}`);

    if (await isPortOpen(8000)) {
      if (!REUSE_SERVERS) {
        throw new Error(
          'Port 8000 is already in use. Stop the existing process so the walkthrough can start a fresh API (this also clears the in-memory rate limiter). Set FLOORFINDER_REUSE_SERVERS=1 to reuse an existing server.',
        );
      }
      serverModes.api = 'reused';
      log('  port 8000 already serving; reusing API (FLOORFINDER_REUSE_SERVERS=1)');
    } else {
      const python = path.join(
        ROOT,
        'backend',
        process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python',
      );
      if (!existsSync(python)) {
        throw new Error(`Backend Python not found at ${python}. Install backend requirements-dev.txt first.`);
      }
      const api = startProcess(
        'api',
        python,
        ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000'],
        path.join(ROOT, 'backend'),
        {
          PYTHONUTF8: '1',
          ENVIRONMENT: 'development',
          PAYMENTS_PROVIDER: 'manual',
          SEED_DEMO_DATA: 'true',
        },
      );
      startedProcesses.push(api);
      ownedPorts.add(8000);
      serverModes.api = 'started';
      log(`  launched API process ${api.child.pid}`);
    }
    await waitForHttp(`${API}/health`);
    const ready = await (await fetch(`${API}/ready`)).json();
    check(
      ready.status === 'ok' &&
        ready.environment === 'development' &&
        ready.payments_provider === 'manual',
      'API is ready in development with the manual payment provider',
      JSON.stringify(ready),
    );

    const viteBin = path.join(ROOT, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js');
    if (!existsSync(viteBin)) {
      throw new Error('Frontend dependencies are missing. Run npm install in frontend first.');
    }
    if (await isPortOpen(5173)) {
      if (!REUSE_SERVERS) {
        throw new Error(
          'Port 5173 is already in use. Stop the existing web server so the walkthrough can start a fresh Vite server. Set FLOORFINDER_REUSE_SERVERS=1 to reuse an existing server.',
        );
      }
      serverModes.web = 'reused';
      log('  port 5173 already serving; reusing web app (FLOORFINDER_REUSE_SERVERS=1)');
    } else {
      const web = startProcess(
        'web',
        process.execPath,
        [viteBin, '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
        path.join(ROOT, 'frontend'),
        { VITE_DEMO_MODE: 'false' },
      );
      startedProcesses.push(web);
      ownedPorts.add(5173);
      serverModes.web = 'started';
      log(`  launched Vite process ${web.child.pid} with VITE_DEMO_MODE=false`);
    }
    await waitForHttp(WEB_URL);
    check(await resetDemoViaApi(), 'demo data reset before the run');

    const executablePath = findBrowserExecutable();
    if (!executablePath) {
      throw new Error('No Chrome or Edge executable found. Set CHROME_PATH.');
    }
    browser = await chromium.launch({ executablePath, headless: HEADLESS });
    browserVersion = await browser.version();
    log(`  browser: ${browserVersion}`);

    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      acceptDownloads: true,
    });
    const page = await context.newPage();
    currentPage = page;
    attachErrorCollection(page);
    await runDesktopWalkthrough(page, state, context);
    await context.close();
    currentPage = null;

    await runDemoModePass(browser, startedProcesses);
    await runMobilePass(browser, state);
    await runCleanupAndFinalReset(state);

    setStep('Final console check');
    check(
      browserErrors.length === 0,
      `no unexpected browser console or page errors recorded (${browserErrors.length})`,
      browserErrors.slice(0, 3).join('; '),
    );
  } catch (error) {
    status = 'failed';
    failure = error instanceof Error ? error.stack || error.message : String(error);
    console.error(`\nWALKTHROUGH FAILED at ${currentStep}: ${failure}`);
    if (currentPage && !currentPage.isClosed()) {
      const failureUrl = currentPage.url();
      const failureText = await currentPage
        .locator('#main')
        .innerText()
        .then((text) => text.replace(/\s+/g, ' ').slice(0, 500))
        .catch(() => '');
      console.error(`  failure url: ${failureUrl}`);
      console.error(`  main text: ${failureText}`);
      console.error(`  recent browser errors: ${browserErrors.slice(-5).join(' | ')}`);
      await currentPage
        .screenshot({ path: path.join(SHOT_DIR, 'failure-state.png') })
        .then(() => {
          screenshots.push({
            name: 'failure-state',
            file: 'screenshots/failure-state.png',
            fullPage: false,
          });
        })
        .catch(() => {});
    }
    checks.push({
      step: currentStep,
      name: failure.split('\n')[0],
      passed: false,
      detail: '',
    });
    await cleanupTestLotsViaApi().catch(() => {});
    await resetDemoViaApi().catch(() => {});
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (state?.csvPath) {
      try {
        unlinkSync(state.csvPath);
      } catch {
        // Temporary CSV already removed or never created.
      }
    }
    for (const proc of startedProcesses) killProcessTree(proc);
    if (ownedPorts.size > 0) {
      const deadline = Date.now() + 8000;
      let remaining = [...ownedPorts];
      while (Date.now() < deadline) {
        remaining = [];
        for (const port of ownedPorts) {
          if (await isPortOpen(port)) remaining.push(port);
        }
        if (remaining.length === 0) break;
        await sleep(250);
      }
      if (remaining.length === 0) {
        log('  spawned servers stopped; owned ports are free');
      } else {
        log(`  WARNING: ports still listening after shutdown: ${remaining.join(', ')}`);
      }
    }
    const durationMs = Date.now() - start;
    writeReport({ status, error: failure, durationMs, serverModes });
    log(`\nReport: ${path.join(ARTIFACT_DIR, 'e2e-report.md')}`);
    log(`Checks: ${checks.filter((item) => item.passed).length}/${checks.length} passed`);
  }

  if (status !== 'passed') process.exit(1);
}

await main();
