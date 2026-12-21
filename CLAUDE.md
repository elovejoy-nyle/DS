# DraftSight Page Builder

A browser app for making DraftSight drawings simple: pages, a shared title block with
auto-numbering (`{PAGE} OF {PAGECOUNT}`), a parts library of schematic symbols, and a
plain-text DXF export that DraftSight opens directly. Goal: simple enough that a kid could use it.
For PC browsers only: don't spend effort on phone / narrow layouts (below 760 px the existing
stacked layout kicks in; test at desktop width).
Live at https://elovejoy-nyle.github.io/DS/ (GitHub Pages, served from `docs/`).

## Layout

- `docs/` - **the app.** Everything served lives here.
  - `core.js` - pure geometry, project validation, title block variables, SVG/DXF/LISP
    exporters. No DOM access except optional text measuring; also loadable from Node
    (`module.exports`).
  - `app.js` - UI: SVG canvas rendering, tools, selection, undo, side panel.
  - `cad-import.js` - DXF/DWG import adapter. `build.py` copies it inline into
    `index.html` (`<script id="cad-import-adapter">`). Edit `cad-import.js`, not the inline copy.
  - `import-ui.js` - import dialog. DWG decoding loads `libredwg-web` from jsdelivr at runtime.
  - `parts-library.json` - the official symbol library. The live site fetches it directly, so
    replacing it and pushing is enough. The owner edits it in the app's **Part designer** view
    and uses **Download library**; hand-editing also works.
  - `parts-library.js` - generated from the JSON (offline / file:// fallback). Never edit by hand.
  - `PageBuilder.html` - generated single-file portable build. Never edit by hand.
  - `index.html` + `styles.css` - shell. (`style.css` is unused.)
  - `Page_Builder_v0.3.html` - old snapshot; leave alone.
  - `tests/` - Node core tests, Playwright browser tests, ezdxf DXF checks; `TEST-REPORT.md`
    summarizes (written for 0.6; not re-run since).
  - `readme.md`, `CHANGELOG.md` - user-facing notes; add a changelog entry for new features.
- `Dev/` - experiments (DWG importer beta, sample DWG parts). Not served.
- `AutoLISP/`, `inkscape/`, `DCS/` - earlier side projects (LISP scripts, an Inkscape extension).

## Build

After changing `parts-library.json`, `cad-import.js`, or any script, rebuild from `docs/`:

```
python build.py
```

(`rebuild.bat` does the same on Windows.) Commit the regenerated `parts-library.js`,
`index.html`, and `PageBuilder.html` together with the source change.

`build.py` bakes the current `parts-library.json` into `parts-library.js` and `PageBuilder.html`.
If the owner has an **uncommitted** library change in the working tree, don't commit generated
files built from it: build in a scratch copy of `docs/` using `git show HEAD:docs/parts-library.json`,
or ask. Never commit or revert the owner's `parts-library.json` without asking.

## Version

The app version is **0.65**. It appears in the header badge (`<small>` in `docs/index.html`),
`VERSION` in `core.js` (also written into the LISP export), the `docs/readme.md` title, and
`docs/CHANGELOG.md`. The `?v=` tags in `index.html` started at `0.65` too; any later change to
the scripts or stylesheet needs a new `?v=` value (e.g. `0.65.1`) even if the app version stays.

## Rules that bite

- **Bump the `?v=` on the four `<script>` tags and the `styles.css` link in `docs/index.html`
  whenever those files change.** GitHub Pages caches for ~10 minutes; without the bump, browsers
  mix a new `app.js` with an old `core.js` and the app fails to start. `build.py` accepts tags
  with or without `?v=`.
- **Theme (Nyle red / blue / black / white):** UI colors are CSS variables in the `:root` block
  at the top of `styles.css`; canvas colors are the `THEME` object near the top of `app.js`. Use
  those, never new hex codes. Red = primary action and delete, blue = active/selected, black
  header with a red underline (matches nyle.com and the HPC test map). Drawing ink comes from
  `C.ink()` (CAD colors) and is not themed.
- **CSS specificity:** `#inspector button{...}` overrides plain class or id selectors for
  buttons inside the selected-object panel; prefix with `#inspector` to win.
- **Keep the DXF exporter dependency-free.** DraftSight opens DXF natively; DWG export is not
  needed. Adding CAD libraries is what broke an earlier version. Treat DWG *import* as
  experimental and optional (it needs internet access to jsdelivr).
- **Rendering performance:** `renderCanvas()` rebuilds the whole SVG. Never call
  `getBoundingClientRect()` or other layout-reading APIs per entity inside the render loop;
  `pixelSize()` uses a width cached once per redraw (`measureStage()`). Reading layout per
  object made a 5,000-object redraw take 2.6 s instead of ~90 ms.
- **Panning never redraws.** It only calls `applyView()` (sets the SVG `viewBox`), and the
  pan branch of `pointermove` runs before any layout read (`toWorld`, `getBoundingClientRect`),
  using the canvas size captured at pointerdown. A layout read after a viewBox change forces
  a re-layout of every object. Zooming still needs `renderCanvas()` because stroke widths and
  grid pitch depend on `pixelSize()`.
- **Coordinates:** millimetres, CAD Y-up, origin at each page's bottom-left. SVG draws with
  `y = -y`. Pages sit side by side in Model space, separated by `project.gap`.
- **Title block:** template entities are in the title block's local coordinates (lower-left
  origin). Text containing `{VARIABLES}` is auto-fitted to its cell by `fitTemplateText()` in
  `core.js`, which finds cell edges from the template's vertical lines. Apply it anywhere
  title block text is drawn or exported, so screen and DXF match.
- Name collisions: `app.js` is one large closure; grep before adding a function name
  (e.g. `measureCanvas` is already the text-measuring canvas).
- `app.js` keeps a browser backup in `localStorage` under `draftsight-page-builder-v6`.
- **Part designer:** the draft library lives on `project.partDesigner` (so undo covers it) but is
  saved under its own key `page-builder-part-designer`, stripped from Save project, and carried
  over on New/Open project. Designer geometry is offset by `PART_PAD` (20 mm); Download removes
  it and restores original shape ids, so unchanged parts stay byte-identical in the JSON. Parts
  are placed by the lower-left corner of their outline (`symbolGeometry`), and placed parts keep
  their own geometry copy, so library edits never change existing drawings.

## Testing

Node, Playwright and ezdxf are not installed on the owner's Windows machine, so the scripts in
`docs/tests/` won't run as-is. For a quick check, serve `docs/` and use a browser:

```
python -m http.server 8765 --bind 127.0.0.1 --directory docs
```

Load the sample, try the change, and check the console for errors. `window.PageBuilderCore`
(core API) and `window.PageBuilder.getProject()` are available for inspection in the console.

## Git

Git is not on PATH; GitHub Desktop's copy is at
`%LOCALAPPDATA%\GitHubDesktop\app-*\resources\app\git\cmd\git.exe`. The owner commits and
pushes from GitHub Desktop. Work on a branch; `main` is what GitHub Pages serves.
