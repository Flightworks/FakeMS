import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

let server;
let browser;
let origin;
const captureDirectory = process.env.FAKEMS_HMI_CAPTURES;
const center = { latitude: 34.0522, longitude: -118.2437 };

before(async () => {
  server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.SIGMA_CHROMIUM });
  if (captureDirectory) await mkdir(captureDirectory, { recursive: true });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function openPage(t, viewport, { hasTouch = false, controlTime = false, geolocation = center, delayGeolocation = false, search = '' } = {}) {
  const context = await browser.newContext({ viewport, hasTouch, geolocation,
    permissions: ['geolocation'], serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  if (delayGeolocation) {
    await page.addInitScript(() => {
      const readPosition = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
      navigator.geolocation.getCurrentPosition = (success, error, options) => {
        readPosition(position => { window.applyTestPosition = () => success(position); }, error, options);
      };
    });
  }
  if (controlTime) await page.clock.install();
  await page.goto(`${origin}/FakeMS/${search}`);
  await expect(page.locator('.leaflet-container')).toBeVisible();
  return page;
}

function waypointMarkers(page) {
  return page.locator('[data-entity-id^="wp-"]');
}

function generatedWaypoint(page) {
  return waypointMarkers(page).filter({ has: page.getByText(/^WP-[A-F0-9]{5}$/) });
}

function mapMarker(page, id) {
  return page.locator(`.custom-entity-icon:has([data-entity-id="${id}"])`);
}

function qakToggle(page) {
  return page.getByRole('button').filter({ has: page.locator('svg.lucide-menu, svg.lucide-x') }).first();
}

async function runCommand(page, query, label, status) {
  await page.mouse.move(1, 1);
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder(/^Type a command/);
  await expect(input).toBeFocused();
  await input.fill(query);
  const result = page.locator('li').filter({ has: page.getByText(label, { exact: true }) });
  await expect(status ? result.getByText(status, { exact: true }) : result).toBeVisible();
  await input.press('Enter');
  await expect(input).toBeHidden();
}

async function mapMenu(page, point, tap, touch) {
  if (touch) await touch('touchStart', [point]);
  else {
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
  }
  await page.waitForFunction(() => document.body.innerText.includes('MAP ACTION'));
  if (touch) await touch('touchEnd');
  else await page.mouse.up();
  const menu = page.getByRole('group', { name: 'MAP ACTION' });
  await expect(menu).toBeVisible();
  return menuChooser(menu, tap);
}

function menuChooser(menu, tap) {
  return async (label) => {
    const item = menu.getByText(label, { exact: true });
    await expect(item).toBeVisible();
    const { x, y, width, height } = await item.boundingBox();
    await tap(x + width / 2, y + height / 2);
  };
}

async function sectorOffsets(menu) {
  const sectors = await Promise.all(['INFO', 'DIRECT-TO', 'CENTER'].map(label =>
    menu.getByText(label, { exact: true }).locator('..').boundingBox()));
  return sectors.map(({ x, y }) => [Math.round(x - sectors[0].x), Math.round(y - sectors[0].y)]);
}

async function markerAt(marker, point) {
  await expect.poll(async () => {
    const { x, y, width, height } = await marker.boundingBox();
    return Math.hypot(x + width / 2 - point.x, y + height / 2 - point.y);
  }).toBeLessThan(2);
}

test('desktop waypoint lifecycle keeps identity, validates coordinates and persists local changes', async t => {
  const page = await openPage(t, { width: 1280, height: 800 });
  const nav = page.getByRole('group', { name: 'Permanent Widgets' }).getByRole('button', { name: /NAV/ });
  const navBox = await nav.boundingBox();
  assert.ok(navBox.width >= 44 && navBox.height >= 44, 'Permanent Widget buttons use the 44 CSS px floor');
  const creationPoint = { x: 620, y: 565 };
  const choose = await mapMenu(page, creationPoint, (x, y) => page.mouse.click(x, y));
  const mapSectorOffsets = await sectorOffsets(page.getByRole('group', { name: 'MAP ACTION' }));
  await choose('NEW WPT');
  const generated = generatedWaypoint(page);
  await expect(generated).toHaveCount(1);
  const id = await generated.getAttribute('data-entity-id');
  const marker = mapMarker(page, id);
  await markerAt(marker, creationPoint);
  await expect(marker.locator('circle')).toHaveCount(3);
  const panel = page.getByRole('region', { name: /^WP-/ });
  await marker.click();
  const menu = page.getByRole('group', { name: await generated.getByText(/^WP-/).innerText(), exact: true });
  await expect(menu).toBeVisible();
  await expect(panel).toBeHidden();
  assert.deepEqual(await sectorOffsets(menu), mapSectorOffsets);
  const chooseWaypoint = menuChooser(menu, (x, y) => page.mouse.click(x, y));
  await chooseWaypoint('WPT');
  await chooseWaypoint('EDIT');
  await panel.getByLabel('Name').fill('Test Delta');
  await panel.getByLabel('Latitude (°)').fill('91');
  await panel.getByRole('button', { name: 'Save waypoint' }).click();
  await expect(panel.getByRole('alert')).toContainText('Latitude must be within ±90°');
  await markerAt(marker, creationPoint);
  await panel.getByLabel('Latitude (°)').fill('34.04025');
  await panel.getByLabel('Longitude (°)').fill('-118.235');
  await panel.getByRole('button', { name: 'Save waypoint' }).click();
  const details = page.getByRole('region', { name: 'Test Delta' });
  await expect(details).toContainText('34.04025°');
  await expect(marker).toContainText('Test Delta');
  await details.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByText('Tap an empty spot on the map to move this waypoint.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Move', exact: true }).click();
  const destination = { x: 570, y: 570 };
  await page.mouse.click(destination.x, destination.y);
  await markerAt(marker, destination);
  await expect(details).not.toContainText('34.04025°');
  await marker.click();
  const renamedMenu = page.getByRole('group', { name: 'Test Delta', exact: true });
  const chooseRenamed = menuChooser(renamedMenu, (x, y) => page.mouse.click(x, y));
  await chooseRenamed('CENTER');
  await markerAt(marker, { x: 640, y: 400 });
  await page.reload();
  await expect(marker).toContainText('Test Delta');
  await markerAt(marker, destination);
  await expect(marker.locator('circle')).toHaveCount(2);
  await marker.focus();
  await marker.press('Enter');
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Delete', exact: true }).click();
  await details.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(marker).toBeVisible();
  await marker.click();
  await chooseRenamed('WPT');
  await chooseRenamed('DELETE');
  await details.getByRole('button', { name: 'Delete waypoint' }).click();
  await expect(marker).toHaveCount(0);
  await page.reload();
  await expect(waypointMarkers(page)).toHaveCount(2);
  await expect(marker).toHaveCount(0);
});

test('touch waypoint drop and move work on a phone-sized viewport', async t => {
  const page = await openPage(t, { width: 390, height: 844 }, { hasTouch: true });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const tap = (x, y) => page.touchscreen.tap(Math.round(x), Math.round(y));
  const creationPoint = { x: 98, y: 590 };
  const choose = await mapMenu(page, creationPoint, tap, touch);
  await choose('NEW WPT');
  const generated = generatedWaypoint(page);
  await expect(generated).toHaveCount(1);
  const marker = mapMarker(page, await generated.getAttribute('data-entity-id'));
  await markerAt(marker, creationPoint);
  const label = await generated.getByText(/^WP-[A-F0-9]{5}$/).innerText();
  await page.getByRole('button', { name: 'Close' }).tap();
  await marker.tap();
  const menu = page.getByRole('group', { name: label, exact: true });
  await expect(menu).toBeVisible();
  const chooseWaypoint = menuChooser(menu, tap);
  await chooseWaypoint('WPT');
  if (captureDirectory) {
    await expect(menu.getByText('MOVE', { exact: true })).toBeVisible();
    await page.screenshot({ path: join(captureDirectory, 'waypoint-menu-phone.png') });
  }
  await chooseWaypoint('MOVE');
  const destination = { x: 288, y: 468 };
  await tap(destination.x, destination.y);
  await markerAt(marker, destination);
  await page.getByRole('region', { name: label }).getByRole('button', { name: 'Close' }).tap();
  await marker.tap();
  await chooseWaypoint('START ROUTE');
  const build = page.getByRole('region', { name: 'Build Route 1' });
  await expect(build.getByRole('status')).toHaveText(`1 stop · Last: ${label}`);
  await marker.tap();
  await expect(menu).toBeHidden();
  await expect(build.getByRole('status')).toHaveText(`1 stop · Last: ${label}`);
  await build.getByRole('button', { name: 'Done' }).tap();
  await expect(page.getByRole('list', { name: 'Route waypoints' }).getByRole('listitem')).toContainText(label);
});

test('a short press opens object actions and a hold over the same symbol opens geographic actions', async t => {
  const page = await openPage(t, { width: 1280, height: 800 });
  const base = mapMarker(page, 'apt-1');
  const { x, y, width, height } = await base.boundingBox();
  const point = { x: x + width / 2, y: y + height / 2 };
  await base.click();
  const object = page.getByRole('group', { name: 'BASE', exact: true });
  await expect(object.getByText('NEW WPT', { exact: true })).toHaveCount(0);
  const objectOffsets = await sectorOffsets(object);
  await menuChooser(object, (x, y) => page.mouse.click(x, y))('DIRECT-TO');
  const direct = page.getByRole('region', { name: 'Direct-To' });
  await expect(direct).toContainText('BASE');
  await expect(page.locator('path[stroke="#fbbf24"]')).toBeVisible();
  await direct.getByRole('button', { name: 'Cancel Direct-To' }).click();

  const choose = await mapMenu(page, point, (x, y) => page.mouse.click(x, y));
  const map = page.getByRole('group', { name: 'MAP ACTION' });
  await expect(map.getByText('NEW WPT', { exact: true })).toBeVisible();
  await expect(map.getByText('START ROUTE', { exact: true })).toBeVisible();
  assert.deepEqual(await sectorOffsets(map), objectOffsets);
  await choose('DIRECT-TO');
  await expect(direct).toContainText(/\d+\.\d+°, -\d+\.\d+°/);
  await expect(waypointMarkers(page)).toHaveCount(2);
  await direct.getByRole('button', { name: 'Cancel Direct-To' }).click();
  await page.mouse.click(510, 560);
  await expect(page.locator('.map-pie-menu')).toHaveCount(0);
});

test('the touch pie disables native tile previews and keeps raster blending out of the overlay', async t => {
  const page = await openPage(t, { width: 390, height: 844 }, { hasTouch: true, controlTime: true });
  await page.context().route('https://*.tile.openstreetmap.org/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#719198"/></svg>',
  }));
  await page.reload();
  const tile = page.locator('.leaflet-tile-loaded').first();
  await expect(tile).toHaveCSS('mix-blend-mode', 'plus-lighter');
  assert.deepEqual(await tile.evaluate(image => ['contextmenu', 'dragstart'].map(type => image.dispatchEvent(
    new Event(type, { bubbles: true, cancelable: true }),
  ))), [false, false]);

  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const point = { x: 225, y: 590 };
  await touch('touchStart', [point]);
  await touch('touchCancel');
  await page.clock.runFor(1100);
  const menu = page.getByRole('group', { name: 'MAP ACTION' });
  await expect(menu).toBeHidden();

  const tap = (x, y) => page.touchscreen.tap(Math.round(x), Math.round(y));
  await mapMenu(page, point, tap, touch);
  await expect(tile).toHaveCSS('mix-blend-mode', 'normal');
  await expect(menu.getByText('MAP ACTION', { exact: true })).toHaveCSS('backdrop-filter', 'none');
  await tap(380, 250);
  await expect(menu).toBeHidden();
  await expect(tile).toHaveCSS('mix-blend-mode', 'plus-lighter');
});

