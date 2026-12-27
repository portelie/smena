import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(here, 'shots');
fs.mkdirSync(shots, { recursive: true });

const base = 'http://127.0.0.1:8787/';
const cases = [
  { name: 'onboarding', url: `${base}?api=/api/v1&scenario=working`, wait: '#onboarding-form' },
  { name: 'list', url: `${base}?api=/api/v1&scenario=done`, wait: '.thread-row' },
  { name: 'empty', url: `${base}?api=/api/v1&scenario=empty`, wait: '.empty-state' },
  { name: 'working', url: `${base}?api=/api/v1&scenario=working`, wait: '#hero-title' },
  { name: 'working-320', url: `${base}?api=/api/v1&scenario=working`, wait: '#hero-title', width: 320 },
  { name: 'working-full', url: `${base}?api=/api/v1&scenario=working`, wait: '#hero-title', fullPage: true },
  { name: 'settings', url: `${base}?api=/api/v1&scenario=working`, wait: '#hero-title', click: '[data-action="settings"]', afterClick: '.sheet' },
  { name: 'themes', url: `${base}?api=/api/v1&scenario=working`, wait: '#hero-title', click: '[data-action="settings"]', afterClick: '.sheet', click2: '[data-theme-id="sea"]', afterClick2: '.theme-card.is-active' },
  { name: 'chat', url: `${base}?api=/api/v1&scenario=working`, wait: '#hero-title', click: '[data-detail-tab="chat"]', afterClick: '#detail-chat:not([hidden])' },
  { name: 'chat-keyboard', url: `${base}?api=/api/v1&scenario=working`, wait: '#hero-title', click: '[data-detail-tab="chat"]', afterClick: '#detail-chat:not([hidden])', height: 420 },
  { name: 'waiting', url: `${base}?api=/api/v1&scenario=waiting`, wait: '#hero-title' },
  { name: 'done', url: `${base}?api=/api/v1&scenario=done&open=thread_done`, wait: '#hero-title' },
  { name: 'failed', url: `${base}?api=/api/v1&scenario=failed`, wait: '#hero-title' },
  { name: 'needs', url: `${base}?api=/api/v1&scenario=needs`, wait: '#hero-title' },
];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];

for (const testCase of cases) {
  const context = await browser.newContext({
    viewport: { width: testCase.width || 390, height: testCase.height || 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  if (testCase.name !== 'onboarding') {
    await page.addInitScript(() => {
      localStorage.setItem('smena.apiKey', 'demo-key');
    });
  }
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${testCase.name}: console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`${testCase.name}: pageerror: ${error.message}`));
  await page.goto(testCase.url, { waitUntil: 'networkidle' });
  await page.waitForSelector(testCase.wait, { timeout: 8000 });
  if (testCase.click) {
    await page.click(testCase.click);
    await page.waitForSelector(testCase.afterClick, { timeout: 4000 });
  }
  if (testCase.click2) {
    await page.click(testCase.click2);
    await page.waitForSelector(testCase.afterClick2, { timeout: 4000 });
  }
  await page.waitForTimeout(700);
  const file = path.join(shots, `${testCase.name}.png`);
  await page.screenshot({ path: file, fullPage: Boolean(testCase.fullPage) });
  console.log(`shot ${testCase.name}: ${file}`);
  await context.close();
}

await browser.close();
if (errors.length) {
  console.error('Errors:');
  for (const error of errors) console.error(`  ${error}`);
  process.exitCode = 1;
}
