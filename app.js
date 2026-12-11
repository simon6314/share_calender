// 共同行事曆：資料存在 Google 試算表（apps-script/Code.gs），兩個人看同一份
// 部署 Apps Script 後，把網址貼到這裡
const API_URL = 'https://script.google.com/macros/s/AKfycbw129HFFcfTrGLRf6Vu1b3_3Cyo13ASKh2ytmDILx5ujwNxFRFU1vtNyJlE5DgOB6kX/exec';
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

// 吉祥物（沿用共同帳本的精靈小馬、小狐狸）
function charSvg(kind) {
  if (kind === 'fox') {
    return `
      <g class="m-char m-fox">
        <path class="m-tail" d="M58 66 Q82 60 76 38 Q72 50 62 54 Z" fill="#f4a261"/>
        <path class="m-tail" d="M76 38 Q80 46 74 52 Q72 46 76 38 Z" fill="#fff6ec"/>
        <ellipse cx="40" cy="70" rx="19" ry="16" fill="#f4a261"/>
        <ellipse cx="40" cy="74" rx="10" ry="11" fill="#fff6ec"/>
        <g class="m-head">
          <path d="M19 26 L14 4 L34 16 Z" fill="#f4a261"/>
          <path d="M61 26 L66 4 L46 16 Z" fill="#f4a261"/>
          <path d="M19.5 20 L17 9 L27 15 Z" fill="#5b3a29"/>
          <path d="M60.5 20 L63 9 L53 15 Z" fill="#5b3a29"/>
          <ellipse cx="40" cy="36" rx="24" ry="19" fill="#f6ad6d"/>
          <path d="M16 36 Q26 52 40 45 Q54 52 64 36 Q63 56 40 56 Q17 56 16 36 Z" fill="#fff6ec"/>
          <g class="m-eye"><circle cx="30.5" cy="34.5" r="3.2" fill="#3b2f2f"/><circle cx="31.6" cy="33.4" r="1.1" fill="#fff"/><circle cx="49.5" cy="34.5" r="3.2" fill="#3b2f2f"/><circle cx="50.6" cy="33.4" r="1.1" fill="#fff"/></g>
          <g class="m-eye-closed"><path d="M26.9 34.5 Q30.5 37.7 34.1 34.5" fill="none" stroke="#3b2f2f" stroke-width="1.8" stroke-linecap="round"/><path d="M45.9 34.5 Q49.5 37.7 53.1 34.5" fill="none" stroke="#3b2f2f" stroke-width="1.8" stroke-linecap="round"/></g>
          <ellipse cx="40" cy="43.5" rx="3" ry="2.2" fill="#3b2f2f"/>
          <path d="M36 47.5 Q40 51 44 47.5" fill="none" stroke="#3b2f2f" stroke-width="1.4" stroke-linecap="round"/>
          <ellipse cx="23.5" cy="42" rx="4" ry="2.4" fill="#ff9fb0" opacity="0.6"/>
          <ellipse cx="56.5" cy="42" rx="4" ry="2.4" fill="#ff9fb0" opacity="0.6"/>
        </g>
      </g>`;
  }
  // 精靈：可愛的小馬（奶油色身體、頭頂黑色瀏海、咖啡色尾巴、額頭白斑、大鼻子）
  return `
    <g class="m-char m-elf">
      <path class="m-tail" d="M57 66 Q80 62 77 84 Q70 76 66 80 Q66 72 57 72 Z" fill="#9a6440"/>
      <ellipse cx="40" cy="70" rx="19" ry="15.5" fill="#f6dcb9"/>
      <ellipse cx="40" cy="74" rx="10" ry="10.5" fill="#fff3e0"/>
      <rect x="27" y="79" width="10" height="8" rx="3.5" fill="#f6dcb9"/><rect x="43" y="79" width="10" height="8" rx="3.5" fill="#f6dcb9"/>
      <rect x="27" y="83.5" width="10" height="4" rx="2" fill="#8d6a55"/><rect x="43" y="83.5" width="10" height="4" rx="2" fill="#8d6a55"/>
      <g class="m-head">
        <path d="M22 20 L19 1 L34 12 Z" fill="#f6dcb9"/>
        <path d="M58 20 L61 1 L46 12 Z" fill="#f6dcb9"/>
        <path d="M23.5 15 L22 6.5 L29 11.5 Z" fill="#ffc9d6"/>
        <path d="M56.5 15 L58 6.5 L51 11.5 Z" fill="#ffc9d6"/>
        <ellipse cx="40" cy="31" rx="20" ry="18" fill="#f6dcb9"/>
        <path d="M36.5 15 Q40 13 43.5 15 L45 36 Q40 38 35 36 Z" fill="#fffaf2"/>
        <ellipse cx="40" cy="47" rx="16.5" ry="11.5" fill="#fff1e2"/>
        <path d="M27 14 Q38 2 51 9 Q44 10 41 17 Q36 12 33 22 Q29 18 27 14 Z" fill="#2e2a30"/>
        <path d="M33 10 Q40 5 47 9 Q41 9 38 13 Z" fill="#5a5360"/>
        <g class="m-eye"><circle cx="28" cy="32" r="3.5" fill="#2f3b45"/><circle cx="29.2" cy="30.8" r="1.2" fill="#fff"/><circle cx="52" cy="32" r="3.5" fill="#2f3b45"/><circle cx="53.2" cy="30.8" r="1.2" fill="#fff"/></g>
        <g class="m-eye-closed"><path d="M24.2 32 Q28 35.2 31.8 32" fill="none" stroke="#2f3b45" stroke-width="1.9" stroke-linecap="round"/><path d="M48.2 32 Q52 35.2 55.8 32" fill="none" stroke="#2f3b45" stroke-width="1.9" stroke-linecap="round"/></g>
        <ellipse cx="34" cy="46" rx="1.8" ry="2.6" fill="#d19a86"/><ellipse cx="46" cy="46" rx="1.8" ry="2.6" fill="#d19a86"/>
        <path d="M35.5 52 Q40 55.4 44.5 52" fill="none" stroke="#b9728a" stroke-width="1.4" stroke-linecap="round"/>
        <ellipse cx="22.5" cy="40" rx="3.6" ry="2.2" fill="#ff9fb0" opacity="0.6"/>
        <ellipse cx="57.5" cy="40" rx="3.6" ry="2.2" fill="#ff9fb0" opacity="0.6"/>
      </g>
    </g>`;
}

