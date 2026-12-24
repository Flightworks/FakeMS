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

async function openPage(t, viewport, { hasTouch = false, controlTime = false, geolocation = center, search = '' } = {}) {
  const context = await browser.newContext({ viewport, hasTouch, geolocation,
    permissions: ['geolocation'], serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  if (controlTime) await page.clock.install();
  await page.goto(`${origin}/FakeMS/${search}`);
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.getByText('Natural Earth · Overview')).toBeVisible();
  if (!new URLSearchParams(search).has('nav')) await expect(page.locator('.gps-readout')).toContainText('GPS ±');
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
  const result = page.getByRole('option').filter({ has: page.getByText(label, { exact: true }) });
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
  const sectors = await Promise.all(['TOOLS', 'WPT', 'INFO', 'NAV', 'PLAN'].map(label =>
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
  await choose('WPT');
  await choose('NEW');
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
  await expect(menu.getByText('VIEW')).toHaveCount(0);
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
  await chooseRenamed('NAV');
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
  await expect(waypointMarkers(page)).toHaveCount(0);
  await expect(marker).toHaveCount(0);
});

test('touch waypoint drop and move work on a phone-sized viewport', async t => {
  const page = await openPage(t, { width: 390, height: 844 }, { hasTouch: true });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const tap = (x, y) => page.touchscreen.tap(Math.round(x), Math.round(y));
  const creationPoint = { x: 98, y: 590 };
  const choose = await mapMenu(page, creationPoint, tap, touch);
  await choose('WPT');
  await choose('NEW');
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
});

test('palette creates validated static points and map placement compensates for heading-up rotation', async t => {
  const page = await openPage(t, { width: 1280, height: 800 }, { controlTime: true, search: '?tracks=fixtures' });
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder(/^Type a command/);
  await input.fill('WPT 34, -181 Invalid');
  await expect(page.getByText('WPT <latitude>, <longitude> [name]', { exact: true })).toBeVisible();
  await input.press('Enter');
  await expect(waypointMarkers(page)).toHaveCount(0);
  await runCommand(page, 'WPT 34.045, -118.230 Fictional Point', 'CREATE WAYPOINT Fictional Point');
  await expect(page.getByRole('region', { name: 'Fictional Point' })).toContainText('-118.23000°');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByText('REAL', { exact: true }).click();
  await page.getByRole('button', { name: 'SIM', exact: true }).click();
  const toolbox = page.getByText('Sim Toolbox', { exact: true });
  const inputs = toolbox.locator('../..').getByRole('spinbutton');
  await expect(page.getByRole('button', { name: /NAV SIM/ })).toBeVisible();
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
  await choose('WPT');
  await choose('NEW');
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
      const page = await openPage(t, { width, height }, { hasTouch, controlTime: width === 1280, search: '?nav=sim&tracks=fixtures' });
      await expect(page.locator('[data-entity-id^="surface-"]')).toHaveCount(0);
      if (width === 1280) {
        const choose = await mapMenu(page, { x: 675, y: 605 }, (x, y) => page.mouse.click(x, y));
        await choose('VIEW');
        await choose('SHOW AIS');
      } else {
        await expect(page.getByRole('button', { name: /^AIS/ })).toHaveCount(1);
        const toggle = qakToggle(page);
        await toggle.tap();
        const qak = page.getByRole('group', { name: 'Quick Access Keys' });
        await page.getByRole('button', { name: 'AIS OFF' }).tap();
        const aisOn = page.getByRole('button', { name: 'AIS ON' });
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
      if (width === 390) {
        const close = page.getByRole('button', { name: 'Close actions' });
        const hit = await close.boundingBox();
        const box = await neutral.boundingBox();
        const separation = Math.hypot(hit.x + hit.width / 2 - box.x - box.width / 2,
          hit.y + hit.height / 2 - box.y - box.height / 2);
        assert.ok(separation < 6 || separation >= 200, 'the clamped fan leaves the selected symbol visible');
        if (captureDirectory) await page.screenshot({ path: join(captureDirectory, 'edge-contact.png') });
      }
      await menuChooser(page.getByRole('group', { name: 'SIM 201' }), hasTouch
        ? (x, y) => page.touchscreen.tap(Math.round(x), Math.round(y))
        : (x, y) => page.mouse.click(x, y))('INFO');
      const details = page.getByRole('region', { name: 'Surface track 201' });
      await expect(details).toContainText('neutral · Simulated');
      await expect(neutral.locator('rect')).toHaveCount(2);
      if (captureDirectory) await page.screenshot({ path: join(captureDirectory, `surface-selected-${width}.png`) });
      await details.getByRole('button', { name: 'Close' }).click();
      await expect(neutral.locator('rect')).toHaveCount(2);
      await expect(page.locator('.hook-box')).toContainText('SIM 201');
      if (hasTouch) await page.touchscreen.tap(width - 28, 180);
      else await page.mouse.click(width - 28, 180);
      await expect(neutral.locator('rect')).toHaveCount(1);
      if (width === 1280) {
        const choose = await mapMenu(page, { x: 675, y: 605 }, (x, y) => page.mouse.click(x, y));
        await choose('VIEW');
        await choose('VECTORS');
        await expect(tracks.locator('line')).toHaveCount(0);
        // Both the viewport and contact move in SIM. Measure against a fixed waypoint.
        const relativeY = async () => (await neutral.boundingBox()).y - (await mapMarker(page, 'wp-1').boundingBox()).y;
        const initialY = await relativeY();
        await page.clock.runFor(60_000);
        await expect.poll(relativeY).toBeLessThan(initialY);
      }
      await runCommand(page, 'AIS', 'AIS', 'ON');
      await expect(tracks).toHaveCount(0);
    });
  }
});

