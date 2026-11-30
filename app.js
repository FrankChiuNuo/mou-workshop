'use strict';
firebase.initializeApp({apiKey:"AIzaSyDP8UbgRNvZVLotjKobUs7rTgq6_Fa2-mo",authDomain:"mou-workshop.firebaseapp.com",projectId:"mou-workshop",appId:"1:898881837897:web:afc44e6dfc65a7514d9898"});
const authService=firebase.auth(), store=firebase.firestore();
const $=id=>document.getElementById(id), modal=$('modal');
let user=null, pending=null, timer, adminAccess=false, generation=0, registrationName='';
let db={users:[],orders:[]};
const isAdmin=()=>!!user && adminAccess;
function toast(s){(modal.open?modal:document.body).appendChild($('toast'));$('toast').textContent=s;$('toast').classList.remove('hidden');clearTimeout(timer);timer=setTimeout(()=>$('toast').classList.add('hidden'),3000)}function show(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;if(!modal.open)modal.showModal()}function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}function go(p){document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));['home','play','grind'].forEach(x=>$(x).classList.toggle('hidden',p!=='home'&&p!==x));$('coming').classList.toggle('hidden',!['points','games'].includes(p));$('comingTitle').textContent=p==='points'?'積分區':'小遊戲';if(p!=='home')document.querySelector('nav').scrollIntoView({behavior:'smooth',block:'start'})}function setTheme(v){document.body.classList.toggle('light',v==='light');try{localStorage.setItem('manor-theme',v)}catch(e){}}try{setTheme(localStorage.getItem('manor-theme')||'dark')}catch(e){setTheme('dark')}function settings(){show('網站設定',`<div class="settingrow">外觀主題 <div><button onclick="setTheme('dark')">深色</button> <button onclick="setTheme('light')">淺色</button></div></div><p class="muted">主題偏好會保存在此瀏覽器。</p>`)}function account(){if(!user)return auth(false);show('會員中心',`<div class="balance">會員 ID <strong>${esc(user.id)}</strong><small>由系統生成，由店家管理。</small></div><form onsubmit="rename(event)"><label>顯示名稱<input name="display" required maxlength="30" value="${esc(user.display)}"></label><button class="submit gold">儲存名稱</button></form><div class="settingrow"><button onclick="verifyEmail()">驗證信箱</button><button onclick="historyOrders()">我的訂單</button><button onclick="logout()">登出</button></div>`)}function refresh(){$('accountBtn').textContent=user?user.display:'登入 / 註冊';$('adminBtn').classList.toggle('hidden',!isAdmin())}function auth(reg){show(reg?'註冊會員':'會員登入',`<form onsubmit="authenticate(event,${reg})"><div class="fields"><label class="wide">電子郵件<input type="email" name="account" required maxlength="254" autocomplete="username"></label><label class="wide">密碼<input name="password" type="password" required minlength="6" autocomplete="${reg?'new-password':'current-password'}"></label>${reg?'<label class="wide">顯示名稱<input name="display" required maxlength="30"></label>':''}</div><button class="gold submit">${reg?'建立帳號':'登入'}</button></form><div class="settingrow"><small>請使用電子郵件登入。</small><button onclick="auth(${!reg})">${reg?'已有帳號':'註冊新帳號'}</button></div>`)}function options(arr){return arr.map(x=>`<option>${esc(x)}</option>`).join('')}function order(type){const services={'排位模式':['求生者排位','監管者排位相關陪練','其他／客服確認'],'娛樂模式／匹配':['一般匹配','娛樂模式','自訂陪練','其他／客服確認'],'加頁手記':['加頁手記服務','其他／客服確認'],'代肝委託':['日常任務','推理之徑','活動任務','其他／客服確認']};show(type+'｜下單表單',`<form id="orderForm" onsubmit="submitOrder(event,'${type}')"><div class="fields"><label>板板暱稱<input name="nickname" required value="${esc(user?.display||'')}" placeholder="請輸入暱稱"></label><label>遊戲內 ID<input name="gameId" required placeholder="請輸入遊戲 ID"></label><label>服務項目<select name="service" required>${options(services[type])}</select></label><label>開始時間<input name="start" type="datetime-local" required></label><label class="wide">付款方式<select name="payment" onchange="paymentHint(this)">${options(['港幣 AlipayHK','港幣 PayMe','台幣匯款（首次需要驗證）','台幣無卡（首次需要驗證）'])}</select><small id="payHint"></small></label><label class="wide">陪陪安排<select name="companion" onchange="$('chosen').classList.toggle('hidden',this.selectedIndex===0);$('companionName').required=this.selectedIndex!==0">${options(['客服安排','自選','指定'])}</select></label><label id="chosen" class="wide hidden">陪陪名稱<input id="companionName" name="companionName" placeholder="請輸入欲選擇的陪陪名稱"></label><label class="wide">備註<textarea name="notes" rows="3" placeholder="段位、遊戲需求、其他注意事項（選填）"></textarea></label></div><p class="muted">實際價格與付款由客服確認，網站僅受理預約。</p><button class="gold submit">${user?'送出預約':'登入後送出預約'}</button></form>`)}function paymentHint(s){$('payHint').textContent=s.selectedIndex>=2?'首次使用此付款方式須由客服驗證。':''}function wallet(tab='消費記錄'){let tabs=['消費記錄','儲值記錄','我的優惠券','兌換代碼'];let content=tab==='兌換代碼'?`<form onsubmit="event.preventDefault();toast('此展示版尚未設定有效兌換碼')"><label>優惠／兌換代碼<input required placeholder="輸入代碼"></label><button class="gold submit">兌換</button></form>`:`<div class="record muted">${user?'目前沒有'+tab.replace('我的',''):'請先登入以查看'+tab}</div>`;show('儲值中心',`<div class="balance"><small>帳戶餘額（展示）</small><strong>NT$ 0</strong><button onclick="${user?"recharge()":"auth(false)"}">立即儲值</button></div><div class="tabs">${tabs.map(t=>`<button onclick="wallet('${t}')" ${t===tab?'style="border-color:var(--gold);color:var(--gold)"':''}>${t}</button>`).join('')}</div>${content}`)}function recharge(){show('儲值申請',`<form onsubmit="event.preventDefault();toast('展示版不接受實際儲值')"><label>幣別<select><option>新台幣 TWD</option><option>港幣 HKD</option></select></label><label>儲值金額<input type="number" min="1" required></label><label>付款方式<select>${options(['AlipayHK','PayMe','台幣匯款','台幣無卡'])}</select></label><button class="gold submit">確認儲值申請（展示）</button></form>`)}

