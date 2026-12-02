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

async function openPage(t, viewport, { hasTouch = false, controlTime = false } = {}) {
  const context = await browser.newContext({ viewport, hasTouch, geolocation: center,
    permissions: ['geolocation'], serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  if (controlTime) await page.clock.install();
  await page.goto(`${origin}/FakeMS/`);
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
  await expect(page.getByText('MAP ACTION', { exact: true })).toBeVisible();
  return async (label) => {
    const item = page.getByText(label, { exact: true });
    await expect(item).toBeVisible();
    const { x, y, width, height } = await item.boundingBox();
    await tap(x + width / 2, y + height / 2);
  };
}

async function markerAt(marker, point) {
  await expect.poll(async () => {
    const { x, y, width, height } = await marker.boundingBox();
    return Math.hypot(x + width / 2 - point.x, y + height / 2 - point.y);
  }).toBeLessThan(2);
}

test('desktop waypoint lifecycle keeps identity, validates coordinates and persists local changes', async t => {
  const page = await openPage(t, { width: 1280, height: 800 });
  const creationPoint = { x: 620, y: 565 };
  const choose = await mapMenu(page, creationPoint, (x, y) => page.mouse.click(x, y));
  await choose('DROP');
  await choose('WPT');
  const generated = generatedWaypoint(page);
  await expect(generated).toHaveCount(1);
  const id = await generated.getAttribute('data-entity-id');
  const marker = mapMarker(page, id);
  await markerAt(marker, creationPoint);
  await expect(marker.locator('circle')).toHaveCount(3);
  const panel = page.getByRole('region', { name: /^WP-/ });
  await panel.getByRole('button', { name: 'Edit' }).click();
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
  await details.getByRole('button', { name: 'Delete', exact: true }).click();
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
  const creationPoint = { x: 210, y: 590 };
  const choose = await mapMenu(page, creationPoint, tap, touch);
  await choose('DROP');
  await choose('WPT');
  const generated = generatedWaypoint(page);
  await expect(generated).toHaveCount(1);
  const marker = mapMarker(page, await generated.getAttribute('data-entity-id'));
  await markerAt(marker, creationPoint);
  const label = await generated.getByText(/^WP-[A-F0-9]{5}$/).innerText();
  await page.getByRole('button', { name: 'Close' }).tap();
  await marker.tap();
  await expect(page.getByRole('region', { name: label })).toContainText('Local waypoint');
  await page.getByRole('button', { name: 'Move', exact: true }).tap();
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
  await choose('DROP');
  await choose('WPT');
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
        await choose('TRACKS');
        await choose('SURFACE');
      } else {
        await runCommand(page, 'AIS', 'AIS', 'OFF');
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
      const details = page.getByRole('region', { name: 'Surface track 201' });
      await expect(details).toContainText('neutral · Simulated');
      await expect(neutral.locator('rect')).toHaveCount(2);
      if (captureDirectory) await page.screenshot({ path: join(captureDirectory, `surface-selected-${width}.png`) });
      await details.getByRole('button', { name: 'Close' }).click();
      await expect(neutral.locator('rect')).toHaveCount(1);
      if (width === 1280) {
        const choose = await mapMenu(page, { x: 675, y: 605 }, (x, y) => page.mouse.click(x, y));
        await choose('TRACKS');
        await choose('VECTOR');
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
