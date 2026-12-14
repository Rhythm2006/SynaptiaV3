// A profile can have many visits, but the camera only shows two reminders at once.
export const MAX_VISITS=30;

export function conversationHistory(person){
  if(Array.isArray(person.visits)) return person.visits;
  // Prior versions only stored a note and the last edit time. Do not
  // convert that time into a supposed meeting date.
  if(!person.notes?.length) return [];
  return [{id:'legacy',at:person.updated||null,legacy:true,notes:person.notes.slice(0,2)}];
}

export function withVisit(person,visit){
  const visits=conversationHistory(person).filter(item=>item.id!==visit.id);
  if(visit.notes.length) visits.push(visit);
  visits.sort((a,b)=>(b.at||0)-(a.at||0));
  // Keep the old fields in sync for people who have an older tab open.
  return {visits:visits.slice(0,MAX_VISITS),notes:visits[0]?.notes||[],updated:visits[0]?.at||null};
}

export function visitLabel(visit){
  if(!visit?.at) return 'Saved highlights';
  const day=new Date(visit.at).toLocaleDateString('en-US',
    {weekday:'short',month:'short',day:'numeric',year:'numeric'});
  const clock=new Date(visit.at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  return (visit.legacy?'Saved ':'')+day+' · '+clock;
}

export function recall(person,visitId){
  const visits=conversationHistory(person);
  return {last:visits.find(v=>v.id!==visitId), now:visits.find(v=>v.id===visitId)};
}
