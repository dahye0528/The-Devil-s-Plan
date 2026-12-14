// 공통 기능: 저장소 연결(Firebase/체험 모드), 주가 계산, 조건 가리기, 그림(로고·아이콘·그래프), 용어
import { FIREBASE_CONFIG, DEFAULT_SETTINGS, LOGO_POINTS, TOTAL_ROUNDS, STOCKS } from './config.js';
export { DEFAULT_SETTINGS, LOGO_POINTS, TOTAL_ROUNDS, STOCKS };

export const TEAMS = ['t1', 't2', 't3', 't4', 't5', 't6'];
export const teamName = t => `${String(t).replace('t', '')}조`;
export const PHASE = { lobby: '용어 공부 · 대기', trading: '거래 중', closed: '거래 마감', result: '주가 발표', ended: '최종 결산 완료' };

// ---------------------------------------------------------------- 저장소
let api = null;
export async function initBackend() {
  if (api) return api;
  if (FIREBASE_CONFIG && FIREBASE_CONFIG.databaseURL) {
    const V = '10.12.2';
    const [{ initializeApp }, A, D] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`)
    ]);
    const app = initializeApp(FIREBASE_CONFIG);
    const auth = A.getAuth(app);
    await A.signInAnonymously(auth);
    const uid = await new Promise(res => {
      const off = A.onAuthStateChanged(auth, u => { if (u) { off(); res(u.uid); } });
    });
    const db = D.getDatabase(app);
    const r = p => (p ? D.ref(db, p) : D.ref(db));
    api = {
      mode: 'firebase', uid,
      get: async p => (await D.get(r(p))).val(),
      on: (p, cb) => D.onValue(r(p), s => cb(s.val())),
      set: (p, v) => D.set(r(p), v),
      update: (p, v) => D.update(r(p), v),
      push: (p, v) => D.push(r(p), v),
      remove: p => D.remove(r(p)),
      TS: () => D.serverTimestamp(),
      tx: async (p, fn) => {
        const res = await D.runTransaction(r(p), fn, { applyLocally: false });
        return { committed: res.committed, value: res.snapshot.val() };
      }
    };
  } else {
    api = createLocalBackend();
  }
  return api;
}

function createLocalBackend() {
  const KEY = 'mx_local_db_v1';
  const ch = ('BroadcastChannel' in window) ? new BroadcastChannel('mx_local') : null;
  let uid = null;
  try { uid = sessionStorage.getItem('mx_uid'); } catch (e) {}
  if (!uid) { uid = 'local-' + Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem('mx_uid', uid); } catch (e) {} }
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  let tree = load();
  const listeners = new Set();
  const parts = p => p.split('/').filter(Boolean);
  const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const getAt = p => { let n = tree; for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : clone(n); };
  const setAt = (p, v) => {
    const ks = parts(p); if (!ks.length) { tree = v || {}; return; }
    let n = tree;
    for (let i = 0; i < ks.length - 1; i++) { if (n[ks[i]] == null || typeof n[ks[i]] !== 'object') n[ks[i]] = {}; n = n[ks[i]]; }
    const last = ks[ks.length - 1];
    if (v === null || v === undefined) delete n[last]; else n[last] = clone(v);
  };
  const notify = () => { for (const l of listeners) l.fire(); };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(tree)); } catch (e) {} if (ch) ch.postMessage('x'); notify(); };
  const external = () => { tree = load(); notify(); };
  window.addEventListener('storage', e => { if (e.key === KEY) external(); });
  if (ch) ch.onmessage = external;
  // 탭끼리 신호가 늦게 올 때를 대비해 1초마다 바뀐 게 있는지 확인
  let lastRaw = null;
  setInterval(() => { let raw = null; try { raw = localStorage.getItem(KEY); } catch (e) {} if (raw !== lastRaw) { lastRaw = raw; external(); } }, 1000);
  return {
    mode: 'local', uid,
    get: async p => { tree = load(); return getAt(p); },
    on: (p, cb) => {
      let last;
      const l = { fire() { const v = getAt(p); const s = JSON.stringify(v); if (s !== last) { last = s; cb(v); } } };
      listeners.add(l); setTimeout(() => l.fire()); return () => listeners.delete(l);
    },
    // 체험 모드: 다른 탭이 방금 쓴 내용을 덮어쓰지 않도록 쓰기 직전에 다시 읽음
    set: async (p, v) => { tree = load(); setAt(p, v); save(); },
    update: async (p, obj) => { tree = load(); for (const [k, v] of Object.entries(obj)) setAt(p + '/' + k, v); save(); },
    push: async (p, v) => { tree = load(); const k = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); setAt(p + '/' + k, v); save(); return { key: k }; },
    remove: async p => { tree = load(); setAt(p, null); save(); },
    TS: () => Date.now(),
    tx: async (p, fn) => {
      tree = load();
      const cur = getAt(p); const nv = fn(cur);
      if (nv === undefined) return { committed: false, value: cur };
      setAt(p, nv); save(); return { committed: true, value: getAt(p) };
    }
  };
}

// ---------------------------------------------------------------- 거래 타이머
let timeOffset = 0;
export function watchServerTime() { if (api && api.mode === 'firebase') api.on('.info/serverTimeOffset', v => { timeOffset = Number(v) || 0; }); }
const serverNow = () => Date.now() + timeOffset;
export function timerFields(cfg, extraMs = 0) {
  return { 'state/timerStart': api.TS(), 'state/timerMs': Math.round(num(cfg?.tradeMinutes, 5) * 60000) + extraMs };
}
export function remainingMs(st) {
  if (!st || st.phase !== 'trading' || !st.timerStart || !st.timerMs) return null;
  return Math.max(0, num(st.timerStart) + num(st.timerMs) - serverNow());
}
const fmtRemain = r => { const s = Math.ceil(r / 1000); return s > 0 ? `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : '시간 종료'; };
const timerCls = r => { const s = Math.ceil(r / 1000); return s <= 10 ? 'danger' : (s <= 60 ? 'warn' : ''); };
export function timerHTML(st, size = '') {
  const r = remainingMs(st);
  return `<div class="timer ${size} ${r == null ? 'hidden' : timerCls(r)}"><span class="t-label">남은 거래 시간</span><b class="t-val">${r == null ? '' : fmtRemain(r)}</b></div>`;
}
// 0.25초마다 화면의 타이머 숫자만 바꾸기. 시간이 0이 되면 onZero(라운드) 한 번 호출
export function startTicker(getState, onZero) {
  let firedFor = null;
  setInterval(() => {
    const st = getState(); const r = remainingMs(st);
    document.querySelectorAll('.timer').forEach(el => {
      if (r == null) { el.classList.add('hidden'); return; }
      el.className = `timer ${el.classList.contains('big') ? 'big' : ''} ${timerCls(r)}`;
      el.querySelector('.t-val').textContent = fmtRemain(r);
    });
    const key = st ? `${st.round}:${st.timerStart}:${st.timerMs}` : null;
    if (r === 0 && onZero && firedFor !== key) { firedFor = key; onZero(st); }
  }, 250);
}

// ---------------------------------------------------------------- 도우미
export const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
export const fmt = n => Math.round(num(n)).toLocaleString('ko-KR');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clone = v => JSON.parse(JSON.stringify(v));
export const exList = cfg => (Array.isArray(cfg?.exchanges) ? cfg.exchanges : Object.values(cfg?.exchanges || {})).filter(Boolean);
export const validCode = c => /^[A-Za-z0-9가-힣_-]{2,15}$/.test(c);

// 지금 화면에 보여 줄 주가의 번호 (0 = 시작, k = k라운드가 끝난 뒤)
export function priceIdx(state) {
  const r = num(state?.round); const ph = state?.phase;
  if (ph === 'result' || ph === 'ended') return r;
  return Math.max(0, r - 1);
}
export function priceAt(prices, exId, k) {
  const arr = prices?.[exId]; if (!arr) return 0;
  for (let i = k; i >= 0; i--) { if (arr[i] != null) return num(arr[i]); }
  return 0;
}
export function priceSeries(prices, exId, k) {
  const out = []; for (let i = 0; i <= k; i++) out.push(priceAt(prices, exId, i)); return out;
}

// ---------------------------------------------------------------- 주가 규칙
export function startPrice(ex) {
  const r = ex.rule || {};
  if (r.type === 'sequence') return num((r.values || [])[0], 10000);
  return num(r.start, 10000);
}
// k번째 가격 변동 (k라운드의 사건이 k+1라운드 시작 때 반영, 12라운드는 최종 결산 때)
export function nextPrice(ex, k, prev, st, timeline = []) {
  const r = ex.rule || {};
  let p = prev;
  if (r.type === 'timeline') {
    // 역사 종목: 연표의 등락률로 움직임. 새 가격 = 이전 가격 × (1 + 등락률/100), 100원 단위 반올림
    const pct = num((timeline || []).find(t => num(t.round) === k)?.change?.[r.key], 0);
    p = Math.round(prev * (1 + pct / 100) / 100) * 100;
  } else if (r.type === 'sequence') {
    // 로고 종목(F): 로고 선분 기울기대로 정해진 값을 차례로
    const v = (r.values || [])[k]; p = (v == null || v === '') ? prev : num(v, prev);
  }
  /* ---- 예전 숨은 주가 규칙 (연표 방식으로 대체, 사용 안 함) ----
  else if (r.type === 'linear') {
    const u = num(r.until, 5);
    p = k <= u ? num(r.start) + num(r.slope1) * k : num(r.start) + num(r.slope1) * u + num(r.slope2) * (k - u);
  } else if (r.type === 'demand') {
    p = prev + num(r.base) + num(r.perBuy) * st.buy + num(r.perSell) * st.sell + num(r.perChange) * (st.buy - st.sell)
      + num(r.perTotal) * st.totalHold + num(r.perTeam) * st.holdTeams;
  }
  ---------------------------------------------------------------- */
  return Math.max(num(r.min, 100), Math.round(p));
}
// 규칙만으로 미리 계산 가능한 주가 (거래와 무관한 규칙일 때)
export function previewPrices(ex, total = TOTAL_ROUNDS, timeline = []) {
  if ((ex.rule || {}).type === 'demand') return null;
  const out = [startPrice(ex)];
  for (let k = 1; k <= total; k++) out.push(nextPrice(ex, k, out[k - 1], { buy: 0, sell: 0, totalHold: 0, holdTeams: 0 }, timeline));
  return out;
}

// 라운드 r 의 거래 통계 (매수량, 매도량, 보유 총량, 보유 모둠 수)
export function roundStats(teams, exId, r) {
  let buy = 0, sell = 0, totalHold = 0, holdTeams = 0;
  for (const t of TEAMS) {
    const T = teams?.[t]; if (!T) continue;
    const rr = T.rounds?.['r' + r]?.[exId];
    if (rr) { buy += num(rr.buy); sell += num(rr.sell); }
    const h = num(T.hold?.[exId]); totalHold += h; if (h > 0) holdTeams++;
  }
  return { buy, sell, totalHold, holdTeams };
}
export function teamAsset(T, exs, prices, k) {
  let a = num(T?.cash);
  for (const e of exs) a += num(T?.hold?.[e.id]) * priceAt(prices, e.id, k);
  return a;
}
export function ranking(game) {
  const exs = exList(game.config); const k = priceIdx(game.state);
  return TEAMS.filter(t => game.teams?.[t]).map(t => ({ t, asset: teamAsset(game.teams[t], exs, game.prices, k), T: game.teams[t] }))
    .sort((a, b) => b.asset - a.asset);
}
export function newTeam(cfg) { return { cash: num(cfg.startCash, 200000), pieces: num(cfg.startPieces, 0), hold: {}, joined: true }; }
export function initialGame(cfg, hostUid) {
  const teams = {}; for (const t of TEAMS) teams[t] = newTeam(cfg);
  const prices = {}; for (const e of exList(cfg)) prices[e.id] = [startPrice(e)];
  return { hostUid, createdAt: Date.now(), config: cfg, state: { phase: 'lobby', round: 0 }, prices, teams };
}

// ---------------------------------------------------------------- 주가변동조건 가리기
export function parseCondition(text, baseRound = 3) {
  const segs = []; const re = /\[\[(\d+)\s*:([\s\S]*?)\]\]/g; let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) segs.push({ t: text.slice(last, m.index), r: baseRound });
    segs.push({ t: m[2], r: num(m[1], baseRound) }); last = re.lastIndex;
  }
  if (last < text.length) segs.push({ t: text.slice(last), r: baseRound });
  return segs;
}
export const condLevels = (text, base) => [...new Set(parseCondition(text || '', base).map(s => s.r))].sort((a, b) => a - b);
// 정보 구매로 열 다음 단계 (없으면 null)
export function nextLevel(text, base, round, bought) {
  const lv = Math.max(num(round), num(bought));
  return condLevels(text, base).find(x => x > lv) ?? null;
}
export function conditionHTML(text, base, round, bought = 0, full = false) {
  if (!text || !text.trim()) return '<span class="cond-empty">주가변동조건 준비 중</span>';
  return parseCondition(text, base).map(s => {
    if (full || s.r <= round) return esc(s.t);
    if (bought && s.r <= bought) return `<span class="bought">${esc(s.t)}</span>`;
    return [...s.t].map(c => (/\s/.test(c) ? '<span class="gap"></span>' : '<i class="bx"></i>')).join('');
  }).join('');
}

