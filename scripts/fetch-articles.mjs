// Downloads every film's own Wikipedia article and keeps its full cast:
// the infobox "Starring" list plus every line of the Cast section, cameos and special appearances included.
// Writes raw/articles.json  { "<article title>": { c: [names], d: [directors] } }
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parse } from './build-films.mjs';
const API = 'https://en.wikipedia.org/w/api.php', UA = 'IntervalFilmDB/1.2 (Telugu film community site; GitHub gadigerisme1517-cyber/interval)';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const titles = new Set();
for (const f of readdirSync('raw').filter(f => f.endsWith('.html'))) {
  const ym = f.match(/of_(\d{4})\.html$/);
  for (const x of parse(readFileSync('raw/' + f, 'utf8'), ym ? +ym[1] : null)) if (x.w) titles.add(x.w);
}
const list = [...titles];
console.log(`${list.length} film articles to read`);

const NAME = /^[A-Z][A-Za-z.'\- ]{1,48}$/;
const strip = t => t.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\{\{\s*(?:sortname)\s*\|([^|}]+)\|([^|}]+)[^}]*\}\}/gi, '[[$1 $2]]')
  .replace(/\{\{\s*(?:ill|interlanguage link|illm|nowrap|nobr|small|ubl|plainlist)\s*\|([^|}]+)[^}]*\}\}/gi, (m, a) => /\[\[/.test(a) ? a : '[[' + a + ']]');
const links = t => [...t.matchAll(/\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]/g)].map(m => (m[2] || m[1]).trim()).filter(x => !/^(File|Image|Category):/i.test(x));
function field(wt, name) {
  const m = wt.match(new RegExp('\\|\\s*' + name + '\\s*=([\\s\\S]*?)(?=\\n\\s*\\|\\s*[a-z_ ]+\\s*=|\\n\\}\\})', 'i'));
  return m ? strip(m[1]) : '';
}
function plainNames(t) {
  return t.replace(/\[\[[^\]]*\]\]/g, '\n').replace(/\{\{|\}\}|<br\s*\/?>|\|/gi, '\n').split(/\n|\*|,/)
    .map(x => x.replace(/'''?/g, '').trim()).filter(x => NAME.test(x) && !/^(Plainlist|Ubl|Unbulleted list|Flatlist|See below|Hlist)$/i.test(x));
}
function extract(wt) {
  const c = [], d = [];
  const star = field(wt, 'starring'); c.push(...links(star), ...plainNames(star));
  const dir = field(wt, 'director'); d.push(...links(dir), ...plainNames(dir));
  const sec = wt.match(/\n==\s*Cast(?: and characters)?\s*==\s*\n([\s\S]*?)(?=\n==[^=]|$)/i);
  if (sec) for (const line of strip(sec[1]).split('\n')) {
    if (!/^\s*[*#]/.test(line) && !/^\s*\|/.test(line)) continue;
    if (/\b(voice[- ]?over|narrat|voice only|uncredited voice)/i.test(line)) continue;
    const body = line.replace(/^\s*[*#|]+\s*/, '');
    const first = body.split(/\s+as\s+|\s+[-–—]\s+|\s*\(/i)[0];
    const l = links(first);
    if (l.length) c.push(l[0]);
    else { const p = first.replace(/'''?/g, '').trim(); if (NAME.test(p)) c.push(p); }
  }
  return { c: [...new Set(c)], d: [...new Set(d)], cs: sec ? sec[1].slice(0, 6000) : '', st: star.slice(0, 1500) };
}

const out = {}; let got = 0;
for (let i = 0; i < list.length; i += 50) {
  const batch = list.slice(i, i + 50);
  for (let a = 0; a < 6; a++) {
    try {
      const url = `${API}?action=query&format=json&formatversion=2&prop=revisions&rvprop=content&rvslots=main&redirects=1&maxlag=5&titles=${encodeURIComponent(batch.join('|'))}`;
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) { await sleep(4000 * (a + 1)); continue; }
      const j = await res.json();
      if (j.error) { await sleep(4000 * (a + 1)); continue; }
      const back = {};
      (j.query.normalized || []).forEach(x => { back[x.to] = x.from; });
      (j.query.redirects || []).forEach(x => { back[x.to] = back[x.from] || x.from; });
      for (const pg of j.query.pages || []) {
        const wt = pg.revisions && pg.revisions[0] && pg.revisions[0].slots.main.content;
        if (!wt) continue;
        const e = extract(wt); out[pg.title] = e; if (back[pg.title]) out[back[pg.title]] = e; got++;
      }
      break;
    } catch (e) { await sleep(4000 * (a + 1)); }
  }
  if (i % 1000 === 0) console.log(`articles ${i}/${list.length}`);
  await sleep(700);
}
writeFileSync('raw/articles.json', JSON.stringify(out));
const line = `articles: ${got} of ${list.length} read`;
console.log(line);
writeFileSync('raw/REPORT.txt', readFileSync('raw/REPORT.txt', 'utf8') + '\n' + line);
