# Checking backing coverage under a moving layer

A fringe may hide a hole in the face texture at rest. Use the optional
`--reveal` probe to locate pixels worth checking before a pose review.
Without this flag, the audit skips the probe and omits `metrics.reveals`.

Save this array as `reveal.json` and run from the repository root.

```json
[
  {
    "top": "hair_bangs",
    "backing": "face_base",
    "region": [373, 195, 497, 286],
    "offsets": [[-3, 0], [3, 0], [0, 3], [0, -3]]
  }
]
```

```sh
node scripts/rigkit/audit-layers.mjs public/model --reveal reveal.json --json
```

Choose two distinct local PNG part IDs and a seam where the backing should
extend under the top. Use integer canvas coordinates, with positive Y down.
The region is [left, top, right, bottom), excluding right and bottom, inside
the canvas and top bounds. Each nonzero [dx, dy] moves the top independently
from rest. Sampling uses canvas pixel centers at each texture's own density.
Pixels outside a part are transparent.

Read `metrics.reveals[].probes[]` or omit `--json` for text notes.

- `exposedPx` counts solid top pixels (alpha ≥ 160) that become clear (alpha < 25).
  Zero means the shift tested no backing. Try a different region or offset.
- `gapPx` counts exposed pixels where backing alpha is below 160.
  `gapRect` bounds those pixels in the same half-open coordinates, or is null.
  On the bundled fringe, the first shift currently exposes 386 pixels with zero gaps.

Gaps are advisory. Invalid rules fail the audit. This two-layer texture check
ignores masks, other layers, opacity settings and mesh deformation. Confirm
suspected gaps on the rendered pose.

## Source and license

This JavaScript port adapts [`reveal()` in Live2D-AutoRig’s semantic_overlap.py](https://github.com/InariNGT-Ofiicial/Live2D-AutoRig/blob/313782ea1cad1f520273a0f8e1833ef02a21ed42/semantic_overlap.py#L77-L100)
by InariNGT-Ofiicial ([MIT License](https://github.com/InariNGT-Ofiicial/Live2D-AutoRig/blob/313782ea1cad1f520273a0f8e1833ef02a21ed42/LICENSE),
Copyright (c) 2026 InariNGT-Ofiicial). The full MIT notice is preserved in
[`reveal.mjs`](./reveal.mjs). Studio retains its AGPL-3.0-only license.

The port keeps the original alpha thresholds, translated top layer and gap
bounds. RigKit samples its own decoded PNGs at canvas pixel centers, so the
textures can have different densities. No Python dependency or AutoRig
character assets are included.
