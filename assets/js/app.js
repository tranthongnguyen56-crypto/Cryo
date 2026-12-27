/*
 * Cyro app (cyro-app.html). Needs assets/js/auth.js loaded first.
 * Everything is stored in this browser, scoped to the signed-in account.
 */

// ── ACCOUNT & STORAGE ──
const USER = CyroAuth.currentUser();
const STORE = {
  capsules: CyroAuth.key('capsules'),
  streak:   CyroAuth.key('streak'),
  seen:     CyroAuth.key('seen_milestones'),
  feedback: 'cyro_feedback', // shared log for the team, not per account
};
function readJSON(key, fallback){
  try{ const v=localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch(e){ return fallback; }
}
function writeJSON(key, value){ localStorage.setItem(key, JSON.stringify(value)); }

// Before accounts existed, capsules were saved under shared keys. The first account
// to open the app on this device adopts them so nothing sealed earlier is lost.
function adoptLegacyData(){
  try{
    const legacy = readJSON('cyro_capsules', null);
    if(Array.isArray(legacy)){
      const mine = readJSON(STORE.capsules, []);
      const ids = new Set(mine.map(c=>c.id));
      writeJSON(STORE.capsules, mine.concat(legacy.filter(c=>!ids.has(c.id))));
      localStorage.removeItem('cyro_capsules');
    }
    const seen = readJSON('cyro_seen_milestones', null);
    if(seen){
      writeJSON(STORE.seen, Object.assign({}, seen, readJSON(STORE.seen, {})));
      localStorage.removeItem('cyro_seen_milestones');
    }
    localStorage.removeItem('cyro_streak'); // recomputed from capsules
  }catch(e){ /* storage full or blocked: leave the old data where it is */ }
}

function setupAccountMenu(){
  const btn=document.getElementById('acct-btn'), menu=document.getElementById('acct-menu');
  btn.textContent = CyroAuth.initials(USER);
  btn.title = 'Signed in as '+USER.email;
  document.getElementById('acct-name').textContent = USER.name;
  document.getElementById('acct-email').textContent = USER.email;
  const setOpen = open=>{ menu.hidden=!open; btn.setAttribute('aria-expanded',String(open)); };
  btn.addEventListener('click', e=>{ e.stopPropagation(); setOpen(menu.hidden); });
  document.addEventListener('click', e=>{ if(!menu.hidden && !menu.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', e=>{ if(e.key==='Escape' && !menu.hidden){ setOpen(false); btn.focus(); } });
  document.getElementById('greeting').textContent = 'Welcome, '+USER.name.split(' ')[0];
}

// ── STATE ──
let draft = {};
let currentCal = { year: new Date().getFullYear(), month: new Date().getMonth() };
let selectedDate = null;
let recipType = 'self';
let msgType = 'message';

// ── ROUTING ──
const STEP_LABELS = {
  's-write':'Step 1 of 4 — Write',
  's-recipient':'Step 2 of 4 — Recipient',
  's-date':'Step 3 of 4 — Date',
  's-review':'Step 4 of 4 — Review',
};
const PROGRESS = {'s-write':25,'s-recipient':50,'s-date':75,'s-review':100};

function go(id){
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0,0);
  document.getElementById('nav-step').textContent = STEP_LABELS[id]||'';
  document.getElementById('progress-fill').style.width = (PROGRESS[id]||0)+'%';
  if(id==='s-review') populateReview();
  if(id==='s-write') renderMediaPlanNote();
  if(id==='s-mycapsules') renderCapsules();
  if(id==='s-fbadmin') renderFeedback();
  if(id==='s-plan') renderPlanScreen();
  if(id==='s-home') renderHomePlan();
}

function startCreate(){
  discardDraftMedia();
  draft={media:[],draftKey:'d'+Date.now(),animation:CyroLooks.getChoice('animation')};
  selectedDate=null;
  recipType='self';
  msgType='message';
  renderDraftMedia();
  var gn=document.getElementById('guide-note'); if(gn) gn.style.display='none';
  document.getElementById('msg-input').value='';
  document.getElementById('title-input').value='';
  document.getElementById('emoji-input').value='';
  document.getElementById('char-count').textContent='0 / 2000';
  document.getElementById('write-next-btn').disabled=true;
  selRecip('self');
  document.querySelectorAll('.occ.on').forEach(o=>o.classList.remove('on'));
  selectedDate=null;
  updateDateDisplay();
  renderCal();
  go('s-write');
}

// ── WRITE ──
const TYPE_PLACEHOLDERS = {
  message:"Dear future me…\n\nStart anywhere. This is yours.",
  prediction:"I predict that by this date…",
  note:"A note I want to remember…"
};
const TYPE_LABELS = {message:'Your message',prediction:'Your prediction',note:'Your note'};

function switchType(el, type){
  document.querySelectorAll('.type-tab').forEach(t=>t.classList.remove('on'));
  el.classList.add('on');
  msgType = type;
  document.getElementById('msg-input').placeholder = TYPE_PLACEHOLDERS[type];
  document.getElementById('write-label').textContent = TYPE_LABELS[type];
}

function onMsgInput(el){
  const len = el.value.length;
  const cc = document.getElementById('char-count');
  cc.textContent = len+' / 2000';
  cc.className = 'char-count'+(len>1800?' near':'');
  updateWriteBtn();
}
function updateWriteBtn(){
  const has=document.getElementById('msg-input').value.trim().length>0 || (draft.media&&draft.media.length>0);
  document.getElementById('write-next-btn').disabled=!has;
}

function writeNext(){
  const msg = document.getElementById('msg-input').value.trim();
  if(!msg && !(draft.media&&draft.media.length)) return;
  draft.message = msg;
  draft.title = document.getElementById('title-input').value.trim() || 'My capsule';
  draft.emoji = document.getElementById('emoji-input').value.trim() || (msgType==='prediction'?'🔮':msgType==='note'?'📝':'✉️');
  draft.type = msgType;
  go('s-recipient');
}

// ── RECIPIENT ──
function selRecip(type){
  recipType = type;
  document.getElementById('recip-self').classList.toggle('sel', type==='self');
  document.getElementById('recip-friend').classList.toggle('sel', type==='friend');
  document.getElementById('friend-fields').classList.toggle('show', type==='friend');
}

function recipNext(){
  draft.recipType = recipType;
  if(recipType==='friend'){
    const name = document.getElementById('friend-name').value.trim();
    const email = document.getElementById('friend-email').value.trim();
    draft.friendName = name;
    draft.friendEmail = email;
    draft.recipLabel = name || 'Friend';
  } else {
    draft.recipLabel = 'You';
  }
  currentCal = { year: new Date().getFullYear(), month: new Date().getMonth() };
  renderCal();
  go('s-date');
}

// ── CALENDAR ──
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function renderCal(){
  const { year, month } = currentCal;
  document.getElementById('cal-label').textContent = MONTHS[month]+' '+year;
  document.getElementById('year-val').textContent = year;
  const grid = document.getElementById('cal-grid');
  grid.innerHTML = '';
  ['M','T','W','T','F','S','S'].forEach(d=>{
    const el=document.createElement('div');
    el.className='cd hd';el.textContent=d;grid.appendChild(el);
  });
  const first = new Date(year,month,1).getDay(); // 0=Sun
  const startOffset = first===0?6:first-1;
  const daysIn = new Date(year,month+1,0).getDate();
  const today = new Date(); today.setHours(0,0,0,0);
  for(let i=0;i<startOffset;i++){
    const el=document.createElement('div');el.className='cd empty';grid.appendChild(el);
  }
  for(let d=1;d<=daysIn;d++){
    const el=document.createElement('div');
    el.className='cd';el.textContent=d;
    const dt=new Date(year,month,d);dt.setHours(0,0,0,0);
    const isPast = dt<=today;
    if(isPast){ el.classList.add('past'); }
    else {
      el.onclick=()=>selectDay(d);
      if(selectedDate&&selectedDate.getFullYear()===year&&selectedDate.getMonth()===month&&selectedDate.getDate()===d){
        el.classList.add('sel');
      }
    }
    grid.appendChild(el);
  }
}

function changeMonth(dir){
  currentCal.month += dir;
  if(currentCal.month>11){currentCal.month=0;currentCal.year++;}
  if(currentCal.month<0){currentCal.month=11;currentCal.year--;}
  document.getElementById('year-val').textContent = currentCal.year;
  renderCal();
}

function changeYear(dir){
  const ny = currentCal.year+dir;
  if(ny<new Date().getFullYear()) return;
  currentCal.year = ny;
  renderCal();
}

function selectDay(d){
  selectedDate = new Date(currentCal.year, currentCal.month, d);
  renderCal();
  updateDateDisplay();
}

function updateDateDisplay(){
  const el = document.getElementById('date-display');
  const val = document.getElementById('date-display-val');
  const sub = document.getElementById('date-display-sub');
  const btn = document.getElementById('date-next-btn');
  if(!selectedDate){
    el.className='date-display empty';
    val.textContent='No date selected';
    sub.textContent='Tap a day on the calendar';
    btn.disabled=true;
    return;
  }
  el.className='date-display';
  val.textContent=selectedDate.toLocaleDateString('en-US',{day:'numeric',month:'long',year:'numeric'});
  const days=daysUntil(selectedDate);
  sub.textContent=days+' days away';
  btn.disabled=false;
}

function daysUntil(date){
  const today=new Date();today.setHours(0,0,0,0);
  return Math.round((date-today)/(1000*60*60*24));
}

function quickPick(el, amount, type){
  document.querySelectorAll('.occ.on').forEach(o=>o.classList.remove('on'));
  el.classList.add('on');
  const now=new Date();
  let d;
  if(type==='year'){d=new Date(now.getFullYear()+amount,now.getMonth(),now.getDate());}
  else if(type==='birthday'){d=new Date(now.getFullYear()+18,now.getMonth(),now.getDate());}
  else if(type==='newyear'){d=new Date(now.getFullYear()+1,0,1);}
  else if(type==='graduation'){d=new Date(now.getFullYear()+4,5,1);}
  selectedDate=d;
  currentCal={year:d.getFullYear(),month:d.getMonth()};
  renderCal();
  updateDateDisplay();
}

function dateNext(){
  if(!selectedDate) return;
  draft.unlockDate = selectedDate.toISOString();
  draft.unlockLabel = selectedDate.toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'});
  draft.daysAway = daysUntil(selectedDate);
  go('s-review');
}

// ── REVIEW ──
function populateReview(){
  document.getElementById('review-msg-text').textContent = draft.message || '(No text. Photos and voice only.)';
  const ph=(draft.media||[]).filter(m=>m.kind==='image').length, au=(draft.media||[]).filter(m=>m.kind==='audio').length;
  document.getElementById('review-media').textContent=[ph?'📷 '+ph+' photo'+(ph>1?'s':''):'',au?'🎙 '+au+' voice note'+(au>1?'s':''):''].filter(Boolean).join(' · ');
  document.getElementById('review-date').textContent = draft.unlockLabel||'—';
  document.getElementById('review-days').textContent = draft.daysAway||'—';
  document.getElementById('review-to').textContent = draft.recipLabel||'You';
  renderAnimPicker();
  renderReviewPlan();
}

// ── PLAN, SHOP & PAYMENTS (assets/js/payments.js, test mode) ──
const ANIMS=CyroLooks.ANIMS, THEMES=CyroLooks.THEMES; // assets/js/looks.js
const ownsItem=x=>!x.product||CyroPay.owns(x.product);
const blurbOf=x=>x.blurb||CyroPay.CATALOG[x.product].blurb;
function buy(product, after){
  return CyroPay.checkout(product).then(r=>{ if(after) after(r); refreshPlanUI(); }).catch(()=>{});
}
function activeCapsuleCount(){ return getCapsules().filter(c=>!c.openedAt).length; }
// Why this draft needs more than the free plan (empty = free is enough).
function planNeeds(){
  const media=(draft&&draft.media)||[], ph=media.filter(m=>m.kind==='image').length, au=media.filter(m=>m.kind==='audio').length;
  const out=[];
  if(activeCapsuleCount()>=CyroPay.FREE_ACTIVE_CAPSULES) out.push('You already have '+CyroPay.FREE_ACTIVE_CAPSULES+' capsules waiting, the free limit.');
  if(ph>CyroPay.FREE_PHOTOS) out.push(ph+' photos. Free includes '+CyroPay.FREE_PHOTOS+'.');
  if(au>0) out.push('Voice notes come with Plus.');
  return out;
}
// 'plus' | 'free' | 'credit' (uses a single-capsule credit) | null (needs a purchase)
function sealPlan(){
  if(CyroPay.isPlus()) return 'plus';
  if(!planNeeds().length) return 'free';
  return CyroPay.credits()>0 ? 'credit' : null;
}
function currentAnim(){ return ANIMS.find(a=>a.id===draft.animation)||ANIMS[0]; }

function renderAnimPicker(){
  const box=document.getElementById('anim-picker'); if(!box) return;
  if(!ownsItem(currentAnim())) draft.animation='frost';
  box.textContent='';
  ANIMS.forEach(a=>{
    const owned=ownsItem(a), b=document.createElement('button');
    b.type='button'; b.className='anim-opt'+(owned?'':' locked'); b.setAttribute('role','radio');
    b.setAttribute('aria-checked',String(draft.animation===a.id));
    b.innerHTML='<span class="ai" aria-hidden="true"></span><span><div class="an"></div><div class="ap"></div></span>';
    b.querySelector('.ai').textContent=a.icon; b.querySelector('.an').textContent=a.name;
    b.querySelector('.ap').textContent= !a.product ? 'Included' : owned ? 'Owned' : '🔒 '+CyroPay.format(CyroPay.priceFor(a.product));
    b.onclick=()=>{
      if(owned){ draft.animation=a.id; renderAnimPicker(); renderReviewPlan(); }
      else previewLook('animation', a.id); // see it before buying
    };
    box.appendChild(b);
  });
}

function renderReviewPlan(){
  const box=document.getElementById('review-plan'); if(!box) return;
  const plan=sealPlan(), reasons=planNeeds();
  document.getElementById('seal-btn').disabled = !plan;
  box.textContent='';
  if(plan==='plus'||plan==='free') return;
  const d=document.createElement('div'); d.className='plan-box'+(plan==='credit'?' ok':'');
  const t=document.createElement('div'); t.className='plan-box-title';
  t.textContent = plan==='credit' ? 'This capsule uses 1 capsule credit' : 'This capsule needs Plus or a capsule credit';
  const ul=document.createElement('ul'); reasons.forEach(r=>{const li=document.createElement('li'); li.textContent=r; ul.appendChild(li);});
  const note=document.createElement('p');
  note.textContent = plan==='credit' ? 'You have '+CyroPay.credits()+' credit'+(CyroPay.credits()>1?'s':'')+'. One is used when you seal.'
    : 'Or go back and remove extra photos and voice notes to seal it free.';
  d.append(t,ul,note);
  if(!plan){
    const row=document.createElement('div'); row.className='btn-row';
    const a=document.createElement('button'); a.className='btn btn-primary'; a.type='button';
    a.textContent='Get Plus · '+CyroPay.format(CyroPay.CATALOG.plus_monthly.price)+'/month'; a.onclick=()=>buy('plus_monthly');
    const b=document.createElement('button'); b.className='btn btn-ghost'; b.type='button';
    b.textContent='Unlock just this capsule · '+CyroPay.format(CyroPay.CATALOG.capsule_single.price); b.onclick=()=>buy('capsule_single');
    row.append(a,b); d.appendChild(row);
  }
  box.appendChild(d);
}

function renderMediaPlanNote(){
  const n=document.getElementById('media-plan-note'); if(!n) return;
  n.textContent = CyroPay.isPlus()
    ? 'Plus: up to 6 photos and 3 voice notes (2 min each). Saved on this device, so keep this browser\'s data.'
    : 'Free plan: text and 1 photo. Up to 6 photos and 3 voice notes with Plus or a single-capsule credit (you\'ll choose at review). Saved on this device.';
}

function renderHomePlan(){
  const b=document.getElementById('home-plan'); if(!b) return;
  b.textContent = CyroPay.isPlus() ? '⭐ Cyro Plus · Plan & shop'
    : 'Free plan · '+Math.min(activeCapsuleCount(),CyroPay.FREE_ACTIVE_CAPSULES)+' of '+CyroPay.FREE_ACTIVE_CAPSULES+' capsules waiting · Upgrade';
}

function applyTheme(id){
  CyroLooks.setChoice('theme', id);
  CyroLooks.applyTheme(id);
}
function currentTheme(){ return CyroLooks.getChoice('theme'); }
function setDefaultAnim(id){
  CyroLooks.setChoice('animation', id);
  if(draft && !draft.sealed && document.getElementById('s-review').classList.contains('active')) draft.animation=id;
}

// Preview any theme or animation; buy or switch to it from the preview.
function previewLook(type, id){
  const item = type==='theme' ? CyroLooks.theme(id) : CyroLooks.anim(id);
  const extra = type==='animation' ? [{label:'▶ Watch the full opening', fn:()=>openThaw({previewAnim:item.id})}] : [];
  CyroLooks.openPreview({
    type, id:item.id, extra,
    state:()=>({
      owned: ownsItem(item),
      inUse: (type==='theme' ? currentTheme() : CyroLooks.getChoice('animation'))===item.id,
      price: item.product ? CyroPay.format(CyroPay.priceFor(item.product)) : 'Free'
    }),
    onBuy:()=>CyroPay.checkout(item.product).then(()=>{ if(type==='animation' && draft && !draft.sealed) draft.animation=item.id; refreshPlanUI(); }),
    onUse:()=>{ if(type==='theme') applyTheme(item.id); else { setDefaultAnim(item.id); if(draft && !draft.sealed) draft.animation=item.id; } refreshPlanUI(); }
  });
}

function shopRow(look,name,desc,btnLabel,onClick,opts){
  opts=opts||{};
  const r=document.createElement('div'); r.className='shop-row';
  const thumb=document.createElement('button'); thumb.type='button'; thumb.className='shop-thumb';
  thumb.setAttribute('aria-label','Preview '+name);
  if(look.type==='theme') thumb.appendChild(CyroLooks.themeMock(look.id,'small'));
  else if(look.type==='animation') thumb.appendChild(CyroLooks.animStage(look.id,{small:true,still:true}).el);
  else { thumb.textContent=look.icon; thumb.style.fontSize='26px'; thumb.disabled=true; }
  if(look.type) thumb.onclick=()=>previewLook(look.type, look.id);
  const body=document.createElement('div'); body.className='sb';
  body.innerHTML='<div class="sn"></div><div class="sd"></div>';
  body.querySelector('.sn').textContent=name; body.querySelector('.sd').textContent=desc;
  const btns=document.createElement('div'); btns.className='sbtns';
  if(look.type){
    const pv=document.createElement('button'); pv.type='button'; pv.className='ghost'; pv.textContent='Preview';
    pv.onclick=()=>previewLook(look.type, look.id); btns.appendChild(pv);
  }
  const b=document.createElement('button'); b.type='button'; b.textContent=btnLabel;
  if(opts.ghost) b.className='ghost';
  if(opts.disabled) b.disabled=true; else b.onclick=onClick;
  btns.appendChild(b);
  r.append(thumb,body,btns);
  return r;
}
function priceLabel(product){
  const p=CyroPay.priceFor(product), full=CyroPay.CATALOG[product].price;
  return 'Buy '+CyroPay.format(p)+(p!==full?' (Plus price)':'');
}

function renderPlanScreen(){
  const P=CyroPay, st=P.state(), card=document.getElementById('plan-card');
  card.textContent=''; card.className='plan-card'+(P.isPlus()?' plus':'');
  const name=document.createElement('div'); name.className='plan-name';
  const meta=document.createElement('div'); meta.className='plan-meta';
  const row=document.createElement('div'); row.className='btn-row';
  const btn=(label,fn,cls)=>{const b=document.createElement('button'); b.type='button'; b.className='btn '+(cls||'btn-ghost'); b.textContent=label; b.onclick=fn; row.appendChild(b); return b;};
  if(P.isPlus()){
    const end=new Date(st.plus.currentPeriodEnd).toLocaleDateString('en-US',{day:'numeric',month:'long',year:'numeric'});
    name.textContent='Cyro Plus · '+(st.plus.interval==='year'?'Yearly':'Monthly');
    meta.textContent=(st.plus.cancelAtPeriodEnd?'Cancelled. You keep Plus until '+end+'.':'Renews on '+end+'.')+' Sealed capsules open on their day whatever your plan.';
    if(st.plus.cancelAtPeriodEnd) btn('Resume Plus',()=>{P.resumePlus();});
    else btn('Cancel Plus',()=>{ if(confirm('Cancel Plus? You keep it until '+end+', and every capsule you sealed still opens on its day.')) P.cancelPlus(); });
    btn('End Plus now (test)',()=>P.endPlusNow());
  } else {
    name.textContent='Free plan';
    meta.textContent=Math.min(activeCapsuleCount(),P.FREE_ACTIVE_CAPSULES)+' of '+P.FREE_ACTIVE_CAPSULES+' capsules waiting · '+
      P.credits()+' capsule credit'+(P.credits()===1?'':'s')+(st.plus?' · Plus ended':'')+'. Sealed capsules open on their day whatever your plan.';
    btn('Get Plus · '+P.format(P.CATALOG.plus_yearly.price)+'/year',()=>buy('plus_yearly'),'btn-primary');
    btn('Monthly · '+P.format(P.CATALOG.plus_monthly.price)+'/month',()=>buy('plus_monthly'));
    btn('Buy one capsule · '+P.format(P.CATALOG.capsule_single.price),()=>buy('capsule_single'));
  }
  card.append(name,meta,row);

  const anims=document.getElementById('shop-anims'); anims.textContent='';
  const defAnim=CyroLooks.getChoice('animation');
  ANIMS.forEach(a=>{
    const owned=ownsItem(a), isDefault=defAnim===a.id;
    anims.appendChild(shopRow({type:'animation',id:a.id},a.icon+' '+a.name,blurbOf(a),
      isDefault?'Default':owned?'Use':priceLabel(a.product),
      owned?()=>{ setDefaultAnim(a.id); renderPlanScreen(); }:()=>buy(a.product),
      {disabled:isDefault, ghost:owned&&!isDefault}));
  });
  if(!P.CATALOG.anim_bundle.grants.some(P.owns)){ // only a good deal if you own none of them
    const b=P.CATALOG.anim_bundle;
    anims.appendChild(shopRow({icon:b.icon},b.name,b.blurb,priceLabel('anim_bundle'),()=>buy('anim_bundle')));
  }
  const themes=document.getElementById('shop-themes'); themes.textContent='';
  THEMES.forEach(t=>{
    const owned=ownsItem(t), using=currentTheme()===t.id;
    themes.appendChild(shopRow({type:'theme',id:t.id},t.icon+' '+t.name,blurbOf(t),
      using?'In use':owned?'Use':priceLabel(t.product),
      owned?()=>{applyTheme(t.id); renderPlanScreen();}:()=>buy(t.product),
      {disabled:using, ghost:owned&&!using}));
  });

  const h=document.getElementById('pay-history'); h.textContent='';
  if(!st.history.length){ const e=document.createElement('p'); e.className='media-note'; e.textContent='No payments yet.'; h.appendChild(e); }
  st.history.forEach(x=>{
    const r=document.createElement('div'); r.className='pay-row';
    const l=document.createElement('span'); const b=document.createElement('b'); b.textContent=x.name; l.append(b,' · '+new Date(x.at).toLocaleDateString());
    const rt=document.createElement('span'); rt.textContent=P.format(x.amount||0)+' test'+(x.card?' · '+x.card:'');
    r.append(l,rt); h.appendChild(r);
  });
}
function resetPurchases(){
  if(!confirm('Reset all test purchases for this account? Your capsules are not affected.')) return;
  CyroPay.resetTestPurchases(); applyTheme('frost'); setDefaultAnim('frost'); refreshPlanUI();
}
function refreshPlanUI(){
  CyroLooks.applyTheme(currentTheme());
  const active=document.querySelector('.screen.active'); const id=active&&active.id;
  if(id==='s-review'){ renderAnimPicker(); renderReviewPlan(); }
  if(id==='s-plan') renderPlanScreen();
  if(id==='s-write') renderMediaPlanNote();
  renderHomePlan();
}

// ── SEAL ──
// The message and media are time-locked (assets/js/timelock.js) before anything is saved.
// The capsule stores only ciphertext; no plaintext copy is kept.
let _sealing=false;
async function sealCapsule(){
  if(_sealing) return;
  const plan=sealPlan();
  if(!plan){ renderReviewPlan(); return; }
  if(!ownsItem(currentAnim())) draft.animation='frost';
  draft.plan=plan;
  _sealing=true;
  go('s-sealing');
  const fill = document.getElementById('seal-fill');
  let pct=0;
  const animation=new Promise(done=>{
    const interval=setInterval(()=>{
      pct=Math.min(100,pct+2); fill.style.width=pct+'%';
      if(pct>=100){ clearInterval(interval); done(); }
    },40);
  });
  const plainMedia=draft.media||[];
  let sealedMedia=[];
  try{
    const lock=await cyroLock();
    const sealed=await lock.sealContent({message:draft.message, unlockDate:draft.unlockDate});
    sealedMedia=await encryptMediaList(lock, plainMedia, sealed.key);
    await animation;
    const {message, media, sealed:_s, ...meta}=draft;
    saveCapsule({ id: Date.now().toString(), ...meta, media: sealedMedia, lock: sealed.lock, sealedAt: new Date().toISOString() });
  }catch(e){
    await animation;
    sealedMedia.forEach(m=>delMedia(m.key));
    _sealing=false; go('s-review');
    if(e && (e.name==='QuotaExceededError' || e.message==='storage-full'))
      showAlert('⚠️','Not sealed: storage is full','Free up space or remove a photo or voice note, then seal again.');
    else
      showAlert('⚠️','Not sealed','Cy couldn\'t lock it this time ('+((e&&e.message)||'unknown error')+'). Nothing was saved. Try again.');
    return;
  }
  if(draft.plan==='credit') CyroPay.useCredit();
  plainMedia.forEach(m=>delMedia(m.key)); // only the encrypted copies remain
  draft.media=[]; draft.sealed=true; _sealing=false;
  renderStreak();
  document.getElementById('sealed-days').textContent = draft.daysAway;
  setTimeout(()=>go('s-sealed'),400);
}

// ── TIME-LOCK HELPERS ──
let _lockModule=null;
function cyroLock(){
  if(!_lockModule){
    _lockModule=import(new URL('assets/js/timelock.js', document.baseURI).href)
      .catch(e=>{ _lockModule=null; throw e; });
  }
  return _lockModule;
}
// Encrypt each attachment with the capsule key; returns the new (encrypted) media entries.
async function encryptMediaList(lock, media, key){
  const out=[];
  for(const m of media){
    const blob=await getMedia(m.key); if(!blob) continue;
    const bytes=await lock.encryptBytes(key, new Uint8Array(await blob.arrayBuffer()));
    const k=m.key+'-sealed';
    await putMedia(k, new Blob([bytes],{type:'application/octet-stream'}));
    out.push({key:k, kind:m.kind, dur:m.dur, type:blob.type, enc:true});
  }
  return out;
}
async function decryptMediaList(lock, media, key){
  const out=[];
  for(const m of media){
    if(!m.enc){ out.push(m); continue; }
    const blob=await getMedia(m.key); if(!blob) continue;
    const bytes=await lock.decryptBytes(key, new Uint8Array(await blob.arrayBuffer()));
    const k=m.key.replace(/-sealed$/,'')+'-open';
    await putMedia(k, new Blob([bytes],{type:m.type||''}));
    out.push({key:k, kind:m.kind, dur:m.dur});
  }
  return out;
}
// Ask drand for the round's signature and decrypt. Throws {code:'too-early'|'offline'|'failed'}.
async function unlockCapsule(capsule){
  const lock=await cyroLock();
  const {key,message}=await lock.openContent(capsule.lock);
  const media=await decryptMediaList(lock, capsule.media||[], key);
  const list=getCapsules(), c=list.find(x=>x.id===capsule.id);
  if(!c) throw Object.assign(new Error('Capsule not found'),{code:'failed'});
  const encrypted=c.media||[];
  Object.assign(c,{message, media, openedAt:new Date().toISOString()});
  saveCapsules(list);
  encrypted.filter(m=>m.enc).forEach(m=>delMedia(m.key));
  return c;
}
// Capsules sealed before time-locking existed are still plain text: lock them now.
async function lockPlainCapsules(){
  const pending=getCapsules().filter(c=>!c.lock && !c.openedAt);
  if(!pending.length) return;
  let lock; try{ lock=await cyroLock(); }catch(e){ return; }
  for(const p of pending){
    let media=[];
    try{
      const sealed=await lock.sealContent({message:p.message, unlockDate:p.unlockDate});
      media=await encryptMediaList(lock, p.media||[], sealed.key);
      const list=getCapsules(), c=list.find(x=>x.id===p.id);
      if(!c || c.lock || c.openedAt){ media.forEach(m=>delMedia(m.key)); continue; }
      const plain=c.media||[];
      c.lock=sealed.lock; c.media=media; delete c.message;
      saveCapsules(list);
      plain.forEach(m=>delMedia(m.key));
    }catch(e){ media.forEach(m=>delMedia(m.key)); }
  }
}

// ── CAPSULE STORAGE ──
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function getCapsules(){
  const list=readJSON(STORE.capsules, []);
  return Array.isArray(list) ? list : [];
}
function saveCapsules(list){ writeJSON(STORE.capsules, list); }
function saveCapsule(c){
  const list=getCapsules();
  list.push(c);
  saveCapsules(list);
}
// Share of the wait that has passed, 0–100. Floors so it never says 100 before the day.
function waitProgress(c){
  const sealed=new Date(c.sealedAt), unlock=new Date(c.unlockDate), total=unlock-sealed;
  if(!(total>0)) return 100;
  return Math.max(0, Math.min(100, Math.floor((Date.now()-sealed)/total*100)));
}
function daysLabel(days){ return days===1 ? '1 day away' : days+' days away'; }

// ── MY CAPSULES ──
function renderCapsules(){
  const list=getCapsules();
  const container=document.getElementById('capsules-list');
  const count=document.getElementById('capsules-count');
  count.textContent=list.length+' sealed';
  if(!list.length){
    container.innerHTML=`
      <div class="empty-state">
        <div class="empty-icon">📦</div>
        <div class="empty-title">Nothing sealed yet</div>
        <div class="empty-sub">Your first capsule is waiting to be written.<br>Seal something today — your future self will thank you.</div>
      </div>`;
    return;
  }
  container.innerHTML='';
  list.slice().reverse().forEach(c=>{
    const days=daysUntil(new Date(c.unlockDate));
    const urgent=days<180;
    const div=document.createElement('div');
    div.className='capsule-item'+(urgent?' urgent':'');
    div.onclick=()=>showDetail(c.id);
    div.innerHTML=`
      <div class="ci-icon">${esc(c.emoji||'✉️')}</div>
      <div class="ci-body">
        <div class="ci-date">${esc(c.unlockLabel)}</div>
        <div class="ci-title">${esc(c.title||'My capsule')}</div>
        <div class="ci-meta">${c.openedAt?'❄ Opened':days>0?'🔒 Sealed · '+daysLabel(days):'✨ Ready to open'} · To: ${esc(c.recipLabel||'You')}</div>
      </div>
      <div class="ci-arrow">›</div>`;
    container.appendChild(div);
  });
}

// ── DETAIL ──
let currentDetailId=null;
function showDetail(id){
  const capsule=getCapsules().find(c=>c.id===id);
  if(!capsule) return;
  currentDetailId=id;
  const days=daysUntil(new Date(capsule.unlockDate));
  const opened=!!capsule.openedAt;
  document.getElementById('detail-tag').textContent=(capsule.type||'message').toUpperCase()+(opened?' · OPENED':' · SEALED');
  document.getElementById('detail-title').textContent=capsule.title||'My capsule';
  document.getElementById('detail-date').textContent=capsule.unlockLabel;
  document.getElementById('detail-days').textContent=Math.max(0,days);
  document.getElementById('detail-to').textContent=capsule.recipLabel||'You';
  document.getElementById('detail-msg').textContent=capsule.message;
  document.getElementById('detail-msg').style.display=(opened&&capsule.message)?'block':'none';
  releaseMedia('detail');
  document.getElementById('detail-media').innerHTML='';
  if(opened) renderMedia($m('detail-media'),capsule,'detail');
  document.getElementById('detail-notice').textContent = opened
    ? 'Opened. This promise was kept.'
    : days>0 ? 'Sealed until '+capsule.unlockLabel+'. It opens only when the date arrives.'
             : 'The date has arrived. Hold the orb to thaw it.';
  document.getElementById('reveal-btn').textContent = opened ? '❄ Replay the thaw' : days>0 ? '❄ Try to open it' : '❄ Hold to thaw';
  go('s-detail');
  buildProgressMap(capsule);
}


// ── MEDIA (IndexedDB) ──
const MAX_PHOTOS=6, MAX_AUDIO=3, MAX_REC_S=120;
const $m=id=>document.getElementById(id);
let _db=null;
function mediaDB(){
  if(_db) return Promise.resolve(_db);
  return new Promise((res,rej)=>{
    if(!window.indexedDB) return rej(new Error('no-idb'));
    const r=indexedDB.open('cyro_media',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('media');
    r.onsuccess=()=>{_db=r.result;res(_db);};
    r.onerror=()=>rej(r.error);
  });
}
// Primary store is IndexedDB. If the browser blocks it (private mode, embedded previews),
// fall back to localStorage as a data URL so photos and voice still save.
function blobToDataURL(b){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(b);});}
async function dataURLToBlob(u){return (await fetch(u)).blob();}
async function putMedia(key,blob){
  try{
    const db=await mediaDB();
    await new Promise((res,rej)=>{const t=db.transaction('media','readwrite');t.objectStore('media').put(blob,key);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});
    return;
  }catch(e){}
  const url=await blobToDataURL(blob);
  try{ localStorage.setItem('cyro_m_'+key,url); }
  catch(e){ throw new Error('storage-full'); }
}
async function getMedia(key){
  try{
    const db=await mediaDB();
    const b=await new Promise((res,rej)=>{const q=db.transaction('media').objectStore('media').get(key);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
    if(b) return b;
  }catch(e){}
  try{ const u=localStorage.getItem('cyro_m_'+key); if(u) return await dataURLToBlob(u); }catch(e){}
  return null;
}
async function delMedia(key){
  try{const db=await mediaDB();db.transaction('media','readwrite').objectStore('media').delete(key);}catch(e){}
  try{localStorage.removeItem('cyro_m_'+key);}catch(e){}
}
function mediaError(msg){
  const el=$m('media-err'); el.textContent=msg||''; el.style.display=msg?'block':'none';
}

// draft media
const draftUrls={};
function discardDraftMedia(){
  if(draft && draft.media && !draft.sealed) draft.media.forEach(m=>delMedia(m.key));
  Object.values(draftUrls).forEach(u=>URL.revokeObjectURL(u));
  for(const k in draftUrls) delete draftUrls[k];
}
function decodeToJpeg(src){
  return new Promise((res,rej)=>{
    const url=src instanceof Blob?URL.createObjectURL(src):src, img=new Image();
    img.onload=()=>{
      const max=1600, sc=Math.min(1,max/Math.max(img.width,img.height));
      const c=document.createElement('canvas'); c.width=Math.round(img.width*sc); c.height=Math.round(img.height*sc);
      const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(img,0,0,c.width,c.height);
      if(src instanceof Blob) URL.revokeObjectURL(url);
      c.toBlob(bl=>bl?res(bl):rej(new Error('resize')),'image/jpeg',0.82);
    };
    img.onerror=()=>{ if(src instanceof Blob) URL.revokeObjectURL(url); rej(new Error('load')); };
    img.src=url;
  });
}
let _heicLoad=null;
function loadHeic(){
  if(window.heic2any) return Promise.resolve();
  if(!_heicLoad) _heicLoad=new Promise((res,rej)=>{
    const sc=document.createElement('script');
    sc.src='https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
    sc.onload=()=>res(); sc.onerror=()=>{_heicLoad=null;rej(new Error('heic-load'));};
    document.head.appendChild(sc);
  });
  return _heicLoad;
}
async function resizeImage(file){
  try{ return await decodeToJpeg(file); }
  catch(e){
    if(e.message!=='load') throw e;
    const isHeic=/hei[cf]/i.test(file.type)||/\.hei[cf]$/i.test(file.name);
    if(!isHeic) throw e;
    try{
      await loadHeic();
      const out=await window.heic2any({blob:file,toType:'image/jpeg',quality:0.85});
      return await decodeToJpeg(Array.isArray(out)?out[0]:out);
    }catch(e2){ throw new Error(e2.message==='heic-load'?'heic-load':'load'); }
  }
}
async function onPhotos(input){
  mediaError('');
  const files=Array.from(input.files||[]); input.value='';
  for(const f of files){
    if((draft.media||[]).filter(m=>m.kind==='image').length>=MAX_PHOTOS){mediaError('Up to '+MAX_PHOTOS+' photos per capsule.');break;}
    try{
      const blob=await resizeImage(f), key=draft.draftKey+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,6);
      await putMedia(key,blob);
      draft.media.push({key,kind:'image'});
    }catch(e){
      mediaError(e.message==='storage-full' ? 'Not enough storage in this browser for that photo. Try a smaller one or remove others.'
        : e.message==='heic-load' ? 'Couldn\'t convert that HEIC photo (needs internet). Try a JPG or PNG.'
        : e.message==='load' ? 'That image format isn\'t supported here. Try a JPG, PNG, WebP or HEIC.'
        : 'Could not add that photo ('+(e.message||e.name||'unknown')+').');
    }
  }
  renderDraftMedia();
}

// recording
let rec={mr:null,chunks:[],stream:null,t0:0,timer:0};
async function startRecording(){
  mediaError('');
  if((draft.media||[]).filter(m=>m.kind==='audio').length>=MAX_AUDIO){mediaError('Up to '+MAX_AUDIO+' voice notes per capsule.');return;}
  if(!navigator.mediaDevices||!window.MediaRecorder){mediaError('Voice recording isn\'t supported in this browser.');return;}
  try{
    rec.stream=await navigator.mediaDevices.getUserMedia({audio:true});
  }catch(e){ mediaError('Microphone blocked. Allow it in your browser settings to record.'); return; }
  const type=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t))||'';
  rec.chunks=[]; rec.mr=type?new MediaRecorder(rec.stream,{mimeType:type}):new MediaRecorder(rec.stream);
  rec.mr.ondataavailable=e=>{if(e.data&&e.data.size)rec.chunks.push(e.data);};
  rec.mr.onstop=async()=>{
    clearInterval(rec.timer);
    rec.stream.getTracks().forEach(t=>t.stop());
    $m('rec-box').classList.remove('show'); $m('rec-btn').disabled=false;
    const blob=new Blob(rec.chunks,{type:rec.mr.mimeType||'audio/webm'});
    if(blob.size<500) return;
    const dur=Math.round((Date.now()-rec.t0)/1000), key=draft.draftKey+'-a'+Date.now();
    try{ await putMedia(key,blob); draft.media.push({key,kind:'audio',dur}); }
    catch(e){ mediaError(e.message==='storage-full' ? 'Not enough storage in this browser for that voice note. Try a shorter one.' : 'Could not save the voice note ('+(e.message||e.name||'unknown')+').'); }
    renderDraftMedia();
  };
  rec.t0=Date.now(); rec.mr.start();
  $m('rec-btn').disabled=true; $m('rec-box').classList.add('show'); $m('rec-time').textContent='0:00';
  rec.timer=setInterval(()=>{
    const s=Math.floor((Date.now()-rec.t0)/1000);
    $m('rec-time').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
    if(s>=MAX_REC_S) stopRecording();
  },250);
}
function stopRecording(){ if(rec.mr&&rec.mr.state!=='inactive') rec.mr.stop(); }

async function renderDraftMedia(){
  const box=$m('draft-media'); if(!box) return;
  const items=(draft&&draft.media)||[];
  box.innerHTML='';
  const grid=document.createElement('div'); grid.className='media-grid';
  for(const m of items){
    let url=draftUrls[m.key];
    if(!url){ try{ const b=await getMedia(m.key); if(!b) continue; url=draftUrls[m.key]=URL.createObjectURL(b);}catch(e){continue;} }
    if(m.kind==='image'){
      const d=document.createElement('div'); d.className='media-item';
      d.innerHTML='<img alt=""><button class="x" type="button" aria-label="Remove">✕</button>';
      d.querySelector('img').src=url; d.querySelector('.x').onclick=()=>removeDraftMedia(m.key);
      grid.appendChild(d);
    }
  }
  if(grid.children.length) box.appendChild(grid);
  for(const m of items){
    if(m.kind!=='audio'||!draftUrls[m.key]) continue;
    const d=document.createElement('div'); d.className='media-audio';
    d.innerHTML='<span>🎙</span><audio controls preload="metadata"></audio><button class="x" type="button" aria-label="Remove">✕</button>';
    d.querySelector('audio').src=draftUrls[m.key]; d.querySelector('.x').onclick=()=>removeDraftMedia(m.key);
    box.appendChild(d);
  }
  const ph=items.filter(m=>m.kind==='image').length, au=items.filter(m=>m.kind==='audio').length;
  $m('add-photo-btn').disabled=ph>=MAX_PHOTOS;
  if(!rec.mr||rec.mr.state==='inactive') $m('rec-btn').disabled=au>=MAX_AUDIO;
  updateWriteBtn();
}
function removeDraftMedia(key){
  draft.media=draft.media.filter(m=>m.key!==key);
  delMedia(key);
  if(draftUrls[key]){URL.revokeObjectURL(draftUrls[key]);delete draftUrls[key];}
  renderDraftMedia();
}

// viewing sealed media
const viewUrls={detail:[],thaw:[]};
function releaseMedia(scope){ viewUrls[scope].forEach(u=>URL.revokeObjectURL(u)); viewUrls[scope]=[]; }
async function renderMedia(container,capsule,scope){
  const items=capsule.media||[]; if(!items.length) return;
  const grid=document.createElement('div'); grid.className='media-grid';
  const audios=[];
  for(const m of items){
    let b=null; try{ b=await getMedia(m.key); }catch(e){}
    if(!b){ continue; }
    const url=URL.createObjectURL(b); viewUrls[scope].push(url);
    if(m.kind==='image'){
      const d=document.createElement('div'); d.className='media-item'; d.innerHTML='<img alt="">'; d.querySelector('img').src=url; grid.appendChild(d);
    } else {
      const d=document.createElement('div'); d.className='media-audio';
      d.innerHTML='<span>🎙</span><audio controls preload="metadata"></audio>'; d.querySelector('audio').src=url; audios.push(d);
    }
  }
  if(grid.children.length) container.appendChild(grid);
  audios.forEach(a=>container.appendChild(a));
  if(!container.children.length){ const n=document.createElement('div'); n.className='media-note'; n.textContent='Attachments aren\'t on this device.'; container.appendChild(n); }
}

// ── CY GUIDE ──
// Optional: URL of your own server that takes {prompt, tier} and answers {text}. Leave empty to use built-in guided mode
// (or Claude, when this page is opened inside Claude).
const GUIDE_ENDPOINT='';
const GUIDE={sample:null,kind:null,who:null,qs:[],starters:[],answers:[],step:0,ctl:null,ai:false,res:null,busy:false,typer:0,tries:0};
const G_KINDS=[
 {id:'letter',label:'✉ A letter',type:'message',name:'a letter',glow:'#8FC3DD'},
 {id:'advice',label:'💡 Advice',type:'message',name:'advice',glow:'#F5C97A'},
 {id:'prediction',label:'🔮 Predictions',type:'prediction',name:'predictions',glow:'#B9A8F0'},
 {id:'memory',label:'📸 A memory',type:'message',name:'a memory',glow:'#F5A97A'},
 {id:'thanks',label:'🙏 Gratitude',type:'message',name:'gratitude',glow:'#F5C97A'},
 {id:'unsaid',label:'💬 Something unsaid',type:'message',name:'something unsaid',glow:'#8FC3DD'}
];
const G_WHO=['Me, in the future','A friend','My partner','My child','My family','Someone else'];
const G_Q={
 letter:['What is going on in your life right now?','What do you want them to remember about today?','What do you hope has happened by the time they read this?'],
 advice:['What is one thing you wish someone had told you earlier?','What mistake would you like them to avoid?','What should they never forget about themselves?'],
 prediction:['What do you think will be different by then?','What is one bold guess you would put your name on?','What do you hope you are wrong about?'],
 memory:['What moment do you want to keep?','What can you see, hear or smell in it?','Why does it matter to you?'],
 thanks:['Who or what are you grateful for right now?','What did they do that you want to remember?','What would you like to say that you rarely do?'],
 unsaid:['What is something you have not said out loud yet?','Why has it been hard to say?','What do you hope happens once it is said?']
};
const G_START={
 letter:[['I just started something new','Life is busy but good','I am tired, but hopeful'],['That I did my best','That the small things mattered','That I was brave about this'],['That you are happy and healthy','That we got where we wanted','That you finally rested']],
 advice:[['Ask for help sooner','Rest is not laziness','Your first draft is allowed to be bad'],['Staying quiet when I should have spoken','Comparing myself to others','Saying yes to everything'],['You are enough as you are','Your people matter more than work','Slow progress still counts']],
 prediction:[['Phones will look very different','Work will feel different','Prices will be higher'],['I will have moved cities','I will be in a different job','We will all use something new'],['That I was wrong to be scared','That we lose touch','That nothing changes']],
 memory:[['A quiet morning with someone','A trip I never want to forget','A small joke that got big'],['Warm light and laughing','The smell of food cooking','Music in the background'],['I was truly happy','I did not know it would end','It shows who I was then']],
 thanks:[['My family','A friend who showed up','A teacher or mentor'],['They stayed when it was hard','They believed in me early','They made time for me'],['I could not have done it without you','I wish I said this more','You changed my life']],
 unsaid:[['I miss you','I am proud of you','I am sorry'],['I did not know how','I was afraid of the answer','The timing never felt right'],['That it opens a conversation','That we can both move on','That you feel less alone']]
};
const G_REACT=['Love that.','That is a good one to keep.','Thank you for sharing that.','That is specific. It will mean a lot later.','I can picture that.'];
const G_LEAD={
 letter:['Right now: ','I want you to remember: ','What I hope for you: '],
 advice:['Something I wish I had known: ','One thing to avoid: ','Never forget: '],
 prediction:['I think that by now, ','My boldest guess: ','I hope I am wrong about: '],
 memory:['The moment: ','What it was like: ','Why it matters: '],
 thanks:['I am grateful for: ','I remember: ','What I rarely say: '],
 unsaid:['What I have not said: ','Why it has been hard: ','What I hope: ']
};
const G_IDEAS={
 letter:[['photo','A photo of where you are today, or something on your desk.'],['voice','Read the last line out loud so they can hear your voice.'],['date','Open it on your next birthday, or one year from today.']],
 advice:[['photo','A photo of a place that taught you something.'],['voice','Say your one piece of advice in your own voice.'],['date','Open it on a day they will face something big.']],
 prediction:[['photo','A screenshot of the news or prices of today, to compare later.'],['voice','Say your boldest guess out loud, with today\'s date.'],['date','Pick a round-number date, like five or ten years from now.']],
 memory:[['photo','A photo from the moment, or the closest thing you have.'],['voice','Describe the sounds and smells of it.'],['date','Open it on the anniversary of that moment.']],
 thanks:[['photo','A photo of the two of you, or of something they gave you.'],['voice','Say thank you the way you would in person.'],['date','Open it on a day that matters to them.']],
 unsaid:[['photo','A photo that makes you think of them.'],['voice','Record it if writing it feels harder than saying it.'],['date','Pick a date that gives you time, but not too much.']]
};
const G_SAL={'Me, in the future':'Dear future me,','A friend':'Dear friend,','My partner':'Dear love,','My child':'Dear you,','My family':'Dear family,','Someone else':'Dear you,'};
const $g=id=>document.getElementById(id);
const gSleep=ms=>new Promise(r=>setTimeout(r,ms));
function gBuzz(){try{navigator.vibrate&&navigator.vibrate(8)}catch(e){}}

function guideKind(){return G_KINDS.find(k=>k.id===GUIDE.kind)||G_KINDS[0];}
function parseLooseJSON(t){
  t=String(t||'').trim();
  try{return JSON.parse(t);}catch(e){}
  const a=Math.min(...['{','['].map(c=>{const i=t.indexOf(c);return i<0?1e9:i}));
  const b=Math.max(t.lastIndexOf('}'),t.lastIndexOf(']'));
  if(a<1e9&&b>a){try{return JSON.parse(t.slice(a,b+1));}catch(e){}}
  throw {code:'invalid_json'};
}
async function guideCall(prompt,tier){
  GUIDE.ctl=new AbortController();
  if(GUIDE.sample) return await GUIDE.sample.json(prompt,{modelTier:tier,cache:false,signal:GUIDE.ctl.signal});
  if(GUIDE_ENDPOINT){
    const r=await fetch(GUIDE_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:prompt,tier:tier}),signal:GUIDE.ctl.signal});
    if(!r.ok) throw {code:'upstream_error'};
    const j=await r.json(); return parseLooseJSON(j.text);
  }
  throw {code:'not_available'};
}
function guideAIReady(){return !!(GUIDE.sample||GUIDE_ENDPOINT);}

