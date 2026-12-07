/* Against an isolated, authenticated backend: CLUE_API_PREVIEW_URL and CLUE_TEST_TOKEN_FILE required. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const base = process.env.CLUE_API_PREVIEW_URL || 'http://127.0.0.1:8877';
const token = fs.readFileSync(process.env.CLUE_TEST_TOKEN_FILE, 'utf8').trim();
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [], calls = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => {
      if (/\/api\/v1\/(materials|answers|health)$/.test(request.url())) calls.push({ url: request.url(), authenticated: Boolean(request.headers().authorization) });
    });
    await page.addInitScript(value => {
      localStorage.setItem('study-api-token-override', value);
      sessionStorage.setItem('study-splash-seen', '1');
    }, token);
    await page.goto(base + '/?appearance=minimal');
    assert.equal(await page.evaluate(() => StudyAPI.getBase()), '/api/v1');
    await page.locator('[data-action="settings"]').click();
    await page.locator('[data-action="test-api"]').click();
    await page.waitForFunction(() => document.querySelector('#api-health-status').textContent.includes('连接成功'));
    await page.locator('#dialog [data-action="close-dialog"]').click();
    await page.getByRole('button', { name: '学海航行', exact: true }).click();
    await page.waitForURL('**/story/?appearance=story');
    await page.waitForFunction(() => !document.querySelector('.appearance-curtain'));
    assert.equal(await page.evaluate(() => StudyAPI.getBase()), '/api/v1');
    await page.locator('[data-action="connection-settings"]').click();
    await page.locator('[data-action="story-test-api"]').click();
    await page.waitForFunction(() => document.querySelector('#story-connection-status').textContent.includes('连接成功'));
    await page.locator('#story-connection-form button[type="submit"]').click();
    await page.locator('[data-action="projects"]').first().click();
    await page.locator('#project-name').fill('真实接口联调');
    await page.locator('#project-subject').fill('计算机');
    await page.locator('#project-form button[type="submit"]').click();
    await page.locator('#files').setInputFiles({ name: '范式笔记.txt', mimeType: 'text/plain', buffer: Buffer.from('第三范式限制非主属性的传递依赖。\n候选键是最小超键。') });
    await page.waitForFunction(() => project().materials.length === 1 && parseCount === 0);
    const material = await page.evaluate(() => project().materials[0].id);
    await page.locator('[data-action="new-chat"]').first().click();
    await page.locator('#question').fill('第三范式是什么？');
    await page.locator('#composer').evaluate(el => el.requestSubmit());
    await page.waitForFunction(() => current()?.messages.some(m => m.role === 'assistant') && pending.size === 0);
    assert.equal(await page.locator('.reference-number').count(), 2, 'Repeated references retain separate display order');
    await page.locator('.reference-number').first().click();
    assert.match(await page.locator('#dialog').innerText(), /第三范式限制/);
    await page.locator('#dialog [data-action="close-dialog"]').click();
    const conversation = await page.evaluate(() => current().id);
    await page.getByRole('button', { name: '极简版', exact: true }).click();
    await page.waitForURL('**/?appearance=minimal');
    await page.waitForFunction(() => !document.querySelector('.appearance-curtain'));
    assert.equal(await page.evaluate(() => current().id), conversation);
    assert.equal(await page.evaluate(() => project().materials[0].id), material);
    assert.equal(await page.locator('.reference-number').count(), 2);
    await page.locator('#question').fill('再次解释候选键');
    await page.locator('#composer').evaluate(el => el.requestSubmit());
    await page.waitForFunction(() => current().messages.filter(m => m.role === 'assistant').length === 2 && pending.size === 0);
    await page.waitForFunction(() => streaming.size === 0);
    assert.equal(calls.filter(call => call.url.endsWith('/materials')).length, 1);
    assert.equal(calls.filter(call => call.url.endsWith('/answers')).length, 2);
    assert.ok(calls.every(call => call.authenticated), 'Every backend request carries the same user credential');
    assert.deepEqual(errors, []);
    console.log('PASS: real authenticated API + PostgreSQL upload, both settings panels, two appearances, model-fixture answers and repeated source references.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
