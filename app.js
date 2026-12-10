// 共同行事曆：資料存在 Google 試算表（apps-script/Code.gs），兩個人看同一份
// 部署 Apps Script 後，把網址貼到這裡
const API_URL = 'PASTE_APPS_SCRIPT_URL_HERE';
const TOKEN_KEY = 'shared_calendar_token';   // 後端有設定 TOKEN 時才需要
const CACHE_KEY = 'shared_calendar_cache_v1';

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WHO_CLS = { '精靈': 'elf', '小狐狸': 'fox', '兩人': 'both' };
const WHO_ICON = { '精靈': '🐎', '小狐狸': '🦊', '兩人': '🐎🦊' };
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

const state = { events: [], view: null, sel: null };

// ── 後端 ──
async function api(params) {
  if (!API_URL || API_URL.startsWith('PASTE_')) throw new Error('尚未設定 API_URL');
  let token = '';
  try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { /* ignore */ }
  const qs = new URLSearchParams({ ...params, token }).toString();
  const res = await fetch(API_URL + '?' + qs);
  const data = await res.json();
  if (data.error === 'unauthorized') {
    const t = prompt('請輸入行事曆的存取碼');
    if (t) { try { localStorage.setItem(TOKEN_KEY, t.trim()); } catch (e) { /* ignore */ } return api(params); }
  }
  if (!data.ok) throw new Error(data.error || '未知錯誤');
  return data;
}
function setSync(st, text) { $('syncDot').className = 'dot ' + st; $('syncText').textContent = text; }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2200); }

async function load() {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY)); if (Array.isArray(c)) { state.events = c; render(); } } catch (e) { /* ignore */ }
  setSync('loading', '同步中…');
  try {
    const d = await api({ action: 'list' });
    state.events = d.events || [];
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(state.events)); } catch (e) { /* ignore */ }
    setSync('ok', '已同步 ' + new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }));
    render();
  } catch (err) {
    setSync('err', err.message === '尚未設定 API_URL' ? '尚未連接試算表' : '同步失敗');
  }
}

// ── 重複行程：某一天有沒有這個行程 ──
const dim = (y, m) => new Date(y, m + 1, 0).getDate();
function occursOn(ev, day) {
  const start = parse(ev.date);
  if (day < start) return false;
  const span = ev.end && ev.end > ev.date ? Math.round((parse(ev.end) - start) / 86400000) : 0;
  if (ev.repeat === '每週') return Math.round((day - start) / 86400000) % 7 <= span;
  if (ev.repeat === '每月') return day.getDate() === Math.min(start.getDate(), dim(day.getFullYear(), day.getMonth()));
  if (ev.repeat === '每年') return day.getMonth() === start.getMonth() && day.getDate() === Math.min(start.getDate(), dim(day.getFullYear(), day.getMonth()));
  const diff = Math.round((day - start) / 86400000);
  return diff >= 0 && diff <= span;
}
const eventsOn = day => state.events.filter(ev => occursOn(ev, day)).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
// 下一次發生的日期（找一年內）
function nextOccurrence(ev, from) {
  for (let i = 0; i <= 400; i++) { const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i); if (occursOn(ev, d)) return d; }
  return null;
}
const todayDate = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };

// ── 畫面 ──
function render() {
  if (!state.view) { const t = todayDate(); state.view = new Date(t.getFullYear(), t.getMonth(), 1); state.sel = t; }
  renderCountdowns();
  renderGrid();
  renderDay();
  renderUpcoming();
}