// ---- Cy's orb and progress ----
function orb(state){
  const o=$g('g-big'); o.classList.remove('think','heard','listen');
  if(state){void o.offsetWidth; o.classList.add(state); if(state==='heard') setTimeout(()=>o.classList.remove('heard'),650);}
}
function progress(){
  const dots=$g('g-prog').children, got=GUIDE.answers.filter(a=>a).length;
  for(let i=0;i<3;i++){ dots[i].className = i<got?'on':(i===GUIDE.step&&GUIDE.step<3?'now':''); }
}

// ---- chat UI helpers ----
function gBubble(who,text,cls){
  const d=document.createElement('div'); d.className=(who==='cy'?'g-b':'g-u')+(cls?' '+cls:''); d.textContent=text;
  $g('g-feed').appendChild(d); gScroll(); return d;
}
function gTyping(){
  const d=document.createElement('div'); d.className='g-b typing'; d.innerHTML='<span class="g-dots"><i></i><i></i><i></i></span>';
  $g('g-feed').appendChild(d); gScroll(); orb('think'); return d;
}
function gScroll(){const l=$g('g-log'); setTimeout(()=>{l.scrollTop=l.scrollHeight},30);}
function gChips(items,onPick,cls){
  const old=$g('g-chips'); if(old) old.remove();
  const box=document.createElement('div'); box.className='g-chips'; box.id='g-chips';
  items.forEach(it=>{
    const b=document.createElement('button'); b.type='button'; b.className='g-chip'+(it.soft?' soft':'')+(cls?' '+cls:''); b.textContent=it.label;
    b.onclick=()=>{gBuzz();onPick(it,box)}; box.appendChild(b);
  });
  $g('g-feed').appendChild(box); gScroll();
}
function gInput(on,placeholder){
  $g('g-in').classList.toggle('off',!on);
  const t=$g('g-text'); t.value=''; t.placeholder=placeholder||'Type your answer…';
  if(on) setTimeout(()=>t.focus(),50);
}

