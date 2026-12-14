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

// Automatic cards use a stricter policy than a transcript preview. Keep only
// short, complete personal facts or commitments, never a rolling transcript.
const intent = [
  ['meeting', /\b(meet|meeting|visit|see you|coming over|appointment|pick you up|pick up|arrive|drop by|come over)\b/i],
  ['call', /\b(call|phone|text|email|ring)\b/i],
  ['task', /\b(bring|remember to|don't forget|do not forget|need to|buy|send|collect|return|remind)\b/i],
  ['date', /\b(birthday|anniversary|wedding|graduation)\b/i],
  ['work', /\b(i work|i'm working|i am working|my job|i study|i'm studying|i am studying|i started|i graduated)\b/i],
  ['home', /\b(i live|i moved|i'm moving|i am moving|we moved|we live)\b/i],
  ['preference', /\b(i like|i enjoy|i love|my favorite|my favourite|i play)\b/i],
];
const keyOf = s => s.toLowerCase().replace(/[^a-z0-9 ]/g,'').trim();
const words = s => new Set(keyOf(s).split(/\s+/));
function nearDuplicate(a,b) {
  const x=words(a),y=words(b);
  if(keyOf(a)===keyOf(b)) return true;
  const different=[...x].filter(w=>!y.has(w)).concat([...y].filter(w=>!x.has(w)));
  return different.every(w=>/^(the|a|an|well|please|will|we|we'll|i|ill|lets)$/.test(w));
}
export function refreshNotes(previous, transcript) {
  const next = previous.slice(0,2);
  let changed = false;
  for(let line of transcript.replace(/[’]/g,"'").split(/(?<=[.!?])\s+|[;\n]+/)){
    if(/\?|\b(maybe|perhaps|if|might|not sure|i think|thanks for watching|subscribe|subtitles|medication|dosage|pills?|mg)\b/i.test(line)) continue;
    line=line.trim().replace(/^(?:(?:hi|hello|um|uh|okay|so|well|actually|yeah|yes|please|just to let you know|i wanted to tell you|i just wanted to say)[, ]+)+/i,'')
      .replace(/,? (?:you know|okay|thanks|thank you)[.!]?$/i,'').trim();
    const count=line.split(/\s+/).length;
    if(count<3 || count>13 || line.length>85 || words(line).size<3 || /\b(and|the|on|at|to|with|for|in|a|or|my|your)[.!]?$/i.test(line)) continue;
    const topic=intent.find(([,re])=>re.test(line));
    if(!topic) continue;
    if(['meeting','call'].includes(topic[0]) && !/\b(will|let's|tomorrow|today|tonight|morning|afternoon|evening|later|next|on|at|monday|tuesday|wednesday|thursday|friday|saturday|sunday|cancelled|canceled)\b|'ll\b|\d/i.test(line)) continue;
    if(!/\b(no|never|not|can't|won't|cannot|don't|cancelled|canceled)\b/i.test(line)){
      line=line.replace(/^(?:we will|we'll|let's|we are going to) (meet|visit|call|bring) /i,'$1 ')
        .replace(/^i (?:live|work|enjoy|love|like|play) /i,m=>m.slice(2,-1)+'s ')
        .replace(/^i moved /i,'Moved ');
    }
    line=line[0].toUpperCase()+line.slice(1).replace(/[.!]$/,'');
    if(next.some(n=>nearDuplicate(n,line))) continue;
    // Replace the matching subject in place. Never churn the whole card on a
    // single utterance, and never evict a plan to make room for small talk.
    const index=next.findIndex(n=>topic[1].test(n) ||
      (topic[0]==='home' && /^(Lives|Moved) /.test(n)) ||
      (topic[0]==='work' && /^Works /.test(n)) ||
      (topic[0]==='preference' && /^(Enjoys|Loves|Likes|Plays) /.test(n)));
    if(index>=0) next[index]=line;
    else if(next.length<2) next.push(line);
    else if(['meeting','call','task','date'].includes(topic[0])) {
      const old=next.findIndex(n=>!intent.slice(0,4).some(([,re])=>re.test(n)));
      next.splice(old<0?0:old,1);
      next.push(line);
    } else continue;
    changed=true;
    if(previous.length>=2) break;
  }
  return changed ? next : previous;
}
