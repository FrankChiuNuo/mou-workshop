'use strict';
firebase.initializeApp({apiKey:"AIzaSyDP8UbgRNvZVLotjKobUs7rTgq6_Fa2-mo",authDomain:"mou-workshop.firebaseapp.com",projectId:"mou-workshop",appId:"1:898881837897:web:afc44e6dfc65a7514d9898"});
const authService=firebase.auth(), store=firebase.firestore();
const $=id=>document.getElementById(id), modal=$('modal');
let user=null, pending=null, timer, adminAccess=false, generation=0, registrationName='';
let db={users:[],orders:[]};
const isAdmin=()=>!!user && adminAccess;
function toast(s){(modal.open?modal:document.body).appendChild($('toast'));$('toast').textContent=s;$('toast').classList.remove('hidden');clearTimeout(timer);timer=setTimeout(()=>$('toast').classList.add('hidden'),3000)}function show(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;if(!modal.open)modal.showModal()}function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}function go(p){document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));['home','play'].forEach(x=>$(x).classList.toggle('hidden',p!=='home'&&p!==x));$('coming').classList.toggle('hidden',p!=='points');$('comingTitle').textContent='積分區';if(p!=='home')document.querySelector('nav').scrollIntoView({behavior:'smooth',block:'start'})}function readPref(key,fallback){try{return localStorage.getItem('manor-'+key)||fallback}catch{return fallback}}
const preferenceOptions={
 theme:{label:'外觀主題',values:{dark:'深色',light:'淺色',system:'跟隨系統'}},
 size:{label:'文字大小',values:{normal:'標準',large:'大字'}},
 density:{label:'訂單卡片間距',values:{normal:'標準',compact:'緊湊'}}
};
const systemTheme=window.matchMedia('(prefers-color-scheme: light)');
function applyPreferences(){
 const theme=readPref('theme','dark');
 document.body.classList.toggle('light',theme==='light'||(theme==='system'&&systemTheme.matches));
 document.body.classList.toggle('largeText',readPref('size','normal')==='large');
 document.body.classList.toggle('compactOrders',readPref('density','normal')==='compact');
}
applyPreferences();systemTheme.addEventListener('change',applyPreferences);
function settings(){
 show('網站設定',Object.entries(preferenceOptions).map(([key,pref])=>{
  const current=readPref(key,Object.keys(pref.values)[0]);
  return '<label class="prefRow">'+pref.label+'<select data-pref="'+key+'">'+Object.entries(pref.values).map(([value,label])=>'<option value="'+value+'"'+(current===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
 }).join('')+'<small>設定會儲存在這個瀏覽器。</small>');
 $('modalBody').querySelectorAll('[data-pref]').forEach(select=>select.onchange=()=>{
  try{localStorage.setItem('manor-'+select.dataset.pref,select.value);applyPreferences()}catch{toast('此瀏覽器無法儲存設定')}
 });
}
function account(){if(!user)return auth(false);show('會員中心',`<div class="balance">會員 ID <strong>${esc(user.id)}</strong><small>由系統生成，由店家管理。</small></div><form onsubmit="rename(event)"><label>顯示名稱<input name="display" required maxlength="30" value="${esc(user.display)}"></label><button class="submit gold">儲存名稱</button></form><div class="settingrow">${user.email.endsWith('@accounts.mou.invalid')?'':'<button onclick="verifyEmail()">驗證信箱</button>'}<button onclick="historyOrders()">我的訂單</button><button onclick="logout()">登出</button></div>`)}function refresh(){$('accountBtn').textContent=user?user.display:'登入 / 註冊';$('adminBtn').classList.toggle('hidden',!isAdmin());syncPending()}function auth(reg){show(reg?'註冊會員':'會員登入',`<form onsubmit="authenticate(event,${reg})"><div class="fields"><label class="wide">帳號或電子郵件<input type="text" name="account" required maxlength="254" autocomplete="username"></label><label class="wide">密碼<input name="password" type="password" required minlength="6" autocomplete="${reg?'new-password':'current-password'}"></label>${reg?'<label class="wide">顯示名稱<input name="display" required maxlength="30"></label>':''}</div><button class="gold submit">${reg?'建立帳號':'登入'}</button></form><div class="settingrow"><small>自訂帳號可用 3–32 個英文字母、數字或底線，也可使用電子郵件。</small><button onclick="auth(${!reg})">${reg?'已有帳號':'註冊新帳號'}</button></div>`)}function options(arr){return arr.map(x=>`<option>${esc(x)}</option>`).join('')}function order(type){if(playModes.includes(type))return groupOrder(type);toast('此服務已停止受理')}function paymentHint(s){$('payHint').textContent=s.selectedIndex>=2?'首次使用此付款方式須由客服驗證。':''}const statuses=['待客服確認','待付款','已接單','服務中','已完成','已取消'];

function orderCategory(o){
 if(o.type==='娛樂模式／匹配')return /匹配/.test(o.service)?'匹配模式':'娛樂模式';
 return o.type;
}
function isClosed(status){return status==='已完成'||status==='已取消'}
function searchText(value){return String(value??'').normalize('NFKC').toLowerCase().trim()}
function matchesOrder(o,query){
 const fields=[o.key,o.type,o.service,o.status,o.nickname,o.gameId,o.owner,o.start,o.end,o.map,o.payment,o.companion,o.companionName,o.notes];
 for(const p of o.players||[])fields.push(p.discord,p.game,p.rank);
 const text=searchText(fields.join(' '));
 return searchText(query).split(/\s+/).every(word=>text.includes(word));
}
let stopPending=null,pendingUid='',pendingCount=0;
function syncPending(){
 const uid=isAdmin()?user.uid:'';
 if(pendingUid===uid)return;
 if(stopPending)stopPending();stopPending=null;pendingUid=uid;paintPending(0);
 if(uid)stopPending=store.collection('orders').where('status','==','待客服確認').onSnapshot(s=>{
  if(pendingUid===uid)paintPending(s.docs.filter(d=>!d.data().archived).length);
 },()=>{if(pendingUid===uid)paintPending(0)});
}
function paintPending(n){
 pendingCount=n;
 document.querySelectorAll('[data-pending]').forEach(el=>{
  el.hidden=!n;el.textContent=String(n);el.setAttribute('aria-label',n+' 筆待確認預約');
 });
}
function renderAdmin(tab='orders'){
 if(!isAdmin())return;
 const orders=db.orders, members=db.users;
 const membersView=tab==='members';
 $('deskBody').innerHTML=(membersView?'':'<div class="tabs">'+[['orders','預約訂單'],['history','訂單紀錄'],['trash','已刪除']].map(([key,title])=>'<button aria-pressed="'+(tab===key)+'" onclick="adminPanel(\''+key+'\')">'+title+'</button>').join('')+'</div>')+
 '<div class="orderTools"><label>搜尋<input id="adminSearch" type="search" placeholder="'+(membersView?'會員 ID、名稱或帳號':'訂單編號、Discord ID、遊戲 ID 或內容')+'"></label>'+
 (membersView?'':field('服務分類','<select id="adminCategory">'+opt(['全部','排位模式','娛樂模式','匹配模式','加頁手記'])+'</select>'))+'</div>'+(tab==='history'?'<div class="bulkBar"><label><input type="checkbox" id="selectVisible"> 全選搜尋結果</label><button id="bulkArchive" disabled>移到已刪除</button></div>':'')+'<div id="adminResults"></div>';
 paintPending(pendingCount);
 const results=$('adminResults'),query=$('adminSearch'),category=$('adminCategory');
 function draw(){
  const cards=[];
  if(membersView)members.forEach((m,i)=>{
   if(!searchText([m.id,m.display,m.email,m.uid].join(' ')).includes(searchText(query.value)))return;
   const balance=m.wallet?funds.map(c=>amounts(c,m.wallet[c]||0)).join('　'):'餘額暫時無法讀取';
   cards.push('<details class="memberRow"><summary><span class="memberLine"><strong>'+esc(m.display)+'</strong><small>會員 ID '+esc(m.id)+'</small><span class="memberFunds">'+balance+'</span></span></summary>'+
    '<div class="memberDetails"><p>帳號 '+esc(m.email.replace(/@accounts\.mou\.invalid$/,''))+'</p><button onclick="adjustForm('+i+')">餘額調整與紀錄</button>'+
    '<form onsubmit="editMember(event,'+i+')">'+field('會員 ID','<input name="id" required pattern="[A-Za-z0-9]{8}" maxlength="8" value="'+esc(m.id)+'">')+
    '<button type="submit">儲存會員 ID</button></form></div></details>');
  });
  else orders.forEach((o,i)=>{
   const group=o.archived?'trash':isClosed(o.status)?'history':'orders';
   if(tab!==group||(category.value!=='全部'&&category.value!==orderCategory(o))||!matchesOrder(o,query.value))return;
   const controls=group==='trash'?'<button onclick="archiveOrder('+i+',false)">還原紀錄</button> <button onclick="purgeOrder('+i+')">永久刪除</button>':
    '<button data-order="'+esc(o.key)+'" onclick="orderFinance(this.dataset.order)">報價與收款</button>'+
    (group==='orders'?field('訂單狀態','<select onchange="updateStatus('+i+',this.value)">'+statuses.filter(v=>v!=='已取消').map(v=>'<option '+(v===o.status?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>')+'<button onclick="cancelReservation('+i+')">取消訂單</button>':' <button onclick="archiveOrder('+i+',true)">刪除紀錄</button>');
   const pick=tab==='history'?'<label class="pickOrder"><input type="checkbox" data-pick="'+esc(o.key)+'"> 選取 '+esc(o.key)+'</label>':'';
   cards.push((pick?'<div class="selectableOrder">'+pick:'')+reservationCard(o,controls)+(pick?'</div>':''));
  });
  results.innerHTML=cards.join('')||'<p class="muted">沒有符合條件的紀錄。</p>';
 }
 let busy=false;
 const all=$('selectVisible'),bulk=$('bulkArchive');
 function updateSelection(){
  if(!bulk)return;
  const boxes=Array.from(results.querySelectorAll('[data-pick]')),count=boxes.filter(b=>b.checked).length;
  all.disabled=!boxes.length;all.checked=count>0&&count===boxes.length;all.indeterminate=count>0&&count<boxes.length;
  bulk.disabled=busy||!count;bulk.textContent='移到已刪除'+(count?'（'+count+'）':'');
 }
 if(bulk){
  results.onchange=e=>{if(e.target.matches('[data-pick]'))updateSelection()};
  all.onchange=()=>{results.querySelectorAll('[data-pick]').forEach(b=>b.checked=all.checked);updateSelection()};
  bulk.onclick=async()=>{
   const ids=Array.from(results.querySelectorAll('[data-pick]:checked'),b=>b.dataset.pick);
   if(busy||!ids.length||!confirm('將選取的 '+ids.length+' 筆已結束訂單移到「已刪除」？可個別還原。'))return;
   busy=true;bulk.disabled=true;all.disabled=true;
   let moved=0;
   try{
    while(moved<ids.length){
     const chunk=ids.slice(moved,moved+100),batch=store.batch();
     chunk.forEach(id=>batch.update(store.collection('orders').doc(id),{archived:true}));
     await batch.commit();moved+=chunk.length;
    }
    toast('已移動 '+moved+' 筆訂單');
   }catch(err){toast('已完成 '+moved+' 筆，其餘請重新查核後再試')}
   finally{if(deskTab()==='history')await adminPanel('history')}
  };
 }
 function redraw(){draw();updateSelection()}
 query.oninput=redraw;if(category)category.onchange=redraw;redraw();
}
function cancelReservation(i){if(confirm('確定取消這筆預約？紀錄會移到訂單紀錄。'))updateStatus(i,'已取消')}
async function archiveOrder(i,archive){
 const o=db.orders[i];if(!confirm((archive?'移到已刪除':'還原')+'：'+o.key+'？'))return;
 try{await store.collection('orders').doc(o.key).update({archived:archive});await adminPanel(archive?'history':'trash')}catch(e){errorMessage(e)}
}
async function purgeOrder(i){
 const o=db.orders[i];if(!confirm('永久刪除訂單 '+o.key+'？此操作無法還原。'))return;
 try{await store.runTransaction(async tx=>{
  const ref=store.collection('orders').doc(o.key),current=(await tx.get(ref)).data(),qr=quoteRef(o.key),q=await tx.get(qr);
  demand(current?.archived&&isClosed(current.status),'請先將已結束訂單移到已刪除');
  demand(!q.exists||q.data().state!=='paid','這筆訂單仍有已收款項，可保留於已刪除以供查帳及退款');
  if(q.exists)tx.delete(qr);tx.delete(ref);
 });await adminPanel('trash')}catch(e){report(e)}
}

function errorMessage(e){
 const messages={'auth/invalid-credential':'電子郵件或密碼有誤','auth/email-already-in-use':'此信箱已註冊','auth/weak-password':'密碼強度不足','auth/too-many-requests':'操作過於頻繁，請稍後再試','permission-denied':'沒有操作權限，請重新確認帳戶'};
 toast(messages[e.code] || '操作未完成：'+(e.code||'請檢查網路連線'));
}
async function profile(a){
 const ref=store.collection('members').doc(a.uid);
 return store.runTransaction(async tx=>{
  const snap=await tx.get(ref);
  if(snap.exists)return snap.data();
  const id=Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b%36]).join('');
  const data={email:a.email,id,display:(registrationName||a.email.split('@')[0]).slice(0,30)};
  tx.set(ref,data);tx.set(store.collection('memberIds').doc(id),{uid:a.uid});return data;
 });
}
authService.onAuthStateChanged(async a=>{
 const serial=++generation; user=null;adminAccess=false;db={users:[],orders:[]};refresh();if(location.hash==='#orders')displayOrderPage();if(deskTab())syncDesk();
 if(!a)return;
 try{
  const data=await profile(a);
  const role=a.emailVerified && (await store.collection('admins').doc(a.uid).get()).exists;
  if(serial!==generation)return;
  user={...data,uid:a.uid}; adminAccess=role;refresh();if(location.hash==='#orders')displayOrderPage();if(deskTab())syncDesk();
  if(modal.open && ['會員登入','註冊會員'].includes($('modalTitle').textContent)){
   modal.close();toast('已登入');
   if(pending){const choice=pending;pending=null;order(choice)}
  }
 }catch(e){if(serial===generation)errorMessage(e)}
});
async function authenticate(e,reg){
 e.preventDefault();const f=e.target,b=f.querySelector('button[type=submit],button.submit');
 const v=Object.fromEntries(new FormData(f));b.disabled=true;
 try{
  if(reg){registrationName=v.display.trim();if(!registrationName)return toast('請輸入顯示名稱');
   const result=await authService.createUserWithEmailAndPassword(loginEmail(v.account),v.password);
   if(!result.user.email.endsWith('@accounts.mou.invalid')){await result.user.sendEmailVerification();toast('已寄出驗證信')}
  }else{registrationName='';await authService.signInWithEmailAndPassword(loginEmail(v.account),v.password)}
 }catch(err){errorMessage(err)}finally{b.disabled=false}
}
async function verifyEmail(){try{const a=authService.currentUser;await a.reload();if(a.emailVerified){location.reload();return}await a.sendEmailVerification();toast('已寄出驗證信，驗證後請重新整理')}catch(e){errorMessage(e)}}
async function logout(){try{await authService.signOut();pending=null;modal.close();toast('已登出')}catch(e){errorMessage(e)}}
async function rename(e){e.preventDefault();const display=new FormData(e.target).get('display').trim();if(!display)return toast('請輸入顯示名稱');try{await store.collection('members').doc(user.uid).update({display});user.display=display;refresh();toast('名稱已更新')}catch(err){errorMessage(err)}}
function records(snap){return snap.docs.map(d=>({...d.data(),key:d.id})).sort((a,b)=>b.created.toMillis()-a.created.toMillis()).map(o=>({...o,created:o.created.toDate().toLocaleString('zh-TW')}))}
async function historyTariffs(orders){
 const modes=[...new Set(orders.filter(o=>playModes.includes(o.type)&&o.end).map(o=>o.type))];
 const entries=await Promise.all(modes.map(async mode=>{
  try{
   const snap=await store.collection('priceMenus').doc(mode).get({source:'server'});
   return [mode,readTariff(mode,snap.exists?snap.data().lines:priceLists[mode])];
  }catch{return [mode,null]}
 }));
 return new Map(entries);
}
function historyEstimate(o,tariffs){
 const pending='試算價格：請等客服確認';
 if(!playModes.includes(o.type))return pending;
 if(!o.start||!o.end||!Array.isArray(o.players)||!o.players.length||![1,2,3].includes(o.count))return pending+'（訂單缺少完整計價資料）';
 if(!tariffs.get(o.type)||!modeServices[o.type].includes(o.service))return pending;
 const form={...o,playerCount:o.players.length,starTier:'low'};
 const estimate=tier=>estimateOrder(o.type,tariffs.get(o.type),{...form,starTier:tier});
 if(o.type===playModes[0]){
  // Earlier orders stored free-text ranks but not the selected 50-star tier.
  const stars=o.players.map(p=>String(p?.rank||'').trim().match(/^(?:[^0-9未滿低於以下以上至到-]*?)([0-9]+)\s*星$/u));
  if(stars.some(m=>m&&Number(m[1])>=50))return '依目前價目表試算：'+estimate('high');
  if(stars.some(m=>!m))return '依目前價目表試算：未滿 50 星 '+estimate('low')+'；50 星以上 '+estimate('high');
 }
 return '依目前價目表試算：'+estimate('low');
}
function reservationCard(o,actions,estimate=''){
 const time=value=>String(value||'未填寫').replace('T',' ');
 const fact=(label,value)=>'<div><dt>'+label+'</dt><dd>'+esc(value||'未填寫')+'</dd></div>';
 const players=Array.isArray(o.players)&&o.players.length?o.players:[{discord:o.nickname,game:o.gameId}];
 const details=fact('服務分類',o.type)+fact('陪陪人數',o.count?o.count+' 位':'')+fact('陪陪安排',[o.companion,o.companionName].filter(Boolean).join(' · '))+fact('付款方式',o.payment)+
 (o.map?fact('地圖',o.map)+fact('魔王護',o.guard?'需要':'不需要'):'')+fact('下單時間',o.created)+fact('備註',o.notes||'無');
 return '<details class="orderCard"><summary><strong>'+esc(o.service||o.type)+'</strong><span class="status">'+esc(o.status)+'</span><span class="orderWhen">'+esc(time(o.start))+(o.end?' ～ '+esc(time(o.end)):'')+'</span><small>訂單 '+esc(o.key)+'</small></summary><dl class="orderFacts">'+details+'</dl><b>板板資料</b><ol>'+players.map(p=>'<li>Discord '+esc(p?.discord||'未填寫')+' · 遊戲 ID '+esc(p?.game||'未填寫')+(p?.rank?' · '+esc(p.rank):'')+'</li>').join('')+'</ol>'+(estimate?'<p><strong>'+esc(estimate)+'</strong><br><small>非最終價格，需等客服確認。</small></p>':'')+'<div class="orderActions">'+actions+'</div></details>';
}
function leaveOrderPage(){location.hash='home'}
function historyOrders(){
 if(!user)return auth(false);
 if(modal.open)modal.close();
 if(location.hash==='#orders')displayOrderPage();else location.hash='orders';
}
let orderLoad=0;
async function displayOrderPage(){
 const active=location.hash==='#orders', ticket=++orderLoad;
 document.body.classList.toggle('viewOrders',active);$('orderPage').classList.toggle('hidden',!active);
 const content=$('orderContent');content.replaceChildren();
 if(!active)return;
 if(!user){content.innerHTML='<button onclick="auth(false)">登入查看訂單</button>';return}
 const uid=user.uid;
 content.textContent='讀取訂單中…';
 try{
  const orders=records(await store.collection('orders').where('owner','==',uid).get());
  const tariffs=await historyTariffs(orders);
  if(ticket!==orderLoad||user?.uid!==uid)return;
  content.innerHTML='<div class="orderTools"><label>搜尋訂單<input id="orderSearch" type="search" placeholder="編號、服務、Discord 或遊戲 ID"></label>'+field('狀態','<select id="orderStatus">'+opt(['全部',...statuses])+'</select>')+'</div><div id="orderResults"></div>';
  function draw(){
   const matches=orders.filter(o=>matchesOrder(o,$('orderSearch').value)&&($('orderStatus').value==='全部'||o.status===$('orderStatus').value));
   $('orderResults').innerHTML=matches.map(o=>{
    const index=orders.indexOf(o);
    let actions='<button data-order="'+esc(o.key)+'" onclick="orderFinance(this.dataset.order)">查看報價與付款</button>';
    if(o.status===statuses[0]&&!o.archived)actions+=' <button data-edit="'+index+'">修改預約</button>';
    return reservationCard(o,actions,historyEstimate(o,tariffs));
   }).join('')||'<p>'+ (orders.length?'沒有符合條件的訂單。':'目前沒有訂單。')+'</p>';
  }
  $('orderResults').onclick=e=>{if(e.target.matches('[data-edit]'))editReservation(orders[Number(e.target.dataset.edit)])};
  $('orderSearch').oninput=draw;$('orderStatus').onchange=draw;draw();
 }catch(e){if(ticket===orderLoad){content.textContent='無法讀取訂單。';errorMessage(e)}}
}
window.addEventListener('hashchange',displayOrderPage);
window.addEventListener('DOMContentLoaded',displayOrderPage);
function editReservation(o){
 const slot=(label,name)=>field(label,'<input required type="datetime-local" name="'+name+'" value="'+esc(o[name]||'')+'">');
 show('修改預約','<small>訂單 '+esc(o.key)+'</small><form id="editReservation"><div class="fields">'+slot('開始時間（台灣）','start')+(o.end?slot('結束時間（台灣）','end'):'')+'<label class="wide">備註<textarea name="notes" maxlength="2000">'+esc(o.notes)+'</textarea></label></div>'+submit('儲存修改')+'</form>');
 onForm('editReservation',async v=>{
  const change={start:v.start,notes:v.notes.trim()};
  if(o.end){demand(v.end>v.start,'結束時間必須晚於開始時間');change.end=v.end}
  const ref=store.collection('orders').doc(o.key);
  await store.runTransaction(async tx=>{
   const current=(await tx.get(ref)).data(),quote=await tx.get(quoteRef(o.key));
   demand(current?.owner===user?.uid&&current.status===statuses[0]&&!quote.exists,'這筆訂單已進入處理，請聯絡客服修改');
   demand(Object.keys(change).every(k=>(current[k]||'')===(o[k]||'')),'訂單已更新，請重新開啟後再修改');
   tx.update(ref,change);
  });
  modal.close();await displayOrderPage();toast('已更新預約');
 });
}
const deskNames={orders:'訂單管理',history:'訂單紀錄',trash:'已刪除',members:'會員管理',finance:'儲值與優惠碼',campaigns:'活動管理'};
function deskTab(){
 const hash=location.hash;
 if(hash==='#admin')return 'orders';
 if(!hash.startsWith('#admin/'))return '';
 const tab=hash.slice(7);
 return Object.hasOwn(deskNames,tab)?tab:'orders';
}
let deskRequest=0;
function syncDesk(){
 const tab=deskTab(),ticket=++deskRequest;
 document.body.classList.toggle('viewDesk',!!tab);
 $('desk').hidden=!tab;$('deskBody').replaceChildren();$('deskNav').replaceChildren();
 if(!tab)return;
 if(!isAdmin()){
  $('deskBody').innerHTML=user?'此帳戶沒有管理權限。':'<button onclick="auth(false)">登入管理後台</button>';return;
 }
 $('deskNav').innerHTML=['orders','members','finance','campaigns'].map(k=>{
  const active=(tab==='trash'||tab==='history'?'orders':tab)===k;
  return '<a href="'+(k==='orders'?'#admin':'#admin/'+k)+'"'+(active?' aria-current="page"':'')+'>'+deskNames[k]+(k==='orders'?' <span class="pendingBadge" data-pending hidden></span>':'')+'</a>';
 }).join('');
 paintPending(pendingCount);$('deskBody').textContent='載入中…';
 if(tab==='finance')return financeAdmin(ticket);
 if(tab==='campaigns')return campaignAdmin(ticket);
 return loadAdmin(tab,ticket);
}
function adminPanel(tab='orders'){
 if(!isAdmin())return toast('僅限管理員');
 if(modal.open)modal.close();
 if(deskTab()===tab)return syncDesk();
 location.hash=tab==='orders'?'admin':'admin/'+tab;
}
window.addEventListener('hashchange',syncDesk);
window.addEventListener('DOMContentLoaded',syncDesk);
async function loadAdmin(tab,ticket){
 if(!isAdmin())return toast('僅限管理員');
 const serial=generation, account=authService.currentUser;
 if(!account || account.uid!==user.uid)return toast('登入帳戶已變更，請重新登入');
 const options={source:'server'};
 try{
  const token=await account.getIdTokenResult(true);
  if(serial!==generation||ticket!==deskRequest)return;
  if(token.claims.email_verified!==true){
   show('管理後台','<p>Firebase 的登入憑證尚未確認信箱已驗證。請完成驗證後重新登入。</p>');
   return;
  }
  const role=await store.collection('admins').doc(account.uid).get(options);
  if(serial!==generation||ticket!==deskRequest)return;
  if(!role.exists){
   adminAccess=false;refresh();
   return show('管理後台','<p>目前登入帳戶的管理員文件不存在。請店主核對 admins 集合中的文件 ID。</p><p>UID：'+esc(account.uid)+'</p>');
  }
  const results=await Promise.allSettled([store.collection('members').get(options),store.collection('orders').get(options)]);
  if(serial!==generation||ticket!==deskRequest)return;
  const denied=results.flatMap((result,i)=>result.status==='rejected'&&result.reason?.code==='permission-denied'?[['會員清單（members）','訂單清單（orders）'][i]]:[]);
  if(denied.length){
   return show('管理後台','<p>已確認信箱驗證與管理員文件。Firestore 拒絕讀取：'+denied.join('、')+'。</p><p>請店主核對正式資料庫目前發布的讀取規則。</p><p>UID：'+esc(account.uid)+'</p>');
  }
  const failed=results.find(result=>result.status==='rejected');if(failed)throw failed.reason;
  const [members,orders]=results.map(result=>result.value);
  db={users:members.docs.map(d=>({...d.data(),uid:d.id})),orders:records(orders)};
  if(tab==='members'){
   await Promise.all(db.users.map(async m=>{
    try{const snap=await accountRef(m.uid).get(options);m.wallet=snap.exists?snap.data():{}}catch{m.wallet=null}
   }));
   if(serial!==generation||ticket!==deskRequest)return;
  }
  renderAdmin(tab);
 }catch(err){if(serial===generation&&ticket===deskRequest){$('deskBody').textContent='無法載入管理資料，請重新整理。';errorMessage(err)}}
}
async function updateStatus(i,status){
 const id=db.orders[i].key,order=store.collection('orders').doc(id);
 try{await store.runTransaction(async tx=>{
  const q=(await tx.get(quoteRef(id))).data();
  if(status==='已取消'&&q?.state==='paid')throw {code:'請從報價與收款辦理全額退款'};
  if(q?.state==='refunded'&&status!=='已取消')throw {code:'已退款訂單無法重新開啟'};
  tx.update(order,{status});
 });await adminPanel()}catch(err){await adminPanel();errorMessage(err)}
}
async function editMember(e,i){
 e.preventDefault();const u=db.users[i],id=new FormData(e.target).get('id').trim().toUpperCase();
 if(id===u.id)return toast('會員 ID 已是此值');
 try{await store.runTransaction(async tx=>{
  const ref=store.collection('members').doc(u.uid), ids=store.collection('memberIds');
  const member=await tx.get(ref),taken=await tx.get(ids.doc(id));
  if(taken.exists)throw {code:'會員 ID 已存在'};
  tx.delete(ids.doc(member.data().id));tx.set(ids.doc(id),{uid:u.uid});tx.update(ref,{id});
 });await adminPanel('members')}catch(err){errorMessage(err)}
}

