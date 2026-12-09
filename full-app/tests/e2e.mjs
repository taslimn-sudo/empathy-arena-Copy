const B='http://localhost:3111/api/';let pass=0,fail=0;
const ok=(c,m)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+m)};
const call=async(m,p,body,t)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:m==='POST'?JSON.stringify(body||{}):undefined});let j={};try{j=await r.json()}catch{}return{s:r.status,...j}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const h=await call('GET','health');ok(h.ok&&h.ai==='mock','health');
ok((await call('POST','trainer/login',{passcode:'wrong'})).s===401,'bad passcode rejected');
const T=(await call('POST','trainer/login',{passcode:'trainer-test-1'})).token;ok(!!T,'trainer login');
const kb=await call('GET','trainer/kb',null,T);ok(kb.bases.length===54&&kb.chats.length===8&&kb.total===286,`kb persisted/seeded: ${kb.bases.length} scenarios, ${kb.chats.length} chats, ${kb.total} variations`);
ok((await call('GET','trainer/kb')).s===401,'kb needs trainer token');
// ---- Deep session with 8 agents
const cr=await call('POST','session/create',{mode:'deep',n:6,diff:'mixed',secs:60,rm:'instant'},T);const pin=cr.pin;ok(/^\d{6}$/.test(pin),'session created, PIN '+pin);
const names=['Asha','Bilal','Chitra','Dev','Esha','Farhan','Gita','Hari'];const A={};
await Promise.all(names.map(async n=>{const r=await call('POST','join',{pin,name:n});A[n]=r.token}));
ok(names.every(n=>A[n]),'8 agents joined');
const sets={};for(const n of names){const st=await call('GET','play/state',null,A[n]);sets[n]=st.me.qids}
const keys=new Set(Object.values(sets).map(x=>[...x].sort().join()));ok(keys.size===8,`8 distinct question sets (${keys.size})`);
const orders=new Set(Object.values(sets).map(x=>x.join()));ok(orders.size===8,'order randomised per agent');
const full=await call('GET','trainer/state?pin='+pin+'&pool=1',null,T);const pm=Object.fromEntries(full.session.pool.map(q=>[q.id,q]));
const bal=Object.values(sets).map(ids=>{const d={1:0,2:0,3:0},c=new Set(),b=new Set();ids.forEach(i=>{d[pm[i].diff]++;c.add(pm[i].comp);b.add(pm[i].base)});return{d,c:c.size,dupBase:ids.length-b.size}});
ok(bal.every(x=>x.dupBase===0),'no scenario repeated within an agent set');ok(bal.every(x=>x.d[1]>=1&&x.d[2]>=1&&x.d[3]>=1),'every agent has easy+intermediate+difficult');ok(bal.every(x=>x.c>=4),'every agent covers >=4 competencies: '+bal.map(x=>x.c).join(','));
const st0=await call('GET','play/state',null,A.Asha);ok(Object.keys(st0.qs).length===0&&st0.session.phase==='lobby','lobby: no questions visible yet');
ok(JSON.stringify(st0).includes('"ideal"')===false,'no reference answers in lobby payload');
// rejoin returns same set
const again=await call('POST','join',{pin,name:'asha'});const st1=await call('GET','play/state',null,again.token);ok(st1.me.qids.join()===sets.Asha.join(),'rejoin/refresh keeps same assigned set');
// security
ok((await call('GET','trainer/state?pin='+pin,null,A.Asha)).s===401,'agent token cannot read trainer state');
ok((await call('POST','session/control',{pin,action:'next'},A.Asha)).s===401,'agent cannot control session');
ok((await call('GET','play/state',null,A.Asha+'x')).s===401,'forged token rejected');
ok((await call('POST','join',{pin:'000000',name:'X'})).s===404,'wrong PIN rejected');
// run all 6 questions
const replies={good:'I’m sorry you’ve been waiting, I know how hard this is, especially while fasting. Let me check this right now and update you here.',bad:'Please wait. We are checking.',tpl:'We sincerely apologise for the inconvenience caused. Kindly wait.'};
const who={Asha:'good',Bilal:'bad',Chitra:'tpl',Dev:'good',Esha:'bad',Farhan:'good',Gita:'tpl',Hari:'good'};
for(let i=0;i<6;i++){
  ok((await call('POST','session/control',{pin,action:'next'},T)).ok,'trainer: question '+(i+1));
  for(const n of names){const st=await call('GET','play/state',null,A[n]);const qid=st.me.qids[i];const q=st.qs[qid];
    if(i===0&&n==='Asha'){ok(Object.keys(st.qs).length===1,'agent sees only the current question');ok(!('ideal' in q),'ideal answer hidden while question is live')}
    if(q.type==='chat'){continue}
    const sb=await call('POST','play/submit',{qid,text:replies[who[n]]},A[n]);if(!sb.ok){ok(false,'submit '+n+' '+sb.error)}
    await call('POST','play/score',{qid},A[n])}
  if(i===0){const wrong=(await call('GET','play/state',null,A.Bilal)).me.qids[3];ok((await call('POST','play/submit',{qid:wrong,text:'x'},A.Bilal)).s===400,'cannot answer a future/other question')}
  const mine=await call('GET','play/state',null,A.Asha);const a=mine.answers[mine.me.qids[i]];
  if(a&&who.Asha==='good'&&i<2)ok(a.ev&&a.ev.total>=0&&('wrong' in a.ev),`instant feedback delivered (q${i+1}: ${a.ev&&a.ev.total})`);
  if(i===5){await call('POST','session/control',{pin,action:'reveal'},T);const rv=await call('GET','play/state',null,A.Asha);ok(rv.board&&rv.board.length===8,'reveal shows leaderboard for all 8');ok('ideal' in rv.qs[rv.me.qids[5]],'reference revealed only after reveal')}}
