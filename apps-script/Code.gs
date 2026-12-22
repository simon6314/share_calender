// 共同行事曆後端（綁定在新的 Google 試算表上：試算表 → 擴充功能 → Apps Script）
// 部署：部署 → 新增部署作業 → 網頁應用程式（執行身分：我；存取權：任何人）→ 把網址貼到 app.js 的 API_URL
// 指令碼屬性（專案設定 → 指令碼屬性）：
//   LINE_TOKEN、GROUP_ID：LINE 提醒用，可以直接沿用帳單管理專案的同一組值
//   TOKEN（必填）：自己取一組密碼，網頁第一次開啟要輸入才能讀寫；沒設定的話一律拒絕
// LINE 提醒：設定好屬性後，在編輯器執行一次 installReminderTrigger()，之後每天早上 8 點自動檢查

const EVENT_SHEET = '行程';
const HEADERS = ['id', '標題', '日期', '結束日期', '時間', '誰', '重複', '提醒', '紀念日', '備註', '更新時間'];
const TZ = 'Asia/Taipei';

function doGet(e) {
  const p = (e && e.parameter) || {};
  let result;
  try {
    result = handle(p);
  } catch (err) {
    result = { ok: false, error: String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function handle(p) {
  const expected = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!expected) return { ok: false, error: 'no_token' };   // 沒設密碼就不放行，避免行程公開
  if (String(p.token || '') !== expected) return { ok: false, error: 'unauthorized' };
  sheet_();
  if (p.action === 'list') return { ok: true, events: readEvents_() };
  if (p.action === 'save') return withLock_(() => saveEvent_(JSON.parse(p.data || '{}')));
  if (p.action === 'delete') return withLock_(() => deleteEvent_(String(p.id || '')));
  return { ok: false, error: '未知的 action：' + p.action };
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(EVENT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(EVENT_SHEET);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sh.getRange('A:E').setNumberFormat('@');   // id、日期、時間都當文字存，避免被轉成日期格式
    sh.setFrozenRows(1);
  }
  return sh;
}

const fmtDate_ = v => (v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v || ''));
const fmtTime_ = v => (v instanceof Date ? Utilities.formatDate(v, TZ, 'HH:mm') : String(v || ''));

function readEvents_() {
  const values = sheet_().getDataRange().getValues();
  const out = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (!r[0]) continue;
    out.push({
      id: String(r[0]), title: String(r[1] || ''), date: fmtDate_(r[2]), end: fmtDate_(r[3]), time: fmtTime_(r[4]),
      who: String(r[5] || '兩人'), repeat: String(r[6] || '無'), remind: String(r[7] || '無'),
      anniv: r[8] === true || String(r[8]).toUpperCase() === 'TRUE', note: String(r[9] || '')
    });
  }
  return out;
}

function rowOf_(ev) {
  return [ev.id, ev.title || '', ev.date || '', ev.end || '', ev.time || '', ev.who || '兩人', ev.repeat || '無',
    ev.remind || '無', !!ev.anniv, ev.note || '', Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm')];
}

function saveEvent_(ev) {
  if (!ev.title || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date || '')) return { ok: false, error: '缺少標題或日期' };
  const sh = sheet_();
  if (!ev.id) ev.id = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(r => String(r[0]));
  const idx = ids.indexOf(String(ev.id));
  if (idx > 0) sh.getRange(idx + 1, 1, 1, HEADERS.length).setValues([rowOf_(ev)]);
  else sh.appendRow(rowOf_(ev));
  return { ok: true, id: ev.id };
}

function deleteEvent_(id) {
  const sh = sheet_();
  const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(r => String(r[0]));
  const idx = ids.indexOf(id);
  if (idx > 0) sh.deleteRow(idx + 1);
  return { ok: true };
}

// ══════════════ 重複行程：某一天是否有這個行程 ══════════════
function ymd_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function parse_(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function daysInMonth_(y, m) { return new Date(y, m + 1, 0).getDate(); }   // m 從 0 開始
function occursOn_(ev, day) {   // day: Date（當天 00:00）
  const start = parse_(ev.date);
  if (day < start) return false;
  const endSpan = ev.end && ev.end > ev.date ? Math.round((parse_(ev.end) - start) / 86400000) : 0;
  const same = (a, b) => a.getTime() === b.getTime();
  if (ev.repeat === '每週') return Math.round((day - start) / 86400000) % 7 <= endSpan;
  if (ev.repeat === '每月') {
    const d = Math.min(start.getDate(), daysInMonth_(day.getFullYear(), day.getMonth()));
    return same(day, new Date(day.getFullYear(), day.getMonth(), d));
  }
  if (ev.repeat === '每年') {
    if (day.getMonth() !== start.getMonth()) return false;
    const d = Math.min(start.getDate(), daysInMonth_(day.getFullYear(), day.getMonth()));
    return day.getDate() === d;
  }
  const diff = Math.round((day - start) / 86400000);
  return diff >= 0 && diff <= endSpan;
}

// ══════════════ LINE 提醒 ══════════════
function pushLine_(text) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('LINE_TOKEN');
  const to = props.getProperty('GROUP_ID');
  if (!token || !to) throw new Error('缺少指令碼屬性 LINE_TOKEN 或 GROUP_ID');
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: text }] }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('LINE 推播失敗：' + res.getContentText());
}

// 每天早上 8 點：今天的行程（提醒設「當天」）、明天的行程（提醒設「前一天」）、紀念日倒數（30、7、1 天前與當天）
function dailyReminder() {
  const events = readEvents_();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today.getTime() + 86400000);
  const whoIcon = w => (w === '精靈' ? '🐎' : w === '小狐狸' ? '🦊' : '🐎🦊');
  const line = ev => `${whoIcon(ev.who)} ${ev.time ? ev.time + ' ' : ''}${ev.title}`;
  const todayList = events.filter(ev => ev.remind === '當天' && occursOn_(ev, today));
  const tomorrowList = events.filter(ev => ev.remind === '前一天' && occursOn_(ev, tomorrow));
  const msgs = [];
  if (todayList.length) msgs.push('📅 今天\n' + todayList.map(line).join('\n'));
  if (tomorrowList.length) msgs.push('🔔 明天\n' + tomorrowList.map(line).join('\n'));
  // 紀念日倒數
  const annivMsgs = [];
  events.filter(ev => ev.anniv).forEach(ev => {
    for (const n of [30, 7, 1, 0]) {
      const d = new Date(today.getTime() + n * 86400000);
      if (occursOn_(ev, d) && (ev.repeat !== '無' || ymd_(d) === ev.date)) {
        annivMsgs.push(n === 0 ? `🎉 今天是「${ev.title}」！` : `💝 再 ${n} 天就是「${ev.title}」`);
        break;
      }
    }
  });
  if (annivMsgs.length) msgs.push(annivMsgs.join('\n'));
  if (msgs.length) pushLine_('🗓️ 共同行事曆\n' + msgs.join('\n\n'));
}

function installReminderTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'dailyReminder') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyReminder').timeBased().everyDays(1).atHour(8).inTimezone(TZ).create();
}
