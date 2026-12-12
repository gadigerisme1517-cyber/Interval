// Downloads every film's own Wikipedia article and keeps its full cast:
// the infobox "Starring" list plus every line of the Cast section, cameos and special appearances included.
// Writes raw/articles.json  { "<article title>": { c: [names], d: [directors] } }
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parse } from './build-films.mjs';
import { extract } from './cast-extract.mjs';
const API = 'https://en.wikipedia.org/w/api.php', UA = 'IntervalFilmDB/1.2 (Telugu film community site; GitHub gadigerisme1517-cyber/interval)';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const titles = new Set();
for (const f of readdirSync('raw').filter(f => f.endsWith('.html'))) {
  const ym = f.match(/of_(\d{4})\.html$/);
  for (const x of parse(readFileSync('raw/' + f, 'utf8'), ym ? +ym[1] : null)) if (x.w) titles.add(x.w);
}
const list = [...titles];
console.log(`${list.length} film articles to read`);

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