// ---- flow ----
function openGuide(){
  stopMic(); finishTyping();
  GUIDE.ai=guideAIReady(); GUIDE.kind=null; GUIDE.who=null; GUIDE.qs=[]; GUIDE.starters=[]; GUIDE.answers=[]; GUIDE.step=0; GUIDE.res=null; GUIDE.busy=false;
  $g('g-feed').innerHTML=''; $g('g-mode').textContent=GUIDE.ai?'Writing help from Claude':'Guided questions';
  $g('guide').style.setProperty('--g-glow','#8FC3DD'); progress(); orb(null);
  $g('guide').classList.add('show'); document.body.style.overflow='hidden';
  gBubble('cy','Hi, I\'m Cy. I\'ll ask a few quick questions and help you write a capsule you\'ll love. What kind is it?');
  if(GUIDE.ai) gBubble('cy','Your answers are sent to Claude to write suggestions. Nothing is saved by this step.','small');
  gInput(false);
  gChips(G_KINDS.map(k=>({label:k.label,id:k.id})),it=>{
    GUIDE.kind=it.id; $g('guide').style.setProperty('--g-glow',guideKind().glow); orb('heard'); gBubble('u',it.label); askWho();
  });
}
function closeGuide(){
  stopMic(); finishTyping();
  if(GUIDE.ctl) GUIDE.ctl.abort();
  $g('guide').classList.remove('show'); document.body.style.overflow='';
}
async function askWho(){
  await gSleep(250);
  gBubble('cy','Lovely. Who will open it?');
  gChips(G_WHO.map(w=>({label:w})),it=>{GUIDE.who=it.label;orb('heard');gBubble('u',it.label);askNext();});
}
function aiTurnPrompt(){
  const k=guideKind(), n=GUIDE.step+1;
  const qa=GUIDE.qs.slice(0,GUIDE.step).map((q,i)=>'Q: '+q+'\nA: '+(GUIDE.answers[i]||'(skipped)')).join('\n\n')||'(nothing yet)';
  return 'You are Cy, a warm, calm guide inside Cyro, an app where people seal a message that stays locked until a date they choose. You are helping the person write a capsule they will love through a short, friendly conversation of exactly 3 questions. This is question '+n+' of 3.\n\n'+
   'Capsule kind: '+k.name+'\nWho will open it: '+GUIDE.who+'\n\nConversation so far:\n'+qa+'\n\n'+
   'First judge their last answer (skip this if there is none or it was skipped): "answered" is true if it genuinely responds to the previous question. A short, informal or brief answer still counts. It is false only if it is gibberish, clearly unrelated to the question, a dodge, or an "I do not know" with no content. If false, "clarify" is one friendly sentence (max 24 words) that gently says you did not quite catch it and rephrases the previous question with a tiny example; otherwise "clarify" is an empty string.\n\n'+
   'Then write three things (when answered is false, "question" is empty and "starters" are 3 example answers for the PREVIOUS question):\n1. "reaction": '+(n===1?'an empty string.':'one warm sentence reacting to their last answer, showing you listened by referring to something specific they said. Max 18 words. Sincere, no exclamation marks, no flattery. If their last answer was skipped, use an empty string.')+'\n'+
   '2. "question": the next question. Under 16 words, one sentence, concrete and easy to answer, building on what they have said. '+(n===1?'Ask what is true or going on for them right now.':n===2?'Ask for a specific detail, moment or thing that matters most.':'Ask what they hope for the person who opens it.')+'\n'+
   '3. "starters": 3 short example answers (max 7 words each, first person) the person could tap to get going, relevant to this question.\n\n'+
   'If their last answer suggests they are in distress or thinking about harming themselves, instead reply with only {"care":"a short, kind message encouraging them to reach out to someone they trust or a local helpline"}.\n\nReply with only JSON like {"answered":true,"clarify":"","reaction":"","question":"","starters":["","",""]}';
}
function aiValidatePrompt(){
  const k=guideKind(), s=GUIDE.step-1;
  return 'You are Cy, a warm guide inside Cyro, a time capsule app. Validate only. Capsule kind: '+k.name+'.\n\nQuestion: '+GUIDE.qs[s]+'\nAnswer: '+GUIDE.answers[s]+'\n\n"answered" is true if the answer genuinely responds to the question. A short, informal or brief answer still counts. It is false only if it is gibberish, clearly unrelated, a dodge, or an "I do not know" with no content. If false, "clarify" is one friendly sentence (max 24 words) that gently says you did not quite catch it and rephrases the question with a tiny example, and "starters" are 3 short first-person example answers (max 7 words each). If true, "clarify" is empty and "starters" is an empty array.\n\nIf the answer suggests the person is in distress or thinking about harming themselves, instead reply with only {"care":"a short, kind message encouraging them to reach out to someone they trust or a local helpline"}.\n\nReply with only JSON like {"answered":true,"clarify":"","starters":[]}';
}
// ---- when an answer does not answer the question ----
function judgeLocal(t){
  const s=t.trim().toLowerCase().replace(/[.!]+$/,'');
  if(/^(idk|i dont know|i don'?t know|dunno|no idea|not sure|nothing|none|no|n\/a|na|nope|nvm|whatever)$/.test(s)||/^[?.\-\s]+$/.test(s)) return 'idk';
  if(!/\p{L}/u.test(s)) return 'short';
  if(/^(ok|okay|yes|yeah|yep|sure|hi|hello|hey|lol|haha|test|testing|hmm|hm|um|uh)$/.test(s)) return 'short';
  if(/(.)\1{3,}/.test(s)||/^(asdf|qwer|zxcv|hjkl|sdfg|dfgh|lorem)/.test(s)) return 'junk';
  const words=s.split(/\s+/).map(w=>w.normalize('NFD').replace(/[\u0300-\u036f]/g,'')).filter(w=>/^[a-z]+$/.test(w));
  if(words.length&&words.length<=3&&words.every(w=>w.length>=4&&!/[aeiouy]/.test(w))) return 'junk';
  return null;
}
const G_CLARIFY={
  idk:'That is okay, it can be hard to know where to start. Pick one of these, or say the first thing that comes to mind.',
  short:'Could you tell me a little more? Even one sentence works.',
  junk:'I did not quite catch that. Could you say it in a few words?'
};
async function clarify(msg){
  const s=GUIDE.step; GUIDE.tries++;
  if(GUIDE.tries>=3){
    await gSleep(250); gBubble('cy','No problem, we will skip that one.');
    GUIDE.answers[s]=''; GUIDE.step++; GUIDE.tries=0; progress(); await gSleep(250); askNext(); return;
  }
  await gSleep(300); orb(null); gBubble('cy',msg);
  await gSleep(250); showQuestion(s,true);
}
function showQuestion(s,again){
  gBubble('cy',(again?'Let me ask it another way. ':'')+(s+1)+' of 3. '+GUIDE.qs[s]);
  GUIDE.busy=false; gInput(true);
  const items=(GUIDE.starters[s]||[]).map(x=>({label:x}));
  const lastChance=s===2&&!GUIDE.answers.slice(0,2).some(a=>a)&&!GUIDE.answers[2];
  if(!lastChance) items.push({label:'Skip this one',soft:true,skip:true});
  gChips(items,(it)=>{
    if(it.skip){submitAnswer(true);return;}
    const t=$g('g-text'); t.value=it.label+' '; t.focus(); t.setSelectionRange(t.value.length,t.value.length);
    const c=$g('g-chips'); if(c) c.remove();
  },'start');
}
function rollbackAnswer(){ GUIDE.step--; GUIDE.answers.length=GUIDE.step; progress(); }
async function askNext(){
  if(GUIDE.step>=3){
    if(!GUIDE.answers.some(a=>a)){
      gBubble('cy','I can only write from your words, and I don\'t have any yet. Let\'s try again. Answer at least one.');
      GUIDE.step=0; GUIDE.answers=[]; GUIDE.qs=[]; GUIDE.starters=[]; GUIDE.tries=0; progress(); askNext(); return;
    }
    // check the last answer before writing
    if(GUIDE.ai&&GUIDE.answers[2]){
      GUIDE.busy=true; const th=gTyping();
      try{
        const r=await guideCall(aiValidatePrompt(),'quick'); th.remove(); orb(null);
        if(r&&r.care){ gBubble('cy',String(r.care).slice(0,600)); GUIDE.busy=false; return; }
        if(r&&r.answered===false){
          rollbackAnswer(); {const st=(Array.isArray(r.starters)?r.starters:[]).map(x=>String(x).trim()).filter(Boolean).slice(0,3); if(st.length) GUIDE.starters[GUIDE.step]=st;}
          await clarify(String(r.clarify||G_CLARIFY.short).slice(0,200)); return;
        }
      }catch(e){ th.remove(); orb(null); if(e&&e.code==='cancelled'){GUIDE.busy=false;return;} }
    }
    GUIDE.tries=0; makeDraft(); return;
  }
  GUIDE.busy=true; progress();
  const s=GUIDE.step, prev=GUIDE.answers[s-1];
  let q=null, starters=null, reaction='';
  if(GUIDE.ai){
    const th=gTyping();
    try{
      const r=await guideCall(aiTurnPrompt(),'quick'); th.remove(); orb(null);
      if(r&&r.care){ gBubble('cy',String(r.care).slice(0,600)); GUIDE.busy=false; return; }
      if(r&&r.answered===false&&s>0&&prev){
        rollbackAnswer();
        const st=(Array.isArray(r.starters)?r.starters:[]).map(x=>String(x).trim()).filter(Boolean).slice(0,3);
        if(st.length) GUIDE.starters[GUIDE.step]=st;
        await clarify(String(r.clarify||G_CLARIFY.short).slice(0,200)); return;
      }
      q=String(r&&r.question||'').trim(); if(!q) throw {code:'invalid_json'};
      reaction=String(r.reaction||'').trim().slice(0,160);
      starters=(Array.isArray(r.starters)?r.starters:[]).map(x=>String(x).trim()).filter(Boolean).slice(0,3);
    }catch(e){
      th.remove(); orb(null);
      if(e&&e.code==='cancelled'){GUIDE.busy=false;return;}
      gBubble('cy','I couldn\'t reach my writing helper, so I\'ll use my own questions.','small'); GUIDE.ai=false; $g('g-mode').textContent='Guided questions';
    }
  }
  if(!q){
    q=G_Q[GUIDE.kind][s]; starters=G_START[GUIDE.kind][s];
    reaction=prev?G_REACT[Math.floor(Math.random()*G_REACT.length)]:'';
  }
  GUIDE.qs[s]=q; GUIDE.starters[s]=starters||[];
  if(reaction&&s>0){ gBubble('cy',reaction,'react'); await gSleep(450); }
  showQuestion(s,false);
}
function submitAnswer(skip){
  if(GUIDE.busy) return;
  stopMic();
  const t=$g('g-text'); const text=skip?'':t.value.trim();
  if(!skip&&!text) return;
  const c=$g('g-chips'); if(c) c.remove();
  if(!skip){
    const bad=judgeLocal(text);
    if(bad){ gBubble('u',text); gInput(false); GUIDE.busy=true; clarify(G_CLARIFY[bad]); return; }
  }
  gBubble('u',skip?'Skip':text); GUIDE.answers[GUIDE.step]=text; GUIDE.step++; GUIDE.tries=0; gInput(false);
  if(text) orb('heard'); progress(); askNext();
}
$g('g-send').addEventListener('click',()=>submitAnswer(false));
$g('g-text').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();submitAnswer(false)}});

