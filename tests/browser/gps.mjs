import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

async function setup(t, streetTiles = false) {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.SIGMA_CHROMIUM });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block',
    permissions: ['geolocation'], geolocation: { latitude: 48.39, longitude: -4.49, accuracy: 6 },
  });
  page.setDefaultTimeout(7500);
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/FakeMS/';
  await page.route('**/*', route => {
    const request = route.request().url();
    if (request.startsWith(url)) return route.continue();
    if (streetTiles && request.startsWith('https://tile.openstreetmap.org/')) {
      return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="white"/></svg>' });
    }
    return route.abort();
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const status = page.locator('.gps-readout');
  const marker = page.locator('.custom-entity-icon:has([data-entity-id="ownship"])');
  return { page, url, button, status, marker };
}

test('device fixes move the map, recenter restores follow, and the recorded points download as GPX', async t => {
  const { page, url, button, status, marker } = await setup(t, true);
  await page.goto(url);
  await expect(status).toContainText('48.39000°, -4.49000°');
  await expect(page.getByText('© OpenStreetMap contributors')).toBeVisible();
  await expect(page.locator('.street-map img[src*="/13/"]').first()).toBeVisible();
  const offset = async () => {
    const {x, y, width, height} = await marker.boundingBox();
    return Math.hypot(x + width / 2 - 195, y + height / 2 - 422);
  };
  await expect.poll(offset).toBeLessThan(2);
  await button(/Mission Idle/i).tap();
  await button('Start mission').tap();
  async function move(latitude) {
    await page.context().setGeolocation({ latitude, longitude: -4.49, accuracy: 5 });
    await expect(status).toContainText(latitude.toFixed(5));
  }
  await move(48.392);
  await expect.poll(offset).toBeLessThan(2);
  await page.mouse.move(90, 490);
  await page.mouse.down();
  await page.mouse.move(222, 520, { steps: 5 });
  await page.mouse.up();
  await move(48.393);
  await expect.poll(offset).toBeGreaterThan(100);
  await button('Recenter map on own position').tap();
  await expect.poll(offset).toBeLessThan(2);
  await expect(button('Zoom in')).toHaveCount(0);
  await move(48.394);
  await expect.poll(offset).toBeLessThan(2);
  await button(/Mission 00/).tap();
  await button('Pause').tap();
  await move(48.399);
  await button('Resume').tap();
  await move(48.4);
  await button(/Mission 00/).tap();
  await button('Finish').tap();
  const download = page.waitForEvent('download');
  await button('Save GPX').tap();
  const file = await download;
  assert.match(file.suggestedFilename(), /^FakeMS-REAL-.*\.gpx$/);
  const xml = await readFile(await file.path(), 'utf8');
  assert.equal(xml.match(/<trkseg>/g).length, 2);
  assert.match(xml, /lat="48.4" lon="-4.49"/);
  assert.ok(!xml.includes('-118.'));
  await button('Clear track').tap();
  await button('Discard track').tap();
  await expect(button('Start mission')).toBeEnabled();
  await button('Quick access').tap();
  await button('MAP').tap();
  await button('STREETS ON').tap();
  await expect(page.locator('.street-map')).toHaveCount(0);
  await expect(page.getByText('Natural Earth · Overview')).toBeVisible();
  await page.reload();
  await expect(status).toContainText('48.40000°');
  await expect(page.locator('.street-map')).toHaveCount(0);
});

test('denial, retry, stale and late callbacks keep REAL data separate from SIM', async t => {
  const { page, url, button, status, marker } = await setup(t);
  await page.clock.install();
  await page.addInitScript(() => {
    window.watches = [];
    navigator.geolocation.watchPosition = (ok, fail, options) => {
      const id = window.watches.push({ok, fail, options, cleared: false}) - 1;
      if (!id) fail({ code: 1 });
      return id;
    };
    navigator.geolocation.clearWatch = id => { window.watches[id].cleared = true; };
    window.fix = () => window.watches.at(-1).ok({ timestamp: Date.now(),
      coords: {latitude: 48.39, longitude: -4.49, accuracy: 4, speed: 5, heading: 120, altitude: 30.48} });
  });
  await page.goto(url);
  await expect(page.locator('.waiting-fix')).toContainText('Location denied');
  await expect(page.locator('.leaflet-container')).toHaveCount(0);
  await expect(marker).toHaveCount(0);
  await button(/Mission Idle/i).click();
  await expect(button('Start mission')).toBeDisabled();
  await button('Close mission').click();
  await button('Retry GPS').click();
  await expect.poll(() => page.evaluate(() => window.watches.length)).toBe(2);
  assert.ok(await page.evaluate(() => window.watches[0].cleared && window.watches[1].options.enableHighAccuracy));
  await page.evaluate(() => window.fix());
  await expect(status).toContainText('COG 120°T');
  await expect(status).toContainText('ALT 100 ft');
  await expect(page.getByText('Natural Earth · Overview')).toBeVisible();
  await button('Quick access').click();
  await button('MARK').click();
  await expect(page.locator('[data-entity-id^="wp-"]')).toHaveCount(1);
  await button(/Mission Idle/i).click();
  await button('Start mission').click();
  await page.clock.fastForward(22000);
  await expect(status).toContainText('GPS stale');
  await expect(marker).toContainText('LAST FIX');
  await button(/Mission 00/).click();
  await expect(button('Mark position')).toBeDisabled();
  await page.evaluate(() => window.fix());
  await expect(button('Mark position')).toBeEnabled();
  await button(/NAV REAL/).click();
  await button('SIM').click();
  await expect(button(/NAV SIM/)).toBeVisible();
  assert.ok(await page.evaluate(() => window.watches[1].cleared));
  await page.evaluate(() => window.fix());
  await expect(marker).toContainText('VIPER');
  // A fresh position-seeded SIM does not inherit the REAL mark or the two California fixtures.
  await expect(page.locator('[data-entity-id^="wp-"]')).toHaveCount(0);
  await expect(page.locator('.own-box')).toContainText('-4.49000');
  await expect(button(/Mission Idle/i)).toBeVisible();
  await button('REAL').click();
  await expect(button(/Mission paused/i)).toBeVisible();
  await expect(marker).toHaveCount(0);
  await page.evaluate(() => window.fix());
  await expect(page.locator('[data-entity-id^="wp-"]')).toHaveCount(1);
});

test('fixes without device speed or heading still move ownship and fill COG and GS', async t => {
  const { page, url, status, marker } = await setup(t);
  await page.addInitScript(() => {
    let current = null;
    window.watches = [];
    navigator.geolocation.watchPosition = (ok, fail, options) => {
      const id = window.watches.push({ ok, fail, options, cleared: false }) - 1;
      current = window.watches[id];
      if (!id) ok({ timestamp: Date.now(), coords: {
        latitude: 48.39, longitude: -4.49, accuracy: 5, speed: null, heading: null, altitude: null,
      } });
      return id;
    };
    navigator.geolocation.clearWatch = id => { if (window.watches[id]) window.watches[id].cleared = true; };
    window.moveTo = latitude => current.ok({ timestamp: Date.now(), coords: {
      latitude, longitude: -4.49, accuracy: 5, speed: null, heading: null, altitude: null,
    } });
  });
  await page.goto(url);
  await expect(status).toContainText('48.39000°, -4.49000°');
  await expect(status).toContainText('COG —');
  await expect(status).toContainText('GS —');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.moveTo(48.392));
  await expect(status).toContainText('48.39200°, -4.49000°');
  await expect(status).toContainText('COG 000°T');
  await expect(status).toContainText(/GS [1-9]\d* kt/);
  await expect(marker).toBeVisible();
});

