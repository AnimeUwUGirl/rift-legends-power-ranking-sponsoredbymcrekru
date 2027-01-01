'use strict';
const $=id=>document.getElementById(id);
const colors=['#f583b5','#9d9bff','#74dbdf','#ffd878','#a6ec96','#eda9ff'];
const values=[100,200,300,400,500],key='anime-jeopardy-v1',customKey='anime-jeopardy-custom-v1';
const clone=o=>JSON.parse(JSON.stringify(o));
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l').replace(/[^a-z0-9]/g,'');
const validPack=p=>p&&Array.isArray(p.categories)&&p.categories.length===6&&p.categories.every(c=>typeof c.name==='string'&&c.name.trim()&&Array.isArray(c.questions)&&c.questions.length===5&&c.questions.every(q=>typeof q.question==='string'&&q.question.trim()&&typeof q.answer==='string'&&q.answer.trim()))&&p.final&&typeof p.final.question==='string'&&typeof p.final.answer==='string';
let custom=read(customKey,null);if(!validPack(custom))custom=clone(packs.cursed);custom.label='WŁASNA';custom.title='Twoja autorska plansza.';
function createState(pack='cursed',names=['Gracz 1','Gracz 2','Gracz 3'],mode='host',duration=30,double=true){return {pack,board:clone(pack==='custom'?custom:packs[pack]),players:(mode==='solo'?['Ty']:names).map(name=>({name,score:0})),mode,duration,doubleId:double?Math.floor(Math.random()*30):-1,used:[],history:[],finalDone:false,selected:0}}
let state=read(key,null);
if(!state||!validPack(state.board)||!Array.isArray(state.players)||!state.players.length||!Array.isArray(state.used))state=createState();
let active=null,seconds=0,timer=null,paused=false,selected=state.selected||0,finalStep=0,wagers=[],editC=0,editR=0,toastTimer;
function save(){state.selected=selected;write(key,state)}
function snapshot(){const {history,...rest}=state;state.history.push(clone(rest));if(state.history.length>100)state.history.shift()}
function notify(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2400)}
function el(tag,cls,content){const node=document.createElement(tag);if(cls)node.className=cls;if(content!==undefined)node.textContent=content;return node}
function button(label,fn,cls='ghost'){const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b}
function show(id){const d=$(id);if(!d.open)d.showModal()}
function hide(id){const d=$(id);if(d.open)d.close()}
function render(){
 $('packLabel').textContent=state.board.label;$('boardTitle').textContent=state.board.title;
 $('subtitle').textContent=state.mode==='solo'?'Wybierz pole, odpowiedz, sprawdź swoją wiedzę.':'Wybierz kategorię i stawkę. Prowadzący przyznaje punkty.';
 $('remaining').textContent=30-state.used.length;$('progressFill').style.width=(state.used.length/30*100)+'%';
 $('undoBtn').disabled=!state.history.length;$('finalBtn').disabled=state.finalDone;
 const board=$('board');board.replaceChildren();state.board.categories.forEach((cat,c)=>{
 const col=el('div','column');col.style.setProperty('--accent',colors[c]);col.append(el('div','category',cat.name));
 cat.questions.forEach((data,r)=>{const id=c*5+r,used=state.used.includes(id);const b=button(used?'✓':values[r],()=>openQuestion(c,r),'point'+(used?' used':''));b.disabled=used||state.finalDone;b.dataset.id=id;b.setAttribute('aria-label',cat.name+', '+values[r]+' punktów'+(used?' — wykorzystane':''));col.append(b)});board.append(col);
 });
 renderScores();save();
}
function renderScores(){
 const scores=$('scores');scores.replaceChildren();const highest=Math.max(...state.players.map(p=>p.score));
 state.players.forEach((p,i)=>{
 const box=el('div','score'+(highest===p.score&&highest>0?' leader':''));box.style.setProperty('--accent',colors[i]);const name=el('span','name',p.name+(state.finalDone&&highest===p.score?' 🏆':''));box.append(name,el('strong',p.score<0?'neg':'',p.score.toLocaleString('pl-PL')));
 const controls=el('div','scorebuttons');const minus=button('−',()=>adjust(i,-100),'');minus.setAttribute('aria-label','Odejmij 100: '+p.name);const plus=button('+',()=>adjust(i,100),'');plus.setAttribute('aria-label','Dodaj 100: '+p.name);controls.append(minus,plus);box.append(controls);scores.append(box);
 });
 $('footnote').textContent=state.finalDone?'Finał zakończony • zwycięzca: '+state.players.filter(p=>p.score===highest).map(p=>p.name).join(', '):state.mode==='solo'?'Solo • możesz poprawić ocenę odpowiedzi ręcznie • postęp zapisany lokalnie':'Tryb prowadzącego • udostępnij ekran na Discordzie • postęp zapisany lokalnie';
}
function adjust(i,amount){snapshot();state.players[i].score+=amount;render();notify((amount>0?'+':'')+amount+' pkt • '+state.players[i].name)}
function undo(){if(!state.history.length)return;const history=state.history;const prev=history.pop();state={...prev,history};selected=Math.min(state.selected||0,state.players.length-1);render();notify('Cofnięto ostatnią zmianę')}
function stopTimer(){clearInterval(timer);timer=null}
function renderTimer(){const b=$('timerBtn');b.textContent=state.duration===0?'Bez limitu':seconds===0?'Koniec':(paused?'Ⅱ ':'')+seconds+' s';b.disabled=!state.duration||seconds===0||!active||active.revealed;b.classList.toggle('urgent',!!state.duration&&seconds<=5)}
function startTimer(){stopTimer();paused=false;seconds=state.duration;renderTimer();if(!seconds)return;timer=setInterval(()=>{if(!paused&&seconds>0){seconds--;renderTimer();if(seconds===0){stopTimer();notify('Czas minął!')}}},1000)}
function openQuestion(c,r){
 const id=c*5+r;if(state.used.includes(id)||active||state.finalDone)return;
 const data=state.board.categories[c].questions[r];active={id,c,r,data,points:values[r]*(id===state.doubleId?2:1),revealed:false,attempted:[],selected:Math.min(selected,state.players.length-1)};
 $('qCategory').textContent=state.board.categories[c].name;$('qValue').textContent=active.points+' PKT';$('qBonus').hidden=id!==state.doubleId;$('qText').textContent=data.question;
 $('answer').hidden=true;$('answerText').textContent=data.answer;$('explainText').textContent=data.explain||'';$('soloResult').hidden=true;$('soloAnswer').value='';
 $('soloForm').hidden=state.mode!=='solo';$('revealBtn').hidden=false;$('hostAward').hidden=state.mode==='solo';$('assignPlayers').hidden=state.mode==='solo';$('correctBtn').hidden=false;$('wrongBtn').hidden=false;$('correctBtn').textContent='✓ Dobrze (+'+active.points+')';$('wrongBtn').textContent='× Źle (−'+active.points+')';$('passBtn').textContent='Pomiń / bez punktów';
 renderAssign();show('question');startTimer();if(state.mode==='solo')$('soloAnswer').focus();
}
function renderAssign(){
 if(!active)return;const div=$('assignPlayers');div.replaceChildren();state.players.forEach((p,i)=>{const b=button(p.name,()=>{active.selected=i;selected=i;renderAssign()},'');b.setAttribute('aria-pressed',String(i===active.selected));b.disabled=active.attempted.includes(i);div.append(b)});const disabled=active.attempted.includes(active.selected)||active.attempted.length===state.players.length;$('correctBtn').disabled=disabled;$('wrongBtn').disabled=disabled;
}
function reveal(){
 if(!active)return;active.revealed=true;$('answer').hidden=false;$('revealBtn').hidden=true;stopTimer();renderTimer();
 if(state.mode==='solo'){$('soloForm').hidden=true;$('hostAward').hidden=false;$('assignPlayers').hidden=true;}
}
function resolve(correct){
 if(!active||active.attempted.includes(active.selected))return;
 snapshot();const i=active.selected,p=state.players[i];p.score+=correct?active.points:-active.points;selected=i;
 if(correct||state.mode==='solo'){const amount=active.points;state.used.push(active.id);endQuestion();render();notify((correct?'+':'−')+amount+' pkt • '+p.name);return}
 active.attempted.push(i);const next=state.players.findIndex((_,j)=>!active.attempted.includes(j));if(next!==-1)active.selected=next;else reveal();
 renderAssign();renderScores();save();notify('−'+active.points+' pkt • '+p.name);if(next===-1)$('passBtn').textContent='Wróć do planszy';
}
function endQuestion(){active=null;stopTimer();hide('question')}
function pass(){if(!active)return;snapshot();state.used.push(active.id);endQuestion();render()}
function returnBoard(){if(!active)return;if(active.attempted.length){pass();return}endQuestion()}
$('soloForm').addEventListener('submit',e=>{e.preventDefault();if(!active)return;const input=$('soloAnswer').value.trim();if(!input)return;const match=[active.data.answer,...(active.data.aliases||[])].some(a=>norm(a)===norm(input));reveal();const result=$('soloResult');result.hidden=false;result.textContent=match?'✓ Zgadza się! Potwierdź punkty.':'Nie rozpoznałem odpowiedzi: '+input+'. Oceń samodzielnie, jeśli była znaczeniowo poprawna.'});
$('correctBtn').onclick=()=>resolve(true);$('wrongBtn').onclick=()=>resolve(false);$('revealBtn').onclick=reveal;$('passBtn').onclick=pass;$('backBtn').onclick=returnBoard;
$('question').addEventListener('cancel',e=>{e.preventDefault();returnBoard()});$('timerBtn').onclick=()=>{paused=!paused;renderTimer()};
$('undoBtn').onclick=undo;$('newBtn').onclick=()=>{if(state.used.length&&!confirm('Rozpocząć nową grę? Aktualny wynik zostanie zastąpiony.'))return;show('setup')};
$('mode').onchange=()=>{$('names').hidden=$('mode').value==='solo'};
$('setupForm').addEventListener('submit',e=>{e.preventDefault();const mode=$('mode').value,names=$('playerNames').value.split(/\n/).map(x=>x.trim().slice(0,40)).filter(Boolean).slice(0,6);if(mode==='host'&&!names.length){notify('Wpisz przynajmniej jednego gracza');return}state=createState($('pack').value,names,mode,Number($('duration').value),$('double').checked);selected=0;hide('setup');render();notify('Gra rozpoczęta!')});
$('rulesBtn').onclick=()=>show('rules');document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>hide(b.dataset.close));
$('fullscreenBtn').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notify('Pełny ekran niedostępny w tej przeglądarce')}};
function editLoad(){const c=custom.categories[editC],q=c.questions[editR];$('editTitle').value=c.name;$('editQ').value=q.question;$('editA').value=q.answer;$('editE').value=q.explain||'';$('editStatus').textContent=''}
function editorSetup(){const cat=$('editCat'),row=$('editRow');cat.replaceChildren();row.replaceChildren();custom.categories.forEach((c,i)=>{const opt=el('option','',c.name);opt.value=i;cat.append(opt)});values.forEach((v,i)=>{const opt=el('option','',v+' pkt');opt.value=i;row.append(opt)});cat.value=editC;row.value=editR;editLoad()}
$('editorBtn').onclick=()=>{editorSetup();show('editor')};$('editCat').onchange=()=>{editC=Number($('editCat').value);editLoad()};$('editRow').onchange=()=>{editR=Number($('editRow').value);editLoad()};
$('saveEdit').onclick=()=>{const title=$('editTitle').value.trim(),question=$('editQ').value.trim(),answer=$('editA').value.trim();if(!title||!question||!answer){$('editStatus').textContent='Uzupełnij kategorię, pytanie i odpowiedź.';return}const cat=custom.categories[editC];cat.name=title;cat.questions[editR]={question,answer,explain:$('editE').value.trim(),aliases:[]};write(customKey,custom);editorSetup();$('editStatus').textContent='Zapisano! Wybierz „Własna plansza” w nowej grze.'};
$('exportBtn').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(custom,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='anime-jeopardy-plansza.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
$('importBtn').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>500000)throw Error('Za duży plik');let obj=JSON.parse(await file.text());if(!validPack(obj))throw Error('Plik musi zawierać 6 kategorii po 5 pytań i finał.');custom=obj;custom.label='WŁASNA';custom.title='Twoja autorska plansza.';write(customKey,custom);editorSetup();$('editStatus').textContent='Plansza zaimportowana.'}catch(err){$('editStatus').textContent='Błąd importu: '+err.message}finally{e.target.value=''}};
function openFinal(){if(state.finalDone)return;if(state.used.length<30&&!confirm('Nie wszystkie pytania zostały rozegrane. Przejść do finału mimo to?'))return;finalStep=0;const div=$('finalWagers');div.replaceChildren(el('p','','Ustalcie stawki przed odsłonięciem pytania. Każdy może postawić maksymalnie tyle, ile ma dodatnich punktów.'));state.players.forEach((p,i)=>{const row=el('label','finalrow');row.append(el('span','',p.name+' ('+p.score+' pkt)'));const input=el('input');input.type='number';input.min=0;input.max=Math.max(0,p.score);input.step=1;input.value=0;input.id='wager'+i;row.append(input);div.append(row)});div.hidden=false;$('finalQuestion').hidden=true;$('finalAnswer').hidden=true;$('finalJudges').hidden=true;$('finalNext').textContent='Zatwierdź stawki';show('final')}
$('finalBtn').onclick=openFinal;$('finalNext').onclick=()=>{
 if(finalStep===0){wagers=state.players.map((p,i)=>{const val=Number($('wager'+i).value);return Math.max(0,Math.min(Math.max(0,p.score),Math.floor(val)||0))});$('finalWagers').hidden=true;$('finalQuestion').textContent=state.board.final.question;$('finalQuestion').hidden=false;$('finalNext').textContent='Pokaż odpowiedź';finalStep=1;}
 else if(finalStep===1){const ans=$('finalAnswer');ans.replaceChildren(el('div','overline','ODPOWIEDŹ'),el('h3','',state.board.final.answer),el('p','',state.board.final.explain||''));ans.hidden=false;const judges=$('finalJudges');judges.replaceChildren();state.players.forEach((p,i)=>{const row=el('label','finalrow');row.append(el('span','',p.name+' • stawka '+wagers[i]));const sel=el('select');sel.id='judge'+i;[['0','Bez oceny'],['1','Dobrze'],['-1','Źle']].forEach(([v,t])=>{const opt=el('option','',t);opt.value=v;sel.append(opt)});row.append(sel);judges.append(row)});judges.hidden=false;$('finalNext').textContent='Zakończ finał';finalStep=2;}
 else{if(state.players.some((_,i)=>$('judge'+i).value==='0')){notify('Oceń odpowiedź każdego uczestnika.');return}snapshot();state.players.forEach((p,i)=>p.score+=Number($('judge'+i).value)*wagers[i]);state.finalDone=true;hide('final');render();const best=Math.max(...state.players.map(p=>p.score));notify('🏆 '+state.players.filter(p=>p.score===best).map(p=>p.name).join(', ')+' wygrywa!');}
};
document.addEventListener('keydown',e=>{if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLSelectElement||e.repeat)return;if(active&&$('question').open){if(e.code==='Space'){e.preventDefault();reveal()}else if(e.key==='p'&&active.revealed)pass();else if(e.key==='+'&&!$('hostAward').hidden)resolve(true);else if(e.key==='-'&&!$('hostAward').hidden)resolve(false)}});
render();
if(!read(key,null)||!state.used.length&&!state.players.some(p=>p.score))show('setup');
