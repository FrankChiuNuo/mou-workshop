'use strict';
const stamp = () => firebase.firestore.FieldValue.serverTimestamp();
const accountRef = uid => store.collection('wallets').doc(uid);
const promoRef = code => store.collection('promos').doc(code);
const quoteRef = id => store.collection('quotes').doc(id);
const funds = ['TWD','HKD'];
const serviceTypes = ['全部','排位模式','娛樂模式／匹配','加頁手記'];
const amounts = (currency, amount) => esc(currency)+' '+Number(amount).toLocaleString('zh-TW');
const snapshotData = snap => snap.exists ? snap.data() : {};
const opt = values => values.map(v=>'<option>'+esc(v)+'</option>').join('');
const field = (title, control) => '<label>'+title+control+'</label>';
const numberBox = (name,min=1) => '<input required type="number" step="1" min="'+min+'" max="1000000" name="'+name+'">';
const submit = label => '<button class="gold submit">'+label+'</button>';
const row = html => '<div class="record">'+html+'</div>';
const timeText = t => t?.toDate?.().toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}) || '';
const orderState = {quoted:'已報價',confirmed:'會員已授權，待客服扣款',paid:'已用餘額付款',refunded:'已退回餘額'};
function demand(test,message){if(!test)throw new Error(message)}
function whole(value,min=1){const n=Number(value);demand(Number.isSafeInteger(n)&&n>=min&&n<=1000000,'金額或數量超出範圍');return n}
function report(e){if(e.code)errorMessage(e);else toast(e.message)}
function onForm(id, action){
 const form=$(id);form.onsubmit=async event=>{
  event.preventDefault();const button=form.querySelector('.submit');if(button.disabled)return;
  button.disabled=true;try{await action(Object.fromEntries(new FormData(form)))}catch(e){report(e)}finally{button.disabled=false}
 };
}
function walletTabs(){return '<div class="tabs">'+['消費記錄','儲值記錄','我的優惠券','兌換代碼'].map(v=>'<button onclick="wallet(\''+v+'\')">'+v+'</button>').join('')+'</div>'}
async function wallet(tab='消費記錄'){
 if(!user)return auth(false);
 const uid=user.uid,w=accountRef(uid);
 try{
 const balance=snapshotData(await w.get());let body='';
 if(tab==='兌換代碼')body='<form id="claimForm">'+field('優惠碼','<input required name="code" maxlength="32">')+submit('領取優惠券')+'</form>';
 else if(tab==='我的優惠券'){
  const list=await w.collection('coupons').get();
  body=(await Promise.all(list.docs.map(async d=>{const p=snapshotData(await promoRef(d.id).get());return row(esc(d.id)+'｜'+(d.data().state==='used'?'已使用':p.active&&p.until?.toMillis()>Date.now()&&p.used<p.limit?'可使用':'已停用、到期或額滿')+'<br>'+promoDescription(p)+'｜'+esc(p.category)+'｜期限 '+esc(timeText(p.until)))}))).join('')||'尚無優惠券';
 }else{
  const list=await w.collection('ledger').orderBy('created','desc').get();
  const credits=tab==='儲值記錄';
  const entries=list.docs.map(d=>d.data()).filter(v=>credits?v.delta>0:v.kind==='訂單付款'&&v.delta<0);
  const totals={TWD:0,HKD:0};
  for(const v of entries)totals[v.currency]+=v.delta;
  const summary=credits?'<details class="record"><summary>查看累積增加餘額</summary><p>'+funds.map(c=>amounts(c,totals[c])).join('　')+'</p></details>':'';
  body=summary+(entries.map(v=>row(esc(timeText(v.created))+'｜'+esc(v.kind)+' '+amounts(v.currency,v.delta)+'<br>'+esc(v.reason||v.source))).join('')||(credits?'尚無增加餘額的紀錄':'尚無扣款訂單'));
 }
 if(user?.uid!==uid)return;
 show('儲值中心','<div class="balance">帳戶餘額<strong>'+amounts('TWD',balance.TWD||0)+'　'+amounts('HKD',balance.HKD||0)+'</strong><button onclick="recharge()">申請儲值</button></div>'+walletTabs()+body);
 if(tab==='兌換代碼')onForm('claimForm',async v=>{
  const code=normalizeCode(v.code),ref=w.collection('coupons').doc(code);
  await store.runTransaction(async tx=>{const existing=await tx.get(ref),p=snapshotData(await tx.get(promoRef(code)));
   demand(!existing.exists,'這個帳戶已領過此券');demand(p.active&&p.until.toMillis()>Date.now()&&p.used<p.limit,'代碼無效、已到期或已額滿');tx.set(ref,{state:'available',claimed:stamp()})});
  await wallet('我的優惠券');
 });
 }catch(e){report(e)}
}
function normalizeCode(input){const code=input.trim().toUpperCase();demand(/^[A-Z0-9_-]{1,32}$/.test(code),'優惠碼限 1–32 個英文字母、數字、底線或連字號');return code}
function recharge(){
 if(!user)return auth(false);
 show('儲值申請','<p>請聯絡 Discord ID：<a href="https://discord.com/users/636140991123816449" target="_blank" rel="noopener noreferrer" style="color:var(--gold);text-decoration:underline">@636140991123816449</a> 取得收款資訊。付款後填寫下表，客服核帳後即會入帳。</p><form id="topupForm">'+field('付款方式','<select name="method">'+opt(['台幣匯款','台幣無卡','AlipayHK','PayMe'])+'</select>')+field('實付金額（原幣整數）',numberBox('amount'))+field('交易參考號或匯款末碼','<input name="reference" required maxlength="80">')+submit('送出核帳申請')+'</form>');
 const ref=store.collection('topups').doc();
 onForm('topupForm',async v=>{const reference=v.reference.trim();demand(reference,'請填寫交易參考號');await ref.set({owner:user.uid,method:v.method,currency:v.method.startsWith('台幣')?'TWD':'HKD',amount:whole(v.amount),reference,state:'pending',created:stamp()});await wallet('儲值記錄')});
}
async function financeAdmin(ticket){
 if(!isAdmin())return;
 if(ticket===undefined)return adminPanel('finance');
 try{
 const [requests,promos]=await Promise.all([store.collection('topups').where('state','==','pending').get(),store.collection('promos').get()]);
 if(!isAdmin())return;
 const queue=requests.docs.map(d=>{const v=d.data();return row(amounts(v.currency,v.amount)+'｜'+esc(v.method)+'｜'+esc(v.reference)+'<br>會員 '+esc(v.owner)+'｜'+esc(timeText(v.created))+'<br><button data-review="'+esc(d.id)+'" data-ok="1">確認已收款並入帳</button> <button data-review="'+esc(d.id)+'">退件</button>')}).join('')||'目前沒有待核款項';
 const list=promos.docs.map(d=>{const p=d.data();return row('<b>'+esc(d.id)+'</b>｜'+promoDescription(p)+'｜已使用 '+p.used+' / '+p.limit+'｜'+esc(p.category)+'<br>到期 '+esc(timeText(p.until))+' <button data-promo="'+esc(d.id)+'" data-active="'+(!p.active)+'">'+(p.active?'停用':'啟用')+'</button>')}).join('');
 if(ticket!==deskRequest||deskTab()!=='finance')return;
 $('deskBody').innerHTML='<h3>待核帳</h3>'+queue+'<h3>優惠碼</h3><button onclick="promoForm()">建立定額優惠碼</button> <button onclick="templateForm()">預設折扣券</button>'+list;
 $('deskBody').querySelectorAll('[data-review]').forEach(b=>b.onclick=async()=>{if(!confirm('確認此筆儲值'+(b.dataset.ok?'已收到款項並入帳？':'退件？')))return;try{await reviewTopup(b.dataset.review,!!b.dataset.ok);await financeAdmin()}catch(e){report(e)}});
 $('deskBody').querySelectorAll('[data-promo]').forEach(b=>b.onclick=async()=>{try{await promoRef(b.dataset.promo).update({active:b.dataset.active==='true'});await financeAdmin()}catch(e){report(e)}});
 }catch(e){report(e)}
}
async function reviewTopup(id,approve){
 const ref=store.collection('topups').doc(id);
 await store.runTransaction(async tx=>{
  const item=snapshotData(await tx.get(ref));demand(item.state==='pending','這筆申請已處理');
  if(approve){const w=accountRef(item.owner),b=snapshotData(await tx.get(w)),n=whole(item.amount);
   tx.set(w,{[item.currency]:(b[item.currency]||0)+n},{merge:true});
   tx.set(w.collection('ledger').doc('topup-'+id),{kind:'儲值',source:id,delta:n,currency:item.currency,created:stamp()});
  }
  tx.update(ref,{state:approve?'approved':'rejected',reviewer:user.uid,reviewed:stamp()});
 });
}
function promoForm(){
 if(!isAdmin())return;
 show('建立優惠碼','<form id="promoForm">'+field('優惠碼','<input required name="code" maxlength="32">')+field('幣別','<select name="currency">'+opt(funds)+'</select>')+field('最低訂單金額',numberBox('minimum',0))+field('固定折抵金額',numberBox('discount'))+field('全站使用次數上限（每會員限一次）',numberBox('limit'))+field('適用服務','<select name="category">'+opt(serviceTypes)+'</select>')+field('最後使用日期（台灣時間）','<input required type="date" name="end">')+submit('建立並啟用')+'</form>');
 onForm('promoForm',async v=>{const ref=promoRef(normalizeCode(v.code)),until=new Date(v.end+'T23:59:59.999+08:00');demand(until.getTime()>Date.now(),'期限需晚於現在');
  const data={currency:v.currency,minimum:whole(v.minimum,0),discount:whole(v.discount),limit:whole(v.limit),category:v.category,until,active:true,used:0};
  await store.runTransaction(async tx=>{demand(!(await tx.get(ref)).exists,'此優惠碼已存在');tx.set(ref,data)});await financeAdmin();
 });
}

