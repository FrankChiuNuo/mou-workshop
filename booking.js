'use strict';
const playModes = ['排位模式','娛樂模式／匹配','加頁手記'];
const modeServices = {
 '排位模式':['排位模式'],
 '娛樂模式／匹配':['聯合狩獵','匹配'],
 '加頁手記':['語音困難模式','不語音困難模式','語音噩夢模式','不語音噩夢模式']
};
const priceLists = {
 '排位模式':['一般時段｜NT$220／小時／陪','副時段 18:00–19:00、21:00–22:00｜NT$210／小時／陪','段位 50 星以上｜每小時加 NT$20','每多一位板板｜每小時每位陪加 NT$30','02:00–06:00｜每小時每位陪加 NT$10','多陪一律 95 折；排位單陪不包勝。'],
 '娛樂模式／匹配':['聯合狩獵、匹配｜NT$200／小時／陪','每多一位板板｜每小時每位陪加 NT$30','02:00–06:00｜每小時每位陪加 NT$10','多陪一律 95 折。'],
 '加頁手記':['語音單陪｜困難 NT$200／小時，噩夢 NT$220／小時','不語音單陪｜困難 NT$180／小時，噩夢 NT$190／小時','魔王護｜每小時每位陪加 NT$30，包 95% 撤離率','雙護包 100% 撤離；摸金一律保最低 85% 撤離率。','每多一位板板｜每小時加 NT$30','02:00–06:00｜每小時每位陪加 NT$10','多陪皆 95 折，偶有免費小幫手隨機出沒。']
};
let currentPrices={...priceLists};
async function prices(mode){
 try{const snap=await store.collection('priceMenus').doc(mode).get();currentPrices[mode]=snap.exists?snap.data().lines:priceLists[mode]}catch{currentPrices[mode]=priceLists[mode]}
 show(mode+'｜價目表','<p>新台幣（NT$）・台港時間 UTC+8</p>'+currentPrices[mode].map(s=>row(esc(s))).join('')+'<button class="gold submit" id="bookMode">預約服務</button>');
 $('bookMode').onclick=()=>order(mode);
}
function loginEmail(input){
 const name=input.trim().toLowerCase();
 if(name.includes('@')){
  if(name.endsWith('@accounts.mou.invalid'))throw {code:'請輸入自訂帳號名稱'};
  return name;
 }
 if(!/^[a-z0-9_]{3,32}$/.test(name))throw {code:'帳號請用 3–32 個英文字母、數字或底線'};
 return name+'@accounts.mou.invalid';
}

