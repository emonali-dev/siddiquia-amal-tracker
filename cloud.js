// অ্যাকাউন্ট ও অনলাইনে সংরক্ষণ। গণনা আগে ফোনে জমা হয়, তারপর অ্যাকাউন্টে যায়; তাই ইন্টারনেট ছাড়াও অ্যাপ চলে।
// প্রতিটি ডিভাইস শুধু নিজের গণনা (data.logs) পাঠায়; অন্য ডিভাইসের যোগফল data.remote-এ আসে।
// publishable key প্রকাশ্য হওয়ার জন্যই; হিসাব সুরক্ষিত থাকে ডাটাবেসের amal_sync() দিয়ে (supabase/amal_sync.sql)।
const db=window.supabase?supabase.createClient('https://ketzuhfolwhofrnliirf.supabase.co','sb_publishable_APFwXGPzKjDbIkfa-UbVgw_gL22Zczo',{auth:{storageKey:'siddiquia-amal-auth',detectSessionInUrl:false}}):null;
const FIELDS=['name','description','target','daily','startDate','endDate','createdAt'];
const $=id=>document.getElementById(id);
let syncState='',syncing=false,syncTimer;

function setSync(state){syncState=state;
  $('syncBtn').textContent=!data.user?'লগইন':{busy:'☁ সংরক্ষণ হচ্ছে…',ok:'☁ সংরক্ষিত',offline:'অফলাইন',error:'☁ সংরক্ষণ বাকি',login:'আবার লগইন করুন'}[state]||'☁';
  $('syncText').textContent={busy:'অনলাইনে সংরক্ষণ হচ্ছে…',ok:'সব হিসাব অনলাইনে সংরক্ষিত আছে।',offline:'এখন ইন্টারনেট নেই। গণনা ফোনে জমা হচ্ছে, সংযোগ এলে নিজে থেকেই অ্যাকাউন্টে উঠবে।',error:'এখনো অনলাইনে ওঠেনি। হিসাব ফোনে আছে, একটু পর নিজে থেকেই আবার চেষ্টা হবে।',login:'লগইনের মেয়াদ শেষ। হিসাব ফোনে আছে; অনলাইনে তুলতে আবার লগইন করুন।'}[state]||'';
  $('signedIn').classList.toggle('hidden',!data.user);$('authForm').classList.toggle('hidden',!!data.user&&state!=='login');
  $('accEmail').textContent=data.email||'';
  $('storeNote').textContent=data.user?'আপনার হিসাব এই ফোনে ও আপনার অ্যাকাউন্টে সংরক্ষিত হচ্ছে।':'আপনার হিসাব এখন শুধু এই ফোনে আছে। ফোন হারালেও যেন হিসাব থাকে, সেজন্য উপরের "লগইন" থেকে অ্যাকাউন্ট খুলুন।';
}
const hasDirty=()=>data.amals.some(a=>a.d)||data.logs.some(l=>l.d)||(data.gone||[]).length>0;
const docOf=a=>Object.fromEntries(FIELDS.map(k=>[k,typeof a[k]==='string'?a[k].slice(0,k==='description'?2000:200):a[k]]).filter(([,v])=>v!==undefined));
async function rpc(device,items,logs,seen){const {data:res,error}=await db.rpc('amal_sync',{p_device:device,p_items:items,p_logs:logs,p_seen:seen||null});if(error)throw error;return res}
// সার্ভারের অবস্থা ফোনে বসানো; ফোনের যে বদল এখনো ওঠেনি সেটা অক্ষত থাকে
function applyServer(res){
  data.seen=res.seen;if(!res.items)return;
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
  if(!db||!data.user||syncing)return;
  if(!navigator.onLine)return setSync('offline');
  syncing=true;const uid=data.user;let more=false;setSync('busy');
  try{
    const {data:{session},error}=await db.auth.getSession();
    if(data.user!==uid)return;
    if(!session||session.user.id!==uid)return setSync(error&&error.name==='AuthRetryableFetchError'?'error':'login');
    const items=data.amals.filter(a=>a.d).slice(0,500),gone=(data.gone||[]).slice(0,500),logs=data.logs.filter(l=>l.d).slice(0,2000);
    const sentItems=items.map(a=>[a.id,a.at]),sentGone=gone.map(g=>g.id),sentLogs=logs.map(l=>[l.id,l.date,l.count]);
    // যে আমল এখনো পাঠানো হয়নি তার গণনা আগে পাঠালে সার্ভার বাদ দিত
    const waiting=new Set(data.amals.filter(a=>a.d).slice(500).map(a=>a.id)),okLogs=sentLogs.filter(l=>!waiting.has(l[0]));
    const res=await rpc(data.device,[...items.map(a=>({id:a.id,doc:docOf(a),edited_at:a.at})),...gone.map(g=>({id:g.id,deleted:true}))],okLogs,data.seen);
    if(data.user!==uid)return;
    for(const [id,at] of sentItems){const a=data.amals.find(x=>x.id===id);if(a&&a.at===at)delete a.d}
    data.gone=(data.gone||[]).filter(g=>!sentGone.includes(g.id));
    const own=new Map(data.logs.map(l=>[l.id+'|'+l.date,l]));
    for(const [id,date,count] of okLogs){const l=own.get(id+'|'+date);if(l&&l.count===count)delete l.d}
    applyServer(res);persist();render();more=hasDirty();setSync(more?'busy':'ok');
  }catch(e){console.warn('amal sync',e);if(data.user===uid)setSync(navigator.onLine?'error':'offline')}
  finally{syncing=false;if(more)syncSoon(500)}
}
function syncSoon(ms=2500){if(!data.user)return;clearTimeout(syncTimer);syncTimer=setTimeout(sync,ms)}

