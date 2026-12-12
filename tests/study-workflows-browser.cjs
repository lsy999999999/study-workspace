/* Run with the same authenticated fixture as appearance-api-browser.cjs. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const base = process.env.CLUE_API_PREVIEW_URL || 'http://127.0.0.1:8877';
const token = fs.readFileSync(process.env.CLUE_TEST_TOKEN_FILE, 'utf8').trim();

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(value => {
      localStorage.setItem('study-api-token-override', value);
      sessionStorage.setItem('study-splash-seen', '1');
    }, token);
    await page.goto(`${base}/?appearance=minimal`);
    await page.locator('.course-card').first().click();
    await page.evaluate(() => navigate('library'));
    for (const name of ['范式笔记.txt', '传递依赖笔记.txt']) {
      const count = await page.evaluate(() => project().materials.length);
      await page.locator('#files').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(`${name}\n第三范式限制传递依赖。`) });
      await page.waitForFunction(previous => project().materials.length === previous + 1 && parseCount === 0, count);
    }
    await page.evaluate(() => navigate('library'));
    await page.getByRole('button', { name: '标签与分类' }).click();
    const dialog = page.locator('#dialog');
    await dialog.getByText('范式笔记.txt · 课件', { exact: true }).click();
    const notes = dialog.locator('details[open]');
    await notes.getByLabel('标签（每行一个）').fill('期末复习\nSQL');
    await notes.getByRole('button', { name: '保存', exact: true }).click();
    await dialog.getByText(/期末复习/).first().waitFor({ state: 'attached' });
    await dialog.getByLabel('标签', { exact: true }).fill('期末复习');
    await dialog.getByRole('button', { name: '检索' }).click();
    await page.waitForFunction(() => document.querySelectorAll('#dialog details').length === 1);
    assert.match(await dialog.locator('summary').innerText(), /范式笔记/);
    await dialog.locator('[data-action="close-dialog"]').click();

    await page.evaluate(() => actions['new-chat']());
    await page.locator('#question').fill('第三范式如何处理传递依赖？');
    await page.locator('#composer').evaluate(element => element.requestSubmit());
    await page.waitForFunction(() => current()?.messages.some(message => message.role === 'assistant') && pending.size === 0);
    await page.waitForFunction(() => streaming.size === 0);
    const course = await page.evaluate(() => project().id);

    await page.evaluate(() => navigate('review', { scope: 'project' }));
    await page.getByRole('button', { name: '数据库复习计划' }).click();
    await dialog.getByRole('button', { name: '生成复习计划' }).click();
    await dialog.getByText('请先在同一范围生成学习档案。', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: '打开学习档案' }).waitFor();
    await dialog.locator('[data-action="close-dialog"]').click();

    for (const [view, open, generate, result] of [
      ['progress', '数据库学习档案', '生成学习档案', '规范化学习档案'],
      ['graph', '数据库知识图谱', '生成知识图谱', '数据库范式图'],
      ['review', '数据库复习计划', '生成复习计划', '范式复习计划'],
    ]) {
      await page.evaluate(section => navigate(section, { scope: 'project' }), view);
      await page.getByRole('button', { name: open }).click();
      await dialog.getByRole('button', { name: generate }).click();
      await dialog.getByText(result, { exact: true }).waitFor();
      if (view !== 'review') await dialog.locator('[data-action="close-dialog"]').click();
    }
    await dialog.getByLabel('传递依赖', { exact: true }).check();
    await dialog.getByRole('button', { name: '提交答案' }).click();
    await dialog.getByText(/回答正确.*100 分/).waitFor();
    await dialog.locator('[data-action="close-dialog"]').click();
    await page.getByRole('button', { name: '学海航行', exact: true }).click();
    await page.waitForURL('**/story/?appearance=story');
    await page.waitForFunction(() => !document.querySelector('.appearance-curtain'));
    await page.evaluate(() => navigate('graph', { scope: 'project' }));
    await page.waitForFunction(() => topics().some(point => point.id.startsWith('kg-')));
    assert.deepEqual(await page.evaluate(() => relationships().map(edge => edge.label)), ['依赖']);
    await page.getByRole('button', { name: '数据库知识图谱' }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => actions.leaderboard());
    await dialog.getByText(/数据库学习记录/).waitFor();
    const rank = dialog.locator(`[data-course-id="${course}"]`);
    await rank.waitFor();
    assert.equal(await rank.getAttribute('data-exploration'), '50');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, []);
    const fresh = await browser.newPage();
    await fresh.addInitScript(value => {
      localStorage.setItem('study-api-token-override', value);
      sessionStorage.setItem('study-splash-seen', '1');
    }, token);
    await fresh.goto(`${base}/?appearance=minimal`);
    await fresh.evaluate(async projectId => {
      const form = new FormData();
      form.set('projectId', projectId);
      form.set('materialId', 'api-only-material');
      form.set('file', new File(['这份资料只通过 API 上传。'], '接口资料.txt'));
      await StudyAPI.request('/materials', { body: form, json: false });
    }, course);
    await fresh.locator('.course-card').first().click();
    await fresh.evaluate(() => navigate('library'));
    await fresh.getByRole('heading', { name: '范式笔记.txt', exact: true }).waitFor();
    await fresh.getByRole('heading', { name: '接口资料.txt', exact: true }).waitFor();
    await fresh.locator('.material-row').filter({ hasText: '范式笔记.txt' }).getByRole('button', { name: '查看' }).click();
    await fresh.locator('#dialog .excerpt').getByText(/第三范式限制传递依赖/).waitFor();
    await fresh.close();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('#dialog [data-action="close-dialog"]').click();
    await page.evaluate(() => actions['select-material']());
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('#dialog [data-action="upload"]').click(),
    ]);
    assert.equal(await page.locator('#dialog').evaluate(element => element.open), false);
    await chooser.setFiles({ name: '弹窗上传.txt', mimeType: 'text/plain', buffer: Buffer.from('关闭弹窗后上传的资料。') });
    await page.waitForFunction(() => parseCount === 0 && project().materials.some(m => m.name === '弹窗上传.txt'));
    console.log('PASS: model category, editable labels, exact filter, saved profile/graph/review, grading and mobile story ranking.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