const statuses=['待客服確認','待付款','已接單','服務中','已完成','已取消'];
function renderAdmin(tab='orders'){
 if(!isAdmin())return toast('僅限管理員');
 const members=db.users.map(u=>[u.email,u]);
 let body=`<div class="adminstats"><div>會員數<strong>${members.length}</strong></div><div>全部訂單<strong>${db.orders.length}</strong></div><div>待處理<strong>${db.orders.filter(o=>!o.status||o.status==='待客服確認').length}</strong></div></div><div class="tabs"><button onclick="adminPanel('orders')">訂單管理</button><button onclick="adminPanel('members')">會員管理</button></div>`;
 if(tab==='orders')body+=db.orders.length?db.orders.map((o,i)=>`<div class="record"><b>${esc(o.type)}｜${esc(o.service)}</b><p>板板：${esc(o.nickname)}　會員：${esc(o.owner)}<br>遊戲 ID：${esc(o.gameId)}<br>開始：${esc(o.start)}<br>付款：${esc(o.payment)}<br>陪陪：${esc(o.companion)} ${esc(o.companionName)}<br>備註：${esc(o.notes)}<br><small>建立：${esc(o.created)}</small></p><label>訂單狀態<select onchange="updateStatus(${i},this.value)">${statuses.map(v=>`<option ${v===(o.status||statuses[0])?'selected':''}>${v}</option>`).join('')}</select></label></div>`).join(''):'<p class="muted">尚無訂單，可先用一般會員建立訂單。</p>';
 else body+=members.length?members.map(([a,u],i)=>`<div class="record"><b>${esc(u.display)}</b><p>帳號：${esc(a)}</p><form onsubmit="editMember(event,${i})"><label>會員 ID<input name="id" required pattern="[A-Za-z0-9]{8}" maxlength="8" value="${esc(u.id)}"></label><button class="submit">儲存會員 ID</button></form></div>`).join(''):'<p class="muted">尚無一般會員。</p>';
 show('管理後台',body+'<p class="muted">訂單狀態與會員資料已連接 Firestore。</p>');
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
 const serial=++generation; user=null;adminAccess=false;db={users:[],orders:[]};refresh();
 if(!a)return;
 try{
  const data=await profile(a);
  const role=a.emailVerified && (await store.collection('admins').doc(a.uid).get()).exists;
  if(serial!==generation)return;
  user={...data,uid:a.uid}; adminAccess=role;refresh();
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
   const result=await authService.createUserWithEmailAndPassword(v.account.trim(),v.password);
   await result.user.sendEmailVerification();toast('已寄出驗證信');
  }else{registrationName='';await authService.signInWithEmailAndPassword(v.account.trim(),v.password)}
 }catch(err){errorMessage(err)}finally{b.disabled=false}
}
async function verifyEmail(){try{const a=authService.currentUser;await a.reload();if(a.emailVerified){location.reload();return}await a.sendEmailVerification();toast('已寄出驗證信，驗證後請重新整理')}catch(e){errorMessage(e)}}
async function logout(){try{await authService.signOut();pending=null;modal.close();toast('已登出')}catch(e){errorMessage(e)}}
async function rename(e){e.preventDefault();const display=new FormData(e.target).get('display').trim();if(!display)return toast('請輸入顯示名稱');try{await store.collection('members').doc(user.uid).update({display});user.display=display;refresh();toast('名稱已更新')}catch(err){errorMessage(err)}}
async function submitOrder(e,type){
 e.preventDefault();if(!user){pending=type;auth(false);return toast('請先登入，再確認訂單')}
 const f=e.target,button=f.querySelector('.submit');if(button.disabled)return;button.disabled=true;
 try{const values=Object.fromEntries(new FormData(f));await store.collection('orders').add({...values,type,owner:user.uid,created:firebase.firestore.FieldValue.serverTimestamp(),status:statuses[0]});
 show('預約已建立','<p>訂單已送交客服確認。</p><button class="gold submit" onclick="historyOrders()">查看我的訂單</button>')}
 catch(err){errorMessage(err)}finally{button.disabled=false}
}
function records(snap){return snap.docs.map(d=>({...d.data(),key:d.id})).sort((a,b)=>b.created.toMillis()-a.created.toMillis()).map(o=>({...o,created:o.created.toDate().toLocaleString('zh-TW')}))}
async function historyOrders(){if(!user)return auth(false);const serial=generation;try{
 const orders=records(await store.collection('orders').where('owner','==',user.uid).get());if(serial!==generation)return;
 show('我的訂單',orders.map(o=>'<div class="record"><b>'+esc(o.type)+' · '+esc(o.service)+'</b><br>'+esc(o.created)+'｜'+esc(o.status)+'</div>').join('')||'<p>目前沒有訂單。</p>')
 }catch(err){errorMessage(err)}}
async function adminPanel(tab='orders'){
 if(!isAdmin())return toast('僅限管理員');const serial=generation;
 try{const [members,orders]=await Promise.all([store.collection('members').get(),store.collection('orders').get()]);
 if(serial!==generation)return;db={users:members.docs.map(d=>({...d.data(),uid:d.id})),orders:records(orders)};renderAdmin(tab)}catch(err){errorMessage(err)}
}
async function updateStatus(i,status){try{await store.collection('orders').doc(db.orders[i].key).update({status});await adminPanel()}catch(err){errorMessage(err)}}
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