test('palette creates validated static points and map placement compensates for heading-up rotation', async t => {
  const page = await openPage(t, { width: 1280, height: 800 }, { controlTime: true });
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder(/^Type a command/);
  await input.fill('WPT 34, -181 Invalid');
  await expect(page.getByText('WPT <latitude>, <longitude> [name]', { exact: true })).toBeVisible();
  await input.press('Enter');
  await expect(waypointMarkers(page)).toHaveCount(2);
  await runCommand(page, 'WPT 34.045, -118.230 Fictional Point', 'CREATE WAYPOINT Fictional Point');
  await expect(page.getByRole('region', { name: 'Fictional Point' })).toContainText('-118.23000°');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByText('REAL', { exact: true }).click();
  await page.getByRole('button', { name: 'SIM', exact: true }).click();
  const toolbox = page.getByText('Sim Toolbox', { exact: true });
  const inputs = toolbox.locator('../..').getByRole('spinbutton');
  await expect(page.getByText('SIM ⚠', { exact: true })).toBeVisible();
  await page.clock.runFor(300);
  await page.getByRole('button', { name: '+90', exact: true }).click();
  await inputs.nth(2).fill('180');
  await expect(inputs.nth(0)).toHaveValue('90');
  await expect(inputs.nth(2)).toHaveValue('180');
  await page.getByRole('button', { name: 'Apply All' }).click();
  await page.clock.runFor(1000);
  await expect.poll(() => page.locator('.leaflet-container').evaluate(element => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
  })).toBeCloseTo(-90, 0);
  await toolbox.locator('..').getByRole('button').click();

  const creationPoint = { x: 680, y: 568 };
  const choose = await mapMenu(page, creationPoint, (x, y) => page.mouse.click(x, y));
  await choose('NEW WPT');
  const generated = generatedWaypoint(page);
  await expect(generated).toHaveCount(1);
  await markerAt(mapMarker(page, await generated.getAttribute('data-entity-id')), creationPoint);
  await runCommand(page, 'AIS', 'AIS', 'OFF');
  const vector = mapMarker(page, 'surface-201').locator('line');
  const direction = await vector.evaluate(line => Math.atan2(
    line.x2.baseVal.value - line.x1.baseVal.value,
    line.y1.baseVal.value - line.y2.baseVal.value,
  ) * 180 / Math.PI);
  assert.ok(Math.abs(direction - (25 - 90)) < 0.5);
});

