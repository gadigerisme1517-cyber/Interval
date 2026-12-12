// Downloads the raw Wikipedia HTML for every Telugu film list page (each year and each decade),
// slowly and with retries, into raw/. Used to build and check films.json.
import { mkdirSync, writeFileSync } from 'node:fs';
const API='https://en.wikipedia.org/w/api.php', UA='IntervalFilmDB/1.1 (Telugu film community site; GitHub gadigerisme1517-cyber/interval)';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
mkdirSync('raw',{recursive:true});
async function get(title){
  const url=`${API}?action=parse&format=json&formatversion=2&prop=text&redirects=1&maxlag=5&page=${encodeURIComponent(title)}`;
  for(let a=0;a<8;a++){
    try{
      const res=await fetch(url,{headers:{'User-Agent':UA}});
      if(res.status===429||res.status>=500){ await sleep(4000*(a+1)); continue; }
      const j=await res.json();
      if(j.error){ if(j.error.code==='missingtitle'||j.error.code==='invalidtitle') return 'MISSING'; await sleep(4000*(a+1)); continue; }
      return j.parse.text;
    }catch(e){ await sleep(3000*(a+1)); }
  }
  return 'FAILED';
}
const titles=[];
titles.push('List of Telugu films of the 1930s');
for(let y=1931; y<=new Date().getFullYear()+1; y++) titles.push(`List of Telugu films of ${y}`);
const report=[];
for(const t of titles){
  const h=await get(t);
  if(h==='MISSING'||h==='FAILED'){ report.push(`${t}: ${h}`); }
  else { writeFileSync('raw/'+t.replace(/[^A-Za-z0-9]+/g,'_')+'.html',h); report.push(`${t}: ${h.length} bytes`); }
  console.log(report[report.length-1]);
  await sleep(1200);
}
// Wikidata (CC0): every film whose original language is Telugu, one decade per query.
const Q=d=>`SELECT ?f ?fl (MIN(?yr) AS ?y) (GROUP_CONCAT(DISTINCT ?dl;separator="|") AS ?ds) (GROUP_CONCAT(DISTINCT ?cl;separator="|") AS ?cs) WHERE {
 ?f wdt:P31 wd:Q11424; wdt:P364 wd:Q8097; wdt:P577 ?date. BIND(YEAR(?date) AS ?yr) FILTER(?yr >= ${d} && ?yr < ${d+10})
 ?f rdfs:label ?fl. FILTER(LANG(?fl)="en")
 OPTIONAL { ?f wdt:P57 ?di. ?di rdfs:label ?dl. FILTER(LANG(?dl)="en") }
 OPTIONAL { ?f wdt:P161 ?c. ?c rdfs:label ?cl. FILTER(LANG(?cl)="en") }
} GROUP BY ?f ?fl`;
for(let d=1930; d<=2020; d+=10){
  let ok=false;
  for(let a=0;a<5&&!ok;a++){
    try{
      const res=await fetch('https://query.wikidata.org/sparql?format=json&query='+encodeURIComponent(Q(d)),{headers:{'User-Agent':UA,'Accept':'application/sparql-results+json'}});
      if(!res.ok){ await sleep(8000*(a+1)); continue; }
      const j=await res.json();
      const rows=j.results.bindings.map(b=>({t:b.fl.value,y:+b.y.value,d:b.ds?b.ds.value.split('|').filter(Boolean):[],c:b.cs?b.cs.value.split('|').filter(Boolean):[]}));
      writeFileSync(`raw/wikidata-${d}.json`,JSON.stringify(rows)); report.push(`wikidata ${d}s: ${rows.length} films`); ok=true;
    }catch(e){ await sleep(8000*(a+1)); }
  }
  if(!ok) report.push(`wikidata ${d}s: FAILED`);
  console.log(report[report.length-1]); await sleep(3000);
}
writeFileSync('raw/REPORT.txt',report.join('\n'));
