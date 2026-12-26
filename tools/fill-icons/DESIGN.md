# What makes a good Filled Lucide icon

The outline set describes an object by drawing its edges. The filled set
describes the same object as **one solid mass, explained by what is carved out
of it**. Before drawing, answer in one line: _what is the solid thing here, and
which one or two carved features make it unmistakable?_ That sentence is the
icon's concept. An icon without one ends up as an outline with some areas
flooded, which is what this set must not be.

## Working through an icon

1. **Find the body.** The physical object goes solid. If the outline draws
   several objects, each is its own solid.
2. **Pick the carved features.** Keep only what identifies the object: the
   keyhole, the lens, the pizza's crust line. One to three. Drop liquid levels,
   seams, glints and other lines that were only there to give the outline some
   interior.
3. **Leave real lines as lines.** Arrows, wires, handles, stems, antennas, rays,
   steam, waves, chart axes, text, letterforms and currency signs are strokes in
   reality. They stay 2-unit round-capped strokes. Do not fatten them.
4. **Look at it at 16 px.** It has to read there from silhouette alone. Anything
   that turns to grey mush gets simplified or enlarged.
5. **Look at its family.** Same body, same badge position, same carve width as
   its siblings. A variant differs from its base only by the variant's symbol.

## Signs an icon is only half filled

- An object, or the object behind it, still drawn as a hollow 2-unit outline
  although it is a solid thing (the back sheet of a stack, a device, a base).
- One part filled and an equal part hollow for no reason in the subject.
- White lines that trace the old outline's inner edges instead of marking a real
  part, seam or feature.
- Leftover crumbs: slivers, stubs, tiny islands, pinched corners, a stroke that
  pokes out of a body for no reason.
- A contour-following white halo around a badge.
- A shape so completely filled that it no longer says what it is (a plain blob
  where one carved feature would identify it).

Hollow is right where the subject is hollow or the emptiness is the message: a
mug's handle, a ring, a window, an empty battery cell, a dashed "placeholder"
frame, the calendar's header.

## Measurements (24-unit grid)

| What                                             | Size                                              |
| ------------------------------------------------ | ------------------------------------------------- |
| Live area                                        | ink within 1–23, keep Lucide's footprint          |
| Carved symbols and dividing lines                | 2 wide, round caps (Lucide's own stroke, inverted) |
| Gap between two parts that touch or overlap      | 1.5 (1.25 where tight)                            |
| Smallest gap anywhere                            | 1.0                                               |
| Thinnest ink anywhere                            | 1.25                                              |
| Carved dots and eyes                             | radius 1 to 1.25                                  |
| Corners                                          | Lucide's radii: 2–3 outside on bodies             |

- **Symmetry is exact.** Symmetric objects are drawn symmetric about 12.
- **Dividing lines divide**: they run out through the edge.
- **Symbols on a body sit optically centred** in the free area as a cutout.

## Symbols and badges

- If the body has nothing essential inside, the symbol goes centred on it as a
  cutout (`file-plus`, `folder-check`, `calendar-x`).
- If the body needs its own interior (a clock's hands, a face, a person), the
  symbol sits at Lucide's corner and the body makes room with **one clean round
  bite**: a circle centred on the symbol, not a halo that follows its contour.
  The symbol inside is a plain solid or 2-unit stroke that does not touch the body.

## Copies and stacks

The back object is solid too: the visible part of it, separated from the front
one by a 1.5 gap (see `copy`). Not an outline peeking out.

## `-off` icons

Drawn automatically from the base icon: full-size base, Lucide's corner-to-corner
bar, a gap on the bar's upper-right side only. No ring, no gap on both sides.
Only intervene when the base's carved details and the bar leave crumbs; then draw
a simplified body and use `"off": false, "slash": true`.

## Decided by the maintainer: do not undo

- `-off`: as above.
- Gaps between parts are clearly visible, never hairlines (airplay's triangle,
  armchair, mailbox, handbag).
- Kept hollow because it reads better: the anvil's neck, the swatch-book's middle
  swatch, the boom-box handle.
- Vehicles: solid body, wheels merged into the body with a small hub hole, the
  truck's cab hollow.
- Clipboards: solid clip tab with a thin slot, items centred, identical across
  every `clipboard-*`.
- No white halo or outline that serves no purpose (bell-electric's arm, the
  bird's beak and wing, the guitar's neck, which merges with body and headstock).
- Outline shapes like the `link-2` pill are filled solid, with what is inside
  them cut out.
- File icons have no folded-corner line. Calendars keep their hollow header.

## The bar for changing an icon

Nearly every icon was reviewed and approved by eye once. A redraw has to be
**clearly better at a glance**, not merely different. Keep what is right.
