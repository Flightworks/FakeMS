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

for (const orientation of ['HEADING UP', 'NORTH UP']) {
  test(`recentering after a drag preserves ${orientation}`, async t => {
    const page = await openPage(t, { width: 1280, height: 800 });
    const compass = page.locator('[title^="Active:"]');
    const stab = page.locator('button').filter({ hasText: 'STAB' }).filter({ hasNotText: 'STABLN' });
    await qakToggle(page).click();
    if (orientation === 'NORTH UP') {
      await compass.click();
      await page.getByRole('button', { name: /STABLN/ }).click();
      await page.getByRole('button', { name: /^Snap Recenter/ }).click();
      await page.getByRole('button', { name: /^Freeze HDG/ }).click();
      await page.getByRole('button', { name: 'Close stabilization options' }).click();
    }
    await expect(compass).toHaveAttribute('title', `Active: ${orientation}`);
    await expect(stab).toHaveText(/H\/C/);
    await page.mouse.move(250, 440);
    await page.mouse.down();
    await page.mouse.move(1180, 440, { steps: 16 });
    await page.mouse.up();
    await expect(stab).toHaveText(/GND/);
    await expect(compass).toHaveAttribute('title', 'Active: NORTH UP');
    if (orientation === 'HEADING UP') await page.getByTitle('Recenter Map on Ownship').click();
    else await stab.click();
    await expect(stab).toHaveText(/H\/C/);
    await expect(compass).toHaveAttribute('title', `Active: ${orientation}`);
  });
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

async function expectSectors(menu, labels) {
  await expect(menu.locator('.sigma-pie-menu__choice > span:nth-child(2)')).toHaveText(labels);
  await expect(menu.locator('.sigma-pie-menu__sectors > path')).toHaveCount(labels.length);
}

async function sectorOffsets(menu, objectSector) {
  const sectors = await Promise.all(['INFO', objectSector, 'VIEW', 'NAV'].map(label =>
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
  const mapSectorOffsets = await sectorOffsets(page.getByRole('group', { name: 'MAP ACTION' }), 'NEW');
  await choose('NEW');
  await choose('NEW WAYPOINT');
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
  await expect(panel).toBeVisible();
  await page.mouse.click(100, 160);
  await expect(menu).toBeHidden();
  await expect(panel).toBeVisible();
  await marker.click();
  assert.deepEqual(await sectorOffsets(menu, 'WPT'), mapSectorOffsets);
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
  await chooseRenamed('VIEW');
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
  await choose('NEW');
  await choose('NEW WAYPOINT');
  const generated = generatedWaypoint(page);
  await expect(generated).toHaveCount(1);
  const marker = mapMarker(page, await generated.getAttribute('data-entity-id'));
  await markerAt(marker, creationPoint);
  const label = await generated.getByText(/^WP-[A-F0-9]{5}$/).innerText();
  const menu = page.getByRole('group', { name: label, exact: true });
  const details = page.getByRole('region', { name: label, exact: true });
  await details.getByRole('button', { name: 'Close', exact: true }).tap();
  const chooseMap = await mapMenu(page, creationPoint, tap, touch);
  await expect(menu).toBeHidden();
  await chooseMap('INFO');
  const positionPanel = page.getByRole('region', { name: 'Map position', exact: true });
  await expect(positionPanel).toBeVisible();
  await expect(menu).toBeHidden();
  await expect(details).toBeHidden();
  await positionPanel.getByRole('button', { name: 'Close', exact: true }).tap();
  await marker.tap();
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
  await choose('NEW');
  await choose('NEW WAYPOINT');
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
        const choose = await mapMenu(page, { x: 675, y: 605 }, (x, y) => page.mouse.click(x, y));
        await choose('VIEW');
        await choose('SHOW AIS');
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
      const details = page.getByRole('region', { name: 'SIM 201', exact: true });
      await expect(details.getByLabel('Position')).toHaveText(/^-?\d+\.\d+°, -?\d+\.\d+°$/);
      await expect(details.locator('dt')).toHaveText(['AZ TRUE', 'DIST', 'CRS TRUE', 'SPD']);
      await expect(details.locator('dd')).toHaveText([/^\d{3}°$/, /^\d+\.\d NM$/, '025°', '12 kt']);
      await expect(details.getByRole('button')).toHaveCount(1);
      const infoBox = await details.boundingBox();
      assert.ok(infoBox.width <= 248 && infoBox.height <= 96);
      assert.ok(width - (infoBox.x + infoBox.width) <= 16 && height - (infoBox.y + infoBox.height) <= 16);
      await expect(neutral.locator('rect')).toHaveCount(2);
      if (captureDirectory) await page.screenshot({ path: join(captureDirectory, `surface-selected-${width}.png`) });
      await details.getByRole('button', { name: 'Close' }).click();
      await expect(neutral.locator('rect')).toHaveCount(1);
      if (width === 1280) {
        const choose = await mapMenu(page, { x: 675, y: 605 }, (x, y) => page.mouse.click(x, y));
        await choose('VIEW');
        await choose('VECTORS');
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
  await expect(page.getByRole('region', { name: 'SIM 308', exact: true })).toContainText('0 kt');
});

test('local routes, Direct-To and simulated contact focus share the map without an external feed', async t => {
  const page = await openPage(t, { width: 1280, height: 800 });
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
  const routeName = routes.getByLabel('Route name', { exact: true });
  assert.ok((await routeName.boundingBox()).height >= 48);
  await routeName.fill('Demo loop');
  await routes.getByRole('button', { name: 'Rename route' }).click();
  for (const id of ['wp-1', 'wp-2']) {
    await routes.getByLabel('Route point').selectOption(id);
    await routes.getByRole('button', { name: 'Add waypoint' }).click();
  }
  const stops = routes.getByRole('list', { name: 'Route waypoints' }).getByRole('listitem');
  await expect(stops.nth(1)).toContainText(' NM · ETA ');
  await stops.nth(1).getByRole('button', { name: 'Up' }).click();
  await expect(stops.first()).toContainText('BRAVO');
  await expect(page.locator('path[stroke="#67e8f9"]')).toBeVisible();
  await page.reload();
  await openRoutes();
  await routes.getByLabel('Route shown on map').selectOption({ label: 'Demo loop' });
  await expect(stops.first()).toContainText('BRAVO');
  await routes.getByRole('button', { name: 'Delete route', exact: true }).click();
  await routes.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(stops).toHaveCount(2);
  await routes.getByRole('button', { name: 'Close', exact: true }).click();

  const waypoint = mapMarker(page, 'wp-1');
  await waypoint.focus();
  await waypoint.press('Enter');
  await page.getByRole('region', { name: 'G01', exact: true }).getByRole('button', { name: 'Direct-To' }).click();
  const direct = page.getByRole('region', { name: 'Direct-To' });
  await expect(direct).toContainText('G01');
  await expect(page.locator('path[stroke="#fbbf24"]')).toBeVisible();
  await direct.getByRole('button', { name: 'Cancel Direct-To' }).click();

  await runCommand(page, 'AIS', 'AIS', 'OFF');
  const contact = mapMarker(page, 'surface-201');
  const vector = contact.locator('line');
  await expect(vector).toHaveCount(1);
  const vectorLength = await vector.evaluate(line => line.getTotalLength());
  await contact.click();
  const menu = page.getByRole('group', { name: /^(SIM 201|SIM 201A)$/ });
  const choose = menuChooser(menu, (x, y) => page.mouse.click(x, y));
  await choose('TRACK');
  await choose('EDIT');
  const editor = page.getByRole('region', { name: /^Edit SIM 201A?$/ });
  await editor.getByLabel('Name').fill('SIM 201A');
  await editor.getByRole('button', { name: 'Save track' }).click();
  const inspector = page.getByRole('region', { name: 'SIM 201A', exact: true });
  await expect(inspector).toBeVisible();
  await expect(contact.getByText('SIM 201A N', { exact: true })).toBeVisible();
  await expect.poll(() => vector.evaluate(line => line.getTotalLength())).toBeCloseTo(vectorLength, 3);

  await contact.click();
  await choose('TRACK');
  await choose('EDIT');
  await editor.getByLabel('Identification').selectOption('Suspect');
  await editor.getByRole('button', { name: 'Save track' }).click();
  await expect(inspector).toContainText('12 kt');
  await expect(contact.getByText('SIM 201A S', { exact: true })).toBeVisible();
  await expect.poll(() => vector.evaluate(line => line.getTotalLength())).toBeCloseTo(vectorLength, 3);
  await contact.click();
  await choose('VIEW');
  await choose('FOCUS');
  const nav = page.getByRole('button', { name: /NAV Focus SIM 201A/ });
  await expect(nav).toBeVisible();
  await markerAt(contact, { x: 640, y: 400 });
  await nav.click();
  await expect(nav).toHaveCount(0);

  await qakToggle(page).click();
  await page.getByRole('button', { name: 'STAB H/C', exact: true }).click();
  await contact.click();
  await choose('VIEW');
  await choose('FOCUS');
  await expect(nav).toBeVisible();
  await markerAt(contact, { x: 640, y: 400 });
  await page.getByRole('button', { name: 'STAB GND', exact: true }).click();
  await expect(nav).toHaveCount(0);
  await markerAt(mapMarker(page, 'ownship'), { x: 640, y: 400 });
  await qakToggle(page).click();

  await contact.click();
  await choose('VIEW');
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

test('waypoint pie menu appends to a route, inserts on the chosen leg and starts Direct-To', async t => {
  const page = await openPage(t, { width: 1280, height: 800 });
  for (const [point, name] of [
    [{ x: 410, y: 310 }, 'TEST START'],
    [{ x: 850, y: 310 }, 'TEST VIA'],
    [{ x: 420, y: 590 }, 'TEST END'],
    [{ x: 825, y: 600 }, 'TEST MIDPOINT'],
  ]) {
    const choose = await mapMenu(page, point, (x, y) => page.mouse.click(x, y));
    await choose('NEW');
    await choose('NEW WAYPOINT');
    const waypoint = page.getByRole('region', { name: /^WP-/ });
    await waypoint.getByRole('button', { name: 'Edit', exact: true }).click();
    await waypoint.getByLabel('Name', { exact: true }).fill(name);
    await waypoint.getByRole('button', { name: 'Save waypoint', exact: true }).click();
    await page.getByRole('region', { name, exact: true }).getByRole('button', { name: 'Close', exact: true }).click();
  }

  async function chooseWaypointNavigation(label, action) {
    const marker = page.locator('.custom-entity-icon').filter({ has: page.getByText(label, { exact: true }) });
    await marker.click({ timeout: 5000 });
    const menu = page.getByRole('group', { name: label, exact: true });
    const choose = menuChooser(menu, (x, y) => page.mouse.click(x, y));
    await choose('NAV');
    await choose(action);
  }

  for (const point of ['TEST START', 'TEST VIA', 'TEST END']) {
    await chooseWaypointNavigation(point, 'ADD TO ROUTE');
    await expect(page.getByText(`${point} added to Route 1.`, { exact: true })).toBeVisible();
  }

  await chooseWaypointNavigation('TEST MIDPOINT', 'INSERT INTO ROUTE');
  const insert = page.getByRole('region', { name: 'Insert into route', exact: true });
  const routeLeg = insert.getByLabel('Route leg', { exact: true });
  const confirmInsert = insert.getByRole('button', { name: 'Insert into route', exact: true });
  await expect(confirmInsert).toBeDisabled();
  await routeLeg.selectOption({ label: '2. TEST VIA → TEST END' });
  await expect(insert.getByText('TEST VIA → TEST MIDPOINT → TEST END', { exact: true })).toBeVisible();
  await confirmInsert.click();
  await expect(page.getByText('TEST MIDPOINT inserted into Route 1.', { exact: true })).toBeVisible();

  const direct = page.getByRole('region', { name: 'Direct-To', exact: true });
  await chooseWaypointNavigation('TEST START', 'DIRECT-TO');
  await expect(direct).toContainText('TEST START');
  await expect(page.locator('path[stroke="#fbbf24"]')).toBeVisible();
  await direct.getByRole('button', { name: 'Cancel Direct-To', exact: true }).click();

  await chooseWaypointNavigation('TEST START', 'DIRECT-TO VIA');
  const via = page.getByRole('region', { name: 'Direct-To via', exact: true });
  await via.getByLabel('Intermediate waypoint', { exact: true }).selectOption({ label: 'TEST VIA' });
  await via.getByRole('button', { name: 'Start Direct-To', exact: true }).click();
  await expect(direct).toContainText('TEST VIA');
  const continuation = page.locator('path[stroke="#fde68a"]');
  await expect(continuation).toHaveAttribute('d', /^M.+L.+$/);
  const nextLeg = direct.getByRole('button', { name: 'Next leg', exact: true });
  await nextLeg.click();
  await expect(direct).toContainText('TEST START');
  await expect(nextLeg).toBeHidden();
  await expect(continuation).toHaveCount(0);
  await direct.getByRole('button', { name: 'Cancel Direct-To', exact: true }).click();

  const chooseMap = await mapMenu(page, { x: 930, y: 600 }, (x, y) => page.mouse.click(x, y));
  await chooseMap('NAV');
  await expectSectors(page.getByRole('group', { name: 'MAP ACTION' }), ['INFO', 'NEW', 'VIEW', 'NAV', 'DIRECT-TO HERE']);
  await chooseMap('DIRECT-TO HERE');
  await expect(direct).toContainText('Map position');
  await expect(page.locator('.leaflet-tooltip').filter({ hasText: 'Map position' })).toBeVisible();
  await page.getByRole('button', { name: /NAV Direct-To Map position.*Cancel guidance/ }).click();
  await expect(page.locator('path[stroke="#fde047"]')).toHaveCount(0);

  const base = mapMarker(page, 'apt-1');
  await base.focus();
  await base.press('Shift+F10');
  const baseMenu = page.getByRole('group', { name: 'BASE', exact: true });
  const chooseBase = menuChooser(baseMenu, (x, y) => page.mouse.click(x, y));
  await expectSectors(baseMenu, ['INFO', 'VIEW', 'NAV']);
  await chooseBase('NAV');
  await expectSectors(baseMenu, ['INFO', 'VIEW', 'NAV', 'DIRECT-TO', 'ADD TO ROUTE', 'INSERT INTO ROUTE']);
  await chooseBase('ADD TO ROUTE');
  await expect(page.getByText('BASE added to Route 1.', { exact: true })).toBeVisible();

  await page.reload();
  await qakToggle(page).click();
  await page.getByRole('button', { name: 'ROUTES', exact: true }).click();
  const routes = page.getByRole('region', { name: 'Routes', exact: true });
  await routes.getByLabel('Route shown on map').selectOption({ label: 'Route 1' });
  const stops = routes.getByRole('list', { name: 'Route waypoints' }).locator('li > p:first-child');
  await expect(stops).toHaveText(['1. TEST START', '2. TEST VIA', '3. TEST MIDPOINT', '4. TEST END', '5. BASE']);
});

test('a map hold creates a local fictional track and edits independent domain and identification fields', async t => {
  const page = await openPage(t, { width: 390, height: 844 }, { hasTouch: true });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const tap = (x, y) => page.touchscreen.tap(Math.round(x), Math.round(y));
  const point = { x: 110, y: 440 };
  const choose = await mapMenu(page, point, tap, touch);
  await choose('NEW');
  await choose('NEW TRACK');
  const editor = page.getByRole('region', { name: /^Edit TRACK-/ });
  await editor.getByLabel('Name').fill('Demo track');
  await editor.getByLabel('Domain').selectOption('Ground');
  await editor.getByLabel('Identification').selectOption('Friend');
  await editor.getByRole('button', { name: 'Save track' }).tap();
  const marker = page.locator('.custom-entity-icon').filter({ has: page.getByText('Demo track', { exact: true }) });
  await markerAt(marker, point);
  const box = page.getByRole('region', { name: 'Demo track', exact: true });
  await expect(box.locator('dd').nth(2)).toHaveText('—');
  await expect(box.locator('dd').nth(3)).toHaveText('—');
  await box.getByRole('button', { name: 'Close', exact: true }).tap();
  await marker.tap();
  const menu = page.getByRole('group', { name: 'Demo track', exact: true });
  const chooseTrack = menuChooser(menu, tap);
  await expectSectors(menu, ['INFO', 'TRACK', 'VIEW']);
  await chooseTrack('TRACK');
  await expectSectors(menu, ['INFO', 'TRACK', 'VIEW', 'EDIT']);
  await chooseTrack('EDIT');
  await expect(page.getByRole('region', { name: 'Edit Demo track' }).getByLabel('Identification')).toHaveValue('Friend');
});
