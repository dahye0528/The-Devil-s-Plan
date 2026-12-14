// 교사 화면: 게임 만들기, 진행, 앞 화면(프로젝션), 설정, 피스 관리, 기록
import {
  initBackend, TEAMS, teamName, PHASE, num, fmt, esc, clone, exList, validCode, priceIdx, priceAt, priceSeries,
  roundStats, teamAsset, timerHTML, timerFields, startTicker, watchServerTime, remainingMs, ranking, startPrice, nextPrice, previewPrices, initialGame, parseCondition, condLevels,
  conditionHTML, iconSVG, ICON_NAMES, titleBlock, logoSVG, chartSVG, changeTag, termsHTML, quizHTML, bindStudy,
  RULES_HTML, toast, modal, askConfirm, keepFocus, modeBanner, DEFAULT_SETTINGS,
  newsHTML, hintsHTML, hintFor, buildPub, boughtSegs, isValidSecret, pubCondHTML, TOTAL_ROUNDS, STOCKS
} from './common.js';

const root = document.getElementById('root');
let api;
try { api = await initBackend(); }
catch (e) { root.innerHTML = `<div class="loading">서버에 연결하지 못했어요.<br><small>${esc(e.message)}</small></div>`; throw e; }

let code = null, game = null, unsub = null;
let tab = 'screen';
let showAnswer = false;
let draft = null;      // 설정 편집 중인 값
let draftDirty = false;
let priv = null;            // 이 게임의 비밀 데이터 (교사만 읽을 수 있는 Firebase 영역)
let privLoaded = false;     // 비밀 데이터 읽기를 한 번이라도 마쳤는지
let condDraft = {};         // 설정 탭에서 고치는 중인 비밀 문장 { 종목태그: 문장 }
let unsubPriv = null;
const lastTeamSecret = {};  // 모둠별로 마지막에 올린 구매 정보
const SECRET_LS = 'mx_secret_data';
const localSecret = () => { try { const d = JSON.parse(localStorage.getItem(SECRET_LS)); return isValidSecret(d) ? d : null; } catch (e) { return null; } };
const PRIV = c => `secrets/${c}/private`;
let hostOK = false;   // 교사 비밀번호 확인됨
const isHost = () => api.mode === 'local' || hostOK || game?.hostUid === api.uid;
const G = () => `games/${code}`;

