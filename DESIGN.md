---
name: Launchpad
description: A dark desktop launcher whose wall of live terminals is the whole point.
colors:
  bg: "#0f1115"
  rail: "#16191f"
  tile: "#1b1f26"
  raised: "#232731"
  line: "#262a32"
  line-strong: "#353a45"
  text: "#e6e8eb"
  muted: "#9aa1ac"
  accent: "#5b8cff"
  accent-ink: "#3563d9"
  run: "#3fb950"
  boot: "#d29922"
  fail: "#f85149"
  term-bg: "#13161b"
  term-fg: "#d4d8de"
  term-selection: "#2c4a8a"
typography:
  title:
    fontFamily: 'system-ui, "Segoe UI", -apple-system, sans-serif'
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.45
  brand:
    fontFamily: 'system-ui, "Segoe UI", -apple-system, sans-serif'
    fontSize: "14px"
    fontWeight: 650
    lineHeight: 1.45
  body:
    fontFamily: 'system-ui, "Segoe UI", -apple-system, sans-serif'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  body-sm:
    fontFamily: 'system-ui, "Segoe UI", -apple-system, sans-serif'
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: 'system-ui, "Segoe UI", -apple-system, sans-serif'
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "0.06em"
  mono:
    fontFamily: '"Cascadia Mono", "SF Mono", Menlo, "JetBrains Mono", Consolas, monospace'
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.25
  mono-sm:
    fontFamily: '"Cascadia Mono", "SF Mono", Menlo, "JetBrains Mono", Consolas, monospace'
    fontSize: "11px"
    fontWeight: 400
    fontFeature: '"tnum"'
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "10px"
  full: "50%"
spacing:
  2xs: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  2xl: "16px"
  3xl: "20px"
components:
  button:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
  button-primary:
    backgroundColor: "{colors.accent-ink}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "4px 10px"
  button-tile-action:
    textColor: "{colors.muted}"
    padding: "5px"
  button-tile-action-hover:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
  segmented-option:
    textColor: "{colors.muted}"
    rounded: "{rounded.md}"
    padding: "4px 8px"
  segmented-option-active:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
  input:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "7px 9px"
  rail:
    backgroundColor: "{colors.rail}"
    width: "260px"
    padding: "14px 12px"
  project-row:
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0 4px 0 8px"
  project-row-selected:
    backgroundColor: "{colors.raised}"
  stage-bar:
    textColor: "{colors.muted}"
    height: "40px"
    padding: "0 12px 0 16px"
  tile:
    backgroundColor: "{colors.tile}"
    rounded: "{rounded.lg}"
  placard:
    height: "34px"
    padding: "0 6px 0 10px"
  screen:
    backgroundColor: "{colors.term-bg}"
    textColor: "{colors.term-fg}"
    typography: "{typography.mono}"
    padding: "6px 4px 4px 10px"
  lamp:
    backgroundColor: "{colors.run}"
    rounded: "{rounded.full}"
    size: "8px"
  kbd:
    textColor: "{colors.muted}"
    typography: "{typography.mono-sm}"
    rounded: "{rounded.sm}"
    padding: "0 5px"
  dialog:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.text}"
    rounded: "{rounded.xl}"
  palette:
    width: "min(560px, 90vw)"
  palette-option-selected:
    backgroundColor: "{colors.raised}"
    rounded: "{rounded.md}"
    padding: "8px 10px"
  toast:
    backgroundColor: "{colors.raised}"
    rounded: "{rounded.lg}"
    padding: "10px 14px"
---

# Design System: Launchpad

## Overview

**Creative North Star: "The Wall of Feeds"**

Launchpad is the category standard for dark developer tools, done carefully, alongside VS Code and Linear. Its one idea is the wall: every running project is a tile with a live terminal, laid out on an even grid like security-camera feeds. Everything else (the rail, the status bar, the palette, the editor dialog) is quiet chrome built from the same few cool-dark panels and hairline borders. The terminals provide the motion and the content.

The density matches an all-day tool. The base size is 13px, controls are 6px-radius pills 24 to 30px tall, tile headers are 34px and the status bar is 40px. Levels show as tonal steps (ground, rail, tile, raised). Blue shows where you are. Green, amber and red appear only where a process reports its state. The build has no glow, no gradient and no decorative chrome, and the thesis rejects them.

**Key Characteristics:**
- Cool-dark tonal panels separated by 1px hairlines, not shadows.
- One blue for focus and selection, plus a deeper blue for the single filled action in a context.
- Process state on 8px lamps. A failed tile also gets a muted red border and red EXIT text.
- System UI for chrome and monospace for anything the machine says.
- Hierarchy comes from weight, not size. Nothing is larger than 16px.

## Colors

The palette is a cool, slightly blue-grey dark ramp with one blue accent and three process-state colours.

