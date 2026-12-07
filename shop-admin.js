'use strict';
const campaigns=store.collection('campaigns');
const imageOK=s=>typeof s==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
function campaignBody(c){
 const img=imageOK(c.image)?'<img class="campaignPhoto" src="'+esc(c.image)+'" alt="'+esc(c.title)+'">':'';
 return '<article class="record">'+img+'<h3>'+esc(c.title)+'</h3><p class="campaignText">'+esc(c.body)+'</p></article>';
}
async function loadCampaigns(){
 try{
  const list=await campaigns.where('published','==',true).get();
  $('campaignList').innerHTML=list.docs.sort((a,b)=>a.data().position-b.data().position).map(d=>campaignBody(d.data())).join('');
  $('welcome').hidden=!list.empty;
 }catch(e){console.warn('活動載入失敗',e.code)}
}
async function campaignAdmin(ticket){
 if(!isAdmin())return;
 if(ticket===undefined)return adminPanel('campaigns');
 try{const list=await campaigns.orderBy('position').get();if(!isAdmin())return;
 if(ticket!==deskRequest||deskTab()!=='campaigns')return;
 $('deskBody').innerHTML='<button id="newCampaign">新增活動</button> <button onclick="editPrices()">編輯價目表</button>'+list.docs.map((d,i)=>row(esc(d.data().title)+'｜'+(d.data().published?'展示中':'草稿')+' <button data-edit="'+i+'">編輯</button>')).join('');
 $('newCampaign').onclick=()=>campaignForm(campaigns.doc(),{position:list.size+1});
 $('deskBody').querySelectorAll('[data-edit]').forEach(b=>{const d=list.docs[Number(b.dataset.edit)];b.onclick=()=>campaignForm(d.ref,d.data())});
 }catch(e){report(e)}
}
async function photo(file){
 demand(file.size<=12*1024*1024,'請選擇 12 MB 以內的圖片');
 const bitmap=await createImageBitmap(file);
 try{
 const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
 for(const quality of [0.8,0.65,0.45,0.3]){const encoded=canvas.toDataURL('image/jpeg',quality);if(encoded.length<=480000)return encoded}
 throw new Error('請縮小圖片後重新上傳');
 }finally{bitmap.close()}
}
function campaignForm(ref,c){
 show('編輯活動','<form id="campaignForm">'+field('標題','<input required maxlength="100" name="title" value="'+esc(c.title||'')+'">')+
 field('活動內容','<textarea name="body" maxlength="4000">'+esc(c.body||'')+'</textarea>')+
 field('顯示順序（小的在前）','<input required type="number" name="position" value="'+esc(c.position)+'" min="0" max="99999">')+
 field('活動圖片','<input type="file" name="photo" accept="image/jpeg,image/png,image/webp">')+
 (c.image?'<img class="campaignPhoto" src="'+esc(c.image)+'" alt="目前圖片"><label class="inlineCheck"><input type="checkbox" name="clear">移除目前圖片</label>':'')+
 '<label class="inlineCheck"><input type="checkbox" name="published" '+(c.published?'checked':'')+'>顯示在首頁</label>'+submit('儲存活動')+'</form>');
 onForm('campaignForm',async v=>{const title=v.title.trim();demand(title,'請輸入標題');
 const image=v.photo?.size?await photo(v.photo):v.clear?'':c.image||'';
 await ref.set({title,body:v.body.trim(),position:Number(v.position),image,published:!!v.published,updated:stamp()});
 await loadCampaigns();await campaignAdmin()});
}
async function adjustForm(i){
 if(!isAdmin())return;
 const member=db.users[i],wallet=accountRef(member.uid),ledger=wallet.collection('ledger'),entry=ledger.doc();
 try{const [balance,history]=await Promise.all([wallet.get(),ledger.orderBy('created','desc').get()]);
 if(!isAdmin())return;
 const operatorNames=new Map(db.users.map(m=>[m.uid,m.display]));
 const b=snapshotData(balance);
 show('調整會員餘額',row(esc(member.display)+'｜會員 ID '+esc(member.id)+'<br>'+amounts('TWD',b.TWD||0)+'　'+amounts('HKD',b.HKD||0))+
 '<form id="adjustForm">'+field('幣別','<select name="currency">'+opt(funds)+'</select>')+field('操作','<select name="direction">'+opt(['增加','扣除'])+'</select>')+field('金額',numberBox('amount'))+
 field('異動原因','<input required name="reason" maxlength="200">')+submit('確認調整')+'</form><h3>餘額紀錄</h3>'+
 history.docs.map(d=>{const v=d.data();return row(esc(timeText(v.created))+'｜'+esc(v.kind)+' '+amounts(v.currency,v.delta)+'<br>'+esc(v.reason||v.source)+(v.before!==undefined?'｜'+amounts(v.currency,v.before)+' → '+amounts(v.currency,v.after):'')+(v.operator?'｜操作人 '+esc(operatorNames.get(v.operator)||'無法取得名稱'):''))}).join(''));
 onForm('adjustForm',async v=>{
  const reason=v.reason.trim();demand(reason,'請填寫異動原因');
  const delta=whole(v.amount)*(v.direction==='扣除'?-1:1);if(!confirm(member.display+'：'+v.direction+' '+v.currency+' '+Math.abs(delta)+'？'))return;
  await store.runTransaction(async tx=>{
   const receipt=await tx.get(entry);if(receipt.exists)return;
   const fresh=snapshotData(await tx.get(wallet)),before=fresh[v.currency]||0,after=before+delta;
   demand(Number.isSafeInteger(after)&&after>=0,'餘額不足或超過可用範圍');
   tx.set(wallet,{[v.currency]:after},{merge:true});
   tx.set(entry,{kind:'管理員調整',currency:v.currency,delta,before,after,source:member.id,reason,operator:user.uid,created:stamp()});
  });await adjustForm(i);
 });
 }catch(e){report(e)}
}
const couponTemplates=[
 ...[97,95,93,90,88,85].map(rate=>({category:'陪玩',rate})),
 ...[95,90,85].map(rate=>({category:'禮物',rate})),
 ...[95,90].map(rate=>({category:'全項目通用',rate}))
];
function rateLabel(rate){return (rate%10===0?rate/10:rate)+'折'}
function promoDescription(p){return p.rate?esc(p.category)+rateLabel(p.rate):'滿 '+amounts(p.currency,p.minimum)+' 折 '+amounts(p.currency,p.discount)}
function templateForm(){
 if(!isAdmin())return;
 show('建立折扣券','<form id="templateForm">'+field('預設券種','<select name="template">'+couponTemplates.map((p,i)=>'<option value="'+i+'">'+esc(p.category)+rateLabel(p.rate)+'</option>').join('')+'</select>')+
 field('發給客戶的兌換碼','<input required name="code" maxlength="32">')+field('全站使用次數上限',numberBox('limit'))+field('最後使用日期（台灣時間）','<input type="date" required name="end">')+submit('建立並啟用')+'</form>');
 onForm('templateForm',async v=>{const p=couponTemplates[Number(v.template)],ref=promoRef(normalizeCode(v.code)),until=new Date(v.end+'T23:59:59.999+08:00');
 demand(until>Date.now(),'期限需晚於現在');const limit=whole(v.limit);
 await store.runTransaction(async tx=>{demand(!(await tx.get(ref)).exists,'代碼已存在');tx.set(ref,{...p,until,limit,used:0,active:true,minimum:0,currency:'ALL'})});await financeAdmin()});
}
loadCampaigns();

async function editPrices(mode=playModes[0]){
 if(!isAdmin())return;
 try{
 const ref=store.collection('priceMenus').doc(mode),snap=await ref.get();
 if(!isAdmin())return;
 const lines=snap.exists?snap.data().lines:priceLists[mode];
 show('編輯價目表',field('服務模式','<select id="priceMode">'+opt(playModes)+'</select>')+'<form id="priceForm">'+field('價目（每行一項）','<textarea rows="10" name="lines" required maxlength="4000">'+esc(lines.join('\n'))+'</textarea>')+submit('儲存價目表')+'</form>');
 $('priceMode').value=mode;$('priceMode').onchange=e=>editPrices(e.target.value);
 onForm('priceForm',async v=>{const lines=v.lines.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);demand(lines.length>0&&lines.length<=60,'請填寫 1–60 行');await ref.set({lines,updated:stamp()});toast('價目已儲存');await campaignAdmin()});
 }catch(e){report(e)}
}
