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

// Keep short excerpts from ordinary stories, not just sentences with a
// predefined topic. Only the two chosen cues are written to local storage.
const keyOf = s => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu,'').trim();
const words = s => new Set(keyOf(s).split(/\s+/));
const chat = /^(?:hey|hello|hi|fine|yes|okay|ok|bye|thank you|thank you so much|thanks|that's great|that's good|that sounds good|how are you|nice to meet you|good morning|good evening|see you later)[.!? ]*$/i;
const dateOrTime = /\b(?:today|tomorrow|tonight|next|monday|tuesday|wednesday|thursday|friday|saturday|sunday|noon|morning|evening)\b|\d/i;
const plan = /\b(?:meet|visit|appointment|pick up|call|remember|bring|send|cancelled|canceled|birthday|anniversary)\b/i;
const weakEnd = /\b(and|the|on|at|to|with|for|in|a|or|my|your|of|from|is|was|an|that|but|because)$/i;

export function candidateLines(transcript){
  const lines=[];
  for(let line of transcript.replace(/[’]/g,"'").split(/(?<=[.!?])\s+|[;\n]+/)){
    if(/\?|\b(maybe|perhaps|if|might|not sure|i think|thanks for watching|subscribe|subtitles|medication|dosage|pills?|mg)\b/i.test(line)) continue;
    line=line.trim().replace(/^(?:(?:hi|hello|um|uh|okay|so|well|actually|yeah|yes|please|just to let you know|i wanted to tell you|i just wanted to say)[, ]+)+/i,'')
      .replace(/,? (?:you know|okay|thanks|thank you)[.!]?$/i,'').trim().replace(/[.!]+$/,'');
    if(chat.test(line) || words(line).size<3 || weakEnd.test(line)) continue;
    if(!/\b(no|never|not|can't|won't|cannot|don't|cancelled|canceled)\b/i.test(line)){
      line=line.replace(/^(?:we will|we'll|let's|we are going to) (meet|visit|call|bring) /i,'$1 ')
        .replace(/^i (?:live|work|enjoy|love|like|play) /i,m=>m.slice(2,-1)+'s ')
        .replace(/^i moved /i,'Moved ');
    }
    // Signal an excerpt instead of silently turning a truncated sentence into a fact.
    if(line.length>90 || line.split(/\s+/).length>16){
      const head=line.split(/\s+/).slice(0,16).join(' ').slice(0,89);
      line=head.replace(/\s+\S*$/,'').replace(/[,;:]$/,'')+'…';
    }
    if(line.length<=90) lines.push(line[0].toUpperCase()+line.slice(1));
  }
  return lines;
}

function priority(line){
  return Number(plan.test(line))*2 + Number(dateOrTime.test(line))*1.5 +
    Math.min(words(line).size,9)/10;
}
function overlap(a,b){
  const x=words(a),y=words(b);
  const shared=[...x].filter(w=>y.has(w)).length;
  return shared/(x.size+y.size-shared);
}
function correction(a,b){
  const sameAction=['meet','call','visit','appointment','pick up','bring'].some(w=>
    a.toLowerCase().includes(w) && b.toLowerCase().includes(w));
  return sameAction && (overlap(a,b)>=.42 || /^(?:meet|call|visit) on /i.test(b)) &&
    (dateOrTime.test(b) || /\b(?:cancelled|canceled|instead|changed|moved)\b/i.test(b));
}

export function collectLines(previous,transcript,pinned=[]){
  const next=previous.slice();
  let corrected=false;
  for(const cue of candidateLines(transcript)){
    if(next.some(n=>keyOf(n)===keyOf(cue))) continue;
    const i=next.findIndex(n=>correction(n,cue));
    if(i>=0){ next[i]=cue; corrected=true; }
    else next.push(cue);
  }
  if(corrected && previous.length>=2) return next.slice(0,previous.length);
  // A long conversation should never push an important plan off the card
  // just because the temporary pool of sentences has filled up.
  while(next.length>16){
    const oldest=next.findIndex(line=>!pinned.includes(line));
    next.splice(Math.max(0,oldest),1);
  }
  return next;
}

// Prefer representative sentences while avoiding two paraphrases of one point.
// On first use we save a lexical selection immediately, before model download.
export function selectCues(lines,previous=[],scores=null){
  const similarity=(i,j)=>scores?.[i]?.[j] ?? overlap(lines[i],lines[j]);
  const ranked=lines.map((line,i)=>{
    const centrality=lines.reduce((sum,_,j)=>sum+(i===j?0:Math.max(0,similarity(i,j))),0)/lines.length;
    return {line,i,weight:priority(line)+centrality+(previous.includes(line) ? .65 : 0)};
  });
  ranked.sort((a,b)=>b.weight-a.weight);
  const first=ranked.shift();
  if(!first) return [];
  const rest=ranked.filter(r=>similarity(r.i,first.i)<.81);
  const value=r=>r.weight-Math.max(0,similarity(r.i,first.i))*1.4;
  rest.sort((a,b)=>value(b)-value(a));
  return [first,rest[0]].filter(Boolean).sort((a,b)=>a.i-b.i).map(r=>r.line);
}
export function refreshNotes(previous,transcript){
  const lines=collectLines(previous,transcript);
  const updated=selectCues(lines,previous);
  return JSON.stringify(previous)===JSON.stringify(updated)?previous:updated;
}
