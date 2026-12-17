import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { WebSocketServer } from 'ws';

const [waypoint] = JSON.parse(readFileSync(
  new URL('../test/fixtures/uci-geographic.json', import.meta.resolve('@flightworks/sigma-contracts/uci-geographic')),
  'utf8',
));
const coordinates = { latitude: 34.0522, longitude: -118.2437 };
waypoint.OpPoint.MessageHeader.SystemID.UUID = '4c09af13-87c1-4e5e-8919-a77199d5e6c0';
Object.assign(waypoint.OpPoint.MessageData.PointChoice.Point.Position.FixedPoint, {
  Latitude: coordinates.latitude * Math.PI / 180, Longitude: coordinates.longitude * Math.PI / 180,
});
const markerSelector = '[data-entity-id^="uci:"]';
const subscription = 'sigma-waypoints';
const info = {
  version: '1.0',
  server_id: 'test-cal',
  system_label: 'Synthetic waypoint provider',
  uuids: {
    system: '4c09af13-87c1-4e5e-8919-a77199d5e6c0',
    service: '74a2139f-5d12-4cbc-8e22-8def213d88cc',
  },
};

test('FakeMS receives native read-only waypoints over OWP, applies removal and resubscribes on reload', async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  const sockets = new WebSocketServer({
    server: server.httpServer,
    path: '/FakeMS/oms',
    handleProtocols: protocols => protocols.has('owp') ? 'owp' : false,
  });
  const frames = [];
  let client;
  sockets.on('connection', peer => {
    client = peer;
    peer.on('message', raw => {
      const frame = raw.toString();
      frames.push(frame);
      if (frame.startsWith('INIT ')) peer.send('INFO ' + JSON.stringify(info));
    });
  });

  const browser = await chromium.launch({ executablePath: process.env.SIGMA_CHROMIUM });
  try {
    const port = server.httpServer.address().port;
    const origin = 'http://127.0.0.1:' + port;
    const context = await browser.newContext({
      permissions: ['geolocation'], geolocation: coordinates, serviceWorkers: 'block',
    });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort());
    const page = await context.newPage();
    await page.goto(origin + '/FakeMS/');
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator(markerSelector)).toHaveCount(0);
    assert.equal(client, undefined);

    await page.goto(origin + '/FakeMS/?sigma=oms');
    await expect.poll(() => frames.length).toBe(2);
    assert.equal(frames[0].slice(0, 5), 'INIT ');
    assert.deepEqual(JSON.parse(frames[0].slice(5)), {
      versions: ['1.0'], schema: '002.6.0', service_id: 'fakems-waypoints', verbose: false,
    });
    assert.equal(frames[1], 'SUB sigma-waypoints OpPoint sigma.waypoint');
    const send = (id, data) => client.send('MSG ' + id + ' ' + JSON.stringify(data));

    const live = structuredClone(waypoint);
    live.OpPoint.MessageHeader.Mode = 'LIVE';
    live.OpPoint.MessageData.OpPointID.UUID = '8b20513d-9797-4ec8-9268-efa70655de71';
    send(subscription, live);
    const unknown = structuredClone(live);
    unknown.OpPoint.MessageHeader.Mode = 'SIMULATION';
    unknown.OpPoint.MessageHeader.SystemID.UUID = '7c46c0d0-985a-4bf8-ac0f-7359ea2a3ae7';
    unknown.OpPoint.MessageData.OpPointID.DescriptiveLabel = 'Unknown producer';
    send(subscription, unknown);
    send('another-subscription', {
      OpPoint: { ...waypoint.OpPoint, MessageData: live.OpPoint.MessageData },
    });
    const displayedWaypoint = structuredClone(waypoint);
    // Keep the received marker clear of the other simulated symbols for pointer testing.
    displayedWaypoint.OpPoint.MessageData.PointChoice.Point.Position.FixedPoint.Longitude -= 0.006;
    send(subscription, displayedWaypoint);
    const marker = page.locator(markerSelector).first();
    await expect(marker.getByText('Synthetic waypoint', { exact: true })).toBeVisible();
    await expect(page.locator(markerSelector)).toHaveCount(1);
    const received = page.locator('.custom-entity-icon', { has: marker });
    await received.click();
    const menu = page.getByRole('group', { name: 'Synthetic waypoint' });
    await expect(menu).toBeVisible();
    const waypointSector = await menu.getByText('WPT', { exact: true }).boundingBox();
    await page.mouse.click(waypointSector.x + waypointSector.width / 2, waypointSector.y + waypointSector.height / 2);
    await expect(menu.getByText('NEW HERE', { exact: true })).toBeVisible();
    await expect(menu.getByText(/^(EDIT|MOVE|DELETE)$/)).toHaveCount(0);
    await page.mouse.click(40, 250);
    await expect(menu).toBeHidden();
    await received.focus();
    await received.press('Enter');
    const readOnly = page.getByRole('region', { name: 'Synthetic waypoint' });
    await expect(readOnly).toContainText('Received waypoint · Read only');
    await expect(readOnly.getByRole('button',{name:'Close',exact:true})).toBeVisible();
    await expect(readOnly.getByRole('button')).toHaveText(['', 'Add to route', 'Direct-To']);
    await expect(marker.locator('circle')).toHaveCount(3);
    const xPosition = () => marker.evaluate(element => element.getBoundingClientRect().x);
    const before = await xPosition();

    const update = structuredClone(displayedWaypoint);
    update.OpPoint.ObjectState = 'UPDATED';
    update.OpPoint.MessageHeader.Timestamp = '2026-11-29T12:00:01Z';
    update.OpPoint.MessageData.OpPointID.DescriptiveLabel = 'Synthetic waypoint updated';
    update.OpPoint.MessageData.PointChoice.Point.Position.FixedPoint.Longitude += 0.001;
    send(subscription, update);
    await expect(marker.getByText('Synthetic waypoint updated', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Synthetic waypoint updated' })).toBeVisible();
    assert.equal(frames.length, 2);
    await expect.poll(xPosition).not.toBe(before);

    send(subscription, displayedWaypoint);
    const next = structuredClone(waypoint);
    next.OpPoint.MessageData.OpPointID.UUID = '4a349823-2617-412d-810a-43bf77bfbe74';
    next.OpPoint.MessageData.OpPointID.DescriptiveLabel = 'Second synthetic waypoint';
    send(subscription, next);
    await expect(page.locator(markerSelector)).toHaveCount(2);
    await expect(marker.getByText('Synthetic waypoint updated', { exact: true })).toBeVisible();

    const removal = structuredClone(update);
    removal.OpPoint.ObjectState = 'REMOVED';
    removal.OpPoint.MessageHeader.Timestamp = '2026-11-29T12:00:02Z';
    send(subscription, removal);
    await expect(page.locator(markerSelector)).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'Synthetic waypoint updated' })).toBeHidden();
    send(subscription, update);
    next.OpPoint.ObjectState = 'UPDATED';
    next.OpPoint.MessageHeader.Timestamp = '2026-11-29T12:00:03Z';
    next.OpPoint.MessageData.OpPointID.DescriptiveLabel = 'Second synthetic waypoint updated';
    send(subscription, next);
    await expect(marker.getByText('Second synthetic waypoint updated', { exact: true })).toBeVisible();
    await expect(page.locator(markerSelector)).toHaveCount(1);

    const previousClient = client;
    await page.reload();
    await expect.poll(() => frames.filter(frame => frame.startsWith('SUB ')).length).toBe(2);
    assert.notEqual(client, previousClient);
    send(subscription, next);
    await expect(marker.getByText('Second synthetic waypoint updated', { exact: true })).toBeVisible();
    await expect(page.locator(markerSelector)).toHaveCount(1);
    assert.ok(frames.every(frame => !frame.startsWith('PUB ')));
    await expect(page.locator('[title^="Active:"]')).toHaveAttribute('title', 'Active: HEADING UP');
    await context.close();
  } finally {
    await browser.close();
    for (const socket of sockets.clients) socket.terminate();
    await new Promise(resolve => sockets.close(resolve));
    await server.close();
  }
});
