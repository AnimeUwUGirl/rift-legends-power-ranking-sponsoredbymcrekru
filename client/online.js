'use strict';
const $=id=>document.getElementById(id);
const colors=['#f583b5','#9d9bff','#74dbdf','#ffd878','#a6ec96','#eda9ff'];
const sessionKey='aj-room-session-v1';
let session=null,state=null,offset=0,pollTimer=null,polling=false,busy=false,buzzPending=false,toastTimer,showHostAnswer=false,networkErrors=0;
try{session=JSON.parse(sessionStorage.getItem(sessionKey));}catch{}
const params=new URLSearchParams(location.search);const invite=(params.get('code')||'').toUpperCase();
if(invite){$('roomCode').value=invite;if(session&&session.code!==invite)session=null}
if(session&&(!session.code||!session.token))session=null;
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function btn(label,fn,cls='ghost',disabled=false){const n=el('button',cls,label);n.type='button';n.disabled=disabled;n.onclick=fn;return n}
function toast(text){$('onlineToast').textContent=text;$('onlineToast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('onlineToast').hidden=true,3400)}
function setSession(s){session=s;try{if(s)sessionStorage.setItem(sessionKey,JSON.stringify(s));else sessionStorage.removeItem(sessionKey)}catch{}}
function enter(r){setSession({code:r.state.code,token:r.token});state=null;apply(r.state);poll()}
function apply(next,rtt=0){
 if(!next||(!session||next.code!==session.code))return;
 if(state&&next.revision<state.revision)return;
 offset=next.now-Date.now()+Math.min(500,rtt/2);
 const changed=!state||next.revision!==state.revision;
 const roundChanged=!state||next.active?.round!==state.active?.round;
 state=next;if(roundChanged){showHostAnswer=false;buzzPending=false}
 if(changed)render();
 networkErrors=0;$('statusLine').classList.remove('offline');$('statusLine').textContent=state.notice||'Połączono z pokojem.';
 updateTimer();
}
async function request(path,data,token){
 const started=Date.now();const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),7000);
 try{
 const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{'X-Game-Token':token}:{})},body:JSON.stringify(data),signal:controller.signal,cache:'no-store'});
 const payload=await res.json();return {ok:res.ok,status:res.status,...payload,rtt:Date.now()-started};
 }finally{clearTimeout(timeout)}
}
async function poll(){
 if(!session||polling)return;polling=true;const original=session;
 try{const r=await request('state',{code:original.code},original.token);if(session!==original)return;
 if(r.ok)apply(r.state,r.rtt);else if(r.status===403||r.status===404){leave(false);toast(r.error)}else throw Error(r.error);
 }catch(e){if(session===original&&++networkErrors>=2){$('statusLine').textContent='Połączenie przerwane, ponawiam…';$('statusLine').classList.add('offline')}}
 finally{polling=false;if(session){clearTimeout(pollTimer);pollTimer=setTimeout(poll,document.hidden?1700:550)}}
}
async function action(action,extra={},quiet=false){
 if(!session||busy)return;busy=true;const original=session;
 try{const r=await request('action',{code:session.code,action,...extra},session.token);if(session!==original)return;
 busy=false;if(r.state)apply(r.state,r.rtt);if(!r.ok&&!quiet)toast(r.error||'Nie udało się wykonać akcji.');
 }catch(e){toast('Błąd połączenia. Spróbuj ponownie.')}
 finally{busy=false;if(action==='buzz'){buzzPending=false;if(state)updateTimer()}}
}
function leave(confirmFirst=true){if(confirmFirst&&!confirm('Opuścić ten pokój? Nie będzie można ponownie dołączyć po rozpoczęciu rozgrywki.'))return;clearTimeout(pollTimer);setSession(null);state=null;busy=false;buzzPending=false;$('game').hidden=true;$('entry').hidden=false;$('leave').hidden=true;history.replaceState(null,'','/online')}
$('leave').onclick=()=>leave();
$('create').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const b=e.submitter;b.disabled=true;
 try{let board;const pack=$('packOnline').value;if(pack==='custom'){try{board=JSON.parse(localStorage.getItem('anime-jeopardy-custom-v1'))}catch{}if(!board){toast('Najpierw zapisz własną planszę w edytorze gry lokalnej.');return}}
 const r=await request('create',{pack,board,duration:Number($('timeOnline').value),double:$('doubleOnline').checked});
 if(r.ok)enter(r);else toast(r.error||'Nie udało się utworzyć pokoju.');
 }catch(e){toast('Nie udało się połączyć z serwerem.')}finally{busy=false;b.disabled=false}
};
$('join').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const b=e.submitter;b.disabled=true;try{const r=await request('join',{code:$('roomCode').value.trim().toUpperCase(),name:$('nickname').value,guest:$('playGuest').checked});if(r.ok)enter(r);else toast(r.error||'Nie udało się dołączyć.');
 }catch(e){toast('Nie udało się połączyć z serwerem.')}finally{busy=false;b.disabled=false}};
