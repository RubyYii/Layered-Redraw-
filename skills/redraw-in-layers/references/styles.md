# Style families

Keep semantic layers stable across styles. Express style through vector construction or explicit raster mark rules inside each owning layer.

Install the selected machine-readable recipe as `style-recipe.json`. List bundled recipes with `python scripts/layered_redraw.py styles`. Every bundled recipe defines composition, proportion, space model, shape grammar, value structure, colour system, edge system, lighting, rhythm, and material marks. Treat user changes as explicit overrides rather than reducing a style to palette or brush texture.

| Style | Construction | Guardrail |
|---|---|---|
| Minimal line | sparse Bézier contours, varied stroke weight, open negative space | avoid automatic edge tracing |
| Editorial poster | asymmetric crop, broad silhouettes, limited palette, geometric rhythm | forbid artwork text unless declared layer exceptions are required |
| Seal carving | red/stone fields, carved negative paths, irregular pressure | avoid copying protected artist signatures |
| Pencil sketch | layered graphite strokes, hatch groups, pressure variation | group hatching with the owning object |
| Ink wash | translucent shape washes, dry-edge masks, restrained black | avoid filter-heavy muddy output |
| Watercolor | overlapping translucent shapes, paper-colored gaps, granulation patterns | prefer vector-textured; hybrid only by request |
| Oil paint | broad impasto-like vector strokes, opaque color blocks, directional marks | simplify rather than simulate every bristle |
| Woodcut | carved black fields, directional cuts, high contrast | keep cuts grouped by semantic object |
| Risograph | 2–4 spot colors, deliberate registration offset, halftone patterns | preserve separable color groups internally |
| Paper cut | stacked flat shapes, offset edges, restrained shadows | do not turn every paper edge into a top layer |
| Stained glass | closed color cells, strong lead contours, luminous gradients | keep cell groups inside semantic layers |
| Geometric abstraction | polygons, arcs, repeated ratios, dominant relationships | retain the chosen subject idea, not literal detail |
| Blueprint | monoline contours, grids, modular spacing, limited cyan palette | use geometry rather than labels for the v0.6 visual hierarchy |
| Collage | clipped vector shapes, torn-edge paths, overlapping proportion shifts | use hybrid textures only when explicitly allowed |
| Children’s picture book | softened shapes, expressive contours, simplified proportions | avoid unintended infantilization of serious scenes |
| Pixel art | raster-layered logical grid, hard clusters, shared limited palette, deliberate dithering | read `pixel-art.md`; forbid anti-aliasing, soft alpha, blur, and non-integer scaling |

For mixed styles, assign one dominant design system and at most two supporting material treatments. Example: poster composition + pencil subject + restrained watercolour environment.

When the direction is uncertain, generate 2–4 low-detail proofs. First compare composition and proportion variants; then compare value and colour; only then compare surface treatment. Record the chosen direction with `direction-board` before rendering full layers.

## Daily Studio editions

Use this option for a layered SVG when the brief asks for alternative drawing media. Draw the original in normal paint order. Lock the viewBox, semantic layer IDs, pivots, contact points, occlusions and follow links first. Decide what casts a shadow, which surfaces transmit light and where the eye should stop. Give each medium its own treatment of those same forms. Keep the silhouette readable at thumbnail scale and check one small shared detail in grayscale.

- In `sketch`, let the paper supply the brightest tones. Vary nib width, leave breaks at light-facing edges and offset some wash boundaries.
- In `wood`, plan large dark masses before cutting light back out. Change the direction of the cuts where the form turns.
- In `stained`, partition the forms into panes. Use continuous joins and let the lead thickness separate important silhouettes from internal marks.

Place three direct `defs` children under the SVG root. Each contains one direct `g[data-for]` per redrawn layer. All three sets address the same nonempty subset of top-level `g[data-layer="true"]` IDs. Place common gradients and reusable geometry in ordinary defs. Put medium-specific definitions inside that medium's defs, with unique IDs throughout the file. Keep each option self-contained. Do not reference children that another option will remove. The editor replaces the target's children in a copy and retains the outer transform and behavior. Shared layers, including paper texture, can remain outside the sets. A prior edit to an original descendant keeps that entire layer in its original drawing.

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100">
  <g id="sun" data-layer="true" data-label-zh="太阳">
    <circle cx="80" cy="50" r="32" fill="#f3b446"/>
  </g>
  <defs data-daily-medium="sketch">
    <g data-for="sun">
      <circle cx="78" cy="52" r="32" fill="#ffb08a" opacity=".6"/>
      <path d="M50 45Q55 11 91 20Q111 26 112 45" fill="none" stroke="#543733"/>
    </g>
  </defs>
  <defs data-daily-medium="wood">
    <g data-for="sun">
      <circle cx="80" cy="50" r="32" fill="#a03923"/>
      <path d="M49 45L103 41L52 48M56 62L111 54L63 63" fill="#fff1ce"/>
    </g>
  </defs>
  <defs data-daily-medium="stained">
    <g data-for="sun" stroke="#17263c" stroke-width="4">
      <circle cx="80" cy="50" r="32" fill="#ffd652"/>
      <path d="M48 50H112M80 18V82" fill="none"/>
    </g>
  </defs>
</svg>
```

Open the self-contained SVG in Daily Studio, switch to 画风 and compare the four previews. Check the movable layers again after switching. Look for exposed holes, broken contacts and background detail competing with the subject. Keep the original file or a saved draft for future switching. SVG export bakes in the selected drawing. Running `node scripts/smoke_daily.mjs python` creates a standalone `coast-editions.svg` example in its evidence directory.
