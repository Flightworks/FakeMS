import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { build, preview } from 'vite';

test('Bootstrap PWA starts and creates waypoints offline without touching a sibling cache', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'fakems-bootstrap-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const outDir = join(directory, 'dist');
  const base = '/bootstrap-fakems/';
  await build({ base, mode: 'bootstrap', build: { outDir }, logLevel: 'error' });
  let denial;
  const server = await preview({
    plugins: [{
      name: 'review-auth-response',
      configurePreviewServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.url === base+'index.html') {
            response.writeHead(308, {Location:base});
            return response.end();
          }
          if (!denial || !request.url.startsWith(base)) return next();
          response.writeHead(denial, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
          response.end('Access denied');
        });
      },
    }],
    base,
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0, strictPort: true },
  });
  t.after(() => server.close());
  const { port } = server.httpServer.address();
  const origin = `http://127.0.0.1:${port}`;
  const appUrl = origin + base;
  const context = await chromium.launchPersistentContext(join(directory, 'profile'), {
    executablePath: process.env.SIGMA_CHROMIUM,
    hasTouch: true, viewport: { width: 390, height: 844 },
    geolocation: { latitude: 34.05, longitude: -118.23 },
    permissions: ['geolocation'],
  });
  t.after(() => context.close());
  const externalRequests = [];
  await context.route('**/*', route => {
    const url = route.request().url();
    if (new URL(url).origin === origin) return route.continue();
    externalRequests.push(url);
    return route.abort();
  });

  const page = await context.newPage();
  await page.goto(origin + '/sibling/');
  await page.evaluate(async () => {
    const cache = await caches.open('bootstrap-sibling-shell');
    await cache.put('/sibling/index.html', new Response('sibling app'));
    await caches.open('fake-ms:/bootstrap-fakems/:shell:old');
  });
  await page.goto(appUrl);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), appUrl);
  const session = await context.newCDPSession(page);
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors, []);
  const { manifest } = await session.send('Page.getAppManifest');
  assert.equal(manifest.id, appUrl);
  assert.equal(manifest.startUrl, appUrl);
  assert.equal(manifest.scope, appUrl);

  assert.equal(await page.evaluate(async () => (await caches.match(location.href))?.redirected), false);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.fakems-offline-grid .leaflet-tile').first()).toBeVisible();
  await expect(page.getByText('Natural Earth · Overview')).toBeVisible();
  const colors = await page.locator('.fakems-offline-grid canvas').evaluateAll(tiles => {
    const samples = new Set();
    for (const tile of tiles) {
      const { data } = tile.getContext('2d').getImageData(0, 0, tile.width, tile.height);
      for (let i = 0; i < data.length; i += 64) samples.add(data[i]);
    }
    return samples.size;
  });
  assert.ok(colors > 10, 'the offline atlas draws geographic detail');
  await page.getByRole('button', {name: /NAV SIM/}).tap();
  const nav = page.getByRole('region', {name: 'Simulation settings'});
  await nav.getByRole('spinbutton', {name: /Speed/}).fill('95');
  const diagramKey = nav.getByRole('button', {name: 'Diagram'});
  await diagramKey.tap();
  const diagram = page.getByRole('dialog', {name: /Sigma-Sensors/});
  const image = diagram.getByRole('img');
  await expect(image).toBeVisible();
  await image.evaluate(node => node.decode());
  await diagram.getByRole('button', {name: 'Zoom in'}).tap();
  await expect.poll(() => image.evaluate(node => node.clientWidth)).toBeGreaterThan(390);
  await page.keyboard.press('Escape');
  await expect(diagram).toBeHidden();
  await expect(diagramKey).toBeFocused();
  await expect(nav.getByRole('spinbutton', {name: /Speed/})).toHaveValue('95');
  await nav.getByRole('button', {name: 'Close navigation'}).tap();
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder(/^Type a command/);
  await input.fill('WPT 34.049, -118.231 Offline Point');
  await expect(page.getByText('CREATE WAYPOINT Offline Point', { exact: true })).toBeVisible();
  await input.press('Enter');
  const marker = page.locator('[data-entity-id^="wp-"]').getByText('Offline Point', { exact: true });
  await expect(marker).toBeVisible();
  const waypointPanel = page.getByRole('region', { name: 'Offline Point', exact: true });
  await waypointPanel.getByRole('button', { name: 'Delete', exact: true }).click();
  const confirm = waypointPanel.getByRole('button', { name: 'Delete waypoint', exact: true });
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('fakems.bootstrap.geographic.v2/') && key.endsWith('/removed')) {
        Storage.prototype.setItem = write;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      return write.call(this, key, value);
    };
  });
  await confirm.click();
  await expect(page.getByText('Could not save or restore the geographic exchange.')).toBeVisible();
  await expect(confirm).toBeVisible();
  await expect(marker).toBeVisible();
  await page.reload();
  await expect(marker).toBeVisible();
  await page.goto(appUrl + '?sigma=oms');
  await expect(page.locator('.fakems-offline-grid .leaflet-tile').first()).toBeVisible();
  await expect(marker).toBeVisible();
  assert.equal(await page.evaluate(() => caches.has('fake-ms:/bootstrap-fakems/:shell:old')), false);
  assert.equal(await page.evaluate(async () => {
    const cache = await caches.open('bootstrap-sibling-shell');
    return (await cache.match('/sibling/index.html'))?.text();
  }), 'sibling app');
  await expect(page.locator('.range-ring').first()).toHaveText('5 NM');
  await page.getByRole('button', { name: /Mission Idle/i }).tap();
  await page.getByRole('button', { name: 'Routes', exact: true }).tap();
  await page.getByText('Use sample route').tap();
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await page.clock.install();
  await page.getByRole('button', { name: 'Start rehearsal' }).tap();
  const panel = page.getByRole('region', { name: 'Mission rehearsal' });
  await expect(panel).toContainText('WEST → NORTH');
  await page.clock.fastForward(18_000);
  await expect(panel).toContainText('NORTH → EAST');
  await page.clock.fastForward(60_000);
  await expect(panel).toContainText('All 3 stops reached');
  await panel.getByRole('button', { name: 'Replay' }).tap();
  await expect(panel).toContainText('WEST → NORTH');
  await panel.getByRole('button', { name: 'Exit' }).tap();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await expect(marker).toBeVisible();
  await expect(page.locator('[data-entity-id^="wp-demo-"]')).toHaveCount(3);
  await page.getByRole('button', { name: 'Quick access' }).tap();
  await page.getByRole('button', { name: /^VER v/ }).tap();
  const links = page.getByRole('navigation', { name: 'Catalogues' });
  await expect(links.getByRole('link', {name: /HMI catalogue/})).toHaveAttribute('href', '?hmi=catalog');
  await expect(links.getByRole('link', {name: /Track symbols/})).toHaveAttribute('href', '?symbols=catalog');
  await page.goto(appUrl + '?symbols=catalog');
  await expect(page.getByRole('heading', {name: 'Track symbols'})).toBeVisible();
  await expect(page.locator('.leaflet-container')).toHaveCount(0);
  await page.getByRole('heading', {name: 'Frames to judge'}).scrollIntoViewIfNeeded();
  await expect(page.getByRole('heading', {name: 'Frames to judge'})).toBeInViewport();
  await page.getByRole('link', {name: 'HMI catalogue'}).tap();
  await expect(page.getByRole('button', {name: 'Collections'})).toBeVisible();
  await page.getByRole('link', {name: 'Track symbols'}).tap();
  await expect(page.getByRole('heading', {name: 'Track symbols'})).toBeVisible();
  await context.setOffline(false);
  for (denial of [401, 403]) {
    const response = await page.goto(appUrl);
    assert.equal(response.status(), denial);
    await expect(page.locator('body')).toContainText('Access denied');
  }
  assert.deepEqual(externalRequests, []);
});
