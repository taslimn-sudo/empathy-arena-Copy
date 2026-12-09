import seed from '../data/seed.json';
const KB=seed.kb;
const COMP={W:"Waiting & delays",U:"Unavailable services & limits",S:"Sample & collection issues",H:"Health worry & personal situations",B:"Billing & admin",E:"Escalation & trust"};
const TYPE={write:"Write the reply",opp:"Spot the opportunity",emotion:"Read the emotion",missing:"What’s missing?",improve:"Improve the reply",multi:"Every opportunity",chat:"Live chat"};
const MODES={quick:{n:"Quick Empathy Challenge",ty:["write","opp","emotion"],q:5,secs:45},deep:{n:"Deep Empathy Assessment",ty:["write","missing","improve","multi","emotion","opp"],q:6,secs:120},chat:{n:"Live Chat Simulation",ty:["chat"],q:2,secs:300}};
const TAGS=["No acknowledgement","Missing or misdirected apology","Unnecessary apology","Robotic or template tone","No empathy for the situation","No clear next step","Too long or wordy","Invented promise","Missed the unspoken emotion","Did not spot the empathy opportunity"];
const P=[["ack",25],["apol",20],["emp",25],["next",20],["nat",10]],AN=["opp","emotion","missing","multi"];
const LS=["Acknowledgement","Apology","Empathy","Next step","Natural & concise"],LA=["Concern spotted","Apology judgement","Emotion recognised","Right response","Clarity"],labs=q=>AN.includes(q.type)?LA:LS;
const NAMES=["Meera","Arjun","Kavya","Rohit","Sneha","Imran","Divya","Karthik","Anita","Vikram","Farah","Suresh","Pooja","Nikhil","Lakshmi","Rahul","Sana","Manoj","Deepa","Aditya"];
const ROBO={Apology:["We apologise for the inconvenience caused. Kindly wait.","Your request has been noted. Please wait while we check."],Empathy:["Your request has been processed. Please share your order ID.","Noted. It will be done."],Both:["Please wait. We are checking.","We sincerely apologise for the inconvenience caused. Kindly co-operate."],Acknowledge:["Please share your order ID.","Kindly wait while we look into it."]};
const PRIN=`1. Name the customer's actual concern before handling the request.
2. Apologise only for something that went wrong on our side or for bad news we deliver. For the customer's own circumstances (illness, a missed slot) show care, do not apologise as if we caused it.
3. Recognise unspoken inconvenience: fasting, leave taken from work, elderly or ill family, repeated chasing, money worries.
4. A next step must be something the agent can do now ("let me check…"). Never promise timings, refunds, slots or outcomes that are not in the context.
5. Short, warm, human. Stock phrases ("We sincerely apologise for the inconvenience caused", "We value your patience") are penalised: about 57% of ${KB.rows} audited chats had template phrasing, about 7% had an invented promise.
6. One sincere apology beats repeated ones. A neutral or positive message needs no apology.`;
const hs=s=>{let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))|0;return Math.abs(h)},shuf=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const cname=(u,id)=>NAMES[hs(u+id)%NAMES.length],ini=n=>esc((n||"?").trim().slice(0,2).toUpperCase());
const esc=s=>String(s??'');
const mkB=b=>({id:b[0],topic:b[1],comp:b[2],ctx:b[3],msg:b[4],need:b[5],why:b[6],mist:b[7],ideal:b[8],src:b[9],st:"approved"});
const mkC=c=>({id:c[0],topic:c[1],comp:c[2],ctx:c[3],turns:c[4].map(t=>({c:t[0],o:t[1],n:t[2],i:t[3]})),src:"authored",st:"approved"});
/* ---------- question derivation (all variations come from stored scenarios) ---------- */
const dfc=n=>n==="Both"?3:n==="Apology"||n==="Empathy"?2:1;
function derive(B,C,types){const out=[];
 B.filter(b=>b.st==="approved"&&b.msg).forEach(b=>{const d=dfc(b.need),ap=b.need==="Apology"||b.need==="Both",ro=ROBO[b.need]||ROBO.Both,r=ro[hs(b.id)%ro.length],base={base:b.id,comp:b.comp||"E",topic:b.topic,ctx:b.ctx||"",msg:b.msg,need:b.need,apology:ap,why:b.why||"",mist:b.mist||"",ideal:b.ideal};
  const add=(t,df,x)=>types.includes(t)&&out.push({...base,id:b.id+":"+t,type:t,diff:Math.max(1,Math.min(3,df)),...x});
  add("write",d,{task:"Write your reply to the customer."});
  add("opp",d-1,{task:"Where does this message need empathy or an apology? Name the emotion and the real concern, and say whether an apology is needed."});
  add("emotion",d-1,{task:"What is the customer feeling, and what is their real concern? One or two sentences."});
  add("missing",d,{agentReply:r,task:"Another agent sent this reply to the customer. What is missing?"});
  add("improve",d+1,{agentReply:r,task:"Rewrite this reply so it sounds warm, human and specific."})});
 C.filter(c=>c.st==="approved"&&c.turns&&c.turns.length).forEach(c=>{const base={base:c.id,comp:c.comp||"E",topic:c.topic,ctx:c.ctx||"",turns:c.turns,need:"Both",apology:true,why:"",ideal:"",msg:c.turns.map((t,i)=>(i+1)+". "+t.c).join("\n")};
  if(types.includes("chat"))out.push({...base,id:c.id+":chat",type:"chat",diff:3,task:"Reply to each customer message as it arrives."});
  if(types.includes("multi"))out.push({...base,id:c.id+":multi",type:"multi",diff:3,task:"Read this whole conversation. At which messages should an agent show empathy or apologise, and what should they acknowledge each time?",notes:c.turns.map((t,i)=>t.o?`Message ${i+1} (${t.o}): ${t.n}`:`Message ${i+1}: no opportunity`).join("; "),ideal:c.turns.map(t=>t.i).join(" | "),need:"Both"})});
 return out}

