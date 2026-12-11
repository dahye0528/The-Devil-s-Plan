// =====================================================================
//  데블스반송의 미스터리 거래소 - 설정 파일
// =====================================================================
//
// 1) Firebase 연결
//    Firebase 콘솔 > 프로젝트 설정 > 내 앱(웹) 의 firebaseConfig 값을 아래에 붙여 넣으세요.
//    databaseURL 이 비어 있으면 '체험 모드'로 동작합니다.
//    (체험 모드: 한 컴퓨터의 같은 브라우저 안에서만 연동됩니다. 화면 미리보기·연습용)
//
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyB08hV7Dh7HXhC2dTiDuFyWB2OfnQ_cvQk",
  authDomain: "the-devil-s-plan.firebaseapp.com",
  databaseURL: "https://the-devil-s-plan-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "the-devil-s-plan",
  storageBucket: "the-devil-s-plan.firebasestorage.app",
  messagingSenderId: "622367240325",
  appId: "1:622367240325:web:d4d0819e9d0bb0b3bff9ec"
};

// =====================================================================
// 2) 게임 데이터 (선생님은 이 아래 숫자와 문장만 고치면 됩니다)
// =====================================================================

// 총 라운드 수
export const TOTAL_ROUNDS = 12;

// 역사 종목 A~E (이름은 여기서 수정)
export const STOCKS = {
  A: '미국 철강·군수',
  B: '영국 해운·무역',
  C: '독일 중공업',
  D: '중국 방직(민족자본)',
  E: '금(안전자산)'
};

// 연표 데이터: 라운드마다 화면 위에 크게 보여 줄 연도·헤드라인과, 종목별 등락률(%)
//  - 등락률은 학생에게 보이지 않고, '다음 라운드 시작 때' 가격에 반영됩니다.
//  - 12라운드의 등락률은 12라운드가 끝난 뒤 '최종 결산' 때 반영됩니다.
//  - 새 가격 = 이전 가격 × (1 + 등락률/100) 을 100원 단위로 반올림 (최저 100원)
export const TIMELINE = [
  //  라운드     연도          헤드라인                                                                 A     B     C     D     E
  { round: 1,  year: 1913, headline: '유럽, 평화 속 경제 성장',                                  change: { A:   0, B:  +5, C:  +5, D:   0, E:   0 } },
  { round: 2,  year: 1914, headline: '사라예보 사건, 제1차 세계 대전 발발',                      change: { A: +20, B: -15, C: -20, D:  +5, E: +15 } },
  { round: 3,  year: 1916, headline: '전쟁이 길어지며 총력전으로, 미국은 유럽에 물자 수출',      change: { A: +30, B: -15, C: -20, D: +20, E:  +5 } },
  { round: 4,  year: 1917, headline: '미국 참전, 러시아 혁명',                                   change: { A: +15, B:  -5, C: -20, D: +10, E:  +5 } },
  { round: 5,  year: 1918, headline: '제1차 세계 대전 종전, 독일 패전',                          change: { A: -25, B: +10, C: -35, D:   0, E: -10 } },
  { round: 6,  year: 1919, headline: '베르사유 조약으로 독일에 막대한 배상금, 중국 5·4 운동',   change: { A:  -5, B:  +5, C: -30, D: +15, E:  -5 } },
  { round: 7,  year: 1925, headline: '1920년대 미국의 번영, 세계 경제 회복',                     change: { A: +15, B: +10, C: +20, D:  -5, E: -10 } },
  { round: 8,  year: 1929, headline: '미국 주가 대폭락, 대공황 시작',                            change: { A: -40, B: -25, C: -30, D:  -5, E: +20 } },
  { round: 9,  year: 1931, headline: '대공황이 전 세계로 확산 / 일본, 만주 사변',                change: { A: -20, B: -25, C: -35, D: -30, E: +15 } },
  { round: 10, year: 1933, headline: '미국 뉴딜 정책 시작, 독일 히틀러 집권',                    change: { A: +20, B:  +5, C: +25, D:  -5, E: +10 } },
  { round: 11, year: 1937, headline: '중일 전쟁 발발',                                           change: { A: +10, B:  -5, C: +20, D: -40, E: +10 } },
  { round: 12, year: 1939, headline: '독일, 폴란드 침공 / 제2차 세계 대전 발발',                 change: { A: +30, B: -20, C: -15, D: -10, E: +15 } }
];

// 힌트 카드: 그 라운드가 시작될 때 공개되고, 게임이 끝날 때까지 화면에 남습니다.
export const HINTS = [
  { round: 3, stock: 'E', text: '세상이 불안할수록 사람들이 찾는다.' },
  { round: 5, stock: 'A', text: '전쟁이 나면 주문이 밀려든다. 미국 땅은 전쟁터가 아니다.' },
  { round: 7, stock: 'C', text: '패전과 배상금은 고통이지만, 다시 무기를 만들면 기회가 온다.' },
  { round: 9, stock: 'D', text: '유럽 열강이 바쁠 때는 자란다. 일본의 침략은 큰 위협이다.' }
];