### Primary
- **Signal Blue** (`accent`): marks where you are. Used for the 2px focus ring, the 1px border of the focused tile, the 50% mix border of a tile that has keyboard input, terminal ANSI blue and the active scrollbar thumb.
- **Ink Blue** (`accent-ink`): fills the primary action of a context. That is Start on the hovered or selected project row and Save in the editor dialog. It carries white text.

### Tertiary
- **Running Green** (`run`): lamp for a live process. Also terminal ANSI green.
- **Starting Amber** (`boot`): lamp for a process that is booting. It pulses between full and 35% opacity over 1s.
- **Failed Red** (`fail`): lamp for a process that exited with an error. Also terminal ANSI red.

### Neutral
- **Ground** (`bg`): the window background, the wall behind the tiles, inputs and the segmented track.
- **Rail Slate** (`rail`): the left rail and every dialog surface.
- **Tile Slate** (`tile`): the tile body and its placard header.
- **Raised Slate** (`raised`): default button fill, hover and selected rows, the active segment, the selected palette option and the toast.
- **Hairline** (`line`): all 1px dividers and panel borders. That covers the rail edge, the stage bar, tile borders, placard bottoms, input borders and palette rules.
- **Strong Hairline** (`line-strong`): borders that must hold against `raised`. Used for dialogs, the toast, kbd keys, the dashed Add project button and scrollbar thumbs.
- **Paper White** (`text`): primary text.
- **Cool Grey** (`muted`): secondary text, including paths, commands, slots, uptime, hints, group labels and idle tile actions.
- **Screen Black** (`term-bg`), **Screen Grey** (`term-fg`), **Selection Navy** (`term-selection`): the terminal surface, its text and cursor, and text selection across the whole app.

### Named Rules
**The Blue Means Here Rule.** `accent` marks the current location: focus ring, focused tile, the tile that has input. The filled `accent-ink` button appears once per context, never as a row of blue buttons.

**The Lamp Rule.** Green, amber and red mean process state and nothing else. They live on 8px lamps and in terminal ANSI output. The one surface exception is the failed tile, which gets a muted red border and red EXIT text so a crash reads across the wall.

## Typography

**Body Font:** system-ui (with Segoe UI, -apple-system, sans-serif)
**Label/Mono Font:** Cascadia Mono (with SF Mono, Menlo, JetBrains Mono, Consolas, monospace)

**Character:** The operating system's own UI face handles the chrome, so the app sits beside the editor without competing with it. The monospace face handles anything the machine produces or reads. There is no display face.

### Hierarchy
- **Title** (700, 15px, 1.45): dialog headings such as "Add project" and "Edit demo-fail". The palette query input uses the same 15px size at regular weight. The empty wall message steps to 16px at weight 600, which is the largest text in the app.
- **Brand** (650, 14px): the Launchpad wordmark at the top of the rail.
- **Body** (400, 13px, 1.45): all chrome text. Project names in the rail and form labels use weight 500. Tile names in the placard and palette use 600.
- **Body Small** (400, 12px): the stage bar shortcut hint, the palette footer and compact row buttons.
- **Label** (600, 11px, 0.06em, uppercase): only the rail's project group headers, each followed by a count ("WORK · 2").
- **Mono** (400, 12px, 1.25 in terminals): terminal output, the command in a placard and the Start commands textarea.
- **Mono Small** (400, 11px, tabular figures): project paths, tile slot numbers, uptime and EXIT codes, and kbd keys.

### Named Rules
**The Two Voices Rule.** If a person wrote it, set it in system UI. If the machine says it or reads it (a command, path, timer, slot number or key), set it in mono.

**The Small Ceiling Rule.** No text exceeds 16px. Hierarchy comes from weight (400, 500, 600, 650, 700) and from colour (`text` against `muted`).

## Layout

The window has two columns. On the left is a fixed 260px rail (14px by 12px padding, 10px gap between blocks). On the right is the stage. The stage is a 40px status bar over the wall. The wall is a grid with `ceil(sqrt(n))` equal columns for n tiles, rows that share the height equally, and an 8px gap and padding. Focus switches the wall to a single column, shows the focused tile at full stage size and hides the rest. Hidden tiles keep running, and Esc brings them back.

The spacing rhythm is small and steady: 2, 4, 6, 8, 10, 14, 16 and 20px. 8px separates tiles and items in a row, 14 to 16px insets panel edges, and 20px pads dialog bodies.

The build has no viewport breakpoints. The rail stays at 260px and the wall reflows as the window narrows. One container query reacts to tile width. Below 260px, a tile's uptime and its icon actions share one slot: uptime shows at rest, and the actions replace it when the tile has hover or focus.

Text truncates by priority. In a placard, the command gives way first, then the name (which keeps at least 4ch). Paths truncate from the left so the folder name stays visible. Rail row actions take no width until the row is hovered, selected or focused, so names get the full row.

### Named Rules
**The Wall Rule.** Live output stays on screen. Tiles fill an even grid, and focus enlarges one tile without closing the others. Never move terminals behind tabs.

## Elevation & Depth