test('the AIS PW shows simulated tracks at the current pan and zoom', async t => {
  const page = await openPage(t, { width: 900, height: 700 }, { search: '?nav=sim&tracks=fixtures' });
  await expect(page.getByRole('button', { name: /^AIS/ })).toHaveCount(1);
  await qakToggle(page).click();
  const qak = page.getByRole('group', { name: 'Quick Access Keys' });
  const off = page.getByRole('button', { name: 'AIS OFF' });
  const on = page.getByRole('button', { name: 'AIS ON' });
  const trackIds = ['surface-201', 'surface-202', 'surface-203', 'surface-204'];
  await off.click();
  await expect(on).toBeVisible();
  for (const id of trackIds) await expect(mapMarker(page, id)).toBeInViewport({ ratio: 1 });
  await on.click();

  await page.mouse.move(380, 500);
  await page.mouse.down();
  await page.mouse.move(550, 525, { steps: 10 });
  await page.mouse.up();
  await page.mouse.wheel(0, -600);
  await expect.poll(() => page.locator('img.leaflet-tile[src^="https://"]').last().evaluate(tile =>
    Number(new URL(tile.src).pathname.split('/')[1]))).toBeGreaterThan(9);

  await off.click();
  await expect(on).toBeVisible();
  for (const id of trackIds) await expect(mapMarker(page, id)).toBeInViewport({ ratio: 1 });
  await on.click();
  await expect(off).toBeVisible();
  await expect(page.locator('[data-entity-id^="surface-"]')).toHaveCount(0);
});

test('the simulation toolbox keeps Apply All inside a short viewport', async t => {
  const page = await openPage(t, { width: 900, height: 700 }, { search: '?nav=sim' });
  await page.getByRole('group', { name: 'Permanent Widgets' }).getByRole('button', { name: /NAV/ }).click();
  const panel = page.getByRole('region', { name: 'Simulation settings' });
  const panelBox = await panel.boundingBox();
  assert.ok(panelBox.y >= 0 && panelBox.y + panelBox.height <= 700, 'the toolbox must stay inside the viewport');
  const apply = panel.getByRole('button', { name: 'Apply All' });
  await expect(apply).toBeInViewport({ ratio: 1 });
  assert.equal(await panel.locator('.tool-content').evaluate(el => el.scrollTop), 0);
  const applyBox = await apply.boundingBox();
  assert.ok(applyBox.y >= panelBox.y && applyBox.y + applyBox.height <= panelBox.y + panelBox.height, 'Apply All must fit inside the toolbox');
  assert.ok(applyBox.y >= 0 && applyBox.y + applyBox.height <= 700, 'Apply All must be visible immediately');
});

