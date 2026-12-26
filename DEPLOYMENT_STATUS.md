# AETHER / DRIFT — deployment status

Checked: 26 December 2026

## Repository setup

- Repository: `VoidPhantoms/AETHER-DRIFT`
- Target branch: `main`
- GitHub Actions workflow: `.github/workflows/deploy-pages.yml`
- Intended Pages URL: <https://voidphantoms.github.io/AETHER-DRIFT/>
- Workflow is active and configured to run on pushes to `main` and manual dispatch.

## Current blocker

The repository currently contains 15 numbered Base64 segments, each 5,000 characters (75,000 characters total). They decode to 56,250 bytes, but the resulting data is not a complete ZIP archive.

The ZIP local headers show that `assets/models/aether_gt_rs.glb` declares a compressed payload of 41,780 bytes beginning at byte offset 36,568. Only 19,682 bytes of that payload are present in the reconstructed archive; the stream ends 22,098 bytes before the declared payload is complete. There is also no ZIP central directory / end-of-central-directory record.

GitHub Actions run 21 (`51954627489`) confirmed this failure with `zipfile.BadZipFile: File is not a zip file`. No Pages artifact was uploaded and no deployment occurred.

## Required action

Upload the complete original `AETHER-DRIFT-Reference-Edition.zip` package. Then regenerate the numbered Base64 chunks from the original complete ZIP (5,000 characters each, sequential filenames, with only the final chunk shorter). Replace the current incomplete `segment-*` files. The workflow will automatically validate and attempt deployment on the next push to `main`.

Do not rename the current fragments into additional segments or pad the current final data: the missing bytes are part of the compressed GLB model and ZIP directory, not merely missing Base64 padding.

## Release checks still outstanding

- Successful GitHub Pages deployment.
- Browser playtest and real screenshots from the deployed build.
- Mobile gyroscope test on a physical HTTPS device.
- CrazyGames Preview validation and publisher configuration.