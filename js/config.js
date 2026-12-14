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
  E: '금(안전자산)',
  F: 'F 종목(수학반 전용 열)'   // 수학반: F도 비밀 연표로 움직이게 할 때 사용
};

// 연표(연도·헤드라인·등락률), 힌트 카드, 비밀 문장(주가변동조건)은
// 학생이 볼 수 없도록 이 공개 파일에 넣지 않습니다.
// → 선생님 컴퓨터에 보관하는 '비밀데이터_미스터리거래소.json' 파일을
//   교사 화면 [설정] 탭에서 불러오면, 교사만 읽을 수 있는 Firebase 영역에 저장됩니다.

// 미스터리 거래소 로고 모양 (= F 매쓰증권의 주가 그래프. 로고는 화면에 보이는 그림이라 공개되어도 괜찮아요)
//  시작, 1R 후, 2R 후, ... 12R 후 의 주가 13개 → 가격 변동 12번에 로고의 선분이 모두 들어갑니다.
//  (M자: 3번 오르고, 3번 내리고, 3번 오르고, 3번 내림) 로고도 이 값으로 그려집니다.
export const LOGO_POINTS = [10000, 16000, 22000, 28000, 23000, 18000, 13000, 18000, 23000, 28000, 22000, 16000, 10000];

// =====================================================================
// 3) 새 게임을 만들 때 쓰는 기본값 (교사 화면 '설정' 탭에서 게임마다 일부 수정 가능)
// =====================================================================
//  주가 규칙(rule.type)
//   - timeline : 비밀 데이터의 연표 등락률로 움직임 (key: 'A'~'E')
//   - sequence : 정해진 주가를 차례로 (values: [시작, 1R후, ..., 12R후]) → F 로고 종목
//   (예전에 쓰던 linear(일차함수)·demand(거래 반응형) 규칙은 common.js 에 주석으로 남겨 두었습니다)
//
//  주가변동조건(F 로고 종목) 쓰는 법
//   - 그냥 쓴 글자 : 3라운드 공개, [[6:글자]] : 6라운드, [[9:글자]] : 9라운드
//   - 공개 전에는 글자 수만큼 □ 칸으로 보입니다.
//
const historyStock = (key, icon, color) => ({
  id: key, tag: key, name: STOCKS[key], icon, color, condition: '',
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
      condition: '',
      rule: { type: 'sequence', values: LOGO_POINTS, min: 100 }
    }
    // 예전 기본 종목 (사용 안 함)
    // { id: 'gallery', name: '갤러리마켓', icon: 'frame', ... rule: { type: 'sequence', values: LOGO_POINTS } },
    // { id: 'math-old', name: '매쓰증권(일차함수 버전)', icon: 'sigma', color: '#2f6fe2',
    //   condition: '',
    //   rule: { type: 'linear', start: 10000, slope1: -1000, until: 5, slope2: 3000, min: 100 } },
  ]
};
