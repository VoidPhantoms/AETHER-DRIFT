# AETHER / DRIFT

AETHER / DRIFT is a browser-based 3D hypercar racing game built with Three.js and Rapier. It includes the AETHER GT-RS GLB vehicle, three race environments, garage camera views, dynamic weather, vehicle audio, keyboard/touch controls, optional device-tilt steering, and CrazyGames SDK v3 integration.

## Run locally

Serve this folder over HTTP (ES modules and WebAssembly require a local web server):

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

## Platform integration

The CrazyGames SDK v3 is initialized before platform APIs are used. Progress Save requires enabling the Data module in CrazyGames publisher settings. No advertisement placements are enabled in this build.

## GitHub Pages

Every push to `main` runs `.github/workflows/deploy-pages.yml`. The workflow reconstructs the game from the 15 ordered `AETHER-DRIFT-DEPLOY.zip.b64.segment-00` through `segment-14` files, validates Base64, ZIP CRCs, required game files, safe archive paths and the GLB signature, then publishes the extracted site with GitHub Pages.

After a successful Actions deployment, the game URL is:

https://voidphantoms.github.io/AETHER-DRIFT/

Monitor the **Actions** tab for the deployment run and the `github-pages` environment URL.

## Source package reconstruction

```bash
cat AETHER-DRIFT-DEPLOY.zip.b64.segment-* | base64 --decode > AETHER-DRIFT-DEPLOY.zip
unzip -t AETHER-DRIFT-DEPLOY.zip
unzip -o AETHER-DRIFT-DEPLOY.zip -d .
```

The older `.part-*` files are incomplete staging fragments; do not use them for deployment.

## Verification

The deployment workflow performs archive integrity checks and verifies the required entry point, main module and GLB vehicle model before publishing. Live browser gameplay, device gyro, CrazyGames Preview and real Rapier WASM behavior must still be verified in supported browsers/devices before public release.

## License and third-party dependencies

See `THIRD_PARTY_NOTICES.md` in the full source archive. The project uses Three.js, Rapier, and the CrazyGames SDK from their official CDN distributions; each dependency retains its own license and platform terms.