'use strict';
const $=id=>document.getElementById(id);
const fmt=n=>Number(n||0).toLocaleString('pl-PL');
const el=(tag,cls,content)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(content!==undefined)n.textContent=content;return n};
function render(data){
 $('loading').hidden=true;
 if(!data.signedIn){$('login').hidden=false;return}
 $('profile').hidden=false;$('signOut').hidden=false;
 const s=data.stats,rows=data.recent;const nick=rows[0]?.nickname;
 $('nick').textContent=nick||'Twój profil';
 $('rankText').textContent=s.matches?('Konto aktywne · '+fmt(s.matches)+' ukończonych gier'):'Konto aktywne · rozpocznij pierwszą rozgrywkę';
 for(const key of ['wins','losses','draws','earned','lost','net'])$(key).textContent=(key==='earned'&&s.earned>0?'+':key==='lost'&&s.lost>0?'−':'')+fmt(s[key]);
 $('net').classList.add(s.net<0?'bad':'good');$('best').textContent=fmt(s.best_score);
 $('ratio').textContent=fmt(s.winRatio)+'%';$('ranked').textContent=fmt(s.ranked)+' gier rankingowych';$('practice').textContent=fmt(s.practice)+' gier treningowych';$('winBar').style.width=s.winRatio+'%';$('matches').textContent=fmt(s.matches)+' meczów';
 const dest=$('historyRows');dest.replaceChildren();$('emptyHistory').hidden=!!rows.length;
 const labels={win:['WYGRANA','good'],loss:['PRZEGRANA','bad'],draw:['REMIS',''],practice:['TRENING','']};
 for(const r of rows){
  const row=el('div','matchrow');const lead=el('div');const lbl=labels[r.outcome]||['MECZ',''];lead.append(el('strong','pill '+lbl[1],lbl[0]),el('span','date',new Date(r.completed_at).toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short'})));
  const pack=el('div');pack.append(el('strong','',r.board_label),el('span','date',r.player_count+' graczy'));
  const score=el('div');score.append(el('strong',r.final_score<0?'bad':'good',fmt(r.final_score)+' pkt'),el('span','date','Wynik końcowy'));
  const gains=el('div','matchstats');gains.append(el('strong','good','+'+fmt(r.earned)),el('strong','bad','−'+fmt(r.lost)));
  row.append(lead,pack,score,gains);dest.append(row);
 }
}
async function load(){try{const res=await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',cache:'no-store'});const d=await res.json();if(!res.ok)throw Error(d.error||'Błąd serwera');render(d)}catch(e){$('loading').textContent='Nie można wczytać profilu. Spróbuj odświeżyć stronę.';const b=el('button','ghost','Odśwież');b.onclick=()=>location.reload();$('loading').append(b)}}
load();