function discounted(quote,order,p,claim,now){
 demand(claim.state==='available','請先領取此券，或改選其他券');
 demand(p.active&&p.until.toMillis()>now&&p.used<p.limit,'優惠券已停用、到期或額滿');
 if(p.rate){
  const category=quote.itemKind==='禮物'?'禮物':playModes.includes(order.type)?'陪玩':'其他';
  demand(p.category==='全項目通用'||p.category===category,'這張折扣券不適用於此項目');
  return Math.round(quote.amount*p.rate/100);
 }
 demand(p.currency===quote.currency&&quote.amount>=p.minimum&&(p.category==='全部'||p.category===order.type),'此券不適用於這筆報價');
 return Math.max(0,quote.amount-p.discount);
}
async function orderFinance(id){
 if(!user)return auth(false);
 const uid=user.uid,qr=quoteRef(id),or=store.collection('orders').doc(id);
 try{
  const [os,qs]=await Promise.all([or.get(),qr.get()]);const o=os.data(),q=snapshotData(qs);
  if(!o||user?.uid!==uid)return;
  const open=!['已取消','已完成'].includes(o.status);
  const manage=isAdmin(),mine=o.owner===uid;
  let body=row(esc(o.type)+'｜'+esc(o.service)+'<br>訂單 '+esc(id)+'｜'+esc(o.status));
  if(q.state)body+=row(esc(q.itemKind||'本單服務')+'｜'+esc(orderState[q.state])+'<br>報價 '+amounts(q.currency,q.amount)+(q.total!==undefined?'｜折抵 '+amounts(q.currency,q.amount-q.total)+'｜實付 '+amounts(q.currency,q.total):''));
  else body+=row('等待客服報價');
  if(manage&&open&&(!q.state||q.state==='quoted'))body+='<form id="quoteForm">'+field('報價項目','<select name="itemKind">'+opt(['本單服務','禮物'])+'</select>')+field('報價幣別','<select name="currency">'+opt(funds)+'</select>')+field('訂單原價',numberBox('amount'))+submit('送出報價')+'</form>';
  let choices=[];
  if(mine&&open&&q.state==='quoted'){
   const claims=await accountRef(uid).collection('coupons').where('state','==','available').get();
   for(const claim of claims.docs){const p=snapshotData(await promoRef(claim.id).get());
    let total;try{total=discounted(q,o,p,claim.data(),Date.now())}catch{continue}
    choices.push({code:claim.id,total});
   }
   body+='<form id="consentForm">'+field('選擇優惠券','<select id="couponChoice" name="coupon"><option value="">不使用優惠券</option>'+choices.map((c,i)=>'<option value="'+i+'">'+esc(c.code)+'</option>').join('')+'</select>')+'<p id="quoteTotal"></p>'+submit('同意從餘額支付此金額')+'</form>';
  }
  if(manage&&open&&q.state==='confirmed')body+='<button id="collect">確認扣款</button> <button id="reopen">退回重新確認</button>';
  if(manage&&q.state==='paid')body+='<button id="refund">全額退回錢包</button>';
  if(user?.uid!==uid)return;
  show('報價與付款',body);
  if($('quoteForm')){
   $('quoteForm').elements.itemKind.value=q.itemKind||'本單服務';
   $('quoteForm').elements.currency.value=q.currency||'TWD';$('quoteForm').elements.amount.value=q.amount||'';
   onForm('quoteForm',async v=>{await store.runTransaction(async tx=>{
    const fresh=snapshotData(await tx.get(qr)),order=(await tx.get(or)).data();
    demand(!['已取消','已完成'].includes(order.status)&&(!fresh.state||fresh.state==='quoted'),'訂單狀態已變更');
    tx.set(qr,{owner:o.owner,itemKind:v.itemKind,amount:whole(v.amount),currency:v.currency,state:'quoted',version:(fresh.version||0)+1});
   });await orderFinance(id)});
  }
  if($('consentForm')){
   const chosen=()=>choices[$('couponChoice').value]||{code:'',total:q.amount};
   const preview=()=>{$('quoteTotal').textContent='折抵 '+q.currency+' '+(q.amount-chosen().total)+'，應付 '+q.currency+' '+chosen().total+'。授權後由客服核對扣款。'};
   $('couponChoice').onchange=preview;preview();
   onForm('consentForm',async()=>{const c=chosen();
    await store.runTransaction(async tx=>{const fresh=(await tx.get(qr)).data(),order=(await tx.get(or)).data();
     demand(fresh.state==='quoted'&&fresh.version===q.version&&!['已完成','已取消'].includes(order.status),'報價已變更，請重新開啟');
     const b=snapshotData(await tx.get(accountRef(uid)));demand((b[q.currency]||0)>=c.total,'餘額不足，請先申請儲值');
     tx.update(qr,{state:'confirmed',code:c.code,total:c.total,confirmed:stamp()});
    });await orderFinance(id)});
  }
  for(const action of ['collect','reopen','refund']){
   const b=$(action);if(!b)continue;
   b.onclick=async()=>{if(!confirm(action==='refund'?'確認全額退回餘額並取消訂單？已使用的優惠券仍視為已使用。':b.textContent+'？'))return;b.disabled=true;try{await settle(id,action);await orderFinance(id)}catch(e){report(e);b.disabled=false}};
  }
 }catch(e){report(e)}
}
async function settle(id,action){
 const qr=quoteRef(id),or=store.collection('orders').doc(id);
 await store.runTransaction(async tx=>{
  const q=(await tx.get(qr)).data(),o=(await tx.get(or)).data();
  demand(q&&q.owner===o.owner,'找不到有效報價');
  if(action==='reopen'){demand(q.state==='confirmed','報價狀態已變更');tx.set(qr,{owner:q.owner,itemKind:q.itemKind||'本單服務',currency:q.currency,amount:q.amount,version:q.version+1,state:'quoted'});return}
  const refund=action==='refund';demand(q.state===(refund?'paid':'confirmed'),'這筆款項已處理或尚未授權');
  const w=accountRef(q.owner),balance=snapshotData(await tx.get(w))[q.currency]||0;
  if(!refund){
   demand(!['已取消','已完成'].includes(o.status),'訂單已結束');
   let total=q.amount;
   if(q.code){
    const pr=promoRef(normalizeCode(q.code)),cr=w.collection('coupons').doc(q.code);
    const p=snapshotData(await tx.get(pr)),claim=snapshotData(await tx.get(cr));
    total=discounted(q,o,p,claim,Date.now());demand(total===q.total,'優惠已變更，請退回會員重新確認');
    tx.update(pr,{used:p.used+1});tx.update(cr,{state:'used',order:id,used:stamp()});
   }
   demand(total===q.total&&balance>=total,'授權金額不符或餘額不足');
  }
  const delta=refund?q.total:-q.total;
  tx.set(w,{[q.currency]:balance+delta},{merge:true});
  tx.set(w.collection('ledger').doc((refund?'refund-':'pay-')+id),{kind:refund?'退款':'訂單付款',delta,currency:q.currency,source:id,created:stamp()});
  tx.update(qr,{state:refund?'refunded':'paid',processed:stamp(),operator:user.uid});
  tx.update(or,{status:refund?'已取消':'已接單'});
 });
}
