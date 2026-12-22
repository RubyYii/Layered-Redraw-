# Layer contract

Use 5–20 non-empty semantic layers. Prefer 8–12. Vector projects express them as top-level SVG groups; raster projects express them as ordered full-canvas PNG files in `layers/index.json`.

## Required SVG structure

```xml
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
     viewBox="0 0 1200 800">
  <g id="layer-background"
     data-layer="true"
     data-layer-type="vector"
     data-blend-mode="normal"
     data-depends-on=""
     opacity="1"
     inkscape:groupmode="layer"
     inkscape:label="Background">
    <!-- editable objects and subgroups -->
  </g>
</svg>
```

## Invariants

- Place semantic layers directly under the root `<svg>`; `<defs>`, `<style>`, `<title>`, and metadata may precede them.
- Name IDs `layer-<semantic-name>` with lowercase ASCII letters, digits, and hyphens.
- Never reuse an ID anywhere in the SVG.
- Keep the same top-level IDs when switching styles.
- Put brush marks, highlights, shadows, contours, and texture subgroups inside the owning semantic layer.
- Keep minor repeated objects together when they share edit intent.
- Split a subject only when the parts are likely to require independent edits.
- Store an optional `data-bbox="x y width height"` hint; the editor computes live geometry when possible.
- Record opacity, blend mode, visibility, lock state, bilingual labels, and dependency relationships as revision-bearing layer state.
- Keep `depends_on` acyclic. Use it for edit relationships, not merely because two layers overlap.
- When `layer-plan.json` exists, preserve its stable IDs and region ownership unless the user explicitly approves restructuring.
- Do not create one layer per depth band. Combine semantic class, occlusion, treatment, depth, edit priority, and prompt intent.
- Keep raw normalized depth separate from art-directed layer depth; both may be recorded on the plan, but only the latter controls stylized stacking.

## Output modes

- `vector-strict`: no `<image>` elements; use vector primitives, patterns, masks, gradients, and filters.
- `vector-textured`: remain vector but allow more expensive patterns, masks, filters, and repeated marks.
- `hybrid`: allow local embedded or linked raster textures while keeping semantic top-level layers vector-addressable.
- `raster-layered`: use registered full-canvas PNG renders with alpha above the bottom layer. Each entry may be `raster`, `pixel`, or `vector`; a vector entry additionally points to a safe local SVG `editable_source`. Read `raster-contract.md`.

## Positions, support and movement

When planning multiple movable objects, sketch their actual contact points, extents and intended occlusion on one shared canvas before drawing individual layers. Keep a complete underpainting behind every movable object. A cutout made from a flattened master may reveal a gap, a baked shadow or repeated scenery. Check it by moving the group off its original location and inspecting the exposed area.

For the daily editor, keep each independently movable unit on the top level. Put parts that must rotate and scale together inside one SVG group. Use separate layers for independent edits. Optional annotations are read from the original artwork or the raster layer index.

| Intent | Top-level SVG group | PNG entry |
| --- | --- | --- |
| Edit dependency only | `data-depends-on="layer-glass"` | `"depends_on": ["layer-glass"]` |
| Also follow its translation | `data-follow="layer-glass"` | `"follow": "layer-glass"` |
| How to follow changes of pose | `data-follow-mode="attach"` | `"follow_mode": "attach"` |
| Use an explicit pivot | `data-pivot="846 350"` | `"pivot": [846, 350]` |
| Point that should stay on a surface | `data-support="layer-table" data-contact="798 641"` | `"support": "layer-table", "contact": [798, 641]` |
| Paper grain excluded from coverage | `data-decoration="true"` | `"decoration": true` |

Declare each follow or support target in the same layer's dependencies. A child follows at most one parent. A support uses one local point in the moving layer's coordinates, measured against the surface alpha after transforms. The daily editor reports contact, it does not constrain movement. Give the root SVG an optional `data-focus` containing a stable layer ID to select the main subject when opening a new composition.

For each draft, name the intended focal object and a reference. Try the same scene with a close main object, a larger foreground detail, or grouped objects beside a quiet area. Keep the style constant while checking size, direction of gaze, intervals, contacts, and near-tangencies at thumbnail size. Then compare styles at a fixed pose. Place rigid items with uniform scale first. Use horizontal stretch or shear deliberately. A different camera angle needs another view of the object.

The optional pivot is local to the layer before its SVG transform. PNG layers use the full image canvas. Without a pivot, the editor uses an authored contact, a known sample anchor, or the layer's center. A follow mode requires a follow target. `move` (default) follows translation. `attach` inherits the parent's change of pose, including reflection and shear. `floor` also follows changes of size and width around the parent's anchor, keeping its own orientation and shear. Check the base, rim and shadow after rotation. A single point of support cannot prove the whole base is seated.

Check with horizontal and vertical moves, a rotation, a scale change, a crop and a saved draft reopen. Compare follower center offsets, unchanged independent objects and intended foreground order. A high overlap is expected for the glass in front of a coaster. Shadows follow a translation only if their light direction can stay fixed. Reflections, gaze and perspective may require redrawing.

## Material and scale in daily illustrations

Give each independently restyled subject its own transparent, named top-level layer. Keep a contact shadow, supporting surface, nearby objects and any foreground occluder separate. Keep identifying interior marks such as the segments of a lemon on the object when they should deform with its outline. Avoid baking a rectangular background into a cutout.

Record the intended surface, behavior and amount separately in the brief. For example, a silver star can retain sharp reflections as its lower points drip like melting ice. Check the unchanged scene first, then vary one of material, shape or size at a time. Inspect the silhouette at thumbnail size and recheck support and overlaps at full size. Intentional foreshortening and exaggeration may warrant keeping a flagged proportion.

## Recommended layer plan

Adapt this plan rather than applying it mechanically:

1. background or paper;
2. sky or far environment;
3. distant forms;
4. midground structures;
5. primary subject;
6. secondary subjects;
7. ground or water;
8. lighting and reflections;
9. foreground framing;
10. atmosphere and finishing marks.
