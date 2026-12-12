// Local prep: which Wikipedia article belongs to each film, and every cast name worth a face.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parse } from '../scripts/build-films.mjs';
const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const W = {};
for (const f of readdirSync('raw').filter(f => f.endsWith('.html'))) {
  const ym = f.match(/of_(\d{4})\.html$/);
  for (const x of parse(readFileSync('raw/' + f, 'utf8'), ym ? +ym[1] : null)) if (x.w) W[norm(x.t) + '|' + x.y] = (()=>{try{return decodeURIComponent(x.w)}catch{return x.w}})().replace(/_/g, ' ');
}
const films = JSON.parse(readFileSync('films.json', 'utf8')).films;
const titles = []; const cnt = {};
for (const f of films) {
  const w = W[norm(f.t) + '|' + f.y] || W[norm(f.t) + '|' + (f.y - 1)] || W[norm(f.t) + '|' + (f.y + 1)];
  titles.push([f.t + '|' + f.y, w || f.t + ' (' + f.y + ' film)', !!w]);
  for (const c of f.c || []) cnt[c] = (cnt[c] || 0) + 1;
  for (const d of f.d || []) cnt[d] = (cnt[d] || 0) + 1;
}
const people = Object.keys(cnt).filter(n => cnt[n] >= 2 && n.length > 2 && n.length < 40);
writeFileSync('media/titles.json', JSON.stringify(titles));
writeFileSync('media/people.json', JSON.stringify(people));
console.log('films', titles.length, 'with article', titles.filter(x => x[2]).length, 'people', people.length, 'all names', Object.keys(cnt).length);
