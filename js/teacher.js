// 교사 화면: 게임 만들기, 진행, 앞 화면(프로젝션), 설정, 피스 관리, 기록
import {
  initBackend, TEAMS, teamName, PHASE, num, fmt, esc, clone, exList, validCode, priceIdx, priceAt, priceSeries,
  roundStats, teamAsset, timerHTML, timerFields, startTicker, watchServerTime, remainingMs, ranking, startPrice, nextPrice, previewPrices, initialGame, parseCondition, condLevels,
  conditionHTML, iconSVG, ICON_NAMES, titleBlock, logoSVG, chartSVG, changeTag, termsHTML, quizHTML, bindStudy,
  RULES_HTML, toast, modal, askConfirm, keepFocus, modeBanner, DEFAULT_SETTINGS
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
        await api.update('', { [`games/${c}`]: initialGame(clone(DEFAULT_SETTINGS), api.uid), [`secrets/${c}`]: { pin, claims: { [api.uid]: pin } } });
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
  draft = null; draftDirty = false;
  unsub = api.on(G(), v => {
    if (!v) { code = null; game = null; gateView('게임이 삭제되었어요.'); return; }
    game = v; if (!draftDirty) draft = clone(game.config);
    keepFocus(render);
  });
}

// ------------------------------------------------------------ 화면 틀
function render() {
  if (!game) return;
  const st = game.state || {}; const total = num(game.config?.totalRounds, 10);
  root.innerHTML = `
  ${modeBanner(api)}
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
    case 'closed': return b('reopen', '거래 다시 열기', 'ghost') + b('announce', `${st.round}라운드 주가 발표`);
    case 'result': return st.round >= total ? b('end', '최종 결과 발표') : b('next', `${st.round + 1}라운드 거래 시작 ▶`);
    default: return '';
  }
}

// ------------------------------------------------------------ 앞 화면
function screenView() {
  const st = game.state || {}; const cfg = game.config; const exs = exList(cfg); const total = num(cfg.totalRounds, 10);
  const base = (cfg.revealRounds || [3])[0]; const k = priceIdx(st);
  if (st.phase === 'lobby') {
    const mem = Object.values(game.members || {});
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
    return `<section class="proj ended big">${titleBlock()}<h2>최종 결과</h2>
      <div class="podium">${r.map((x, i) => `<div class="pd ${i < 3 ? 'top' + (i + 1) : ''}"><span>${i + 1}위</span><b>${teamName(x.t)}</b><em>${fmt(x.asset)}원</em></div>`).join('')}</div>
      <div class="final-conds">${exs.map(e => `<div class="cond small"><div class="cond-name">${esc(e.name)}</div><div class="cond-text"><span class="ct">${conditionHTML(e.condition, base, 99, 0, true)}</span></div></div>`).join('')}</div>
    </section>`;
  }
  const statsRound = st.round;
  const cols = exs.map(e => {
    const p = priceAt(game.prices, e.id, k), pv = priceAt(game.prices, e.id, Math.max(0, k - 1)); const c = changeTag(p, pv);
    const ls = roundStats(game.teams, e.id, statsRound);
    return `<div class="pcol">
      <div class="ex-card static"><div class="ex-icon" style="--c:${e.color}">${iconSVG(e.icon, e.color)}</div><div class="ex-name">${esc(e.name)}</div></div>
      <div class="minicard">
        <div class="mc-chart">${chartSVG(priceSeries(game.prices, e.id, k), { total })}</div>
        <div class="price-tag ${c.cls}">${k > 0 ? c.arrow : ''} ${fmt(p)}원</div>
        ${st.phase === 'result' ? `<div class="chg-big ${c.cls}">${c.arrow} ${fmt(Math.abs(c.d))}원</div>` : ''}
        <div class="mc-stats"><div class="mcs-row"><span>보유 총량 :</span><b>총 ${fmt(ls.totalHold)} 주</b></div>
        <div class="mcs-row two"><span>매수 <b>${fmt(ls.buy)}</b> 주</span><span>매도 <b>${fmt(ls.sell)}</b> 주</span></div></div>
      </div>
      <div class="cond vertical"><div class="cond-text"><span class="ct">${conditionHTML(e.condition, base, st.round, 0, showAnswer)}</span></div></div>
    </div>`;
  }).join('');
  const r = ranking(game);
  return `<section class="proj">
    <div class="proj-head"><div class="proj-round">ROUND ${st.round}</div><div class="phase big ph-${st.phase}">${PHASE[st.phase]}</div>${timerHTML(st, 'big')}
      <label class="answer-toggle"><input type="checkbox" data-act="answer" ${showAnswer ? 'checked' : ''}> 조건 정답 보기 (교사 확인용)</label></div>
    <div class="pgrid">${cols}</div>
    <div class="panel rank-mini proj-rank"><h3>모둠별 자산</h3><div class="rk">${r.map((x, i) => `<div class="rk-i"><span>${i + 1}위</span><b>${teamName(x.t)}</b><em>${fmt(x.asset)}원</em><small>◆${fmt(x.T.pieces)}</small></div>`).join('')}</div></div>
  </section>`;
}

// ------------------------------------------------------------ 모둠·피스
function teamsView() {
  const cfg = game.config; const exs = exList(cfg); const k = priceIdx(game.state); const mem = Object.entries(game.members || {}).map(([uid, m]) => ({ uid, ...m }));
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
    const prev = previewPrices(e, num(d.totalRounds, 10));
    return `<div class="rule-box">
      <label>주가 규칙<select data-rule="${i}:type">
        <option value="demand" ${r.type === 'demand' ? 'selected' : ''}>거래 반응형 (매수·매도·보유량에 따라)</option>
        <option value="linear" ${r.type === 'linear' ? 'selected' : ''}>일차함수형 (기울기)</option>
        <option value="sequence" ${r.type === 'sequence' ? 'selected' : ''}>정해진 값 (11개 나열)</option></select></label>
      ${r.type === 'sequence' ? `<label class="full">주가 11개 (시작, 1R후 … 10R후, 쉼표로 구분)<input data-seq="${i}" value="${esc((r.values || []).join(', '))}"></label>` : ''}
      ${r.type === 'linear' ? `<div class="fgrid">${f('start', '시작가')}${f('slope1', '처음 기울기(원/라운드)')}${f('until', '몇 라운드까지', 1)}${f('slope2', '이후 기울기(원/라운드)')}${f('min', '최저가')}</div>` : ''}
      ${(r.type || 'demand') === 'demand' ? `<div class="fgrid">${f('start', '시작가')}${f('base', '매 라운드 기본 변화')}${f('perBuy', '매수 1주당', 10)}${f('perSell', '매도 1주당', 10)}${f('perChange', '보유 총량 증감 1주당', 10)}${f('perTotal', '보유 총량 1주당', 10)}${f('perTeam', '보유 모둠 1팀당')}${f('min', '최저가')}</div>
        <p class="hint">다음 주가 = 이전 주가 + 기본 변화 + (매수 1주당 × 매수량) + (매도 1주당 × 매도량) + (증감 1주당 × (매수량−매도량)) + (보유 총량 1주당 × 보유 총량) + (모둠 1팀당 × 보유 모둠 수)<br>예) 데블스플랜 방어제철: "보유 총량이 증가한 만큼 1주당 −200원" → 보유 총량 증감 1주당 = −200</p>` : ''}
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
    <div class="cond-help"><b>주가변동조건 쓰는 법</b> · 그냥 쓴 글자는 <b>${base}라운드</b>에 공개, <code>[[6:글자]]</code>는 6라운드, <code>[[9:글자]]</code>는 9라운드에 공개됩니다. 공개 전에는 글자 수만큼 □로 보여요.</div>
    ${exs.map((e, i) => `
    <div class="ex-edit">
      <div class="ee-head"><div class="ex-icon" style="--c:${e.color}">${iconSVG(e.icon, e.color)}</div>
        <label>이름<input data-ex="${i}:name" value="${esc(e.name)}" maxlength="10"></label>
        <label>아이콘<select data-ex="${i}:icon">${Object.entries(ICON_NAMES).map(([k, n]) => `<option value="${k}" ${e.icon === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>색<input type="color" data-ex="${i}:color" value="${esc(e.color)}"></label>
        ${!e.condition?.trim() ? '<span class="warn-chip">조건 미입력</span>' : ''}</div>
      <label class="full">주가변동조건<textarea rows="2" data-ex="${i}:condition" placeholder="예) 역사1의 주가는 [[6:보유 총량이 증가한 만큼 ]][[9:1주당 -200원]] 변한다.">${esc(e.condition || '')}</textarea></label>
      <div class="cond-preview">${[0, ...(d.revealRounds || [3, 6, 9])].map(r => `<div><span class="pv-r">${r === 0 ? '1~2R' : r + 'R~'}</span><span class="ct">${conditionHTML(e.condition, base, r)}</span></div>`).join('')}</div>
      ${ruleFields(e, i)}
    </div>`).join('')}
    ${isHost() ? `<div class="danger-zone"><h4>교사 비밀번호</h4>
      <p class="hint">함께 수업하는 선생님께 교사용 주소·수업코드·이 비밀번호를 알려 주면, 다른 컴퓨터에서도 진행할 수 있어요. (비밀번호 없이 만든 게임도 여기서 정할 수 있어요)</p>
      <div class="row-btns"><input id="newPin" type="password" maxlength="12" placeholder="새 비밀번호 4~12자"><button class="btn primary" data-act="setpin">비밀번호 정하기 / 바꾸기</button></div></div>
    <div class="danger-zone"><h4>게임 관리</h4><div class="row-btns">
      <button class="btn warn" data-act="reset">게임 초기화 (설정 유지, 처음부터)</button>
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
async function announcePrices() {
  const st = game.state; const r = st.round; const exs = exList(game.config);
  const teams = await api.get(`${G()}/teams`); const prices = await api.get(`${G()}/prices`);
  const upd = {};
  for (const e of exs) {
    const s = roundStats(teams, e.id, r);
    const prev = priceAt(prices, e.id, r - 1);
    upd[`prices/${e.id}/${r}`] = nextPrice(e, r, prev, s);
    upd[`stats/${r}/${e.id}`] = s;
  }
  upd['state/phase'] = 'result';
  await api.update(G(), upd);
}
async function grantPieces(t, d) {
  const res = await api.tx(`${G()}/teams/${t}`, T => { if (!T) return T; T.pieces = Math.max(0, num(T.pieces) + d); return T; });
  if (res.committed) await api.push(`${G()}/log`, { team: t, nick: '선생님', type: 'grant', qty: d, round: game.state.round, at: Date.now() });
}
async function saveSettings() {
  const d = clone(draft);
  for (const e of exList(d)) {
    if (e.rule?.type === 'sequence' && typeof e.rule.values === 'string') e.rule.values = e.rule.values.split(',').map(s => num(s.trim()));
  }
  const upd = { config: d };
  if (game.state?.phase === 'lobby') {
    for (const e of exList(d)) upd[`prices/${e.id}`] = [startPrice(e)];
    for (const t of TEAMS) { upd[`teams/${t}/cash`] = num(d.startCash); upd[`teams/${t}/pieces`] = num(d.startPieces); }
  }
  await api.update(G(), upd);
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
    if (act === 'unlock') { const pin = (document.getElementById('unlockPin')?.value || '').trim(); if (await claim(code, pin)) { toast('교사 권한을 받았어요.', 'ok'); render(); } else toast('비밀번호가 맞지 않아요.', 'err'); }
    else if (act === 'answer') { showAnswer = a.checked; render(); }
    else if (act === 'fs') { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); }
    else if (act === 'leave') { hostOK = false; if (unsub) unsub(); unsub = null; game = null; code = null; gateView(); }
    else if (act === 'start') { if (await askConfirm('게임을 시작할까요?<br>1라운드 거래가 바로 열립니다.', '시작')) await setPhase({ 'state/round': 1, 'state/phase': 'trading', ...timerFields(game.config) }); }
    else if (act === 'close') await setPhase({ 'state/phase': 'closed' });
    else if (act === 'reopen') await setPhase({ 'state/phase': 'trading', ...timerFields(game.config) });
    else if (act === 'plus1') { const r = remainingMs(st) ?? 0; await setPhase({ 'state/timerStart': api.TS(), 'state/timerMs': r + 60000 }); }
    else if (act === 'setpin') { const pin = (document.getElementById('newPin')?.value || '').trim(); if (pin.length < 4) return toast('비밀번호는 4자 이상이에요.', 'err'); await api.update(`secrets/${code}`, { pin, [`claims/${api.uid}`]: pin }); hostOK = true; toast('교사 비밀번호를 정했어요.', 'ok'); render(); }
    else if (act === 'announce') await announcePrices();
    else if (act === 'next') await setPhase({ 'state/round': st.round + 1, 'state/phase': 'trading', ...timerFields(game.config) });
    else if (act === 'end') await setPhase({ 'state/phase': 'ended' });
    else if (act === 'save') await saveSettings();
    else if (act === 'revert') { draft = clone(game.config); draftDirty = false; render(); }
    else if (act === 'reset') {
      if (await askConfirm('게임을 처음(용어 공부 · 대기)으로 되돌릴까요?<br>모든 거래·주가·피스 기록이 지워집니다. 설정과 접속 학생은 유지돼요.', '초기화')) {
        const g = initialGame(clone(game.config), game.hostUid); g.members = game.members || null; await api.set(G(), g); toast('초기화했어요.', 'ok');
      }
    }
    else if (act === 'kick') { if (await askConfirm('접속 학생 목록을 비울까요?<br>학생들은 다시 로그인해야 합니다.', '비우기')) await api.remove(`${G()}/members`); }
    else if (act === 'delete') { if (await askConfirm(`<b>${esc(code)}</b> 게임을 완전히 삭제할까요? 되돌릴 수 없어요.`, '삭제')) { if (unsub) unsub(); unsub = null; await api.update('', { [G()]: null, [`secrets/${code}`]: null }); game = null; code = null; gateView('삭제했어요.'); } }
  } catch (err) { toast('실패: ' + err.message, 'err'); }
});
root.addEventListener('change', async e => {
  const mv = e.target.closest('[data-move]'); if (!mv) return;
  try { await api.update(`${G()}/members/${mv.dataset.move}`, { team: mv.value }); toast(`${teamName(mv.value)}로 옮겼어요.`, 'ok'); }
  catch (err) { toast('실패: ' + err.message, 'err'); }
});
root.addEventListener('input', e => {
  const el = e.target; if (el.dataset.move) return; if (!draft) return;
  const exs = draft.exchanges;
  if (el.dataset.cfg) { draft[el.dataset.cfg] = el.type === 'checkbox' ? el.checked : num(el.value); }
  else if (el.dataset.ex) { const [i, key] = el.dataset.ex.split(':'); exs[i][key] = el.value; }
  else if (el.dataset.rule) { const [i, key] = el.dataset.rule.split(':'); exs[i].rule = exs[i].rule || {}; exs[i].rule[key] = key === 'type' ? el.value : num(el.value);
    if (key === 'type') fillRuleDefaults(exs[i]); }
  else if (el.dataset.seq) { exs[el.dataset.seq].rule.values = el.value.split(',').map(s => num(s.trim())); }
  else return;
  draftDirty = true;
  if (el.tagName === 'SELECT' || el.type === 'color') keepFocus(render);
  else clearTimeout(root._t), root._t = setTimeout(() => keepFocus(render), 500);
});
function fillRuleDefaults(e) {
  const r = e.rule; const s = num(r.start, 10000) || 10000;
  if (r.type === 'sequence' && !Array.isArray(r.values)) r.values = Array(11).fill(s);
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