test('a denser synthetic set hides overlapping amplifiers and keeps the selected contact readable', async t => {
  const page = await openPage(t, { width: 1024, height: 768 }, { search: '?nav=sim&tracks=dense' });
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
  const page = await openPage(t, { width: 1280, height: 800 }, { search: '?nav=sim&tracks=fixtures' });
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
  await routes.getByRole('button',{name:'Edit route name'}).click();
  const routeName = routes.getByLabel('Route name', { exact: true });
  assert.ok((await routeName.boundingBox()).height >= 48);
  await routeName.fill('Demo loop');
  await routes.getByRole('button', { name: 'Rename route' }).click();
  for (const id of ['wp-1', 'wp-2']) {
    await routes.getByLabel('Local waypoint').selectOption(id);
    await routes.getByRole('button', { name: 'Add waypoint' }).click();
  }
  const stops = routes.getByRole('list', { name: 'Route waypoints' }).getByRole('listitem');
  await expect(stops.nth(1)).toContainText(' NM · ETA ');
  await stops.nth(1).locator('.route-grip').dragTo(stops.first().locator('.route-grip'));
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
  await contact.click();
  const menu = page.getByRole('group', { name: 'SIM 201', exact: true });
  const choose = menuChooser(menu, (x, y) => page.mouse.click(x, y));
  await choose('INFO');
  const inspector = page.getByRole('region', { name: 'Surface track 201' });
  await inspector.getByLabel('Classification').selectOption('suspect');
  await expect(inspector).toContainText('suspect · Simulated');
  await expect(inspector.getByText(/^Fixture age/)).toBeVisible();
  await inspector.getByRole('button', { name: 'Direct-To' }).click();
  await expect(direct).toContainText('SIM 201');
  await direct.getByRole('button', { name: 'Cancel Direct-To' }).click();
  await contact.click();
  await choose('NAV');
  await choose('FOCUS');
  const nav = page.getByRole('button', { name: /NAV Focus SIM 201/ });
  await expect(nav).toBeVisible();
  await markerAt(contact, { x: 640, y: 400 });
  await nav.click();
  await expect(nav).toHaveCount(0);

  await page.mouse.move(520, 510);
  await page.mouse.down();
  await page.mouse.move(560, 540, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTitle('Recenter Map on Ownship')).toBeVisible();
  await contact.click();
  await choose('NAV');
  await choose('FOCUS');
  await expect(nav).toBeVisible();
  await markerAt(contact, { x: 640, y: 400 });
  await qakToggle(page).click();
  await page.getByRole('button', { name: 'STAB GND', exact: true }).click();
  await expect(nav).toHaveCount(0);
  await markerAt(mapMarker(page, 'ownship'), { x: 640, y: 400 });

  await contact.click();
  await choose('VIEW');
  await choose('HIDE');
  await expect(contact).toHaveCount(0);

  await openRoutes();
  await stops.nth(1).getByRole('button', { name: /^Remove / }).click();
  await expect(stops).toHaveCount(1);
  await expect(page.locator('path[stroke="#67e8f9"]')).toHaveCount(0);
  await routes.getByRole('button', { name: 'Delete route', exact: true }).click();
  await routes.getByRole('button', { name: 'Confirm route deletion' }).click();
  await expect(routes.getByLabel('Route shown on map')).toHaveCount(0);
});