// 미스터리 거래소 로고 모양 (= F 매쓰증권의 주가 그래프)
//  시작, 1R 후, 2R 후, ... 12R 후 의 주가 13개 → 가격 변동 12번에 로고의 선분이 모두 들어갑니다.
//  (M자: 3번 오르고, 3번 내리고, 3번 오르고, 3번 내림) 로고도 이 값으로 그려집니다.
export const LOGO_POINTS = [10000, 16000, 22000, 28000, 23000, 18000, 13000, 18000, 23000, 28000, 22000, 16000, 10000];

// =====================================================================
// 3) 새 게임을 만들 때 쓰는 기본값 (교사 화면 '설정' 탭에서 게임마다 일부 수정 가능)
// =====================================================================
//  주가 규칙(rule.type)
//   - timeline : 위 TIMELINE 의 등락률로 움직임 (key: 'A'~'E')
//   - sequence : 정해진 주가를 차례로 (values: [시작, 1R후, ..., 12R후]) → F 로고 종목
//   (예전에 쓰던 linear(일차함수)·demand(거래 반응형) 규칙은 common.js 에 주석으로 남겨 두었습니다)
//
//  주가변동조건(F 로고 종목) 쓰는 법
//   - 그냥 쓴 글자 : 3라운드 공개, [[6:글자]] : 6라운드, [[9:글자]] : 9라운드
//   - 공개 전에는 글자 수만큼 □ 칸으로 보입니다.
//
// 역사 종목 비밀 문장(주가변동조건): 그냥 쓴 글자 3라운드, [[6:..]] 6라운드, [[9:..]] 9라운드 공개
export const CONDITIONS = {
  A: '[[6:전쟁]]이 시작되거나 길어지면 오른다. [[6:전쟁]]이 끝나면 내린다. [[9:경제]]가 좋아지면 오르고, 무너지면 크게 내린다.',
  B: '[[6:바다]]에서 전쟁이 벌어져 배가 다니기 어려우면 내린다. 전쟁이 끝나면 오른다. 세계 [[9:무역]]이 늘면 오르고, 줄면 크게 내린다.',
  C: '[[6:직접 싸우는]] 전쟁이 벌어지면 내린다. 전쟁에 지고 [[6:배상금]]을 떠안으면 크게 내린다. [[9:미국]] 경제를 따라 함께 움직이고, [[9:무기]]를 다시 만들기 시작하면 오른다.',
  D: '[[6:유럽]] 열강이 전쟁으로 바쁘면 오른다. 중국 사람들이 [[6:외국 상품]]을 사지 않으면 오른다. 열강이 돌아와 경쟁하면 조금 내린다. [[9:일본]]의 침략이 시작되면 크게 내리고, 침략이 이어지는 동안에도 조금씩 내린다.',
  E: '세상이 [[6:불안]]해지면 오른다. 전쟁이 끝나거나 [[9:경제]]가 좋아지면 내린다.',
};
const historyStock = (key, icon, color) => ({
  id: key, tag: key, name: STOCKS[key], icon, color, condition: CONDITIONS[key] || '',
  rule: { type: 'timeline', key, start: 10000, min: 100 }
});
export const DEFAULT_SETTINGS = {
  totalRounds: TOTAL_ROUNDS,
  revealRounds: [3, 6, 9],
  startCash: 200000,
  startPieces: 0,
  pieceCash: 10000,
  infoCost: 1,
  tradeMinutes: 5,      // 라운드마다 거래 시간(분)
  autoClose: true,      // 시간이 끝나면 자동으로 거래 마감
  exchanges: [
    historyStock('A', 'beam', '#4f6475'),
    historyStock('B', 'ship', '#2a6f97'),
    historyStock('C', 'factory', '#7a5c3c'),
    historyStock('D', 'spool', '#b5523b'),
    historyStock('E', 'goldbar', '#b8901c'),
    {
      id: 'math', tag: 'F', name: '매쓰증권', icon: 'sigma', color: '#2f6fe2',
      condition: '매쓰증권의 주가 변동 그래프는 [[6:미스터리 거래소의]] [[9:로고 모양]]을 따라간다.',
      rule: { type: 'sequence', values: LOGO_POINTS, min: 100 }
    }
    // 예전 기본 종목 (사용 안 함)
    // { id: 'gallery', name: '갤러리마켓', icon: 'frame', ... rule: { type: 'sequence', values: LOGO_POINTS } },
    // { id: 'math-old', name: '매쓰증권(일차함수 버전)', icon: 'sigma', color: '#2f6fe2',
    //   condition: '매쓰증권의 주가 변동 그래프는 5라운드까지는 [[6:기울기가 -1000(단위: 원/라운드)]]이고, 이후에는 [[9:기울기가 3000(단위: 원/라운드)]]이다.',
    //   rule: { type: 'linear', start: 10000, slope1: -1000, until: 5, slope2: 3000, min: 100 } },
  ]
};