test('ownship tap, hold, ghost clearance and handover to a constant turn', async t => {
  const { page, url, button, status, marker } = await setup(t);
  await page.goto(url);
  await expect(status).toContainText('48.39000');
  const menu = page.getByRole('group', {name:'GPS', exact:true});
  const detailCount = await status.locator('.flight-data').count();
  await marker.tap();
  await expect(menu).toBeVisible();
  await expect(status.locator('.flight-data')).toHaveCount(detailCount);
  for (const label of ['VIEW', 'DET']) {
    const sector = menu.getByText(label, {exact:true}).locator('..');
    await expect(sector).toBeVisible();
    const box = await sector.boundingBox();
    await page.touchscreen.tap(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2));
  }
  await expect(status.locator('.flight-data')).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints});
  await touch('touchStart', [{x:195,y:422}]);
  await expect(menu).toBeVisible();
  await touch('touchEnd');
  await page.touchscreen.tap(310,650);
  await expect(menu).toHaveCount(0);
  await expect(status.locator('.flight-data')).toHaveCount(0);
  await button('Quick access').tap();
  await button('STAB H/C').tap();
  await expect(button('Recenter map on own position')).toBeVisible();
  await button('STAB GND').tap();
  await expect(button('Recenter map on own position')).toHaveCount(0);
  await touch('touchStart', [{x:335,y:490}]);
  for (const x of [305,235,150,90,50,35]) await touch('touchMove', [{x,y:490}]);
  await page.waitForTimeout(140);
  await touch('touchEnd');
  const ghost = button('Recenter on position');
  await expect(ghost).toBeVisible();
  await page.waitForTimeout(450);
  await button('Quick access').tap();
  await button('MAP').tap();
  await expect.poll(() => ghost.evaluate(el => {
    const a=el.getBoundingClientRect();
    return [...document.querySelectorAll('.flight-box,.qak-stack,.permanent-widgets,[aria-label="Quick access"]')].every(b => {
      const r=b.getBoundingClientRect();
      return a.right<=r.left || a.left>=r.right || a.top>=r.bottom || a.bottom<=r.top;
    });
  })).toBe(true);
  await ghost.tap();
  await expect(ghost).toHaveCount(0);
  await page.waitForTimeout(450);
  await button('Quick access').tap();
  await button(/NAV REAL/).tap();
  await button('SIM').tap();
  await expect(page.locator('.own-box')).toContainText('-4.49000');
  await button('↻ R').tap();
  await button('Close navigation').tap();
  await expect(page.locator('.own-box')).toContainText(/HDG 0[0-9][1-9]°T/);
  await button('Quick access').tap();
  await button('MAP').tap();
  await button('STREETS ON').tap();
  await expect(button('STREETS OFF')).toBeVisible();
});
