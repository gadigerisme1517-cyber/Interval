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
async function q(params) {
  for (let a = 0; a < 6; a++) {
    try { const r = await fetch(API + '?' + new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', maxlag: '5', ...params }), { headers: { 'User-Agent': UA } });
      if (r.ok) { const j = await r.json(); if (!j.error) return j; } } catch (e) {}
    await sleep(3000 * (a + 1));
  }
  return null;
}
const out = {}, miss = [];
for (const [name] of people) {
  let got = null;
  for (const t of cands(name)) {
    const j = await q({ action: 'query', prop: 'pageimages|description', piprop: 'name', pilicense: 'free', titles: t });
    const pg = j && j.query && j.query.pages && j.query.pages[0];
    if (pg && !pg.missing && pg.pageimage && ok(pg.description)) { got = { page: pg.title, file: pg.pageimage }; break; }
    await sleep(400);
  }
  if (!got) { miss.push(name); continue; }
  const k = await q({ action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '480', titles: 'File:' + got.file });
  const ip = k && k.query && k.query.pages && k.query.pages[0] && k.query.pages[0].imageinfo && k.query.pages[0].imageinfo[0];
  if (!ip) { miss.push(name); continue; }
  const m = ip.extmetadata || {}, strip = v => String(v && v.value || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const lic = strip(m.LicenseShortName);
  if (!/^(CC|Public domain|PD|GFDL)/i.test(lic)) { miss.push(name + ' (licence: ' + lic + ')'); continue; }
  out[name] = { src: ip.thumburl || ip.url, page: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(got.page.replace(/ /g, '_')), file: ip.descriptionurl, author: strip(m.Artist).slice(0, 120), license: lic };
  console.log('ok', name, '->', got.file, '|', lic);
  await sleep(500);
}
writeFileSync('star-photos.json', JSON.stringify({ built: new Date().toISOString(), source: 'Wikimedia Commons via Wikipedia, free licences only', photos: out, missing: miss }, null, 1));
console.log(`\n${Object.keys(out).length} photos, ${miss.length} missing:`, miss.join(', '));
