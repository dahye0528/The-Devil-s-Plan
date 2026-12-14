// 학생(모둠) 화면
import {
  initBackend, TEAMS, teamName, PHASE, num, fmt, esc, exList, priceIdx, priceAt, priceSeries,
  roundStats, teamAsset, timerHTML, startTicker, watchServerTime, remainingMs, ranking, pubCondHTML, pubNextLevel, iconSVG, titleBlock, logoSVG, chartSVG,
  changeTag, termsHTML, quizHTML, bindStudy, RULES_HTML, toast, modal, askConfirm, keepFocus, modeBanner,
  newsHTML, hintsHTML, hintFor, TOTAL_ROUNDS
} from './common.js';

const root = document.getElementById('root');
let api;
try { api = await initBackend(); }
catch (e) { root.innerHTML = `<div class="loading">서버에 연결하지 못했어요.<br><small>${esc(e.message)}</small></div>`; throw e; }

const LS = 'mx_student_login';
let me = null;          // { code, team, nick }
let game = null;
let unsub = null;
let sel = null;         // 선택한 거래소 id
let qty = 1;
let busy = false;
let studyOpen = true;
let mySecret = {};     // 정보 구매로 우리 모둠만 받은 조건 글자 { 종목: { 조각번호: 글자 } }
let unsubSecret = null;

// ------------------------------------------------------------ 로그인
function loginView(msg = '') {
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) {}
  root.innerHTML = `
  ${modeBanner(api)}
  <main class="login">
    <div class="login-hero">${titleBlock('xl')}</div>
    <form class="login-card" id="loginForm" autocomplete="off">
      <div class="lc-head">입장 카드</div>
      <label>수업코드<input id="lgCode" maxlength="15" placeholder="선생님이 알려 준 코드" value="${esc(saved.code || '')}"></label>
      <label>모둠</label>
      <div class="team-pick">${TEAMS.map(t => `<label class="tp"><input type="radio" name="team" value="${t}" ${saved.team === t ? 'checked' : ''}><span>${teamName(t)}</span></label>`).join('')}</div>
      <label>별명<input id="lgNick" maxlength="10" placeholder="게임에서 쓸 별명 (10자 이내)" value="${esc(saved.nick || '')}"></label>
      <div class="lc-msg">${esc(msg)}</div>
      <button class="btn primary big" type="submit">거래소 입장</button>
    </form>
  </main>`;
  document.getElementById('loginForm').onsubmit = async e => {
    e.preventDefault();
    const code = document.getElementById('lgCode').value.trim();
    const team = (document.querySelector('input[name=team]:checked') || {}).value;
    const nick = document.getElementById('lgNick').value.trim();
    const msgEl = document.querySelector('.lc-msg');
    if (!code) return (msgEl.textContent = '수업코드를 입력하세요.');
    if (!team) return (msgEl.textContent = '모둠을 고르세요.');
    if (!nick) return (msgEl.textContent = '별명을 입력하세요.');
    msgEl.textContent = '확인 중…';
    try {
      const st = await api.get(`games/${code}/state`);
      if (!st) return (msgEl.textContent = '수업코드를 찾을 수 없어요. 다시 확인하세요.');
      await api.set(`games/${code}/members/${api.uid}`, { team, nick, at: Date.now() });
      me = { code, team, nick };
      try { localStorage.setItem(LS, JSON.stringify(me)); } catch (e2) {}
      enter();
    } catch (err) { msgEl.textContent = '입장 실패: ' + err.message; }
  };
}