function readTariff(mode, lines){
 const defaults=priceLists[mode];
 if(!Array.isArray(lines)||lines.length!==defaults.length)return null;
 const numbers=[];
 function shape(line,collect){
  return line.trim().replace(/NT\$(\d+)|(\d+) 折/g,(token,price,discount)=>{
   if(collect)numbers.push(Number(price??discount));
   return price===undefined?'# 折':'NT$#';
  });
 }
 for(let i=0;i<defaults.length;i++){
  if(typeof lines[i]!=='string'||shape(lines[i],true)!==shape(defaults[i],false))return null;
 }
 const discount=numbers.pop();
 if(!numbers.every(Number.isSafeInteger)||discount<1||discount>99)return null;
 const factor=discount/(discount<10?10:100);
 if(mode===playModes[0]){
  const [base,secondary,rank,extra,night]=numbers;
  return {base,secondary,rank,extra,night,factor};
 }
 if(mode===playModes[1]){
  const [base,extra,night]=numbers;
  return {base,extra,night,factor};
 }
 const [voiceHard,voiceNight,silentHard,silentNight,guard,extra,night]=numbers;
 return {serviceRates:[voiceHard,silentHard,voiceNight,silentNight],guard,extra,night,factor};
}
// Cumulative minutes in a daily window on the entered UTC+8 wall clock.
function windowMinutes(time,from,to){
 const days=Math.floor(time/1440),minute=time-days*1440;
 return days*(to-from)+Math.max(0,Math.min(minute,to)-from);
}
function estimateOrder(mode,rates,form){
 if(!rates)return '此價目需由客服試算。';
 const start=Date.parse(form.start+'Z')/60000,end=Date.parse(form.end+'Z')/60000;
 if(!Number.isFinite(start)||!Number.isFinite(end))return '選好開始及結束時間後顯示試算。';
 if(end<=start)return '結束時間必須晚於開始時間。';
 const ranked=mode===playModes[0],journal=mode===playModes[2];
 if(ranked&&!form.starTier)return '請選擇本單板板的最高星數區間。';
 const minutes=end-start,helpers=Number(form.count);
 const overlap=(a,b)=>windowMinutes(end,a,b)-windowMinutes(start,a,b);
 const special=ranked?overlap(1080,1140)+overlap(1260,1320):0;
 const base=journal?rates.serviceRates[modeServices[mode].indexOf(form.service)]:rates.base;
 const extra=(form.playerCount-1)*rates.extra*(journal?1:helpers);
 const hourly=(ranked&&form.starTier==='high'?rates.rank*helpers:0)+(journal&&form.guard?rates.guard*helpers:0)+extra;
 const cost=helpers*(base*(minutes-special)+(rates.secondary||0)*special+rates.night*overlap(120,360))+minutes*hourly;
 const total=Math.round(cost/60*(helpers>1?rates.factor:1));
 return '預估 NT$'+total.toLocaleString('zh-TW')+'（'+minutes+' 分鐘・'+form.playerCount+' 位板板・'+helpers+' 位陪陪）';
}

