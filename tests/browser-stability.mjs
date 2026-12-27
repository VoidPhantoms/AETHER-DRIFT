import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const root = process.env.AETHER_SITE_DIR || '.';
const port = Number(process.env.AETHER_STABILITY_PORT || 4174);
const baseUrl = `http://127.0.0.1:${port}`;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function ready(page) {
  await page.waitForFunction(() => window.__AETHER_BOOT_STARTED === true, null, { timeout: 25000 });
  await page.waitForFunction(() => {
    const loader = document.querySelector('#loadingScreen');
    return loader && getComputedStyle(loader).display === 'none';
  }, null, { timeout: 45000 });
}

async function main() {
  const server = spawn('python3', ['-m', 'http.server', String(port), '--directory', root], { stdio: 'ignore' });
  let browser;
  try {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      try { const response = await fetch(`${baseUrl}/`); if (response.ok) break; } catch {}
      await sleep(100);
    }
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--enable-unsafe-swiftshader']
    });
    const context = await browser.newContext({ viewport: { width: 800, height: 1280 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    // Use the production-default Pro setup to reproduce the player's ordinary race profile.
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${baseUrl}/?e2e=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await ready(page);

    // Start from the production-default Pro race profile.
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => window.__AETHER_DEBUG_STATE?.().mode === 'race', null, { timeout: 20000 });

    const samples = await page.evaluate(async () => {
      const throttle = document.querySelector('[data-control="throttle"]');
      const start = performance.now();
      const targetSteps = [336, 426, 600];
      const values = [];
      let target = 0;
      throttle.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 811, pointerType: 'touch', isPrimary: true
      }));
      while (target < targetSteps.length && performance.now() - start < 180_000) {
        await new Promise(resolve => setTimeout(resolve, 40));
        const state = window.__AETHER_DEBUG_STATE();
        if (target < targetSteps.length && state.fixedStepCount >= targetSteps[target]) {
          const elapsed = (performance.now() - start) / 1000;
          const v = state.vehicle;
          values.push({
            elapsed, simulatedSeconds: state.fixedStepCount / 60,
            speed: v.speed, progressSpeed: v.progressSpeed, distance: v.distance,
            position: v.position, velocity: v.velocity, rotation: v.rotation,
            wheelContacts: v.wheels.filter(w => w.inContact).length,
            speedLimit: state.speedLimit, stabilityRecoveries: v.stabilityRecoveries
          });
          target += 1;
        }
      }
      throttle.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 811, pointerType: 'touch', isPrimary: true
      }));
      return values;
    });

    if (samples.length !== 3) throw new Error(`Missing stability-window samples: ${JSON.stringify(samples)}`);
    for (const [index, sample] of samples.entries()) {
      const expectedSimulationTime = [5.6, 7.1, 10.0][index];
      if (sample.simulatedSeconds < expectedSimulationTime) {
        throw new Error(`Physics checkpoint ${index + 1} ran early: ${JSON.stringify(sample)}`);
      }
      const planar = Math.hypot(sample.velocity.x, sample.velocity.z);
      const upY = 1 - 2 * (sample.rotation.x ** 2 + sample.rotation.z ** 2);
      if (!Number.isFinite(sample.speed) || sample.speed < 0 || sample.speed > sample.speedLimit + 0.25 ||
          sample.progressSpeed < 0 || planar > sample.speedLimit + 2.75 ||
          sample.position.y < 0.5 || sample.position.y > 1.8 ||
          sample.wheelContacts < 3 || upY < 0.98) {
        throw new Error(`Pro stability regression at ${sample.elapsed.toFixed(2)}s: ${JSON.stringify(sample)}`);
      }
    }
    if (!(samples[1].distance > samples[0].distance && samples[2].distance > samples[1].distance)) {
      throw new Error(`Pro forward progress stopped in the 5.6–10s window: ${JSON.stringify(samples)}`);
    }

    await page.evaluate(() => {
      window.__AETHER_E2E_SET_LANE_OFFSET(0);
      window.__AETHER_E2E_SET_VELOCITY({ x: 0, y: 0, z: -20 });
      document.querySelector('[data-control="left"]').dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 921, pointerType: 'touch', isPrimary: true
      }));
    });
    await page.waitForFunction(() => {
      const lane = window.__AETHER_DEBUG_STATE()?.vehicle?.laneOffset;
      return Number.isFinite(lane) && lane < -1.2;
    }, null, { timeout: 4000 });
    await page.evaluate(() => document.querySelector('[data-control="left"]').dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId: 921, pointerType: 'touch', isPrimary: true
    })));
    const leftLane = await page.evaluate(() => window.__AETHER_DEBUG_STATE().vehicle);
    if (Math.abs(leftLane.laneOffset) > leftLane.maxLaneOffset + 0.1 || leftLane.trackPathError > 0.02) {
      throw new Error(`Left lane change left the track: ${JSON.stringify(leftLane)}`);
    }

    await page.evaluate(() => document.querySelector('[data-control="right"]').dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId: 922, pointerType: 'touch', isPrimary: true
    })));
    await page.waitForFunction((initial) => {
      const lane = window.__AETHER_DEBUG_STATE()?.vehicle?.laneOffset;
      return Number.isFinite(lane) && lane > initial + 1.2;
    }, leftLane.laneOffset, { timeout: 4000 });
    await page.evaluate(() => document.querySelector('[data-control="right"]').dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId: 922, pointerType: 'touch', isPrimary: true
    })));
    const rightLane = await page.evaluate(() => window.__AETHER_DEBUG_STATE().vehicle);
    if (Math.abs(rightLane.laneOffset) > rightLane.maxLaneOffset + 0.1 || rightLane.trackPathError > 0.02) {
      throw new Error(`Right lane change left the track: ${JSON.stringify(rightLane)}`);
    }

    await page.evaluate(() => window.__AETHER_E2E_SET_VELOCITY({ x: 0, y: 0, z: 1421 }));
    await page.waitForTimeout(180);
    const guarded = await page.evaluate(() => window.__AETHER_DEBUG_STATE());
    const guardedPlanar = Math.hypot(guarded.vehicle.velocity.x, guarded.vehicle.velocity.z);
    if (guarded.vehicle.forwardSpeed < -0.05 || guarded.vehicle.speed < 0 ||
        guarded.vehicle.progressSpeed < 0 || guarded.vehicle.forwardSpeed > guarded.speedLimit + 0.25 ||
        Math.abs(guarded.vehicle.laneOffset) > guarded.vehicle.maxLaneOffset + 0.1 ||
        guarded.vehicle.trackPathError > 0.02 || guardedPlanar > guarded.speedLimit + 2.75) {
      throw new Error(`Backward impulse or track departure was not contained: ${JSON.stringify(guarded.vehicle)}`);
    }
    if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
    console.log(`PASS forward-only driving, spline lane changes, 5.6–10s simulated acceleration window and backward-impulse containment: ${JSON.stringify({ samples, leftLane: leftLane.laneOffset, rightLane: rightLane.laneOffset, guardedPlanar, stabilityRecoveries: guarded.vehicle.stabilityRecoveries })}`);
    await context.close();
  } finally {
    await browser?.close().catch(() => {});
    server.kill('SIGTERM');
  }
}
main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
