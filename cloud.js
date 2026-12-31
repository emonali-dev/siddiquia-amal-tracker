// অনলাইন কপি, লগইন ছাড়া। গণনা আগে ফোনে জমা হয়, তারপর নিজে থেকেই অনলাইনে যায়; তাই ইন্টারনেট ছাড়াও অ্যাপ চলে।
// প্রতিটি ফোন শুধু নিজের গণনা (data.logs) পাঠায়; একই কোডের অন্য ফোনের যোগফল data.remote-এ আসে।
// publishable key প্রকাশ্য হওয়ার জন্যই; হিসাবের চাবি হলো data.code (supabase/amal_sync.sql)।
const API='https://ketzuhfolwhofrnliirf.supabase.co/rest/v1/rpc/amal_sync',API_KEY='sb_publishable_APFwXGPzKjDbIkfa-UbVgw_gL22Zczo';
const FIELDS=['name','description','target','daily','startDate','endDate','createdAt'];
const $=id=>document.getElementById(id);
let syncState='',syncing=false,syncTimer;

const showCode=c=>c.match(/.{4}/g).join('-');
// প্রথম গণনার আগে অনলাইনে কিছু পাঠানো হয় না
const started=()=>!!data.seen||data.logs.length>0;
function setSync(state){syncState=state;
  $('syncBtn').textContent={busy:'☁ সংরক্ষণ হচ্ছে…',ok:'☁ সংরক্ষিত',offline:'অফলাইন',error:'☁ সংরক্ষণ বাকি'}[state]||'☁ অনলাইন কপি';
  $('syncText').textContent={busy:'অনলাইনে সংরক্ষণ হচ্ছে…',ok:'সব হিসাব অনলাইনে সংরক্ষিত আছে।',offline:'এখন ইন্টারনেট নেই। গণনা ফোনে জমা হচ্ছে, সংযোগ এলে নিজে থেকেই অনলাইনে উঠবে।',error:'এখনো অনলাইনে ওঠেনি। হিসাব ফোনে আছে, একটু পর নিজে থেকেই আবার চেষ্টা হবে।'}[state]||'গণনা শুরু করলেই হিসাব নিজে থেকে অনলাইনে জমা হবে। আলাদা কিছু করতে হবে না।';
  $('myCode').textContent=showCode(data.code);
  $('storeNote').textContent=data.codeKept?'আপনার হিসাব এই ফোনে ও অনলাইনে নিজে থেকেই সংরক্ষিত হয়।':'আপনার হিসাব নিজে থেকেই অনলাইনে সংরক্ষিত হয়। ফোন বদলালে ফেরত পেতে "অনলাইন কপি" থেকে আপনার কোডটি একবার রেখে দিন।';
}
const hasDirty=()=>data.amals.some(a=>a.d)||data.logs.some(l=>l.d)||(data.gone||[]).length>0;
const docOf=a=>Object.fromEntries(FIELDS.map(k=>[k,typeof a[k]==='string'?a[k].slice(0,k==='description'?2000:200):a[k]]).filter(([,v])=>v!==undefined));
async function rpc(code,create,device,items,logs,seen){
  const r=await fetch(API,{method:'POST',headers:{apikey:API_KEY,'content-type':'application/json'},body:JSON.stringify({p_code:code,p_create:create,p_device:device,p_items:items,p_logs:logs,p_seen:seen||null})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.message||'HTTP '+r.status);return j}
// সার্ভারের অবস্থা ফোনে বসানো; ফোনের যে বদল এখনো ওঠেনি সেটা অক্ষত থাকে
function applyServer(res){
  data.seen=res.seen;if(!res.items)return;
  data.dead=res.items.filter(i=>i.deleted).map(i=>i.id);
  for(const it of res.items){
    if(it.deleted){data.amals=data.amals.filter(a=>a.id!==it.id);data.logs=data.logs.filter(l=>l.id!==it.id);continue}
    if((data.gone||[]).some(g=>g.id===it.id))continue;
    const a=data.amals.find(x=>x.id===it.id);
    if(!a)data.amals.push({id:it.id,...it.doc});else if(!a.d)Object.assign(a,it.doc);
  }
  const live=new Set(data.amals.map(a=>a.id));
  data.remote=res.logs.filter(l=>live.has(l[0])).map(([id,date,count])=>({id,date,count:Number(count)}));
}
async function sync(){
  clearTimeout(syncTimer);
  if(syncing||!started())return;
  if(!navigator.onLine)return setSync('offline');
  syncing=true;const code=data.code;let more=false;setSync('busy');
  try{
    const items=data.amals.filter(a=>a.d).slice(0,500),gone=(data.gone||[]).slice(0,500),logs=data.logs.filter(l=>l.d).slice(0,2000);
    const sentItems=items.map(a=>[a.id,a.at]),sentGone=gone.map(g=>g.id),sentLogs=logs.map(l=>[l.id,l.date,l.count]);
    // যে আমল এখনো পাঠানো হয়নি তার গণনা আগে পাঠালে সার্ভার বাদ দিত
    const waiting=new Set(data.amals.filter(a=>a.d).slice(500).map(a=>a.id)),okLogs=sentLogs.filter(l=>!waiting.has(l[0]));
    const res=await rpc(code,true,data.device,[...items.map(a=>({id:a.id,doc:docOf(a),edited_at:a.at})),...gone.map(g=>({id:g.id,deleted:true}))],okLogs,data.seen);
    if(data.code!==code)return;
    for(const [id,at] of sentItems){const a=data.amals.find(x=>x.id===id);if(a&&a.at===at)delete a.d}
    data.gone=(data.gone||[]).filter(g=>!sentGone.includes(g.id));
    const own=new Map(data.logs.map(l=>[l.id+'|'+l.date,l]));
    for(const [id,date,count] of okLogs){const l=own.get(id+'|'+date);if(l&&l.count===count)delete l.d}
    applyServer(res);persist();render();more=hasDirty();setSync(more?'busy':'ok');
  }catch(e){console.warn('amal sync',e);if(data.code===code)setSync(navigator.onLine?'error':'offline')}
  finally{syncing=false;if(more)syncSoon(500)}
}
function syncSoon(ms=2500){clearTimeout(syncTimer);syncTimer=setTimeout(sync,ms)}

// এই ফোনে জমা হিসাব কোডের হিসাবের সঙ্গে মেলানো
function absorb(anon,serverItems){
  const known=new Set(data.amals.map(a=>a.id)),dead=new Set(serverItems.filter(i=>i.deleted).map(i=>i.id)),now=new Date().toISOString();
  const defaults=new Set(DEFAULTS.map(d=>d[0])),wasEmpty=!serverItems.length&&!data.amals.length;
  for(const a of anon.amals){
    const logs=anon.logs.filter(l=>l.id===a.id&&l.count);
    if(!wasEmpty&&!logs.length&&defaults.has(a.name)&&!a.target&&!a.daily&&!a.description)continue;
    let id=a.id;const copy=known.has(id); // একই id মানে একই হিসাবের ব্যাকআপ: যোগ না করে বড়টা রাখা হয়
    if(!copy){const same=data.amals.find(x=>norm(x.name)===norm(a.name));
      if(same)id=same.id;else{if(dead.has(id))id=uid();data.amals.push({...a,id,at:now,d:1})}}
    for(const l of logs){
      let own=data.logs.find(x=>x.id===id&&x.date===l.date);if(!own){own={id,date:l.date,count:0};data.logs.push(own)}
      const other=data.remote.filter(x=>x.id===id&&x.date===l.date).reduce((s,x)=>s+x.count,0);
      own.count=copy?Math.max(own.count,l.count-other):own.count+l.count;own.d=1;
    }
  }
}
async function linkCode(code){
  const device=newCode(),res=await rpc(code,false,device,[],[],null),before=backupData();
  data={v:2,amals:[],logs:[],remote:[],gone:[],seeded:true,code,device,codeKept:true};
  applyServer(res);absorb(before,res.items);persist();render();return sync();
}
// হাতে লেখা কোডের সাধারণ ভুল শুধরে নেওয়া: O→0, I/L→1, বাংলা অঙ্ক
const cleanCode=t=>t.toUpperCase().replace(/[০-৯]/g,c=>'০১২৩৪৫৬৭৮৯'.indexOf(c)).replace(/O/g,'0').replace(/[IL]/g,'1').replace(/[^0-9A-Z]/g,'');
$('codeForm').addEventListener('submit',async e=>{e.preventDefault();
  const code=cleanCode($('codeInput').value),msg=t=>$('linkMsg').textContent=t,btn=$('codeForm').querySelector('button');
  if(code===data.code)return msg('এই ফোনে এই কোডই চলছে।');
  if(!/^[0-9A-HJKMNP-TV-Z]{16}$/.test(code))return msg('কোডটি ১৬ অক্ষরের। আবার মিলিয়ে লিখুন।');
  if(data.logs.some(l=>l.count)&&!confirm('এই ফোনে এখন যে হিসাব আছে সেটাও ওই কোডের হিসাবের সঙ্গে যোগ হবে। চালিয়ে যাবেন?'))return;
  btn.disabled=true;msg('একটু অপেক্ষা করুন…');
  try{await linkCode(code);$('codeInput').value='';msg('আলহামদুলিল্লাহ, হিসাব ফিরে এসেছে।')}
  catch(err){console.warn('amal code',err);msg(/AMAL_UNKNOWN_CODE/.test(err.message)?'এই কোডে কোনো হিসাব পাওয়া যায়নি। আবার মিলিয়ে দেখুন।':'এখন আনা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন। এই ফোনের হিসাব ঠিক আছে।')}
  finally{btn.disabled=false}
});
$('saveCode').addEventListener('click',async()=>{
  const text='আমল ট্র্যাকারের কোড: '+showCode(data.code);
  try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);$('codeMsg').textContent='কপি হয়েছে। এখন নোট বা মেসেজে পেস্ট করে রাখুন।'}
    data.codeKept=true;persist();setSync(syncState)}
  catch(e){if(e.name!=='AbortError')$('codeMsg').textContent='কপি হয়নি। কোডটি চেপে ধরে কপি করুন বা লিখে রাখুন।'}
});
window.addEventListener('online',sync);window.addEventListener('offline',()=>started()&&setSync('offline'));
document.addEventListener('visibilitychange',()=>{if(document.hidden?hasDirty():true)sync()});
setInterval(()=>{if(!document.hidden)sync()},60000);
setSync('');sync();