// ---------------------------------------------------------------- 그림
const ICONS = {
  temple: '<path d="M3 9.5 12 4l9 5.5"/><path d="M4 10h16M5.5 10v8M9.8 10v8M14.2 10v8M18.5 10v8"/><path d="M3 20.5h18M4 18h16"/>',
  scroll: '<path d="M8 4h10.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 4a2.5 2.5 0 0 0-2.5 2.5V15"/><path d="M17 9v8.5a2.5 2.5 0 0 1-2.5 2.5H6a2.5 2.5 0 0 1 0-5h8.5"/><path d="M9.5 8h4.5M9.5 11.5h4.5"/>',
  crown: '<path d="M3.5 8 8 12l4-7 4 7 4.5-4-2 10h-13z"/><path d="M5.5 21h13"/>',
  sigma: '<path d="M17.5 5H6.5l6 7-6 7h11"/>',
  frame: '<rect x="3" y="3.5" width="18" height="17" rx="1"/><rect x="6" y="6.5" width="12" height="11"/><path d="m6 15.5 3.5-3.5 3 3 2-2 3.5 3.5"/><circle cx="14.5" cy="9.5" r="1.1"/>',
  chart: '<path d="M3.5 20.5h17M4 4v16.5"/><path d="m6.5 15 4-5 3.5 3 5.5-7"/>',
  book: '<path d="M4 19.5V5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0 0 4h13"/><path d="M8 7h7"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.4 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.4-3.5-8.5s1.1-6.1 3.5-8.5z"/>',
  ship: '<path d="M3 15h18l-2.5 4.5h-13z"/><path d="M12 3v12M12 4l6 8h-6M12 6l-5 6h5"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  beam: '<path d="M4.5 4.5h15v3h-5.5v9h5.5v3h-15v-3H10v-9H4.5z"/>',
  factory: '<path d="M3 20.5V10.5l5 3v-3l5 3v-3l5 3V4h3v16.5z"/><path d="M6.5 17h2M11 17h2M15.5 17h2"/>',
  spool: '<path d="M6.5 4h11M6.5 20h11"/><rect x="8" y="6" width="8" height="12" rx="1"/><path d="m8 9 8 2M8 12.5l8 2M8 16l8 1.5"/>',
  goldbar: '<path d="M3.5 19 6 12.5h12l2.5 6.5z"/><path d="M7.5 12.5 9 8h6l1.5 4.5"/><path d="M12 3.5v2M8.5 4.5l1 1.5M15.5 4.5l-1 1.5"/>'
};
export const ICON_NAMES = { temple: '신전', scroll: '두루마리', crown: '왕관', sigma: '시그마', frame: '액자', chart: '그래프', book: '책', globe: '지구본', ship: '배', shield: '방패', beam: '철강(H빔)', factory: '공장', spool: '실타래', goldbar: '금괴' };
export function iconSVG(name, color = '#222', cls = 'ico') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.chart}</svg>`;
}
export function logoSVG(cls = 'logo') {
  const P = LOGO_POINTS; const w = 120, h = 120, pad = 26;
  const mn = Math.min(...P), mx = Math.max(...P) || 1;
  const pts = P.map((v, i) => [pad + (w - 2 * pad) * i / (P.length - 1), h - pad - (h - 2 * pad) * (v - mn) / ((mx - mn) || 1)].map(n => n.toFixed(1)));
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" aria-label="미스터리 거래소 로고">
  <defs><linearGradient id="mxlg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b3fa3"/><stop offset="1" stop-color="#241843"/></linearGradient></defs>
  <rect x="6" y="6" width="108" height="108" rx="16" fill="url(#mxlg)" stroke="#ece6ff" stroke-width="3"/>
  <rect x="13" y="13" width="94" height="94" rx="11" fill="none" stroke="#ece6ff" stroke-opacity=".35"/>
  <polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#f3c44f" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round"/>
  ${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.3" fill="#fff"/>`).join('')}
