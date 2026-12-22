<img src="logo.svg" alt="" width="72">

# Panelwise

A comic reader that runs in the browser. Open a CBR, CBZ or CBT file and read it. Files stay on your device; nothing is uploaded.

## Run it

Download or clone the repo and open `index.html`. There is no build step and no server needed.

It can also be hosted as a static site.

## Features

- Reads CBR (RAR 4 and 5, including solid and password-protected), CBZ and CBT
- Handles large files by reading them in slices instead of loading them whole
- One page, two pages or continuous scroll; fit to page or width; zoom and fullscreen
- Left-to-right or right-to-left order, set automatically when `ComicInfo.xml` marks a manga
- A shelf that remembers your page, with an optional copy of the comic kept in the browser
- Shows only pictures, never runs anything in an archive, and warns if it contains programs (this is not a virus scan)

## Keys

| Key | Action |
| --- | --- |
| ← → | Turn page |
| Space / Shift+Space | Read on / back |
| Home / End | First / last page |
| 1, 2, 3 | One page, two pages, scroll |
| W | Fit width or whole page |
| + − 0 | Zoom in, out, reset |
| M | Switch reading order |
| F | Fullscreen |
| Esc | Close |

## Files

| File | What it does |
| --- | --- |
| `index.html` | The interface and reader |
| `worker.js` | Unpacks archives in a background worker |
| `logo.svg` | Logo and browser tab icon |
| `sample.js` | The built-in sample comic, drawn as SVG |
| `unrar.js`, `unrar-wasm.js` | RAR support, from node-unrar-js |

## Not supported

CB7 and PDF files, and password-protected CBZ files.

## Third-party code

RAR support comes from [node-unrar-js](https://github.com/YuJianrong/node-unrar.js) and the UnRAR source. See `THIRD_PARTY_LICENSES.txt`.