// লগইনের আগে ফোনে জমা হিসাব অ্যাকাউন্টের হিসাবের সঙ্গে মেলানো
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
async function linkAccount(user){
  if(data.user===user.id){data.email=user.email;persist();return sync()}
  let stash=null;try{stash=JSON.parse(localStorage.getItem(KEY+':'+user.id))}catch(e){}
  const base=stash||{v:2,amals:[],logs:[],remote:[],gone:[],seeded:true,device:uid()+uid()};
  const res=await rpc(base.device,[],[],null);
  const before=data;
  if(before.user)localStorage.setItem(KEY+':'+before.user,JSON.stringify(before)); // অন্য অ্যাকাউন্টের না-ওঠা হিসাব আলাদা রাখা
  data=Object.assign(base,{user:user.id,email:user.email});applyServer(res);
  if(!before.user)absorb(before,res.items);
  if(!res.items.length&&!data.amals.length){data.seeded=false;seed();data.amals.forEach(a=>{a.d=1;a.at=a.createdAt})}
  localStorage.removeItem(KEY+':'+user.id);
  persist();render();return sync();
}
function authError(e){const c=e.code||'',m=e.message||'';
  if(c==='invalid_credentials')return 'ইমেইল বা পাসওয়ার্ড ঠিক নয়।';
  if(c==='user_already_exists'||c==='email_exists')return 'এই ইমেইলে আগে থেকেই অ্যাকাউন্ট আছে। "লগইন" চাপুন।';
  if(c==='weak_password')return 'পাসওয়ার্ড আরও শক্ত দিন।';
  if(c==='email_address_invalid'||c==='validation_failed')return 'ইমেইলটি ঠিকভাবে লিখুন।';
  if(e.status===429)return 'অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার করুন।';
  if(e.name==='AuthRetryableFetchError'||/fetch/i.test(m))return 'ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না।';
  return 'সমস্যা হয়েছে: '+m}
function authMsg(t){$('authMsg').textContent=t}
async function submitAuth(signup){
  const email=$('email').value.trim().toLowerCase(),password=$('password').value;
  if(!db)return authMsg('পাতাটি পুরো লোড হয়নি। ইন্টারনেট চালু রেখে আবার খুলুন।');
  if(!$('authForm').reportValidity())return;
  if(signup&&password.length<8)return authMsg('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন।');
  const btns=$('authForm').querySelectorAll('button');btns.forEach(b=>b.disabled=true);authMsg('একটু অপেক্ষা করুন…');
  try{
    const {data:r,error}=signup?await db.auth.signUp({email,password}):await db.auth.signInWithPassword({email,password});
    if(error)return authMsg(authError(error));
    if(!r.session)return authMsg('আপনার ইমেইলে একটি লিংক গেছে। সেটি খুলে তারপর এখানে লগইন করুন।');
    await linkAccount(r.user);$('password').value='';authMsg('');
  }catch(e){console.warn('amal login',e);if(!data.user)await db.auth.signOut({scope:'local'}).catch(()=>{});authMsg('অ্যাকাউন্ট থেকে হিসাব আনা যায়নি। আপনার ফোনের হিসাব ঠিক আছে, আবার চেষ্টা করুন।')}
  finally{btns.forEach(b=>b.disabled=false)}
}
async function forgotPassword(){
  const email=$('email').value.trim().toLowerCase();if(!db||!email)return authMsg('আগে উপরে আপনার ইমেইল লিখুন।');
  const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:'https://hsdmj.com/portal.html'});
  authMsg(error?authError(error):'এই ইমেইলে অ্যাকাউন্ট থাকলে একটি লিংক যাবে (স্প্যাম ফোল্ডারও দেখুন)। লিংকটি hsdmj.com-এ খুলবে; সেখানে নতুন পাসওয়ার্ড দিয়ে এখানে ফিরে লগইন করুন।');
}
async function logout(){
  if(hasDirty())await sync();
  if(!confirm(hasDirty()?'সতর্কতা: কিছু হিসাব এখনো অনলাইনে ওঠেনি। এখন লগআউট করলে সেগুলো হারিয়ে যাবে। তবু লগআউট করবেন?':'লগআউট করলে এই ফোন থেকে হিসাব সরে যাবে, কিন্তু অ্যাকাউন্টে থাকবে। আবার লগইন করলেই ফিরে আসবে। লগআউট করবেন?'))return;
  await db.auth.signOut({scope:'local'}).catch(()=>{});
  data=fresh();seed();save();setSync('');
}
$('authForm').addEventListener('submit',e=>{e.preventDefault();submitAuth(false)});
$('signupBtn').addEventListener('click',()=>submitAuth(true));
$('forgotBtn').addEventListener('click',forgotPassword);
$('logoutBtn').addEventListener('click',logout);
window.addEventListener('online',sync);window.addEventListener('offline',()=>data.user&&setSync('offline'));
document.addEventListener('visibilitychange',()=>{if(document.hidden?hasDirty():true)sync()});
setInterval(()=>{if(!document.hidden)sync()},60000);
setSync('');sync();
