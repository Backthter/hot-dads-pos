# Phase 7 — Visual direction

**Status:** complete · 2026-12
**Base commit:** `83ae4db` — "Phase 6: The Excel export"
**Branch:** `phase-7`, off `master`
**ADRs:** 043
**Checks:** 798 → 824 in `metrics.check.ts`

---

## Goal

`V1-PERSONAL.md` §7 has three proposals:

- blacker blacks, so the dark theme reads as confident rather than mid-grey;
- a glow under touched controls, in place of the navbar gradient Phase 5
  removed;
- a lift on hover, so a control reads as rising off the surface.

The owner wanted time before committing to a new palette. So the palette ships
behind a switch they can try at the stall and turn back, and *Current* stays
the default. Bloom and lift are behaviour, not palette, so they apply in both
looks.

## What changed

### Task 1 — `contrastRatio`, and the Darker palette held to 7:1 (D2)

- **`tokens.ts`** gains `relativeLuminance` and `contrastRatio` (WCAG).
  `readableOn` now shares the luminance, and two checks show its answers have
  not moved.
- **`index.css`** gains the Darker surfaces under
  `html.look-darker:not(.light)`:

  | Variable | Darker | Current |
  |---|---|---|
  | page | #08080a | #09090b |
  | panel | #131316 | #27272a |
  | input well | #050506 — below the page | #18181b — above it, so a field read as raised |
  | parked sidebar | #131316, the panel's value | #18181b — would have stayed the one grey thing |

- **The checks read the values from the stylesheet itself**, so a palette edit
  that drops body text below 7:1 fails there and not at the stall:

  | | Text on page | Text on panel |
  |---|---|---|
  | Current | 19.06 | 14.27 |
  | Darker | 19.17 | 17.77 |

  All four are worked by hand in the comments. Muted text on the page, at
  4.12, is pinned as the pair that would fail.

### Task 2 — Settings · Look (D1)

- **The setting.** *Look: Current / Darker* sits under Light mode in Settings ·
  Program. It is stored as the `look` row in `app_state`, read through
  `parseLook` so an unknown row leaves the default alone, and undoable like
  every other setting.
- **The switch.** `useSettings` toggles `LOOK_CLASS` on `<html>` beside
  `light`, so every panel reading a variable changes in the same frame,
  without a reload. The html and body background is read back from `--app-bg`
  rather than written out a second time.
- **Dark theme only.** With Light mode on, `.light` wins and the switch does
  nothing; its hint says so.

### Task 3 — bloom and lift (D3–D5)

**Lift** is `LIFT` in `motion.ts`:

- hover rises 2 px on `GLIDE`;
- press sinks 1 px *below* rest (with the existing 0.97 squeeze);
- back to rest in a 0.09 s tween — spring in, fast out.

Lift applies to every `Button` variant, every `LiftCard`, the menu tiles and
the pay buttons. Before this, `Button` only squeezed on press, and `LiftCard`
rose but never sank.

**Bloom** is one class, `.bloom` in `index.css`, from `V1-PERSONAL.md` 7.2:

- **Colour:** the control's `--bloom`, else the section's `--sec`, mixed in
  oklch.
- **Strength:** 0.55 on hover, 0.85 on press. A ticket target also lights at
  0.85 while `data-armed` (a drag held over it).
- **Placement:** `isolation: isolate` puts the glow above the control's own
  background and below its label.
- **Where:** only on controls that commit (D3):

  | Control | Colour |
  |---|---|
  | `Button` `primary` | amber |
  | `Button` `section` | the section's, or its tone |
  | `NavTab` | its tone |
  | menu tiles | teal, or red when sold out |
  | pay buttons | amber |
  | ticket action targets, and the Void target | each action's own |

Rows, cards, toggles, and secondary, ghost, quiet and danger buttons lift but
do not bloom.

**Reduced motion** (D4) drops every transform: no `whileHover` or `whileTap`,
and the bloom keeps its opacity fade but not its movement. **Both looks**
(D5): nothing in Task 3 is scoped to the Darker class, and a check says so.

## Files touched

| Path | What changed |
|---|---|
| `src/app/ui/tokens.ts` | `relativeLuminance`, `contrastRatio`; `Look`, `DEFAULT_LOOK`, `LOOK_CLASS`, `parseLook` |
| `src/styles/index.css` | the Darker block; `.bloom` |
| `src/app/ui/motion.ts` | `LIFT` |
| `src/app/ui/primitives.tsx` | `Button`: lift, bloom on primary/section; `LiftCard`: `LIFT` |
| `src/app/ui/hints.ts` | `HINT.look` |
| `src/app/state/useSettings.ts` | `look`, `setLook`; hydrate, persist, and the class toggle |
| `src/app/settings/SettingsView.tsx`, `src/app/screens/SettingsScreen.tsx` | the Look row; undoable |
| `src/app/components/Navigation.tsx` | `NavTab` blooms |
| `src/app/screens/OrderModeScreen.tsx` | `MenuTile` and `PayButton`: lift and bloom |
| `src/app/components/TicketActionMenu.tsx` | the targets bloom |
| `metrics.check.ts` | 26 checks |