// ---- speaking an answer (where the browser supports it) ----
const G_SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let gRec=null;
if(G_SR) $g('g-mic').hidden=false;
function stopMic(){ if(gRec){try{gRec.stop()}catch(e){} gRec=null;} const m=$g('g-mic'); if(m) m.classList.remove('on'); orb(null); }
$g('g-mic').addEventListener('click',()=>{
  if(!G_SR) return;
  if(gRec){stopMic();return;}
  const t=$g('g-text'), base=t.value.trim(), m=$g('g-mic');
  try{
    gRec=new G_SR(); gRec.lang=navigator.language||'en-US'; gRec.interimResults=true; gRec.continuous=false;
    gRec.onresult=e=>{let s='';for(let i=0;i<e.results.length;i++)s+=e.results[i][0].transcript;t.value=((base?base+' ':'')+s).slice(0,400)};
    gRec.onend=()=>{gRec=null;m.classList.remove('on');orb(null)};
    gRec.onerror=ev=>{gRec=null;m.classList.remove('on');orb(null);
      if(ev.error==='not-allowed'||ev.error==='service-not-allowed'){gBubble('cy','I can\'t use the microphone here, so please type your answer.','small');m.hidden=true;}};
    gRec.start(); m.classList.add('on'); orb('listen');
  }catch(e){gRec=null;m.hidden=true;}
});