test('pie menu assembles a local mission and rehearsal restores the original map position', async t => {
  const page = await openPage(t, { width: 1100, height: 760 }, { search: '?nav=sim' });
  const button = name => page.getByRole('button', { name, exact: true });
  const launch = page.getByRole('group', { name: 'Stabilized map' });
  await launch.focus();
  await launch.press('Shift+F10');
  const menu = page.getByRole('dialog', { name: 'MAP ACTION' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(launch).toBeFocused();
  const tap = (x, y) => page.mouse.click(x, y);
  const first = { x: 360, y: 430 };
  const choose = await mapMenu(page, first, tap);
  await choose('PLAN');
  await choose('ADD TO ROUTE');
  await expect(page.getByRole('button', { name: /Mission/ })).toContainText('1 stop');
  await runCommand(page, 'ROUTES', 'ROUTES');
  await expect(button('Start rehearsal')).toHaveCount(0);
  await button('Close').click();
  await launch.press('Shift+F10');
  await menu.getByRole('button', { name: /PLAN/ }).press('Enter');
  await menu.getByRole('button', { name: 'ADD TO ROUTE' }).press('Enter');
  await expect(page.getByRole('button', { name: /Mission/ })).toContainText('2 stops');
  await runCommand(page, 'ROUTES', 'ROUTES');
  await button('Start rehearsal').click();
  await button('Pause').click();
  const panel = page.getByRole('region', { name: 'Mission rehearsal' });
  await expect(panel).toContainText('Paused');
  const progress = panel.getByRole('progressbar');
  const value = await progress.getAttribute('value');
  await page.getByRole('button', { name: /Playback speed 30/ }).click();
  await expect(page.getByRole('button', { name: /Playback speed 1×/ })).toBeVisible();
  await expect(progress).toHaveAttribute('value', value);
  await button('Resume').click();
  await expect.poll(() => progress.getAttribute('value')).not.toBe(value);
  await button('Exit').click();
  await expect(panel).toHaveCount(0);
  await button('Close').click();
  await markerAt(mapMarker(page, 'ownship'), { x: 550, y: 380 });
  await expect(generatedWaypoint(page)).toHaveCount(2);
  await page.reload();
  await runCommand(page, 'ROUTES', 'ROUTES');
  await expect(page.getByLabel('Route shown on map')).toHaveValue(/^route-/);
  await expect(page.getByRole('list', { name: 'Route waypoints' }).getByRole('listitem')).toHaveCount(2);
});

test('waypoint NAV turns SIM, tactical mode aligns immediately and cancels in one tap', async t => {
  const page = await openPage(t, { width: 1100, height: 800 }, { search: '?nav=sim' });
  await page.locator('[title^="Active:"]').click();
  await page.mouse.move(550,400);
  await page.mouse.wheel(0,-360);
  await page.waitForTimeout(600);
  const point = mapMarker(page,'wp-1');
  const menu = page.getByRole('group',{name:'G01', exact:true});
  const choose = menuChooser(menu,(x,y)=>page.mouse.click(x,y));
  await point.click();
  await choose('NAV');
  await choose('DIRECT-TO');
  const strip = page.getByRole('region',{name:'Direct-To'});
  await expect(strip).toContainText('G01');
  await expect(page.locator('.own-box')).not.toContainText('HDG 000');
  await strip.getByRole('button').click();
  await point.click({delay:1100});
  await choose('NAV');
  await choose('TACT DCT');
  await expect(strip).toContainText('TACT DCT');
  await expect(page.locator('.own-box')).toContainText(/HDG 0[34]\d/);
  await strip.getByRole('button').click();
  await expect(strip).toHaveCount(0);
});

test('object stops and touch reorder persist without publishing a duplicate waypoint',async t=>{
  const page=await openPage(t,{width:1100,height:800},{hasTouch:true,search:'?nav=sim'});
  const press=name=>page.getByRole('button',{name,exact:true}).tap();
  const open=async()=>{await press('Quick access');await press('ROUTES')};
  await page.mouse.move(550,400);
  await page.mouse.wheel(0,-195);
  await page.waitForTimeout(500);
  await mapMarker(page,'apt-1').tap();
  const choose=menuChooser(page.getByRole('group',{name:'BASE',exact:true}),(x,y)=>page.touchscreen.tap(Math.round(x),Math.round(y)));
  await choose('PLAN');await choose('ADD TO ROUTE');
  await open();
  for(const id of ['wp-1','en-1','wp-2']){
    await page.getByLabel('Local waypoint or object').selectOption(id);
    await press('Add waypoint');
  }
  const rows=page.locator('.route-list li');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('BASE');
  const box=await rows.nth(2).locator('.route-grip').boundingBox();
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y?[{x:box.x+22,y}]:[]});
  await touch('touchStart',box.y+24);
  for(const dy of [10,30,60,90,104]) await touch('touchMove',box.y+24-dy);
  await touch('touchEnd');
  await expect(rows.first()).toContainText('HOSTILE 1');
  await rows.first().locator('.route-grip').press('ArrowDown');
  await expect(rows.first()).toContainText('BASE');
  await page.reload();await open();
  await expect(rows.nth(1)).toContainText('HOSTILE 1');
  await expect(waypointMarkers(page)).toHaveCount(2);
  await page.waitForTimeout(360);
  if(captureDirectory) await page.screenshot({path:join(captureDirectory,'routes.png')});
  await page.setViewportSize({width:390,height:844});
  await expect(rows.last()).toBeInViewport({ratio:1});
  if(captureDirectory) await page.screenshot({path:join(captureDirectory,'routes-mobile.png')});
});