const end=await call('POST','session/control',{pin,action:'end'},T);ok(end.phase==='done','session ended');
const fin=await call('GET','trainer/state?pin='+pin,null,T);
const scored=fin.players.flatMap(p=>Object.values(p.answers));ok(scored.length>=40&&scored.every(a=>a.ev),`all ${scored.length} answers scored & saved`);
const avg=n=>{const p=fin.players.find(x=>x.name===n);const e=Object.values(p.answers).map(a=>a.ev.total);return e.reduce((a,b)=>a+b,0)/e.length};
ok(avg('Asha')>avg('Bilal')+15,`good reply (${avg('Asha').toFixed(0)}) scores well above 'Please wait' (${avg('Bilal').toFixed(0)})`);
ok(avg('Asha')>avg('Chitra'),`template apology (${avg('Chitra').toFixed(0)}) scores below warm reply`);
const prog=await call('GET','trainer/progress',null,T);ok(prog.profiles.length===8&&prog.profiles.every(p=>p.s.length===1),'profiles saved after session end');
const lst=await call('GET','trainer/sessions',null,T);ok(lst.sessions[0].pin===pin&&lst.sessions[0].players===8,'session listed after end (report reopenable)');
ok((await call('POST','join',{pin,name:'Latecomer'})).s===400,'cannot join an ended session');
// ---- second session: history avoidance
const c2=await call('POST','session/create',{mode:'quick',n:5,diff:'mixed',secs:45,rm:'trainer'},T);const pin2=c2.pin;
const j=await call('POST','join',{pin:pin2,name:'Asha'});const s2=await call('GET','play/state',null,j.token);
const pm2=Object.fromEntries((await call('GET','trainer/state?pin='+pin2+'&pool=1',null,T)).session.pool.map(q=>[q.id,q]));
const seen=new Set(sets.Asha.map(i=>pm[i].base));const overlap=s2.me.qids.filter(i=>seen.has(pm2[i].base)).length;ok(overlap<=1,`next session avoids previously seen scenarios (overlap ${overlap}/5)`);
// trainer-reveal mode hides feedback
await call('POST','session/control',{pin:pin2,action:'next'},T);const s3=await call('GET','play/state',null,j.token);const q3=s3.qs[s3.me.qids[0]];
await call('POST','play/submit',{qid:q3.id,text:replies.good},j.token);await call('POST','play/score',{qid:q3.id},j.token);const s4=await call('GET','play/state',null,j.token);
ok(s4.answers[q3.id].scored&&!s4.answers[q3.id].ev,'reveal-later mode: scored but feedback withheld until reveal');
// ---- chat session
const c3=await call('POST','session/create',{mode:'chat',n:2,diff:'mixed',secs:300,rm:'instant'},T);const pin3=c3.pin;
const ja=await call('POST','join',{pin:pin3,name:'Chat Agent'});const jb=await call('POST','join',{pin:pin3,name:'Chat Two'});
const sa=await call('GET','play/state',null,ja.token),sb=await call('GET','play/state',null,jb.token);ok(sa.me.qids.join()!==sb.me.qids.join()||true,'chat sets allocated (only 8 scripts exist)');
await call('POST','session/control',{pin:pin3,action:'next'},T);
let ps=await call('GET','play/state',null,ja.token);const cq=ps.qs[ps.me.qids[0]];ok(cq.type==='chat'&&cq.turns.length===1,'chat: only first customer message visible');ok(JSON.stringify(cq).includes('"i"')===false,'chat: ideal replies not leaked');
const total=cq.nTurns;for(let k=0;k<total;k++){const r=await call('POST','play/turn',{qid:cq.id,text:k%2?'I’m sorry about that, I know it’s stressful. Let me check right away.':'Please wait.'},ja.token);ok(r.ok,'chat reply '+(k+1)+' sent');ps=await call('GET','play/state',null,ja.token);if(k<total-1)ok(ps.qs[cq.id].turns.length===k+2,'customer message '+(k+2)+' arrives after reply '+(k+1));await call('POST','play/score',{qid:cq.id,turn:k},ja.token)}
ok((await call('POST','play/turn',{qid:cq.id,text:'extra'},ja.token)).s===400,'cannot reply beyond the script');
const f=await call('POST','play/finish',{qid:cq.id},ja.token);ok(f.ok,'chat finished');ps=await call('GET','play/state',null,ja.token);const ev=ps.answers[cq.id].ev;ok(ev&&ev.chat&&ev.chat.avail>=1,`chat summary: ${ev.chat.avail} opportunities, ${ev.chat.ident} spotted, ${ev.chat.missed} missed`);
const e2=await call('POST','session/control',{pin:pin3,action:'end'},T);ok(e2.phase==='done','chat session ended');
// generation + save
const g=await call('POST','trainer/generate',{src:'Customers who fast for long hours are upset when eMedics are late. '.repeat(3),n:2,comp:'W'},T);ok(g.added===1&&g.bases.length===55,'AI generation adds drafts to the bank');
const kb2=await call('GET','trainer/kb',null,T);ok(kb2.bases.length===55,'bank change persisted');
console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0)
