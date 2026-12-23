/* Reads comic archives off the main thread. Files are read in slices, so a
   large comic is never loaded into memory whole. Only image entries are shown;
   nothing in an archive is ever run.
   index.html starts this function in a worker from its text, because browsers
   refuse worker files when a page is opened straight from a folder. */
function panelwiseWorker() {
'use strict';

const IMG = /\.(jpe?g|jpe|jfif|png|webp|gif|avif|bmp)$/i;
const TYPES = { png: 'png', webp: 'webp', gif: 'gif', avif: 'avif', bmp: 'bmp' };
const mime = n => 'image/' + (TYPES[n.split('.').pop().toLowerCase()] || 'jpeg');
const base = n => n.split(/[\\/]/).pop();
const isJunk = n => /(^|[\\/])(__MACOSX[\\/]|\.|Thumbs\.db$|desktop\.ini$)/i.test(n);
const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const fail = (code, message) => Object.assign(new Error(message), { code });

let book; // { entries: [{name, size, dir}], read(entryIndex) -> Blob }

/* ---------- ZIP (.cbz) ---------- */
async function openZip(file) {
  const bytes = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer());
  const tailAt = Math.max(0, file.size - 65557);
  const tail = await bytes(tailAt, file.size);
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw fail('damaged', 'This file is incomplete. The download may have stopped early.');
  let count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true);
  if (at === 0xffffffff || count === 0xffff) {
    const loc = await bytes(tailAt + e - 20, tailAt + e);
    if (loc.getUint32(0, true) !== 0x07064b50) throw fail('damaged', 'This comic archive is damaged.');
    const p = Number(loc.getBigUint64(8, true)), z = await bytes(p, p + 56);
    count = Number(z.getBigUint64(32, true)); size = Number(z.getBigUint64(40, true)); at = Number(z.getBigUint64(48, true));
  }
  const cd = await bytes(at, at + size), entries = [];
  for (let p = 0, i = 0; i < count && p + 46 <= cd.byteLength; i++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw fail('damaged', 'This comic archive is damaged.');
    const n = cd.getUint16(p + 28, true), x = cd.getUint16(p + 30, true), c = cd.getUint16(p + 32, true);
    const flags = cd.getUint16(p + 8, true);
    const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'windows-1252').decode(new Uint8Array(cd.buffer, p + 46, n));
    const h = { name, dir: name.endsWith('/'), locked: !!(flags & 1), method: cd.getUint16(p + 10, true),
      packed: cd.getUint32(p + 20, true), size: cd.getUint32(p + 24, true), at: cd.getUint32(p + 42, true) };
    for (let q = p + 46 + n, end = q + x; q + 4 <= end;) { // zip64 sizes
      const id = cd.getUint16(q, true), len = cd.getUint16(q + 2, true);
      if (id === 1) {
        let r = q + 4;
        for (const k of ['size', 'packed', 'at']) if (h[k] === 0xffffffff) { h[k] = Number(cd.getBigUint64(r, true)); r += 8; }
      }
      q += 4 + len;
    }
    entries.push(h);
    p += 46 + n + x + c;
  }
  return {
    entries,
    async read(i) {
      const h = entries[i];
      if (h.locked) throw fail('locked', 'This file is password protected. Panelwise can only open passwords on CBR, CB7 and PDF files.');
      const l = await bytes(h.at, h.at + 30);
      const from = h.at + 30 + l.getUint16(26, true) + l.getUint16(28, true);
      const raw = file.slice(from, from + h.packed);
      if (h.method === 0) return new Blob([await raw.arrayBuffer()]);
      if (h.method !== 8) throw fail('method', 'This page uses a compression method browsers cannot read.');
      return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    }
  };
}

