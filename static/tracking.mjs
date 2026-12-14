// Keep a visible card through detection noise. A retained card alone never
// authorizes audio collection or a write to the person's profile.
export class FaceContinuity {
  reset(){
    this.missingAt=null;
    this.lastMatch=null;
    this.changed='';
    this.count=0;
  }
  constructor(){this.reset();}
  accept(now){
    this.reset();
    this.lastMatch=now;
  }
  gap(now,settingUp,other=''){
    this.missingAt ??= now;
    this.count=other && other===this.changed ? this.count+1 : 1;
    this.changed=other;
    return (other && this.count>=2) || now-this.missingAt >= (settingUp?8000:2400);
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