$('roomCode').oninput=e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z2-9]/g,'')};
$('copyLink').onclick=async()=>{if(!state)return;const link=location.origin+'/online?code='+state.code;try{await navigator.clipboard.writeText(link);toast('Link do pokoju skopiowany!')}catch{prompt('Skopiuj link do pokoju:',link)}};
function player(id){return state.players.find(p=>p.id===id)}
function host(){return state.role==='host'}
function canBuzz(){const a=state?.active;return !!(state?.role==='player'&&state.phase==='question'&&a?.open&&!a.winner&&!a.revealed&&!a.attempted.includes(state.you)&&Date.now()+offset>=a.openedAt&&(!a.deadline||Date.now()+offset<=a.deadline))}
function buzz(){if(!canBuzz()||buzzPending||busy)return;buzzPending=true;updateTimer();action('buzz',{round:state.active.round,epoch:state.active.epoch},false)}
document.addEventListener('keydown',e=>{if(e.code!=='Space'||e.repeat||e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLSelectElement)return;if(state?.role==='player'&&state.phase==='question'){e.preventDefault();buzz()}});
function updateTimer(){if(!state)return;const a=state.active;const clock=$('liveTimer');if(clock&&a){const pending=a.open&&Date.now()+offset<a.openedAt;const expired=a.deadline&&Date.now()+offset>a.deadline;const left=a.deadline?Math.max(0,Math.ceil((a.deadline-Date.now()-offset)/1000)):null;clock.textContent=!a.open?(a.winner?'Zablokowany':a.revealed?'Rozstrzygnięte':'Oczekuje'):pending?'START ZA '+Math.max(1,Math.ceil((a.openedAt-Date.now()-offset)/1000)):expired?'Czas minął':left===null?'Bez limitu':left+' s';clock.classList.toggle('urgent',!!expired||(a.open&&left!==null&&left<=5))}
 const b=$('buzzButton');if(b){const mine=a?.winner===state.you,attempted=a?.attempted.includes(state.you),ready=canBuzz()&&!buzzPending&&!busy;b.disabled=!ready;b.classList.toggle('won',mine);b.classList.toggle('lost',!!a?.winner&&!mine);const countdown=a?.open&&Date.now()+offset<a.openedAt;b.firstElementChild.textContent=mine?'TWÓJ RUCH!':a?.winner?'ZA PÓŹNO':attempted?'JUŻ ODPOWIADAŁEŚ':buzzPending?'WYSYŁAM…':ready?'BUZZ!':countdown?String(Math.max(1,Math.ceil((a.openedAt-Date.now()-offset)/1000))):'CZEKAJ';b.lastElementChild.textContent=mine?'Odpowiedz teraz na głos':a?.winner?player(a.winner)?.name+' był pierwszy':attempted?'Kolejne pytanie będzie Twoją szansą':ready?'Kliknij lub naciśnij SPACJĘ':a?.revealed?'Pytanie rozstrzygnięte':countdown?'Wspólny start dla wszystkich':'Czekaj na otwarcie buzzera';}
}
function render(){
 $('entry').hidden=true;$('game').hidden=false;$('leave').hidden=false;
 $('roleLabel').textContent=host()?'PROWADZĄCY / LIVE':'GRACZ / '+(player(state.you)?.name||'');
 $('roomTitle').textContent='Anime Jeopardy · '+state.label;$('codeDisplay').textContent=state.code;$('playerCount').textContent=state.players.length+'/6';
 renderScores();
 const root=$('gameContent');root.replaceChildren();
 if(state.phase==='lobby')renderLobby(root);
 else if(state.phase==='board')renderBoard(root);
 else if(state.phase==='question')renderQuestion(root);
 else renderFinal(root);
 updateTimer();
}
function renderScores(){
 const root=$('onlineScores');root.replaceChildren();let top=state.players.length?Math.max(...state.players.map(p=>p.score)):0;
 state.players.forEach((p,i)=>{const box=el('div','score'+(p.score===top&&top>0?' leader':'')+(p.id===state.chooser?' activeplayer':''));box.style.setProperty('--accent',colors[i]);const name=el('span','name',p.name+(p.id===state.you?' (Ty)':'')+(p.profile?' ◆':'')+(state.phase==='finished'&&p.score===top?' 🏆':''));box.append(name);if(p.id===state.you&&p.profile)box.append(el('span','roundstatus','Zapis kariery aktywny'));
 const status=state.active?.winner===p.id?'⚡ Pierwszy!':state.active?.attempted.includes(p.id)?'Próba wykorzystana':p.id===state.chooser?'Wybiera pytanie':'';
 if(status)box.append(el('span','roundstatus',status));box.append(el('strong',p.score<0?'neg':'',p.score.toLocaleString('pl-PL')));
 if(host()&&state.phase!=='finished'){const controls=el('div','scorebuttons');controls.append(btn('−',()=>action('adjust',{player:p.id,delta:-100}),''),btn('+',()=>action('adjust',{player:p.id,delta:100}),''));box.append(controls)}root.append(box)});
 if(!state.players.length)root.append(el('p','muted','Nikt jeszcze nie dołączył.'));
}
function renderLobby(root){
 const box=el('div','lobby');box.append(el('span','overline','Poczekalnia'),el('h2','',host()?'Zapraszanie graczy':'Jesteś w pokoju!'),el('div','lobbycode',state.code),el('p','',host()?'Udostępnij link znajomym. Gdy dołączą, rozpocznij grę.':'Czekaj, aż prowadzący wystartuje rozgrywkę.'));
 if(host())box.append(btn('Rozpocznij grę',()=>action('start'), 'primary',!state.players.length));
 root.append(box)
}
function renderBoard(root){
 const note=el('div','selectionnote');const chooser=player(state.chooser),can=host()||state.chooser===state.you;
 const msg=state.used.length===30?'Koniec planszy.':chooser?(state.chooser===state.you?'Twój wybór!':chooser.name+' wybiera następne pytanie.'):'Prowadzący wybiera pierwsze pytanie.';
 note.append(el('strong','',msg),el('span','',(30-state.used.length)+' pytań zostało'));
 if(host())note.append(btn('Finał',()=>{if(state.used.length===30||confirm('Przejść do finału przed ukończeniem planszy?'))action('final')},'primary'));
 root.append(note);const board=el('div','board');state.board.forEach((name,c)=>{const col=el('div','column');col.style.setProperty('--accent',colors[c]);col.append(el('div','category',name));
 for(let r=0;r<5;r++){const id=c*5+r,used=state.used.includes(id);const b=btn(used?'✓':(r+1)*100,()=>{if(host()&&chooser&&!confirm('Wybrać pole w imieniu '+chooser.name+'?'))return;action('choose',{cell:id,override:host()&&!!chooser})},'point'+(used?' used':''),used||!can);b.setAttribute('aria-label',name+', '+(r+1)*100+' punktów');col.append(b)}board.append(col)});root.append(board);
}
function renderQuestion(root){
 const a=state.active,box=el('div','online-question');const top=el('div','qtop');top.append(el('strong','',a.points+' PKT'),el('span','tag',a.category));const timer=el('span','timer onlineTimer','');timer.id='liveTimer';top.append(timer);box.append(top,el('p','questiontext',a.question));
 if(a.revealed){const answer=el('section','answer');answer.append(el('span','overline','ODPOWIEDŹ'),el('h3','',a.answer||'—'),el('p','',a.explain||''));box.append(answer)}
 if(a.winner){const winner=el('div','winner-banner');winner.append(el('span','',player(a.winner)?.name||'Gracz'),document.createTextNode(' był pierwszy! '+(a.buzzAt&&a.openedAt?'('+Math.max(0,a.buzzAt-a.openedAt)+' ms od otwarcia)':'')));box.append(winner)}
 if(!host()&&!a.revealed){const b=btn('',buzz,'buzzer');b.id='buzzButton';b.append(el('span',''),el('small',''));box.append(b,el('p','status-note','Decyduje pierwsze zgłoszenie przyjęte przez serwer. Opóźnienie połączenia może mieć wpływ.'));}
 if(host()){
  if(!a.revealed){const preview=el('div','host-preview');preview.append(btn(showHostAnswer?'Ukryj podgląd odpowiedzi':'Podejrzyj odpowiedź (nie pokazuj na streamie)',()=>{showHostAnswer=!showHostAnswer;render()},'ghost'));if(showHostAnswer)preview.append(el('div','',a.answer),el('p','muted',a.explain||''));box.append(preview)}
  const controls=el('div','host-controls');
  if(a.revealed){controls.append(btn('Następne pytanie',()=>action('next'),'primary'))}
  else if(a.winner){controls.append(btn('✓ Dobrze (+'+a.points+')',()=>action('judge',{round:a.round,winner:a.winner,verdict:'correct'}),'correct'),btn('× Źle (−'+a.points+')',()=>action('judge',{round:a.round,winner:a.winner,verdict:'wrong'}),'wrong'))}
  else{if(a.open)controls.append(btn('Zamknij buzzery',()=>action('close'),'ghost'));else controls.append(btn('Otwórz buzzery',()=>action('open'),'primary',state.players.every(p=>a.attempted.includes(p.id))));controls.append(btn('Pomiń i odkryj odpowiedź',()=>action('reveal'),'ghost'))}
  box.append(controls,el('p','host-tips','Przeczytaj pytanie, otwórz buzzery, oceń odpowiedź pierwszego gracza. Po błędzie możesz ponownie otworzyć buzzer dla pozostałych.'));
 }
 root.append(box);updateTimer();
}
function renderFinal(root){
 const box=el('div','finalpanel');box.append(el('span','overline','FINAL JEOPARDY'),el('h2','',state.phase==='finished'?'Koniec rozgrywki!':'Ostatnie starcie'));
 const f=state.final;
 if(state.phase==='finished'){box.append(el('h3','',state.notice),el('p','muted','Zakończono finał. Możesz utworzyć kolejny pokój.'),btn('Nowy pokój',()=>leave(false),'primary'));root.append(box);return}
 if(state.phase==='final-wager'){
  if(host()){
   box.append(el('p','muted','Poczekaj, aż gracze wybiorą stawkę. Brak stawki oznacza 0.'));
   state.players.forEach(p=>{const row=el('div','checkrow');row.append(el('strong','',p.name),el('span','',Object.hasOwn(f.wagers,p.id)?'✓ Stawka zapisana':'Czeka…'));box.append(row)});box.append(btn('Odsłoń pytanie',()=>{if(state.players.every(p=>Object.hasOwn(f.wagers,p.id))||confirm('Nie wszyscy ustawili stawkę. Pozostałe będą wynosić 0.'))action('final-open')},'primary'));
  }else{
   const form=el('form','field');form.append(el('label','','Ile punktów stawiasz? (0–'+Math.max(0,player(state.you).score)+')'));const input=el('input');input.type='number';input.min=0;input.max=Math.max(0,player(state.you).score);input.value=Object.hasOwn(f.wagers,state.you)?f.wagers[state.you]:0;input.required=true;
   const submit=el('button','primary',Object.hasOwn(f.wagers,state.you)?'Zmień stawkę':'Zatwierdź stawkę');form.append(input,submit);form.onsubmit=e=>{e.preventDefault();action('wager',{stake:Number(input.value)})};box.append(form,el('p','muted','Prowadzący odsłoni pytanie po zebraniu stawek.'))
  }
 }else{
  box.append(el('p','questiontext',f.question||''));
  if(state.phase==='final-question'){box.append(el('p','muted','Każdy odpowiada samodzielnie poza aplikacją.'));if(host())box.append(btn('Odkryj odpowiedź',()=>action('final-reveal'),'primary'))}
  else{const ans=el('section','answer');ans.append(el('h3','',f.answer),el('p','',f.explain||''));box.append(ans);if(host())state.players.forEach(p=>{const row=el('div','checkrow');row.append(el('strong','',p.name+' • stawka '+(f.wagers[p.id]||0)));if(Object.hasOwn(f.judged,p.id))row.append(el('span','',f.judged[p.id]==='correct'?'✓ Dobrze':'× Źle'));else row.append(btn('Dobrze',()=>action('final-judge',{player:p.id,verdict:'correct'}),'correct'),btn('Źle',()=>action('final-judge',{player:p.id,verdict:'wrong'}),'wrong'));box.append(row)});}
 }
 root.append(box)
}
async function showAccount(){
 try{const r=await request('me',{});if(!r.ok)return;const box=$('accountStatus');box.replaceChildren();
 if(r.signedIn){$('profileLink').textContent='Mój profil';box.append(el('strong','','✓ Zalogowano'),el('p','muted','Wyniki ukończonej gry zostaną zapisane w profilu.'));$('guestOption').hidden=false}
 else{const a=el('a','accountLogin','Zaloguj / utwórz profil (Google lub e-mail)');a.href='/signin-with-chatgpt?return_to='+encodeURIComponent(location.pathname+location.search);a.target='_top';box.append(a,el('p','muted','Goście mogą grać, ale nie zapisują kariery.'))}
 }catch{}
}
showAccount();
setInterval(updateTimer,200);
if(session){$('entry').hidden=true;$('game').hidden=false;$('statusLine').textContent='Wznawiam pokój…';$('leave').hidden=false;poll()}
