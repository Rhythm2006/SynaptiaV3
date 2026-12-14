// Extract sentences verbatim so a summary never invents a time or a name.
export function highlights(text) {
  const sentences = text.trim().split(/\n+|(?<=[.!?])\s+/u);
  const seen = new Set();
  const candidates = [];
  for (let i = sentences.length-1; i >= 0; i--) {
    const line = sentences[i].replace(/^[•\s]+/,'').trim();
    const key = line.toLowerCase().replace(/[.!?]+$/, '');
    if (!key || seen.has(key) || /^(hi|hello|thanks|thank you|bye|okay|um|uh)$/i.test(key)) continue;
    seen.add(key);
    const priority = /\d|\b(tomorrow|today|next|meet|will|appointment|remember|call|visit|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(line);
    candidates.push({line, i, priority});
  }
  return candidates.sort((a,b)=>Number(b.priority)-Number(a.priority))
    .slice(0,3).sort((a,b)=>a.i-b.i).map(({line})=>{
      const words = line.split(/\s+/);
      return words.length > 25 ? words.slice(0,25).join(' ')+'…' : line;
    });
}
