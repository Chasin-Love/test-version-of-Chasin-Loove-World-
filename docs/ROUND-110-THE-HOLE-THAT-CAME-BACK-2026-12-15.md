# ROUND 110 — THE HOLE THAT CAME BACK (2026-12-15)

**Report:** Eventide (the black hole) vanished permanently after the player visited a planet and came home. The raymarched geodesic tier was gone for the rest of the session — only the flat composite fallback remained. Root-caused to three compounding defects in the tier's circuit breaker and shader-error handler; all three fixed, the breaker law rewritten, and the fix verified end-to-end.

## The three bugs

### Bug 1 — any shader failure in the app disarmed the tier
`renderer.debug.onShaderError` treated EVERY shader compile failure anywhere in the app as a black-hole shader failure and set `raymarchDisabled = true` permanently. One unrelated broken material anywhere (a diary plate, a moon, a UI shader) took the whole geodesic tier down for the session, and the hole never came back.

**Fix (engine.ts):** the handler now matches the failing shader's program/log against `HOLE_SHADER_MARKERS` — `uCamPos`, `uSpin`, `uAccretion`, `bh-`, `blackhole-`. Only a hole's own shader failure dispatches `eventide-shader-error` and sets `raymarchDisabled`. Everything else is logged and ignored; the tier stays up.

### Bug 2 — the first seconds after a portal close tripped the breaker
Closing a portal (leaving a planet, the Vault, a diary window) spends several heavy compositing frames. Under the 55 ms / 180-frame breaker those frames got blamed on the hole. A player who enters a planet and immediately leaves could burn two of the three strikes in one round-trip.

**Fix (BlackHoleSystem.ts):** `_rmWasInPortal` + `_rmPortalGrace`. When the engine reports a portal close while the tier was skipping, the breaker grants 4 seconds of grace (breaker accumulators held at zero) before it resumes counting visible wall-frame cost. The hole is not charged for someone else's heavy moment.

### Bug 3 — the third strike was permanent
Three breaker trips set `raymarchDisabled = true` for the whole session with no recovery path. This was the killer: two grace-ignorant trips from portal traffic plus one real stutter = the hole gone until reload.

**Fix (BlackHoleSystem.ts):** the three-strike law is rewritten. Strikes now ALWAYS set a temporary stand-down (`raymarchStoodDown = true`) that the existing away-watcher re-arms after ~300 frames (~5 s) with the hole truly off stage. `raymarchDisabled` is no longer set from the breaker at all — the only session-long disarm left is a genuine hole-shader failure. A vanished hole is worse than a briefly absent one: the tier now always comes back.

## Verified

- `scripts/verify/bh-vanish-repro.mjs` — headless repro of the exact report: enter a planet, exit through the portal, return home. BASELINE (pre-fix): three strikes recorded, tier disabled for the session, hole invisible. PATCHED (post-fix): tier re-arms, hole on screen.
- `scripts/verify/bh-resilience-verify.mjs` — 9/9 PASS: an unrelated shader failure does NOT disarm the tier; a hole-program shader failure still disarms it with full composite restoration; a single strike is temporary; three strikes stand down and then ALWAYS re-arm via the away-watcher; the post-portal grace holds the breaker at zero for 4 s after any portal close; the 55 ms / 180-frame contract is intact.
- All 26 gauntlets green after the R106/R107 gauntlets were updated to the new law (their three-strike checks asserted the old permanent-disarm law; they now assert stand-down + guaranteed re-arm + the portal grace, and the R106 policy check keeps permanent-disarm handling as a safety net for hole-shader failures only).
- `tsc` clean.

## Not fully verified (environment, not code)

- `npm run smoke` twice ended in the documented boot-race family ("camera flight never settled within 150s") — the headless software renderer in this workspace is slower than the 150 s flight budget; same signature seen before the R109 push. The camera-flight contract itself is untouched by this round.

## Files

- `src/engine/engine.ts` — scoped shader-error disarm (`HOLE_SHADER_MARKERS`).
- `src/engine/blackhole/BlackHoleSystem.ts` — portal grace + always-re-arming breaker.
- `src/engine/capability.ts` — stale "~34 ms" comment corrected to the real 55 ms threshold (README §13.3 flag retired).
- `scripts/gauntlets/round106-raymarch-policy-gauntlet.ts`, `scripts/gauntlets/round107-frame-budget-gauntlet.ts` — updated to the R110 law.
- `scripts/verify/bh-vanish-repro.mjs`, `scripts/verify/bh-resilience-verify.mjs` — this round's repro + resilience proof.
- `README.md` §7.5 — the breaker law and shader-disarm law rewritten to match the code.

## What did NOT change

Physics constants, seeds, localStorage keys, route strings, Tauri commands, the vault filesystem, galaxy-scoped vault isolation (R109), the composite renderer, the camera-slice laws, the 55 ms threshold, the 180-frame window.