function renderCountdowns() {
  const today = todayDate();
  const list = state.events.filter(ev => ev.anniv).map(ev => ({ ev, d: nextOccurrence(ev, today) })).filter(x => x.d)
    .sort((a, b) => a.d - b.d).slice(0, 4);
  $('countdowns').innerHTML = list.map(({ ev, d }) => {
    const n = Math.round((d - today) / 86400000);
    const years = ev.repeat === '每年' ? d.getFullYear() - parse(ev.date).getFullYear() : 0;
    return `<button type="button" class="cd${n === 0 ? ' today' : ''}" data-id="${esc(ev.id)}">
      <small>${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）${years > 0 ? ` · 第 ${years} 年` : ''}</small><b>${esc(ev.title)}</b>
      <span class="n">${n === 0 ? '就是今天 🎉' : `${n}<small>天後</small>`}</span></button>`;
  }).join('');
}

function renderGrid() {
  const v = state.view, y = v.getFullYear(), m = v.getMonth();
  $('monthTitle').textContent = `${y} 年 ${m + 1} 月`;
  const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay());
  const today = ymd(todayDate()), sel = state.sel ? ymd(state.sel) : '';
  const weeks = Math.ceil((first.getDay() + dim(y, m)) / 7);
  let html = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const evs = eventsOn(d), key = ymd(d);
    const cls = ['cell', d.getMonth() !== m ? 'out' : '', key === today ? 'today' : '', key === sel ? 'sel' : '', d.getDay() % 6 === 0 ? 'wkend' : ''].join(' ');
    html += `<button type="button" class="${cls}" data-day="${key}" aria-label="${d.getMonth() + 1}月${d.getDate()}日，${evs.length} 個行程">
      <span class="d">${d.getDate()}</span>
      ${evs.slice(0, 2).map(ev => `<span class="chip ${WHO_CLS[ev.who] || 'both'}">${ev.anniv ? '💝' : ''}${esc(ev.title)}</span>`).join('')}
      ${evs.length > 2 ? `<span class="more">+${evs.length - 2}</span>` : ''}</button>`;
  }
  $('grid').innerHTML = html;
}

function evRow(ev, day) {
  const sub = [day ? `${day.getMonth() + 1}/${day.getDate()}（${WEEK[day.getDay()]}）` : '', ev.time, ev.repeat !== '無' ? '🔁 ' + ev.repeat : '', ev.note].filter(Boolean).map(esc).join(' · ');
  return `<button type="button" class="ev ${WHO_CLS[ev.who] || 'both'}" data-id="${esc(ev.id)}"><i class="bar"></i>
    <span><b>${esc(ev.title)}</b><small>${WHO_ICON[ev.who] || ''} ${sub}</small></span>
    <span class="tags">${ev.anniv ? '💝' : ''}${ev.remind !== '無' ? '🔔' : ''}</span></button>`;
}
function renderDay() {
  const d = state.sel;
  const isToday = ymd(d) === ymd(todayDate());
  $('dayTitle').textContent = `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEK[d.getDay()]}）${isToday ? '・今天' : ''}`;
  const evs = eventsOn(d);
  $('dayList').innerHTML = evs.length ? evs.map(ev => evRow(ev)).join('') : '<div class="empty">這天沒有行程，點「新增行程」加一個吧 ✨</div>';
}
function renderUpcoming() {
  const t = todayDate(), rows = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i);
    eventsOn(d).forEach(ev => rows.push(evRow(ev, d)));
  }
  $('upcoming').innerHTML = rows.length ? rows.join('') : '<div class="empty">接下來兩週沒有行程 🌿</div>';
}

// ── 表單 ──
function openForm(ev, dateStr) {
  const e = ev || { id: '', title: '', date: dateStr || ymd(state.sel), end: '', time: '', who: '兩人', repeat: '無', remind: '無', anniv: false, note: '' };
  $('mTitle').textContent = ev ? '編輯行程' : '新增行程';
  $('fId').value = e.id; $('fTitle').value = e.title; $('fDate').value = e.date; $('fEnd').value = e.end || '';
  $('fTime').value = e.time || ''; $('fRepeat').value = e.repeat || '無'; $('fRemind').value = e.remind || '無';
  $('fAnniv').checked = !!e.anniv; $('fNote').value = e.note || '';
  setWho(e.who || '兩人');
  $('fDelete').classList.toggle('hidden', !ev);
  $('modal').classList.remove('hidden');
  setTimeout(() => $('fTitle').focus(), 50);
}
function closeForm() { $('modal').classList.add('hidden'); }
function setWho(v) { $('fWho').dataset.v = v; $('fWho').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); }

