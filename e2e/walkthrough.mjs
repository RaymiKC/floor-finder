import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const WEB_URL = (process.env.FLOORFINDER_WEB_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
const API_ORIGIN = (process.env.FLOORFINDER_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const API = `${API_ORIGIN}/api`;
const DEMO_PASSWORD = process.env.FLOORFINDER_DEMO_PASSWORD || 'FloorFinder!Demo2026';
const HEADLESS = process.env.WALKTHROUGH_HEADED !== '1';

const ARTIFACT_DIR = path.join(ROOT, 'ai_support_docs', '09-artifacts', 'walkthrough');
const SHOT_DIR = path.join(ARTIFACT_DIR, 'screenshots');
mkdirSync(SHOT_DIR, { recursive: true });

const startedAt = new Date();
const checks = [];
const screenshots = [];
const browserErrors = [];
let currentStep = 'setup';
const consoleFailures = [];
let browserVersion = 'unknown';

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

async function resetDemoViaApi() {
  try {
    const admin = await apiLogin('admin@floorfinder.demo', DEMO_PASSWORD);
    await fetch(`${API}/demo/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.access_token}` },
    });
  } catch {
    // Best-effort cleanup only.
  }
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

async function fillAndSubmitLogin(page, role, email, password) {
  await page.getByRole('button', { name: `Use ${role} demo email` }).click();
  await page.locator('input[name=password]').fill(password);
  await page.locator('form.auth-form button[type=submit]').click();
}

async function waitForToastGone(page) {
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
}

function attachErrorCollection(page) {
  page.on('pageerror', (error) => {
    browserErrors.push(`pageerror: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    // The deliberate wrong-password check produces one expected 401 network log.
    if (/Failed to load resource:.*401/.test(text)) return;
    browserErrors.push(`console: ${text}`);
  });
}

async function runWalkthrough(page) {
  setStep('Setup');
  await resetDemoViaApi();

  // ------------------------------------------------------------------ public
  setStep('Page 1 - Public home and demo guide');
  await page.goto(`${WEB_URL}/`, { waitUntil: 'networkidle' });
  await page.locator('h1').waitFor();
  await screenshot(page, '01-public-home');
  check(
    (await page.locator('h1').innerText()) === 'Find your perfect floor, right around the corner.',
    'public search landing renders',
  );
  check(await page.getByRole('link', { name: 'Sign in' }).isVisible(), 'guest header shows Sign in');
  check(
    (await page.locator('select[name=city]').inputValue()) === 'Mississauga' &&
      (await page.locator('select[name=type]').inputValue()) === 'Engineered hardwood' &&
      (await page.locator('input[name=area]').inputValue()) === '500' &&
      (await page.locator('select[name=waste]').inputValue()) === '10',
    'sample search defaults are loaded',
  );

  await page.getByRole('button', { name: 'Open demo guide' }).click();
  const guideDialog = page.locator('dialog[open]');
  await guideDialog.waitFor();
  check(
    (await guideDialog.innerText()).includes('Five screens. One sample order.'),
    'demo guide opens',
  );
  check(
    (await guideDialog.innerText()).includes('Demo reset is available when signed in as Admin.'),
    'guest sees reset restricted to Admin',
  );
  await guideDialog.getByRole('button', { name: 'Close dialog' }).click();
  await guideDialog.waitFor({ state: 'detached' });

  setStep('Page 1 - Search validation and submit');
  await page.locator('input[name=area]').fill('');
  await page.getByRole('button', { name: 'Find flooring' }).click();
  await page.getByText('Enter a project area greater than 0 sq. ft.').waitFor();
  check(true, 'empty area is rejected with inline validation');
  await page.locator('input[name=area]').fill('500');
  await page.getByRole('button', { name: 'Find flooring' }).click();
  await page.waitForURL('**/offers?**');

  // ------------------------------------------------------------------ offers
  setStep('Page 2 - Compare offers, sorting and navigation');
  await page.locator('.offer-card').first().waitFor();
  await waitForImages(page);
  await screenshot(page, '02-offers', { fullPage: true });
  check(
    (await page.locator('h1').innerText()) === '3 lots are ready for your project.',
    'three matching offers are shown',
  );
  const firstCard = page.locator('.offer-card').first();
  check(
    (await firstCard.innerText()).includes('Natural Oak') &&
      (await firstCard.innerText()).includes('$2,200') &&
      (await firstCard.innerText()).toLowerCase().includes('lowest total'),
    'Natural Oak is the lowest whole-box total at $2,200',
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

  await firstCard.getByRole('link', { name: /View deal/ }).click();
  await page.waitForURL('**/offers/1?**');

  // -------------------------------------------------------------- offer detail
  setStep('Page 3 - Offer detail as guest and login redirect');
  await page.getByRole('button', { name: /Sign in to reserve \$110/ }).waitFor();
  await screenshot(page, '03-offer-detail-guest', { fullPage: true });
  const guestDetail = await page.locator('.detail-page').innerText();
  check(
    guestDetail.includes('22 boxes') && guestDetail.includes('$2,200') && guestDetail.includes('$110'),
    'reserve screen shows 22 boxes, $2,200 total and $110 deposit',
  );
  check(guestDetail.includes('$2,090') && guestDetail.includes('550 sq. ft.'), 'balance and coverage are shown');
  await page.getByRole('button', { name: /Sign in to reserve \$110/ }).click();
  await page.waitForURL('**/login?next=**');

  // ------------------------------------------------------------------ login
  setStep('Page 4 - Login page, failed login, customer sign-in');
  await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
  await screenshot(page, '04-login');
  check((await page.locator('.demo-account').count()) === 3, 'three demo role cards are shown');
  check(
    (await page.locator('.demo-accounts').innerText()).includes('shopper@floorfinder.demo'),
    'demo customer email is visible',
  );

  await page.getByRole('button', { name: 'Use customer demo email' }).click();
  await page.locator('input[name=password]').fill('Wrong!Password1');
  await page.locator('form.auth-form button[type=submit]').click();
  await page.locator('.inline-error').waitFor();
  check(
    (await page.locator('.inline-error').innerText()).includes('Incorrect email or password.'),
    'wrong password shows a generic error',
  );

  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.locator('form.auth-form button[type=submit]').click();
  await page.waitForURL('**/offers/1?**');
  await page.locator('.user-chip').waitFor();
  check(
    (await page.locator('.user-chip').innerText()).includes('Daniela T.') &&
      (await page.locator('.user-chip').innerText()).includes('Customer'),
    'customer session is shown in the header',
  );
  await page.getByRole('button', { name: /Reserve 22 boxes for \$110/ }).waitFor();
  check(true, 'signed-in customer sees the reserve button');
  await waitForToastGone(page);
  await screenshot(page, '05-offer-detail-customer', { fullPage: true });

  // -------------------------------------------------------------- reservation
  setStep('Page 5 - Reserve and pickup pass');
  await page.getByRole('button', { name: /Reserve 22 boxes for \$110/ }).click();
  await page.waitForURL('**/reservation/FF-10245');
  await page.locator('.pickup-pass').waitFor();
  await screenshot(page, '06-reservation', { fullPage: true });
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
    ((await page.locator('.pickup-pass__qr').getAttribute('src')) || '').startsWith(
      'data:image/svg+xml',
    ),
    'pickup pass renders a QR code',
  );

  setStep('Page 6 - Customer-to-retailer role switch login');
  await page.getByRole('link', { name: /Continue as retailer/ }).click();
  await page.waitForURL('**/login?next=**');
  check(
    (await page.locator('.auth-card').innerText()).includes(
      'That area uses a different account type.',
    ),
    'role switch explains the session replacement',
  );
  await screenshot(page, '07-login-switch');
  await fillAndSubmitLogin(page, 'retailer', 'retailer@floorfinder.demo', DEMO_PASSWORD);
  await page.waitForURL('**/retailer?**');

  // ---------------------------------------------------------------- retailer
  setStep('Page 7 - Retailer inventory and assigned store');
  const naturalLot = page.locator('.lot-card', { hasText: 'Natural Oak' });
  await naturalLot.waitFor();
  await waitForImages(page);
  check(
    (await page.locator('.assigned-store').innerText()).includes('Westside Floors — Mississauga'),
    'retailer is scoped to the assigned store',
  );
  check(
    (await page.locator('.user-chip').innerText()).includes('Retailer'),
    'retailer session is shown in the header',
  );
  check(
    (await page.locator('.hold-card').innerText()).includes('FF-10245'),
    'retailer sees the active FF-10245 hold',
  );
  await waitForStock(page, 'Natural Oak', 30, 22, 8);
  check(true, 'Natural Oak starts at 30 on hand / 22 held / 8 available');
  await screenshot(page, '08-retailer-hold', { fullPage: true });

  setStep('Page 7 - Retailer pickup pass role actions');
  await page.goto(`${WEB_URL}/reservation/FF-10245`, { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: /Open retailer workspace/ }).waitFor();
  check(
    (await page.getByRole('button', { name: 'Cancel reservation' }).count()) === 0,
    'retailer pickup pass hides the customer cancel action',
  );
  await page.getByRole('link', { name: /Open retailer workspace/ }).click();
  await page.waitForURL('**/retailer?**');
  await naturalLot.waitFor();

  setStep('Page 7 - Retailer edit quantity and held-stock protection');
  await naturalLot.getByRole('button', { name: 'Edit quantity' }).click();
  const editDialog = page.locator('dialog[open]');
  await editDialog.waitFor();
  await editDialog.locator('input[type=number]').fill('31');
  await editDialog.getByRole('button', { name: 'Save quantity' }).click();
  await editDialog.waitFor({ state: 'detached' });
  await waitForStock(page, 'Natural Oak', 31, 22, 9);
  check(true, 'valid quantity edit updates on hand and available counts');

  await naturalLot.getByRole('button', { name: 'Edit quantity' }).click();
  await editDialog.waitFor();
  await editDialog.locator('input[type=number]').fill('21');
  await editDialog.getByRole('button', { name: 'Save quantity' }).click();
  await editDialog.locator('.inline-error').waitFor();
  check(
    (await editDialog.locator('.inline-error').innerText()).includes('22 boxes are held'),
    'quantity below held boxes is rejected',
  );
  await screenshot(page, '09-edit-protected');
  await editDialog.getByRole('button', { name: 'Cancel' }).click();
  await editDialog.waitFor({ state: 'detached' });

  await naturalLot.getByRole('button', { name: 'Edit quantity' }).click();
  await editDialog.waitFor();
  await editDialog.locator('input[type=number]').fill('30');
  await editDialog.getByRole('button', { name: 'Save quantity' }).click();
  await editDialog.waitFor({ state: 'detached' });
  await waitForStock(page, 'Natural Oak', 30, 22, 8);
  check(true, 'quantity restored to 30 on hand / 22 held / 8 available');

  setStep('Page 7 - Retailer mark sold out on Coastal Oak');
  const coastalLot = page.locator('.lot-card', { hasText: 'Coastal Oak' });
  await coastalLot.getByRole('button', { name: 'Mark sold out' }).click();
  const soldOutDialog = page.locator('dialog[open]');
  await soldOutDialog.waitFor();
  check(
    (await soldOutDialog.innerText()).includes('Mark Coastal Oak as sold out?'),
    'sold-out confirmation opens',
  );
  await soldOutDialog.getByRole('button', { name: 'Mark sold out' }).click();
  await soldOutDialog.waitFor({ state: 'detached' });
  await waitForStock(page, 'Coastal Oak', 0, 0, 0);
  check(
    (await coastalLot.innerText()).includes('Sold out'),
    'sold-out lot shows zero stock and Sold out',
  );
  await screenshot(page, '10-retailer-coastal-soldout', { fullPage: true });

  setStep('Page 7 - Simulated QR scan and confirm sale');
  await page.getByRole('button', { name: /Simulate QR scan/ }).click();
  const scanDialog = page.locator('dialog[open]');
  await scanDialog.waitFor();
  await screenshot(page, '11-scan-modal');
  const scanText = await scanDialog.innerText();
  check(
    scanText.includes('Reservation found') &&
      scanText.includes('FF-10245') &&
      scanText.includes('$2,200'),
    'scan modal shows FF-10245 with sale value',
  );
  await scanDialog.getByRole('button', { name: /Confirm sale/ }).click();
  await scanDialog.waitFor({ state: 'detached' });
  await page.getByText(/Sale confirmed: 22 boxes sold, 8 remaining/).waitFor();
  await waitForStock(page, 'Natural Oak', 8, 0, 8);
  check(true, 'sale confirmation releases the hold and leaves 8 / 0 / 8');
  const activityText = await page.locator('.activity-row').innerText();
  check(
    activityText.includes('FF-10245') && activityText.includes('Completed'),
    'completed reservation appears in recent activity',
  );
  await waitForToastGone(page);
  await screenshot(page, '12-retailer-sold', { fullPage: true });

  // ------------------------------------------------------------------- admin
  setStep('Page 8 - Admin referral earnings');
  await page.getByRole('link', { name: 'View commission' }).click();
  await page.waitForURL('**/login?next=**');
  await fillAndSubmitLogin(page, 'admin', 'admin@floorfinder.demo', DEMO_PASSWORD);
  await page.waitForURL('**/admin?**');
  await page.locator('.referral-table').waitFor();
  await waitForToastGone(page);
  await screenshot(page, '13-admin-referrals', { fullPage: true });
  const adminText = (await page.locator('.admin-page').innerText()).toLowerCase();
  check(
    adminText.includes('completed sales') &&
      adminText.includes('$2,200') &&
      adminText.includes('commission earned') &&
      adminText.includes('$110'),
    'admin KPI cards show $2,200 in completed sales and $110 commission earned',
  );
  const referralRowText = (await page.locator('.referral-table tbody tr').first().innerText()).toLowerCase();
  check(
    referralRowText.includes('ff-10245') &&
      referralRowText.includes('completed') &&
      referralRowText.includes('earned') &&
      referralRowText.includes('$110'),
    'FF-10245 referral row is Completed and Earned',
  );
  check(
    (await page.locator('.referral-table tbody tr').count()) === 1,
    'admin ledger contains one referral',
  );

  setStep('Page 8 - Admin pickup pass role actions');
  await page.goto(`${WEB_URL}/reservation/FF-10245`, { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: /Open admin overview/ }).waitFor();
  check(
    (await page.getByRole('button', { name: 'Cancel reservation' }).count()) === 0,
    'admin pickup pass hides the customer cancel action',
  );
  await page.getByRole('link', { name: /Open admin overview/ }).click();
  await page.waitForURL('**/admin?**');
  await page.locator('.referral-table').waitFor();

  setStep('API function - idempotent confirmation does not double-count commission');
  const adminAuth = await apiLogin('admin@floorfinder.demo', DEMO_PASSWORD);
  const retailerAuth = await apiLogin('retailer@floorfinder.demo', DEMO_PASSWORD);
  const repeatConfirm = await fetch(`${API}/retailer/reservations/FF-10245/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${retailerAuth.access_token}` },
  });
  check(repeatConfirm.status === 200, 'repeat confirm returns 200');
  const overviewAfterRepeat = await (
    await fetch(`${API}/admin/overview`, {
      headers: { Authorization: `Bearer ${adminAuth.access_token}` },
    })
  ).json();
  check(
    overviewAfterRepeat.metrics.commission_earned === 110 &&
      overviewAfterRepeat.metrics.completed_sales_total === 2200,
    'commission stays $110 and sales stay $2,200 after repeat confirm',
  );
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.referral-table').waitFor();
  check(
    (await page.locator('.referral-table tbody tr').count()) === 1 &&
      (await page.locator('.admin-page').innerText()).includes('$110'),
    'admin page still shows one referral and $110 after reload',
  );

  setStep('Page 9 - Admin demo guide and reset');
  await page.getByRole('button', { name: 'Open demo guide' }).click();
  const adminGuide = page.locator('dialog[open]');
  await adminGuide.waitFor();
  check(
    await adminGuide.getByRole('button', { name: /Reset demo/ }).isVisible(),
    'Admin sees the demo reset control',
  );
  await screenshot(page, '14-demo-guide-admin');
  await adminGuide.getByRole('button', { name: /Reset demo/ }).click();
  await adminGuide.getByRole('button', { name: 'Yes, reset' }).click();
  await page.waitForURL(`${WEB_URL}/`);
  await page.getByText(/Demo reset to the starting sample data/).waitFor();
  check(await page.getByRole('link', { name: 'Sign in' }).isVisible(), 'reset signs the admin out');
  await waitForToastGone(page);
  await screenshot(page, '15-home-after-reset');

  const resetSearch = await (
    await fetch(
      `${API}/offers/search?city=Mississauga&flooring_type=Engineered%20hardwood&area_sqft=500&waste_percent=10`,
    )
  ).json();
  const naturalAfterReset = resetSearch.offers.find((offer) => offer.name === 'Natural Oak');
  check(
    naturalAfterReset?.on_hand_boxes === 30 &&
      naturalAfterReset?.held_boxes === 0 &&
      naturalAfterReset?.available_boxes === 30,
    'reset restores Natural Oak stock to 30 available',
  );
  const vinylAfterReset = await (
    await fetch(
      `${API}/offers/search?city=Mississauga&flooring_type=Vinyl%20plank&area_sqft=500&waste_percent=10`,
    )
  ).json();
  const coastalAfterReset = vinylAfterReset.offers.find((offer) => offer.name === 'Coastal Oak');
  check(
    coastalAfterReset?.on_hand_boxes === 60 && coastalAfterReset?.available_boxes === 60,
    'reset restores Coastal Oak stock to 60',
  );

  // ------------------------------------------------------------ registration
  setStep('Page 10 - Customer self-registration and sign out');
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle' });
  await page.getByRole('tab', { name: 'Create customer account' }).click();
  await page.locator('input[name=fullName]').fill('Walkthrough Tester');
  const newEmail = `walkthrough.${Date.now()}@floorfinder.demo`;
  await page.locator('input[name=email]').fill(newEmail);
  await page.locator('input[name=password]').fill('Walkthrough!Pass2026');
  await page.locator('input[name=confirmPassword]').fill('Walkthrough!Pass2026');
  await screenshot(page, '16-register');
  await page.locator('form.auth-form button[type=submit]').click();
  await page.waitForURL(`${WEB_URL}/`);
  await page.locator('.user-chip').waitFor();
  check(
    (await page.locator('.user-chip').innerText()).includes('Walkthrough Tester') &&
      (await page.locator('.user-chip').innerText()).includes('Customer'),
    'new customer is registered and signed in',
  );
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('link', { name: 'Sign in' }).waitFor();
  check(true, 'sign out returns the header to guest state');

  // ------------------------------------------------------------- role guards
  setStep('Page 11 - Route guard and role enforcement');
  await page.goto(`${WEB_URL}/admin`, { waitUntil: 'networkidle' });
  await page.waitForURL('**/login?next=**');
  check(true, 'guest visiting /admin is redirected to login');
  await fillAndSubmitLogin(page, 'customer', 'shopper@floorfinder.demo', DEMO_PASSWORD);
  await page.waitForURL('**/admin');
  await page.getByRole('heading', { name: 'This area needs an admin account.' }).waitFor();
  check(true, 'customer attempting /admin sees the access-restricted screen');
  await waitForToastGone(page);
  await screenshot(page, '17-forbidden');
  await page.getByRole('button', { name: 'Switch account' }).click();
  await page.waitForURL('**/login?**');
  await page.getByText('That area uses a different account type.').waitFor();
  check(true, 'Switch account opens role sign-in with explanation');
}

async function runSwaggerWalkthrough(browser) {
  setStep('Page 12 - Swagger UI with OAuth2 authorization');
  const swagger = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  attachErrorCollection(swagger);
  await swagger.goto(`${API_ORIGIN}/docs`, { waitUntil: 'networkidle' });
  await swagger.locator('.swagger-ui').waitFor();
  check((await swagger.title()).includes('FloorFinder API'), 'Swagger UI loads');
  check(await swagger.locator('button.authorize').first().isVisible(), 'Authorize control is present');
  await screenshot(swagger, '18-swagger');

  await swagger.locator('button.authorize').first().click();
  const modal = swagger.locator('.dialog-ux');
  await modal.waitFor();
  const usernameInput = modal.locator('input[type="text"], input:not([type])').first();
  const passwordInput = modal.locator('input[type="password"]').first();
  await usernameInput.waitFor();
  await usernameInput.fill('admin@floorfinder.demo');
  await passwordInput.fill(DEMO_PASSWORD);
  const authorizeButton = modal
    .locator('button')
    .filter({ hasText: /^Authorize$/ })
    .first();
  await authorizeButton.click();
  await swagger.waitForTimeout(1200);
  const closeButton = modal.locator('button').filter({ hasText: /^Close$/ }).first();
  if (await closeButton.isVisible().catch(() => false)) {
    await closeButton.click();
  }
  await modal.waitFor({ state: 'detached' }).catch(() => {});
  check(true, 'Swagger OAuth2 password form submitted');

  const op = swagger.locator('.opblock', { hasText: '/api/admin/overview' }).first();
  await op.locator('.opblock-summary').click();
  const tryItOut = op.getByRole('button', { name: 'Try it out' });
  if (await tryItOut.isVisible().catch(() => false)) {
    await tryItOut.click();
  }
  await op.getByRole('button', { name: 'Execute' }).click();
  const liveStatus = op.locator('.response.response_current .response-col_status');
  await liveStatus.waitFor();
  await swagger.waitForFunction(
    () => {
      const block = [...document.querySelectorAll('.opblock')].find((element) =>
        element.innerText.includes('/api/admin/overview'),
      );
      return (
        block?.querySelector('.response.response_current .response-col_status')?.textContent?.trim() ===
        '200'
      );
    },
    undefined,
    { timeout: 10000 },
  );
  const statusText = (await liveStatus.innerText()).trim();
  const liveResponseText = await op.locator('.response.response_current').innerText();
  check(statusText === '200', 'authorized Swagger Execute returns 200', statusText);
  check(
    liveResponseText.includes('commission_earned') &&
      liveResponseText.includes('completed_sales_total'),
    'Swagger response shows live admin referral metrics',
  );
  // Do not screenshot the live request block: Swagger shows the bearer token there.
  await swagger.evaluate(() => window.scrollTo(0, 0));
  await swagger.waitForTimeout(300);
  await screenshot(swagger, '19-swagger-authorized');
  await swagger.close();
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

async function runMobileWalkthrough(browser) {
  setStep('Mobile pass - complete sample flow');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  attachErrorCollection(page);

  await page.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle' });
  await page.locator('h1', { hasText: 'Sign in to FloorFinder.' }).waitFor();
  await screenshot(page, '20-mobile-login', { fullPage: true });
  await checkNoOverflow(page, 'mobile login');

  await fillAndSubmitLogin(page, 'customer', 'shopper@floorfinder.demo', DEMO_PASSWORD);
  await page.waitForURL(`${WEB_URL}/`);
  await page.locator('.user-chip').waitFor();
  await waitForToastGone(page);
  await screenshot(page, '21-mobile-home-customer');
  await checkNoOverflow(page, 'mobile home');

  await page.getByRole('button', { name: 'Find flooring' }).click();
  await page.waitForURL('**/offers?**');
  await page.locator('.offer-card').first().waitFor();
  await waitForImages(page);
  await screenshot(page, '22-mobile-offers');
  await checkNoOverflow(page, 'mobile offers');

  await page.locator('.offer-card').first().getByRole('link', { name: /View deal/ }).click();
  await page.waitForURL('**/offers/1?**');
  await page.getByRole('button', { name: /Reserve 22 boxes for \$110/ }).waitFor();
  await screenshot(page, '23-mobile-reserve', { fullPage: true });
  await checkNoOverflow(page, 'mobile reserve');

  await page.getByRole('button', { name: /Reserve 22 boxes for \$110/ }).click();
  await page.waitForURL('**/reservation/FF-10245');
  await page.locator('.pickup-pass').waitFor();
  await waitForToastGone(page);
  await screenshot(page, '24-mobile-reservation', { fullPage: true });
  await checkNoOverflow(page, 'mobile reservation');

  await page.getByRole('link', { name: /Continue as retailer/ }).click();
  await page.waitForURL('**/login?next=**');
  await fillAndSubmitLogin(page, 'retailer', 'retailer@floorfinder.demo', DEMO_PASSWORD);
  await page.waitForURL('**/retailer?**');
  await page.locator('.lot-card', { hasText: 'Natural Oak' }).waitFor();
  await waitForStock(page, 'Natural Oak', 30, 22, 8);
  await waitForImages(page);
  await waitForToastGone(page);
  await screenshot(page, '25-mobile-retailer', { fullPage: true });
  await checkNoOverflow(page, 'mobile retailer');

  await page.getByRole('button', { name: /Simulate QR scan/ }).click();
  const scanDialog = page.locator('dialog[open]');
  await scanDialog.waitFor();
  await scanDialog.getByRole('button', { name: /Confirm sale/ }).click();
  await scanDialog.waitFor({ state: 'detached' });
  await waitForStock(page, 'Natural Oak', 8, 0, 8);
  await waitForToastGone(page);

  await page.getByRole('link', { name: 'View commission' }).click();
  await page.waitForURL('**/login?next=**');
  await fillAndSubmitLogin(page, 'admin', 'admin@floorfinder.demo', DEMO_PASSWORD);
  await page.waitForURL('**/admin?**');
  await page.locator('.referral-table').waitFor();
  await waitForToastGone(page);
  await screenshot(page, '26-mobile-admin', { fullPage: true });
  await checkNoOverflow(page, 'mobile admin');
  const adminText = (await page.locator('.admin-page').innerText()).toLowerCase();
  check(
    adminText.includes('ff-10245') && adminText.includes('$2,200') && adminText.includes('$110'),
    'mobile admin shows completed FF-10245, $2,200 sale and $110 commission',
  );

  await page.getByRole('button', { name: 'Open demo guide' }).click();
  const guide = page.locator('dialog[open]');
  await guide.waitFor();
  await guide.getByRole('button', { name: /Reset demo/ }).click();
  await guide.getByRole('button', { name: 'Yes, reset' }).click();
  await page.waitForURL(`${WEB_URL}/`);
  await page.getByText(/Demo reset to the starting sample data/).waitFor();
  check(true, 'mobile admin reset restores clean state and signs out');
  await waitForToastGone(page);
  await context.close();
}

function writeReport({ status, error, durationMs }) {
  const passed = checks.filter((item) => item.passed).length;
  const failed = checks.filter((item) => !item.passed).length;
  const report = {
    generatedAt: new Date().toISOString(),
    startedAt: startedAt.toISOString(),
    durationMs,
    status,
    error: error ?? null,
    webUrl: WEB_URL,
    apiOrigin: API_ORIGIN,
    browser: browserVersion,
    totals: { checks: checks.length, passed, failed },
    checks,
    screenshots,
    browserErrors,
  };
  writeFileSync(
    path.join(ARTIFACT_DIR, 'e2e-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  );

  const lines = [
    '# FloorFinder Playwright walkthrough report',
    '',
    `- **Generated:** ${report.generatedAt}`,
    `- **Status:** ${status === 'passed' ? 'PASSED' : 'FAILED'}`,
    `- **Duration:** ${(durationMs / 1000).toFixed(1)} s`,
    `- **Browser:** ${browserVersion}`,
    `- **Frontend:** ${WEB_URL}`,
    `- **API:** ${API_ORIGIN}`,
    `- **Checks:** ${passed}/${checks.length} passed`,
    '',
  ];
  if (error) {
    lines.push('## Failure', '', '```text', error, '```', '');
  }
  lines.push(
    '## Checks',
    '',
    '| # | Step | Check | Result |',
    '| --- | --- | --- | --- |',
    ...checks.map(
      (item, index) =>
        `| ${index + 1} | ${item.step.replace(/\|/g, '/')} | ${item.name.replace(/\|/g, '/')} | ${item.passed ? 'PASS' : 'FAIL'} |`,
    ),
    '',
    '## Screenshots',
    '',
    ...screenshots.map((shot) => `- [${shot.name}](${shot.file})`),
    '',
  );
  if (browserErrors.length > 0) {
    lines.push('## Browser errors', '', ...browserErrors.map((item) => `- ${item}`), '');
  } else {
    lines.push('## Browser errors', '', 'None recorded.', '');
  }
  writeFileSync(path.join(ARTIFACT_DIR, 'e2e-report.md'), lines.join('\n'), 'utf8');
}

async function main() {
  const startedProcesses = [];
  let browser;
  let failure = null;
  let status = 'passed';
  const start = Date.now();

  try {
    setStep('Launching API and web app');
    if (!(await isPortOpen(8000))) {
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
        { PYTHONUTF8: '1' },
      );
      startedProcesses.push(api);
      log(`  launched API process ${api.child.pid}`);
    } else {
      log('  port 8000 already serving; reusing API');
    }
    await waitForHttp(`${API}/health`);

    if (!(await isPortOpen(5173))) {
      const viteBin = path.join(ROOT, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js');
      if (!existsSync(viteBin)) {
        throw new Error('Frontend dependencies are missing. Run npm install in frontend first.');
      }
      const web = startProcess(
        'web',
        process.execPath,
        [viteBin, '--host', '127.0.0.1', '--port', '5173'],
        path.join(ROOT, 'frontend'),
        {},
      );
      startedProcesses.push(web);
      log(`  launched Vite process ${web.child.pid}`);
    } else {
      log('  port 5173 already serving; reusing web app');
    }
    await waitForHttp(WEB_URL);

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
    });
    const page = await context.newPage();
    attachErrorCollection(page);

    await runWalkthrough(page);
    await runSwaggerWalkthrough(browser);
    await runMobileWalkthrough(browser);

    setStep('Final console check');
    check(browserErrors.length === 0, `no browser console errors (${browserErrors.join('; ')})`);

    await context.close();
  } catch (error) {
    status = 'failed';
    failure = error instanceof Error ? error.stack || error.message : String(error);
    console.error(`\nWALKTHROUGH FAILED at ${currentStep}: ${failure}`);
    checks.push({
      step: currentStep,
      name: failure.split('\n')[0],
      passed: false,
      detail: '',
    });
    await resetDemoViaApi();
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const proc of startedProcesses) {
      killProcessTree(proc);
    }
    if (startedProcesses.length > 0) await sleep(600);
    const durationMs = Date.now() - start;
    writeReport({ status, error: failure, durationMs });
    log(`\nReport: ${path.join(ARTIFACT_DIR, 'e2e-report.md')}`);
    log(`Checks: ${checks.filter((item) => item.passed).length}/${checks.length} passed`);
  }

  if (status !== 'passed') process.exit(1);
}

await main();
