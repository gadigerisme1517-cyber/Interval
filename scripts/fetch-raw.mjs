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
for(let d=1930; d<=2020; d+=10) titles.push(`List of Telugu films of the ${d}s`);
for(let y=1931; y<=new Date().getFullYear()+1; y++) titles.push(`List of Telugu films of ${y}`);
const report=[];
for(const t of titles){
  const h=await get(t);
  if(h==='MISSING'||h==='FAILED'){ report.push(`${t}: ${h}`); }
  else { writeFileSync('raw/'+t.replace(/[^A-Za-z0-9]+/g,'_')+'.html',h); report.push(`${t}: ${h.length} bytes`); }
  console.log(report[report.length-1]);
  await sleep(1200);
}
writeFileSync('raw/REPORT.txt',report.join('\n'));
