import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

const baselineUrl = process.env.FAKEMS_BASELINE_URL;
const coordinates = { latitude: 34.0522, longitude: -118.2437 };

async function openPage(browser, url, viewport, hasTouch = false) {
  const context = await browser.newContext({
    viewport, hasTouch, permissions: ['geolocation'], geolocation: coordinates, serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(url).origin
    ? route.continue()
    : route.abort());
  await page.addInitScript(() => {
    window.parityVibrations = [];
    Object.defineProperty(navigator, 'vibrate', {
      value: value => { window.parityVibrations.push(value); return true; },
    });
  });
  await page.goto(url);
  await expect(page.locator('.leaflet-container')).toBeVisible();
  return { page, context };
}

function presentation(locator) {
  return locator.evaluate(element => {
    const style = getComputedStyle(element);
    const { x, y, width, height } = element.getBoundingClientRect();
    return {
      bounds: [x, y, width, height].map(value => Math.round(value)),
      color: style.color,
      background: style.backgroundColor,
      outline: style.borderColor,
      touchAction: style.touchAction,
      zIndex: style.zIndex,
    };
  });
}

async function screenshotDigest(locator) {
  // Compare the controls against the same opaque background in both builds.
  const image = await locator.screenshot({ animations: 'disabled',
    style: '.leaflet-container { background: #112233 !important } .leaflet-container > * { visibility: hidden !important }',
  });
  return createHash('sha256').update(image).digest('hex');
}

async function desktopJourney(browser, url, legacy = false) {
  const { page, context } = await openPage(browser, url, { width: 1280, height: 800 });
  try {
    const compass = page.locator('[title^="Active:"]');
    await expect(compass).toHaveAttribute('title', 'Active: HEADING UP');
    const toolbar = await presentation(compass);
    // The surrounding PWs cast different shadows outside the round compass.
    const compassImage = await screenshotDigest(compass.locator('svg'));
    await compass.click();
    await expect(compass).toHaveAttribute('title', 'Active: NORTH UP');
    await compass.click();

    await page.mouse.move(250, 440);
    await page.mouse.down();
    await page.mouse.move(1180, 440, { steps: 16 });
    await page.mouse.up();
    const ghost = page.locator('div.cursor-pointer').filter({ has: page.locator('svg.lucide-chevron-up') }).first();
    await expect(ghost).toBeVisible();
    await page.getByTitle('Recenter Map on Ownship').click();
    await expect(ghost).toBeHidden();
    await expect(compass).toHaveAttribute('title', 'Active: HEADING UP');

    await page.mouse.move(550, 565);
    await page.mouse.down();
    await expect(page.locator('svg[viewBox="0 0 140 140"]')).toBeVisible();
    const radial = page.getByText('MAP ACTION', { exact: true });
    await expect(radial).toBeVisible();
    await page.mouse.up();
    await expect(radial).toBeVisible();
    const radialTitle = await presentation(radial);
    await page.keyboard.press('Escape');
    // The pre-SDK menu required a click outside. The current menu supports Escape.
    if (legacy) {
      await expect(radial).toBeVisible();
      await page.mouse.click(1060, 165);
    }
    await expect(radial).toBeHidden();

    const input = page.getByPlaceholder(/^Type a command/);
    await page.keyboard.press('Control+k');
    await expect(input).toBeFocused();
    const palette = await presentation(page.locator('ul').filter({ has: page.locator('li[draggable]') }));
    await input.fill('N45');
    await expect(page.getByText(/Complete format/).first()).toBeVisible();
    await input.fill('cos45');
    await expect(page.getByText(/cos\(45\) = 0\.7071/)).toBeVisible();
    const panel = input.locator('xpath=../..');
    await expect.poll(() => panel.locator('li').evaluateAll(rows => rows.map(row => {
      const style = getComputedStyle(row);
      return [style.opacity, style.transform];
    }))).toEqual([['1', 'none'], ['1', 'none']]);
    const paletteImage = await screenshotDigest(panel);

    await input.fill('North Up');
    const result = page.locator('li').filter({ hasText: 'North Up' }).first();
    const transfer = await page.evaluateHandle(() => new DataTransfer());
    await result.dispatchEvent('dragstart', { dataTransfer: transfer });
    const payload = await transfer.evaluate(value => JSON.parse(value.getData('application/json')));
    assert.equal(payload.id, 'mode-nup');
    await page.locator('.leaflet-container').dispatchEvent('drop', { dataTransfer: transfer });
    await expect(compass).toHaveAttribute('title', 'Active: NORTH UP');
    await transfer.dispose();

    await input.fill('Heading Up');
    // Wait for outgoing suggestions to leave the palette before measuring the swipe target.
    await expect(result).toHaveCount(0);
    const headingResult = page.locator('li').filter({ hasText: 'Heading Up' }).first();
    await headingResult.click({ trial: true });
    const { x, y, height } = await headingResult.boundingBox();
    await page.mouse.move(x + 60, y + height / 2);
    await page.mouse.down();
    for (const distance of [24, 56, 92, 132, 175]) {
      await page.mouse.move(x + 60 + distance, y + height / 2);
      await page.waitForTimeout(32);
    }
    await page.mouse.up();
    await expect(compass).toHaveAttribute('title', 'Active: HEADING UP');
    await expect(input).toBeHidden();

    await page.keyboard.press('Control+k');
    await input.fill('Synthetic parity note');
    await expect(page.getByText(/^SAVE:/)).toBeVisible();
    await input.press('Enter');
    await expect(input).toBeHidden();
    await page.reload();
    await page.keyboard.press('Control+k');
    await expect(page.getByText('Synthetic parity note', { exact: true })).toBeVisible();
    await input.press('Escape');
    await expect(input).toBeHidden();
    return { toolbar, radialTitle, palette, compassImage, paletteImage, payload };
  } finally {
    await context.close();
  }
}

async function touchJourney(browser, url, legacy = false) {
  const { page, context } = await openPage(browser, url, { width: 1024, height: 768 }, true);
  try {
    const cdp = await context.newCDPSession(page);
    const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const radial = page.getByText('MAP ACTION', { exact: true });
    await touch('touchStart', [{ x: 500, y: 540 }]);
    // Detect mounting on the next animation frame so release lands inside the reference grace period.
    await page.waitForFunction(() => document.body.innerText.includes('MAP ACTION'));
    await touch('touchEnd');
    await expect(radial).toBeVisible();
    await page.touchscreen.tap(920, 160);
    await expect(radial).toBeHidden();

    await touch('touchStart', [{ x: 500, y: 540 }]);
    const vibration = await page.evaluate(() => window.parityVibrations);
    await touch('touchCancel');
    // 5d528c2 continues a canceled hold. The SDK explicitly cancels pending
    // holds, so verify the historical difference instead of requiring a ghost menu.
    if (legacy) {
      await expect(radial).toBeVisible();
      await page.touchscreen.tap(920, 160);
    } else {
      await page.waitForTimeout(1100);
      assert.deepEqual(await page.evaluate(() => window.parityVibrations), vibration);
    }
    await expect(radial).toBeHidden();

    await touch('touchStart', [{ x: 460, y: 520, id: 1 }, { x: 560, y: 520, id: 2 }]);
    await touch('touchMove', [{ x: 407, y: 515, id: 1 }, { x: 613, y: 515, id: 2 }]);
    await touch('touchEnd');
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator('.leaflet-zoom-anim')).toHaveCount(0);
    const zoom = await page.locator('img.leaflet-tile[src^="https://"]').last().evaluate(image => new URL(image.src).pathname.split('/')[1]);
    // Clear a hold that might have opened during the legacy Leaflet pinch before testing palette.
    if (await radial.isVisible()) await page.touchscreen.tap(920, 160);

    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder(/^Type a command/);
    await input.fill('North Up');
    const row = page.locator('li').filter({ hasText: 'North Up' }).first();
    await row.click({ trial: true });
    const box = await row.boundingBox();
    const start = { x: Math.round(box.x + 60), y: Math.round(box.y + box.height / 2) };
    await touch('touchStart', [start]);
    for (const distance of [24, 56, 92, 132, 175]) {
      await touch('touchMove', [{ x: start.x + distance, y: start.y }]);
      // Let the motion library process each input frame before delivering the next touch event.
      await page.waitForTimeout(32);
    }
    await touch('touchEnd');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const compass = page.locator('[title^="Active:"]');
    // The pinned pre-SDK build may require a tap after swiping. The current
    // palette contract requires execution on release, without a fallback tap.
    if (legacy && await input.isVisible()) await row.tap();
    await expect(compass).toHaveAttribute('title', 'Active: NORTH UP');
    await expect(input).toBeHidden();
    return { vibration, zoom };
  } finally {
    await context.close();
  }
}

test('FakeMS SDK integration preserves desktop and touch interactions and presentation', { skip: !baselineUrl }, async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  const browser = await chromium.launch({ executablePath: process.env.SIGMA_CHROMIUM });
  try {
    const port = server.httpServer.address().port;
    const candidateUrl = 'http://127.0.0.1:' + port + '/FakeMS/?nav=sim';
    const desktopBaseline = await desktopJourney(browser, baselineUrl, true);
    const desktopAdoption = await desktopJourney(browser, candidateUrl);
    assert.deepEqual(desktopAdoption, desktopBaseline);
    const touchBaseline = await touchJourney(browser, baselineUrl, true);
    const touchAdoption = await touchJourney(browser, candidateUrl);
    assert.deepEqual(touchAdoption, touchBaseline);
  } finally {
    await browser.close();
    await server.close();
  }
});