/* ---------- allocation: unique, balanced, history-aware ---------- */
function weak(pr){const a={};((pr&&pr.s)||[]).forEach(s=>Object.entries(s.c||{}).forEach(([k,v])=>{a[k]=a[k]||[0,0];a[k][0]+=v[0];a[k][1]+=v[1]}));return Object.entries(a).filter(([,v])=>v[1]).map(([k,v])=>[k,v[0]/v[1]]).sort((x,y)=>x[1]-y[1]).filter(x=>x[1]<70).map(x=>x[0])}
function alloc(s,pr,others){const pool=s.pool,n=Math.min(s.n,pool.length),h=(pr&&pr.h)||{q:{},b:{}},lb=new Set((pr&&pr.lb)||[]),wk=weak(pr),tg={easy:[.5,.4],mixed:[.34,.33],hard:[.1,.4]}[s.diff||"mixed"],n1=Math.round(n*tg[0]),n2=Math.round(n*tg[1]);
 const keys=new Set(others.map(o=>[...o].sort().join()));let best=null;
 for(let t=0;t<8;t++){const ds=shuf(Array.from({length:n},(_,i)=>i<n1?1:i<n1+n2?2:3)),cs=shuf(Object.keys(COMP)),cl=shuf(Array.from({length:n},(_,i)=>i<Math.min(2,wk.length)?wk[i]:cs[i%cs.length])),used=new Set(),ids=[];
  for(let i=0;i<n;i++){const sc=q=>(used.has(q.base)?99:0)+(h.q[q.id]?3:0)+(h.b[q.base]?2:0)+(lb.has(q.base)?4:0)+others.filter(o=>o.includes(q.id)).length*.7+Math.random()*1.5+(q.comp===cl[i]?0:2)+(q.diff===ds[i]?0:1.2);
   const q=pool.filter(x=>!ids.includes(x.id)).map(x=>[sc(x),x]).sort((a,b)=>a[0]-b[0])[0][1];used.add(q.base);ids.push(q.id)}
  best=shuf(ids);if(!keys.has([...ids].sort().join()))break}
 return best}


export {COMP,TYPE,MODES,TAGS,P,AN,LS,LA,labs,NAMES,ROBO,PRIN,KB,hs,shuf,cname,mkB,mkC,derive,weak,alloc,dfc};