// ------------------------------------------------------------ 입구
function gateView(msg = '') {
  let recent = []; try { recent = JSON.parse(localStorage.getItem('mx_host_codes')) || []; } catch (e) {}
  root.innerHTML = `
  ${modeBanner(api)}
  <main class="login">
    <div class="login-hero">${titleBlock('xl')}<p class="hero-sub">교사용 진행 화면</p></div>
    <form class="login-card" id="gateForm" autocomplete="off">
      <div class="lc-head">게임 만들기 / 열기</div>
      <label>수업코드<input id="gCode" maxlength="15" placeholder="예: 2-3 또는 2반3 (반마다 다르게)"></label>
      <p class="hint">한글·영문·숫자·-·_ 2~15자. 학생들은 이 코드로 입장합니다.</p>
      <label>교사 비밀번호<input id="gPin" type="password" maxlength="12" placeholder="4~12자 (학생에게 알려 주지 마세요)"></label>
      <p class="hint">새 게임을 만들 때 정한 비밀번호를 넣으면 다른 컴퓨터·브라우저에서도 진행할 수 있어요.</p>
      <div class="lc-msg">${esc(msg)}</div>
      <div class="row-btns"><button class="btn primary big" data-g="new" type="submit">새 게임 만들기</button><button class="btn ghost big" data-g="open" type="button">기존 게임 열기</button></div>
      ${recent.length ? `<div class="recent">최근 만든 코드: ${recent.map(c => `<button type="button" class="chip" data-recent="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    </form>
  </main>`;
  const input = document.getElementById('gCode');
  const go = async mode => {
    const c = input.value.trim(); const pin = document.getElementById('gPin').value.trim(); const m = document.querySelector('.lc-msg');
    if (!validCode(c)) return (m.textContent = '수업코드 형식을 확인하세요. (2~15자, 한글·영문·숫자·-·_)');
    m.textContent = '확인 중…';
    try {
      const exist = await api.get(`games/${c}/hostUid`);
      hostOK = false;
      if (mode === 'new') {
        if (exist) return (m.textContent = '이미 있는 코드예요. "기존 게임 열기"를 누르거나 다른 코드를 쓰세요.');
        if (pin.length < 4) return (m.textContent = '교사 비밀번호를 4자 이상 정해 주세요.');
        const ls = localSecret();
        await api.update('', { [`games/${c}`]: initialGame(clone(DEFAULT_SETTINGS), api.uid), [`secrets/${c}`]: { pin, claims: { [api.uid]: pin }, ...(ls ? { private: ls } : {}) } });
        hostOK = true; remember(c);
      } else {
        if (!exist) return (m.textContent = '그 코드의 게임이 없어요.');
        hostOK = await checkClaim(c);
        if (!hostOK && pin) {
          if (!(await claim(c, pin))) return (m.textContent = '교사 비밀번호가 맞지 않아요. (비밀번호 없이 열면 보기만 가능)');
        }
      }
      code = c; open();
    } catch (err) { m.textContent = '실패: ' + err.message; }
  };
  document.getElementById('gateForm').onsubmit = e => { e.preventDefault(); go('new'); };
  root.querySelector('[data-g=open]').onclick = () => go('open');
  root.querySelectorAll('[data-recent]').forEach(b => b.onclick = () => { input.value = b.dataset.recent; go('open'); });
}
async function checkClaim(c) {
  try { return !!(await api.get(`secrets/${c}/claims/${api.uid}`)); } catch (e) { return false; }
}
async function claim(c, pin) {
  try {
    if (api.mode === 'local') { const real = await api.get(`secrets/${c}/pin`); if (real && real !== pin) return false; }
    await api.set(`secrets/${c}/claims/${api.uid}`, pin);
    hostOK = true; remember(c); return true;
  } catch (e) { return false; }
}
function remember(c) {
  let r = []; try { r = JSON.parse(localStorage.getItem('mx_host_codes')) || []; } catch (e) {}
  r = [c, ...r.filter(x => x !== c)].slice(0, 8); try { localStorage.setItem('mx_host_codes', JSON.stringify(r)); } catch (e) {}
}
function open() {
  if (unsub) unsub();
  if (unsubPriv) { unsubPriv(); unsubPriv = null; }
  draft = null; draftDirty = false; priv = null; privLoaded = false; condDraft = {};
  for (const k in lastTeamSecret) delete lastTeamSecret[k];
  unsub = api.on(G(), v => {
    if (!v) { code = null; game = null; gateView('게임이 삭제되었어요.'); return; }
    game = v; if (!draftDirty) draft = clone(game.config);
    if (isHost() && !unsubPriv) watchPriv();
    syncSecrets();
    keepFocus(render);
  });
}
// 비밀 데이터 구독 (교사 권한이 있을 때만 읽힘)
function watchPriv() {
  if (unsubPriv) unsubPriv();
  unsubPriv = null;
  try {
    unsubPriv = api.on(PRIV(code), v => {
      priv = isValidSecret(v) ? v : null; privLoaded = true;
      if (!draftDirty) condDraft = clone(priv?.conditions || {});
      syncSecrets(); keepFocus(render);
    });
  } catch (e) { privLoaded = true; }
}
// 교사 화면이 '지금 공개해도 되는 것'만 학생 쪽(pub, teamSecrets)에 올림
let syncing = false, syncAgain = false;
async function syncSecrets() {
  if (!game || !isHost() || !privLoaded) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true; syncAgain = false;
  try {
    const exs = exList(game.config); const base = (game.config?.revealRounds || [3])[0];
    // 1) 예전 방식으로 공개 설정에 들어 있던 비밀 문장은 비밀 영역으로 옮기고 지움
    const leaked = exs.filter(e => e.condition && String(e.condition).trim());
    if (leaked.length || !priv) {
      const src = priv || localSecret();
      if (src) {
        const np = clone(src); np.conditions = np.conditions || {};
        for (const e of leaked) if (!priv || !priv.conditions?.[e.tag || e.id]) np.conditions[e.tag || e.id] = e.condition;
        if (!priv) await api.set(PRIV(code), np);
        else if (leaked.length) await api.set(`${PRIV(code)}/conditions`, np.conditions);
        if (leaked.length) {
          const upd = {}; exs.forEach((e, i) => { if (e.condition) upd[`config/exchanges/${i}/condition`] = ''; });
          await api.update(G(), upd);
        }
        return;   // 바뀐 값이 다시 들어오면 그때 이어서 올림
      }
    }
    if (!priv) return;
    // 2) 공개분
    const pub = buildPub(game.state, exs, priv, base);
    if (JSON.stringify(pub) !== JSON.stringify(normalizePub(game.pub))) await api.set(`${G()}/pub`, pub);
    // 3) 정보 구매한 모둠에게만 보낼 글자
    for (const t of TEAMS) {
      const rv = game.teams?.[t]?.reveals || {}; const out = {};
      for (const e of exs) { const lv = num(rv[e.id]); if (lv > 0) out[e.id] = boughtSegs(priv.conditions?.[e.tag || e.id], base, lv); }
      const js = JSON.stringify(out);
      if (lastTeamSecret[t] !== js) { await api.set(`teamSecrets/${code}/${t}`, Object.keys(out).length ? out : null); lastTeamSecret[t] = js; }
    }
  } catch (e) { console.warn('sync', e); }
  finally { syncing = false; if (syncAgain) setTimeout(syncSecrets, 0); }
}
// 같은 모둠·같은 별명으로 여러 번 들어온 기록은 화면에 한 번만 (가장 최근 기록 기준)
function uniqMembers(members) {
  const best = {};
  for (const [uid, m] of Object.entries(members || {})) {
    if (!m) continue;
    const key = m.team + '|' + String(m.nick || '').trim();
    if (!best[key] || num(m.at) > num(best[key].at)) best[key] = { uid, ...m };
  }
  return Object.values(best);
}
// Firebase 는 빈 값/배열을 다르게 돌려줄 수 있어 비교 전에 모양을 맞춤
function normalizePub(p) {
  if (!p) return null;
  const arr = v => (Array.isArray(v) ? v : Object.values(v || {}));
  const cond = {}; for (const [k, v] of Object.entries(p.cond || {})) cond[k] = arr(v).map(sg => (sg.t != null ? { r: sg.r, t: sg.t } : { r: sg.r, m: sg.m }));
  return { news: p.news || null, hints: arr(p.hints).map(h => (h.text ? { round: h.round, stock: h.stock, text: h.text } : { round: h.round })), cond };
}

// ------------------------------------------------------------ 화면 틀
function render() {
  if (!game) return;
  const st = game.state || {}; const total = num(game.config?.totalRounds, TOTAL_ROUNDS);
  root.innerHTML = `
  ${modeBanner(api)}
  ${isHost() && privLoaded && !priv ? '<div class="mode-banner warn">비밀 데이터(연표·힌트·비밀 문장)가 아직 없어요. <b>설정</b> 탭에서 ‘비밀 데이터 파일 불러오기’를 해 주세요.</div>' : ''}
  ${isHost() ? '' : '<div class="mode-banner warn unlock">보기 전용이에요. 교사 비밀번호를 넣으면 진행할 수 있어요. <input id="unlockPin" type="password" maxlength="12" placeholder="교사 비밀번호"> <button class="btn primary sm" data-act="unlock">확인</button></div>'}
  <header class="topbar host">
    <div class="tb-left">${logoSVG('logo sm')}<div class="tb-title"><span class="badge sm">데블스반송의</span><b>미스터리 거래소</b></div></div>
    <div class="round-box"><div class="round-tag">ROUND ${st.round || 0}<small> / ${total}</small></div><div class="phase ph-${st.phase}">${PHASE[st.phase] || ''}</div>${timerHTML(st)}</div>
    <div class="tb-right"><span class="codechip">수업코드 <b>${esc(code)}</b></span>${controls(st, total)}</div>
  </header>
  <nav class="tabs">${[['screen', '앞 화면'], ['teams', '모둠 · 피스'], ['settings', '설정'], ['log', '거래 기록'], ['study', '용어 학습']]
    .map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}
    <span class="spacer"></span><button class="btn ghost sm" data-act="fs">전체 화면</button><button class="btn ghost sm" data-act="leave">나가기</button></nav>
  <div class="tab-body">${({ screen: screenView, teams: teamsView, settings: settingsView, log: logView, study: studyView }[tab])()}</div>`;
}
function controls(st, total) {
  if (!isHost()) return '';
  const b = (act, label, cls = 'primary') => `<button class="btn ${cls}" data-act="${act}">${label}</button>`;
  switch (st.phase) {
    case 'lobby': return b('start', '게임 시작 ▶ 1라운드 거래');
    case 'trading': return b('plus1', '+1분', 'ghost') + b('close', '거래 마감', 'warn');
    case 'closed': return b('reopen', '거래 다시 열기', 'ghost') + (st.round >= total
      ? b('final', '최종 결산 ▶ (마지막 가격 반영)')
      : b('advance', `${st.round + 1}라운드 시작 ▶ (가격 반영)`));
    // 예전 방식(주가 발표 단계)으로 진행 중이던 게임용
    case 'result': return st.round >= total ? b('end', '최종 결과 발표') : b('next', `${st.round + 1}라운드 거래 시작 ▶`);
    default: return '';
  }
}

// ------------------------------------------------------------ 앞 화면
function screenView() {
  const st = game.state || {}; const cfg = game.config; const exs = exList(cfg); const total = num(cfg.totalRounds, TOTAL_ROUNDS);
  const base = (cfg.revealRounds || [3])[0]; const k = priceIdx(st);
  if (st.phase === 'lobby') {
    const mem = uniqMembers(game.members);
    return `<section class="proj lobby-proj">
      ${titleBlock('xl')}
      <div class="join-code">접속 주소에서 <b>수업코드 ${esc(code)}</b> 입력</div>
      <div class="join-grid">${TEAMS.map(t => { const ms = mem.filter(m => m.team === t);
        return `<div class="jg"><b>${teamName(t)}</b><span>${ms.length ? ms.map(m => esc(m.nick)).join(', ') : '<i>입장 대기</i>'}</span></div>`; }).join('')}</div>
      <p class="proj-note">지금은 <b>용어 공부 시간</b>입니다. 각자 화면의 용어 카드와 퀴즈를 풀어 보세요.</p>
    </section>`;
  }
  if (st.phase === 'ended') {
    const r = ranking(game);
    return `<section class="proj ended big">${titleBlock()}<h2>최종 결산</h2>
      <div class="podium">${r.map((x, i) => `<div class="pd ${i < 3 ? 'top' + (i + 1) : ''}"><span>${i + 1}위</span><b>${teamName(x.t)}</b><em>${fmt(x.asset)}원</em></div>`).join('')}</div>
      <div class="final-prices">${exs.map(e => `<div><b>${e.tag ? esc(e.tag) + '. ' : ''}${esc(e.name)}</b><span>10,000 → ${fmt(priceAt(game.prices, e.id, k))}원</span></div>`).join('')}</div>
      ${hintsHTML(game.pub, st, exs)}
      <div class="final-conds">${exs.filter(e => priv?.conditions?.[e.tag || e.id]).map(e => `<div class="cond small"><div class="cond-name">${esc(e.name)}</div><div class="cond-text"><span class="ct">${conditionHTML(priv.conditions[e.tag || e.id], base, 99, 0, true)}</span></div></div>`).join('')}</div>
    </section>`;
  }
  const statsRound = st.round;
  const cols = exs.map(e => {
    const p = priceAt(game.prices, e.id, k), pv = priceAt(game.prices, e.id, Math.max(0, k - 1)); const c = changeTag(p, pv);
    const ls = roundStats(game.teams, e.id, statsRound);
    return `<div class="pcol">
      <div class="ex-card static"><div class="ex-icon" style="--c:${e.color}">${iconSVG(e.icon, e.color)}</div><div class="ex-name">${e.tag ? `<span class="ex-tag">${esc(e.tag)}</span>` : ''}${esc(e.name)}</div></div>
      <div class="minicard">
        <div class="mc-chart">${chartSVG(priceSeries(game.prices, e.id, k), { total })}</div>
        <div class="price-tag ${c.cls}">${k > 0 ? c.arrow : ''} ${fmt(p)}원</div>
        ${st.phase === 'result' ? `<div class="chg-big ${c.cls}">${c.arrow} ${fmt(Math.abs(c.d))}원</div>` : ''}
        <div class="mc-stats"><div class="mcs-row"><span>보유 총량 :</span><b>총 ${fmt(ls.totalHold)} 주</b></div>
        <div class="mcs-row two"><span>매수 <b>${fmt(ls.buy)}</b> 주</span><span>매도 <b>${fmt(ls.sell)}</b> 주</span></div></div>
      </div>
      <div class="cond vertical"><div class="cond-text"><span class="ct">${game.pub?.cond?.[e.id]
        ? (showAnswer && priv ? conditionHTML(priv.conditions?.[e.tag || e.id], base, st.round, 0, true) : pubCondHTML(game.pub.cond[e.id]))
        : (hintFor(game.pub, e.tag) ? '💡 “' + esc(hintFor(game.pub, e.tag).text) + '”' : '<span class="cond-empty">힌트 카드 대기 중</span>')}</span></div></div>
    </div>`;
  }).join('');
  const r = ranking(game);
  return `<section class="proj">
    <div class="proj-head"><div class="proj-round">ROUND ${st.round}</div><div class="phase big ph-${st.phase}">${PHASE[st.phase]}</div>${timerHTML(st, 'big')}
      <label class="answer-toggle"><input type="checkbox" data-act="answer" ${showAnswer ? 'checked' : ''}> 조건 정답 보기 (교사 확인용)</label></div>
    ${newsHTML(game.pub, st, true)}
    ${hintsHTML(game.pub, st, exs)}
    <div class="pgrid" style="--n:${exs.length}">${cols}</div>
    <div class="panel rank-mini proj-rank"><h3>모둠별 자산</h3><div class="rk">${r.map((x, i) => `<div class="rk-i"><span>${i + 1}위</span><b>${teamName(x.t)}</b><em>${fmt(x.asset)}원</em><small>◆${fmt(x.T.pieces)}</small></div>`).join('')}</div></div>
  </section>`;
}

// ------------------------------------------------------------ 모둠·피스
function teamsView() {
  const cfg = game.config; const exs = exList(cfg); const k = priceIdx(game.state); const mem = uniqMembers(game.members);
  return `<section class="panel wide">
    <div class="panel-head"><h3>모둠 현황 · 피스 지급</h3>${isHost() ? '<div class="row-btns"><button class="btn primary sm" data-allp="1">모든 모둠 피스 +1</button></div>' : ''}</div>
    <table class="tbl big"><tr><th>모둠</th><th>접속 학생</th><th>현금</th>${exs.map(e => `<th>${esc(e.name)}</th>`).join('')}<th>자산</th><th>피스</th>${isHost() ? '<th>피스 지급</th>' : ''}</tr>
    ${TEAMS.map(t => { const T = game.teams?.[t] || {}; const ms = mem.filter(m => m.team === t);
      return `<tr><td><b>${teamName(t)}</b></td><td class="small">${ms.map(m => isHost()
        ? `<span class="mem-chip">${esc(m.nick)}<select data-move="${m.uid}" title="모둠 옮기기">${TEAMS.map(x => `<option value="${x}" ${x === t ? 'selected' : ''}>${teamName(x)}</option>`).join('')}</select><button data-kick="${m.uid}" title="명단에서 빼기">✕</button></span>`
        : esc(m.nick)).join(' ') || '-'}</td><td>${fmt(T.cash)}</td>
      ${exs.map(e => `<td>${fmt(T.hold?.[e.id])}</td>`).join('')}<td class="goldtxt">${fmt(teamAsset(T, exs, game.prices, k))}</td><td>◆ ${fmt(T.pieces)}</td>
      ${isHost() ? `<td class="nowrap"><button class="btn ghost sm" data-piece="${t}:-1">−1</button> <button class="btn primary sm" data-piece="${t}:1">+1</button> <button class="btn primary sm" data-piece="${t}:3">+3</button></td>` : ''}</tr>`; }).join('')}
    </table>
    <p class="hint">피스는 역사 퀴즈 정답, 미션 성공 등의 보상으로 지급해 보세요. 학생은 거래 시간에 피스로 정보 구매 또는 현금 ${fmt(num(cfg.pieceCash, 10000))}원 교환을 할 수 있습니다.</p>
  </section>`;
}

// ------------------------------------------------------------ 설정
function settingsView() {
  const d = draft || clone(game.config); const exs = exList(d); const lobby = game.state?.phase === 'lobby';
  const base = (d.revealRounds || [3])[0];
  const ruleFields = (e, i) => {
    const r = e.rule || {}; const f = (key, label, step = 100) => `<label>${label}<input type="number" step="${step}" data-rule="${i}:${key}" value="${esc(r[key] ?? '')}"></label>`;
    const prev = priv ? previewPrices(e, num(d.totalRounds, TOTAL_ROUNDS), priv.timeline) : null;
    return `<div class="rule-box">
      <label>주가 규칙<select data-rule="${i}:type">
        <option value="timeline" ${r.type === 'timeline' ? 'selected' : ''}>연표 등락률 (역사 종목)</option>
        <option value="sequence" ${r.type === 'sequence' ? 'selected' : ''}>정해진 값 (로고 종목)</option>
        ${/* 예전 규칙 (사용 안 함)
        <option value="demand">거래 반응형</option><option value="linear">일차함수형</option> */ ''}
        </select></label>
      ${r.type === 'timeline' ? `<label>연표 열<select data-rulekey="${i}">${Object.keys(STOCKS).map(key => `<option value="${key}" ${r.key === key ? 'selected' : ''}>${key} (${esc(STOCKS[key])})</option>`).join('')}</select></label>
        <p class="hint">등락률은 비밀 데이터 파일(timeline)에서 고쳐요.</p>` : ''}
      ${r.type === 'sequence' ? `<label class="full">주가 ${num(d.totalRounds, TOTAL_ROUNDS) + 1}개 (시작, 1R후 … ${num(d.totalRounds, TOTAL_ROUNDS)}R후, 쉼표로 구분)<input data-seq="${i}" value="${esc((r.values || []).join(', '))}"></label>` : ''}
      ${/* ---- 예전 규칙 입력칸 (사용 안 함) ----
      r.type === 'linear' ? 시작가 · 처음 기울기 · 몇 라운드까지 · 이후 기울기 · 최저가
      r.type === 'demand' ? 시작가 · 기본 변화 · 매수/매도 1주당 · 보유 총량 증감 1주당 · 보유 총량 1주당 · 보유 모둠 1팀당 · 최저가
      ------------------------------------ */ ''}
      ${prev ? `<div class="preview-line">미리 계산: ${prev.map((v, k) => `<span>${k === 0 ? '시작' : k + 'R'} <b>${fmt(v)}</b></span>`).join('')}</div>` : ''}
    </div>`;
  };
  return `<section class="panel wide settings">
    <div class="panel-head"><h3>게임 설정 ${draftDirty ? '<span class="dirty">· 저장 안 됨</span>' : ''}</h3>
      ${isHost() ? `<div class="row-btns"><button class="btn ghost sm" data-act="revert">되돌리기</button><button class="btn primary" data-act="save">설정 저장</button></div>` : ''}</div>
    ${lobby ? '' : '<p class="mode-banner warn inline">게임이 진행 중이에요. 조건 문장·이름·규칙은 바로 반영되지만, 시작 현금·시작가는 게임 초기화 후에 적용됩니다.</p>'}
    <div class="fgrid">
      <label>시작 현금(원)<input type="number" step="1000" data-cfg="startCash" value="${num(d.startCash)}"></label>
      <label>시작 피스(개)<input type="number" data-cfg="startPieces" value="${num(d.startPieces)}"></label>
      <label>피스 1개 현금 교환(원)<input type="number" step="1000" data-cfg="pieceCash" value="${num(d.pieceCash)}"></label>
      <label>정보 구매 1회 비용(피스)<input type="number" data-cfg="infoCost" value="${num(d.infoCost)}"></label>
      <label>라운드 거래 시간(분)<input type="number" step="0.5" min="0.5" data-cfg="tradeMinutes" value="${num(d.tradeMinutes, 5)}"></label>
      <label class="check"><input type="checkbox" data-cfg="autoClose" ${d.autoClose !== false ? 'checked' : ''}> 시간이 끝나면 자동으로 거래 마감</label>
    </div>
    <div class="secret-box"><h4>🔒 비밀 데이터 <small>(연표 등락률 · 헤드라인 · 힌트 카드 · 비밀 문장)</small></h4>
      <p class="hint">학생 기기에는 보내지 않고, 교사만 읽을 수 있는 곳에 저장돼요. 라운드가 되면 그때 공개할 부분만 학생 화면에 올라가요.
      상태: <b>${priv ? '불러옴 ✓' : '없음 — 파일을 불러오세요'}</b> ${localSecret() ? '· 이 브라우저에 파일 기억됨' : ''}</p>
      ${isHost() ? `<div class="row-btns"><label class="btn primary sm filebtn">비밀 데이터 파일 불러오기<input type="file" accept=".json,application/json" data-secretfile hidden></label>
      <button class="btn ghost sm" data-act="exportsecret" ${priv ? '' : 'disabled'}>지금 비밀 데이터 파일로 내려받기</button></div>` : ''}
    </div>
    ${priv ? `<div class="timeline-box"><h4>연표 데이터 · 힌트 카드 <small>(교사만 보임 · 수정은 비밀 데이터 파일에서)</small></h4>
      <table class="tbl"><tr><th>R</th><th>연도</th><th>헤드라인</th>${Object.keys(STOCKS).map(k2 => `<th>${k2}</th>`).join('')}<th>힌트 카드</th></tr>
      ${(priv.timeline || []).map(t => { const h = (priv.hints || []).find(x => num(x.round) === num(t.round)); return `<tr><td>${t.round}</td><td>${esc(t.year)}</td><td>${esc(t.headline)}</td>${Object.keys(STOCKS).map(k2 => { const v = num(t.change?.[k2]); return `<td class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${v}%</td>`; }).join('')}<td class="small">${h ? `${esc(h.stock)}: ${esc(h.text)}` : ''}</td></tr>`; }).join('')}
      </table></div>` : ''}
    <div class="cond-help"><b>주가변동조건 쓰는 법</b> · 그냥 쓴 글자는 <b>${base}라운드</b>에 공개, <code>[[6:글자]]</code>는 6라운드, <code>[[9:글자]]</code>는 9라운드에 공개됩니다. 공개 전에는 글자 수만큼 □로 보여요.</div>
    ${exs.map((e, i) => `
    <div class="ex-edit">
      <div class="ee-head"><div class="ex-icon" style="--c:${e.color}">${iconSVG(e.icon, e.color)}</div>
        <label>이름<input data-ex="${i}:name" value="${esc(e.name)}" maxlength="14"></label>
        <label>아이콘<select data-ex="${i}:icon">${Object.entries(ICON_NAMES).map(([k, n]) => `<option value="${k}" ${e.icon === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>색<input type="color" data-ex="${i}:color" value="${esc(e.color)}"></label>
        ${e.tag ? `<span class="pill-tag">${esc(e.tag)}</span>` : ''}</div>
      <label class="full">주가변동조건 🔒 <small>(교사만 보임)</small><textarea rows="2" data-cond="${esc(e.tag || e.id)}" ${priv ? '' : 'disabled'} placeholder="${priv ? '' : '비밀 데이터를 먼저 불러오세요'}">${esc(condDraft[e.tag || e.id] || '')}</textarea></label>
      <div class="cond-preview">${[0, ...(d.revealRounds || [3, 6, 9])].map(r => `<div><span class="pv-r">${r === 0 ? '1~2R' : r + 'R~'}</span><span class="ct">${conditionHTML(condDraft[e.tag || e.id] || '', base, r)}</span></div>`).join('')}</div>
      ${ruleFields(e, i)}
    </div>`).join('')}
    ${isHost() ? `<div class="danger-zone"><h4>교사 비밀번호</h4>
      <p class="hint">함께 수업하는 선생님께 교사용 주소·수업코드·이 비밀번호를 알려 주면, 다른 컴퓨터에서도 진행할 수 있어요. (비밀번호 없이 만든 게임도 여기서 정할 수 있어요)</p>
      <div class="row-btns"><input id="newPin" type="password" maxlength="12" placeholder="새 비밀번호 4~12자"><button class="btn primary" data-act="setpin">비밀번호 정하기 / 바꾸기</button></div></div>
    <div class="danger-zone"><h4>게임 관리</h4><div class="row-btns">
      <button class="btn warn" data-act="reset">게임 초기화 (설정 유지, 처음부터)</button>
      <button class="btn warn" data-act="resetdefault">새 기본 규칙으로 초기화 (12라운드 · 6종목)</button>
      <button class="btn ghost" data-act="kick">접속 학생 목록 비우기</button>
      <button class="btn danger" data-act="delete">게임 삭제</button></div></div>` : ''}
  </section>`;
}

// ------------------------------------------------------------ 기록, 학습
function logView() {
  const names = Object.fromEntries(exList(game.config).map(e => [e.id, e.name]));
  const rows = Object.values(game.log || {}).sort((a, b) => b.at - a.at).slice(0, 300);
  const txt = l => ({ buy: `매수 · ${esc(names[l.ex])} ${fmt(l.qty)}주 × ${fmt(l.price)}원 = ${fmt(l.qty * l.price)}원`, sell: `매도 · ${esc(names[l.ex])} ${fmt(l.qty)}주 × ${fmt(l.price)}원 = ${fmt(l.qty * l.price)}원`,
    info: `정보 구매 · ${esc(names[l.ex])} ${l.level}R 내용`, cash: `피스 → 현금 ${fmt(l.amount)}원`, grant: `피스 지급 ${l.qty > 0 ? '+' : ''}${l.qty}` }[l.type] || esc(l.type));
  return `<section class="panel wide"><h3>거래 기록 (최근 300건)</h3>
    <table class="tbl"><tr><th>라운드</th><th>모둠</th><th>별명</th><th>내용</th><th>시각</th></tr>
    ${rows.map(l => `<tr><td>R${l.round}</td><td>${teamName(l.team)}</td><td>${esc(l.nick || '')}</td><td class="tag-${l.type}">${txt(l)}</td><td class="small">${new Date(l.at).toLocaleTimeString('ko-KR')}</td></tr>`).join('') || '<tr><td colspan="5" class="dim">기록 없음</td></tr>'}
    </table></section>`;
}
function studyView() {
  return `<section class="study proj-study"><div class="study-head"><div><span class="badge">게임 전</span><h2>용어 공부 시간</h2><p>카드를 눌러 뜻을 확인하세요.</p></div></div>
    ${termsHTML()}<h3 class="quiz-h">확인 퀴즈</h3>${quizHTML()}<h3 class="quiz-h">게임 규칙</h3>${RULES_HTML}</section>`;
}

// ------------------------------------------------------------ 진행 동작
async function setPhase(upd) { await api.update(G(), upd); }
// r라운드 사건의 가격 변동을 계산 (r+1라운드 시작 때, 또는 최종 결산 때 반영)
async function priceUpdates(r) {
  const exs = exList(game.config);
  const teams = await api.get(`${G()}/teams`); const prices = await api.get(`${G()}/prices`);
  const upd = {};
  for (const e of exs) {
    const s = roundStats(teams, e.id, r);
    const prev = priceAt(prices, e.id, r - 1);
    upd[`prices/${e.id}/${r}`] = nextPrice(e, r, prev, s, priv?.timeline || []);
    upd[`stats/${r}/${e.id}`] = s;
  }
  return upd;
}
// 다음 라운드 시작(가격 반영) 또는 최종 결산. 두 번 눌러도 한 번만 반영
async function advance(final) {
  if (!priv) { toast('비밀 데이터(연표)를 먼저 불러와야 가격을 계산할 수 있어요. 설정 탭을 확인하세요.', 'err'); return; }
  const st = await api.get(`${G()}/state`);
  if (!st || st.phase !== 'closed') return;
  const upd = await priceUpdates(st.round);
  if (final) upd['state/phase'] = 'ended';
  else Object.assign(upd, { 'state/round': st.round + 1, 'state/phase': 'trading', ...timerFields(game.config) });
  await api.update(G(), upd);
}
// 예전 방식(주가 발표 단계)용
async function announcePrices() {
  const upd = await priceUpdates(game.state.round); upd['state/phase'] = 'result'; await api.update(G(), upd);
}
async function grantPieces(t, d) {
  const res = await api.tx(`${G()}/teams/${t}`, T => { if (!T) return T; T.pieces = Math.max(0, num(T.pieces) + d); return T; });
  if (res.committed) await api.push(`${G()}/log`, { team: t, nick: '선생님', type: 'grant', qty: d, round: game.state.round, at: Date.now() });
}
async function saveSettings() {
  const d = clone(draft);
  for (const e of exList(d)) {
    if (e.rule?.type === 'sequence' && typeof e.rule.values === 'string') e.rule.values = e.rule.values.split(',').map(s => num(s.trim()));
    if (e.rule && e.rule.type !== 'sequence') delete e.rule.values;   // 비밀 주가가 학생 기기로 가지 않게
  }
  const upd = { config: d };
  if (game.state?.phase === 'lobby') {
    for (const e of exList(d)) upd[`prices/${e.id}`] = [startPrice(e)];
    for (const t of TEAMS) { upd[`teams/${t}/cash`] = num(d.startCash); upd[`teams/${t}/pieces`] = num(d.startPieces); }
  }
  for (const e of exList(d)) e.condition = '';   // 비밀 문장은 공개 설정에 두지 않음
  await api.update(G(), upd);
  if (priv) await api.set(`${PRIV(code)}/conditions`, condDraft);
  draftDirty = false; toast('설정을 저장했어요.', 'ok');
}

root.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; render(); return; }
  const p = e.target.closest('[data-piece]'); if (p) { const [tm, d] = p.dataset.piece.split(':'); await grantPieces(tm, num(d)); toast(`${teamName(tm)} 피스 ${num(d) > 0 ? '+' : ''}${d}`, 'ok'); return; }
  const kk = e.target.closest('[data-kick]');
  if (kk) { const m = game.members?.[kk.dataset.kick]; if (m && await askConfirm(`<b>${esc(m.nick)}</b>(${teamName(m.team)})을 명단에서 뺄까요?<br><small>그 학생 화면은 입장 화면으로 돌아가요. 모둠의 현금·주식은 그대로예요.</small>`, '빼기')) { await api.remove(`${G()}/members/${kk.dataset.kick}`); toast('명단에서 뺐어요.', 'ok'); } return; }
  if (e.target.closest('[data-allp]')) { for (const tm of TEAMS) await grantPieces(tm, 1); toast('모든 모둠에 피스 +1', 'ok'); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act; const st = game?.state || {};
  try {
    if (act === 'unlock') { const pin = (document.getElementById('unlockPin')?.value || '').trim(); if (await claim(code, pin)) { toast('교사 권한을 받았어요.', 'ok'); watchPriv(); render(); } else toast('비밀번호가 맞지 않아요.', 'err'); }
    else if (act === 'answer') { showAnswer = a.checked; render(); }
    else if (act === 'fs') { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); }
    else if (act === 'leave') { hostOK = false; if (unsub) unsub(); unsub = null; game = null; code = null; gateView(); }
    else if (act === 'start') { if (!priv) return toast('비밀 데이터(연표·힌트·비밀 문장)를 먼저 불러오세요. 설정 탭에 있어요.', 'err'); if (await askConfirm('게임을 시작할까요?<br>1라운드 거래가 바로 열립니다.', '시작')) await setPhase({ 'state/round': 1, 'state/phase': 'trading', ...timerFields(game.config) }); }
    else if (act === 'close') await setPhase({ 'state/phase': 'closed' });
    else if (act === 'reopen') await setPhase({ 'state/phase': 'trading', ...timerFields(game.config) });
    else if (act === 'plus1') { const r = remainingMs(st) ?? 0; await setPhase({ 'state/timerStart': api.TS(), 'state/timerMs': r + 60000 }); }
    else if (act === 'setpin') { const pin = (document.getElementById('newPin')?.value || '').trim(); if (pin.length < 4) return toast('비밀번호는 4자 이상이에요.', 'err'); await api.update(`secrets/${code}`, { pin, [`claims/${api.uid}`]: pin }); hostOK = true; toast('교사 비밀번호를 정했어요.', 'ok'); render(); }
    else if (act === 'advance') { await advance(false); toast(`가격 반영! ${st.round + 1}라운드 시작`, 'big'); }
    else if (act === 'final') { if (await askConfirm('12라운드 가격 변동을 반영하고 최종 결산할까요?', '최종 결산')) await advance(true); }
    else if (act === 'announce') await announcePrices();
    else if (act === 'next') await setPhase({ 'state/round': st.round + 1, 'state/phase': 'trading', ...timerFields(game.config) });
    else if (act === 'end') await setPhase({ 'state/phase': 'ended' });
    else if (act === 'save') await saveSettings();
    else if (act === 'exportsecret') {
      const data = { ...clone(priv), conditions: { ...(priv?.conditions || {}), ...condDraft } };
      const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a2.download = '비밀데이터_미스터리거래소.json'; document.body.appendChild(a2); a2.click(); a2.remove();
    }
    else if (act === 'revert') { draft = clone(game.config); condDraft = clone(priv?.conditions || {}); draftDirty = false; render(); }
    else if (act === 'resetdefault') {
      if (await askConfirm('새 기본 규칙(12라운드 · 6종목 · 연표)으로 게임을 처음부터 다시 만들까요?<br>거래·주가·피스 기록과 이 게임의 설정이 지워집니다. 접속 학생은 유지돼요.', '초기화')) {
        const g = initialGame(clone(DEFAULT_SETTINGS), game.hostUid); g.members = game.members || null; await api.set(G(), g); await clearTeamSecrets(); draft = null; draftDirty = false; toast('새 규칙으로 초기화했어요.', 'ok');
      }
    }
    else if (act === 'reset') {
      if (await askConfirm('게임을 처음(용어 공부 · 대기)으로 되돌릴까요?<br>모든 거래·주가·피스 기록이 지워집니다. 설정과 접속 학생은 유지돼요.', '초기화')) {
        const g = initialGame(clone(game.config), game.hostUid); g.members = game.members || null; await api.set(G(), g); await clearTeamSecrets(); toast('초기화했어요.', 'ok');
      }
    }
    else if (act === 'kick') { if (await askConfirm('접속 학생 목록을 비울까요?<br>학생들은 다시 로그인해야 합니다.', '비우기')) await api.remove(`${G()}/members`); }
    else if (act === 'delete') { if (await askConfirm(`<b>${esc(code)}</b> 게임을 완전히 삭제할까요? 되돌릴 수 없어요.`, '삭제')) { if (unsub) unsub(); unsub = null; await api.update('', { [G()]: null, [`secrets/${code}`]: null, [`teamSecrets/${code}`]: null }); game = null; code = null; gateView('삭제했어요.'); } }
  } catch (err) { toast('실패: ' + err.message, 'err'); }
});
async function clearTeamSecrets() {
  for (const k in lastTeamSecret) delete lastTeamSecret[k];
  try { await api.remove(`teamSecrets/${code}`); } catch (e) {}
}
root.addEventListener('change', async e => {
  const sf = e.target.closest('[data-secretfile]');
  if (sf) {
    const file = sf.files && sf.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!isValidSecret(data)) return toast('비밀 데이터 파일 형식이 아니에요.', 'err');
      try { localStorage.setItem(SECRET_LS, JSON.stringify(data)); } catch (e2) {}
      await api.set(PRIV(code), data);
      draftDirty = false; condDraft = clone(data.conditions || {});
      toast('비밀 데이터를 불러왔어요.', 'ok');
    } catch (err) { toast('불러오기 실패: ' + err.message, 'err'); }
    sf.value = ''; return;
  }
  const mv = e.target.closest('[data-move]'); if (!mv) return;
  try { await api.update(`${G()}/members/${mv.dataset.move}`, { team: mv.value }); toast(`${teamName(mv.value)}로 옮겼어요.`, 'ok'); }
  catch (err) { toast('실패: ' + err.message, 'err'); }
});
root.addEventListener('input', e => {
  const el = e.target; if (el.dataset.move || el.dataset.secretfile != null) return; if (!draft) return;
  const exs = draft.exchanges;
  if (el.dataset.cond) { condDraft[el.dataset.cond] = el.value; }
  else if (el.dataset.cfg) { draft[el.dataset.cfg] = el.type === 'checkbox' ? el.checked : num(el.value); }
  else if (el.dataset.ex) { const [i, key] = el.dataset.ex.split(':'); exs[i][key] = el.value; }
  else if (el.dataset.rule) { const [i, key] = el.dataset.rule.split(':'); exs[i].rule = exs[i].rule || {}; exs[i].rule[key] = key === 'type' ? el.value : num(el.value);
    if (key === 'type') fillRuleDefaults(exs[i]); }
  else if (el.dataset.rulekey) { exs[el.dataset.rulekey].rule.key = el.value; }
  else if (el.dataset.seq) { exs[el.dataset.seq].rule.values = el.value.split(',').map(s => num(s.trim())); }
  else return;
  draftDirty = true;
  if (el.tagName === 'SELECT' || el.type === 'color') keepFocus(render);
  else clearTimeout(root._t), root._t = setTimeout(() => keepFocus(render), 500);
});
function fillRuleDefaults(e) {
  const r = e.rule; const s = num(r.start, 10000) || 10000;
  if (r.type === 'sequence' && !Array.isArray(r.values)) r.values = Array(TOTAL_ROUNDS + 1).fill(s);
  if (r.type === 'timeline') Object.assign(r, { start: 10000, key: r.key || e.tag || 'A', min: r.min ?? 100 });
  if (r.type === 'timeline') delete r.values;   // 정해진 주가가 공개 설정에 남지 않게 지움
  // 예전 규칙 (사용 안 함)
  if (r.type === 'linear') Object.assign(r, { start: s, slope1: r.slope1 ?? 0, until: r.until ?? 5, slope2: r.slope2 ?? 0, min: r.min ?? 100 });
  if (r.type === 'demand') Object.assign(r, { start: s, base: r.base ?? 0, perBuy: r.perBuy ?? 0, perSell: r.perSell ?? 0, perChange: r.perChange ?? 0, perTotal: r.perTotal ?? 0, perTeam: r.perTeam ?? 0, min: r.min ?? 100 });
}
bindStudy(root);
watchServerTime();
startTicker(() => game?.state, async st => {
  // 시간이 끝나면 자동 마감 (교사 권한이 있는 화면에서만)
  if (!game || !isHost() || game.config?.autoClose === false || st.phase !== 'trading') return;
  try { await api.update(G(), { 'state/phase': 'closed' }); toast('거래 시간 종료! 자동으로 마감했어요.', 'big'); } catch (e) {}
});
gateView();