</svg>`;
}
export function titleBlock(size = '') {
  return `<div class="title-block ${size}">${logoSVG('logo')}<div class="title-text"><div class="badge">데블스반송의</div><h1>미스터리 거래소</h1></div></div>`;
}
const shortWon = v => (Math.abs(v) >= 10000 ? (v / 10000).toFixed(v % 10000 ? 1 : 0) + '만' : fmt(v));
export function chartSVG(vals, { total = 10, w = 300, h = 160, color = '#2a2a33' } = {}) {
  const L = 40, R = 10, T = 10, B = 22;
  let mn = Math.min(...vals), mx = Math.max(...vals);
  if (!vals.length) { mn = 0; mx = 10000; }
  if (mn === mx) { mn -= 2000; mx += 2000; }
  const pv = (mx - mn) * 0.12; mn = Math.max(0, mn - pv); mx += pv;
  const x = i => L + (w - L - R) * i / total, y = v => T + (h - T - B) * (1 - (v - mn) / (mx - mn));
  let g = '';
  for (let i = 0; i <= 3; i++) {
    const v = mn + (mx - mn) * i / 3, yy = y(v).toFixed(1);
    g += `<line x1="${L}" x2="${w - R}" y1="${yy}" y2="${yy}" class="grid"/><text x="${L - 4}" y="${+yy + 3}" text-anchor="end" class="axis">${shortWon(Math.round(v / 100) * 100)}</text>`;
  }
  for (let i = 0; i <= total; i += 2) g += `<text x="${x(i)}" y="${h - 6}" text-anchor="middle" class="axis">${i === 0 ? '시작' : i + 'R'}</text>`;
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const lastI = vals.length - 1;
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${g}
  <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>
  ${vals.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${i === lastI ? 4 : 2.2}" fill="${i === lastI ? '#d4561d' : color}"/>`).join('')}</svg>`;
}
export function changeTag(cur, prev) {
  const d = cur - prev;
  if (d > 0) return { cls: 'up', arrow: '▲', d };
  if (d < 0) return { cls: 'down', arrow: '▼', d };
  return { cls: 'flat', arrow: '－', d };
}

// ---------------------------------------------------------------- 비밀 데이터 → 공개분 (교사 화면이 만들어 올림)
// 비밀 데이터(priv) = { timeline:[{round,year,headline,change}], hints:[{round,stock,text}], conditions:{A..F} }
// 학생에게는 games/<코드>/pub 에 '지금 공개해도 되는 것'만 올라갑니다.
const maskText = t => [...t].map(c => (/\s/.test(c) ? ' ' : '□')).join('');
export const isOpen = (st, r) => st?.phase === 'ended' || (st?.phase !== 'lobby' && num(st?.round) >= r);
export function buildPub(st, exs, priv, base = 3) {
  const p = priv || {}; const round = num(st?.round);
  const n = (st?.phase === 'trading' || st?.phase === 'closed') ? (p.timeline || []).find(t => num(t.round) === round) : null;
  const cond = {};
  for (const e of exs) {
    const text = (p.conditions || {})[e.tag || e.id];
    if (!text || !String(text).trim()) continue;
    cond[e.id] = parseCondition(text, base).map(sg => isOpen(st, sg.r) ? { r: sg.r, t: sg.t } : { r: sg.r, m: maskText(sg.t) });
  }
  return {
    news: n ? { round: num(n.round), year: n.year, headline: n.headline } : null,
    hints: (p.hints || []).map(h => isOpen(st, num(h.round)) ? { round: num(h.round), stock: h.stock, text: h.text } : { round: num(h.round) }),
    cond
  };
}
// 정보 구매한 모둠에게만: level 라운드까지 열리는 조각의 글자 { 조각번호: 글자 }
export function boughtSegs(text, base, level) {
  const out = {}; if (!text) return out;
  parseCondition(text, base).forEach((sg, i) => { if (sg.r <= level) out[i] = sg.t; });
  return out;
}
export function pubCondHTML(segs, mine = null) {
  if (!segs || !segs.length) return '<span class="cond-empty">주가변동조건 준비 중</span>';
  return segs.map((sg, i) => {
    if (sg.t != null) return esc(sg.t);
    if (mine && mine[i] != null) return `<span class="bought">${esc(mine[i])}</span>`;
    return [...(sg.m || '')].map(c => (c === ' ' ? '<span class="gap"></span>' : '<i class="bx"></i>')).join('');
  }).join('');
}
export function pubNextLevel(segs, round, bought) {
  const lv = Math.max(num(round), num(bought));
  return [...new Set((segs || []).map(s => num(s.r)))].sort((a, b) => a - b).find(x => x > lv) ?? null;
}
export function newsHTML(pub, st, big = false) {
  const n = pub?.news;
  if (!n || !String(n.headline || '').trim() || !(st?.phase === 'trading' || st?.phase === 'closed') || num(n.round) !== num(st.round)) return '';   // 헤드라인이 없는 라운드는 뉴스 칸 숨김
  return `<section class="news ${big ? 'big' : ''}"><div class="news-tag">ROUND ${n.round} 뉴스</div>
    <div class="news-year">${esc(n.year)}</div><div class="news-head">${esc(n.headline)}</div></section>`;
}
const pubHints = pub => (Array.isArray(pub?.hints) ? pub.hints : Object.values(pub?.hints || {})).filter(Boolean);
export const hintFor = (pub, stockKey) => pubHints(pub).find(h => h.text && h.stock === stockKey) || null;
export function hintsHTML(pub, st, exs) {
  const hs = pubHints(pub); if (!hs.length) return '';
  const open = hs.filter(h => h.text); const nameOf = k => (exs.find(e => e.tag === k || e.id === k)?.name) || STOCKS[k] || k;
  return `<section class="hints"><div class="hints-h">힌트 카드 <small>${open.length} / ${hs.length}</small></div><div class="hint-row">
    ${hs.map(h => h.text
      ? `<div class="hint open ${num(st?.round) === num(h.round) && st?.phase !== 'ended' ? 'new' : ''}"><b>${esc(h.stock)}. ${esc(nameOf(h.stock))}</b><p>“${esc(h.text)}”</p></div>`
      : `<div class="hint locked"><b>?</b><p>${num(h.round)}라운드에 공개</p></div>`).join('')}
  </div></section>`;
}
export function isValidSecret(d) {
  return d && Array.isArray(d.timeline) && d.timeline.length && Array.isArray(d.hints) && d.conditions && typeof d.conditions === 'object';
}

// ---------------------------------------------------------------- 용어 학습
export const TERMS = [
  { t: '주식 (주)', d: '회사를 작은 조각으로 나눈 것. 1주, 2주처럼 셉니다.', ex: '매쓰증권 주식 3주 = 매쓰증권 조각 3개' },
  { t: '거래소 (종목)', d: '이 게임에서 주식을 사고팔 수 있는 회사 6곳.\nA~E는 역사 종목, F는 수학(로고) 종목.', ex: 'A 미국 철강·군수 … E 금, F 매쓰증권' },
  { t: '주가', d: '주식 1주의 가격. 모두 10,000원에서 시작하고, 다음 라운드가 시작될 때 바뀝니다.', ex: '주가 12,000원 → 1주를 사려면 12,000원' },
  { t: '뉴스 헤드라인', d: '라운드마다 화면 위에 뜨는 그 해의 역사 사건.\n역사 종목(A~E)의 주가는 이 사건의 영향을 받아요.', ex: '1913 · 유럽, 평화 속 경제 성장 (1라운드 뉴스)' },
  { t: '현금', d: '지금 바로 쓸 수 있는 돈. 매수하면 줄고, 매도하면 늘어요.', ex: '현금 200,000원으로 시작' },
  { t: '매수', d: '주식을 사는 것.\n필요한 현금 = 주가 × 수량', ex: '주가 5,000원 × 4주 = 20,000원 필요' },
  { t: '매도', d: '가지고 있는 주식을 파는 것.\n받는 현금 = 주가 × 수량', ex: '주가 8,000원에 3주 매도 → 24,000원 받음' },
  { t: '보유 수량', d: '우리 모둠이 가지고 있는 그 주식의 개수.', ex: '우리 모둠 매쓰증권 보유 수량 6주' },
  { t: '보유 총량', d: '6개 모둠이 가진 그 주식을 모두 더한 개수.', ex: '1조 3주 + 4조 5주 = 보유 총량 8주' },
  { t: '매수량 · 매도량', d: '이번 라운드에 모든 모둠이 사고(매수) 판(매도) 주식 수의 합. 화면의 "매수 ○주 / 매도 ○주".', ex: '매수 12주, 매도 4주' },
  { t: '평가금액', d: '가진 주식을 지금 주가로 계산한 값.\n= 보유 수량 × 현재 주가', ex: '6주 × 9,000원 = 54,000원' },
  { t: '자산', d: '현금 + 모든 주식의 평가금액.\n최종 순위는 자산으로 정해요!', ex: '현금 50,000 + 평가금액 30,000 = 자산 80,000원' },
  { t: '수익 · 손실', d: '산 가격보다 비싸게 팔면 수익, 싸게 팔면 손실.\n수익률(%) = 수익 ÷ 투자한 돈 × 100', ex: '10,000원에 사서 12,000원에 팔면 수익 2,000원 (20%)' },
  { t: '상승 ▲ · 하락 ▼', d: '지난번보다 주가가 오르면 ▲, 내리면 ▼.', ex: '▲ 3,000 = 3,000원 올랐다' },
  { t: '라운드', d: '게임 한 판의 단위. 총 12라운드.\n뉴스 확인 → 거래 → 마감 → 다음 라운드 시작 때 가격 반영.', ex: '3라운드 거래 중' },
  { t: '최종 결산', d: '12라운드가 끝난 뒤 마지막 가격 변동을 반영하고 자산 순위를 정하는 것.', ex: '최종 결산 → 1위 3조!' },
  { t: '힌트 카드', d: '3·5·7·9라운드에 한 종목씩 공개되는 성격 힌트.\n게임이 끝날 때까지 화면에 남아요.', ex: '○ – “○○할 때 사람들이 찾는다.” 같은 문장' },
  { t: '주가변동조건', d: 'F 매쓰증권의 주가가 어떻게 바뀔지 정해 둔 비밀 문장.\n□ 한 칸 = 글자 한 개. 3·6·9라운드에 차례로 공개!', ex: '□□□□□의 주가는 …' },
  { t: '피스 ◆', d: '선생님께 받는 특별 아이템.\n① 정보 구매 ② 현금 10,000원으로 교환', ex: '피스 1개 → 현금 10,000원' },
  { t: '정보 구매', d: '피스를 내고 매쓰증권의 주가변동조건을 우리 모둠만 한 단계 먼저 보기.', ex: '6라운드에 열릴 부분을 2라운드에 미리 확인' },
  { t: '기울기 (원/라운드)', d: '라운드가 1 지날 때 주가가 변하는 양.\n+면 오르고, −면 내려가요.', ex: '기울기 −1000 → 매 라운드 1,000원씩 하락' },
  { t: '주가 그래프', d: '가로축은 라운드, 세로축은 주가. 점을 이은 선으로 주가의 변화를 봅니다.', ex: '선이 오른쪽 위로 → 상승' }
];
export const QUIZ = [
  { q: '주가가 3,000원인 주식을 4주 매수하려면 현금이 얼마 필요할까요?', o: ['7,000원', '12,000원', '3,004원', '1,200원'], a: 1 },
  { q: '"우리 모둠"이 가지고 있는 그 주식의 개수를 뜻하는 말은?', o: ['보유 총량', '매수량', '보유 수량', '자산'], a: 2 },
  { q: '6개 모둠이 가진 그 주식을 모두 더한 개수는?', o: ['보유 총량', '보유 수량', '평가금액', '매도량'], a: 0 },
  { q: '현금 50,000원, 주가 5,000원인 주식 6주를 가지고 있어요. 자산은?', o: ['56,000원', '30,000원', '80,000원', '50,000원'], a: 2 },
  { q: '가지고 있는 주식을 파는 것을 무엇이라고 할까요?', o: ['매수', '매도', '보유', '정보 구매'], a: 1 },
  { q: '주가 그래프의 기울기가 −1000(원/라운드)이라면?', o: ['매 라운드 1,000원씩 오른다', '매 라운드 1,000원씩 내린다', '1,000라운드 뒤에 오른다', '주가가 변하지 않는다'], a: 1 },
  { q: '주가변동조건의 □ 한 칸이 뜻하는 것은?', o: ['단어 한 개', '문장 한 개', '글자 한 개', '숫자 한 개'], a: 2 },
  { q: '피스 1개로 할 수 없는 것은?', o: ['정보 구매', '현금 10,000원으로 교환', '다른 모둠 주식 빼앗기'], a: 2 }
];
// 카드 뒤집기·퀴즈 답은 화면이 새로 그려져도 유지
const flipped = new Set();
const answers = {};   // 문제 번호 -> 고른 보기
function scoreText() {
  const done = Object.keys(answers).length; const right = Object.entries(answers).filter(([q, o]) => QUIZ[q].a === o).length;
  return done ? `${done} / ${QUIZ.length} 문제 풀이 · ${right}개 정답` : `0 / ${QUIZ.length} 문제 풀이`;
}
export function termsHTML() {
  return `<div class="terms">${TERMS.map((x, i) => `
    <button class="term ${flipped.has(i) ? 'flipped' : ''}" data-flip="${i}"><div class="term-front"><span class="term-no">${String(i + 1).padStart(2, '0')}</span><b>${esc(x.t)}</b><small>눌러서 뜻 보기</small></div>
    <div class="term-back"><b>${esc(x.t)}</b><p>${esc(x.d).replace(/\n/g, '<br>')}</p><em>예) ${esc(x.ex)}</em></div></button>`).join('')}</div>`;
}
export function quizHTML() {
  return `<div class="quiz">${QUIZ.map((x, i) => {
    const pick = answers[i];
    return `<div class="qz"><p><b>Q${i + 1}.</b> ${esc(x.q)}</p>
    <div class="qz-o">${x.o.map((o, j) => {
      const cls = pick === undefined ? '' : (j === x.a ? 'right' : (j === pick ? 'wrong' : ''));
      return `<button type="button" class="${cls}" data-qa="${i}:${j}">${esc(o)}</button>`;
    }).join('')}</div>${pick !== undefined ? `<div class="qz-fb ${pick === x.a ? 'ok' : 'no'}">${pick === x.a ? '정답!' : '아쉬워요! 초록색이 정답이에요.'} <button type="button" class="qz-retry" data-qr="${i}">다시 풀기</button></div>` : ''}</div>`;
  }).join('')}
    <div class="qz-score">${scoreText()}</div></div>`;
}
export function bindStudy(root) {
  root.addEventListener('click', e => {
    const f = e.target.closest('[data-flip]');
    if (f) { const i = Number(f.dataset.flip); f.classList.toggle('flipped'); f.classList.contains('flipped') ? flipped.add(i) : flipped.delete(i); return; }
    const r = e.target.closest('[data-qr]');
    const b = e.target.closest('[data-qa]');
    if (!r && !b) return;
    if (r) delete answers[Number(r.dataset.qr)];
    else { const [qi, oi] = b.dataset.qa.split(':').map(Number); if (answers[qi] !== undefined) return; answers[qi] = oi; }
    const quiz = b ? b.closest('.quiz') : r.closest('.quiz');
    if (quiz) quiz.outerHTML = quizHTML();
  });
}
export const RULES_HTML = `
<ol class="rules">
  <li><b>팀전</b> · 각 반은 6개 모둠(1~6조)으로 나뉘고, 모둠이 함께 현금·주식·피스를 씁니다.</li>
  <li><b>12라운드</b> · 라운드가 시작되면 화면 위에 <em>그 해의 연도와 뉴스 헤드라인</em>이 뜹니다. 뉴스를 보고 <em>거래 → 거래 마감</em>.</li>
  <li><b>가격 변동</b> · 그 라운드 사건의 영향은 <em>다음 라운드가 시작될 때</em> 가격에 반영돼요. 12라운드의 변화는 <em>최종 결산</em> 때 반영됩니다.</li>
  <li><b>종목 6개</b> · 모두 10,000원에서 시작. <em>A~E 역사 종목</em>은 역사 사건에 따라, <em>F 매쓰증권</em>은 비밀 규칙(주가변동조건)에 따라 움직여요.</li>
  <li><b>힌트 카드</b> · 3·5·7·9라운드에 역사 종목 하나씩 성격 힌트가 공개되고, 끝까지 화면에 남아요.</li>
  <li><b>주가변동조건</b> · 매쓰증권의 비밀 문장은 □로 가려져 있다가 <em>3·6·9라운드</em>에 차례로 열립니다.</li>
  <li><b>피스 ◆</b> · 선생님께 받은 피스로 <em>정보 구매</em>(매쓰증권 조건을 우리 모둠만 미리 보기)를 하거나 <em>현금 10,000원</em>으로 바꿀 수 있어요.</li>
  <li><b>승리</b> · 최종 결산 뒤 <em>자산(현금 + 주식 평가금액)</em>이 가장 많은 모둠이 우승!</li>
