import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.env.AETHER_SITE_DIR || '.';
const port = Number(process.env.AETHER_PHONE_PORT || 4207);
const baseUrl = `http://127.0.0.1:${port}`;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const artifactDir = process.env.AETHER_TEST_ARTIFACTS;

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
    if (!reachable) throw new Error('Phone viewport test server did not become reachable.');

    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--enable-unsafe-swiftshader']
    });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${baseUrl}/?e2e=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.__AETHER_BOOT_STARTED === true, null, { timeout: 25000 });
    await page.waitForFunction(() => {
      const loader = document.querySelector('#loadingScreen');
      return loader && getComputedStyle(loader).display === 'none';
    }, null, { timeout: 45000 });
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => window.__AETHER_DEBUG_STATE?.().mode === 'race', null, { timeout: 20000 });
    await page.waitForFunction(() => {
      const controls = document.querySelector('#touchControls');
      return controls && !controls.hidden && getComputedStyle(controls).display !== 'none';
    }, null, { timeout: 10000 });

    const profiles = [
      { label: 'phone-portrait-compact', width: 320, height: 720 },
      { label: 'phone-portrait-standard', width: 390, height: 844 },
      { label: 'phone-landscape-compact', width: 568, height: 320 },
      { label: 'phone-landscape-standard', width: 844, height: 390 }
    ];
    for (const profile of profiles) {
      await page.setViewportSize({ width: profile.width, height: profile.height });
      await page.evaluate(() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      ));
      const result = await page.evaluate(() => {
        const viewport = { width: innerWidth, height: innerHeight };
        const root = document.querySelector('#touchControls');
        const bounds = root.getBoundingClientRect();
        const controls = [...root.querySelectorAll('[data-control]')].map(element => {
          const rect = element.getBoundingClientRect();
          return {
            name: element.dataset.control,
            left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
            width: rect.width, height: rect.height,
            visible: getComputedStyle(element).display !== 'none' && rect.width > 0 && rect.height > 0
          };
        });
        return {
          viewport, root: { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom },
          controls
        };
      });
      if (result.controls.length !== 6) {
        throw new Error(`${profile.label}: expected six primary controls, got ${JSON.stringify(result)}`);
      }
      for (const control of result.controls) {
        if (!control.visible || control.width < 56 || control.height < 56 ||
            control.left < -0.5 || control.top < -0.5 ||
            control.right > result.viewport.width + 0.5 ||
            control.bottom > result.viewport.height + 0.5) {
          throw new Error(`${profile.label}: touch target is clipped or undersized: ${JSON.stringify({ control, result })}`);
        }
      }
      if (artifactDir) {
        await page.screenshot({
          path: join(artifactDir, `aether-${profile.label}.png`),
          fullPage: false,
          animations: 'disabled'
        });
      }
      console.log(`PASS ${profile.label}: six touch targets >=56px and all inside ${profile.width}x${profile.height}`);
    }
    if (errors.length) throw new Error(`Phone browser errors: ${errors.join('; ')}`);
    await context.close();
  } finally {
    await browser?.close().catch(() => {});
    server.kill('SIGTERM');
  }
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
