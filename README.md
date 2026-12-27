# AETHER / DRIFT — GitHub Edition

A cinematic, real-time 3D hypercar racer by VOIDPHANTOMS. The project is designed for GitHub Pages and standalone browsers; it does not use a CrazyGames SDK or runtime.

## Controls

| Action | Keyboard | Touch | Standard gamepad |
|---|---|---|---|
| Throttle | W / ↑ | Hold THROTTLE | RT |
| Brake | S / ↓ | Hold BRAKE | LT |
| Reverse | R + W | REV + THROTTLE | Y + RT |
| Steer left / right | A / D or ← / → | LEFT / RIGHT | Left stick |
| Drift | C | DRIFT | A |
| Nitro | Shift / X | N₂O | B |
| Pause / resume | P / Esc | Pause button | Menu / Start |

Touch controls support independent pointers, so throttle can be held while steering with another finger, or REV can be held with throttle for reversing. Brake remains a separate control. Focus loss and tab changes release all controls.

## Build and verify

GitHub Actions expands the source modules, generates the GLB vehicle asset, verifies project and physics contracts, bundles the pinned Three.js and Rapier dependencies, and runs Playwright in tablet portrait and landscape viewports before publishing.

For local development, install Python requirements and Node dependencies, then run:

```bash
python -m pip install -r requirements-tools.txt
npm install
npm run verify
npm run test:browser
npm run serve
```

## Platform

This edition uses GitHub Pages and local browser storage. No CrazyGames SDK, API key, server, or paid service is required.
