# story-walk C3: frame time before and after

How measured: `window.__cafe.stats(40)` in real Chrome (swiftshader, no virtual-time budget), page at 1280x800 ("desktop") and 400x860 ("phone", which turns on the light street). Draw calls and triangles are one frame; ms per frame is 40 back-to-back frames after a warm-up.

Note: `scripts/capture_pixel_cafe.py --stats` prints `msPerFrame: 0` (Chrome's virtual-time clock does not advance in that run), so the ms numbers below come from a throwaway DevTools-protocol script (kept in the session scratchpad, not in the repo). The calls and triangles from `--stats` match it.

## Before (step 1, no edits)

| View | Size | Draw calls | Triangles | ms/frame |
|---|---|---|---|---|
| overview (`--mode overview`) | desktop | 400 | 84,970 | 10.3 to 10.6 |
| seat | desktop | 130 | 40,782 | 3.0 to 3.1 |
| street beat u 0.5 | desktop | 163 | 55,179 | 3.6 to 4.8 |
| overview | phone | 363 | 64,555 | 9.6 to 10.0 |
| seat | phone | 81 | 20,435 | 3.0 |
| street beat u 0.5 | phone | 85 | 26,930 | 2.5 |

## After (street, café front, sky, passer, bird, hand mounted)

Best and median of six runs of 40 frames (the machine was shared with another build, so the median is noisy).

| View | Size | Draw calls | Triangles | ms/frame best | median | Ratio to the before overview |
|---|---|---|---|---|---|---|
| overview | desktop | 417 | 89,068 | 11.0 | 14.5 | 1.07 (best) |
| seat | desktop | 149 | 44,856 | 3.1 | 3.6 | 0.30 |
| street u 0.5 | desktop | 194 | 60,525 | 3.9 | 4.4 | 0.38 |
| overview | phone | 380 | 68,591 | 10.4 | 11.0 | 1.08 |
| seat | phone | 99 | 24,525 | 2.3 | 3.2 | 0.24 |
| street u 0.5 | phone | 101 | 30,792 | 2.2 | 3.5 | 0.23 |

Street and seat views are far inside the 1.5x limit of the before overview (best 0.38x desktop, 0.23x phone). Against their own before numbers the street view grew by 31 draw calls (desktop) and 16 (phone), about 10 percent in triangles.

What the extras cost: one merged sign atlas mesh, two merged transparent sprite meshes (sky, pavement glow), 12 clouds (6 in light mode), a bird (4 small meshes), one more passer-by (in light mode too). Nothing was cut for the phone beyond the cloud count.