test('synthetic surface symbology stays legible across phone, tablet and desktop layouts', async t => {
  for (const [width, height, hasTouch] of [[390, 844, true], [1024, 768, true], [1280, 800, false]]) {
    await t.test(`${width}×${height}`, async t => {
      const page = await openPage(t, { width, height }, { hasTouch, controlTime: width === 1280 });
      await expect(page.locator('[data-entity-id^="surface-"]')).toHaveCount(0);
      if (width === 1280) {
        await runCommand(page, 'AIS', 'AIS', 'OFF');
      } else {
        await expect(page.getByRole('button', { name: /^AIS/ })).toHaveCount(0);
        const toggle = qakToggle(page);
        await toggle.tap();
        const qak = page.getByRole('group', { name: 'Quick Access Keys' });
        await qak.getByRole('button', { name: 'AIS OFF' }).tap();
        const aisOn = qak.getByRole('button', { name: 'AIS ON' });
        await expect(aisOn).toBeVisible();
        const aisBox = await aisOn.boundingBox();
        assert.ok(aisBox.width >= 44 && aisBox.height >= 44, 'Quick Access Keys use the 44 CSS px floor');
        if (captureDirectory && width === 390) {
          await expect(page.locator('[data-entity-id^="surface-"]')).toHaveCount(4);
          await page.screenshot({ path: join(captureDirectory, 'ais-qak-phone.png') });
        }
        await toggle.tap();
      }
      const tracks = page.locator('[data-entity-id^="surface-"]');
      await expect(tracks).toHaveCount(4);
      const labels = [];
      for (const [number, code, speed, color] of [
        [201, 'N', 12, 'rgb(74, 222, 128)'], [202, 'H', 20, 'rgb(248, 113, 113)'],
        [203, 'S', 28, 'rgb(251, 146, 60)'], [204, 'U', 0, 'rgb(255, 255, 255)'],
      ]) {
        const marker = mapMarker(page, `surface-${number}`);
        await expect(marker.locator('svg')).toHaveCSS('color', color);
        await expect(marker.locator('rect')).toHaveCount(1);
        for (const text of [`${number} ${code}`, `${speed} kt`]) {
          const label = marker.getByText(text, { exact: true });
          await expect(label).toBeInViewport({ ratio: 1 });
          labels.push({ text, ...await label.boundingBox() });
        }
        await expect(marker.locator('line')).toHaveCount(speed ? 1 : 0);
        if (speed) {
          const length = await marker.locator('line').evaluate(line => line.getTotalLength());
          assert.ok(Math.abs(length - speed * 1.5) < 0.001);
        }
      }
      if (width === 390) {
        const { shortEnd, proposedEnd } = await mapMarker(page, 'surface-203').locator('line').evaluate(line => {
          const matrix = line.getScreenCTM();
          const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(matrix);
          const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix);
          const scaleRatio = 96 / 2.54 / 10 / 1.5;
          return { shortEnd: end.x, proposedEnd: start.x + (end.x - start.x) * scaleRatio };
        });
        assert.ok(shortEnd > 0 && proposedEnd < 0, 'the proposed 1 cm per 10 kt would clip the westbound vector');
      }
      if (captureDirectory) await page.screenshot({ path: join(captureDirectory, `surface-${width}.png`) });
      for (const [index, first] of labels.entries()) {
        for (const second of labels.slice(index + 1)) {
          const overlap = first.x < second.x + second.width && second.x < first.x + first.width
            && first.y < second.y + second.height && second.y < first.y + first.height;
          assert.ok(!overlap, `surface labels overlap: ${JSON.stringify(first)} and ${JSON.stringify(second)}`);
        }
      }
      const neutral = mapMarker(page, 'surface-201');
      if (hasTouch) await neutral.tap();
      else await neutral.click();
      await menuChooser(page.getByRole('group', { name: 'SIM 201' }), hasTouch
        ? (x, y) => page.touchscreen.tap(Math.round(x), Math.round(y))
        : (x, y) => page.mouse.click(x, y))('INFO');
      const details = page.getByRole('region', { name: 'Surface track 201' });
      await expect(details).toContainText('neutral · Simulated');
      await expect(neutral.locator('rect')).toHaveCount(2);
      if (captureDirectory) await page.screenshot({ path: join(captureDirectory, `surface-selected-${width}.png`) });
      await details.getByRole('button', { name: 'Close' }).click();
      await expect(neutral.locator('rect')).toHaveCount(1);
      if (width === 1280) {
        await page.getByRole('group', { name: 'Permanent Widgets' }).getByRole('button', { name: /^HMI/ }).click();
        await page.getByRole('button', { name: 'HUD', exact: true }).click();
        await page.getByRole('button', { name: /^VEC\./ }).click();
        await page.getByRole('button', { name: 'Close HMI options' }).click();
        await expect(tracks.locator('line')).toHaveCount(0);
        const initialY = (await neutral.boundingBox()).y;
        await page.clock.runFor(80_000);
        await expect.poll(async () => (await neutral.boundingBox()).y).toBeLessThan(initialY);
      }
      await runCommand(page, 'AIS', 'AIS', 'ON');
      await expect(tracks).toHaveCount(0);
    });
  }
});