test('number shortcuts follow the open ring and restore hidden contacts in reverse order', async t => {
  const page = await openPage(t, { width: 1280, height: 800 }, { search: '?nav=sim&tracks=fixtures' });
  const launch = page.getByRole('group', { name: 'Stabilized map' });
  const menu = page.getByRole('dialog');
  const press = key => page.keyboard.press(key);
  await page.getByRole('button', { name: 'AIS OFF' }).click();
  for (const id of ['surface-201', 'surface-202']) {
    await mapMarker(page, id).click();
    await expect(menu.getByText('TRACK')).toHaveCount(0);
    await press('Control+2');
    await expect(menu.getByText('HIDE', { exact: true })).toHaveCount(0);
    await press('2');
    await expect(menu.getByText('HIDE', { exact: true })).toHaveCount(0);
    await press('3');
    await expect(menu.getByText('HIDE', { exact: true })).toBeVisible();
    await press('1');
    await expect(mapMarker(page, id)).toHaveCount(0);
  }
  for (const id of ['surface-202', 'surface-201']) {
    await launch.press('Shift+F10');
    await press('3');
    await expect(menu.getByText('UNHIDE')).toBeVisible();
    await press('4');
    await expect(mapMarker(page, id)).toBeVisible();
    if (id === 'surface-202') await expect(mapMarker(page, 'surface-201')).toHaveCount(0);
  }
  await launch.press('Shift+F10');
  await press('3');
  await expect(menu.getByText('DET')).toBeVisible();
  await expect(menu.getByText('UNHIDE')).toHaveCount(0);
  await press('Escape');
  await launch.press('Shift+F10');
  await press('2');
  await press('1');
  await expect(generatedWaypoint(page)).toHaveCount(1);
});

test('AIS starts empty, keeps one status key and never falls back to fixtures on signal loss', async t => {
  const page = await openPage(t, { width: 1024, height: 768 }, { search: '?nav=sim' });
  const button = name => page.getByRole('button', { name });
  const key = button(/^AIS\b/);
  const synthetic = page.locator('[data-entity-id^="surface-"]');
  const vessels = page.locator('[data-entity-id^="ais-"]');
  await expect(key).toHaveCount(1);
  await key.click();
  await expect(key).toHaveAccessibleName('AIS ON');
  await expect(synthetic).toHaveCount(0);
  await expect(vessels).toHaveCount(0);
  const { readFile } = await import('node:fs/promises');
  const sample = await readFile('public/samples/ais-demo.nmea', 'utf8');
  let stream;
  await page.routeWebSocket('wss://ais.openwaters.io/v1/stream', socket => {
    stream = socket;
    socket.onMessage(() => socket.send(JSON.stringify({ nmea: sample.trim().split(/\r?\n/) })));
  });
  await button(/NAV SIM/).click();
  await button(/Live AIS · Open Waters/).click();
  await expect(key).toHaveAccessibleName('AIS LIVE 5');
  await expect(vessels).toHaveCount(5);
  await expect(synthetic).toHaveCount(0);
  await key.click();
  await expect(key).toHaveAccessibleName('AIS OFF');
  await expect(vessels).toHaveCount(0);
  await key.click();
  await expect(vessels).toHaveCount(5);
  await stream.close();
  await expect(key).toHaveAccessibleName('AIS FAIL');
  await expect(key).toHaveAttribute('title', 'AIS feed lost');
  await expect(synthetic).toHaveCount(0);
});

