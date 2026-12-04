const DOCUMENTS = 'projects/mou-workshop/databases/(default)/documents';
const DEFAULT_CHANNEL = '1576626181216804894';
const STORE_URL = 'https://frankchiunuo.github.io/mou-workshop/';
const SERVICES = ['排位模式','聯合狩獵','匹配','語音困難模式','不語音困難模式','語音噩夢模式','不語音噩夢模式','求生者排位','監管者排位相關陪練','其他／客服確認','一般匹配','娛樂模式','自訂陪練','加頁手記服務','日常任務','推理之徑','活動任務'];

function request(url, options, label) {
  let response;
  try {
    response = UrlFetchApp.fetch(url, Object.assign({muteHttpExceptions:true, followRedirects:false}, options));
  } catch (error) {
    throw new Error(label + ' 連線失敗');
  }
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) throw new Error(label + ' HTTP ' + status);
  return JSON.parse(response.getContentText());
}

function webhook(props) {
  const url = (props.getProperty('DISCORD_WEBHOOK_URL') || '').trim();
  if (!/^https:\/\/discord\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(url)) throw new Error('請設定 DISCORD_WEBHOOK_URL');
  const channel = props.getProperty('DISCORD_CHANNEL_ID') || DEFAULT_CHANNEL;
  if (request(url, {}, 'Discord 頻道檢查').channel_id !== channel) throw new Error('Webhook 頻道與設定不符');
  return url;
}

function send(url, content) {
  return request(url + '?wait=true', {method:'post', contentType:'application/json',
    payload:JSON.stringify(typeof content==='string'?{content,allowed_mentions:{parse:[]}}:{embeds:[content],allowed_mentions:{parse:[]}})}, 'Discord 通知');
}

function ordersAfter(cursor) {
  const values = [{timestampValue:cursor.time}];
  if (cursor.name) values.push({referenceValue:cursor.name});
  const structuredQuery = {
    from:[{collectionId:'orders'}],
    select:{fields:['created','service','type','start','end','count','map','guard','companion','payment','status','archived'].map(fieldPath => ({fieldPath}))},
    orderBy:['created','__name__'].map(fieldPath => ({field:{fieldPath}, direction:'ASCENDING'})),
    startAt:{values:values, before:false}, limit:50
  };
  const rows = request('https://firestore.googleapis.com/v1/' + DOCUMENTS + ':runQuery',
    {method:'post', contentType:'application/json', headers:{Authorization:'Bearer ' + ScriptApp.getOAuthToken()},
    payload:JSON.stringify({structuredQuery:structuredQuery})}, 'Firestore 查詢');
  return rows.filter(row => row.document).map(row => row.document);
}

function install() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const cursor = JSON.parse(props.getProperty('ORDER_CURSOR') || 'null') || {time:new Date().toISOString()};
    const url = webhook(props);
    ordersAfter(cursor);
    send(url, 'mou小工坊｜訂單通知連線測試成功');
    if (!props.getProperty('ORDER_CURSOR')) props.setProperty('ORDER_CURSOR', JSON.stringify(cursor));
    if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'notifyOrders')) {
      ScriptApp.newTrigger('notifyOrders').timeBased().everyMinutes(5).create();
    }
  } finally { lock.releaseLock(); }
}

function notifyOrders() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const cursor = props.getProperty('ORDER_CURSOR');
    if (!cursor) throw new Error('請先執行 install');
    const orders = ordersAfter(JSON.parse(cursor));
    if (!orders.length) return;
    const url = webhook(props);
    for (const order of orders) {
      const fields = order.fields;
      if (!fields.archived?.booleanValue && fields.status?.stringValue !== '已取消') {
        send(url, orderEmbed(order));
      }
      props.setProperty('ORDER_CURSOR', JSON.stringify({time:fields.created.timestampValue, name:order.name}));
    }
  } finally { lock.releaseLock(); }
}

function orderEmbed(order) {
  const f=order.fields;
  const safe=(key,options)=>options.includes(f[key]?.stringValue)?f[key].stringValue:'請至後台查看';
  const when=key=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(f[key]?.stringValue)?f[key].stringValue.replace('T',' '):'未提供';
  const id=order.name.split('/').pop();
  const fields=[
    {name:'訂單編號',value:/^[A-Za-z0-9_-]{1,100}$/.test(id)?id:'請至後台查看'},
    {name:'服務項目',value:safe('service',SERVICES),inline:true},
    {name:'陪陪人數',value:['1','2','3'].includes(String(f.count?.integerValue))?f.count.integerValue+' 位':'未提供',inline:true},
    {name:'預約時段（台港時間）',value:when('start')+' ～ '+when('end')},
    {name:'付款方式',value:safe('payment',['港幣 AlipayHK','港幣 PayMe','台幣匯款（首次需要驗證）','台幣無卡（首次需要驗證）']),inline:true},
    {name:'陪陪安排',value:safe('companion',['客服安排','指定','自選']),inline:true}
  ];
  if(f.type?.stringValue==='加頁手記')fields.push({name:'地圖及需求',value:safe('map',['厄運之女','磷光症'])+'｜'+(f.guard?.booleanValue?'需要魔王護':'一般陪玩')});
  return {title:'mou小工坊｜新預約',url:STORE_URL,color:0xd8b77e,fields,timestamp:f.created.timestampValue,footer:{text:'點標題進入網站，再開啟管理後台'}};
}