test('the AIS QAK keeps mock tracks visible after a late GPS fix and shows them in the current pan and zoom', async t => {
  const page = await openPage(t, { width: 900, height: 700 }, {
    geolocation: { latitude: 48.39, longitude: -4.49 },
    delayGeolocation: true,
  });
  await expect(page.getByRole('button', { name: /^AIS/ })).toHaveCount(0);
  await qakToggle(page).click();
  const qak = page.getByRole('group', { name: 'Quick Access Keys' });
  const off = qak.getByRole('button', { name: 'AIS OFF' });
  const on = qak.getByRole('button', { name: 'AIS ON' });
  const trackIds = ['surface-201', 'surface-202', 'surface-203', 'surface-204'];
  await off.click();
  await expect(on).toBeVisible();
  await page.waitForFunction(() => typeof window.applyTestPosition === 'function');
  await page.evaluate(() => window.applyTestPosition());
  await expect(page.getByText(/^N48°/)).toBeVisible();
  for (const id of trackIds) await expect(mapMarker(page, id)).toBeInViewport({ ratio: 1 });
  await on.click();

  await page.mouse.move(380, 500);
  await page.mouse.down();
  await page.mouse.move(550, 525, { steps: 10 });
  await page.mouse.up();
  await page.mouse.wheel(0, -600);
  await expect.poll(() => page.locator('.leaflet-tile').last().evaluate(tile =>
    Number(new URL(tile.src).pathname.split('/')[1]))).toBeGreaterThan(9);

  await off.click();
  await expect(on).toBeVisible();
  for (const id of trackIds) await expect(mapMarker(page, id)).toBeInViewport({ ratio: 1 });
  await on.click();
  await expect(off).toBeVisible();
  await expect(page.locator('[data-entity-id^="surface-"]')).toHaveCount(0);
});

