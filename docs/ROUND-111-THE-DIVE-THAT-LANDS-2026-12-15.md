# ROUND 111 — THE DIVE THAT LANDS — 2026-12-15

**One line:** entering ANY non-home galaxy (seeded or forged) played the Kamui bend
and then froze forever — the camera was mathematically unable to finish the flight.
One line in the camera frame fixes it; verified end to end in the test browser.

## The report that started it

> "Still only the primary one works. The ones I created later start the Kamui
> animation and then just stood there. I can't enter or anything."

Round 110's claim ("every galaxy is enterable") was wrong. The author was right.

## Root cause — two constants that contradicted each other

The dive into a non-home galaxy has a completion gate (`engine.ts`, the
`galaxyDive && endInner && !galaxyInnerFocus` block):

```
camera.position.distanceTo(nodePos) < 6800   →  flip into the inner system
```

But the rig's focus frame for a galaxy keeps the camera OUTSIDE the disc by
law (`engine.ts`, the `galaxyFocusId` focus branch):

```
focusMin = node.radius * 2.1        // node.radius ≈ 4,047 → floor ≈ 8,498
```

`dist()` clamps the camera's orbit distance to at least `focusMin`, so the
camera could never get closer than ~8,498 to the node — and the gate demands
< 6,800. The gate could never fire. The camera flew in (Kamui bend, the
approach you saw), hit its floor, and orbited there forever: "stood there."

**Why only the home galaxy worked:** the home path sets `endInner = false`,
so no dive object and no gate — it's a plain dial zoom into the anchor
system at the origin, which never touches this machinery. Every non-home
galaxy — seeded AND forged — went through the broken gate.

**Why the sandbox repro hid it:** in the software-rendered test browser the
engine runs frame-starved, so the stall looked like "very slow", not
"stuck". Measured with a rig-internals probe: `focusMin 8498` vs the 6,800
gate — impossible by construction, frame rate irrelevant.

## The fix (engine.ts, galaxyFocusId focus branch)

While a dive is in flight (`galaxyDive && !galaxyInnerFocus`) the floor
yields so the camera can cross the gate:

```ts
focusMin = this.galaxyDive && !this.galaxyInnerFocus
  ? Math.min(node.radius * 2.1, 800)
  : node.radius * 2.1;
```

- The 800-unit in-flight floor is far inside the 6,800 gate, so the flip
  fires the moment the camera is inside the disc's reach.
- The residual 800 → 140 dial glide after the flip is imperceptible at a
  13,000-unit galaxy scale (no snap, no cut).
- Outside a dive the old 2.1×radius floor is untouched — zoom-out framing,
  the release ladder and `atFocusMin`/`atFocusMax` semantics all unchanged.

## Verification (scripts/verify/, headless Chromium + engine probes)

- `forge-entry-repro3.mjs` — seeded dive `gal-sol-prime-1`: dive null +
  `galaxyInnerFocus true` (was frozen forever before the fix).
- `forge-entry-verify5.mjs` — forged live via `realityActions.addGalaxies`
  ("ForgeProbe Alpha", `gal-sol-prime-mxoq4fvw-3gav`): node lands on the
  stage with its own inner system (`inner: true` in the probe), dive
  completes (`dive null, inner true`), zero console errors.
- `forge-entry-probe4.mjs` — the rig-internals probe that isolated the
  floor-vs-gate contradiction (focusMin 8,498 vs camToNode floor).

## Not done here (still open)

- The panel's **Enter & Navigate** from the multiverse sphere warps to the
  web stage and sets focus but does NOT auto-dive (you land on the ring and
  click the galaxy — the existing grammar). A follow-up could chain the
  dive automatically.
- `src/realities/chasinLove/data.json` (the test reality) still ships in
  the repo — removal awaits the author's answer.
