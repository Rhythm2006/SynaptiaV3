const pick = items => items[Math.floor(Math.random()*items.length)];
const riddles = [
  ['What gets wetter as it dries?', 'towel', 'You find it near a sink.', 'It absorbs water.'],
  ['What has hands and a face but no arms?', 'clock', 'Look up at the wall.', 'It tells time.'],
  ['What has many keys but cannot open a door?', 'piano', 'It makes music.', 'Most have 88 keys.'],
  ['What belongs to you but is used most by other people?', 'name', 'Think introductions.', 'Friends call you by it.'],
  ['What can travel around the world while staying in a corner?', 'stamp', 'Think of mail.', 'It goes on an envelope.'],
  ['I have cities but no houses, forests but no trees, and rivers but no water. What am I?', 'map', 'I show places.', 'I can help you navigate.'],
  ['What breaks as soon as you speak?', 'silence', 'Think about sound.', 'It is the absence of noise.'],
  ['The more you remove from me, the bigger I become. What am I?', 'hole', 'Try digging.', 'Taking out soil increases its size.'],
  ['I am always ahead of you but can never be seen. What am I?', 'future', 'Think about time.', 'It has not happened yet.']
];
const trivia = [
  ['Which planet is known as the red planet?', 'Mars', 'It follows Earth.', 'The fourth planet has iron oxide on its surface.'],
  ['Which organ pumps blood?', 'heart', 'Feel your pulse.', 'It beats in your chest.'],
  ['Which ocean is the largest?', 'Pacific', 'It borders Japan.', 'It lies between Asia and the Americas.'],
  ['Which element has the symbol Fe?', 'iron', 'It is magnetic.', 'Its Latin name is ferrum.'],
  ['What is the capital of Canada?', 'Ottawa', 'It is in Ontario.', 'It shares a name with a river.'],
  ['Which planet has the shortest day?', 'Jupiter', 'It is a gas giant.', 'The largest planet spins once in about ten hours.'],
  ['Which brain structure helps form new declarative memories?', 'hippocampus', 'It is in the temporal lobe.', 'Its name means seahorse.'],
  ['Which element has atomic number 74?', 'tungsten', 'It was used in light bulbs.', 'Its symbol is W.'],
  ['Which moon has a dense nitrogen atmosphere and methane lakes?', 'Titan', 'It orbits Saturn.', 'It is Saturn’s largest moon.']
];
export function exercise(type,difficulty,previous) {
  const level = ['easy','medium','hard'].indexOf(difficulty);
  const base = {type,difficulty,id:crypto.randomUUID(),solved:false};
  const make = (question,answer,hints,explanation) => ({...base,question,answer:String(answer),hints,explanation});
  if (type === 'math') {
    const a = 3+Math.floor(Math.random()*15), b = 2+Math.floor(Math.random()*9), c = 1+Math.floor(Math.random()*12);
    const first = level ? a*b : a+b;
    const expr = level ? a+' × '+b : a+' + '+b;
    const last = level === 2 ? c*c : c;
    return make('What is ('+expr+') + '+c+(level===2?'²':'')+'?', first+last,
      ['Start inside the parentheses.',expr+' = '+first,'Add '+last+' to '+first+'.'], expr+' = '+first+'. Adding '+last+' gives '+(first+last)+'.');
  }
  if (type === 'logic') {
    const names = ['Kai','June','Ana','Leo','Sam','Priya','Ben','Lily'].sort(()=>Math.random()-.5).slice(0,level+3);
    const clues = names.slice(1).map((n,i)=>n+' arrived after '+names[i]+'.').reverse();
    const target = level+1;
    return make(clues.join(' ')+' Who arrived '+['first','second','third'][level]+'?',names[target-1],
      ['Order everyone from earliest to latest.',names[0]+' arrived first.','Count '+target+' from the start of '+names.join(', ')+'.'],
      'The arrival order is '+names.join(', ')+'.');
  }
  if (type === 'wordplay') {
    const words = ['mint plum bird frog star pear','forest pencil garden orange violin planet','telescope sunflower butterfly chocolate lighthouse waterfall'][level].split(' ');
    const word = pick(words.filter(w=>w!==previous?.answer));
    const mix = [...word].reverse().join('');
    return make('Rearrange these letters into a word beginning with '+word[0].toUpperCase()+': '+mix.toUpperCase(),word,
      ['Try reading from the other end.','The first two letters are '+word.slice(0,2)+'.','Reverse all the letters.'], 'Reading '+mix+' backwards gives '+word+'.');
  }
  const bank = type === 'trivia' ? trivia : riddles;
  const [q,a,h1,h2] = pick(bank.slice(level*3,level*3+3).filter(row=>row[0]!==previous?.question));
  return make(q,a,[h1,h2,'Starts with '+a[0].toUpperCase()+' and has '+a.length+' letters.'],a+' — '+h2);
}
export function matches(input,answer) {
  const clean = s=>String(s).trim().toLowerCase().replace(/^(a|an|the)\s+/,'').replace(/[!?.,]+$/,'').trim();
  return clean(input) === clean(answer);
}
export function nextLevel(history,level) {
  const recent = history.slice(0,3);
  if (recent.length<3 || recent.some(h=>h.difficulty!==level)) return level;
  const levels = ['easy','medium','hard'];
  const wins = recent.filter(h=>h.solved).length;
  return levels[levels.indexOf(level)+(wins===3 ? 1 : wins<=1 ? -1 : 0)] || level;
}
