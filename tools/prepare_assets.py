from __future__ import annotations

import base64
import gzip
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
model = ROOT / 'assets/models/aether_gt_rs.glb'
packed = ROOT / 'assets/models/aether_gt_rs.glb.gz.b64'

if model.exists():
    data = model.read_bytes()
elif packed.exists():
    data = gzip.decompress(base64.b64decode(packed.read_text().strip(), validate=True))
else:
    raise SystemExit('AETHER GT-RS source model archive is missing.')

if len(data) < 100_000 or data[:4] != b'glTF':
    raise SystemExit('AETHER GT-RS model did not decode to a valid GLB.')
model.parent.mkdir(parents=True, exist_ok=True)
model.write_bytes(data)
print(f'Prepared local vehicle model: {model.relative_to(ROOT)} ({len(data):,} bytes)')
