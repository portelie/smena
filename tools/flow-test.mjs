import { chromium } from 'playwright';

const base = 'http://127.0.0.1:8787/';
await fetch(`${base}reset`);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`ok   ${name}`);
  } else {
    console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
    failures.push(name);
  }
}

async function makePage({ key = 'demo-key', url, viewport = { width: 390, height: 844 } } = {}) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, locale: 'ru-RU', colorScheme: 'dark' });
  const page = await context.newPage();
  if (key) {
    await page.addInitScript((value) => localStorage.setItem('smena.apiKey', value), key);
  }
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  return { context, page, errors };
}

{
  const { context, page, errors } = await makePage({ key: '', url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#onboarding-form');
  await page.fill('#api-key', 'bad-key');
  await page.click('#onboarding-submit');
  await page.waitForFunction(() => document.querySelector('#onboarding-error')?.textContent.includes('не подошёл'));
  check('onboarding rejects a bad key', true);

  await page.fill('#api-key', 'demo-key');
  await page.click('#onboarding-submit');
  await page.waitForSelector('#hero-title', { timeout: 8000 });
  check('onboarding connects and opens the active thread', (await page.locator('#hero-title').innerText()).includes('Собрать приложение'));

  await page.click('[data-action="back"]');
  await page.waitForSelector('.thread-row');
  check('back opens the thread list', (await page.locator('.thread-row').count()) >= 2);

  await page.click('[data-action="settings"]');
  await page.waitForSelector('.sheet');
  await page.click('[data-action="settings-check"]');
  await page.waitForFunction(() => document.querySelector('#settings-check-result')?.textContent.includes('Связь есть'));
  check('settings connection check works', true);

  await page.click('[data-action="sign-out"]');
  await page.waitForSelector('#onboarding-form');
  check('sign out returns to onboarding', true);
  check('onboarding flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working&open=thread_missing` });
  await page.waitForSelector('.empty-title');
  check('missing thread shows a clear error', (await page.locator('.empty-title').innerText()).includes('Поток не найден'));
  check('missing thread has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=empty` });
  await page.waitForSelector('.empty-state');
  check('empty list shows an empty state', (await page.locator('.empty-title').innerText()).includes('Пока нет смен'));
  check('empty list has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=done&open=thread_done` });
  await page.waitForSelector('#hero-title');
  check('done thread shows 100%', (await page.locator('#hero-percent').innerText()) === '100%');
  check('done thread shows the done status', (await page.locator('#hero-status').innerText()).includes('Готово'));
  check('done thread shows the final message', (await page.locator('#last-text').innerText()).includes('PR открыт'));
  check('done thread shows the expand toggle', await page.locator('#last-toggle').isVisible());
  await page.click('#last-toggle');
  check('done thread expands the final message', await page.locator('#last-text').evaluate((el) => el.classList.contains('is-expanded')));
  check('done thread has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=needs` });
  await page.waitForSelector('#hero-title');
  check('needs-you thread shows the banner', (await page.locator('#hero-needs').innerText()).includes('Нужен твой ответ'));
  await page.click('#hero-needs [data-action="open-chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  check('needs-you banner opens chat tab', await page.locator('#detail-chat').isVisible() && await page.locator('#detail-progress').isHidden());
  check('needs-you thread has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=failed` });
  await page.waitForSelector('#hero-title');
  check('failed thread shows the error status', (await page.locator('#hero-status').innerText()).includes('Ошибка'));
  check('failed thread shows the error text', (await page.locator('#hero-current-text').innerText()).includes('Не удалось собрать'));
  check('failed thread has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=waiting` });
  await page.waitForSelector('#hero-title');
  check('waiting thread shows the waiting status', (await page.locator('#hero-status').innerText()).includes('Ждёт'));
  check('waiting thread keeps the verify phase', (await page.locator('#hero-phase').innerText()).includes('Проверка'));
  check('waiting thread has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('[data-action="copy-thread-id"]');
  await page.waitForFunction(() => document.querySelector('#toast')?.classList.contains('is-visible'));
  check('copy thread id shows a toast', (await page.locator('#toast').innerText()).includes('скопирован'));
  await context.setOffline(true);
  await page.waitForFunction(() => document.querySelector('#detail-banner')?.textContent.includes('Нет сети'));
  check('offline shows a banner', true);
  await context.setOffline(false);
  await page.waitForFunction(() => !document.querySelector('#detail-banner')?.textContent.includes('Нет сети'), null, { timeout: 8000 });
  check('online clears the banner', true);
  check('offline recovery has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  check('detail has progress and chat tabs', (await page.locator('[data-detail-tab]').count()) === 2);
  check('progress tab is active by default', await page.locator('[data-detail-tab="progress"]').evaluate((el) => el.classList.contains('is-active')));
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  check('chat opens as a tab', await page.locator('#detail-chat').isVisible());
  check('chat is not an overlay', (await page.locator('#chat-overlay').count()) === 0);
  check('chat tab hides progress', await page.locator('#detail-progress').isHidden());
  check('chat tab updates the title', (await page.locator('#detail-topbar-title').innerText()) === 'Связь');
  check('chat shows the conversation', (await page.locator('.chat-msg-user').count()) >= 1 && (await page.locator('.chat-msg-assistant').count()) >= 1);

  check('working thread defaults to soft delivery', await page.locator('[data-delivery="steer"]').evaluate((el) => el.classList.contains('is-active')));
  check('chat has no queue mode', (await page.locator('[data-delivery="queue"]').count()) === 0);
  await page.click('[data-delivery="interrupt"]');
  check('chat explains interrupt delivery', (await page.locator('#chat-helper').innerText()).includes('прервётся'));
  await page.click('[data-delivery="steer"]');
  check('chat explains steer delivery', (await page.locator('#chat-helper').innerText()).includes('следующем шаге'));
  await page.click('[data-delivery="interrupt"]');

  await page.fill('#chat-input', '**Поправь** заголовок в `index.html` https://capy.ai');
  const requestPromise = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/message'));
  await page.click('#chat-send');
  const request = await requestPromise;
  const payload = request.postDataJSON();
  check('chat sends the selected delivery', payload.delivery === 'interrupt', JSON.stringify(payload));
  check('chat sends a client key', typeof payload.clientKey === 'string' && payload.clientKey.length > 0);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.chat-msg-user .chat-bubble')).some((el) => el.textContent.includes('Поправь заголовок')));
  check('chat renders the sent message', true);
  check('chat renders markdown safely', (await page.locator('.chat-msg-user .chat-bubble strong').last().innerText()) === 'Поправь' && (await page.locator('.chat-msg-user .chat-bubble code').last().innerText()) === 'index.html');
  check('chat links are safe', (await page.locator('.chat-msg-user .chat-bubble a').last().getAttribute('rel')) === 'noopener noreferrer');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.chat-msg-assistant .chat-bubble')).some((el) => el.textContent.includes('Принял. Внесу правку')), null, { timeout: 9000 });
  check('chat receives the agent reply', true);
  check('chat shows the working status', (await page.locator('#chat-sub').innerText()).includes('В работе'));

  await page.click('[data-detail-tab="progress"]');
  await page.waitForSelector('#detail-progress:not([hidden])');
  check('progress tab returns to the thread', await page.locator('#hero-title').isVisible());
  check('progress tab hides chat', await page.locator('#detail-chat').isHidden());
  check('progress tab restores the title', (await page.locator('#detail-topbar-title').innerText()) === 'Смена');
  check('chat flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=done&open=thread_done` });
  await page.waitForSelector('#hero-title');
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  check('at-rest chat hides delivery modes', await page.locator('#chat-delivery').isHidden());
  check('at-rest chat explains immediate send', (await page.locator('#chat-helper').innerText()).includes('запустит её сразу'));
  await page.fill('#chat-input', 'Продолжи смену и поправь заголовок');
  const requestPromise = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/message'));
  await page.click('#chat-send');
  const request = await requestPromise;
  const payload = request.postDataJSON();
  check('at-rest send omits delivery', payload.delivery === undefined, JSON.stringify(payload));
  await page.waitForFunction(() => document.querySelector('#chat-delivery') && !document.querySelector('#chat-delivery').hidden);
  check('at-rest send starts the shift and shows modes', await page.locator('#chat-delivery').isVisible());
  check('at-rest send defaults to soft delivery', await page.locator('[data-delivery="steer"]').evaluate((el) => el.classList.contains('is-active')));
  check('at-rest chat has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=waiting` });
  await page.waitForSelector('#hero-title');
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  check('waiting thread defaults to interrupt', await page.locator('[data-delivery="interrupt"]').evaluate((el) => el.classList.contains('is-active')));
  check('waiting chat explains wake-up', (await page.locator('#chat-helper').innerText()).includes('разбудит'));
  await page.fill('#chat-input', 'Не жди CI, поправь сейчас');
  const requestPromise = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/message'));
  await page.click('#chat-send');
  const request = await requestPromise;
  const payload = request.postDataJSON();
  check('waiting send uses interrupt', payload.delivery === 'interrupt', JSON.stringify(payload));
  check('waiting chat has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  await page.route(/\/api\/v1\/threads\/[^/]+\/message/, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"_tag":"capy/Internal"}' }));
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  await page.fill('#chat-input', 'Правка, которая не отправится');
  await page.click('#chat-send');
  await page.waitForFunction(() => document.querySelector('#chat-error')?.textContent.includes('Не удалось отправить'));
  check('chat shows a send error', true);
  check('chat restores the draft after an error', (await page.locator('#chat-input').inputValue()) === 'Правка, которая не отправится');
  check('chat error flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  check('viewport locks zoom', viewport.includes('maximum-scale=1') && viewport.includes('user-scalable=no'), viewport);
  const touchAction = await page.evaluate(() => getComputedStyle(document.body).touchAction);
  check('body disables pinch zoom', touchAction === 'pan-y', touchAction);
  check('zoom lock has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  check('chat input uses 16px to avoid iOS zoom', (await page.locator('#chat-input').evaluate((el) => getComputedStyle(el).fontSize)) === '16px');
  await page.setViewportSize({ width: 390, height: 420 });
  await page.waitForFunction(() => document.body.classList.contains('is-chat-tab') && getComputedStyle(document.querySelector('.app')).position === 'fixed');
  const inputBox = await page.locator('#chat-input').boundingBox();
  const sendBox = await page.locator('#chat-send').boundingBox();
  const messagesBox = await page.locator('#chat-messages').boundingBox();
  check('keyboard viewport keeps composer visible', Boolean(inputBox && inputBox.y >= 0 && inputBox.y + inputBox.height <= 421), JSON.stringify(inputBox));
  check('keyboard viewport keeps send button visible', Boolean(sendBox && sendBox.y >= 0 && sendBox.y + sendBox.height <= 421), JSON.stringify(sendBox));
  check('keyboard viewport keeps messages scrollable', Boolean(messagesBox && messagesBox.height > 40), JSON.stringify(messagesBox));
  check('keyboard viewport has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  await page.click('[data-action="settings"]');
  await page.waitForSelector('.sheet');
  check('settings shows theme picker', (await page.locator('.theme-card').count()) === 5);
  await page.click('[data-theme-id="sea"]');
  check('theme applies to document', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'sea');
  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  check('theme changes accent color', accent === '#4fb3d9', accent);
  check('theme card is active', await page.locator('[data-theme-id="sea"]').evaluate((el) => el.classList.contains('is-active')));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#hero-title');
  check('theme persists after reload', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'sea');
  check('theme persists accent', (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())) === '#4fb3d9');
  check('theme flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=needs` });
  await page.waitForSelector('#hero-title');
  await page.click('[data-action="back"]');
  await page.waitForSelector('.thread-row');
  check('list shows search and filters', (await page.locator('#list-search').count()) === 1 && (await page.locator('.filter-chip').count()) === 4);
  await page.fill('#list-search', 'bundle');
  await page.waitForFunction(() => document.querySelectorAll('.thread-row').length === 1);
  check('search filters threads by title', (await page.locator('.thread-row').innerText()).includes('bundle id'));
  await page.fill('#list-search', 'нет такого');
  await page.waitForFunction(() => document.querySelector('.empty-title')?.textContent.includes('Ничего не найдено'));
  check('search shows empty state', true);
  await page.click('[data-action="reset-list-filters"]');
  await page.waitForFunction(() => document.querySelectorAll('.thread-row').length === 2);
  check('reset filters restores list', true);
  await page.click('[data-list-filter="needs"]');
  await page.waitForFunction(() => document.querySelectorAll('.thread-row').length === 1);
  check('needs filter shows only waiting threads', (await page.locator('.thread-row').innerText()).includes('нужен ответ'));
  check('search flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  check('stop button is visible while working', await page.locator('#chat-stop').isVisible());
  await page.click('#chat-stop');
  check('stop asks for confirmation', (await page.locator('#chat-stop').innerText()) === 'Точно?');
  const requestPromise = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/interrupt'));
  await page.click('#chat-stop');
  await requestPromise;
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('Агент остановлен'));
  check('stop interrupts the agent', true);
  await page.waitForFunction(() => document.querySelector('#chat-stop')?.hidden === true);
  check('stop hides after interrupt', true);
  check('stop flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  await page.locator('#chat-file').setInputFiles({ name: 'screen.png', mimeType: 'image/png', buffer: Buffer.from('fake-png-bytes') });
  await page.waitForSelector('#chat-pending:not([hidden])');
  check('attachment appears in composer', (await page.locator('#chat-pending').innerText()).includes('screen.png'));
  const filesRequest = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/api/v1/files'));
  const messageRequest = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/message'));
  await page.fill('#chat-input', 'Посмотри скриншот');
  await page.click('#chat-send');
  const filesReq = await filesRequest;
  const filesPayload = filesReq.postDataJSON();
  check('attachment upload declares file metadata', filesPayload.files[0].name === 'screen.png' && filesPayload.files[0].mediaType === 'image/png' && filesPayload.files[0].sizeBytes === 14, JSON.stringify(filesPayload));
  const messageReq = await messageRequest;
  const messagePayload = messageReq.postDataJSON();
  check('message carries uploaded file id', Array.isArray(messagePayload.files) && messagePayload.files[0].name === 'screen.png' && messagePayload.files[0].fileId.startsWith('file_'), JSON.stringify(messagePayload));
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.chat-msg-user .chat-attachment')).some((el) => el.textContent.includes('screen.png')));
  check('sent message shows attachment', true);
  check('attachment flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#hero-title');
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  await page.fill('#chat-input', 'Черновик правки');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#hero-title');
  await page.click('[data-detail-tab="chat"]');
  await page.waitForSelector('#detail-chat:not([hidden])');
  check('chat draft persists after reload', (await page.locator('#chat-input').inputValue()) === 'Черновик правки');
  check('draft flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const { context, page, errors } = await makePage({ key: '', url: `${base}?api=/api/v1&scenario=working` });
  await page.waitForSelector('#onboarding-form');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  check('CSP locks down the page', csp.includes("default-src 'none'") && csp.includes('connect-src https:'));
  await page.fill('#api-key', 'demo-key');
  await page.click('[data-action="toggle-advanced"]');
  await page.fill('#base-url', 'http://example.com/api/v1');
  await page.click('#onboarding-submit');
  await page.waitForFunction(() => document.querySelector('#onboarding-error')?.textContent.includes('https://'));
  check('onboarding rejects insecure remote API URL', true);
  await page.fill('#base-url', '/api/v1');
  await page.click('#onboarding-submit');
  await page.waitForSelector('#hero-title');
  check('onboarding accepts local relative API URL', true);
  check('security flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

{
  const context = await browser.newContext({ viewport: { width: 1280, height: 1024 }, deviceScaleFactor: 1, locale: 'ru-RU', colorScheme: 'dark' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.smenaDesktop = {
      loadKey: async () => 'demo-key',
      saveKey: async () => true,
      clearKey: async () => true,
      openExternal: () => true,
      copyText: () => true,
      showDisplayMenu: () => true,
      getDisplayInfo: async () => ({ displays: [], currentId: null, fullscreen: true, alwaysOnTop: false }),
      moveToDisplay: async () => true,
      toggleFullscreen: async () => true,
      toggleAlwaysOnTop: async () => true,
    };
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${base}?api=/api/v1&scenario=working`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#hero-title');
  check('desktop has no chat tabs', (await page.locator('.detail-tabs').count()) === 0);
  check('desktop has no chat root', (await page.locator('#detail-chat').count()) === 0);
  check('desktop has no chat cta', (await page.locator('.chat-cta').count()) === 0);
  check('desktop progress is visible', await page.locator('#detail-progress').isVisible());
  check('desktop ticker is running', (await page.locator('.ticker-item').count()) > 0);
  check('desktop gauge shows progress', (await page.locator('#hero-gauge-value').innerText()) === (await page.locator('#hero-percent').innerText()));
  check('desktop phase chips are shown', (await page.locator('.phase-chip').count()) === 4);
  check('desktop activity wave is drawn', ((await page.locator('#activity-wave-line').getAttribute('d')) || '').startsWith('M '));
  await page.click('[data-action="back"]');
  await page.waitForSelector('.thread-row');
  check('desktop list has groups', (await page.locator('.list-group').count()) === 2);
  check('desktop list group labels have counts', (await page.locator('.list-section-label').allInnerTexts()).join('|').includes('Сейчас 1'));
  await page.waitForFunction(() => {
    const el = document.querySelector('.list-group-rows');
    return Boolean(el) && getComputedStyle(el).gridTemplateColumns.split(' ').length === 2;
  });
  check('desktop list rows use two columns', true);
  await page.click('.thread-row');
  await page.waitForSelector('#hero-title');
  await page.click('[data-action="settings"]');
  await page.waitForSelector('.sheet');
  check('desktop settings has display menu', (await page.locator('[data-action="desktop-display-menu"]').count()) === 1);
  check('desktop flow has no page errors', errors.length === 0, errors.join('; '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} failure(s): ${failures.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log('\nAll flow checks passed');
}
