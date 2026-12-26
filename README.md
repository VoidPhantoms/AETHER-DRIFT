# AETHER / DRIFT

AETHER / DRIFT is a browser-based 3D hypercar racing game built with Three.js and Rapier. The intended build includes the AETHER GT-RS GLB vehicle, race environments, garage camera views, dynamic weather, vehicle audio, keyboard/touch controls, optional device-tilt steering, and CrazyGames SDK v3 integration.

## Deployment status

GitHub Pages automation is configured, but the current staged source archive is incomplete and deployment is intentionally blocked. The uploaded 15 Base64 segments decode to a truncated ZIP: the vehicle GLB payload is cut off and the ZIP central directory is absent. The workflow will not publish a partial build.

Upload the complete `AETHER-DRIFT-Reference-Edition.zip` source package and replace the incomplete `AETHER-DRIFT-DEPLOY.zip.b64.segment-*` fragments with a contiguous, ordered set of segments. See [DEPLOYMENT_STATUS.md](DEPLOYMENT_STATUS.md) for the exact validation result and expected upload format.

Once a complete archive is present, every push to `main` will validate and deploy the extracted site automatically.

## Run locally

Serve the complete extracted project over HTTP (ES modules and WebAssembly require a local web server):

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

## GitHub Pages URL

After a successful deployment, the expected URL is:

https://voidphantoms.github.io/AETHER-DRIFT/

Monitor the **Actions** tab and the `github-pages` environment for deployment status.

## Source archive format

Split the complete ZIP into consecutive Base64 segments named `AETHER-DRIFT-DEPLOY.zip.b64.segment-00`, `segment-01`, and so on. Use 5,000 Base64 characters per segment; only the final segment may be shorter. Concatenating the files in lexical order must produce the complete Base64-encoded ZIP.

## Verification

The deployment workflow checks segment ordering and boundaries, ZIP integrity and CRCs, safe extraction paths, required entry points, and the GLB signature before publishing. Browser gameplay, device gyro, CrazyGames Preview and physical-device Rapier behavior remain release checks after deployment.

## License and third-party dependencies

See `THIRD_PARTY_NOTICES.md` in the full source archive. The project uses Three.js, Rapier, and the CrazyGames SDK from their official CDN distributions; each dependency retains its own license and platform terms.