// ── 活潑小元素 ──
// 標題關鍵字 → 小圖示
const KEY_EMOJI = [
  [/生日|壽/, '🎂'], [/尾牙|春酒/, '🍻'], [/舞台劇|音樂劇|話劇|戲劇|看戲|劇場|劇團|歌劇/, '🎭'], [/老家|回.{0,3}家|娘家|婆家|老婆家|老公家|返鄉|回鄉|回桃園|回苗栗|探親/, '🏡'], [/結婚|婚禮|紀念|交往/, '💍'], [/牙/, '🦷'], [/醫|診|健檢|檢查|打針|疫苗/, '🏥'],
  [/飛|機場|出國|日本|韓國|旅|飯店|住宿|露營/, '✈️'], [/火車|高鐵|客運/, '🚄'], [/聖誕/, '🎄'], [/過年|春節|除夕|年夜/, '🧧'],
  [/火鍋/, '🍲'], [/咖啡|下午茶/, '☕'], [/吃|餐|飯|尾牙|春酒|聚|約會|燒肉|拉麵/, '🍽️'], [/電影/, '🎬'], [/演唱會|音樂|KTV/i, '🎤'],
  [/垃圾|回收/, '🗑️'], [/房貸|房租|繳|帳單|費|信用卡/, '💸'], [/會議|開會|上班|出差|報告/, '💼'],
  [/運動|健身|跑|游泳|球|爬山|登山/, '🏃'], [/剪髮|美容|美甲|按摩/, '💇'], [/寵物|狗|貓|柴/, '🐾'],
  [/搬家/, '📦'], [/買|購物|逛/, '🛍️'], [/考試|課|上課|讀書/, '📚'], [/打掃|整理/, '🧹'], [/洗車|保養|驗車/, '🚗'],
];
function evEmoji(ev) {
  for (const [re, e] of KEY_EMOJI) if (re.test(ev.title)) return e;
  return ev.anniv ? '💝' : '';
}
// 每個月的季節裝飾與主題色
const MONTH_DECO = [
  ['🧧', '🎆', '#e11d48'], ['🏮', '💝', '#db2777'], ['🌸', '🌱', '#ec4899'], ['🌷', '☔', '#8b5cf6'],
  ['🍃', '🌿', '#10b981'], ['🍉', '☀️', '#f59e0b'], ['🏖️', '🍧', '#06b6d4'], ['🎐', '🌻', '#eab308'],
  ['🍁', '🥮', '#f97316'], ['🎃', '🍂', '#ea580c'], ['🍂', '☕', '#b45309'], ['❄️', '🎄', '#0ea5e9'],
];
const SEASON_TALK = [
  '新年快樂！今年也要一起好好的 🧧', '情人節要記得安排約會喔 💝', '春天到了，找一天去賞花吧 🌸', '連假快到了，要不要出去走走？🌷',
  '天氣變熱了，多喝水 💧', '夏天就是要吃冰！🍧', '海邊在呼喚我們 🏖️', '父親節別忘了打電話回家 📞',
  '中秋要不要烤肉？🥩', '秋天適合去爬山 🍂', '天冷了，一起吃火鍋吧 🍲', '聖誕節快到了，禮物準備了嗎？🎁',
];
const IDLE_TALK = {
  elf: ['今天也是精神滿滿的一天 ✨', '要不要排一個小約會？☕', '我會幫你們記好每個行程 📝', '點我也沒有獎品啦 🐎'],
  fox: ['尾巴搖搖～今天想去哪裡玩？🦊', '別忘了喝水喔 💧', '有空的日子就是約會日 💞', '嘿嘿，被你發現了 🙈'],
};
const EMPTY_TALK = ['這天空空的，要不要約個會？💞', '自由的一天！想做什麼都可以 🌈', '沒有行程，適合睡到自然醒 😴', '空白的一天，留給彼此吧 🫶', '還沒有安排～點「新增行程」加一個 ✨'];

