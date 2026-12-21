# Changelog

## 0.65

- Part designer view for the official parts library, with Download library; Send selection to Part designer; Edit in Part designer. The live site reads `parts-library.json` directly.
- New tools: Polyline (P), Break (K), Erase (E); copy / cut / paste (Ctrl+C / X / V).
- Object snap (F3) to ends, midpoints, centers and quadrants, while drawing, dragging line ends and moving.
- Nyle red / blue / black / white theme; collapsible Pages and Selected-object panels; older library buttons under More library options.
- Title block fields with `{VARIABLES}` slide left, then shrink, to fit their cell.
- Redraws ~30x faster on large drawings (layout read once per redraw); panning only moves the view.
- Versioned script / stylesheet tags so browsers never mix old and new files; `build.py` handles them.
- Undo no longer changes grid / snap / object-snap settings.

## 0.6.0

- Reworked CAD import around schematic repair rather than treating the entire imported Model as one physical page.
- Added automatic page reconstruction: existing Sheet viewport windows first, repeated large Model page borders second.
- Added explicit import modes for Sheet viewports, Model borders, or one giant Model canvas.
- Recovered pages are normalized to physical Letter/Legal/A4/custom page canvases and exported side-by-side with the project gap.
- Preserves source layer names and source off/frozen state through project validation and DXF export.
- Hidden/off/frozen source geometry remains in the project but is hidden in the browser by default; added a source-layer viewer and a Show hidden toggle.
- Preserves entity-level invisibility from imported CAD where available.
- Hidden layers are excluded from page-border detection so archival/alternate geometry such as a hidden title-block layer does not create false pages.
- Added screen-aware SVG strokes so imported wires remain visible at large Model extents without changing exported CAD geometry.
- Added Inkscape-style transform state: first selection uses resize handles; clicking the selected object again switches to rotate handles.
- Added 90-degree handle rotation and Rotate selection 90 deg for normal objects, groups, imported groups, parts, and multi-selection.
- Retained the v0.5 external master parts-library architecture and generic unlabelled starter symbols.

## 0.5.0

- Moved starter/default part definitions out of `core.js` into the human-editable `parts-library.json` master.
- Projects save only custom parts/overrides rather than copying every master symbol.
- Matching part IDs replace/override instead of producing duplicate effective parts.
- Removed automatic K1/J1/M1-style instance labels from bundled generic symbols.
- Updated Ethernet default to a port-face symbol with internal contact marks, centered tab, and no pin numbers.