function enter() {
  if (unsub) unsub();
  root.innerHTML = '<div class="loading">거래소 입장 중…</div>';
  if (unsubSecret) unsubSecret();
  unsubSecret = null; mySecret = {};
  const watchSecret = () => {
    if (unsubSecret) unsubSecret();
    unsubSecret = api.on(`teamSecrets/${me.code}/${me.team}`, v => { mySecret = v || {}; keepFocus(render); });
  };
  watchSecret();
  unsub = api.on(`games/${me.code}`, v => {
    if (!v) { me = null; loginView('게임이 종료되었거나 삭제되었어요.'); return; }
    const prevPhase = game?.state?.phase, prevRound = game?.state?.round;
    game = v;
    // 다른 모둠으로 바뀌었는지 확인 (같은 기기에서 다시 로그인한 경우 대비)
    const mem = game.members?.[api.uid];
    if (!mem) { if (unsub) unsub(); unsub = null; game = null; me = null; loginView('선생님이 명단에서 정리했어요. 다시 입장해 주세요.'); return; }
    if (mem.team !== me.team) { me.team = mem.team; watchSecret(); try { localStorage.setItem(LS, JSON.stringify(me)); } catch (e) {} toast(`${teamName(me.team)}로 옮겨졌어요.`, 'big'); }
    if (prevPhase && (prevPhase !== game.state?.phase || prevRound !== game.state?.round)) announce();
    keepFocus(render);
  });
}
function announce() {
  const st = game.state || {};
  const n = game.pub?.news && game.pub.news.round === st.round ? game.pub.news : null;
  const msg = { trading: `ROUND ${st.round}${n ? ` · ${n.year}년` : ''} 뉴스 도착! 거래 시작`, closed: '거래 마감! 다음 라운드 시작 때 가격이 바뀌어요', ended: '최종 결산! 순위를 확인하세요' }[st.phase];
  if (msg) toast(msg, 'big');
}

