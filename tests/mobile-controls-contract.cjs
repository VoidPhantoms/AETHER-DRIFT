'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const main = fs.readFileSync(path.join(root, 'src/main.mjs'), 'utf8');

const checks = [
  ['left and right steering controls exist', /data-control="left"/.test(html) && /data-control="right"/.test(html)],
  ['accelerate and brake controls exist', /data-control="throttle"/.test(html) && /data-control="brake"/.test(html)],
  ['independent active pointer IDs are tracked', /const activePointers = new Set\(\)/.test(main) && /activePointers\.add\(event\.pointerId\)/.test(main)],
  ['pointer cancellation and lost capture release inputs', /pointercancel/.test(main) && /lostpointercapture/.test(main)],
  ['each control is released only after its own active pointers end', /touchState\[key\] = activePointers\.size > 0/.test(main)],
  ['opposing left and right inputs force neutral steering', /input\.steer = left && right \? 0 :/.test(main)],
  ['focus loss resets all controls', /window\.addEventListener\('blur', resetInput\)/.test(main)],
  ['hidden tab resets all controls', /document\.addEventListener\('visibilitychange', \(\) => \{ if \(document\.hidden\) resetInput\(\); \}\)/.test(main)],
  ['touch hit areas have a 56px minimum on tablet/phone widths', /\.race-touch \[data-control\]\s*\{\s*min-width:56px!important;\s*min-height:56px!important;\s*height:56px!important;/s.test(css)],
  ['short landscape viewports use their actual height', /@media \(orientation:landscape\) and \(max-height:480px\)\s*\{\s*\.app-shell\{min-height:100dvh\}/s.test(css)],
  ['safe-area insets are respected', /env\(safe-area-inset-left/.test(css) && /env\(safe-area-inset-right/.test(css) && /var\(--safe-bottom\)/.test(css)],
  ['touch controls disable browser gesture interference', /\.race-touch button\s*\{[^}]*touch-action:none/s.test(css)]
];

for (const [name, passed] of checks) {
  assert.equal(passed, true, `Mobile-control contract failed: ${name}`);
  console.log(`PASS mobile control: ${name}`);
}

console.log(`PASS mobile-control contract: ${checks.length} assertions`);
