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
    payload:JSON.stringify({content:content, allowed_mentions:{parse:[]}, flags:4})}, 'Discord 通知');
}

function ordersAfter(cursor) {
  const values = [{timestampValue:cursor.time}];
  if (cursor.name) values.push({referenceValue:cursor.name});
  const structuredQuery = {
    from:[{collectionId:'orders'}],
    select:{fields:['created','service','start'].map(fieldPath => ({fieldPath}))},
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
      const service = fields.service.stringValue;
      const start = fields.start.stringValue;
      const id = order.name.split('/').pop();
      const message = ['mou小工坊｜新訂單', '訂單編號：' + (/^[a-zA-Z0-9_-]{1,100}$/.test(id) ? id : '請至後台查看'),
        '服務項目：' + (SERVICES.includes(service) ? service : '請至後台查看'),
        '預約時間：' + (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start) ? start.replace('T',' ') : '請至後台查看'),
        '管理員登入：' + STORE_URL];
      send(url, message.join('\n'));
      props.setProperty('ORDER_CURSOR', JSON.stringify({time:fields.created.timestampValue, name:order.name}));
    }
  } finally { lock.releaseLock(); }
}
