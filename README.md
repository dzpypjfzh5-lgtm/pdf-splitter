# PDF splitter

A static page that cuts a PDF into parts small enough to give to Claude. The PDF is processed in the browser and is not uploaded.

| Preset | Max pages per part | Max size per part |
|---|---|---|
| Claude app | 100 | 29 MB |
| Google Drive connector | 80 | 9.5 MB |
| Custom | any, or none | any, or none |

It cuts at whichever cap comes first. The presets are in `PRESETS` in `index.html`.

## Run it

There is no build step. Serve the folder with any static host, or locally:

    python3 -m http.server

Opening `index.html` directly from disk does not work, because the page has to fetch its engine.

## Limits

- A single page larger than the size cap is flagged, not compressed.
- Parts from a password-protected PDF are not protected.
- Bookmarks are not carried into the parts.
- The PDF is held in memory, so very large files may fail, especially on phones.

## Files

- `index.html`: the page, its controls and the ZIP writer
- `worker.js`: runs the engine and finds where to cut
- `qpdf.js`, `qpdf.wasm`: [qpdf](https://github.com/qpdf/qpdf) compiled to WebAssembly, unmodified from [`@neslinesli93/qpdf-wasm`](https://www.npmjs.com/package/@neslinesli93/qpdf-wasm) 0.3.1

Licences for the bundled qpdf files are in `licenses/`. The page also loads two fonts from Google Fonts.
