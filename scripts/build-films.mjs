// Interval film database builder.
// Reads Wikipedia's "List of Telugu films of <year>" pages (falling back to the
// decade pages for early years) and writes films.json next to index.html.
// Node 18 or newer. No packages needed.  Run:  node scripts/build-films.mjs
// Data: Wikipedia, CC BY-SA 4.0. Credit "Film data: Wikipedia" on the site.

import { writeFileSync } from 'node:fs';
import { extract } from './cast-extract.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'films.json');
const API = 'https://en.wikipedia.org/w/api.php';
const UA = 'IntervalFilmDB/1.0 (Telugu film community site; contact via GitHub repo)';
const FIRST = 1931, LAST = new Date().getFullYear() + 1;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function page(title) {
  const url = `${API}?action=parse&format=json&formatversion=2&prop=text&redirects=1&page=${encodeURIComponent(title)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) { await sleep(3000 * (attempt + 1)); continue; }
      const j = await res.json();
      if (j.error) { if (j.error.code === 'missingtitle') return null; await sleep(4000 * (attempt + 1)); continue; }
      return j.parse.text;
    } catch (e) { await sleep(1500); }
  }
  return null;
}

// ---------- HTML helpers ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-' };
function text(html) {
  return html
    .replace(/<sup[\s\S]*?<\/sup>/gi, '')            // reference markers
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(li|p|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/\[\d+\]|\[[a-z]\]/gi, '')
    .replace(/[ \t ]+/g, ' ')
    .trim();
}
const attr = (tag, name) => { const m = tag.match(new RegExp(name + '\\s*=\\s*"?(\\d+)', 'i')); return m ? +m[1] : 1; };

// Split the page into ordered chunks of headings and wikitables.
function chunks(html) {
  const out = []; const re = /<h([2-4])[^>]*>([\s\S]*?)<\/h\1>|<table[^>]*class="[^"]*wikitable[^"]*"[^>]*>([\s\S]*?)<\/table>/gi;
  let m; while ((m = re.exec(html))) {
    if (m[1]) out.push({ h: text(m[2]) }); else out.push({ t: m[3] });
  }
  return out;
}

// Turn a table into a grid, honouring rowspan and colspan.
function grid(tableHtml) {
  const rows = []; const span = []; // span[col] = {left, value, th}
  const trs = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (const tr of trs) {
    const cells = [...tr.matchAll(/<(t[hd])([^>]*)>([\s\S]*?)(?=<t[hd][\s>]|<\/tr>)/gi)].map(m => ({
      th: m[1].toLowerCase() === 'th', rs: attr(m[2], 'rowspan'), cs: attr(m[2], 'colspan'), html: m[3]
    }));
    const row = []; let col = 0, ci = 0;
    while (ci < cells.length || (span[col] && span[col].left > 0)) {
      if (span[col] && span[col].left > 0) { row[col] = span[col].cell; span[col].left--; col++; continue; }
      const c = cells[ci++]; if (!c) break;
      for (let k = 0; k < c.cs; k++) {
        row[col + k] = c;
        if (c.rs > 1) span[col + k] = { left: c.rs - 1, cell: c };
      }
      col += c.cs;
    }
    rows.push(row);
  }
  return rows;
}

const has = (s, ...w) => w.some(x => s.includes(x));
// One spelling per star, so "Venkatesh Daggubati", "Daggubati Venkatesh" and "Venkatesh" are one person.
const tok = n => n.toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
const CANON = new Map();
[
  ['N. T. Rama Rao', 'N.T. Rama Rao', 'NTR', 'Nandamuri Taraka Rama Rao', 'N. T. R.'],
  ['N. T. Rama Rao Jr.', 'Jr. NTR', 'Jr NTR', 'NTR Jr.', 'NTR Jr', 'N. T. Rama Rao Jr', 'Junior NTR', 'Nandamuri Taraka Rama Rao Jr.'],
  ['Akkineni Nageswara Rao', 'ANR', 'A. Nageswara Rao'],
  ['Krishna', 'Ghattamaneni Krishna', 'Superstar Krishna', 'Ghattamaneni Siva Rama Krishna'],
  ['Nandamuri Balakrishna', 'Balakrishna', 'N. Balakrishna'],
  ['Nagarjuna', 'Akkineni Nagarjuna', 'Nagarjuna Akkineni'],
  ['Venkatesh', 'Venkatesh Daggubati', 'Daggubati Venkatesh', 'Victory Venkatesh'],
  ['Chiranjeevi', 'Konidela Chiranjeevi', 'Megastar Chiranjeevi', 'Chiranjeevi Konidela', 'Konidela Siva Shankaravaraprasad', 'Konidela Siva Sankara Vara Prasad'],
  ['Mahesh Babu', 'Ghattamaneni Mahesh Babu', 'Mahesh Babu Ghattamaneni'],
  ['Pawan Kalyan', 'Konidela Pawan Kalyan'],
  ['Ram Charan', 'Ram Charan Teja', 'Konidela Ram Charan'],
  ['Allu Arjun', 'Allu Arjun Kumar'],
  ['Naga Chaitanya', 'Akkineni Naga Chaitanya', 'Naga Chaitanya Akkineni', 'Chay Akkineni'],
  ['Akhil Akkineni', 'Akhil'],
  ['Samantha Ruth Prabhu', 'Samantha', 'Samantha Akkineni', 'Samantha Prabhu'],
  ['Sai Durgha Tej', 'Sai Dharam Tej', 'Sai Tej', 'Sai Dharam Teja'],
  ['Mohan Babu', 'Manchu Mohan Babu', 'M. Mohan Babu'],
  ['Rana Daggubati', 'Daggubati Rana'],
  ['Nandamuri Kalyan Ram', 'Kalyan Ram', 'N. Kalyan Ram'],
  ['Tamannaah Bhatia', 'Tamannaah', 'Tamanna', 'Tamanna Bhatia'],
  ['Ramya Krishnan', 'Ramya Krishna'],
  ['Vijayashanti', 'Vijayashanthi', 'Vijaya Shanthi'],
  ['Trisha', 'Trisha Krishnan'],
  ['Shriya Saran', 'Shriya', 'Shreya Saran'],
  ['Kajal Aggarwal', 'Kajal Agarwal'],
  ['Bhumika Chawla', 'Bhumika', 'Bhoomika Chawla'],
  ['Nithya Menen', 'Nithya Menon'],
  ['Srikanth', 'Meka Srikanth'],
  ['Jagapati Babu', 'Jagapathi Babu'],
  ['Rajasekhar', 'Dr. Rajasekhar'],
  ['Gopichand', 'Tottempudi Gopichand'],
  ['Nithiin', 'Nithin'],
  ['Vijay Deverakonda', 'Vijay Devarakonda'],
  ['Prabhas', 'Prabhas Raju', 'Uppalapati Prabhas'],
  ['Ravi Teja', 'Raviteja'],
  ['Nani', 'Ghanta Naveen Babu'],
].forEach(([c, ...a]) => [c, ...a].forEach(x => CANON.set(tok(x), c)));
const canon = n => CANON.get(tok(n)) || n.trim();
// Spelling-proof key: "Chatrapathi" = "Chhatrapati", "Baahubali 2: The Conclusion" = "Baahubali: The Conclusion".
const skel = t => t.toLowerCase().replace(/\(.*?\)/g, '').replace(/\bthe\b|\bpart\b|[0-9]/g, '').replace(/[^a-z]/g, '').replace(/h/g, '').replace(/(.)\1+/g, '$1');
const splitNames = s => s.split(/\n|,|;|\band\b/).filter(x => !/\((?:[^)]*\b)?(voice|narrat)/i.test(x)).map(x => x.replace(/\(.*?\)/g, '').trim()).filter(x => x && x.length > 1 && !/^(n\/a|tba|tbd|-)$/i.test(x));
const yearIn = s => { const m = String(s).match(/\b(19[3-9]\d|20[0-4]\d)\b/); return m ? +m[1] : null; };

function parse(html, pageYear) {
  const films = []; let headingYear = null;
  for (const ch of chunks(html)) {
    if (ch.h !== undefined) { const y = yearIn(ch.h); if (y) headingYear = y; continue; }
    const g = grid(ch.t); if (!g.length) continue;
    // header row = first row that is all <th> and names a title column
    let hi = g.findIndex(r => r.length && r.filter(c => c && c.th).length >= 2 && r.some(c => c && c.th && /^(title|film|films|movie)\b/i.test(text(c.html))));
    if (hi < 0) continue;
    const head = g[hi].map(c => text(c.html).toLowerCase());
    const col = (...w) => head.findIndex(h => has(h, ...w));
    const iT = col('title', 'film'), iD = col('director'), iC = col('cast', 'starring', 'actors');
    const iY = col('year'), iO = col('opening', 'release', 'date'), iG = col('genre');
    if (iT < 0) continue;
    for (const r of g.slice(hi + 1)) {
      const uniq = [...new Set(r.filter(Boolean))];
      if (uniq.length === 1) { const tx = text(uniq[0].html); const yy = yearIn(tx); if (yy && tx.length < 12) headingYear = yy; continue; }
      const tc = r[iT]; if (!tc || (tc.th && r.every(c => c && c.th))) continue;
      let title = text(tc.html).split('\n')[0].replace(/[†‡*]+$/, '').trim();
      const lm = tc.html.match(/<a[^>]*href="\/wiki\/([^"#?]+)"/i);
      const wiki = lm && !/^(File|Category|Help|Special|Template):/.test(lm[1]) ? decodeURIComponent(lm[1]).replace(/_/g, ' ') : '';
      if (!title || title.length > 90 || /^(title|film)$/i.test(title)) continue;
      const year = (iY >= 0 && r[iY] && yearIn(text(r[iY].html))) || (iO >= 0 && r[iO] && yearIn(text(r[iO].html))) || headingYear || pageYear;
      if (!year) continue;
      const director = iD >= 0 && r[iD] ? splitNames(text(r[iD].html)).slice(0, 3) : [];
      const cast = iC >= 0 && r[iC] ? splitNames(text(r[iC].html)) : [];
      const genres = iG >= 0 && r[iG] ? text(r[iG].html).split(/[\n,/]/).map(x => x.trim()).filter(Boolean).slice(0, 3) : [];
      films.push({ t: title, y: year, d: director, c: cast, ...(wiki ? { w: wiki } : {}), ...(genres.length ? { g: genres } : {}) });
    }
  }
  return films;
}

// ---------- run ----------
export { parse, grid, text };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
async function main() {
  const all = []; let pages = 0;
  if (process.argv.includes('--from-raw')) {
    const { readdirSync, readFileSync } = await import('node:fs');
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'raw');
    for (const f of readdirSync(dir).filter(f => f.endsWith('.html')).sort()) {
      const html = readFileSync(join(dir, f), 'utf8');
      const ym = f.match(/of_(\d{4})\.html$/);
      const got = parse(html, ym ? +ym[1] : null);
      pages++; all.push(...got.map(x => ({ ...x, src: ym ? 'year' : 'decade' })));
      console.log(`${f}: ${got.length} films`);
    }
  } else {
    for (let y = FIRST; y <= LAST; y++) {
      const html = await page(`List of Telugu films of ${y}`);
      if (html) { pages++; const got = parse(html, y); all.push(...got.map(x => ({ ...x, src: 'year' }))); console.log(`${y}: ${got.length} films`); }
      await sleep(1200);
    }
    for (let d = 1930; d <= 2020; d += 10) {
      const html = await page(`List of Telugu films of the ${d}s`);
      if (html) { pages++; const got = parse(html, null); all.push(...got.map(x => ({ ...x, src: 'decade' }))); console.log(`${d}s: ${got.length} films`); }
      await sleep(1200);
    }
  }
  // Full casts. Each film's own Wikipedia article (infobox + Cast section, cameos included)
  // and Wikidata are merged in as a union, never capped. Wikidata also adds missing films.
  if (process.argv.includes('--from-raw')) {
    const { readdirSync, readFileSync, existsSync } = await import('node:fs');
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'raw');
    const union = (a, b) => { const k = new Set(a.map(tok)); for (const x of b) if (x && !k.has(tok(x))) { k.add(tok(x)); a.push(x); } return a; };
    const artFile = join(dir, 'articles.json');
    if (existsSync(artFile)) {
      const art = JSON.parse(readFileSync(artFile, 'utf8')); let n = 0;
      for (const f of all) {
        let a = f.w && art[f.w]; if (!a) continue;
        if (a.cs || a.st) { const re = extract(`{{Infobox film\n| starring = ${a.st || ''}\n| director = ${(a.d || []).map(x => '[[' + x + ']]').join(', ')}\n}}\n== Cast ==\n${a.cs || ''}\n== End ==`); a = { c: re.c.length ? re.c : a.c, d: a.d }; }
        union(f.c, a.c || []); if (!f.d.length && a.d && a.d.length) f.d = a.d.slice(0, 3); f.art = (a.c || []).length >= 3; n++;
      }
      console.log(`Articles: full cast merged for ${n} films`);
    }
    const wd = readdirSync(dir).filter(f => /^wikidata-\d+\.json$/.test(f)).flatMap(f => JSON.parse(readFileSync(join(dir, f), 'utf8')));
    const have = new Map(); all.forEach(f => { for (const dy of [-1, 0, 1]) { const k = skel(f.t) + ':' + (f.y + dy); if (!have.has(k)) have.set(k, f); } });
    let added = 0, grown = 0;
    for (const w of wd) {
      if (!w.t || !w.y || /^Q\d+$/.test(w.t)) continue;
      const hit = have.get(skel(w.t) + ':' + w.y);
      if (hit) { const n0 = hit.c.length; if (!hit.art) union(hit.c, w.c); if (hit.c.length > n0) grown++; if (!hit.d.length && w.d.length) hit.d = w.d.slice(0, 3); continue; }
      const f = { t: w.t.replace(/\s*\((\d{4} )?film\)$/i, ''), y: w.y, d: w.d.slice(0, 3), c: [...w.c], src: 'wikidata' };
      all.push(f); added++; for (const dy of [-1, 0, 1]) have.set(skel(f.t) + ':' + (f.y + dy), f);
    }
    console.log(`Wikidata: ${wd.length} films read, ${added} added, ${grown} casts extended`);
  }
  // one spelling per person inside a film: "Shruti Hassan" = "Shruti Haasan", "Chakraborthy" = "Chakraborty"
  const near = n => n.toLowerCase().replace(/[^a-z]/g, '').replace(/h/g, '').replace(/y/g, 'i').replace(/(.)\1+/g, '$1');
  const uniq = l => { const seen = new Set(); return l.map(canon).filter(n => { const k = near(n); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  for (const f of all) { f.c = uniq(f.c); f.d = uniq(f.d); }
  // de-duplicate on title + year; prefer year pages, then the record with the most cast
  const key = f => skel(f.t) + ':' + f.y;
  const score = f => (f.src === 'year' ? 100 : 0) + f.c.length + (f.d.length ? 5 : 0);
  const map = new Map();
  for (const f of all) { const k = key(f); const o = map.get(k); if (!o || score(f) > score(o)) map.set(k, f); }
  const films = [...map.values()].map(({ src, w, art, ...f }) => f).sort((a, b) => a.y - b.y || a.t.localeCompare(b.t));
  const byDecade = {}; films.forEach(f => { const d = Math.floor(f.y / 10) * 10; byDecade[d] = (byDecade[d] || 0) + 1; });
  writeFileSync(OUT, JSON.stringify({ source: 'Wikipedia, CC BY-SA 4.0', built: new Date().toISOString(), count: films.length, films }));
  console.log(`\nDone: ${films.length} films from ${pages} pages -> ${OUT}`);
  console.log('By decade:', JSON.stringify(byDecade));
}