// ------------------------------------------------------------ 메인 화면
function render() {
  if (!game || !me) return;
  const cfg = game.config || {}; const exs = exList(cfg); const st = game.state || { phase: 'lobby', round: 0 };
  const total = num(cfg.totalRounds, TOTAL_ROUNDS); const base = (cfg.revealRounds || [3])[0];
  const k = priceIdx(st); const T = game.teams?.[me.team] || { cash: 0, pieces: 0, hold: {} };
  if (!sel || !exs.find(e => e.id === sel)) sel = exs[0]?.id;
  const ex = exs.find(e => e.id === sel);
  const asset = teamAsset(T, exs, game.prices, k);
  const rem = remainingMs(st);
  const canTrade = st.phase === 'trading' && rem !== 0;
  const mates = [...new Set(Object.values(game.members || {}).filter(m => m.team === me.team).map(m => m.nick))].map(esc);
  const statsRound = st.phase === 'lobby' ? 0 : st.round;

  const cards = exs.map(e => {
    const p = priceAt(game.prices, e.id, k), pv = priceAt(game.prices, e.id, Math.max(0, k - 1));
    const c = changeTag(p, pv); const h = num(T.hold?.[e.id]);
    return `<button class="ex-card ${e.id === sel ? 'on' : ''}" data-sel="${e.id}">
      <div class="ex-icon" style="--c:${e.color}">${iconSVG(e.icon, e.color)}</div>
      <div class="ex-name">${e.tag ? `<span class="ex-tag">${esc(e.tag)}</span>` : ''}${esc(e.name)}</div>
      <div class="ex-price">${fmt(p)}<small>원</small></div>
      <div class="ex-chg ${c.cls}">${k > 0 ? `${c.arrow} ${c.cls === 'up' ? '상승' : c.cls === 'down' ? '하락' : '변동 없음'}` : '시작가'}</div>
      ${hintFor(game.pub, e.tag) ? '<div class="ex-hint">💡 힌트</div>' : ''}
      ${h ? `<div class="ex-own">보유 ${fmt(h)}주</div>` : ''}
    </button>`;
  }).join('');

  let detail = '';
  if (ex) {
    const price = priceAt(game.prices, ex.id, k), prev = priceAt(game.prices, ex.id, Math.max(0, k - 1));
    const c = changeTag(price, prev); const ls = roundStats(game.teams, ex.id, statsRound);
    const hold = num(T.hold?.[ex.id]); const bought = num(T.reveals?.[ex.id]);
    const roundForReveal = st.phase === 'lobby' ? 0 : st.round;
    const segs = game.pub?.cond?.[ex.id] || null;
    const nl = segs ? pubNextLevel(segs, roundForReveal, bought) : null;
    const levels = cfg.revealRounds || [3, 6, 9];
    const maxBuy = price > 0 ? Math.floor(num(T.cash) / price) : 0;
    detail = `
    <section class="detail">
      ${segs ? `
      <div class="cond">
        <div class="cond-name">${ex.tag ? esc(ex.tag) + '. ' : ''}${esc(ex.name)}</div>
        <div class="cond-text"><span class="dia">✦</span><span class="ct">${pubCondHTML(segs, mySecret?.[ex.id])}</span><span class="dia">✦</span></div>
      </div>
      <div class="stage-row">
        <span>조건 공개</span>${levels.map(l => `<span class="stg ${roundForReveal >= l ? 'open' : (bought >= l ? 'mine' : '')}">${l}R</span>`).join('')}
        ${bought > roundForReveal ? `<span class="mine-note">◆ 우리 모둠은 ${bought}R 내용까지 미리 봤어요</span>` : ''}
      </div>` : `
      <div class="cond">
        <div class="cond-name">${ex.tag ? esc(ex.tag) + '. ' : ''}${esc(ex.name)}</div>
        <div class="cond-text"><span class="dia">💡</span><span class="ct">${hintFor(game.pub, ex.tag) ? '“' + esc(hintFor(game.pub, ex.tag).text) + '”' : '<span class="cond-empty">역사 종목 · 뉴스 헤드라인의 사건에 따라 움직여요. (힌트 카드는 3·5·7·9라운드에 공개)</span>'}</span></div>
      </div>
      <div class="stage-row"><span>역사 종목은 라운드 사건의 영향이 <b>다음 라운드 시작 때</b> 가격에 반영돼요.</span></div>`}
      <div class="detail-grid">
        <div class="minicard">
          <div class="mc-head">${iconSVG(ex.icon, ex.color, 'ico sm')} ${esc(ex.name)}</div>
          <div class="mc-chart">${chartSVG(priceSeries(game.prices, ex.id, k), { total })}</div>
          <div class="price-tag ${c.cls}">${k > 0 ? c.arrow : ''} ${fmt(price)}원</div>
          <div class="mc-stats">
            <div class="mcs-row"><span>보유 총량 :</span><b>총 ${fmt(ls.totalHold)} 주</b></div>
            <div class="mcs-row two"><span>매수 <b>${fmt(ls.buy)}</b> 주</span><span>매도 <b>${fmt(ls.sell)}</b> 주</span></div>
          </div>
        </div>
        <div class="statrows">
          <div class="row"><span>현금</span><b>${fmt(T.cash)} 원</b></div>
          <div class="row"><span>자산</span><b class="gold">${fmt(asset)} 원</b></div>
          <div class="row purple"><span>보유 수량</span><b class="gold">${fmt(hold)} 주</b></div>
          <div class="row sub"><span>평가금액</span><b>${fmt(hold * price)} 원</b></div>
        </div>
        <div class="tradebox ${canTrade ? '' : 'disabled'}">
          <div class="tb-h">주문하기 <small>${esc(ex.name)} · 1주 ${fmt(price)}원</small></div>
          <div class="qty"><button data-act="q-" ${canTrade ? '' : 'disabled'}>−</button><input id="qty" inputmode="numeric" value="${qty}" ${canTrade ? '' : 'disabled'}><button data-act="q+" ${canTrade ? '' : 'disabled'}>+</button></div>
          <div class="quick">
            <button data-q="1" ${canTrade ? '' : 'disabled'}>1주</button><button data-q="5" ${canTrade ? '' : 'disabled'}>5주</button><button data-q="10" ${canTrade ? '' : 'disabled'}>10주</button>
            <button data-q="${Math.max(1, maxBuy)}" ${canTrade ? '' : 'disabled'}>최대 매수(${maxBuy})</button><button data-q="${Math.max(1, hold)}" ${canTrade ? '' : 'disabled'}>전량(${hold})</button>
          </div>
          <div class="calc" id="calc">${calcText(price)}</div>
          <div class="tb-btns">
            <button class="btn buy" data-act="buy" ${canTrade ? '' : 'disabled'}>매수 <small>사기</small></button>
            <button class="btn sell" data-act="sell" ${canTrade ? '' : 'disabled'}>매도 <small>팔기</small></button>
          </div>
          <div class="tb-note">${canTrade ? '거래는 지금 주가로 바로 이루어져요.' : rem === 0 ? '거래 시간이 끝났어요. 다음 라운드 시작 때 가격이 바뀌어요!' : (st.phase === 'lobby' ? '게임 시작 전이에요. 용어를 공부하며 기다려요!' : '지금은 거래 시간이 아니에요.')}</div>
        </div>
      </div>
    </section>
    <section class="side-grid">
      <div class="panel pieces">
        <h3>피스 <span class="piece-count">◆ ${fmt(T.pieces)}</span></h3>
        <p>선생님께 받은 피스로 정보를 사거나 현금으로 바꿀 수 있어요. <small>(거래 시간에만)</small></p>
        <button class="btn info" data-act="info" ${canTrade && nl ? '' : 'disabled'}>정보 구매 <small>${segs ? `${esc(ex.name)} 조건 ${nl ? nl + 'R 내용까지' : '더 볼 내용 없음'} · 피스 ${num(cfg.infoCost, 1)}` : '주가변동조건이 있는 종목(매쓰증권)을 고르면 사용할 수 있어요'}</small></button>
        <button class="btn cash" data-act="cash" ${canTrade ? '' : 'disabled'}>현금 교환 <small>피스 1 → ${fmt(num(cfg.pieceCash, 10000))}원</small></button>
      </div>
      <div class="panel">
        <h3>우리 모둠 주식</h3>
        <table class="tbl"><tr><th>종목</th><th>보유</th><th>주가</th><th>평가금액</th></tr>
        ${exs.map(e => { const h = num(T.hold?.[e.id]); const p = priceAt(game.prices, e.id, k); return `<tr class="${h ? '' : 'dim'}"><td>${esc(e.name)}</td><td>${fmt(h)}주</td><td>${fmt(p)}</td><td>${fmt(h * p)}</td></tr>`; }).join('')}
        <tr class="sum"><td>현금</td><td colspan="3">${fmt(T.cash)}원</td></tr>
        <tr class="sum"><td>자산</td><td colspan="3" class="goldtxt">${fmt(asset)}원</td></tr></table>
        <div class="mates">${teamName(me.team)} : ${mates.join(', ') || '-'}</div>
      </div>
      <div class="panel">
        <h3>우리 모둠 거래 기록</h3>
        <ul class="log">${myLog(exs)}</ul>
      </div>
    </section>`;
  }

  root.innerHTML = `
  ${modeBanner(api)}
  <header class="topbar">
    <div class="tb-left">${logoSVG('logo sm')}<div class="tb-title"><span class="badge sm">데블스반송의</span><b>미스터리 거래소</b></div></div>
    <div class="round-box"><div class="round-tag">ROUND ${st.round || 0}<small> / ${total}</small></div><div class="phase ph-${st.phase}">${PHASE[st.phase] || ''}</div>${timerHTML(st)}</div>
    <div class="tb-right">
      <span class="teamchip">${teamName(me.team)} · ${esc(me.nick)}</span>
      <button class="btn ghost sm" data-act="terms">용어 사전</button>
      <button class="btn ghost sm" data-act="rules">규칙</button>
      <button class="btn ghost sm" data-act="out">나가기</button>
    </div>
  </header>
  ${newsHTML(game.pub, st)}
  ${st.phase === 'lobby' ? lobbyHTML() : hintsHTML(game.pub, st, exs)}
  ${st.phase === 'result' ? resultHTML(exs, k) : ''}
  ${st.phase === 'ended' ? endedHTML() : ''}
  <section class="cards" style="--n:${exs.length}">${cards}</section>
  ${detail}
  ${st.phase !== 'lobby' && st.phase !== 'ended' ? rankHTML() : ''}`;
}

