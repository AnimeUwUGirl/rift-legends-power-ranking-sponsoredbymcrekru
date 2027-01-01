const TTL=12*60*60*1000;
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const err=(message,status=400)=>json({error:message},status);
const id=()=>crypto.randomUUID();
function identity(req){const userId=req.headers.get('oai-authenticated-user-id');return typeof userId==='string'&&userId.trim()?{id:userId.trim()}:null}
function addScore(player,delta,career=true){
 player.score+=delta;
 if(career){if(delta>=0)player.earned=(player.earned||0)+delta;else player.lost=(player.lost||0)-delta}
}
async function career(db,who){
 if(!who)return {signedIn:false};
 const sums=await db.prepare(`SELECT COUNT(*) AS matches,
 COALESCE(SUM(CASE WHEN outcome='win' THEN 1 ELSE 0 END),0) AS wins,
 COALESCE(SUM(CASE WHEN outcome='loss' THEN 1 ELSE 0 END),0) AS losses,
 COALESCE(SUM(CASE WHEN outcome='draw' THEN 1 ELSE 0 END),0) AS draws,
 COALESCE(SUM(CASE WHEN outcome='practice' THEN 1 ELSE 0 END),0) AS practice,
 COALESCE(SUM(earned),0) AS earned, COALESCE(SUM(lost),0) AS lost,
 COALESCE(MAX(final_score),0) AS best_score
 FROM career_matches WHERE account_id=?`).bind(who.id).first();
 const recent=await db.prepare('SELECT completed_at,nickname,board_label,final_score,earned,lost,outcome,player_count FROM career_matches WHERE account_id=? ORDER BY completed_at DESC LIMIT 25').bind(who.id).all();
 const ranked=sums.wins+sums.losses+sums.draws;
 return {signedIn:true,stats:{...sums,ranked,net:sums.earned-sums.lost,winRatio:ranked?Math.round(sums.wins/ranked*1000)/10:0},recent:recent.results||[]};
}
const codeGen=()=>Array.from(crypto.getRandomValues(new Uint8Array(7)),x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join('');
const clean=(v,max=100)=>typeof v==='string'?v.trim().slice(0,max):'';
const attrs=['question','answer','explain'];
function customBoard(p){
 if(!p||!Array.isArray(p.categories)||p.categories.length!==6||!p.final)return null;
 const cl=q=>q&&clean(q.question,700)&&clean(q.answer,250)?Object.fromEntries(attrs.map(a=>[a,clean(q[a],a==='question'?700:250)])):null;
 const categories=p.categories.map(c=>({name:clean(c?.name,60),questions:Array.isArray(c?.questions)&&c.questions.length===5?c.questions.map(cl):[]}));
 const final=cl(p.final);
 if(!final||categories.some(c=>!c.name||c.questions.length!==5||c.questions.some(q=>!q)))return null;
 return {label:'WŁASNA',title:'Własna plansza',categories,final};
}
function view(row,s,actor){
 const host=actor==='host',a=s.active;
 const player=s.players.find(p=>p.id===actor);
 const final = s.final?{question:['final-question','final-answer','finished'].includes(s.phase)?s.board.final.question:null,answer:['final-answer','finished'].includes(s.phase)?s.board.final.answer:null,explain:['final-answer','finished'].includes(s.phase)?s.board.final.explain:null,wagers:host||s.phase==='finished'?s.final.wagers:Object.fromEntries(Object.keys(s.final.wagers).map(k=>[k,k===actor?s.final.wagers[k]:true])),judged:s.final.judged}:null;
 return {code:row.code,revision:row.revision,role:host?'host':'player',you:host?'host':player?.id,phase:s.phase,players:s.players.map(({id,name,score,accountId})=>({id,name,score,profile:!!accountId})),chooser:s.chooser,used:s.used,board:s.board.categories.map(c=>c.name),label:s.board.label,title:s.board.title,duration:s.duration,active:a?{id:a.id,round:a.round,epoch:a.epoch,category:s.board.categories[Math.floor(a.id/5)].name,points:a.points,question:a.q.question,answer:host||a.revealed?a.q.answer:null,explain:host||a.revealed?a.q.explain:null,open:a.open,winner:a.winner,attempted:a.attempted,revealed:a.revealed,openedAt:a.openedAt,deadline:a.deadline,buzzAt:a.buzzAt}:null,final,notice:s.notice||'',now:Date.now()};
}
async function load(db,code){return db.prepare('SELECT code,host_token,state,revision,updated_at FROM rooms WHERE code=?').bind(code).first()}
function role(row,s,token){if(!token)return null;if(token===row.host_token)return 'host';return s.players.find(p=>p.token===token)?.id||null}
async function cas(db,row,s){
 const str=JSON.stringify(s),ts=Date.now();
 const update=db.prepare('UPDATE rooms SET state=?,revision=revision+1,updated_at=? WHERE code=? AND revision=?').bind(str,ts,row.code,row.revision);
 if(s.phase!=='finished'||!s.matchId||!s.players.some(p=>p.accountId)){const res=await update.run();return res.meta.changes===1}
 // Record career rows in the same D1 transaction. Guard each insert with the
 // exact state from the compare-and-swap so failed and repeated finalizations cannot award stats.
 const top=Math.max(...s.players.map(p=>p.score)),ties=s.players.filter(p=>p.score===top).length;
 const rows=s.players.filter(p=>p.accountId).map(p=>{
   const outcome=s.players.length<2?'practice':p.score<top?'loss':ties>1?'draw':'win';
   return db.prepare(`INSERT OR IGNORE INTO career_matches
    (account_id,match_id,completed_at,nickname,board_label,final_score,earned,lost,outcome,player_count)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM rooms WHERE code=? AND revision=? AND state=?)`)
    .bind(p.accountId,s.matchId,ts,p.name,s.board.label,p.score,p.earned||0,p.lost||0,outcome,s.players.length,row.code,row.revision+1,str);
 });
 const results=await db.batch([update,...rows]);return results[0].meta.changes===1
}
function change(s,action,actor,input){
 const host=actor==='host';const me=s.players.find(p=>p.id===actor),a=s.active;const pBy=x=>s.players.find(p=>p.id===x);
 const bad=(m,status=409)=>({error:m,status});
 const hostOnly=()=>host?null:bad('Tylko prowadzący może to zrobić.',403);
 const notice=t=>s.notice=t;
 if(action==='start'){
  if(!host||s.phase!=='lobby')return bad('Nie można teraz rozpocząć.');
  if(!s.players.length)return bad('Poczekaj na przynajmniej jednego gracza.');
  s.phase='board';s.chooser=null;notice('Prowadzący wybiera pierwsze pytanie.');return {};
 }
 if(action==='choose'){
  if(s.phase!=='board'||s.used.length===30)return bad('Nie można teraz wybrać pytania.');
  if(!host&&s.chooser!==actor)return bad('To nie Twoja kolej.',403);
  if(host&&s.chooser&&input.override!==true)return bad('Pytanie wybiera '+(pBy(s.chooser)?.name||'gracz')+'.');
  const n=Number(input.cell);if(!Number.isInteger(n)||n<0||n>=30||s.used.includes(n))return bad('To pole jest niedostępne.');
  const q=s.board.categories[Math.floor(n/5)].questions[n%5],points=(n%5+1)*100*(n===s.doubleId?2:1);
  s.phase='question';s.active={id:n,round:id(),epoch:0,q,points,open:false,winner:null,attempted:[],revealed:false,openedAt:null,deadline:null,buzzAt:null};notice('Pytanie wybrane. Prowadzący otwiera buzzery.');return {};
 }
 if(action==='open'){
  if(hostOnly())return hostOnly();
  if(s.phase!=='question'||!a||a.winner||a.revealed||a.open||s.players.every(p=>a.attempted.includes(p.id)))return bad('Buzzery nie mogą zostać otwarte.');
  a.epoch++;a.open=true;a.openedAt=Date.now()+3000;a.deadline=s.duration?a.openedAt+s.duration*1000:null;notice('Wspólny start buzzera za 3 sekundy!');return {};
 }
 if(action==='buzz'){
  if(!me||s.phase!=='question'||!a||input.round!==a.round||input.epoch!==a.epoch||!a.open||a.winner||a.revealed||a.attempted.includes(actor))return bad('Buzzer jest zamknięty lub ktoś był pierwszy.');
  const now=Date.now();if(now<a.openedAt)return bad('Za wcześnie! Poczekaj na wspólny start.');if(a.deadline&&now>a.deadline)return bad('Czas minął.');
  a.winner=actor;a.open=false;a.buzzAt=now;notice(me.name+' zgłosił się pierwszy!');return {};
 }
 if(action==='close'){
  if(hostOnly())return hostOnly();if(s.phase!=='question'||!a||!a.open)return bad('Buzzer jest zamknięty.');a.open=false;notice('Buzzery zamknięte.');return {};
 }
 if(action==='judge'){
  if(hostOnly())return hostOnly();if(s.phase!=='question'||!a||!a.winner||input.round!==a.round||input.winner!==a.winner||a.revealed)return bad('Nie ma zgłoszenia do oceny.');
  const p=pBy(a.winner);if(!p||!['correct','wrong'].includes(input.verdict))return bad('Nieprawidłowa ocena.');
  if(input.verdict==='correct'){
   addScore(p,a.points);s.chooser=p.id;a.open=false;a.revealed=true;a.outcome='correct';notice(p.name+' +'+a.points+' pkt. Wybiera następne pytanie.');return {};
  }
  addScore(p,-a.points);a.attempted.push(p.id);a.winner=null;a.buzzAt=null;a.open=false;notice(p.name+' −'+a.points+' pkt. Prowadzący może otworzyć buzzer dla reszty.');return {};
 }
 if(action==='reveal'){
  if(hostOnly())return hostOnly();if(s.phase!=='question'||!a||a.revealed||a.winner)return bad('Najpierw oceń zgłoszonego gracza.');
  a.open=false;a.revealed=true;a.outcome='pass';notice('Odpowiedź ujawniona.');return {};
 }
 if(action==='next'){
  if(hostOnly())return hostOnly();if(s.phase!=='question'||!a||!a.revealed)return bad('Najpierw rozstrzygnij pytanie.');
  s.used.push(a.id);s.active=null;s.phase='board';notice(s.used.length===30?'Koniec planszy. Czas na finał!':s.chooser?(pBy(s.chooser)?.name||'Gracz')+' wybiera następne pytanie.':'Prowadzący wybiera kolejne pole.');return {};
 }
 if(action==='adjust'){
  if(hostOnly())return hostOnly();if(s.phase==='finished')return bad('Gra zakończona.');
  const p=pBy(input.player),delta=Number(input.delta);if(!p||![-100,100].includes(delta))return bad('Nieprawidłowa korekta.');addScore(p,delta,false);return {};
 }
 if(action==='final'){
  if(hostOnly())return hostOnly();if(s.phase!=='board')return bad('Najpierw zakończ aktualne pytanie.');s.phase='final-wager';s.final={wagers:{},judged:{}};notice('Finał: każdy wybiera stawkę.');return {};
 }
 if(action==='wager'){
  if(!me||s.phase!=='final-wager')return bad('Nie można teraz obstawić.');const v=Number(input.stake);if(!Number.isInteger(v)||v<0||v>Math.max(0,me.score))return bad('Stawka poza zakresem.');s.final.wagers[me.id]=v;return {};
 }
 if(action==='final-open'){
  if(hostOnly())return hostOnly();if(s.phase!=='final-wager')return bad('Nie można teraz odsłonić finału.');
  for(const p of s.players)if(!Object.hasOwn(s.final.wagers,p.id))s.final.wagers[p.id]=0;
  s.phase='final-question';notice('Pytanie finałowe!');return {};
 }
 if(action==='final-reveal'){
  if(hostOnly())return hostOnly();if(s.phase!=='final-question')return bad('Nie można teraz odkryć odpowiedzi.');s.phase='final-answer';notice('Prowadzący ocenia odpowiedzi finałowe.');return {};
 }
 if(action==='final-judge'){
  if(hostOnly())return hostOnly();if(s.phase!=='final-answer'||!pBy(input.player)||!['correct','wrong'].includes(input.verdict))return bad('Nieprawidłowa ocena.');
  if(Object.hasOwn(s.final.judged,input.player))return bad('Ten gracz już oceniony.');
  const delta=s.final.wagers[input.player]*(input.verdict==='correct'?1:-1);addScore(pBy(input.player),delta);s.final.judged[input.player]=input.verdict;
  if(s.players.every(p=>Object.hasOwn(s.final.judged,p.id))){s.phase='finished';const max=Math.max(...s.players.map(p=>p.score));notice('🏆 Wygrywa: '+s.players.filter(p=>p.score===max).map(p=>p.name).join(', ')+'!')}
  return {};
 }
 return bad('Nieznana akcja.',400);
}
async function api(req,env,path){
 if(req.method!=='POST')return err('Metoda niedozwolona.',405);
 if(!env.DB)return err('Baza danych jeszcze niedostępna.',503);
 let body;try{const raw=await req.text();if(raw.length>100000)return err('Dane zbyt duże.',413);body=JSON.parse(raw)}catch{return err('Niepoprawne dane.')}
 if(!body||typeof body!=='object')return err('Niepoprawne dane.');
 const db=env.DB;
 if(path==='/api/me')return json({signedIn:!!identity(req)});
 if(path==='/api/profile')return json(await career(db,identity(req)));
 if(path==='/api/create'){
  const board=body.pack==='custom'?customBoard(body.board):serverPacks[body.pack==='classic'?'classic':'cursed'];if(!board)return err('Niepoprawna własna plansza.');
  const duration=[0,15,30,60].includes(body.duration)?body.duration:30;
  const host_token=id(),state={matchId:id(),phase:'lobby',players:[],board,chooser:null,used:[],active:null,final:null,doubleId:body.double===false?-1:Math.floor(Math.random()*30),duration,notice:'Podaj znajomym kod pokoju.'};
  // Opportunistic bounded room cleanup. No player data or token is returned to strangers.
  await db.prepare('DELETE FROM rooms WHERE code IN (SELECT code FROM rooms WHERE updated_at<? LIMIT 100)').bind(Date.now()-TTL).run();
  for(let tries=0;tries<6;tries++){const code=codeGen();const r=await db.prepare('INSERT OR IGNORE INTO rooms (code,host_token,state,revision,updated_at) VALUES (?,?,?,0,?)').bind(code,host_token,JSON.stringify(state),Date.now()).run();if(r.meta.changes===1)return json({token:host_token,state:view({code,revision:0},state,'host')})}
  return err('Nie udało się utworzyć pokoju. Spróbuj ponownie.',503);
 }
 const code=clean(body.code,12).toUpperCase();if(!/^[A-Z2-9]{7}$/.test(code))return err('Wpisz poprawny kod pokoju.');
 let token=clean(req.headers.get('X-Game-Token'),100);
 if(path==='/api/join'){
  const name=clean(body.name,30);if(!name)return err('Podaj nick.');
  const who=body.guest===true?null:identity(req);const player={id:id(),token:id(),name,score:0,earned:0,lost:0,accountId:who?.id||null};
  for(let i=0;i<12;i++){
   const row=await load(db,code);if(!row||Date.now()-row.updated_at>TTL)return err('Pokój nie istnieje lub wygasł.',404);const s=JSON.parse(row.state);
   if(s.phase!=='lobby')return err('Gra już się rozpoczęła.',409);
   if(s.players.length>=6)return err('Pokój jest pełny (6/6).',409);
   if(player.accountId&&s.players.some(p=>p.accountId===player.accountId))return err('Ten profil już gra w tym pokoju. Możesz dołączyć jako gość.',409);
   if(s.players.some(p=>p.name.toLocaleLowerCase('pl')===name.toLocaleLowerCase('pl')))return err('Ten nick jest zajęty.',409);
   s.players.push(player);s.notice=name+' dołącza do gry.';
   if(await cas(db,row,s))return json({token:player.token,state:view({...row,revision:row.revision+1},s,player.id)});
  }
  return err('Pokój jest zajęty. Spróbuj ponownie.',409);
 }
 for(let i=0;i<12;i++){
  const row=await load(db,code);if(!row||Date.now()-row.updated_at>TTL)return err('Pokój nie istnieje lub wygasł.',404);const s=JSON.parse(row.state),actor=role(row,s,token);
  if(!actor)return err('Nieprawidłowa sesja. Dołącz do pokoju.',403);
  if(path==='/api/state')return json({state:view(row,s,actor)});
  if(path!=='/api/action')return err('Nie znaleziono.',404);
  const result=change(s,body.action,actor,body);
  if(result.error)return json({...result,state:view(row,JSON.parse(row.state),actor)},result.status);
  if(await cas(db,row,s))return json({state:view({...row,revision:row.revision+1},s,actor)});
 }
 return err('Konflikt akcji. Spróbuj ponownie.',409);
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 try{if(path.startsWith('/api/'))return await api(req,env,path);
 const route=path==='/'?'/index.html':path==='/online'||path==='/online/'?'/online.html':path==='/profile'||path==='/profile/'?'/profile.html':path;
 if(Object.hasOwn(assets,route)){
  const contentType=route.endsWith('.html')?'text/html':route.endsWith('.css')?'text/css':'application/javascript';
  return new Response(assets[route],{headers:{'Content-Type':contentType+'; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}})
 }
 return new Response('Nie znaleziono strony.',{status:404});
 }catch(e){console.error('game error',e?.message||String(e));return err('Błąd serwera. Spróbuj za chwilę.',500)}
}};
export { change, view };
