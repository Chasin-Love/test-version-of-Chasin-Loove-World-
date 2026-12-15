# ROUND 112 — THE PARKED ENTRY — 2026-12-15

**One line:** clicking a galaxy from the multiverse sphere warped the camera out
but the dive never started — the entry was being refused while the eject Kamui
was still on screen. The entry is now parked and fired on the first free frame;
verified with a real mouse click in the test browser.

## The report that started it

> can't go back / locks, flickering, small bugs here and there — and the
> long-standing one: entering a galaxy from the multiverse sphere starts the
> warp but then just stands there.

## Root cause — the warp fired the dive too early

`KamuiPortalSystem.beginStageWarp('toWeb', …)` sets `cosmicStage = 'web'` and
runs its `_after` callback **synchronously**, while the eject Kamui is still
playing (`kamuiTimer > 0`). So `beginGalaxyEntry` ran during the eject: its
guard refuses any dive while a Kamui is live, the call bounced off, and the
camera landed on the web stage with a bare `focusId` — zooming, never diving.
(API-level entry from an idle stage was unaffected, which is why forged and
seeded dives passed round 111's tests.)

## The fix (InnerGalaxySystem.ts + engine.ts tick)

- `beginGalaxyEntry` parks the call instead of refusing: it stores
  `deferredGalaxyEntry = { galaxyId, realityId }` and a deadline
  `deferredEntryDeadline = performance.now() + 8000`.
- A new `flushDeferredGalaxyEntry()` runs on the first open frame — stage is
  the target's stage, `kamuiTimer === 0`, portal idle, no boot intro — and
  starts the real dive. Stale parks (deadline passed, different target) drop.
- `cancelGalaxyDive()` clears the park, so an interrupting navigation can't
  resurrect a dead entry.
- `engine.tick()` calls the flush right after `applyKamuiFrame(wallDt)`, so the
  dive begins the instant the eject Kamui lets go — no visible gap.

## Verification (test browser, real mouse click on the sphere)

- click8 diag: click at (903, 306) on the multiverse sphere → warp lands,
  entry parked (`def: gal-…`), at T+5 s Kamui restarts with the dive target
  (`k:5, dive: set`), def cleared, dive proceeds through the round-111 gate
  and the dial closes on the inner system. ERRORS: none.
- `tsc --noEmit`: clean.
- Round-111 path unchanged: API-level entry from an idle stage dives straight
  away (park flushes on the same frame when nothing blocks it).