function calcText(price) {
  return `${fmt(price)}원 × ${fmt(qty)}주 = <b>${fmt(price * qty)}원</b>`;
}
function myLog(exs) {
  const names = Object.fromEntries(exs.map(e => [e.id, e.name]));
  const rows = Object.values(game.log || {}).filter(l => l.team === me.team).sort((a, b) => b.at - a.at).slice(0, 15);
  if (!rows.length) return '<li class="dim">아직 기록이 없어요.</li>';
  const txt = l => ({
    buy: `<span class="tag buy">매수</span> ${esc(names[l.ex] || l.ex)} ${fmt(l.qty)}주 × ${fmt(l.price)}원`,
    sell: `<span class="tag sell">매도</span> ${esc(names[l.ex] || l.ex)} ${fmt(l.qty)}주 × ${fmt(l.price)}원`,
    info: `<span class="tag info">정보</span> ${esc(names[l.ex] || l.ex)} 조건 ${l.level}R 내용 확인`,
    cash: `<span class="tag cash">교환</span> 피스 1 → ${fmt(l.amount)}원`,
    grant: `<span class="tag info">피스</span> 선생님이 피스 ${l.qty > 0 ? '+' : ''}${l.qty}`
  }[l.type] || l.type);
  return rows.map(l => `<li><span class="lr">R${l.round}</span> ${txt(l)} <small>${esc(l.nick || '')}</small></li>`).join('');
}
function lobbyHTML() {
  return `<section class="study ${studyOpen ? '' : 'closed'}">
    <div class="study-head"><div><span class="badge">게임 전</span><h2>용어 공부 시간</h2><p>카드를 눌러 뜻을 확인하고, 아래 퀴즈로 점검해 보세요. 선생님이 게임을 시작하면 바로 거래할 수 있어요.</p></div>
    <button class="btn ghost sm" data-act="study">${studyOpen ? '접기' : '펼치기'}</button></div>
    ${studyOpen ? `${termsHTML()}<h3 class="quiz-h">확인 퀴즈</h3>${quizHTML()}<h3 class="quiz-h">게임 규칙</h3>${RULES_HTML}` : ''}
  </section>`;
}
function resultHTML(exs, k) {
  return `<section class="result-banner"><h2>ROUND ${game.state.round} 주가 발표</h2><div class="rb-list">
    ${exs.map(e => { const p = priceAt(game.prices, e.id, k), pv = priceAt(game.prices, e.id, k - 1); const c = changeTag(p, pv);
      return `<div class="rb ${c.cls}"><b>${esc(e.name)}</b><span>${fmt(pv)} → ${fmt(p)}</span><em>${c.arrow} ${fmt(Math.abs(c.d))}</em></div>`; }).join('')}
  </div></section>`;
}
function rankHTML() {
  const r = ranking(game);
  return `<section class="panel rank-mini"><h3>모둠별 자산</h3><div class="rk">${r.map((x, i) => `<div class="rk-i ${x.t === me.team ? 'me' : ''}"><span>${i + 1}위</span><b>${teamName(x.t)}</b><em>${fmt(x.asset)}원</em></div>`).join('')}</div></section>`;
}
function endedHTML() {
  const r = ranking(game); const myRank = r.findIndex(x => x.t === me.team) + 1;
  return `<section class="ended"><h2>최종 결산</h2><p>${teamName(me.team)}는 <b>${myRank}위</b>!</p>
    <div class="podium">${r.map((x, i) => `<div class="pd ${i < 3 ? 'top' + (i + 1) : ''} ${x.t === me.team ? 'me' : ''}"><span>${i + 1}위</span><b>${teamName(x.t)}</b><em>${fmt(x.asset)}원</em></div>`).join('')}</div></section>`;
}

