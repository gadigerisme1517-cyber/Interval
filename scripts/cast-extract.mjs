// Pulls the full cast out of a Wikipedia film article's wikitext.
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
export function extract(wt) {
  const c = [], d = [];
  const star = field(wt, 'starring'); c.push(...links(star), ...plainNames(star));
  const dir = field(wt, 'director'); d.push(...links(dir), ...plainNames(dir));
  const sec = wt.match(/\n==\s*Cast(?: and characters)?\s*==\s*\n([\s\S]*?)(?=\n==[^=]|$)/i);
  if (sec) for (const line of strip(sec[1]).split('\n')) {
    if (!/^\s*[*#]/.test(line) && !/^\s*\|/.test(line)) continue;
    if (/\b(voice[- ]?over|narrat|voice only|uncredited voice)/i.test(line)) continue;
    const body = line.replace(/^\s*[*#|]+\s*/, '').replace(/^(?:'''?|"|\s)+/, '');
    const lead = body.match(/^\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]/);
    if (lead) { const nm = (lead[2] || lead[1]).trim(); if (!/^(File|Image|Category):/i.test(nm)) c.push(nm); continue; }
    const first = body.split(/\s+as\s+|\s+[-–—]\s+|\s*\(|:/i)[0];
    const l = links(first);
    if (l.length) c.push(l[0]);
    else { const p = first.replace(/'''?/g, '').trim(); if (NAME.test(p)) c.push(p); }
  }
  return { c: [...new Set(c)], d: [...new Set(d)], cs: sec ? sec[1].slice(0, 20000) : '', st: star.slice(0, 3000) };
}