function fallbackDraft(){
  const lead=G_LEAD[GUIDE.kind], parts=[];
  GUIDE.answers.forEach((a,i)=>{ if(a) parts.push(lead[i]+a.replace(/^\s+|\s+$/g,'')); });
  const self=GUIDE.who==='Me, in the future';
  const body=parts.length?parts.join('\n\n'):'';
  const sign=self?'Be kind to yourself.\n\n— Me, today':'With love,\nMe, today';
  const k=guideKind();
  return {title:k.name.charAt(0).toUpperCase()+k.name.slice(1)+(self?' to future me':''),emoji:k.id==='prediction'?'🔮':'✉️',
    draft:(G_SAL[GUIDE.who]||'Dear you,')+'\n\n'+body+'\n\n'+sign,
    ideas:G_IDEAS[GUIDE.kind].map(i=>({kind:i[0],text:i[1]}))};
}
async function makeDraft(){
  GUIDE.busy=true; gInput(false); progress();
  await gSleep(300);
  gBubble('cy','Thank you. Give me a moment to put it together.');
  const th=gTyping();
  let res=null;
  if(GUIDE.ai){
    const k=guideKind();
    const qa=GUIDE.qs.map((q,i)=>'Q: '+q+'\nA: '+(GUIDE.answers[i]||'(skipped)')).join('\n\n');
    const p='You are Cy, a warm, calm guide inside Cyro, an app where people seal a message that stays locked until a date they choose.\n\nUsing ONLY the details below, write the capsule message in the person\'s own voice (first person). Rules: use their words and details; do not invent names, events or facts; 110 to 200 words; warm, specific, plain language; address the reader to fit "'+GUIDE.who+'" (for "Me, in the future" write to future me); end with a line that still makes sense when read years later. No headings.\n\nKind: '+k.name+'\nWho will open it: '+GUIDE.who+'\n\n'+qa+'\n\nAlso give a title (max 40 characters), one emoji, and 3 short ideas, each under 90 characters and specific to this capsule: one photo to add, one voice note to record, one date to open it on.\n\nIf the answers suggest the person is in distress or thinking about harming themselves, do not write a draft. Reply with only {"care":"a short, kind message encouraging them to reach out to someone they trust or a local helpline"}.\n\nOtherwise reply with only JSON like {"title":"","emoji":"","draft":"","ideas":[{"kind":"photo","text":""},{"kind":"voice","text":""},{"kind":"date","text":""}]}';
    try{
      const r=await guideCall(p,'default'); th.remove(); orb(null);
      if(r&&r.care){ gBubble('cy',String(r.care).slice(0,600)); GUIDE.busy=false; return; }
      if(!r||typeof r.draft!=='string'||!r.draft.trim()) throw {code:'invalid_json'};
      res={title:String(r.title||'').slice(0,60),emoji:String(r.emoji||'✉️').slice(0,2),draft:r.draft.slice(0,2000),
        ideas:(Array.isArray(r.ideas)?r.ideas:[]).slice(0,3).map(i=>({kind:String(i.kind||'idea'),text:String(i.text||'').slice(0,140)})).filter(i=>i.text)};
    }catch(e){
      th.remove(); orb(null); if(e&&e.code==='cancelled'){GUIDE.busy=false;return;}
      gBubble('cy','I couldn\'t reach my writing helper, so I put your answers together myself.','small'); GUIDE.ai=false; $g('g-mode').textContent='Guided questions';
    }
  } else { await gSleep(700); th.remove(); orb(null); }
  if(!res) res=fallbackDraft();
  GUIDE.res=res; GUIDE.busy=false; showResult();
}

