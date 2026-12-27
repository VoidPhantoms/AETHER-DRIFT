import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.env.AETHER_SITE_DIR || '.';
const port = Number(process.env.AETHER_VISUAL_PORT || 4208);
const baseUrl = `http://127.0.0.1:${port}`;
const artifactDir = process.env.AETHER_TEST_ARTIFACTS;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  if (artifactDir) await mkdir(artifactDir, { recursive: true });
  const server = spawn('python3', ['-m', 'http.server', String(port), '--directory', root], { stdio: 'ignore' });
  let browser;

  try {
    const deadline = Date.now() + 12000;
    let reachable = false;
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`${baseUrl}/`);
        if (response.ok) { reachable = true; break; }
      } catch {}
      await sleep(100);
    }
    if (!reachable) throw new Error('Visual-effects test server did not become reachable.');

    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--enable-unsafe-swiftshader']
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto(`${baseUrl}/?e2e=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.__AETHER_BOOT_STARTED === true, null, { timeout: 25000 });
    await page.waitForFunction(() => {
      const loader = document.querySelector('#loadingScreen');
      return loader && getComputedStyle(loader).display === 'none';
    }, null, { timeout: 45000 });

    const initial = await page.evaluate(() => window.__AETHER_VISUAL_STATE?.() ?? null);
    if (!initial) throw new Error('Visual-effects diagnostics were not initialized.');
    if (!(initial.exposure <= 1.0 && initial.bloom.strength <= 0.61 &&
          initial.bloom.threshold >= 0.88 && initial.bodyEnvMapIntensity <= 0.85)) {
      throw new Error(`Car glare reduction was not applied: ${JSON.stringify(initial)}`);
    }
    if (!(initial.headlights.length === 2 && initial.headlights.every(value => value <= 93) &&
          initial.nitroLight <= 20.1 && initial.underglow <= 8.1)) {
      throw new Error(`Vehicle/nitro lights exceed their visual limits: ${JSON.stringify(initial)}`);
    }
    if (initial.smoke?.mode !== 'textured-expanding-cloud-points' || initial.smoke.capacity !== 160) {
      throw new Error(`Textured smoke system was not installed: ${JSON.stringify(initial.smoke)}`);
    }
    console.log(`PASS car light balance: exposure ${initial.exposure}, bloom ${initial.bloom.strength}, body reflection ${initial.bodyEnvMapIntensity}`);
    console.log(`PASS nitro brightness caps: headlights ${initial.headlights.join('/')}, underglow ${initial.underglow}, nitro light ${initial.nitroLight}`);

    await page.locator('#startBtn').click();
    await page.waitForFunction(() => window.__AETHER_DEBUG_STATE?.().mode === 'race', null, { timeout: 20000 });
    const startingStep = await page.evaluate(() => window.__AETHER_DEBUG_STATE().fixedStepCount);

    await page.evaluate(() => {
      const controls = [
        ['throttle', 941],
        ['drift', 942],
        ['boost', 943]
      ];
      for (const [name, pointerId] of controls) {
        const button = document.querySelector(`[data-control="${name}"]`);
        if (!button) throw new Error(`Missing ${name} touch control`);
        button.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId,
          pointerType: 'touch', isPrimary: true
        }));
      }
    });

    await page.waitForFunction((baseStep) => {
      const debug = window.__AETHER_DEBUG_STATE?.();
      const visual = window.__AETHER_VISUAL_STATE?.();
      return debug?.fixedStepCount >= baseStep + 360 && visual?.smoke?.active >= 4;
    }, startingStep, { timeout: 180000, polling: 40 });

    const active = await page.evaluate(() => window.__AETHER_VISUAL_STATE());
    if (!(active.smoke.active >= 4 && active.smoke.active <= active.smoke.capacity &&
          active.nitroLight <= 20.1 && active.underglow <= 14.1)) {
      throw new Error(`Drift/nitro smoke or light limits failed during gameplay: ${JSON.stringify(active)}`);
    }

    await page.evaluate(() => {
      for (const [name, pointerId] of [['throttle', 941], ['drift', 942], ['boost', 943]]) {
        document.querySelector(`[data-control="${name}"]`)?.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, cancelable: true, pointerId,
          pointerType: 'touch', isPrimary: true
        }));
      }
    });

    if (artifactDir) {
      await page.screenshot({
        path: join(artifactDir, 'aether-car-balanced-lighting-smoke-nitro.png'),
        fullPage: false,
        animations: 'disabled'
      });
    }
    if (errors.length) throw new Error(`Visual-effects browser errors: ${errors.join('; ')}`);
    console.log(`PASS textured smoke in motion: ${active.smoke.active}/${active.smoke.capacity} active clouds while drift and nitro are held`);
    await context.close();
  } finally {
    await browser?.close().catch(() => {});
    server.kill('SIGTERM');
  }
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