// ------------------------------------------------------------ 동작
async function trade(side) {
  if (busy) return;
  const st = game.state; if (st.phase !== 'trading') return toast('지금은 거래 시간이 아니에요.', 'err');
  const exs = exList(game.config); const ex = exs.find(e => e.id === sel); const k = priceIdx(st);
  const price = priceAt(game.prices, ex.id, k); const n = Math.floor(num(qty));
  if (n < 1) return toast('수량을 1주 이상 입력하세요.', 'err');
  const rk = 'r' + st.round; let err = '';
  busy = true;
  try {
    const res = await api.tx(`games/${me.code}/teams/${me.team}`, t => {
      err = '';
      if (!t) return t;
      t.hold = t.hold || {}; t.rounds = t.rounds || {}; t.rounds[rk] = t.rounds[rk] || {};
      const rr = t.rounds[rk][ex.id] = t.rounds[rk][ex.id] || { buy: 0, sell: 0 };
      if (side === 'buy') {
        if (num(t.cash) < price * n) { err = `현금이 부족해요. (필요 ${fmt(price * n)}원)`; return; }
        t.cash = num(t.cash) - price * n; t.hold[ex.id] = num(t.hold[ex.id]) + n; rr.buy = num(rr.buy) + n;
      } else {
        if (num(t.hold[ex.id]) < n) { err = `보유 수량이 부족해요. (보유 ${fmt(t.hold[ex.id])}주)`; return; }
        t.cash = num(t.cash) + price * n; t.hold[ex.id] = num(t.hold[ex.id]) - n; rr.sell = num(rr.sell) + n;
      }
      return t;
    });
    if (!res.committed || !res.value) return toast(err || '거래하지 못했어요.', 'err');
    await api.push(`games/${me.code}/log`, { team: me.team, nick: me.nick, type: side, ex: ex.id, qty: n, price, round: st.round, at: Date.now() });
    toast(`${ex.name} ${fmt(n)}주 ${side === 'buy' ? '매수' : '매도'} 완료!`, 'ok');
  } catch (e) { toast('거래 실패: 거래 시간이 끝났거나 연결이 불안정해요.', 'err'); }
  finally { busy = false; }
}
async function buyInfo() {
  const cfg = game.config; const st = game.state; const base = (cfg.revealRounds || [3])[0];
  const ex = exList(cfg).find(e => e.id === sel); const cost = num(cfg.infoCost, 1);
  const T = game.teams?.[me.team] || {};
  const segs = game.pub?.cond?.[ex.id] || null;
  const lvl = segs ? pubNextLevel(segs, st.round, num(T.reveals?.[ex.id])) : null;
  if (!lvl) return toast('더 볼 수 있는 내용이 없어요.', 'err');
  if (num(T.pieces) < cost) return toast('피스가 부족해요.', 'err');
  if (!(await askConfirm(`피스 ${cost}개로 <b>${esc(ex.name)}</b>의 주가변동조건을<br><b>${lvl}라운드 공개 내용까지</b> 우리 모둠만 미리 볼까요?`, '정보 구매'))) return;
  let err = '';
  try {
    const res = await api.tx(`games/${me.code}/teams/${me.team}`, t => {
      err = ''; if (!t) return t;
      const l = pubNextLevel(segs, st.round, num(t.reveals?.[ex.id]));
      if (!l) { err = '더 볼 수 있는 내용이 없어요.'; return; }
      if (num(t.pieces) < cost) { err = '피스가 부족해요.'; return; }
      t.pieces = num(t.pieces) - cost; t.reveals = t.reveals || {}; t.reveals[ex.id] = l; return t;
    });
    if (!res.committed || !res.value) return toast(err || '구매하지 못했어요.', 'err');
    await api.push(`games/${me.code}/log`, { team: me.team, nick: me.nick, type: 'info', ex: ex.id, level: lvl, round: st.round, at: Date.now() });
    toast('정보를 구매했어요! 잠시 뒤 조건 문장이 열려요.', 'ok');
  } catch (e) { toast('구매 실패: 거래 시간에만 할 수 있어요.', 'err'); }
}
async function pieceToCash() {
  const cfg = game.config; const amount = num(cfg.pieceCash, 10000); const T = game.teams?.[me.team] || {};
  if (num(T.pieces) < 1) return toast('피스가 없어요.', 'err');
  if (!(await askConfirm(`피스 1개를 현금 <b>${fmt(amount)}원</b>으로 바꿀까요?`, '교환'))) return;
  try {
    const res = await api.tx(`games/${me.code}/teams/${me.team}`, t => {
      if (!t) return t; if (num(t.pieces) < 1) return;
      t.pieces = num(t.pieces) - 1; t.cash = num(t.cash) + amount; return t;
    });
    if (!res.committed || !res.value) return toast('피스가 부족해요.', 'err');
    await api.push(`games/${me.code}/log`, { team: me.team, nick: me.nick, type: 'cash', amount, round: game.state.round, at: Date.now() });
    toast(`현금 ${fmt(amount)}원을 받았어요!`, 'ok');
  } catch (e) { toast('교환 실패: 거래 시간에만 할 수 있어요.', 'err'); }
}

