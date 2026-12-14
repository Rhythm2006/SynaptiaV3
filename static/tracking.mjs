// Keep a visible card through detection noise. A retained card alone never
// authorizes audio collection or a write to the person's profile.
export class FaceContinuity {
  reset(){
    this.missingAt=null;
    this.lastMatch=null;
    this.changed='';
    this.conflict=false;
    this.count=0;
  }
  constructor(){this.reset();}
  accept(now){
    this.reset();
    this.lastMatch=now;
  }
  gap(now,settingUp,other='',ambiguous=false){
    this.missingAt ??= now;
    if(other || ambiguous) this.conflict=true;
    this.count=other && other===this.changed ? this.count+1 : 1;
    this.changed=other;
    return (other && this.count>=2) || now-this.missingAt >= (settingUp?8000:2400);
  }
  canBuffer(now){
    // A missed detection is provisional. A conflicting identity is not.
    return this.lastMatch!==null && !this.conflict && now-this.lastMatch<2600 &&
      (this.missingAt===null || now-this.missingAt<1800);
  }
  fresh(now){
    return this.missingAt===null && this.lastMatch!==null && now-this.lastMatch<2000;
  }
}

export function matchId(matches,held){
  if(!matches.length || matches[0].d>.54) return 'new';
  const best=matches[0];
  // A slightly wider exit threshold keeps a confirmed match stable through
  // small pose changes. Never accept a close tie between enrolled people.
  if(matches[1] && matches[1].d-best.d<.06) return '';
  return best.d <= (best.p.id===held ? .53 : .49) ? best.p.id : '';
}

// Collect a small range of views close to the original. Never use one
// auxiliary view to authorize learning the next (identity drift).
export function addView(views,anchor,descriptor,distance){
  if(views.length>=5 || distance(anchor,descriptor)>.41 ||
    [anchor,...views].some(v=>distance(v,descriptor)<.15)) return views;
  return [...views,descriptor];
}

export function faceMatches(people,descriptor,held,temporary,distance){
  const matches=people.map(p=>{
    const primary=distance(p.face,descriptor);
    const saved=p.views||[];
    const references=p.id===held ? [...saved,...temporary] : saved;
    // Additional views can help with changes of pose, but cannot rescue
    // a face far from the enrolled identity. Keep a stricter margin on them.
    const alternate=primary<=.60 ? Math.min(...references.map(v=>distance(v,descriptor)))+.04 : Infinity;
    return {p,d:Math.min(primary,alternate)};
  }).sort((a,b)=>a.d-b.d);
  return matchId(matches,held);
}
