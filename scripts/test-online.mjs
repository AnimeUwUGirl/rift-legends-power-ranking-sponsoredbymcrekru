import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import worker from '../dist/server/index.js';
const db=new DatabaseSync(':memory:');
db.exec(await readFile('drizzle/0000_rooms.sql','utf8'));
db.exec(await readFile('drizzle/0001_career_matches.sql','utf8'));
const env = { DB: {
  prepare(sql) {
    return { bind(...args) {
      const stmt=db.prepare(sql);
      return {
        async first(){await Promise.resolve();return stmt.get(...args)||null},
        async all(){return {results:stmt.all(...args)}},
        runSync(){const r=stmt.run(...args);return {meta:{changes:Number(r.changes)}}},
        async run(){await Promise.resolve();const r=stmt.run(...args);return {meta:{changes:Number(r.changes)}}}
      };
    }};
  },
  async batch(statements){db.exec('BEGIN');try{const results=statements.map(s=>s.runSync());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}
}};
async function api(path,body,token,account){const res=await worker.fetch(new Request('https://test.dev/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{'X-Game-Token':token}:{}),...(account?{'oai-authenticated-user-id':account}:{})},body:JSON.stringify(body)}),env);return {ok:res.ok,status:res.status,...await res.json()}}
const created=await api('create',{pack:'cursed',duration:30,double:false});assert.equal(created.ok,true);
const {code}=created.state,ht=created.token;
const x=await api('join',{code,name:'Alpha'},null,'account-alpha'),y=await api('join',{code,name:'Beta',guest:true},null,'account-beta'),z=await api('join',{code,name:'Gamma'},null,'account-gamma');
assert(x.ok&&y.ok&&z.ok);
assert.equal((await api('join',{code,name:'Alpha2'},null,'account-alpha')).ok,false);
assert.equal((await api('profile',{})).signedIn,false);
assert.equal((await api('profile',{},null,'account-gamma')).stats.matches,0);
let host=await api('state',{code},ht);assert.equal(host.state.players.length,3);assert.equal(JSON.stringify(host.state).includes(x.token),false);assert.equal(JSON.stringify(host.state).includes('account-alpha'),false);assert.equal(host.state.players[0].profile,true);assert.equal(host.state.players[1].profile,false);
const act=(token,action,extra={})=>api('action',{code,action,...extra},token);
assert.equal((await act(x.token,'start')).ok,false);
assert.equal((await act(ht,'start')).state.phase,'board');
assert.equal((await act(y.token,'choose',{cell:0})).ok,false);
let a=await act(ht,'choose',{cell:0});let round=a.state.active.round;assert.equal(a.state.active.open,false);
assert.equal((await api('state',{code},x.token)).state.active.answer,null);
assert.equal((await act(x.token,'buzz',{round,epoch:0})).ok,false);
let opened=await act(ht,'open');let epoch=opened.state.active.epoch;
assert.equal((await act(x.token,'buzz',{round,epoch})).ok,false);
await new Promise(r=>setTimeout(r,3050));
const [one,two]=await Promise.all([act(x.token,'buzz',{round,epoch}),act(y.token,'buzz',{round,epoch})]);assert.equal([one,two].filter(a=>a.ok).length,1);
let par=await api('state',{code},ht);const winner=par.state.active.winner;assert.equal(par.state.active.open,false);
assert.equal((await act(z.token,'buzz',{round,epoch})).ok,false);
assert.equal((await act(ht,'judge',{verdict:'wrong',round,winner})).ok,true);
const wrongToken=winner===x.state.you?x.token:y.token;
let again=await act(ht,'open');epoch=again.state.active.epoch;
await new Promise(r=>setTimeout(r,3050));
assert.equal((await act(wrongToken,'buzz',{round,epoch})).ok,false);
assert.equal((await act(z.token,'buzz',{round,epoch:epoch-1})).ok,false);
assert.equal((await act(z.token,'buzz',{round,epoch})).ok,true);
const third=z.state.you;
a=await act(ht,'judge',{verdict:'correct',round,winner:third});
assert.equal(a.state.chooser,third);assert.equal(a.state.players.find(p=>p.id===third).score,100);assert.equal(a.state.players.find(p=>p.id===winner).score,-100);
assert.equal((await api('state',{code},z.token)).state.active.answer,'Death Note');
assert.equal((await act(ht,'next')).state.used.length,1);
assert.equal((await act(x.token,'choose',{cell:1})).ok,false);
assert.equal((await act(z.token,'choose',{cell:1})).ok,true);
assert.equal((await act(ht,'reveal')).state.active.revealed,true);
assert.equal((await act(ht,'next')).state.used.length,2);
assert.equal((await act(ht,'final')).state.phase,'final-wager');
assert.equal((await act(z.token,'wager',{stake:50})).ok,true);
assert.equal((await act(z.token,'wager',{stake:999})).ok,false);
assert.equal((await act(ht,'final-open')).state.phase,'final-question');
assert.equal((await act(ht,'final-reveal')).state.phase,'final-answer');
for(const p of [x,y,z])a=await act(ht,'final-judge',{player:p.state.you,verdict:'correct'});
assert.equal(a.state.phase,'finished');assert.equal(a.state.players.find(p=>p.id===third).score,150);
assert.equal((await act(ht,'choose',{cell:2})).ok,false);
const g=await api('profile',{},null,'account-gamma');assert.equal(g.stats.wins,1);assert.equal(g.stats.earned,150);assert.equal(g.stats.lost,0);assert.equal(g.stats.net,150);assert.equal(g.stats.winRatio,100);assert.equal(g.recent[0].outcome,'win');
const alpha=await api('profile',{},null,'account-alpha');assert.equal(alpha.stats.losses,1);assert.equal(alpha.stats.matches,1);assert.equal(alpha.stats.earned,0);
const bet=await api('profile',{},null,'account-beta');assert.equal(bet.stats.matches,0); // guest selection respected
assert.equal((await api('profile',{account_id:'account-gamma'},null,'account-other')).stats.matches,0);
assert.equal((await act(ht,'final-judge',{player:third,verdict:'correct'})).ok,false);
assert.equal((await api('profile',{},null,'account-gamma')).stats.matches,1);
const careerPage=await worker.fetch(new Request('https://test.dev/profile'),env);assert.equal(careerPage.status,200);assert((await careerPage.text()).includes('Bilans kariery'));

const page=await worker.fetch(new Request('https://test.dev/online'),env);assert.equal(page.status,200);assert((await page.text()).includes('Dołącz do gry'));
console.log('PASS: lobby, roles, concurrent buzzer race, epoch and stale requests, wrong-answer retry, next-question ownership, final wager profile isolation, one-time career persistence, guest modes and static entry.');