// ---- the draft writes itself ----
function typeInto(el,text){
  finishTyping(); el.value=''; let i=0; GUIDE.typerEl=el; GUIDE.typerText=text; orb('think');
  GUIDE.typer=setInterval(()=>{
    i=Math.min(text.length,i+3); el.value=text.slice(0,i); el.scrollTop=el.scrollHeight;
    if(i>=text.length) finishTyping();
  },22);
}
function finishTyping(){
  if(GUIDE.typer){clearInterval(GUIDE.typer);GUIDE.typer=0;}
  if(GUIDE.typerEl){GUIDE.typerEl.value=GUIDE.typerText;GUIDE.typerEl.scrollTop=0;GUIDE.typerEl=null;orb('heard');}
}
const G_TONES=[{label:'Shorter',ins:'shorter (about 60% of the length)'},{label:'Warmer',ins:'warmer and more heartfelt'},{label:'More playful',ins:'lighter and a little funny, without being silly'},{label:'More personal',ins:'more personal and specific, using more of the concrete details they gave'}];
function showResult(){
  const r=GUIDE.res, has=$g('msg-input').value.trim().length>0;
  const wrap=document.createElement('div'); wrap.className='g-res';
  const ideas=r.ideas.map(i=>'<div class="g-idea"><b>'+({photo:'📷 Photo',voice:'🎙 Voice',date:'📅 Date'}[i.kind]||'💡 Idea')+'</b><span></span></div>').join('');
  wrap.innerHTML='<h3>Here\'s a first draft. Make it yours.</h3><textarea id="g-draft" aria-label="Draft"></textarea>'+
    '<div><label for="g-title">Title</label><input id="g-title" type="text" maxlength="60"></div>'+
    (r.ideas.length?'<div class="g-ideas"><label>Make it richer</label>'+ideas+'</div>':'')+
    '<div class="g-btns" id="g-btns"></div>';
  $g('g-feed').appendChild(wrap);
  $g('g-title').value=r.title;
  wrap.querySelectorAll('.g-idea span').forEach((s,i)=>{s.textContent=r.ideas[i].text});
  const ta=$g('g-draft'); ta.addEventListener('pointerdown',finishTyping); ta.addEventListener('focus',finishTyping);
  typeInto(ta,r.draft);
  const btns=$g('g-btns');
  const add=(label,fn,ghost)=>{const b=document.createElement('button');b.type='button';b.textContent=label;if(ghost)b.className='ghost';b.onclick=fn;btns.appendChild(b);return b;};
  if(has){ add('Replace my text',()=>applyDraft('replace')); add('Add below my text',()=>applyDraft('append'),true); }
  else add('Use this draft',()=>applyDraft('replace'));
  add('Start over',()=>openGuide(),true);
  if(GUIDE.ai){
    const tones=document.createElement('div'); tones.className='g-chips';
    G_TONES.forEach(t=>{const b=document.createElement('button');b.type='button';b.className='g-chip';b.textContent=t.label;b.onclick=()=>refineDraft(t,b);tones.appendChild(b);});
    wrap.insertBefore(tones,$g('g-btns'));
  }
  gScroll();
}
async function refineDraft(tone,btn){
  finishTyping();
  if(GUIDE.busy) return; GUIDE.busy=true;
  const cur=$g('g-draft').value.trim(); const old=btn.textContent; btn.textContent='Rewriting…'; orb('think');
  const p='Rewrite this capsule message to be '+tone.ins+'. Keep the same facts and the same first-person voice. Do not add new facts. Keep it under 220 words.\n\nMessage:\n'+cur+'\n\nReply with only JSON like {"draft":"..."}';
  try{
    const r=await guideCall(p,'default');
    if(!r||typeof r.draft!=='string'||!r.draft.trim()) throw {code:'invalid_json'};
    typeInto($g('g-draft'),r.draft.slice(0,2000));
  }catch(e){ orb(null); if(!(e&&e.code==='cancelled')) gBubble('cy','That rewrite didn\'t work. Your draft is unchanged. Try again.','small'); }
  btn.textContent=old; GUIDE.busy=false;
}
function applyDraft(mode){
  finishTyping();
  const text=$g('g-draft').value.trim(); if(!text) return;
  const ta=$g('msg-input');
  ta.value = (mode==='append'&&ta.value.trim()) ? ta.value.trim()+'\n\n'+text : text;
  const ti=$g('title-input'), t=$g('g-title').value.trim(); if(t&&!ti.value.trim()) ti.value=t;
  const ei=$g('emoji-input'); if(GUIDE.res&&GUIDE.res.emoji&&!ei.value.trim()) ei.value=GUIDE.res.emoji;
  const k=guideKind();
  if(k.type==='prediction'){const tabs=document.querySelectorAll('.type-tab'); if(tabs[1]) switchType(tabs[1],'prediction');}
  onMsgInput(ta);
  const n=$g('guide-note'); n.textContent='Draft added. Read it through and change anything so it sounds like you.'; n.style.display='block';
  closeGuide(); ta.focus(); window.scrollTo(0,0);
}
if(window.claude&&claude.use){
  claude.use('sample').then(s=>{ if(s) GUIDE.sample=s; }).catch(()=>{});
}

// ── THAW ──
const THAW={raf:0,last:0,progress:0,holding:false,done:false,locked:false,preview:false,capsule:null,days:0,flakes:[],timers:[],shivered:false};
const HOLD_MS=1600, LOCK_CAP=0.3, RING=779.1;
const $t=id=>document.getElementById(id);

// openThaw() opens the capsule on the detail screen; openThaw({previewAnim}) plays a sample.
function openThaw(opts){
  const preview=!!(opts&&opts.previewAnim);
  const capsule = preview
    ? { id:'preview', title:'Preview: '+CyroLooks.anim(opts.previewAnim).name, animation:opts.previewAnim,
        message:'Dear future me,\n\nThis is how your capsule will open on the day you choose.\n\nA promise that doesn\'t expire.',
        unlockDate:new Date().toISOString(), sealedAt:new Date(Date.now()-365*864e5).toISOString(), media:[] }
    : getCapsules().find(c=>c.id===currentDetailId);
  if(!capsule) return;
  const days=daysUntil(new Date(capsule.unlockDate));
  Object.assign(THAW,{progress:0,holding:false,done:false,preview:!!preview,capsule,days,shivered:false,last:0});
  THAW.locked = days>0 && !preview && !capsule.openedAt;
  const el=$t('thaw');
  el.classList.remove('warm','melt','cracked','letter-in','anim-bloom','anim-aurora','anim-fireworks');
  if(capsule.animation && capsule.animation!=='frost') el.classList.add('anim-'+capsule.animation);
  el.style.setProperty('--thaw-warm', CyroLooks.anim(capsule.animation).warm);
  stopFx();
  $t('thaw-cracks').innerHTML='';
  $t('thaw-ring-fill').style.strokeDashoffset=RING;
  $t('thaw-top').textContent = capsule.title||'Sealed';
  $t('thaw-hint').textContent = THAW.locked ? 'Frozen for '+days+' more day'+(days===1?'':'s') : 'Press and hold to thaw';
  THAW.run=(THAW.run||0)+1;
  releaseMedia('thaw'); $t('tl-media').innerHTML=''; $t('tl-msg').textContent=''; $t('tl-share-st').textContent=''; $t('tl-share-line').value='';
  if(!capsule.lock || capsule.openedAt) fillLetter(capsule); // time-locked ones are filled after drand unlocks them
  growFrost(); initSnow();
  el.classList.add('show');
  cancelAnimationFrame(THAW.raf);
  THAW.raf=requestAnimationFrame(thawTick);
}

function fillLetter(capsule){
  $t('tl-title').textContent=capsule.title||'My capsule';
  $t('tl-msg').textContent=capsule.message||'';
  releaseMedia('thaw'); $t('tl-media').innerHTML='';
  renderMedia($t('tl-media'),capsule,'thaw');
  const held=Math.max(0,Math.floor((Date.now()-new Date(capsule.sealedAt||Date.now()))/86400000));
  $t('tl-foot').textContent = THAW.preview ? 'preview · this is how it will open' : 'opened · held '+held+' day'+(held===1?'':'s')+' … promise kept.';
  $t('tl-kicker').textContent = THAW.preview ? 'Preview' : 'Opened';
}

function closeThaw(){
  THAW.run=(THAW.run||0)+1;
  stopFx();
  THAW.timers.forEach(clearTimeout); THAW.timers=[];
  cancelAnimationFrame(THAW.raf);
  $t('thaw').classList.remove('show');
  releaseMedia('thaw');
  if(THAW.preview) return; // previews go back to wherever they were opened from
  if(currentDetailId) showDetail(currentDetailId);
}

// ── OPENING ANIMATION EFFECTS (engine in assets/js/looks.js) ──
let stopFxFn=()=>{};
function startFx(kind){ stopFx(); stopFxFn=CyroLooks.startFx($t('thaw-fx'), kind, {origin:{x:0.5, y:0.44}}); } // orb centre
function stopFx(){ stopFxFn(); stopFxFn=()=>{}; }

