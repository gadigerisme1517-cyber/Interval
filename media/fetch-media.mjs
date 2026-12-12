// Finds a poster for every film and a face for every actor and director, from Wikipedia's lead images.
// Writes media.json: { posters: {"Title|Year": url}, faces: {"Name": url} }
import { readFileSync, writeFileSync } from 'node:fs';
const API = 'https://en.wikipedia.org/w/api.php', UA = 'IntervalFilmDB/1.4 (Telugu film community site; GitHub gadigerisme1517-cyber/interval)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const titles = JSON.parse(readFileSync('media/titles.json', 'utf8'));
const people = JSON.parse(readFileSync('media/people.json', 'utf8'));
const FIX = { 'Krishna': 'Krishna (Telugu actor)', 'Balakrishna': 'Nandamuri Balakrishna', 'Nagarjuna': 'Nagarjuna (actor)', 'Venkatesh': 'Venkatesh (actor)',
  'NTR Jr': 'N. T. Rama Rao Jr.', 'Jr. NTR': 'N. T. Rama Rao Jr.', 'Nani': 'Nani (actor)', 'Gopichand': 'Gopichand (actor)', 'Srikanth': 'Srikanth (Telugu actor)',
  'Rajasekhar': 'Rajasekhar (actor)', 'Radha': 'Radha (actress)', 'Roja': 'Roja (actress)', 'Meena': 'Meena (actress)', 'Simran': 'Simran (actress)', 'Raasi': 'Raasi (actress)',
  'Trisha': 'Trisha (actress)', 'Genelia': "Genelia D'Souza", 'Ileana': "Ileana D'Cruz", 'Samantha': 'Samantha Ruth Prabhu', 'Tamannaah': 'Tamannaah Bhatia',
  'Savitri': 'Savitri (actress)', 'Jamuna': 'Jamuna (actress)', 'Sharada': 'Sharada (actress)', 'Ali': 'Ali (actor)', 'Sunil': 'Sunil (actor)', 'Satya': 'Satya (Telugu actor)',
  'Naresh': 'Naresh (actor)', 'Rohini': 'Rohini (actress)', 'Annapurna': 'Annapurna (actress)', 'Vijay': 'Vijay (actor)', 'Suriya': 'Suriya', 'Karthi': 'Karthi' };
const short = u => String(u || '').split('?')[0].replace('https://upload.wikimedia.org/wikipedia/', 'U/').replace('https://thumb.wikimedia.org/wikipedia/', 'T/');
async function q(params) {
  for (let a = 0; a < 6; a++) {
    try {
      const r = await fetch(API + '?' + new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', maxlag: '5', ...params }), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (r.ok) { const j = await r.json(); if (!j.error) return j; }
      else if (r.status === 429) await sleep(30000);
    } catch (e) {}
    await sleep(3000 * (a + 1));
  }
  return null;
}
// Look up many titles; returns map requested-title -> page
async function look(list, label) {
  const info = {};
  for (let i = 0; i < list.length; i += 50) {
    const j = await q({ action: 'query', prop: 'pageimages|description|pageprops', ppprop: 'disambiguation', piprop: 'thumbnail', pithumbsize: '500', pilicense: 'any', titles: list.slice(i, i + 50).join('|') });
    if (j) {
      const back = {}; (j.query.normalized || []).forEach(x => back[x.to] = x.from); (j.query.redirects || []).forEach(x => back[x.to] = back[x.from] || x.from);
      for (const pg of j.query.pages || []) { info[pg.title] = pg; if (back[pg.title]) info[back[pg.title]] = pg; if (back[back[pg.title]]) info[back[back[pg.title]]] = pg; }
    }
    if (i % 2500 === 0) console.log(label, i, '/', list.length);
    await sleep(1200);
  }
  return info;
}
// Posters
const filmCands = ([key, w, known]) => { const [t, y] = key.split('|'); return known ? [w] : [`${t} (${y} film)`, `${t} (${y} Telugu film)`, `${t} (Telugu film)`]; };
const pInfo = await look([...new Set(titles.flatMap(filmCands))], 'films');
const posters = {}; let pk = 0;
for (const x of titles) {
  const ok = filmCands(x).map(t => pInfo[t]).find(pg => pg && !pg.missing && pg.thumbnail && !(pg.pageprops && 'disambiguation' in pg.pageprops) && (x[2] || /film/i.test(pg.description || '')));
  if (ok) { posters[x[0]] = short(ok.thumbnail.source); pk++; }
}
console.log('posters', pk, 'of', titles.length);
writeFileSync('media.json', JSON.stringify({ built: new Date().toISOString(), source: 'Wikipedia lead images', posters, faces: {} }));
// Faces
const indian = d => /(Indian|Telugu|Tamil|Kannada|Malayalam|Hindi|Bollywood|Tollywood)/i.test(d || '') && /(actor|actress|comedian|film|director|cinematographer|singer|producer|screenwriter|politician|dancer|composer|writer)/i.test(d || '');
const pc = n => [...new Set([FIX[n], n, n + ' (actor)', n + ' (actress)', n + ' (director)'].filter(Boolean))];
const fInfo = await look([...new Set(people.flatMap(pc))], 'people');
const faces = {}; let fk = 0;
for (const n of people) {
  const ok = pc(n).map(t => fInfo[t]).find(pg => pg && !pg.missing && pg.thumbnail && !(pg.pageprops && 'disambiguation' in pg.pageprops) && (FIX[n] ? true : indian(pg.description)));
  if (ok) { faces[n] = short(ok.thumbnail.source); fk++; }
}
console.log('faces', fk, 'of', people.length);
writeFileSync('media.json', JSON.stringify({ built: new Date().toISOString(), source: 'Wikipedia lead images', posters, faces }));