function groupOrder(mode){
 if(!user){pending=mode;auth(false);return}
 const map=mode==='加頁手記',rank=mode==='排位模式';
 show(mode+'｜預約','<form id="groupForm"><div id="players"></div><button type="button" id="addPlayer">＋ 新增板板</button><div class="fields">'+
 (rank?field('本單最高段位','<select required name="starTier"><option value="">請選擇</option><option value="low">未滿 50 星</option><option value="high">50 星以上（含）</option></select>'):field('服務項目','<select name="service">'+opt(modeServices[mode])+'</select>'))+
 (map?field('地圖','<select name="map">'+opt(['厄運之女','磷光症'])+'</select>')+'<label class="inlineCheck"><input type="checkbox" name="guard">需要魔王護服務</label>':'')+
 field('陪陪人數','<select name="count">'+opt([1,2,3])+'</select>')+
 field('開始時間（UTC+8）','<input required type="datetime-local" name="start">')+
 field('結束時間（UTC+8）','<input required type="datetime-local" name="end">')+
 field('付款方式','<select name="payment">'+opt(['港幣 AlipayHK','港幣 PayMe','台幣匯款（首次需要驗證）','台幣無卡（首次需要驗證）'])+'</select>')+
 field('陪陪安排','<select id="arrange" name="companion">'+opt(['客服安排','指定'])+'</select>')+
 '<label id="specific" hidden>指定陪陪名稱<input name="companionName" maxlength="80"></label>'+
 '<label class="wide">備註<textarea name="notes" maxlength="2000" placeholder="遊戲需求、其他事項"></textarea></label></div><div class="record"><strong id="estimateValue" aria-live="polite">正在讀取價目表…</strong><br><small>試算金額非最終價格，需等客服確認。</small></div>'+submit('送出預約')+'</form>');
 const f=$('groupForm');
 let rates=null,loaded=false;
 function currentEstimate(){
  if(!loaded)return '正在讀取價目表…';
  return estimateOrder(mode,rates,{...Object.fromEntries(new FormData(f)),playerCount:f.querySelectorAll('.player').length});
 }
 function refreshEstimate(){f.querySelector('#estimateValue').textContent=currentEstimate()}
 const menuReady=store.collection('priceMenus').doc(mode).get({source:'server'}).then(snap=>{
  rates=readTariff(mode,snap.exists?snap.data().lines:priceLists[mode]);
 }).catch(()=>{rates=null}).finally(()=>{loaded=true;refreshEstimate()});
 f.addEventListener('input',refreshEstimate);f.addEventListener('change',refreshEstimate);
 const maxPlayers=3;
 function refreshAddPlayer(){
  const full=$('players').children.length>=maxPlayers;
  refreshEstimate();
  $('addPlayer').disabled=full;
  $('addPlayer').textContent=full?'已達上限（3 位板板）':'＋ 新增板板（最多 3 位）';
 }
 function addPlayer(){
  if($('players').children.length>=maxPlayers)return;
  const box=document.createElement('fieldset');box.className='player';
  box.innerHTML='<legend>板板資料</legend><div class="fields">'+field('Discord ID','<input required name="discord" maxlength="80">')+field('遊戲內 ID','<input required name="game" maxlength="80">')+(rank?field('段位（含星數）','<input required name="rank" maxlength="60">'):'')+'</div>';
  if($('players').children.length){const b=document.createElement('button');b.type='button';b.textContent='移除此位';b.onclick=()=>{box.remove();refreshAddPlayer()};box.append(b)}
  $('players').append(box);refreshAddPlayer();
 }
 $('addPlayer').onclick=addPlayer;addPlayer();
 $('arrange').onchange=()=>{const on=f.companion.value==='指定';$('specific').hidden=!on;f.companionName.required=on};
 const owner=user.uid;
 let orderRef;
 onForm('groupForm',async v=>{
  demand(user?.uid===owner,'請重新登入');demand(v.end>v.start,'結束時間必須晚於開始時間');
  const players=Array.from(f.querySelectorAll('.player'),box=>({discord:box.querySelector('[name=discord]').value.trim(),game:box.querySelector('[name=game]').value.trim(),rank:rank?box.querySelector('[name=rank]').value.trim():''}));
  demand(players.length>=1&&players.length<=maxPlayers,'每筆預約限 1–3 位板板');
  demand(players.every(p=>p.discord&&p.game&&(!rank||p.rank)),'請填妥每位板板的資料');
  const companionName=v.companion==='指定'?v.companionName.trim():'';
  demand(v.companion!=='指定'||companionName,'請填寫指定陪陪');
  await menuReady;
  const estimate=estimateOrder(mode,rates,{...v,playerCount:players.length});
  if(!orderRef)orderRef=store.collection('orders').doc(reservationCode(mode,v.service));
  await orderRef.set({type:mode,service:v.service||mode,nickname:players[0].discord,gameId:players[0].game,
   players,count:Number(v.count),start:v.start,end:v.end,map:v.map||'',guard:!!v.guard,payment:v.payment,
   companion:v.companion,companionName,notes:v.notes.trim(),owner,created:stamp(),status:statuses[0]});
  show('預約已建立','<div class="record">訂單編號 '+esc(orderRef.id)+'<br><strong>'+esc(estimate)+'</strong><br>試算金額非最終價格，需等客服確認。</div><p>訂單已送交客服確認。</p><button class="submit" onclick="historyOrders()">查看我的訂單</button>');
 });
}
function groupDetails(o){
 if(!Array.isArray(o.players))return '';
 return '<div class="record">'+o.players.map((p,i)=>'板板 '+(i+1)+'｜Discord '+esc(p?.discord)+'｜遊戲 ID '+esc(p?.game)+(p?.rank?'｜段位 '+esc(p.rank):'')).join('<br>')+'<br>陪陪 '+esc(o.count)+' 位｜結束 '+esc(o.end)+(o.map?'<br>地圖 '+esc(o.map)+'｜魔王護 '+(o.guard?'需要':'不需要'):'')+'</div>';
}

function reservationCode(mode,service,now=new Date()){
 const prefix=mode==='排位模式'?'RK':mode==='加頁手記'?'JR':service==='匹配'?'MT':'EN';
 const taipei=new Date(now.getTime()+8*3600000).toISOString();
 const date=taipei.slice(0,10).replace(/-/g,'');
 const clock=taipei.slice(11,19).replace(/:/g,'');
 const suffix=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
 return prefix+'-'+date+'-'+clock+'-'+suffix;
}