test('cutting the live AIS feed keeps acquired tracks until TTL expiry', async t => {
  const page = await openPage(t, { width: 1024, height: 768 }, { search: '?nav=sim' });
  const button = name => page.getByRole('button', { name });
  const vessels = page.locator('[data-entity-id^="ais-"]');
  const key = button(/^AIS\b/);
  await key.click();
  await expect(key).toHaveAccessibleName('AIS ON');
  const { readFile } = await import('node:fs/promises');
  const sample = await readFile('public/samples/ais-demo.nmea', 'utf8');
  let stream;
  await page.routeWebSocket('wss://ais.openwaters.io/v1/stream', socket => {
    stream = socket;
    socket.onMessage(() => socket.send(JSON.stringify({ nmea: sample.trim().split(/\r?\n/) })));
  });
  await button(/NAV SIM/).click();
  await button(/Live AIS · Open Waters/).click();
  await expect(key).toHaveAccessibleName('AIS LIVE 5');
  await expect(vessels).toHaveCount(5);
  // Couper le lien live : la réception s'arrête, les pistes déjà acquises
  // restent affichées et expirent par TTL (~120 s) au lieu de disparaître.
  await button(/Stop live AIS/).click();
  await expect(key).toHaveAccessibleName('AIS PAUSED 5');
  await expect(vessels).toHaveCount(5);
  // Rallumer le lien : la réception reprend, les pistes sont toujours là.
  await button(/Live AIS · Open Waters · Toulon/).click();
  await expect(vessels).toHaveCount(5);
  await stream.close();
});

