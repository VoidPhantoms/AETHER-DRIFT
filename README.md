# AETHER / DRIFT

AETHER / DRIFT is a browser-based 3D hypercar racing game built with Three.js and Rapier. The source package includes the AETHER GT-RS vehicle model, race environments, garage views, dynamic weather, vehicle audio, keyboard/touch controls, optional device-tilt steering, and CrazyGames SDK v3 integration.

## GitHub Pages

The workflow `.github/workflows/deploy-pages.yml` runs on pushes to `main` and manual dispatch. It reconstructs the complete source archive from 29 ordered Base64 segments, validates the ZIP and required game assets, safely extracts the project, and publishes it to GitHub Pages.

Expected game URL (active only after a successful Pages deployment):

https://voidphantoms.github.io/AETHER-DRIFT/

## Run locally

Serve the extracted project over HTTP (ES modules and WebAssembly require a local web server):

```bash
python -m http.server 8080
```

Open http://localhost:8080.

## Controls

- Accelerate: W / Up
- Steer: A/D or Left/Right
- Brake: S / Down
- Drift: C
- Nitro: Shift / X
- Pause: P / Escape
- Mobile: on-screen throttle, brake and steering controls
- Optional tilt steering: grant motion permission in a supported browser

## CrazyGames integration

The CrazyGames SDK v3 is initialized before platform APIs are used. Progress Save requires enabling the Data module in CrazyGames publisher settings. No ad placements are enabled in this build. GitHub Pages deployment does not itself submit the game to or guarantee approval by CrazyGames.

## Local verification

The source passed:
- `node tests/verify-project.cjs` — 59 HTML IDs, no duplicates, DOM references and module checks.
- `node tests/physics-contract.cjs` — 14 assertions plus a 1,200-frame stress loop.
- `python tests/verify-assets.py` — CSS parsing and GLB/scene asset checks.
- `python -m py_compile tools/build_hypercar.py tools/blender_studio.py`.

These checks do not replace browser gameplay testing, physical-device gyroscope testing, or CrazyGames Preview/publisher review.

## Third-party notices

See `THIRD_PARTY_NOTICES.md` for dependency and licensing notices.