</ol>`;

// ---------------------------------------------------------------- 화면 공통
export function toast(msg, kind = '') {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.className = 'toast show ' + kind;
  clearTimeout(el._t); el._t = setTimeout(() => { el.className = 'toast'; }, 2600);
}
export function modal(html, { wide = false } = {}) {
  let m = document.getElementById('modal');
  if (!m) { m = document.createElement('div'); m.id = 'modal'; document.body.appendChild(m); }
  m.className = 'modal';
  m.innerHTML = `<div class="modal-box ${wide ? 'wide' : ''}"><button class="modal-x" aria-label="닫기">✕</button>${html}</div>`;
  const close = () => { m.className = 'modal hidden'; m.innerHTML = ''; };
  m.querySelector('.modal-x').onclick = close;
  m.onclick = e => { if (e.target === m) close(); };
  return { el: m, close };
}
export function askConfirm(msg, ok = '확인') {
  return new Promise(res => {
    const { el, close } = modal(`<div class="confirm"><p>${msg}</p><div class="row-btns"><button class="btn ghost" data-c="0">취소</button><button class="btn primary" data-c="1">${esc(ok)}</button></div></div>`);
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { close(); res(b.dataset.c === '1'); });
    el.querySelector('.modal-x').addEventListener('click', () => res(false));
  });
}
export function keepFocus(fn) {
  const ae = document.activeElement; const id = ae && ae.id; let pos = null;
  try { pos = ae.selectionStart; } catch (e) {}
  fn();
  if (id) { const el = document.getElementById(id); if (el && el !== document.activeElement) { el.focus(); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) {} } }
}
export function modeBanner(api) {
  return api.mode === 'local'
    ? '<div class="mode-banner">체험 모드 · Firebase가 아직 연결되지 않아 이 브라우저 안에서만 연동됩니다 (js/config.js 설정)</div>' : '';
}
