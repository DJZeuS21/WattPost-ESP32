/* Documentation capture only. No production DOM, styles or application state patches. */
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const root = resolve(__dirname, '../..');
const output = resolve(process.env.WATTPOST_SCREENSHOT_DIR || resolve(root, 'docs/screenshots'));
const origin = 'http://127.0.0.1:8765';
const now = Date.parse('2026-10-24T17:00:00Z');
const errors = [], requests = [], checks = [];

(async () => {
  mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const lang of ['uk', 'en']) {
      const dir = lang === 'uk' ? output : resolve(output, lang);
      mkdirSync(dir, { recursive: true });
      await capture(lang, dir, 'discharge', 0, -1);
      await capture(lang, dir, 'charge', 41, 1);
      await capture(lang, dir, 'idle', 21, 0);
    }

    async function capture(lang, dir, snapshot, earlierIntervals, expectedFlow) {
      const at = new Date(now - earlierIntervals * 600000);
      const context = await browser.newContext({ viewport: { width: 1440, height: 940 },
        deviceScaleFactor: 1, locale: lang === 'uk' ? 'uk-UA' : 'en-US', timezoneId: 'Europe/Kyiv',
        extraHTTPHeaders: { 'X-Demo-Snapshot': snapshot } });
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin || route.request().method() !== 'GET') {
          errors.push(`Blocked non-demo request: ${route.request().method()} ${url.origin}${url.pathname}`);
          return route.abort();
        }
        return route.continue();
      });
      const page = await context.newPage();
      // Freeze wall time only. Timers and animations continue at their normal rate.
      await page.clock.setFixedTime(at);
      page.on('console', msg => { if (['error', 'warning'].includes(msg.type())) errors.push(msg.text()); });
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => {
        if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
        if (response.url().includes('/api/')) requests.push(new URL(response.url()).pathname);
      });
      async function ready() {
        await page.waitForFunction(() => window.ApiClient?.historyData.length >= 145 &&
          window.ApiClient?.connectivityState === 'FRESH' && window.ApiClient?._historyLoadingOps === 0,
          null, { timeout: 90000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1800);
      }
      async function shot(name, clipTo = null) {
        await page.mouse.move(0, 0);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(500);
        const state = await page.evaluate(() => {
          const canvases = [...document.querySelectorAll('.view.is-active canvas')].filter(c => c.offsetHeight);
          return {
            title: document.title, lang: document.documentElement.lang, url: location.hash,
            width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
            content: document.querySelector('.view.is-active')?.innerText.length || document.body.innerText.length,
            records: window.ApiClient?.historyData.length,
            canvases: canvases.map(c => ({ id: c.id || c.className,
              datasets: window.Chart.getChart(c)?.data.datasets.map(d => d.data.length) }))
          };
        });
        if (state.width < state.scrollWidth) throw Error(`Horizontal overflow in ${name}`);
        if (state.content < 100 || state.lang !== lang) throw Error(`Blank or untranslated ${name}`);
        const setup = name === 'first-setup';
        const title = setup ? (lang === 'uk' ? 'WattPost — Перше налаштування' : 'WattPost — First Setup') : 'WattPost — Battery Energy Monitoring';
        if (state.title !== title) throw Error('Unexpected page title: ' + state.title);
        const charts = state.canvases.filter(c => !c.id.startsWith('wp-'));
        const expectedCharts = name.startsWith('history') || name === 'dashboard-classic' ? 4 : name.startsWith('dashboard') ? 2 : 0;
        if (charts.length !== expectedCharts || charts.some(c => !c.datasets?.length || c.datasets.some(n => n < 1))) {
          throw Error(`Missing chart in ${name}: ${JSON.stringify(state.canvases)}`);
        }
        const expectedPoints = name === 'history-week' ? 1009 : 145;
        if (charts.filter(c => !c.id.includes('mode')).some(c => c.datasets.some(n => n !== expectedPoints))) {
          throw Error(`Unexpected chart density in ${name}: ${JSON.stringify(charts)}`);
        }
        if (name.startsWith('dashboard') && name !== 'dashboard-classic') {
          if (!['wp-cable', 'wp-water', 'wp-power-plot'].every(id => state.canvases.some(c => c.id === id))) {
            throw Error('Missing Pulse canvas');
          }
          const stage = page.locator('.wp-focus');
          if (await stage.getAttribute('data-telemetry-state') !== 'live') throw Error('Missing live data');
          const flow = await stage.getAttribute('data-flow');
          if (flow !== String(expectedFlow)) throw Error('Unexpected power direction: ' + flow);
        }
        const clip = clipTo ? await page.locator(clipTo).boundingBox() : null;
        if (clipTo && !clip) throw Error('Missing card: ' + clipTo);
        const bottom = clip && Math.ceil(clip.y + clip.height + (state.width < 640 ? 10 : 16));
        const frame = clip ? { clip: { x: 0, y: 0, width: state.width, height: bottom } } : {};
        const png = await page.screenshot({ path: resolve(dir, name + '.png'), fullPage: true, ...frame });
        state.image = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
        if (clip && state.image.height !== bottom) throw Error(`Clipped screenshot in ${name}`);
        checks.push({ name, at: at.toISOString(), snapshot: setup ? 'setup' : snapshot, ...state });
        console.log(lang, name, state.image);
      }
      await page.goto(origin + '/?lang=' + lang);
      await ready();
      await page.waitForTimeout(1500);
      if (snapshot !== 'discharge') {
        await shot(snapshot === 'charge' ? 'dashboard-charging' : 'dashboard-idle', '.wp-history');
        await context.close();
        return;
      }
      await shot('dashboard', '.wp-history');
      await shot('dashboard-full');
      await page.locator('#panel-switch label').filter({ hasText: 'Classic' }).click();
      await page.waitForTimeout(3200);
      await shot('dashboard-classic', '#charging-panel');
      await page.locator('#panel-switch label').filter({ hasText: 'Pulse' }).click();
      await page.waitForTimeout(700);
      await page.locator('#tab-history').click();
      await ready();
      await page.locator('.metric-pill').filter({ hasText: lang === 'uk' ? 'Напруга' : 'Voltage' }).click();
      await shot('history');
      await shot('history-overview', '.history-row-1');
      await page.locator('[data-group="temperature"]').click();
      await page.locator('.metric-pill').filter({ hasText: 'MOSFET' }).click();
      await shot('history-temperature');
      await page.locator('[data-period="7d"]').click();
      await page.waitForFunction(() => window.ApiClient.historyData.length >= 1009 &&
        window.ApiClient._historyLoadingOps === 0, null, { timeout: 90000 });
      await page.locator('[data-group="cells"]').click();
      await page.waitForTimeout(1800);
      await shot('history-week');
      await page.locator('[data-period="14d"]').click();
      await page.waitForFunction(() => window.ApiClient.historyData.length === 2017 &&
        window.ApiClient._historyLoadingOps === 0 &&
        Chart.getChart('history-soc-chart').data.datasets[0].data.length === 2017, null, { timeout: 90000 });
      const allPoints = await page.evaluate(() => Chart.getChart('history-soc-chart').data.datasets[0].data.length);
      if (allPoints !== 2017) throw Error('Incomplete 14-day chart');
      checks.push({ lang, period14d: true, records: 2017, chartPoints: allPoints });
      await page.locator('#tab-bms-settings').click();
      await page.waitForSelector('.setting-row');
      const rowCount = await page.locator('.setting-row').count();
      if (rowCount !== 53) throw Error(`Expected 53 settings, got ${rowCount}`);
      const blanks = await page.locator('.setting-value').allTextContents();
      if (blanks.some(t => t.trim() === '—')) throw Error('Missing demo setting');
      await page.locator('#settings-search-input').fill(lang === 'uk' ? 'баланс' : 'balanc');
      const filteredRows = await page.locator('.setting-row:visible').count();
      if (!filteredRows || filteredRows >= rowCount) throw Error('Settings search failed');
      await page.locator('#settings-search-clear').click();
      await page.locator('#settings-search-input').blur();
      if (await page.locator('.setting-row:visible').count() !== 53) throw Error('Settings search did not clear');
      checks.push({ lang, bmsSettings: true, rows: rowCount, searchFilteredRows: filteredRows, searchCleared: true });
      await shot('bms-settings');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('#tab-dashboard').click();
      await page.waitForTimeout(2000);
      await shot('dashboard-mobile', '.wp-history');
      await page.locator('#tab-history').click();
      await page.locator('[data-period="24h"]').click();
      await page.locator('[data-group="electric"]').click();
      await page.locator('.metric-pill').filter({ hasText: lang === 'uk' ? 'Напруга' : 'Voltage' }).click();
      await page.waitForTimeout(1500);
      await shot('history-mobile', '.history-power-card');
      await page.setViewportSize({ width: 1200, height: 800 });
      await page.setExtraHTTPHeaders({ 'X-Demo-Snapshot': 'setup' });
      await page.goto(origin + '/setup.html?lang=' + lang);
      await page.evaluate(() => document.fonts.ready);
      await shot('first-setup');
      await context.close();
    }
    if (errors.length) throw Error(JSON.stringify(errors));
    writeFileSync(resolve(output, 'capture-report.json'), JSON.stringify({
      sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding:'utf8' }).trim(),
      webTree: execFileSync('git', ['rev-parse', 'HEAD:esp32_monitor/web'], { cwd: root, encoding:'utf8' }).trim(),
      browser: browser.version(), now: new Date(now).toISOString(), checks,
      errors, apiPaths: [...new Set(requests)] }, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