async function saveForm(e) {
  e.preventDefault();
  const ev = {
    id: $('fId').value, title: $('fTitle').value.trim(), date: $('fDate').value, end: $('fEnd').value, time: $('fTime').value,
    who: $('fWho').dataset.v || '兩人', repeat: $('fRepeat').value, remind: $('fRemind').value, anniv: $('fAnniv').checked, note: $('fNote').value.trim()
  };
  if (!ev.title || !ev.date) return toast('請填標題和日期');
  if (ev.end && ev.end < ev.date) return toast('結束日期不能早於開始日期');
  $('fSave').disabled = true;
  try {
    setSync('loading', '儲存中…');
    const d = await api({ action: 'save', data: JSON.stringify(ev) });
    ev.id = d.id;
    const i = state.events.findIndex(x => x.id === ev.id);
    if (i >= 0) state.events[i] = ev; else state.events.push(ev);
    state.sel = parse(ev.date);
    state.view = new Date(state.sel.getFullYear(), state.sel.getMonth(), 1);
    closeForm(); render(); toast('已儲存 ✓');
    setSync('ok', '已同步');
  } catch (err) { setSync('err', '儲存失敗'); toast('儲存失敗：' + err.message); }
  finally { $('fSave').disabled = false; }
}
async function deleteForm() {
  const id = $('fId').value;
  const ev = state.events.find(x => x.id === id);
  if (!ev || !confirm(`確定刪除「${ev.title}」？${ev.repeat !== '無' ? '（重複的每一次都會刪除）' : ''}`)) return;
  try {
    setSync('loading', '刪除中…');
    await api({ action: 'delete', id });
    state.events = state.events.filter(x => x.id !== id);
    closeForm(); render(); toast('已刪除'); setSync('ok', '已同步');
  } catch (err) { setSync('err', '刪除失敗'); toast('刪除失敗：' + err.message); }
}

// ── 事件 ──
$('prevM').addEventListener('click', () => { state.view = new Date(state.view.getFullYear(), state.view.getMonth() - 1, 1); renderGrid(); });
$('nextM').addEventListener('click', () => { state.view = new Date(state.view.getFullYear(), state.view.getMonth() + 1, 1); renderGrid(); });
$('monthTitle').addEventListener('click', () => { const t = todayDate(); state.view = new Date(t.getFullYear(), t.getMonth(), 1); state.sel = t; render(); });
$('grid').addEventListener('click', e => {
  const c = e.target.closest('[data-day]'); if (!c) return;
  state.sel = parse(c.dataset.day);
  if (state.sel.getMonth() !== state.view.getMonth()) state.view = new Date(state.sel.getFullYear(), state.sel.getMonth(), 1);
  renderGrid(); renderDay();
});
$('grid').addEventListener('dblclick', e => { const c = e.target.closest('[data-day]'); if (c) openForm(null, c.dataset.day); });
['dayList', 'upcoming', 'countdowns'].forEach(id => $(id).addEventListener('click', e => {
  const b = e.target.closest('[data-id]'); if (!b) return;
  const ev = state.events.find(x => x.id === b.dataset.id); if (ev) openForm(ev);
}));
$('addBtn').addEventListener('click', () => openForm(null));
$('mClose').addEventListener('click', closeForm);
$('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeForm(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeForm(); });
$('fWho').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setWho(b.dataset.v); });
$('evForm').addEventListener('submit', saveForm);
$('fDelete').addEventListener('click', deleteForm);
// 左右滑動切換月份
let sx = null;
$('grid').addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
$('grid').addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60) $(dx < 0 ? 'nextM' : 'prevM').click(); });

render();
load();
