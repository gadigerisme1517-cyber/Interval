// Finds a freely licensed photo for every Interval card star on Wikipedia/Wikimedia Commons.
// Only free files are used (pilicense=free), with author and licence kept for the credits.
import { readFileSync, writeFileSync } from 'node:fs';
const API = 'https://en.wikipedia.org/w/api.php', UA = 'IntervalFilmDB/1.3 (Telugu film community site; GitHub gadigerisme1517-cyber/interval)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const N = JSON.parse(readFileSync('photos/names.json', 'utf8'));
const people = [...N.heroes.map(n => [n, 'm']), ...N.heroines.map(n => [n, 'f']), ...N.extras.map(n => [n, 'x'])];
// known article titles where the plain name is ambiguous or spelled differently on Wikipedia
const FIX = { 'Krishna': 'Krishna (Telugu actor)', 'Balakrishna': 'Nandamuri Balakrishna', 'Nagarjuna': 'Nagarjuna (actor)', 'Venkatesh': 'Venkatesh (actor)',
  'NTR Jr': 'N. T. Rama Rao Jr.', 'N. T. Rama Rao': 'N. T. Rama Rao', 'Nani': 'Nani (actor)', 'Ravi Teja': 'Ravi Teja', 'Prabhas': 'Prabhas', 'Gopichand': 'Gopichand (actor)',
  'Srikanth': 'Srikanth (Telugu actor)', 'Rajasekhar': 'Rajasekhar (actor)', 'Radha': 'Radha (actress)', 'Roja': 'Roja (actress)', 'Meena': 'Meena (actress)', 'Simran': 'Simran (actress)',
  'Raasi': 'Raasi (actress)', 'Trisha': 'Trisha (actress)', 'Genelia': "Genelia D'Souza", 'Ileana': "Ileana D'Cruz", 'Samantha': 'Samantha Ruth Prabhu', 'Tamannaah': 'Tamannaah Bhatia',
  'Savitri': 'Savitri (actress)', 'Jamuna': 'Jamuna (actress)', 'Sharada': 'Sharada (actress)', 'Ali': 'Ali (actor)', 'Sunil': 'Sunil (actor)', 'Satya': 'Satya (Telugu actor)',
  'Naresh': 'Naresh (actor)', 'Rohini': 'Rohini (actress)', 'Nassar': 'Nassar', 'Annapurna': 'Annapurna (actress)', 'Sobhan Babu': 'Sobhan Babu', 'Kanta Rao': 'Kanta Rao' };
const cands = n => [...new Set([FIX[n], n + ' (actor)', n + ' (actress)', n + ' (Telugu actor)', n].filter(Boolean))];
const ok = d => /actor|actress|film|cinema|comedian|politician/i.test(d || '');
const T0 = Date.now();
let calls = 0;
async function q(params) {
  for (let a = 0; a < 3; a++) {
    calls++;
    try { const r = await fetch(API + '?' + new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', ...params }), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      const txt = await r.text();
      
      if (r.ok) { const j = JSON.parse(txt); if (!j.error) return j; console.log('api error', JSON.stringify(j.error).slice(0, 200)); }
      else { console.log('http', r.status); if (r.status === 429) await sleep(30000); }
    } catch (e) { console.log('fetch failed', String(e).slice(0, 160)); }
    await sleep(2000 * (a + 1));
  }
  return null;
}
const out = {}, miss = [];
// Batch every candidate title into a few requests (50 per call) so Wikipedia never rate-limits us.
const allTitles = [...new Set(people.flatMap(([n]) => cands(n)))];
const info = {};
async function batch(params, titles) {
  for (let i = 0; i < titles.length; i += 50) {
    let j = null;
    for (let a = 0; a < 5 && !j; a++) { j = await q({ ...params, titles: titles.slice(i, i + 50).join('|') }); if (!j) await sleep(20000 * (a + 1)); }
    if (!j) continue;
    const back = {}; (j.query.normalized || []).forEach(x => back[x.to] = x.from); (j.query.redirects || []).forEach(x => back[x.to] = back[x.from] || x.from);
    for (const pg of j.query.pages || []) { info[pg.title] = pg; if (back[pg.title]) info[back[pg.title]] = pg; if (back[back[pg.title]]) info[back[back[pg.title]]] = pg; }
    await sleep(2500);
  }
}
await batch({ action: 'query', prop: 'pageimages|description', piprop: 'name', pilicense: 'free' }, allTitles);
const pick = {};
for (const [name] of people) {
  const t = cands(name).find(t => { const pg = info[t]; return pg && !pg.missing && pg.pageimage && ok(pg.description); });
  if (t) pick[name] = { page: info[t].title, file: info[t].pageimage }; else miss.push(name);
}
const files = [...new Set(Object.values(pick).map(p => 'File:' + p.file))];
const finfo = {};
for (let i = 0; i < files.length; i += 50) {
  let j = null;
  for (let a = 0; a < 5 && !j; a++) { j = await q({ action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '480', titles: files.slice(i, i + 50).join('|') }); if (!j) await sleep(20000 * (a + 1)); }
  if (!j) continue;
  const back = {}; (j.query.normalized || []).forEach(x => back[x.to] = x.from);
  for (const pg of j.query.pages || []) { const ip = pg.imageinfo && pg.imageinfo[0]; if (!ip) continue; finfo[pg.title] = ip; if (back[pg.title]) finfo[back[pg.title]] = ip; }
  await sleep(2500);
}
const strip = v => String(v && v.value || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
for (const [name, p] of Object.entries(pick)) {
  const ip = finfo['File:' + p.file] || finfo['File:' + p.file.replace(/_/g, ' ')];
  if (!ip) { miss.push(name + ' (no file info)'); continue; }
  const m = ip.extmetadata || {}, lic = strip(m.LicenseShortName);
  if (!/^(CC|Public domain|PD|GFDL|GODL)/i.test(lic)) { miss.push(name + ' (licence: ' + lic + ')'); continue; }
  out[name] = { src: ip.thumburl || ip.url, page: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(p.page.replace(/ /g, '_')), file: ip.descriptionurl, author: strip(m.Artist).slice(0, 120), license: lic };
  console.log('ok', name, '->', p.file, '|', lic);
}
writeFileSync('star-photos.json', JSON.stringify({ built: new Date().toISOString(), source: 'Wikimedia Commons via Wikipedia, free licences only', photos: out, missing: miss }, null, 1));
console.log(`\n${Object.keys(out).length} photos, ${miss.length} missing:`, miss.join(', '));