test('the simulation toolbox keeps Apply All inside a short viewport', async t => {
  const page = await openPage(t, { width: 900, height: 700 });
  await page.getByRole('group', { name: 'Permanent Widgets' }).getByRole('button', { name: /NAV/ }).click();
  const panel = page.getByRole('region', { name: 'Simulation settings' });
  const panelBox = await panel.boundingBox();
  assert.ok(panelBox.y >= 0 && panelBox.y + panelBox.height <= 700, 'the toolbox must stay inside the viewport');
  const apply = panel.getByRole('button', { name: 'Apply All' });
  await apply.scrollIntoViewIfNeeded();
  const applyBox = await apply.boundingBox();
  assert.ok(applyBox.y >= panelBox.y && applyBox.y + applyBox.height <= panelBox.y + panelBox.height, 'Apply All must scroll into the toolbox');
  assert.ok(applyBox.y >= 0 && applyBox.y + applyBox.height <= 700, 'Apply All must be reachable by scrolling');
});

test('a denser synthetic set hides overlapping amplifiers and keeps the selected contact readable', async t => {
  const page = await openPage(t, { width: 1024, height: 768 }, { search: '?tracks=dense' });
  await runCommand(page, 'AIS', 'AIS', 'OFF');
  const tracks = page.locator('[data-entity-id^="surface-"]');
  await expect(tracks).toHaveCount(12);
  const labels = [];
  for (const id of ['surface-201', 'surface-306', 'surface-308']) {
    const marker = mapMarker(page, id);
    await expect(marker.locator('rect').first()).toBeVisible();
    const speed = marker.getByText(/kt$/, { exact: false });
    if (id === 'surface-201') await expect(speed).toBeVisible();
    if (id === 'surface-308') await expect(speed).toHaveCount(0);
  }
  const texts = page.locator('[data-entity-id^="surface-"] text');
  const count = await texts.count();
  for (let index = 0; index < count; index += 1) {
    const box = await texts.nth(index).boundingBox();
    if (box) labels.push(box);
  }
  for (const [index, first] of labels.entries()) {
    for (const second of labels.slice(index + 1)) {
      const overlap = first.x < second.x + second.width && second.x < first.x + first.width
        && first.y < second.y + second.height && second.y < first.y + first.height;
      assert.ok(!overlap, 'dense surface labels overlap');
    }
  }
  if (captureDirectory) await page.screenshot({ path: join(captureDirectory, 'surface-dense-1024.png') });
  const clustered = mapMarker(page, 'surface-308');
  await clustered.click();
  await menuChooser(page.getByRole('group', { name: 'SIM 308' }), (x, y) => page.mouse.click(x, y))('INFO');
  await expect(clustered.getByText('0 kt', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Surface track 308' })).toContainText('Simulated');
});

test('local routes, Direct-To and simulated contact focus share the map without an external feed', async t => {
  const page = await openPage(t, { width: 1280, height: 800 });
  const tap = (x, y) => page.mouse.click(x, y);
  await runCommand(page, 'WPT 34.035, -118.60 Pier', 'CREATE WAYPOINT Pier');
  await page.getByRole('region', { name: 'Pier' }).getByRole('button', { name: 'Close' }).click();
  const waypoint = page.locator('.custom-entity-icon').filter({ hasText: 'Pier' });
  const openRoutes = async () => {
    await qakToggle(page).click();
    await page.getByRole('button', { name: 'ROUTES', exact: true }).click();
  };
  await openRoutes();
  const routes = page.getByRole('region', { name: 'Routes', exact: true });
  const createRoute = routes.getByRole('button', { name: 'New route' });
  const target = await createRoute.boundingBox();
  assert.ok(target.width >= 44 && target.height >= 44);
  await createRoute.click();
  const build = page.getByRole('region', { name: 'Build Route 1' });
  await expect(build.getByRole('status')).toHaveText('0 stops');
  await waypoint.click();
  await expect(build.getByRole('status')).toHaveText('1 stop · Last: Pier');
  await expect(page.locator('.map-pie-menu')).toHaveCount(0);
  const next = { x: 750, y: 555 };
  const choosePosition = await mapMenu(page, next, tap);
  await choosePosition('ADD STOP');
  const newLabel = await generatedWaypoint(page).getByText(/^WP-/).innerText();
  await expect(build.getByRole('status')).toHaveText(`2 stops · Last: ${newLabel}`);
  await expect(page.locator('path[stroke="#67e8f9"]')).toBeVisible();
  await build.getByRole('button', { name: 'Remove last' }).click();
  await expect(build.getByRole('status')).toHaveText('1 stop · Last: Pier');
  await expect(page.locator('path[stroke="#67e8f9"]')).toHaveCount(0);
  await mapMarker(page, await generatedWaypoint(page).getAttribute('data-entity-id')).click();
  await expect(build.getByRole('status')).toHaveText(`2 stops · Last: ${newLabel}`);
  await build.getByRole('button', { name: 'Done' }).click();
  const routeName = routes.getByLabel('Route name', { exact: true });
  assert.ok((await routeName.boundingBox()).height >= 48);
  await routeName.fill('Demo loop');
  await routes.getByRole('button', { name: 'Rename route' }).click();
  const stops = routes.getByRole('list', { name: 'Route waypoints' }).getByRole('listitem');
  await expect(stops.nth(1)).toContainText(' NM · ETA ');
  await stops.nth(1).getByRole('button', { name: 'Up' }).click();
  await expect(stops.first()).toContainText(newLabel);
  await expect(page.locator('path[stroke="#67e8f9"]')).toBeVisible();
  await page.reload();
  await openRoutes();
  await routes.getByLabel('Route shown on map').selectOption({ label: 'Demo loop' });
  await expect(stops.first()).toContainText(newLabel);
  await routes.getByRole('button', { name: 'Delete route', exact: true }).click();
  await routes.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(stops).toHaveCount(2);
  await routes.getByRole('button', { name: 'Close', exact: true }).click();

  await waypoint.click();
  await menuChooser(page.getByRole('group', { name: 'Pier', exact: true }), tap)('DIRECT-TO');
  const direct = page.getByRole('region', { name: 'Direct-To' });
  await expect(direct).toContainText('Pier');
  await expect(page.locator('path[stroke="#fbbf24"]')).toBeVisible();
  await direct.getByRole('button', { name: 'Cancel Direct-To' }).click();

  await runCommand(page, 'AIS', 'AIS', 'OFF');
  const contact = mapMarker(page, 'surface-201');
  await contact.click();
  const menu = page.getByRole('group', { name: 'SIM 201', exact: true });
  const choose = menuChooser(menu, (x, y) => page.mouse.click(x, y));
  await choose('TRACK');
  await choose('CLASSIFY');
  const inspector = page.getByRole('region', { name: 'Surface track 201' });
  await inspector.getByLabel('Classification').selectOption('suspect');
  await expect(inspector).toContainText('suspect · Simulated');
  await expect(inspector.getByText(/^Fixture age/)).toBeVisible();
  await inspector.getByRole('button', { name: 'Close' }).click();
  await contact.click();
  await choose('DIRECT-TO');
  const follow = direct.getByRole('button', { name: 'Follow simulated contact' });
  await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await direct.getByRole('button', { name: 'Cancel Direct-To' }).click();
  await contact.click();
  await choose('FOCUS');
  const nav = page.getByRole('button', { name: /NAV Focus SIM 201/ });
  await expect(nav).toBeVisible();
  await markerAt(contact, { x: 640, y: 400 });
  await nav.click();
  await expect(nav).toHaveCount(0);
  await contact.click();
  await choose('TRACK');
  await choose('HIDE');
  await expect(contact).toHaveCount(0);

  await openRoutes();
  await stops.nth(1).getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(stops).toHaveCount(1);
  await expect(page.locator('path[stroke="#67e8f9"]')).toHaveCount(0);
  await routes.getByRole('button', { name: 'Delete route', exact: true }).click();
  await routes.getByRole('button', { name: 'Confirm route deletion' }).click();
  await expect(routes.getByLabel('Route shown on map')).toHaveCount(0);
});