function mascotSvg(kind) { return `<svg viewBox="0 0 84 92" aria-hidden="true"><ellipse cx="40" cy="88" rx="18" ry="3.5" fill="rgba(90,70,50,.16)"/>${charSvg(kind)}</svg>`; }
let talkIdx = 0;
function heroMessage() {
  const t = todayDate(), m = t.getMonth();
  const today = eventsOn(t);
  const ht = holidayOf(ymd(t)), hm = holidayOf(ymd(addDays(t, 1)));
  if (ht && ht.off && !today.length) return `今天放假！${ht.name}快樂 ${holEmoji(ht.name)}`;
  if (hm && hm.off && !(ht && ht.off) && !today.length) return `明天開始放假（${hm.name}）🎉`;
  if (today.length) return today.length === 1 ? `今天有「${today[0].title}」${evEmoji(today[0]) || '📌'}` : `今天有 ${today.length} 個行程，加油！💪`;
  const tom = eventsOn(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1));
  if (tom.length) return `明天要「${tom[0].title}」，別忘了喔 ${evEmoji(tom[0]) || '⏰'}`;
  const ann = state.events.filter(ev => ev.anniv).map(ev => ({ ev, d: nextOccurrence(ev, t) })).filter(x => x.d).sort((a, b) => a.d - b.d)[0];
  if (ann) { const n = Math.round((ann.d - t) / 86400000); if (n <= 30) return `再 ${n} 天就是「${ann.ev.title}」了 💝`; }
  return SEASON_TALK[m];
}
function renderHero(msg, who) {
  const t = todayDate(), deco = MONTH_DECO[t.getMonth()];
  const h = new Date().getHours();
  const hi = h < 5 ? '夜深了 🌙' : h < 11 ? '早安 ☀️' : h < 14 ? '午安 🍱' : h < 18 ? '下午好 🍵' : '晚安 🌙';
  const speaker = who || (t.getDate() % 2 ? 'elf' : 'fox');
  $('hero').innerHTML = `
    <div class="hero-deco" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<span style="--i:${i}">${deco[i % 2]}</span>`).join('')}</div>
    <button type="button" class="mascot elf${speaker === 'elf' ? ' talking' : ''}" data-m="elf" aria-label="精靈">${mascotSvg('elf')}</button>
    <div class="bubble from-${speaker}"><small>${hi}</small><span>${esc(msg || heroMessage())}</span></div>
    <button type="button" class="mascot fox${speaker === 'fox' ? ' talking' : ''}" data-m="fox" aria-label="小狐狸">${mascotSvg('fox')}</button>`;
}
function poke(kind) {
  const lines = IDLE_TALK[kind];
  renderHero(lines[talkIdx++ % lines.length], kind);
  const el = $('hero').querySelector(`.mascot.${kind}`);
  el.classList.add('hop'); hearts(el, kind === 'fox' ? ['🧡', '✨'] : ['💙', '✨'], 5);
}
// 飄出小愛心／彩帶
function hearts(anchor, emojis, n = 16) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = anchor.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'pop';
    s.textContent = emojis[i % emojis.length];
    s.style.left = (r.left + r.width / 2) + 'px'; s.style.top = (r.top + r.height / 2) + 'px';
    s.style.setProperty('--dx', (Math.random() * 220 - 110).toFixed(0) + 'px');
    s.style.setProperty('--dy', (-60 - Math.random() * 140).toFixed(0) + 'px');
    s.style.setProperty('--r', (Math.random() * 120 - 60).toFixed(0) + 'deg');
    s.style.animationDelay = (Math.random() * 0.15).toFixed(2) + 's';
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1400);
  }
}

// ── 畫面 ──
function render() {
  if (!state.view) { const t = todayDate(); state.view = new Date(t.getFullYear(), t.getMonth(), 1); state.sel = t; }
  renderHero();
  renderCountdowns();
  renderGrid();
  renderDay();
  renderSoon();
  renderUpcoming();
}

function renderCountdowns() {
  const today = todayDate();
  const list = state.events.filter(ev => ev.anniv).map(ev => ({ ev, d: nextOccurrence(ev, today) })).filter(x => x.d)
    .sort((a, b) => a.d - b.d).slice(0, 4);
  $('countdowns').innerHTML = list.map(({ ev, d }, i) => {
    const n = Math.round((d - today) / 86400000);
    const years = ev.repeat === '每年' ? d.getFullYear() - parse(ev.date).getFullYear() : 0;
    return `<button type="button" class="cd c${i % 4}${n === 0 ? ' today' : ''}" data-id="${esc(ev.id)}" style="--d:${i * 0.07}s"><i class="cd-ico" aria-hidden="true">${evEmoji(ev) || '💝'}</i>
      <small>${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）${years > 0 ? ` · 第 ${years} 年` : ''}</small><b>${esc(ev.title)}</b>
      <span class="n">${n === 0 ? '就是今天 🎉' : n === 1 ? '就是明天！' : `${n}<small>天後</small>`}</span></button>`;
  }).join('');
}

const HOL_EMOJI = { '元旦': '🎆', '春節': '🧧', '和平紀念日': '🕊️', '兒童清明': '🌿', '勞動節': '🛠️', '端午節': '🐲', '中秋節': '🥮', '中秋・教師節': '🥮', '教師節': '📚', '國慶日': '🎇', '光復節': '🏛️', '行憲紀念日': '📜' };
const holEmoji = name => HOL_EMOJI[name] || '🏖️';
const HOL_SHORT = { '和平紀念日': '228', '行憲紀念日': '行憲', '中秋・教師節': '中秋', '父親節・七夕': '父親節', '兒童清明': '清明' };
function renderGrid(dir) {
  const v = state.view, y = v.getFullYear(), m = v.getMonth(), deco = MONTH_DECO[m];
  $('monthTitle').innerHTML = `<span class="md" aria-hidden="true">${deco[0]}</span>${y} 年 <em>${m + 1}</em> 月<span class="md r" aria-hidden="true">${deco[1]}</span>`;
  document.querySelector('.cal-card').style.setProperty('--accent', deco[2]);
  const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay());
  const today = ymd(todayDate()), sel = state.sel ? ymd(state.sel) : '';
  const weeks = Math.ceil((first.getDay() + dim(y, m)) / 7);
  let html = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const evs = eventsOn(d), key = ymd(d);
    const hol = holidayOf(key);
    const cls = ['cell', d.getMonth() !== m ? 'out' : '', key === today ? 'today' : '', key === sel ? 'sel' : '', d.getDay() % 6 === 0 ? 'wkend' : '', hol ? (hol.off ? 'hol' : 'fest') : ''].join(' ');
    html += `<button type="button" class="${cls}" data-day="${key}" aria-label="${d.getMonth() + 1}月${d.getDate()}日${hol ? '，' + hol.name : ''}，${evs.length} 個行程">
      <span class="d">${d.getDate()}</span>${hol ? `<span class="hname">${esc(HOL_SHORT[hol.name] || hol.name)}</span>` : ''}
      ${evs.slice(0, 2).map(ev => `<span class="chip ${WHO_CLS[ev.who] || 'both'}${evEmoji(ev) ? ' has-emo' : ''}">${evEmoji(ev)}<span class="ct">${esc(ev.title)}</span></span>`).join('')}
      ${evs.length > 2 ? `<span class="more">+${evs.length - 2}</span>` : ''}${evs.some(ev => ev.anniv) ? '<i class="heart" aria-hidden="true">💗</i>' : ''}</button>`;
  }
  const g = $('grid');
  g.innerHTML = html;
  if (dir) { g.classList.remove('slide-l', 'slide-r'); void g.offsetWidth; g.classList.add(dir > 0 ? 'slide-l' : 'slide-r'); }
}

const md = d => `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`;
const holTag = h => h ? `<span class="htag${h.off ? '' : ' fest'}">${h.off ? holEmoji(h.name) + ' ' : ''}${esc(h.name)}${h.off ? '・放假' : ''}</span>` : '';
function evRow(ev, day, endDay, ongoing) {
  const multi = day && endDay && ymd(endDay) !== ymd(day);
  const when = !day ? '' : !multi ? md(day) : ongoing ? `進行中・到 ${md(endDay)}` : `${md(day)}～${md(endDay)}・${Math.round((endDay - day) / 86400000) + 1} 天`;
  const sub = [when, ev.time, ev.repeat !== '無' ? '🔁 ' + ev.repeat : '', ev.note].filter(Boolean).map(esc).join(' · ');
  return `<button type="button" class="ev ${WHO_CLS[ev.who] || 'both'}" data-id="${esc(ev.id)}"><i class="bar"></i>
    <span class="ev-emo" aria-hidden="true">${evEmoji(ev) || WHO_ICON[ev.who] || '📌'}</span><span><b>${esc(ev.title)}</b><small>${WHO_ICON[ev.who] || ''} ${sub}</small></span>
    <span class="tags">${ev.anniv ? '💝' : ''}${ev.remind !== '無' ? '🔔' : ''}</span></button>`;
}
function renderDay() {
  const d = state.sel;
  const isToday = ymd(d) === ymd(todayDate());
  // 選到今天或明天時，下面的「今天／明天」卡片已經有了，這張就收起來
  $('dayCard').classList.toggle('hidden', isToday || ymd(d) === ymd(addDays(todayDate(), 1)));
  const hol = holidayOf(ymd(d));
  $('dayTitle').innerHTML = `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEK[d.getDay()]}）${holTag(hol)}`;
  const evs = eventsOn(d);
  $('dayList').innerHTML = evs.length ? dayRows(d) : `<div class="empty"><span class="empty-ico">${d.getDay() % 6 === 0 ? '🛋️' : '🌤️'}</span>${EMPTY_TALK[d.getDate() % EMPTY_TALK.length]}</div>`;
}
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// 找出某一天這個行程連續的起訖日（多天行程用）
function evSpan(ev, d) {
  let s0 = d, e0 = d, k = 0;
  while (k++ < 120 && occursOn(ev, addDays(s0, -1))) s0 = addDays(s0, -1);
  k = 0;
  while (k++ < 120 && occursOn(ev, addDays(e0, 1))) e0 = addDays(e0, 1);
  return { from: s0, to: e0 };
}
function dayRows(d) {
  const t = todayDate();
  return eventsOn(d).map(ev => {
    const { from, to } = evSpan(ev, d);
    return ymd(from) === ymd(to) ? evRow(ev) : evRow(ev, from, to, from < t);
  }).join('');
}
function renderSoon() {
  const t = todayDate(), m = addDays(t, 1);
  $('todayDate').innerHTML = md(t) + holTag(holidayOf(ymd(t))); $('tmrDate').innerHTML = md(m) + holTag(holidayOf(ymd(m)));
  $('todayList').innerHTML = dayRows(t) || '<div class="empty mini">今天沒有行程，好好放鬆 ☕</div>';
  $('tmrList').innerHTML = dayRows(m) || '<div class="empty mini">明天也是自由的一天 🌈</div>';
}
function renderUpcoming() {
  // 後天起的兩週；同一個行程連續好幾天（例如旅行）合成一筆，顯示「開始 ～ 結束」
  const t = todayDate(), tmr = addDays(t, 1), runs = [], open = {};
  for (let i = 2; i < 16; i++) {
    const d = addDays(t, i);
    eventsOn(d).forEach(ev => {
      const r = open[ev.id];
      if (r && ymd(addDays(r.end, 1)) === ymd(d)) r.end = d;
      else { const nr = { ev, start: d, end: d }; runs.push(nr); open[ev.id] = nr; }
    });
  }
  const rows = [];
  runs.forEach(r => {
    const { from, to } = evSpan(r.ev, r.start);
    if (from <= tmr) return;   // 今天／明天已經顯示過
    rows.push({ at: from, html: evRow(r.ev, from, to, false) });
  });
  // 國定假日連假：同名的連續放假日合成一筆
  for (let i = 2; i < 16; i++) {
    const d = addDays(t, i), h = holidayOf(ymd(d));
    if (!h || !h.off) continue;
    const prev = holidayOf(ymd(addDays(d, -1)));
    if (prev && prev.off && prev.name === h.name && i > 2) continue;
    let s0 = d; while (holidayOf(ymd(addDays(s0, -1)))?.name === h.name) s0 = addDays(s0, -1);
    let e0 = d; while (holidayOf(ymd(addDays(e0, 1)))?.name === h.name) e0 = addDays(e0, 1);
    if (s0 <= tmr) continue;
    const n = Math.round((e0 - s0) / 86400000) + 1;
    rows.push({ at: s0, hol: true, html: `<div class="ev hol-row"><i class="bar"></i><span class="ev-emo" aria-hidden="true">${holEmoji(h.name)}</span><span><b>${esc(h.name)}${n > 1 ? ` 連假 ${n} 天` : ''}</b><small>${n > 1 ? `${md(s0)}～${md(e0)}` : md(s0)} · 國定假日</small></span><span></span></div>` });
  }
  rows.sort((a, b) => a.at - b.at || (b.hol ? 1 : 0) - (a.hol ? 1 : 0));
  $('upcoming').innerHTML = rows.length ? rows.map(r => r.html).join('') : '<div class="empty"><span class="empty-ico">🌿</span>接下來兩週很悠閒，來排點好玩的吧！</div>';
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
    closeForm(); render(); toast(ev.anniv ? '已儲存，期待那一天 💝' : '已儲存 ✓');
    hearts($('fab'), ev.anniv ? ['💖', '💝', '✨', '💕'] : ['🎉', '✨', '⭐', '🎈'], 18);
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
$('prevM').addEventListener('click', () => { state.view = new Date(state.view.getFullYear(), state.view.getMonth() - 1, 1); renderGrid(-1); });
$('nextM').addEventListener('click', () => { state.view = new Date(state.view.getFullYear(), state.view.getMonth() + 1, 1); renderGrid(1); });
$('monthTitle').addEventListener('click', () => { const t = todayDate(); state.view = new Date(t.getFullYear(), t.getMonth(), 1); state.sel = t; render(); });
$('grid').addEventListener('click', e => {
  const c = e.target.closest('[data-day]'); if (!c) return;
  state.sel = parse(c.dataset.day);
  if (state.sel.getMonth() !== state.view.getMonth()) state.view = new Date(state.sel.getFullYear(), state.sel.getMonth(), 1);
  renderGrid(); renderDay();
});
$('grid').addEventListener('dblclick', e => { const c = e.target.closest('[data-day]'); if (c) openForm(null, c.dataset.day); });
['dayList', 'upcoming', 'countdowns', 'todayList', 'tmrList'].forEach(id => $(id).addEventListener('click', e => {
  const b = e.target.closest('[data-id]'); if (!b) return;
  const ev = state.events.find(x => x.id === b.dataset.id); if (ev) openForm(ev);
}));
$('addBtn').addEventListener('click', () => openForm(null));
$('fab').addEventListener('click', () => openForm(null));
$('hero').addEventListener('click', e => { const m = e.target.closest('[data-m]'); if (m) poke(m.dataset.m); });
$('hero').addEventListener('animationend', e => { if (e.target.classList.contains('mascot')) e.target.classList.remove('hop'); });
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
