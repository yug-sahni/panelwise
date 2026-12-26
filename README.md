<img src="logo.svg" alt="" width="72">

# Panelwise

A comic reader that runs in the browser. Open a comic archive, a PDF or a set of images and read it. Files stay on your device; nothing is uploaded.

## Run it

Download or clone the repo and open `index.html`. There is no build step and no server needed.

It can also be hosted as a static site, such as GitHub Pages. There it can be installed as an app that works offline, and that can open CBR, CBZ, CB7 and CBT files directly (Chrome and Edge on a computer).

## Features

- Reads all the common comic formats (see below), including password-protected CBR, CB7 and PDF
- Handles large files by reading them in slices instead of loading them whole (CB7 is the exception)
- One page, two pages or continuous scroll; fit to page or width; zoom and fullscreen
- Manga opens right to left on its own. It is recognised by the file's own metadata, its name, or mostly black-and-white pages; you can switch, and your choice is remembered per comic
- Bookmarks with thumbnails and notes, shown on the page slider
- A shelf that remembers your page, with search, sorting and an optional copy of the comic kept in the browser
- Series are grouped by title and number, and finishing one volume offers the next
- Shelf filters for unread, in progress and finished comics
- Back up the shelf, progress and bookmarks to a file, and restore them anywhere (comic files are not included)
- A grid of all pages, brightness, a warm tint, and trimming of empty margins
- Shows only pictures, never runs anything in an archive, and warns if it contains programs (this is not a virus scan)

## Formats

| Format | Notes |
| --- | --- |
| CBR, RAR | RAR 4 and 5, including solid archives |
| CBZ, ZIP | Password-protected files are not supported |
| CB7, 7Z | All pages are unpacked into memory first, so large files need more of it |
| CBT, TAR, TAR.GZ | |
| PDF | Each page is drawn at about 5 megapixels. Scripts in a PDF never run |
| EPUB | Only books made of pictures, without DRM |
| Images | JPG, PNG, WebP, GIF, AVIF, BMP. Select several, or drop a folder |

The type is detected from the contents, so a wrongly named file still opens. Dropping a folder works when the app is hosted; when it is opened from disk, select the images instead.

## Keys

| Key | Action |
| --- | --- |
| ← → | Turn page |
| Mouse back / forward buttons | Previous / next page |
| Space / Shift+Space | Read on / back |
| Home / End | First / last page |
| 1, 2, 3 | One page, two pages, scroll |
| W | Fit width or whole page |
| + − 0 | Zoom in, out, reset |
| M | Switch reading order |
| B | Add or remove a bookmark |
| T | Show all pages |
| / | Search the shelf |
| F | Fullscreen |
| Esc | Close |

## Files

| File | What it does |
| --- | --- |
| `index.html` | The interface and reader |
| `worker.js` | Unpacks archives in a background worker |
| `logo.svg` | Logo and browser tab icon |
| `manifest.webmanifest`, `sw.js`, `icon-*.png` | Installing and offline use, when hosted |
| `sample.js` | The built-in sample comic, drawn as SVG |
| `unrar.js`, `unrar-wasm.js` | RAR support, from node-unrar-js |
| `7z.js`, `7z-wasm.js` | 7z support, from 7z-wasm. Loaded only when needed |
| `pdf.js`, `pdf-worker.js` | PDF support, from PDF.js. Loaded only when needed |

## Not supported

Password-protected CBZ files, text EPUBs, MOBI/AZW3, DjVu, and TIFF, HEIC or JPEG XL images.

## Third-party code

PDF support comes from [PDF.js](https://github.com/mozilla/pdf.js) and 7z support from [7z-wasm](https://github.com/use-strict/7z-wasm). RAR support comes from [node-unrar-js](https://github.com/YuJianrong/node-unrar.js) and the UnRAR source. See `THIRD_PARTY_LICENSES.txt`.