function growFrost(){
  const cv=$t('thaw-frost'), c=cv.getContext('2d'), W=cv.width, R=W/2;
  c.clearRect(0,0,W,W);
  c.lineCap='round'; c.shadowColor='rgba(200,235,250,.9)'; c.shadowBlur=6;
  function branch(x,y,a,len,depth,w){
    const x2=x+Math.cos(a)*len, y2=y+Math.sin(a)*len;
    c.strokeStyle='rgba(215,240,252,'+(0.35+depth*0.1)+')'; c.lineWidth=w;
    c.beginPath(); c.moveTo(x,y); c.lineTo(x2,y2); c.stroke();
    if(depth>0){
      const n=2+(Math.random()<.4?1:0);
      for(let i=0;i<n;i++){
        const side=i%2?1:-1, t=0.45+Math.random()*0.45;
        const bx=x+(x2-x)*t, by=y+(y2-y)*t;
        branch(bx,by,a+side*(0.5+Math.random()*0.5),len*(0.5+Math.random()*0.15),depth-1,w*0.7);
      }
      branch(x2,y2,a+(Math.random()-.5)*0.3,len*0.55,depth-1,w*0.75);
    }
  }
  const N=30;
  for(let i=0;i<N;i++){
    const ang=(i/N)*Math.PI*2+(Math.random()-.5)*0.18;
    const x=R+Math.cos(ang)*R, y=R+Math.sin(ang)*R;
    branch(x,y,ang+Math.PI+(Math.random()-.5)*0.4,38+Math.random()*52,3,2.2);
  }
  // rim haze
  const g=c.createRadialGradient(R,R,R*0.62,R,R,R);
  g.addColorStop(0,'rgba(220,242,252,0)'); g.addColorStop(1,'rgba(220,242,252,.38)');
  c.shadowBlur=0; c.fillStyle=g; c.beginPath(); c.arc(R,R,R,0,Math.PI*2); c.fill();
  // restart grow animation
  cv.style.animation='none'; void cv.offsetWidth; cv.style.animation='';
}

function initSnow(){
  const cv=$t('thaw-snow');
  cv.width=window.innerWidth; cv.height=window.innerHeight;
  THAW.flakes=Array.from({length:90},()=>({
    x:Math.random()*cv.width,y:Math.random()*cv.height,
    r:0.6+Math.random()*1.8,vy:12+Math.random()*28,vx:(Math.random()-.5)*10,ph:Math.random()*6.28
  }));
}

function thawTick(ts){
  if(!$t('thaw').classList.contains('show')) return;
  const dt=THAW.last?Math.min(0.05,(ts-THAW.last)/1000):0.016; THAW.last=ts;
  // snow
  const cv=$t('thaw-snow'), c=cv.getContext('2d');
  c.clearRect(0,0,cv.width,cv.height); c.fillStyle='rgba(255,255,255,.75)';
  for(const f of THAW.flakes){
    f.y+=f.vy*dt; f.x+=(f.vx+Math.sin(ts/1200+f.ph)*8)*dt;
    if(f.y>cv.height+4){f.y=-4;f.x=Math.random()*cv.width;}
    c.globalAlpha=0.35+f.r/3; c.beginPath(); c.arc(f.x,f.y,f.r,0,6.283); c.fill();
  }
  c.globalAlpha=1;
  // hold progress
  if(!THAW.done){
    const cap=THAW.locked?LOCK_CAP:1;
    if(THAW.holding){
      THAW.progress=Math.min(cap,THAW.progress+dt*1000/HOLD_MS);
      if(THAW.locked && THAW.progress>=cap && !THAW.shivered){
        THAW.shivered=true;
        const o=$t('thaw-orb'); o.classList.remove('shiver'); void o.offsetWidth; o.classList.add('shiver');
        $t('thaw-hint').textContent='Still frozen. It opens '+THAW.capsule.unlockLabel+'.';
      }
    } else {
      THAW.progress=Math.max(0,THAW.progress-dt*1000/450);
      if(THAW.progress<0.02) THAW.shivered=false;
    }
    const p=THAW.progress;
    $t('thaw-ring-fill').style.strokeDashoffset=RING*(1-p);
    $t('thaw-orb').style.boxShadow='inset 0 0 40px rgba(255,255,255,'+(0.18+p*0.3)+'),inset 0 -20px 40px rgba(8,15,24,.4),0 0 '+(60+p*70)+'px rgba(143,195,221,'+(0.28+p*0.4)+')';
    if(p>=1) crackOpen();
  }
  THAW.raf=requestAnimationFrame(thawTick);
}

async function crackOpen(){
  THAW.done=true;
  const el=$t('thaw');
  const cap=THAW.capsule;
  if(cap && cap.lock && !cap.openedAt){
    // The device clock says it's time; the drand network has the final word.
    const run=THAW.run;
    $t('thaw-hint').textContent='Checking the date with the drand network…';
    try{
      const opened=await unlockCapsule(cap);
      if(run!==THAW.run) return; // overlay was closed or reopened meanwhile
      THAW.capsule=opened; fillLetter(opened);
    }catch(e){
      if(run!==THAW.run) return;
      THAW.done=false; THAW.holding=false; THAW.progress=0; THAW.shivered=true;
      const o=$t('thaw-orb'); o.classList.remove('shiver'); void o.offsetWidth; o.classList.add('shiver');
      $t('thaw-hint').textContent = e&&e.code==='too-early' ? 'Still frozen. The drand network says it isn\'t '+cap.unlockLabel+' yet.'
        : e&&e.code==='offline' ? 'Cy needs an internet connection to open this. Connect and hold again.'
        : 'Couldn\'t open it right now. Hold again in a moment.';
      return;
    }
  }
  el.classList.add('cracked');
  let svg='';
  for(let i=0;i<8;i++){
    let a=(i/8)*6.283+(Math.random()-.5)*0.5, x=110, y=110, d='M110 110';
    for(let k=0;k<4;k++){
      a+=(Math.random()-.5)*0.7; const l=18+Math.random()*16;
      x+=Math.cos(a)*l; y+=Math.sin(a)*l; d+=' L'+x.toFixed(1)+' '+y.toFixed(1);
    }
    svg+='<path d="'+d+'" pathLength="1" style="animation-delay:'+(i*0.03)+'s"/>';
  }
  $t('thaw-cracks').innerHTML=svg;
  try{ if(navigator.vibrate) navigator.vibrate(40); }catch(e){}
  THAW.timers.push(setTimeout(()=>{
    el.classList.add('warm','melt');
    startFx(THAW.capsule && THAW.capsule.animation);
    $t('thaw-hint').textContent='';
    if(!THAW.preview && THAW.capsule && !THAW.capsule.openedAt){
      const list=getCapsules(), c=list.find(x=>x.id===THAW.capsule.id);
      if(c){ c.openedAt=new Date().toISOString(); try{ saveCapsules(list); }catch(e){} THAW.capsule=c; }
    }
    THAW.timers.push(setTimeout(()=>el.classList.add('letter-in'),900));
  },800));
}


