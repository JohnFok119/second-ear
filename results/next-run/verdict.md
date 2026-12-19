# Next run: keep-or-drop verdict

Keep rule (Johnny, 2026-12-15): keep a new model only if its simulated F20 is at least 0.541 AND its real-recording F20 (above 0.099) and front/back half (above 0.604) are both above today's. No fine-tuning on the real recordings.

| Row | Threshold | Simulated test F20 | Real F20 | Real left/right F20 | Real front/back half | Practice F20 (today's decoding) | Practice F20 (cafe decoding) | Keep? |
|---|---|---|---|---|---|---|---|---|
| R0 (today's two ears) | 0.30 | 0.541 | 0.099 | 0.479 | 0.604 | 0.310 | 0.351 | baseline |
| R1 (fine-tuned on in-ear + BTE) | 0.30 | 0.548 | 0.140 | 0.499 | 0.563 | 0.281 | 0.307 | FAIL |
| R2 (from scratch on in-ear + BTE) | 0.30 | 0.544 | 0.078 | 0.507 | 0.487 | 0.281 | 0.305 | FAIL |

## Keep rule per row

- R1 (fine-tuned on in-ear + BTE): front/back half 0.563 is not above 0.604
- R2 (from scratch on in-ear + BTE): real F20 0.078 is not above 0.099; front/back half 0.487 is not above 0.604

## BTE test (does not decide)

- R0 (today's two ears): not scored locally
- R1 (fine-tuned on in-ear + BTE): not scored locally
- R2 (from scratch on in-ear + BTE): not scored locally

Real recordings: the 46 LOCATA eval scenes. Practice cafes: 20 cafes, scores pooled. Cafe decoding uses the settings in results/where_binaural/decode_cafe.json with the row's own threshold.

## Decision

Neither new model is kept; today's two-ear model (R0) stays, and no right-ear twin is trained or clips re-exported.

- R1 (fine-tune) finds more real sounds (real F20 0.140 vs 0.099) but calls front and back worse (0.563 vs 0.604).
- R2 (from scratch, 60 epochs, best at the last) is worse on the real recordings on both counts (0.078, 0.487 near a coin flip).
- Both hold the simulated test (0.548, 0.544 vs 0.541) and both are a bit better on real left/right (0.499, 0.507 vs 0.479).
- Reading: adding behind-the-ear heads helps the model find sounds in rooms like the training ones but does not teach front/back that carries to the real LOCATA head; front/back stays the open problem for row 7.