Depth comes from tonal layering: `bg` is lowest, `rail` and `term-bg` sit just above it, then `tile`, and `raised` is highest. Each layer is edged with a 1px hairline. Panels on the page have no shadows. Only surfaces that float above the page get one.

### Shadow Vocabulary
- **Modal lift** (`box-shadow: 0 24px 64px rgba(0, 0, 0, .5)`): the palette and editor dialogs, over a `rgba(5, 6, 8, .6)` backdrop.
- **Toast lift** (`box-shadow: 0 12px 32px rgba(0, 0, 0, .4)`): the bottom-right toast.

### Named Rules
**The Float-Only Rule.** Shadows appear only on surfaces that float above the page (dialogs and the toast). Hover and selection step the fill to `raised` and never add a shadow.

## Shapes

Corners are soft and consistent: 4px on kbd keys, 6px on every control and row, 8px on tiles and the toast, and 10px on dialogs. Lamps are full circles. Borders are 1px solid, with two exceptions. The Add project button uses a dashed `line-strong` border because it is a slot waiting to be filled. kbd keys use a 2px bottom border so they read as physical keys. Icons are 14px inline SVG strokes with a 2px stroke weight and round caps and joins, drawn in `currentColor`.

## Components

### Buttons
- **Shape:** gently rounded (6px).
- **Default:** `raised` fill, `text` label, 4px by 10px padding. Hover lightens the fill one step (#2b303b) over 120ms.
- **Primary:** `accent-ink` fill with white text. Hover deepens it to #2f58c4.
- **Danger:** transparent with a dark red border (#4a2a2c) and salmon text (#ff8a82). Hover adds a dark red fill (#2a1a1c). It sits apart, at the opposite end of the dialog footer.
- **Tile action:** a transparent 14px icon button with 5px padding, in `muted`. Hover raises the fill and brightens the icon to `text`.
- **Disabled:** 40% opacity, with no hover change.
- **Focus:** every focusable element gets a 2px `accent` outline at a 1px offset. The one exception is the palette's borderless query input: its bottom rule turns `accent` instead.

### Segmented Filter
- **Style:** a `bg` track with 2px padding holding three equal options. Each option is transparent with `muted` text. The pressed option takes `raised` and `text`.

### Tiles
- **Corner Style:** 8px, clipped.
- **Background:** `tile`, with the terminal screen in `term-bg` below the placard.
- **Border:** 1px `line` at rest. It becomes a 50% `accent` mix while the tile has input, full `accent` when the tile is focused, and muted red (#5a2a2c) when the process has failed. Changes animate over 150ms.
- **Placard:** a 34px header holding the lamp, the slot number, the name, the command, the uptime and the restart, stop, focus and close actions. It has a 1px bottom hairline. Double-clicking it focuses the tile.

### Inputs / Fields
- **Style:** `bg` fill, 1px `line` border, 6px radius, 7px by 9px padding, placeholder in #7d8490. The textarea switches to 12px mono and resizes only vertically.
- **Focus:** the global 2px `accent` ring.

### Navigation (Rail)
- **Style:** the `rail` surface holds the wordmark, a search trigger that looks like an input with a Ctrl K key, the segmented filter, the grouped project list and the dashed Add project button.
- **Project row:** a lamp, a name with its path below in mono small, and Code and Start/Stop buttons that appear on hover, selection or focus-within. Hover and selected rows take `raised`.

### Command Palette (Signature)
A 560px dialog set 14vh from the top. A borderless 15px query input sits above a hairline. Each option row shows a lamp, a bold name, a mono path and the tag. The selected option takes `raised`. A footer lists the shortcuts as kbd keys.

### Lamp (Signature)
An 8px circle. Idle is dim (#3a3f4a), running is `run`, starting is a pulsing `boot` (the pulse is off under reduced motion) and failed is `fail`.

## Do's and Don'ts

### Do:
- **Do** separate surfaces with tonal steps (`bg`, `rail`, `tile`, `raised`) and 1px `line` hairlines.
- **Do** keep `accent` for the focus ring, the focused tile and the tile that has input. Use one `accent-ink` filled action per context.
- **Do** show a failure three ways on the wall: the red lamp, the red EXIT code text and the muted red tile border.
- **Do** set commands, paths, timers, slot numbers and keys in the mono stack with tabular figures where values tick.
- **Do** keep the 2px `accent` focus ring visible on every focusable element. The app is keyboard-first.
- **Do** truncate the least important text first: the command before the name, and paths from the left.

### Don't:
- **Don't** add glow, gradients or decorative chrome. The terminals are the content.
- **Don't** use green, amber or red for anything other than process state.
- **Don't** put terminals behind tabs. Focus enlarges one tile and Esc returns to the wall.
- **Don't** introduce a display face or any text larger than 16px.
- **Don't** use the uppercase group label as an eyebrow or kicker over headings. It exists only for rail list group headers with counts.
- **Don't** add shadows to panels, tiles or hover states. Only dialogs and the toast float.