// ── SHARE THE THAW (short vertical clip, never includes the message) ──
const SH_W=1080, SH_H=1920, SH_DUR=6.6;
function shRand(seed){ let s=seed; return ()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; }
const shEase=x=>x<=0?0:x>=1?1:1-Math.pow(1-x,3);
const shClamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const SH_CRYS=(()=>{ const r=shRand(42), out=[]; for(let i=0;i<22;i++){ const a=(i/22)*6.283+(r()-.5)*.3, len=300+r()*380, br=[]; for(let k=0;k<3;k++) br.push({at:.35+k*.2+r()*.08, side:(r()>.5?1:-1), l:.22+r()*.18}); out.push({a,len,br}); } return out; })();
function shDrawFrame(ctx,t,info){
  const W=SH_W,H=SH_H,cx=W/2,cy=H*.46;
  const warm=shEase((t-2.5)/1.1);
  // background
  const g=ctx.createLinearGradient(0,0,0,H); g.addColorStop(0,'#080F18'); g.addColorStop(1,'#13263a');
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  if(warm>0){ const w=ctx.createRadialGradient(cx,cy,0,cx,cy,H*.75); w.addColorStop(0,'rgba(255,196,120,'+(.85*warm)+')'); w.addColorStop(.5,'rgba(214,120,90,'+(.35*warm)+')'); w.addColorStop(1,'rgba(8,15,24,0)'); ctx.fillStyle=w; ctx.fillRect(0,0,W,H); }
  // frost crystals
  const grow=shEase(t/2.3), fade=1-shEase((t-2.5)/.9);
  if(fade>0){
    ctx.save(); ctx.translate(cx,cy); ctx.lineCap='round';
    SH_CRYS.forEach(c=>{
      const L=c.len*grow; ctx.strokeStyle='rgba(168,214,236,'+(.75*fade)+')'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.moveTo(Math.cos(c.a)*110,Math.sin(c.a)*110); ctx.lineTo(Math.cos(c.a)*L,Math.sin(c.a)*L); ctx.stroke();
      c.br.forEach(b=>{ const bx=Math.cos(c.a)*L*b.at, by=Math.sin(c.a)*L*b.at, ba=c.a+b.side*.8, bl=L*b.l*grow; if(L*b.at<130) return;
        ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(bx,by); ctx.lineTo(bx+Math.cos(ba)*bl,by+Math.sin(ba)*bl); ctx.stroke(); });
    });
    ctx.restore();
  }
  // ring + orb
  const prog=shEase(t/2.2);
  ctx.save(); ctx.translate(cx,cy);
  ctx.lineWidth=10; ctx.strokeStyle='rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(0,0,250,0,6.283); ctx.stroke();
  ctx.strokeStyle=warm>0?'rgba(255,226,170,'+(1-.4*warm)+')':'#8FC3DD'; ctx.beginPath(); ctx.arc(0,0,250,-1.5708,-1.5708+6.283*prog); ctx.stroke();
  const orbR=120+(t>2.2&&t<2.6?(t-2.2)*300:0)*(1-warm);
  const og=ctx.createRadialGradient(-30,-30,10,0,0,orbR); og.addColorStop(0,warm>0?'#fff4d8':'#EAF6FC'); og.addColorStop(1,warm>0?'#f3b266':'#5E9FC4');
  ctx.globalAlpha=1-.7*shEase((t-3.4)/.8); ctx.fillStyle=og; ctx.beginPath(); ctx.arc(0,0,orbR,0,6.283); ctx.fill(); ctx.globalAlpha=1;
  // crack lines
  if(t>2.2&&t<3.4){ const r=shRand(7); ctx.strokeStyle='rgba(255,255,255,'+(1-shEase((t-2.6)/.8))+')'; ctx.lineWidth=4; for(let i=0;i<9;i++){ let a=(i/9)*6.283+(r()-.5)*.5,x=0,y=0; ctx.beginPath(); ctx.moveTo(0,0); const reach=shEase((t-2.2)/.35); for(let k=0;k<4;k++){ a+=(r()-.5)*.7; const l=(60+r()*50)*reach; x+=Math.cos(a)*l; y+=Math.sin(a)*l; ctx.lineTo(x,y);} ctx.stroke(); } }
  ctx.restore();
  // text
  ctx.textAlign='center';
  const a1=shClamp((t-.3)/.6,0,1)*(1-shEase((t-2.4)/.4));
  ctx.fillStyle='rgba(255,255,255,'+a1+')'; ctx.font='italic 600 60px Georgia, serif'; ctx.fillText('I sealed this for '+info.to+'.',cx,H*.16);
  ctx.fillStyle='rgba(143,195,221,'+a1+')'; ctx.font='500 40px system-ui, sans-serif'; ctx.fillText(info.sealedLabel+'  ·  “'+info.title+'”',cx,H*.16+66);
  // emoji inside the orb as it opens
  const ae=shEase((t-3.0)/.6);
  if(ae>0){ ctx.globalAlpha=ae; ctx.font='170px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif'; ctx.textBaseline='middle'; ctx.fillText(info.emoji,cx,cy+8); ctx.textBaseline='alphabetic'; ctx.globalAlpha=1; }
  const a2=shEase((t-3.3)/.7);
  ctx.fillStyle='rgba(255,255,255,'+a2+')'; ctx.font='italic 700 112px Georgia, serif'; ctx.fillText('Opened today.',cx,H*.16+20);
  ctx.fillStyle='rgba(255,236,200,'+a2+')'; ctx.font='600 46px system-ui, sans-serif';
  ctx.fillText(info.days>0?'A promise kept for '+info.days+(info.days===1?' day':' days'):'A promise kept',cx,H*.16+100);
  const a3=shEase((t-4.2)/.7);
  if(info.line){ ctx.fillStyle='rgba(255,255,255,'+a3+')'; ctx.font='italic 600 58px Georgia, serif'; shWrap(ctx,'“'+info.line+'”',cx,H*.68,W-220,74,3); }
  const a4=shEase((t-4.9)/.7);
  ctx.fillStyle='rgba(255,255,255,'+a4+')'; ctx.font='italic 700 84px Georgia, serif'; ctx.fillText('Cyro',cx,H*.84);
  ctx.fillStyle='rgba(255,255,255,'+(.85*a4)+')'; ctx.font='500 40px system-ui, sans-serif'; ctx.fillText("A promise that doesn't expire.",cx,H*.84+66);
}
function shInfo(){
  const c=THAW.capsule||{}; const sealed=new Date(c.sealedAt||Date.now()); const d=Math.max(0,Math.round((Date.now()-sealed)/864e5));
  const fmt=x=>x.toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'});
  const ag=$t('tl-share-line'); const line=(ag&&ag.value||'').trim().slice(0,90);
  return {days:d, sealedLabel:fmt(sealed), openedLabel:fmt(new Date()), title:(c.title||'My capsule').slice(0,40), emoji:c.emoji||'✉️', to:c.recipType==='friend'?(c.recipLabel||'a friend'):'myself', line};
}
function shWrap(ctx,text,x,y,maxW,lh,maxLines){
  const words=text.split(/\s+/), lines=[]; let cur='';
  words.forEach(w=>{ const t=cur?cur+' '+w:w; if(ctx.measureText(t).width>maxW&&cur){lines.push(cur);cur=w;} else cur=t; });
  if(cur) lines.push(cur); lines.slice(0,maxLines).forEach((l,i)=>ctx.fillText(l,x,y+i*lh));
}
function shDeliver(blob,name,statusEl){
  const file=new File([blob],name,{type:blob.type});
  const fallback=()=>{ const u=URL.createObjectURL(blob), a=document.createElement('a'); a.href=u; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u),4000); statusEl.textContent='Saved to your downloads.'; };
  if(navigator.canShare && navigator.canShare({files:[file]})){
    navigator.share({files:[file],text:"A promise that doesn't expire. #Cyro"}).then(()=>{statusEl.textContent='Shared.';}).catch(e=>{ if(e&&e.name==='AbortError'){statusEl.textContent='';} else fallback(); });
  } else fallback();
}
let _sharing=false;
async function shareThaw(){
  if(_sharing||!THAW.capsule) return; _sharing=true;
  const btn=$t('tl-share'), st=$t('tl-share-st'); btn.disabled=true; const label=btn.textContent; btn.textContent='Making your clip…'; st.textContent='';
  try{
    const cv=document.createElement('canvas'); cv.width=SH_W; cv.height=SH_H; const ctx=cv.getContext('2d'); const info=shInfo();
    const types=['video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
    const mime=(window.MediaRecorder&&cv.captureStream)?types.find(t=>MediaRecorder.isTypeSupported(t)):null;
    if(!mime){ // fallback: still image of the final frame
      shDrawFrame(ctx,SH_DUR,info); const blob=await new Promise(r=>cv.toBlob(r,'image/png')); shDeliver(blob,'cyro-thaw.png',st);
    } else {
      const rec=new MediaRecorder(cv.captureStream(30),{mimeType:mime,videoBitsPerSecond:4e6}), chunks=[];
      rec.ondataavailable=e=>{ if(e.data&&e.data.size) chunks.push(e.data); };
      const done=new Promise(r=>rec.onstop=r); rec.start(250);
      const t0=performance.now();
      await new Promise(res=>{ (function loop(){ const t=(performance.now()-t0)/1000; shDrawFrame(ctx,Math.min(t,SH_DUR),info); if(t>=SH_DUR+.3) res(); else requestAnimationFrame(loop); })(); });
      rec.stop(); await done;
      const blob=new Blob(chunks,{type:mime.split(';')[0]}); shDeliver(blob,'cyro-thaw.'+(mime.indexOf('mp4')>-1?'mp4':'webm'),st);
    }
  }catch(e){ st.textContent="Couldn't make the clip on this device."; }
  btn.disabled=false; btn.textContent=label; _sharing=false;
}

// hold controls
(function(){
  const stage=$t('thaw-stage');
  const down=e=>{ if(THAW.done) return; e.preventDefault(); THAW.holding=true; $t('thaw-hint').textContent = THAW.locked ? $t('thaw-hint').textContent : 'Keep holding…'; };
  const up=()=>{ THAW.holding=false; if(!THAW.done && !THAW.locked) $t('thaw-hint').textContent='Press and hold to thaw'; };
  stage.addEventListener('pointerdown',down);
  window.addEventListener('pointerup',up);
  window.addEventListener('pointercancel',up);
  stage.addEventListener('keydown',e=>{ if(e.key===' '||e.key==='Enter'){ if(!e.repeat) down(e); } });
  stage.addEventListener('keyup',e=>{ if(e.key===' '||e.key==='Enter') up(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && $t('thaw').classList.contains('show')) closeThaw(); });
  stage.addEventListener('contextmenu',e=>e.preventDefault());
})();

// ── FEEDBACK ──
function getFeedback(){
  const list=readJSON(STORE.feedback, []);
  return Array.isArray(list) ? list : [];
}

function submitFeedback(){
  const type = document.getElementById('fb-type').value;
  const desc = document.getElementById('fb-desc').value.trim();
  const context = document.getElementById('fb-context').value.trim();
  if(!desc) return;
  const list = getFeedback();
  list.push({
    id: Date.now().toString(),
    type, desc, context,
    by: USER ? USER.email : '',
    submittedAt: new Date().toISOString()
  });
  try{ writeJSON(STORE.feedback, list); }catch(e){}
  document.getElementById('fb-type').value = 'bug';
  document.getElementById('fb-desc').value = '';
  document.getElementById('fb-context').value = '';
  go('s-fb-sent');
}

function renderFeedback(){
  const list = getFeedback();
  const container = document.getElementById('fb-list');
  if(!list.length){
    container.innerHTML='<div class="empty-state"><div class="empty-icon">🎉</div><div class="empty-title">No issues yet</div><div class="empty-sub">Nothing reported so far.</div></div>';
    return;
  }
  const TYPE_LABELS = {bug:'🐛 Bug',ux:'😕 Confusing',missing:'❓ Missing',other:'💬 Other'};
  container.innerHTML='';
  list.slice().reverse().forEach(f=>{
    const div=document.createElement('div');
    div.className='capsule-item';
    div.style.cursor='default';
    div.innerHTML=`
      <div class="ci-body" style="min-width:0">
        <div class="ci-date">${esc(TYPE_LABELS[f.type]||f.type)} · ${new Date(f.submittedAt).toLocaleDateString()}</div>
        <div class="ci-title" style="white-space:normal">${esc(f.desc)}</div>
        ${f.context?`<div class="ci-meta">While: ${esc(f.context)}</div>`:''}
        ${f.by?`<div class="ci-meta">From: ${esc(f.by)}</div>`:''}
      </div>`;
    container.appendChild(div);
  });
}

function clearFeedback(){
  if(confirm('Clear all feedback? This cannot be undone.')){
    localStorage.removeItem(STORE.feedback);
    renderFeedback();
  }
}

// ── STREAK ──
const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function updateStreak(){
  const capsules = getCapsules();
  if(!capsules.length) return;
  const sealedMonths = [...new Set(capsules.map(c=>{
    const d = new Date(c.sealedAt);
    return d.getFullYear()+'-'+(d.getMonth()+1);
  }))].sort();
  const streak = {months: sealedMonths, last: sealedMonths[sealedMonths.length-1]};
  try{ writeJSON(STORE.streak, streak); }catch(e){}
  return streak;
}

function renderStreak(){
  const streak = updateStreak();
  if(!streak||!streak.months.length) return;
  const bar = document.getElementById('streak-bar');
  bar.style.display='flex';
  const now = new Date();
  const currentKey = now.getFullYear()+'-'+(now.getMonth()+1);
  let count = 0;
  // count consecutive months ending now
  let check = new Date(now.getFullYear(), now.getMonth(), 1);
  while(true){
    const key = check.getFullYear()+'-'+(check.getMonth()+1);
    if(streak.months.includes(key)){ count++; check.setMonth(check.getMonth()-1); }
    else break;
    if(count>12) break;
  }
  document.getElementById('streak-val').textContent = count;
  // render last 6 months
  const monthsEl = document.getElementById('streak-months');
  monthsEl.innerHTML='';
  for(let i=5;i>=0;i--){
    const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
    const key = d.getFullYear()+'-'+(d.getMonth()+1);
    const isCurrent = key===currentKey;
    const isDone = streak.months.includes(key) && !isCurrent;
    const el = document.createElement('div');
    el.className='streak-month'+(isDone?' done':isCurrent?' current':'');
    el.textContent = MONTHS_SHORT[d.getMonth()];
    monthsEl.appendChild(el);
  }
}

// ── PROGRESS MAP ──
const MILESTONES = [
  {pct:0,  label:'Sealed today', msg:'Cy gave it one last hug before locking it away. It\'s safe now.'},
  {pct:25, label:'25% of the wait', msg:'A quarter of the journey done. Cy is holding steady.'},
  {pct:50, label:'Halfway there', msg:'You\'re at the midpoint. The wait is half over — and so is the anticipation.'},
  {pct:75, label:'75% of the wait', msg:'Almost there. Cy can feel the unlock day getting closer.'},
  {pct:100,label:'Ready to open', msg:'The day has arrived. Cy is ready to hand it back.'},
];

function buildProgressMap(capsule){
  const pct = waitProgress(capsule);

  const map = document.getElementById('detail-progress-map');
  if(!map) return;

  const lineHeight = Math.min(pct, 99);

  let html = `
    <div class="pm-header">
      <div class="pm-title">Cy's journey</div>
      <div class="pm-pct">${pct}%</div>
    </div>
    <div class="pm-track">
      <div class="pm-line"></div>
      <div class="pm-fill" style="height:${lineHeight}%"></div>
  `;

  MILESTONES.forEach((m,i)=>{
    const done = pct > m.pct;
    const current = pct >= m.pct && (i===MILESTONES.length-1 || pct < MILESTONES[i+1].pct);
    const cls = done?'done':current?'current':'';
    html += `
      <div class="pm-node">
        <div class="pm-dot ${cls}">${done?'✓':current?'●':''}</div>
        <div class="pm-content">
          <div class="pm-node-label ${cls}">${m.label}</div>
          ${(done||current)?`<div class="pm-node-msg show">${m.msg}</div>`:''}
        </div>
      </div>`;
  });

  html += '</div>';
  map.innerHTML = html;
}

// ── MILESTONE ALERT BANNER ──
const CY_MESSAGES = [
  {pct:0,  icon:'🔒', title:'Just sealed!', sub:'Cy is holding your capsule safe.'},
  {pct:25, icon:'⏳', title:'A quarter of the way there', sub:'Cy wanted you to know — the wait is 25% done.'},
  {pct:50, icon:'🌊', title:'Halfway there', sub:'Your capsule is at the midpoint. Cy says hi.'},
  {pct:75, icon:'✨', title:'Almost time', sub:'75% of the wait is over. Not long now.'},
  {pct:100,icon:'🎉', title:'Ready to open!', sub:'Your capsule is ready. Tap to reveal it.'},
];

function checkMilestoneAlerts(){
  const capsules = getCapsules();
  if(!capsules.length) return;
  const seen = readJSON(STORE.seen, {});
  for(const c of capsules){
    if(c.openedAt) continue;
    const pct = waitProgress(c);
    // Only the furthest milestone reached matters; earlier ones are marked seen with it.
    const reached = CY_MESSAGES.filter(m=>pct >= m.pct);
    const latest = reached[reached.length-1];
    if(latest && !seen[c.id+'_'+latest.pct]){
      reached.forEach(m=>{ seen[c.id+'_'+m.pct] = true; });
      try{ writeJSON(STORE.seen, seen); }catch(e){}
      showAlert(latest.icon, latest.title, `"${c.title||'My capsule'}" — ${latest.sub}`, c.id);
      return;
    }
  }
}

let alertCapsuleId=null;
function showAlert(icon, title, sub, capsuleId){
  alertCapsuleId = capsuleId || null;
  document.getElementById('ab-icon').textContent = icon;
  document.getElementById('ab-title').textContent = title;
  document.getElementById('ab-sub').textContent = sub;
  document.getElementById('alert-banner').classList.add('show');
}

function dismissAlert(){
  document.getElementById('alert-banner').classList.remove('show');
}
// Tapping a capsule alert opens that capsule.
function onAlertClick(){
  dismissAlert();
  if(alertCapsuleId) showDetail(alertCapsuleId);
}

// ── INIT ──
if(USER){
  adoptLegacyData();
  setupAccountMenu();
  renderCal();
  renderStreak();
  checkMilestoneAlerts();
  // Signed out (or switched account) in another tab: don't keep showing this account's capsules.
  CyroAuth.onSessionChange(()=>location.replace('signin.html?next=cyro-app.html'));
  lockPlainCapsules();
  renderHomePlan();
  window.addEventListener('cyro-purchases', refreshPlanUI);
  if(location.hash==='#plan') go('s-plan');
  // pricing.html sends people here to watch an animation full-screen
  const pv=location.hash.match(/^#preview-(\w+)$/);
  if(pv){ go('s-plan'); openThaw({previewAnim:CyroLooks.anim(pv[1]).id}); history.replaceState(null,'',location.pathname); }
}
