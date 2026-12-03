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

// 2) 미스터리 거래소 로고 모양 (= 갤러리마켓의 주가 그래프)
//    시작, 1R 후, 2R 후, ... 10R 후 의 주가 11개.
//    로고가 이 값으로 그려지므로, 바꾸면 로고 모양도 같이 바뀝니다.
export const LOGO_POINTS = [10000, 16000, 22000, 28000, 20000, 12000, 20000, 28000, 22000, 16000, 10000];

// 3) 새 게임을 만들 때 쓰는 기본값 (교사 화면 '설정' 탭에서 게임마다 수정 가능)
//
//  주가변동조건 쓰는 법
//   - 그냥 쓴 글자      : 3라운드에 공개 (문장의 틀)
//   - [[6:글자]]        : 6라운드에 공개
//   - [[9:글자]]        : 9라운드에 공개
//   - 공개 전에는 글자 수만큼 □ 칸으로 보입니다 (띄어쓰기는 빈칸).
//
//  주가 규칙(rule.type)
//   - sequence : 정해진 주가 11개를 차례로 (values: [시작, 1R후, ..., 10R후])
//   - linear   : 일차함수 (start 시작가, slope1 기울기, until 라운드까지, 이후 slope2 기울기)
//   - demand   : 거래에 반응 (다음 주가 = 이전 주가 + base
//                 + perBuy×이번 라운드 매수량 + perSell×매도량
//                 + perChange×보유 총량 증감 + perTotal×보유 총량 + perTeam×보유 모둠 수)
//
export const DEFAULT_SETTINGS = {
  totalRounds: 10,
  revealRounds: [3, 6, 9],
  startCash: 200000,
  startPieces: 0,
  pieceCash: 10000,
  infoCost: 1,
  exchanges: [
    {
      id: "h1", name: "역사1", icon: "temple", color: "#b5523b",
      condition: "",
      rule: { type: "demand", start: 10000, base: 0, perBuy: 0, perSell: 0, perChange: 0, perTotal: 0, perTeam: 0, min: 100 }
    },
    {
      id: "h2", name: "역사2", icon: "scroll", color: "#9a7a2c",
      condition: "",
      rule: { type: "demand", start: 10000, base: 0, perBuy: 0, perSell: 0, perChange: 0, perTotal: 0, perTeam: 0, min: 100 }
    },
    {
      id: "h3", name: "역사3", icon: "crown", color: "#6b4aa8",
      condition: "",
      rule: { type: "demand", start: 10000, base: 0, perBuy: 0, perSell: 0, perChange: 0, perTotal: 0, perTeam: 0, min: 100 }
    },
    {
      id: "math", name: "매쓰증권", icon: "sigma", color: "#2f6fe2",
      condition: "매쓰증권의 주가 변동 그래프는 5라운드까지는 [[6:기울기가 -1000(단위: 원/라운드)]]이고, 이후에는 [[9:기울기가 3000(단위: 원/라운드)]]이다.",
      rule: { type: "linear", start: 10000, slope1: -1000, until: 5, slope2: 3000, min: 100 }
    },
    {
      id: "gallery", name: "갤러리마켓", icon: "frame", color: "#d4561d",
      condition: "갤러리마켓의 주가 변동 그래프는 [[6:미스터리 거래소의 ]][[9:로고와 일치한다.]]",
      rule: { type: "sequence", values: LOGO_POINTS, min: 100 }
    }
  ]
};