test('explicit NMEA import replaces the opt-in display fixtures', async t => {
  const page = await openPage(t, { width: 1024, height: 768 }, { search: '?nav=sim&tracks=fixtures' });
  const key = page.getByRole('button', { name: /^AIS\b/ });
  await key.click();
  await expect(page.locator('[data-entity-id^="surface-"]')).toHaveCount(4);
  await page.getByRole('button', { name: /NAV SIM/ }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import NMEA' }).click();
  await (await chooser).setFiles('public/samples/ais-demo.nmea');
  await expect(key).toHaveAccessibleName('AIS NMEA 5');
  await expect(page.locator('[data-entity-id^="surface-"]')).toHaveCount(0);
  await expect(page.locator('[data-entity-id^="ais-"]')).toHaveCount(5);
});

test('transparent centre keeps a selected contact visible and dismisses without clearing it', async t => {
  const page = await openPage(t, { width: 1280, height: 800 }, { hasTouch: true, search: '?nav=sim&tracks=fixtures' });
  await page.getByRole('button', { name: 'AIS OFF' }).tap();
  const marker = mapMarker(page, 'surface-201');
  await marker.tap();
  const menu = page.getByRole('dialog', { name: 'SIM 201' });
  const close = menu.getByRole('button', { name: 'Close actions' });
  await expect(close).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(close).toHaveCSS('font-size', '0px');
  const hit = await close.boundingBox();
  assert.ok(hit.width >= 44 && hit.height >= 44);
  const x = hit.x + hit.width / 2, y = hit.y + hit.height / 2;
  await markerAt(marker, { x, y });
  if (captureDirectory) await page.screenshot({ path: join(captureDirectory, "contact-menu.png") });
  await page.touchscreen.tap(x, y);
  await expect(menu).toBeHidden();
  await expect(page.locator('.hook-box')).toContainText('SIM 201');
  await marker.tap();
  await menu.getByRole('button', { name: 'TOOLS' }).press('Enter');
  await menu.getByRole('button', { name: 'CPA/TCPA' }).press('Enter');
  const motion = page.getByRole('dialog', { name: 'Relative motion' });
  await expect(motion).toContainText('SIM 201');
  await expect(motion.getByRole('button', { name: 'Calculate' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(motion).toBeHidden();
});

test('area search and alert previews never commit changes', async t => {
  const page = await openPage(t, { width: 390, height: 844 }, { search: '?nav=sim' });
  const menu = page.getByRole('dialog');
  const choose = name => menu.getByRole('button', {name, exact: true}).press('Enter');
  await page.getByRole('group', {name:'Stabilized map'}).press('Shift+F10');
  await choose('WPT');
  await choose('AREA');
  await choose('PLAN');
  await choose('SEARCH PATTERN');
  await expect(menu.getByRole('button', {name:'Generate route'})).toBeDisabled();
  await menu.getByLabel('Pattern').fill('Demo');
  await choose('Close');
  await page.getByRole('button', {name:/ALERT PREVIEW/}).click();
  await expect(menu.getByRole('button', {name:'Acknowledge'})).toBeDisabled();
  await choose('Close');
  await expect(generatedWaypoint(page)).toHaveCount(0);
});

test('a hold on a displayed route opens insertion for the designated leg without appending a stop', async t => {
  const page = await openPage(t, {width:1280, height:800}, {search:'?nav=sim'});
  const tap = (x, y) => page.mouse.click(x, y);
  for (const x of [350, 850]) {
    const choose = await mapMenu(page, {x, y:x === 350 ? 560 : 640}, tap);
    await choose('PLAN');
    await choose('ADD TO ROUTE');
  }
  const line = page.locator('path[stroke="#67e8f9"]');
  await expect(line).toBeVisible();
  const middle = await line.evaluate(path => {
    const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
    return {x:point.x, y:point.y};
  });
  const choose = await mapMenu(page, middle, tap);
  await choose('EDIT');
  await choose('INSERT WPT');
  const dialog = page.getByRole('dialog', {name:'Insert waypoint'});
  await expect(dialog).toContainText('Leg 1');
  await expect(dialog.getByRole('button', {name:'Insert on leg'})).toBeDisabled();
  await dialog.getByRole('button', {name:'Close'}).click();
  await expect(page.getByRole('button', {name:/Mission/})).toContainText('2 stops');
});

test('NAV uses the same gestures for exercise and received AIS contacts', async t => {
  const page = await openPage(t, { width: 1024, height: 768 }, {
    search: '?nav=real&tracks=fixtures', hasTouch: true,
    geolocation: { latitude: 43.116, longitude: 5.955, accuracy: 6 },
  });
  const menu = page.getByRole('dialog');
  const sectorLayout = () => menu.locator('[data-ring="outer"]').evaluateAll(choices =>
    choices.map(button => [button.innerText.trim(), button.style.left, button.style.top]));
  await expect(page.locator('.gps-readout')).toContainText('43.11600');
  await page.getByRole('button', { name: 'AIS OFF' }).tap();
  await mapMarker(page, 'surface-201').tap();
  await page.keyboard.press('5');
  await expect(menu.getByText('FOCUS')).toBeVisible();
  const local = await sectorLayout();
  await page.keyboard.press('Escape');
  await page.locator('input[accept*="nmea"]').setInputFiles('public/samples/ais-demo.nmea');
  const received = mapMarker(page, 'ais-227001001');
  await expect(received).toBeInViewport();
  await received.tap();
  await page.keyboard.press('Shift+F10');
  await expect(menu).toHaveCount(1);
  await expect(menu.getByText('TRACK')).toHaveCount(0);
  await page.keyboard.press('5');
  await expect(menu.getByText('FOCUS')).toBeVisible();
  const external = await sectorLayout();
  assert.deepEqual(external, local);
  await expect(menu.getByText('CLASSIFY')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await received.tap();
  await page.keyboard.press('4');
  const identity = page.getByLabel('Classification · local only');
  await identity.selectOption('suspect');
  await expect(identity).toHaveValue('suspect');
  await page.getByRole('region',{name:/track 227001001/}).getByRole('button',{name:'Close'}).click();
  await received.tap();
  await page.keyboard.press('5');
  await page.keyboard.press('4');
  await expect(page.getByRole('button', { name: /NAV Focus SIM CARGO 01/ })).toBeVisible();
  await expect(received).toBeVisible();
});

test('ownship hold preserves the six map sectors and the waypoint action', async t => {
  const page = await openPage(t, { width: 1024, height: 768 }, { search: '?nav=sim', hasTouch: true });
  const menu = page.getByRole('dialog');
  await page.getByRole('group', { name: 'Stabilized map' }).press('Shift+F10');
  const reference = await sectorOffsets(menu);
  await page.keyboard.press('Escape');
  await page.touchscreen.tap(512, 384);
  await expect(menu.getByText('WPT', { exact: true })).toBeVisible();
  await expect(menu.getByText('VIEW')).toBeVisible();
  assert.deepEqual(await sectorOffsets(menu), reference);
  await page.keyboard.press("Escape");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 512, y: 384 }] });
  await expect(menu).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(menu.getByText('WPT', { exact: true })).toBeVisible();
  await expect(menu.getByText('VIEW')).toBeVisible();
  assert.deepEqual(await sectorOffsets(menu), reference);
  await page.keyboard.press('2');
  await expect(menu.getByText('NEW HERE')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(generatedWaypoint(page)).toHaveCount(0);
});

test('hiding a track cannot turn the DET gesture into UNHIDE', async t => {
  const page = await openPage(t, { width: 1024, height: 768 }, { search: '?nav=sim&tracks=fixtures', hasTouch: true });
  const launch = page.getByRole('group', { name: 'Stabilized map' });
  const menu = page.getByRole('dialog');
  const sector = async label => {
    const button = menu.getByText(label, { exact: true }).locator('..');
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
  };
  const tap = async label => page.touchscreen.tap(...await sector(label));
  const openView = async () => {
    await launch.press('Shift+F10');
    await tap('VIEW');
    return Promise.all(['HIDE AIS', 'VECTORS', 'DET'].map(sector));
  };
  await page.getByRole('button', { name: 'AIS OFF' }).tap();
  const before = await openView();
  await expect(menu.getByText('0 HIDDEN')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const track = mapMarker(page, 'surface-201');
  await track.tap();
  await tap('VIEW');
  await tap('HIDE');
  await expect(track).toHaveCount(0);
  assert.deepEqual(await openView(), before);
  await page.touchscreen.tap(...before[2]);
  await expect(menu).toHaveCount(0);
  await expect(track).toHaveCount(0);
  await openView();
  await tap('UNHIDE');
  await expect(track).toBeVisible();
});

test('local drawings keep geometry across reload and support AIRPLAN, undo and delete', async t => {
  const page = await openPage(t,{width:1280,height:800},{search:'?nav=sim',hasTouch:true});
  const menu=page.getByRole('dialog');
  const open=async (sector,action)=>{
    await page.getByRole('group',{name:'Stabilized map'}).press('Shift+F10');
    for(const name of [sector,action]) await menu.getByRole('button',{name,exact:true}).press('Enter');
  };
  const button=name=>page.getByRole('button',{name,exact:true});
  await open('WPT','LINE');
  await page.getByLabel('Drawing name').fill('Boundary');
  await expect(button('Save drawing')).toBeDisabled();
  await page.touchscreen.tap(460,550);
  await expect(button('Save drawing')).toBeEnabled();
  await button('Undo').tap();
  await expect(button('Save drawing')).toBeDisabled();
  await page.touchscreen.tap(460,550);
  await page.touchscreen.tap(720,610);
  await page.getByLabel('Use as').selectOption('area');
  await button('Save drawing').tap();
  await expect(page.getByText('Boundary',{exact:true})).toBeVisible();
  await open('WPT','CIRCLE');
  await page.touchscreen.tap(480,600);
  await expect(page.getByLabel('Radius · NM')).not.toHaveValue('');
  await page.getByLabel('Radius · NM').fill('10');
  await page.getByLabel('Drawing name').fill('Bravo');
  await page.getByLabel('Use as').selectOption('airplan');
  await button('Save drawing').tap();
  await page.reload();
  await expect(page.getByText('AIRPLAN · Bravo · IN')).toBeVisible();
  await open('PLAN','DRAWINGS');
  await button('Boundary').tap();
  await expect(page.getByRole('status').filter({hasText:'3 points'})).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await button('Delete').tap();
  await expect(page.getByText('Boundary',{exact:true})).toHaveCount(0);
});

test('air track INFO edits identity and refreshes the symbol', async t => {
  const page=await openPage(t,{width:1280,height:800},{search:'?nav=sim'});
  const marker=mapMarker(page,'en-1');
  await marker.press('Enter');
  const identity=page.getByLabel('Classification');
  await identity.selectOption('friend');
  await expect(identity).toHaveValue('friend');
  await expect(marker.locator('svg[role=img]')).toHaveAttribute('aria-label',/friend/i);
  await expect(marker).toContainText('RADAR 1');
});
