# AETHER / DRIFT — deployment status

Checked: 26 December 2026

## Repository setup

- Repository: `VoidPhantoms/AETHER-DRIFT`
- Branch: `main`
- Workflow: `.github/workflows/deploy-pages.yml`
- Expected Pages URL: <https://voidphantoms.github.io/AETHER-DRIFT/>

## Complete source archive staged

- Archive: 108,462 bytes
- SHA-256: `1ad2691c1cd940de14c0b1e6ad2c342e138670da0d763bfb504dde0693cbe4f8`
- Base64: 144,616 characters in 29 consecutive segments
- Segments 00–27: 5,000 characters each
- Segment 28: 4,616 characters

The full archive was independently decoded and checked with Python's ZIP CRC test. It contains the required `index.html`, `src/main.mjs`, and `assets/models/aether_gt_rs.glb`; the GLB has a valid glTF 2.0 header and is 184,468 bytes.

## Local verification

All checks passed:
- `node tests/verify-project.cjs`
- `node tests/physics-contract.cjs` — 14 assertions and a 1,200-frame stress loop
- `python tests/verify-assets.py`
- `python -m py_compile tools/build_hypercar.py tools/blender_studio.py`

## Release checks still outstanding

- GitHub Actions Pages job success and live deployment URL.
- Browser gameplay smoke test after deployment.
- Physical-device gyroscope test over HTTPS.
- CrazyGames Preview validation, publisher configuration, submission and review.

GitHub Pages deployment does not mean CrazyGames approval.