## Invariants introduced

None in `03-INVARIANTS.md`. The 7:1 rule for body text is enforced by the
checks reading `index.css`.

## How to verify

**Checked** (26 new):

- **`contrastRatio`**: 21 for black on white, 1 for a colour on itself, the
  same in either order. `readableOn` gives the same answers as before.
- **The palette**: Current is as it was, Darker is D1's, and Darker's well is
  below its page.
- **Contrast**: the four body-text pairs by hand, none of the four below 7:1,
  and **the wrong answer**, muted text's 4.12, which would fail.
- **The stored look**: the default is Current; `darker` and `current` are
  read; no row and an unknown row (`Darker`, `blue`) leave the default.
- **Lift**: hover −2; press +1 and below rest. **The wrong answer** is a press
  that only rises. Spring in, 0.09 s out.
- **Bloom**: mixed in oklch, hidden at rest, reduced motion keeps opacity and
  drops transform, not scoped to Darker.

`pnpm build` (Vite) also ran, to confirm the new CSS compiles. It does, with a
plain-colour fallback ahead of `color-mix`.

**By hand** (the owner):

1. **Settings → Program → Look → Darker.** *Right:* the page goes near-black
   everywhere at once, panels sit a visible step above it, input fields look
   sunk, and the parked sidebar matches the panels — no reload. *Wrong:* some
   panels stay grey, or nothing changes until a restart.
2. **Back to Current, then restart the app.** *Right:* it comes back as you
   left it.
3. **Light mode on, Look on Darker.** *Right:* the light theme, unchanged.
4. **Hover a primary button** (*Sign in* on the login screen, *Save both* in
   Export) and a menu tile. *Right:* it rises 2 px with a soft glow underneath in its colour;
   pressing sinks it below where it started, and the glow brightens. *Wrong:*
   a glow on a list row, a toggle or a plain secondary button.
5. **Nav tabs.** *Right:* a glow under the hovered tab, and the lit pill still
   slides cleanly between tabs.
6. **Ticket menu.** Press and hold a ticket and drag over a target. *Right:*
   the target under the finger glows in its own colour.
7. **Reduced motion** (Windows: Settings → Accessibility → Visual effects →
   Animation effects off). *Right:* buttons still glow on hover but do not
   move. *Wrong:* they rise, or the glow is gone.

**Not run here:** `cargo test`, the Tauri build, `smoke.check.mjs`. No
selector changed. The screens could not be looked at here, because the app's
login gate is the owner's to pass. **No schema changes this phase:** `look`
is a new key in `app_state`, not a column.

## Bugs found and deliberately not fixed

- **Muted text is 4.1:1 against the page**, below WCAG's 4.5:1 for small text.
  Filed in `OPEN.md`.
- **Darker does not boost the section accents.** Filed in `OPEN.md`. See
  below.

## Carried forward

> See `docs/OPEN.md`. Nothing closed this phase. Two entries filed.

## What the next phase can now assume

- **`DEFAULT_LOOK` is `'current'`.** Committing to Darker is changing that one
  value, and it is the owner's decision.
- **A new surface reads `--app-*` variables**, never a literal grey, or it will
  be the panel that stays grey under Darker.
- **A new control that commits something adds `bloom`** to its class (and
  `position: relative` if it has none), with `--bloom` set if its colour is not
  the section's. Everything else lifts at most.
- **Disagreements with the brief:**
  - **D1's accent boost is not done.** The plan's premise was that the section
    palette is "six values" in `tokens.ts`. Everything reading the section
    theme does derive from those six, but over a hundred places read
    `SECTION_COLOR` or a module-level `ACCENT` directly. Boosting the six would
    show two shades of each section colour on one screen, and the alternative
    is the component sweep the plan meant to avoid. Darker is surfaces only.
    ADR-043 and `OPEN.md` say what the fix would take.
  - **D1's values are in `index.css`, not `tokens.ts`.** Every other `--app-*`
    variable lives there, and the class switches them. The checks read that
    file, so it is still one place.
  - **Nav tabs bloom but do not lift.** The pill moves by `layoutId`.
  - **`Button` does not change elevation on hover** (7.3's *ELEVATION.mid*).
    Its skins already use `boxShadow` for focus rings, and the bloom is the
    shadow that makes the lift legible. `LiftCard` keeps its existing
    low-to-mid shadow.