/* ---------- TAR (.cbt) ---------- */
async function openTar(file) {
  const entries = [], dec = new TextDecoder();
  let at = 0, long = '';
  while (at + 512 <= file.size) {
    const b = new Uint8Array(await file.slice(at, at + 512).arrayBuffer());
    if (!b[0]) break;
    const str = (o, n) => dec.decode(b.subarray(o, o + n)).split('\0')[0];
    const size = parseInt(str(124, 12).trim(), 8) || 0, kind = str(156, 1);
    if (kind === 'L') long = dec.decode(await file.slice(at + 512, at + 512 + size).arrayBuffer()).split('\0')[0];
    else {
      if (kind === '' || kind === '0' || kind === '5') entries.push({ name: long || (str(345, 155) ? str(345, 155) + '/' : '') + str(0, 100), size, dir: kind === '5', at: at + 512 });
      long = '';
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return { entries, read: async i => new Blob([await file.slice(entries[i].at, entries[i].at + entries[i].size).arrayBuffer()]) };
}

/* ---------- RAR (.cbr), through the unrar library ---------- */
const RAR_ERRORS = {
  11: ['memory', 'There was not enough memory to open this comic.'],
  12: ['damaged', 'This part of the archive is damaged. The download may be incomplete.'],
  13: ['damaged', 'This is not a readable RAR archive.'],
  22: ['password', 'This comic needs a password.'],
  24: ['password', 'That password did not work.']
};
async function openRar(file, password, wasm) {
  const bin = Uint8Array.from(atob(wasm), c => c.charCodeAt(0));
  const unrar = await panelwiseUnrar()({ wasmBinary: bin });
  const sync = new FileReaderSync(), blocks = new Map(), BLOCK = 16384;
  const slice = (a, b) => new Uint8Array(sync.readAsArrayBuffer(file.slice(a, b)));
  const readAt = (pos, size) => {
    if (size > BLOCK) return slice(pos, pos + size);
    const out = new Uint8Array(size); // small header reads come from cached blocks
    for (let done = 0; done < size;) {
      const n = Math.floor((pos + done) / BLOCK);
      if (!blocks.has(n)) blocks.set(n, slice(n * BLOCK, (n + 1) * BLOCK));
      const part = blocks.get(n).subarray(pos + done - n * BLOCK).subarray(0, size - done);
      out.set(part, done); done += part.length;
    }
    return out;
  };
  // The callbacks the unrar module calls for its input and output files.
  let pos = 0, out = [];
  unrar.extractor = {
    open: () => { pos = 0; return 1; },
    create: () => { out = []; return 2; },
    close() {},
    read(fd, buf, size) {
      if (fd !== 1 || pos + size > file.size) return -1;
      unrar.HEAPU8.set(readAt(pos, size), buf); pos += size; return size;
    },
    write(fd, buf, size) { out.push(unrar.HEAPU8.slice(buf, buf + size)); return true; },
    tell: fd => fd === 1 ? pos : out.reduce((n, b) => n + b.length, 0),
    seek(fd, to, how) {
      if (fd !== 1) return true;
      const p = how === 'SET' ? to : how === 'CUR' ? pos + to : file.size - to;
      if (p < 0 || p > file.size) return false;
      pos = p; return true;
    }
  };
  let arc = null, next = 0;
  const stop = () => { if (arc) arc.delete(); arc = null; next = 0; };
  const check = code => {
    if (!code) return;
    stop();
    throw fail(...(RAR_ERRORS[code] || ['damaged', 'This archive could not be read (error ' + code + ').']));
  };
  const start = list => {
    stop(); arc = new unrar.RarArchive();
    const h = arc.open('comic.rar', password || '', list);
    check(h.state.errCode); return h;
  };
  const head = start(true), entries = [];
  for (;;) {
    const h = arc.getFileHeader();
    if (h.state.errCode === 10) break;
    check(h.state.errCode);
    entries.push({ name: h.name, size: h.unpSize, dir: !!(h.flags & 0x20), locked: !!(h.flags & 4) });
    check(arc.readFile(true).errCode);
  }
  stop();
  if (entries.some(e => e.locked) && !password) throw fail('password', 'This comic needs a password.');
  const solid = !!(head.flags & 8), kept = new Map();
  return {
    entries, solid, multi: !!(head.flags & 1),
    // Reading forward keeps the archive open; going back reopens it. Solid
    // archives can only be unpacked in order, so their pages are kept.
    async read(i) {
      if (kept.has(i)) return kept.get(i);
      if (!arc || i < next) start(false);
      for (;;) {
        const h = arc.getFileHeader();
        check(h.state.errCode === 10 ? 12 : h.state.errCode);
        const at = next++, want = at === i || (solid && IMG.test(entries[at].name));
        out = [];
        check(arc.readFile(!want).errCode);
        if (!want) continue;
        const blob = new Blob(out); out = [];
        if (solid) kept.set(at, blob);
        if (at === i) return blob;
      }
    }
  };
}

/* ---------- 7z (.cb7), through 7-Zip ---------- */
// 7z files usually pack every page into one block, so all the pictures are
// unpacked once and then handed out.
async function open7z(file, password, wasm) {
  let log = [];
  // The file list sits at the end. When it is encrypted itself, it names the
  // AES coder, and 7-Zip then stops without saying why.
  const v = new DataView(await file.slice(0, 32).arrayBuffer());
  const from = 32 + Number(v.getBigUint64(12, true)), size = Number(v.getBigUint64(20, true));
  if (from + size > file.size) throw fail('damaged', 'This file is incomplete. The download may have stopped early.');
  const list = String.fromCharCode(...new Uint8Array(await file.slice(from, from + Math.min(size, 4096)).arrayBuffer()));
  const hidden = list[0] === '\x17' && list.includes('\x06\xf1\x07\x01');
  if (hidden && !password) throw fail('password', 'This comic needs a password.');
  const zip = await panelwise7z()({ wasmBinary: Uint8Array.from(atob(wasm), c => c.charCodeAt(0)), print: l => log.push(l), printErr: l => log.push(l) });
  const run = (...args) => {
    log = []; let code;
    try { code = zip.callMain(args); } catch (e) { code = typeof e === 'number' ? (hidden ? -1 : 2) : e.status ?? 8; }
    const text = log.join('\n');
    if (code === -1 || /wrong password|encrypted archive/i.test(text)) throw fail('password', password ? 'That password did not work.' : 'This comic needs a password.');
    if (code === 8 || /can't allocate|not enough memory|no space left/i.test(text)) throw fail('memory', 'There was not enough memory to unpack this comic.');
    if (code > 1) throw fail('damaged', 'This 7z archive is damaged or incomplete.');
    return text;
  };
  const FS = zip.FS, pass = '-p' + (password || '');
  FS.mkdir('/in'); FS.mkdir('/out');
  FS.mount(zip.WORKERFS, { blobs: [{ name: 'comic.7z', data: file }] }, '/in');
  const entries = run('l', '-slt', '-ba', '-bsp0', pass, '/in/comic.7z').split(/\n(?=Path = )/).map(t => {
    const get = k => (t.match(new RegExp('^' + k + ' = (.*)$', 'm')) || [])[1] || '';
    return { name: get('Path'), size: +get('Size') || 0, dir: /^D/.test(get('Attributes')) };
  }).filter(e => e.name);
  run('x', '-y', '-bsp0', '-ssc-', pass, '-o/out', '/in/comic.7z', '-r', ...['jpg', 'jpeg', 'jpe', 'jfif', 'png', 'webp', 'gif', 'avif', 'bmp', 'xml'].map(x => '*.' + x));
  return {
    entries,
    async read(i) {
      const e = entries[i];
      if (!e.blob) {
        const path = '/out/' + e.name;
        try { e.blob = new Blob([FS.readFile(path)]); } catch (x) { throw fail('damaged', 'This page could not be unpacked.'); }
        FS.unlink(path);
      }
      return e.blob;
    }
  };
}

/* ---------- EPUB: a ZIP of web pages, usable when each page holds a picture ---------- */
async function epubPages(zip) {
  const find = n => zip.entries.findIndex(e => e.name === n);
  const text = async i => (await zip.read(i)).text();
  const plain = s => s.replace(/&amp;/g, '&');
  const attr = (tag, k) => plain((tag.match(new RegExp('(?:^|\\s)' + k + '\\s*=\\s*["\']([^"\']*)', 'i')) || [])[1] || '');
  const join = (from, to) => {
    const out = from.split('/').slice(0, -1);
    let path = to.split('#')[0]; try { path = decodeURIComponent(path); } catch (e) { /* keep as written */ }
    for (const p of path.split('/')) p === '..' ? out.pop() : p && p !== '.' && out.push(p);
    return out.join('/');
  };
  const box = find('META-INF/container.xml');
  if (box < 0) return null;
  const root = attr((await text(box)).match(/<(?:\w+:)?rootfile\s[^>]*>/i)?.[0] || '', 'full-path'), opfAt = find(root);
  if (opfAt < 0) throw fail('damaged', 'This EPUB is damaged.');
  const opf = await text(opfAt), items = new Map();
  for (const [t] of opf.matchAll(/<(?:\w+:)?item\s[^>]*>/gi)) items.set(attr(t, 'id'), join(root, attr(t, 'href')));
  const spine = [...opf.matchAll(/<(?:\w+:)?itemref\s[^>]*>/gi)].map(([t]) => items.get(attr(t, 'idref'))).filter(Boolean);
  const pages = []; let words = 0;
  for (const doc of spine) {
    if (IMG.test(doc)) { if (find(doc) >= 0) pages.push(find(doc)); continue; }
    const at = find(doc); if (at < 0) continue;
    const html = await text(at);
    words += html.replace(/<(head|style|script)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]*>/g, ' ').split(/\s+/).length;
    for (const [t] of html.matchAll(/<(?:\w+:)?(?:img|image)\s[^>]*>/gi)) {
      const i = find(join(doc, attr(t, 'src') || attr(t, 'xlink:href') || attr(t, 'href')));
      if (i >= 0 && IMG.test(zip.entries[i].name) && pages.at(-1) !== i) pages.push(i);
    }
  }
  if (!pages.length || pages.length < spine.length / 2 || words > 150 * pages.length) throw fail('type', 'This EPUB is a text book, not a comic. Panelwise only shows EPUBs made of pictures.');
  const tag = k => plain((opf.match(new RegExp('<dc:' + k + '[^>]*>([^<]*)', 'i')) || [])[1] || '').trim();
  return { pages, title: tag('title'), manga: /page-progression-direction\s*=\s*["']rtl/i.test(opf) };
}

/* ---------- messages ---------- */
async function open({ file, password, wasm, wasm7z }) {
  const b = new Uint8Array(await file.slice(0, 264).arrayBuffer());
  const s = String.fromCharCode(...b);
  if (!file.size) throw fail('damaged', 'This file is empty.');
  if (s.startsWith('Rar!')) book = await openRar(file, password, wasm);
  else if (s.startsWith('PK')) book = await openZip(file);
  else if (s.slice(257, 262) === 'ustar') book = await openTar(file);
  else if (s.startsWith('MZ')) throw fail('program', 'This is a Windows program, not a comic. Don’t run it. Scan it or delete it.');
  else if (s.startsWith('7z\xbc\xaf\x27\x1c')) book = await open7z(file, password, wasm7z);
  else if (s.startsWith('\x1f\x8b')) book = await openTar(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).blob());
  else throw fail('type', 'This isn’t a kind of file Panelwise can read. It opens CBR, CBZ, CB7, CBT, PDF, picture EPUBs and images.');

  if (s.startsWith('PK')) {
    const epub = await epubPages(book);
    if (epub) return { ...epub, xml: '', multi: false, pages: epub.pages.map(e => ({ e, name: book.entries[e].name })),
      others: book.entries.filter(e => !e.dir && /\.(exe|scr|bat|cmd|com|msi|dll|vbs|lnk|ps1|jar|apk)$/i.test(e.name)).map(e => base(e.name)) };
  }

  const pages = [], others = [];
  let info = -1;
  book.entries.forEach((e, i) => {
    if (e.dir || isJunk(e.name)) return;
    if (IMG.test(e.name)) pages.push({ e: i, name: e.name, size: e.size });
    else { others.push(base(e.name)); if (/^ComicInfo\.xml$/i.test(base(e.name))) info = i; }
  });
  if (!pages.length) throw fail('empty', others.length ? 'There are no pictures in this archive. It contains: ' + others.slice(0, 6).join(', ') : 'There are no pictures in this archive.');
  pages.sort((a, b) => order.compare(a.name, b.name));
  let xml = '';
  if (info >= 0 && !book.solid) try { xml = await (await book.read(info)).text(); } catch (e) { /* optional */ }
  return { pages, others, xml, multi: !!book.multi };
}

let queue = Promise.resolve();
onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      const value = data.op === 'open' ? await open(data)
        : new Blob([await book.read(data.entry)], { type: mime(data.name) });
      postMessage({ id: data.id, value });
    } catch (e) {
      postMessage({ id: data.id, error: { code: e.code || 'error', message: e.code ? e.message : 'Something went wrong reading this file: ' + (e.message || e) } });
    }
  });
};
}
