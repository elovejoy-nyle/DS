# DraftSight Page Builder 0.65

Live at https://elovejoy-nyle.github.io/DS/. Open **PageBuilder.html** for the self-contained offline copy.

The goal is not to replace DraftSight. Page Builder is a fast schematic repair/drafting tool: open or build a drawing, fix common geometry/page/title-block problems, then export a text DXF for DraftSight.

## New in 0.65

- **Part designer** view for the official parts library: edit, add, copy or delete parts with the normal tools, then **Download library** and push the new `parts-library.json`. **Send selection to Part designer** turns drawn shapes into a part.
- **Drawing tools:** Polyline (P), Break (K, e.g. circle to arc), Erase (E), copy / cut / paste (Ctrl+C / X / V, pastes under the mouse, also across pages).
- **Object snap** (F3): lock onto ends, midpoints, centers and quadrants of existing shapes.
- **Nyle theme** (red / blue / black / white), collapsible Pages and Selected-object panels.
- **Title block** fields shrink to fit their cell instead of running past it.
- **Speed:** redraws about 30x faster on large drawings; panning no longer redraws at all.

## 0.6: repair-oriented CAD import

The importer now retains source layer metadata instead of flattening everything into visible geometry.

- Off/frozen source layers remain in the project and DXF export.
- Hidden source layers are hidden in the editor by default.
- **Imported source layers** lists the source layer state; **Show hidden / off / frozen source layers** reveals retained hidden geometry for inspection.
- Imported entity-level invisibility is retained.
- The browser renderer uses screen-aware strokes so wires remain visible when an imported Model has very large coordinates.

### Reconstructing pages from existing drawings

Import now attempts to turn a multi-page Model into physical Page Builder pages instead of one enormous Sheet.

Page reconstruction modes:

1. **Automatic: Sheets, then Model borders** - use usable Sheet viewport windows first; if they are unavailable, detect repeated large Model page borders.
2. **Existing Sheet viewports only**.
3. **Repeated Model page borders only**.
4. **Keep entire Model as one page** - fallback/manual investigation mode.

Recovered pages are normalized to a common Letter, Legal, A4, or custom paper size where that can be inferred. Model pages export side-by-side with the configured 10 mm gap, and each exported Sheet viewport points at its corresponding Model page.

This is intentionally heuristic for legacy drawings. Always review the import preview before accepting it. Hidden source geometry is preserved; unsupported or simplified entities are listed in the import report.

## Inkscape-style transforms

Selection behavior is now closer to Inkscape:

- Click an object: move/resize mode.
- Click the already-selected object again: rotate mode.
- Click again: return to resize mode.
- Blue square handles resize; blue circular handles rotate.
- Rotation snaps in 90-degree increments for schematic work.
- **Rotate selection 90 deg** works on parts, imported groups, normal groups, primitives, and multi-selections.
- Shift-click and box selection can be rotated/resized/moved together.
- Live legends must be exploded before rotation because their generated layout is not rotation-aware.

## Parts library

The master/default symbol definitions live in:

```text
parts-library.json
```

The easiest way to change it is the **Part designer** tab: edit or add parts, click **Download library**, replace `docs/parts-library.json` with the downloaded file, then commit and push. The live site reads the JSON directly, so no build step is needed for the website. Default parts are generic geometry and do not contain automatic `K1`, `J1`, or `M1` labels; add drawing-specific labels with the normal Text tool.

`parts-library.js` is generated for the offline `PageBuilder.html` / file:// copy. Do not edit it directly. Rebuild it after changing the JSON:

```text
python build.py
```

On Windows use `rebuild.bat`; on Linux/macOS use `./rebuild.sh` or `python3 build.py`.

Projects save only custom parts/overrides. Same-ID custom parts replace the master definition rather than creating a duplicate effective symbol.

## Files

- `PageBuilder.html` - portable single-file application.
- `index.html`, `app.js`, `core.js`, `cad-import.js`, `import-ui.js`, `styles.css` - split source.
- `parts-library.json` - human-editable master symbols.
- `parts-library.js` - generated browser wrapper.
- `build.py` - rebuilds generated library wrapper and portable HTML.

## DWG note

ASCII DXF import is local/offline. Direct DWG import uses the browser DWG decoder path and is still experimental. The application shows a preview and import report before replacing the open project.

For a troublesome DWG, use **Save decoder diagnostic JSON** from the import dialog so the source entity/layer structure can be inspected without guessing.

## Tests

See `TEST-REPORT.md` for the v0.6 core, browser, DXF-structure, and legacy-page-reconstruction checks.
