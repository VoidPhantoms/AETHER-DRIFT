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

The deployment workflow extracts the source archive into a Pages artifact and deploys it from GitHub Actions. The published game will be available at:

https://voidphantoms.github.io/AETHER-DRIFT/

The first Pages deployment may take a few minutes after the workflow is enabled. Check the Actions tab for the deployment run and its URL.

## Source package

The deployable web project is stored in split base64 archive parts in this repository because the GitHub connector's repository file upload accepts UTF-8 text files. The Actions workflow reconstructs and extracts the archive before publishing.

To reconstruct it manually:

```bash
cat AETHER-DRIFT-DEPLOY.zip.b64.part-* | base64 -d > AETHER-DRIFT-DEPLOY.zip
unzip AETHER-DRIFT-DEPLOY.zip -d .
```

## Verification

The project has syntax, HTML/CSS structure, asset-reference, GLB structure and mocked physics-contract tests in the source package. Live browser, device gyro, CrazyGames Preview and live Rapier WASM tests must be run in a real browser before public release.

## License and third-party dependencies

See `THIRD_PARTY_NOTICES.md` in the full source archive. The project uses Three.js, Rapier, and the CrazyGames SDK from their official CDN distributions; each dependency retains its own license and platform terms.