root.addEventListener('click', e => {
  const s = e.target.closest('[data-sel]'); if (s) { sel = s.dataset.sel; render(); return; }
  const q = e.target.closest('[data-q]'); if (q) { qty = Math.max(1, num(q.dataset.q, 1)); render(); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  if (act === 'q-') { qty = Math.max(1, qty - 1); render(); }
  else if (act === 'q+') { qty = qty + 1; render(); }
  else if (act === 'buy' || act === 'sell') trade(act);
  else if (act === 'info') buyInfo();
  else if (act === 'cash') pieceToCash();
  else if (act === 'study') { studyOpen = !studyOpen; render(); }
  else if (act === 'terms') { const m = modal(`<h2 class="m-title">용어 사전</h2>${termsHTML()}`, { wide: true }); bindStudy(m.el); }
  else if (act === 'rules') modal(`<h2 class="m-title">게임 규칙</h2>${RULES_HTML}`, { wide: true });
  else if (act === 'out') { askConfirm('로그인 화면으로 나갈까요?<br><small>같은 수업코드·모둠으로 다시 들어오면 이어서 할 수 있어요.</small>', '나가기').then(ok => { if (ok) { const c = me?.code; if (unsub) unsub(); unsub = null; if (unsubSecret) unsubSecret(); unsubSecret = null; game = null; me = null; if (c) api.remove(`games/${c}/members/${api.uid}`).catch(() => {}); loginView(); } }); }
});
root.addEventListener('input', e => {
  if (e.target.id !== 'qty') return;
  const v = e.target.value.replace(/[^0-9]/g, ''); e.target.value = v; qty = Math.max(0, num(v));
  const ex = exList(game.config).find(x => x.id === sel);
  const c = document.getElementById('calc'); if (c && ex) c.innerHTML = calcText(priceAt(game.prices, ex.id, priceIdx(game.state)));
});
bindStudy(root);
watchServerTime();
startTicker(() => game?.state, () => { if (game) keepFocus(render); });

// ------------------------------------------------------------ 시작
(async () => {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(LS)); } catch (e) {}
  if (saved?.code && saved.team && saved.nick) {
    const mem = await api.get(`games/${saved.code}/members/${api.uid}`).catch(() => null);
    if (mem) { me = { code: saved.code, team: mem.team, nick: mem.nick }; enter(); return; }
  }
  loginView();
})();
