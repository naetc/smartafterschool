/* ==========================================================================
   파일닉네임: app-core.js
   기능설명: 시스템 전역 변수 선언, 코어 상태 관리 및 라이프사이클 부트스트랩
   ========================================================================== */
'use strict';

// 1. 코어 유틸리티 전역 바인딩
window.$  = id => document.getElementById(id);
window.val = id => window.$(id)?.value.trim() || '';
window.num = v  => parseInt(String(v).replace(/,/g,'')) || 0;
window.fmt = n  => Number(n||0).toLocaleString();
window.uid = (g,b,n,nm) => `${+g||0}-${+b||0}-${+n||0}-${String(nm||'').replace(/\s+/g, '')}`;
window.dsp = (g,b,n)    => `${+g||0}-${+b||0}-${+n||0}`;

// 💡 [2026-12-18] 이용 통계(구글 애널리틱스 맞춤 이벤트). 어느 기능을 얼마나 쓰는지, 어디서 막히는지 보려고 붙였다.
//    [지킬 것] 이벤트에는 동작 이름과 정해진 범주 값만 담는다 — 학생 이름·학적·강좌명·금액·파일명·화면 문구는 절대 넣지 않는다.
//    장부와 계산에는 손대지 않는다. 집계가 실패해도 업무가 막히면 안 되므로 모든 오류를 삼킨다.
//    로컬(localhost 등)에서는 index.html이 GA를 불러오지 않아 gtag가 없으니 아무 일도 하지 않는다.
//    mode: 실무 장부(real) / 튜토리얼 가상 데이터(tutorial) / 둘러보기(tour) — 연습 사용을 실사용과 나눠 보려고.
window.track = function(name, params) {
    try {
        if (typeof window.gtag !== 'function') return;
        const mode = /[?&]tour\b/.test(location.search) ? 'tour' : (window.SysSet && window.SysSet.isSandbox) ? 'tutorial' : 'real';
        window.gtag('event', name, Object.assign({ mode }, params || {}));
    } catch (e) { /* 통계 실패는 무시한다 */ }
};
// 프로그램 오류(버그)가 사용자 화면에서 났는지. 오류 문구는 영문·숫자만 남긴다 — 드물게 문구에 데이터(이름 등)가 섞여도 한글은 나가지 않게.
(function() {
    const clean = s => String(s || '').replace(/[^\x20-\x7E]/g, '?').slice(0, 100);
    const src = s => String(s || '').split(/[?#]/)[0].split('/').pop().slice(0, 40);
    window.addEventListener('error', ev => {
        window.track('js_error', { message: clean(ev.message), where: `${src(ev.filename)}:${ev.lineno || 0}` });
    });
    window.addEventListener('unhandledrejection', ev => {
        const r = ev.reason;
        window.track('js_error', { message: clean(r && r.message ? r.message : r), where: 'promise' });
    });
})();
// 💡 [2026-12-09] 동명이인 뱃지(사용자 요청: "동명이인이라면 항시 그 학생 이름 옆에").
//    장부 전체(모든 분기 수강 명단 + 자유수강권 명단)에서 이름이 같은데 학적(학년-반-번호)이 다른 학생이면
//    화면의 이름 옆에 [동] 뱃지를 붙인다(12-09 사용자 요청으로 한 글자). 마우스를 올리면 "동명이인"과 같은 이름의 학적이 모두 보인다.
//    화면에만 붙인다 — 엑셀·인쇄물(행정실·강사에게 나가는 것)에는 붙이지 않는다.
//    표 한 번 그리는 동안(같은 동기 작업 안)은 한 번 계산한 결과를 다시 쓴다 — 줄마다 homonymBadge(이름)를 불러도 된다.
let homonymCache = null;
window.homonymSeats = function() {
    const seats = new Map();   // 이름(공백 제거) → Set(학적)
    const add = x => { if (!x || !x.name) return; const k = String(x.name).replace(/\s+/g, ''); if (!seats.has(k)) seats.set(k, new Set()); seats.get(k).add(window.dsp(x.g, x.b, x.n)); };
    (window.E || []).forEach(add);
    (window.F || []).forEach(add);
    for (const [k, s] of seats) if (s.size < 2) seats.delete(k);
    return seats;
};
window.homonymBadge = function(name) {
    // 명단이 통째로 바뀌었거나(복구·튜토리얼 전환) 줄 수가 바뀌었으면 같은 작업 안이라도 다시 센다
    const E = window.E, F = window.F, sig = [E, F, (E || []).length, (F || []).length];
    if (!homonymCache || homonymCache.sig.some((v, i) => v !== sig[i])) {
        if (!homonymCache) Promise.resolve().then(() => { homonymCache = null; });
        homonymCache = { sig, seats: window.homonymSeats() };
    }
    const s = homonymCache.seats.get(String(name || '').replace(/\s+/g, ''));
    // xl-skip: 화면 표를 그대로 엑셀로 저장할 때(exportAsExcel) 빠진다 · d-print-none: 인쇄에서 빠진다
    return s ? ` <span class="badge rounded-pill homonym-badge xl-skip d-print-none" title="동명이인 — 이름이 같은 학생: ${[...s].sort().join(', ')}">동</span>` : '';
};
// 💡 [2026-11-27] 전화번호 정리. 엑셀 칸이 숫자 서식이면 01012345678이 1012345678로 앞자리 0이 지워진 채 올라온다.
//    숫자(와 공백·하이픈·괄호·점)만 있는 값이면 0을 되살리고 010-1234-5678 꼴로 맞춘다.
//    알려진 번호 꼴(휴대폰 01X, 서울 02, 지역 03~06X)이 아니면 손대지 않는다(예: 1588-1234, '엄마 010-…').
window.normPhone = function(v) {
    const s = String(v == null ? '' : v).trim();
    const d = s.replace(/[\s\-().]/g, '');
    if (!/^\d{7,11}$/.test(d)) return s;
    const fmt = x => {
        if (/^01[016789]\d{7,8}$/.test(x)) return x.length === 11 ? `${x.slice(0, 3)}-${x.slice(3, 7)}-${x.slice(7)}` : `${x.slice(0, 3)}-${x.slice(3, 6)}-${x.slice(6)}`;
        if (/^02\d{7,8}$/.test(x)) return x.length === 10 ? `02-${x.slice(2, 6)}-${x.slice(6)}` : `02-${x.slice(2, 5)}-${x.slice(5)}`;
        if (/^0[3-6]\d\d{7,8}$/.test(x)) return x.length === 11 ? `${x.slice(0, 3)}-${x.slice(3, 7)}-${x.slice(7)}` : `${x.slice(0, 3)}-${x.slice(3, 6)}-${x.slice(6)}`;
        return null;
    };
    return fmt(d) || (d[0] !== '0' && fmt('0' + d)) || s;
};

// 💡 [2026-11-27] 강좌가 그 분기에 운영되는가: 1스텝에 그 분기 설정이 있고 폐강(isActive:false)이 아니어야 한다.
//    2스텝 [개별 학생 등록]의 강좌 목록과 같은 기준. 운영하지 않는 분기에 등록하면 요금 정보가 없어
//    원가·지원·자부담이 모두 0원인 줄이 조용히 생긴다(엔진 base 폴백) — 업로드·개별 등록에서 막는다.
window.isCourseOpen = (c, q) => { const x = window.C && window.C[c] && window.C[c][q]; return !!x && x.isActive !== false; };

// 💡 [2026-12-09] 분기 단위 개설 단계(사용자 요청: "폐강은 있던 부서가 닫힌 것, 학기 도중 새로 연 건 신규개설").
//    장부에는 분기별 운영 켜짐/꺼짐(isActive)만 있고, 학기 도중 만든 부서도 1~4분기가 함께 생겨 앞 분기가 '꺼짐'이 된다
//    (마감된 분기는 만들 때 자동으로 끔 — app-ui-steps.js addDeptMaster). 그래서 분기 순서로 판단한다:
//      · 처음 운영한 분기보다 앞의 꺼진 분기 → 'before' 개설 전 (폐강이 아니다)
//      · 처음 운영한 분기가 1분기가 아니면 그 분기 → 'new' 신규 개설
//      · 운영한 적 있는 뒤에 꺼진 분기, 한 번도 운영하지 않은 부서 → 'closed' 폐강
//      · 그 밖에 운영 중 → 'open'
//    화면 표시에만 쓴다 — 운영 여부(isActive)도 금액도 바꾸지 않는다.
//    rec = 부서 마스터 M[부서] 또는 강좌 요금표 C[강좌]
window.openStage = function(rec, q) {
    const on = x => !!(rec && rec[x]) && rec[x].isActive !== false;
    const first = [1, 2, 3, 4].find(on);
    if (on(q)) return (q === first && q > 1) ? 'new' : 'open';
    return (first && q < first) ? 'before' : 'closed';
};
// 1스텝 부서·강좌 이름 옆 뱃지. 운영 중('open')은 붙이지 않는다.
window.openStageBadge = function(rec, q) {
    const first = [1, 2, 3, 4].find(x => rec && rec[x] && rec[x].isActive !== false);
    const b = {
        new:    ['bg-info text-dark', '신규 개설', `${q}분기에 새로 개설했습니다`],
        before: ['bg-light text-secondary border', '개설 전', `${first}분기부터 개설합니다 — 이 분기에는 운영하지 않습니다`],
        closed: ['bg-secondary', '폐강', '이 분기에 운영하지 않습니다(폐강)'],
    }[window.openStage(rec, q)];
    return b ? `<span class="badge ${b[0]} ms-1" style="font-size:0.65rem;" title="${b[2]}">${b[1]}</span>` : '';
};

// 💡 [2026-11-27] 업로드에서 강좌명이 안 맞을 때 비슷한 강좌명 제안(그 분기 운영 강좌 중). 제안만 하고 고쳐 넣지는 않는다.
//    띄어쓰기·대소문자 무시 → 같은 이름, 반 표시((A) 등)를 뗀 이름이 같음, 한쪽이 다른 쪽을 포함, 글자 1~2개 차이 순.
window.suggestCourses = function(name, q, max = 3) {
    const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
    const stem = s => norm(s).replace(/\([a-z0-9]\)$/, '');
    const x = norm(name);
    if (!x) return [];
    const dist = (a, b) => {
        const m = a.length, n = b.length;
        let prev = Array.from({ length: n + 1 }, (_, j) => j);
        for (let i = 1; i <= m; i++) {
            const cur = [i];
            for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            prev = cur;
        }
        return prev[n];
    };
    const scored = Object.keys(window.C || {}).filter(c => window.isCourseOpen(c, q)).map(c => {
        const y = norm(c);
        let s = null;
        if (y === x) s = 0;
        else if (stem(c) === stem(name)) s = 1;
        else if (x.length >= 2 && (y.includes(x) || x.includes(stem(c)))) s = 2;
        else { const d = dist(stem(name), stem(c)); if (d <= (Math.max(stem(name).length, stem(c).length) >= 5 ? 2 : 1)) s = 2 + d; }
        return s == null ? null : { c, s };
    }).filter(Boolean);
    return scored.sort((a, b) => a.s - b.s || a.c.localeCompare(b.c)).slice(0, max).map(o => o.c);
};
window.APP_VERSION = (function() {
    const script = document.querySelector('script[src*="app-core.js"]');
    if (script && script.src.includes('?v=')) return script.src.split('?v=')[1].split('&')[0];
    return 'Dev';
})();

// 1-1. 문자열을 화면에 뿌릴 때 쓰는 이스케이프 2종.
//      학생 이름·강좌명·부서명은 전부 사용자가 입력하거나 엑셀에서 읽어온 값이라
//      따옴표(')나 꺾쇠(<)가 섞여 들어올 수 있다. 그대로 innerHTML이나 onclick에 끼워
//      넣으면 그 지점부터 화면이 조용히 깨진다(콘솔 에러도 안 남아 원인 찾기가 어렵다).
//      이름/강좌명을 화면에 내보낼 때는 반드시 아래 둘 중 하나를 거칠 것.

// (가) 본문 텍스트용 — `<td>${window.escHtml(h.nm)}</td>` 처럼 쓴다.
window.escHtml = function(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

// (나) onclick 등 HTML 속성 안에 들어가는 '자바스크립트 문자열'용 —
//      `onclick="f('${window.escAttr(id)}')"` 처럼 쓴다.
//      브라우저는 속성값을 먼저 HTML 디코딩한 뒤 그 결과를 JS로 해석한다. 그래서
//      JS 문자열 이스케이프(\ 와 ')를 먼저 하고, 그 결과를 HTML 이스케이프하는
//      2단 처리가 필요하다. 순서를 바꾸면 깨진다.
//      기존에 곳곳에 흩어져 있던 .replace(/'/g, "\\'") 는 작은따옴표 하나만 막아서
//      큰따옴표·역슬래시·꺾쇠에는 무방비였다 — 전부 이 함수로 통일한다.
window.escAttr = function(s) {
    return String(s == null ? '' : s)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r?\n/g, '\\n')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
};

// 2. 시스템 상태 및 비즈니스 데이터 저장소 선언
window.C = {}; window.M = {}; window.F = []; window.E = []; window.Ld = {}; window.Hs = [];
window.issueLog = [];   // 발행 이력(app-issue.js)

// 2-1. 예산 기본값 상수 (core-rules.md 제1조 '주머니 이론'의 기본 한도).
//      연도별 정책 변경에 대응하기 위해 실제 연산(app-engine.js, app-ui-steps.js)은
//      window.SysSet.cho3Annual/cho3H1Cap/freeAnnual(환경설정 화면에서 편집 가능)을 참조한다.
//      이 상수는 최초 실행/초기화/마이그레이션 시 SysSet에 채워 넣는 "기본 시드값"으로만 쓰인다.
window.BUDGET = {
    CHO3_ANNUAL: 500000,   // 초3 지원금 연간 총액 기본값
    CHO3_H1_CAP: 250000,   // 초3 지원금 상반기(1~2분기) 한도
    FREE_ANNUAL: 600000    // 자유수강권 연간 총액 기본값
};

// 2-1-2. 환불 격리 스냅샷(e.baseline)의 규칙 버전.
//      e.baseline은 "그 시점의 엔진이 계산한 결과"를 데이터에 영구 저장하는 값이다.
//      나중에 지원금 정책이 바뀌어 차감 규칙을 고치면, 예전에 찍힌 baseline은 옛 규칙
//      기준인데 겉보기로는 구분할 방법이 없다. 그래서 찍을 때 규칙 버전을 같이 박아둔다.
//      지금은 아무 분기 처리도 하지 않는다 — 규칙이 실제로 바뀌는 날 "이건 구버전
//      스냅샷"이라고 판단할 근거를 미리 남겨두는 것이 목적이다.
//      ⚠ 차감 규칙(core-rules.md 제1~3조)을 바꿀 때는 이 숫자도 함께 올릴 것.
//      ver가 아예 없는 baseline = 버전 도입 이전(2026-09-16 이전)에 찍힌 것.
//
//      ver 2 (2026-09-17): 퍼즈 테스트(test/fuzz-engine.js)로 찾은 차감 연산 결함 5건 수정.
//        - 워터폴 차감액이 음수가 되어 이미 배정된 지원금이 벗겨지고 예산이 늘어나던 문제
//        - 조정/요금표 수정 시 frozenSplit이 갱신되지 않아 동결값과 청구액이 어긋나던 문제
//        - 환불 2건 이상일 때 차수별 청구액이 분기 청구액과 안 맞던 문제
//        - 감액 조정의 초과분이 증발해 차수별 청구액이 과다 계상되던 문제
//        - 0시수 차수가 섞인 강좌의 마지막 차수가 연산에서 통째로 누락되던 문제
//      ⚠ 실제 운영 백업 4건(6월/8월/9월/마이그레이션)으로 대조한 결과 총액은 1원도 바뀌지
//        않았다. 즉 ver 1 시점에 찍힌 baseline을 ver 2 엔진으로 다시 계산해도 값이 같다.
//
//      ver 3 (2026-09-17): baseline의 '정의'가 바뀌었다 — 가장 중요한 변경이다.
//        예전: "이 강좌가 처음 환불을 받기 직전 화면에 떠 있던 값" (찍힌 시점에 의존)
//        지금: "이 강좌에 환불이 없었다면 워터폴에서 받았을 3분할" (현재 상태로만 결정)
//        조정(정산의 정정)은 지원금 연산에 반영하고 환불(정산 후 사건)만 이월한다는
//        core-rules.md 제6조를 지키기 위한 변경이다. chg 필드(청구액 지문)가 함께 생겼고,
//        이 값이 없는 baseline = ver 2 이하에서 찍힌 것이라 재포착 대상이다.
//        ⚠ ver 2 이하 baseline은 조정이 섞여 있으면 값이 달라질 수 있다. 실제 운영 백업
//          4건으로 대조한 결과 총액 변화는 없었지만(그 데이터엔 환불+조정이 겹친 건이
//          없었음), 겹친 건이 있는 장부는 복구 직후 금액이 조정될 수 있다.
window.BASELINE_VER = 3;

// 2-2. 수용비는 강사료의 5%를 초과할 수 없다는 행정 규정의 한도값 (단일 소스).
window.MGMT_RATIO_LIMIT = 0.05;

// 2-3. 자유수강권 대상자 구분(사유) 라벨. 미지정(undefined)은 '일반'(저소득층 등 기존 사유 전부 포함)로
//      취급하며 아무 예외 로직도 적용되지 않는다. 'CHILDCARE_REDUCED'만 지원기간(종료시점)·
//      초3/자유수강권 차감순서 역전 예외가 적용된다.
window.FREE_REASON_LABELS = {
    CHILDCARE_REDUCED: '육아기 근로시간 단축'
};

// 2-4. 자유수강권 계층 (2026-12-15) — 교육청 「학생별 지원 내역 관리」 서식의 계층 7칸, 같은 순서.
//      f.layer에 이 글자를 그대로 둔다. **금액 계산에는 쓰지 않는 기록용 값**이다(엔진은 f.layer를 읽지 않는다).
//      단, '육아기 근로시간 단축'은 금액에 영향이 있는 지원 사유(f.reason, 종료 시점·차감 순서)와 짝이라,
//      계층만 육아기이고 사유가 정해지지 않은 학생은 3스텝 명단에 '확인 필요'로 알린다(freeLayerIssue).
window.FREE_LAYERS = ['기초생활수급자', '한부모가족', '법정차상위', '중위소득 90% 이하', '학교장 추천', '난민·특별기여자', '육아기 근로시간 단축'];
window.FREE_LAYER_CHILDCARE = '육아기 근로시간 단축';
// 계층을 적지 않았어도 지원 시점 창에서 육아기로 정한 학생은 육아기로 본다(같은 사실을 두 번 적게 하지 않는다).
window.freeLayerOf = f => (f && f.layer) || (f && f.reason === 'CHILDCARE_REDUCED' ? window.FREE_LAYER_CHILDCARE : '');
window.freeLayerIssue = f => (f && f.layer === window.FREE_LAYER_CHILDCARE && f.reason !== 'CHILDCARE_REDUCED')
    ? '계층은 육아기 근로시간 단축인데 지원 기간(종료 시점)이 정해지지 않았습니다. 지원 기간을 눌러 정해 주세요.' : '';

// 3. UI 필터링 및 네비게이션 제어 변수
window.f_eq = '1'; window.f_ec = 'ALL'; window.s4_filt = 'A'; window.s4_cFilter = 'ALL';
window.curS4Tab = 'STU'; window.s4_sessFilter = 'ALL'; window.s4_chkAdj = false;
window.s4_chkRef = false; window.s4_chkDed = false; window.sortState = { col: 'DP', asc: true };

// 4. 모달 인스턴스 핸들러
window.mdlConsole = null; window.mdlCrsSummary = null; window.mdlFreeStart = null;
window.mdlUpload = null; window.mdlCourseUpload = null; window.mdlSettings = null; window.mdlToast = null;

// 5. 거래 키 및 변수 관리
window.KEY = 'bgh_260628';
window.gQ = 1; window.cUid = ''; window.cEnrolls = []; window.cActiveEIdx = -1;
window.curEditFreeIdx = -1; window.lastSaved = null; window.pendingEnrollData = [];
window.SysSet = { closedSess: {}, cho3Priority: 'T,B', freePriority: 'T,B', deductMode: 'ITEM_FIRST', accType: 'INTEGRATED', useMaterialFee: false, cho3Annual: window.BUDGET.CHO3_ANNUAL, cho3H1Cap: window.BUDGET.CHO3_H1_CAP, freeAnnual: window.BUDGET.FREE_ANNUAL, cho3Grades: [3] };

// 2-4. 초3 지원금 대상학년 판정 (연도별 정책으로 대상학년이 늘어날 수 있어 SysSet.cho3Grades를 단일 소스로 참조).
window.isCho3Grade = function(g) { return (window.SysSet.cho3Grades || [3]).includes(+g); };

// 💡 대상학년을 사람이 읽는 문구로 변환 ("3학년" / 연속구간은 "3~4학년" / 비연속은 "3·5학년").
//    화면 안내문구에서 학년 숫자를 하드코딩하지 않고 이 함수를 참조하면 설정 변경 시 자동 반영된다.
window.cho3GradeLabel = function() {
    const grades = (window.SysSet.cho3Grades || [3]).slice().sort((a, b) => a - b);
    if (grades.length === 0) return '';
    if (grades.length === 1) return `${grades[0]}학년`;
    const isConsecutive = grades.every((g, i) => i === 0 || g === grades[i - 1] + 1);
    return isConsecutive ? `${grades[0]}~${grades[grades.length - 1]}학년` : `${grades.join('·')}학년`;
};

// 6. 상태 변경 파이프라인
function snapshotState() {
    return JSON.stringify({ C:window.C, M:window.M, F:window.F, E:window.E, SysSet:window.SysSet });
}

// 💡 [2026-11-30] 되돌리기 = '작업 이력'에서 시점을 골라 돌아가기(다시 적용 포함).
//    예전에는 칸 하나(직전 1건)만 기억했다. 여러 번 되돌리면 마감(SysSet.closedSess) 이전까지 되감겨
//    마감 해제 절차(역순·확인·"재계산")를 건너뛸 수 있었기 때문이다. 이제는 최근 10개를 쌓되
//    **마감·해제가 경계**다(사용자 결정): 마감 기록을 바꾼 작업과 그 이전으로는 되돌릴 수 없고,
//    마감·해제는 4스텝 체크박스로 직접 한다. 마감 작업인지는 이름이 아니라 '작업 전후로 마감 기록이
//    달라졌는가'로 판단한다(앞으로 다른 경로가 생겨도 빠지지 않게).
//    불변식: 되돌리기·다시 적용은 마감 기록을 절대 바꾸지 않는다 — test/undo-history.test.js가 무작위로 지킨다.
//    · undoHistory[i] = { before: i번째 작업 직전 장부(JSON), label, at, barrier: 마감 기록을 바꿨나 }
//    · undoPos = 지금 적용돼 있는 작업 수. undoPos 이후 항목은 '되돌린 작업'(다시 적용 가능)
//    · undoTip = 되돌리기를 시작하기 직전의 '지금' 장부(마지막 작업까지 다시 적용할 때 쓴다)
//    장부 사진은 메모리에만 둔다(새로고침하면 사라짐). 작업 이름·시각 기록은 따로 저장한다(activityLog).
window.UNDO_MAX = 10;
window.undoHistory = []; window.undoPos = 0; window.undoTip = null;
window.clearUndoHistory = function() {
    window.undoHistory = []; window.undoPos = 0; window.undoTip = null; window.undoLabel = '';
    if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
};
// 하위 호환: '한 번 되돌리면 돌아갈 장부'. null을 넣으면 이력을 비운다(예전 코드·테스트용).
Object.defineProperty(window, 'undoSnapshot', {
    configurable: true,
    get() { const i = window.undoPos - 1; return window.canUndoTo(i) ? window.undoHistory[i].before : null; },
    set(v) { if (v == null) window.clearUndoHistory(); },
});
// 마지막 마감 경계의 위치(-1이면 없음). 이 위치와 그 앞으로는 되돌릴 수 없다.
window.undoBarrier = () => { for (let i = window.undoHistory.length - 1; i >= 0; i--) if (window.undoHistory[i].barrier) return i; return -1; };
window.canUndoTo = i => i >= 0 && i < window.undoPos && i > window.undoBarrier();
window.canRedoTo = j => j >= window.undoPos && j < window.undoHistory.length;
function pushUndo(before, label, barrier, detail = []) {
    if (window.undoPos < window.undoHistory.length) window.undoHistory.length = window.undoPos;   // 되돌린 뒤 새 작업 → 다시 적용 목록은 버린다
    window.undoTip = null;
    window.undoHistory.push({ before, label, at: Date.now(), barrier, detail });
    while (window.undoHistory.length > window.UNDO_MAX) window.undoHistory.shift();
    window.undoPos = window.undoHistory.length;
}
// 💡 마지막 [백업] 이후 데이터가 실제로 바뀌었는지. 종료 경고를 띄울지 판단하는 데만 쓴다.
//    브라우저 내부 저장(IndexedDB)은 자동이라 늘 최신이고, 종료 경고가 묻는 건 그게 아니라
//    "PC에 파일로 보관했는가"다. 그래서 기준점은 마지막 save가 아니라 마지막 [백업]이다.
//    ⚠ 바뀐 게 없는데도 매번 경고를 띄우면 사람이 "일단 나가기"를 누르는 습관을 갖게 되어,
//      정작 데이터가 걸려 있을 때도 그냥 넘긴다. 진짜 위험할 때만 띄워야 경고가 힘을 갖는다.
window.dirtySinceBackup = false;

window.undoLabel = ''; // 💡 스냅샷을 찍을 당시 어떤 작업이었는지 짧은 설명. 되돌리기 확인창에 노출한다.

// 💡 [버그 픽스] 환불로 동결(baseline/frozenSplit)된 강좌는 청구액이 나중에 바뀌어도
//    동결값이 그대로 남아 있었다. updateFrozenSplit을 환불 등록/삭제 시점에만 불렀기 때문인데,
//    청구액을 바꾸는 경로는 그것 말고도 여러 개다 — 개별/일괄 조정 등록·삭제, 2스텝 강좌
//    요금표 수정, 부서 마스터 수정 등. 그러면 "동결된 분할"과 "실제 청구액"이 어긋나서,
//    감액이면 자부담이 음수로 찍히고(청구서에 마이너스 금액) 증액이면 그 차액이 다시
//    워터폴에 들어가 예산을 이중으로 먹었다.
//    updateFrozenSplit은 증분이 아니라 항상 baseline부터 다시 계산하므로 몇 번을 불러도
//    결과가 같다(멱등). 그래서 개별 호출 지점을 하나씩 찾아 고치는 대신, 데이터가 바뀌는
//    모든 경로가 반드시 지나가는 이 한 곳에서 일괄로 다시 맞춘다. 앞으로 새 기능을 추가할 때
//    updateFrozenSplit 호출을 빠뜨려도 여기서 자동으로 보정된다.
//    ⚠ 순서 주의: baseline을 먼저 현재 청구액 기준으로 다시 맞춘 뒤(recaptureBaseline)
//      그 baseline에서 환불을 벗겨내 frozenSplit을 구한다(updateFrozenSplit). 반대로 하면
//      낡은 baseline에서 벗겨낸 값이 그대로 남는다.
// 💡 [2026-11-25] 같은 학생·같은 분기에 환불 강좌가 둘 이상이면 서로의 baseline이 서로의 계산
//    재료라서(엔진 studentBaselineSig 주석) 한 번 훑는 것으로는 값이 다 맞춰지지 않을 수 있다.
//    baseline이 더 바뀌지 않을 때까지 되풀이한다. 실제로는 1~2번이면 멈추고, 바뀌지 않은 강좌는
//    지문이 같아 즉시 건너뛰므로 비용이 거의 없다. 상한(6회)은 만일을 위한 안전장치다.
function resyncFrozenSplits() {
    if (typeof window.updateFrozenSplit !== 'function') return;
    const blKey = e => e.baseline ? [e.baseline.tc, e.baseline.bc, e.baseline.mc, e.baseline.tf, e.baseline.bf, e.baseline.mf, e.baseline.finT, e.baseline.finB, e.baseline.finM].join(',') : '';
    for (let pass = 0; pass < 6; pass++) {
        let changed = false;
        window.E.forEach(e => {
            if (!e.baseline) return;
            const before = blKey(e);
            if (typeof window.recaptureBaseline === 'function') window.recaptureBaseline(e);
            window.updateFrozenSplit(e);
            if (blKey(e) !== before) changed = true;
        });
        if (!changed) break;
    }
}

// 💡 데이터(C/M/F/E/SysSet)에서 화면 값(Hs/Ld)을 다시 만들어내는 전체 재연산 한 세트.
//    commitState가 쓰는 것과 똑같은 파이프라인이며, 저장도 렌더링도 하지 않는다.
//    "이 조정을 넣으면 어떻게 되지?"를 미리 계산해보는 가상 실행(dry run)에도 이 함수를 쓴다.
//    ⚠ 전부 데이터에서 유도되는 값이라, 데이터를 원래대로 되돌린 뒤 다시 호출하면
//      직전 상태가 그대로 복원된다(가상 실행을 안전하게 되돌릴 수 있는 근거).
window.recomputeAll = function() {
    window.E.forEach(e => { if (typeof window.recalcEnrollment === 'function') window.recalcEnrollment(e); });
    resyncFrozenSplits();
    if (typeof window.autoRunSet === 'function') window.autoRunSet(true);
};

// 💡 "사용자가 방금 본 계산 결과"를 지문으로 갱신한다. 저장 직전에 부른다.
//    이렇게 해두면 사용자가 직접 데이터를 고쳤을 때는 지문도 같이 최신이 되므로,
//    다음에 앱을 열 때 "엔진이 바뀌어 금액이 달라졌다"는 경고가 헛되이 뜨지 않는다.
//    ⚠ 반드시 전체 재연산(recomputeAll) 직후여야 한다. recaptureBaseline이 쓰는
//      학생 1명짜리 부분 계산 직후에 부르면 그 학생 것만 담긴 지문이 저장된다.
function refreshComputedFingerprint() {
    if (typeof window.captureComputedFingerprint !== 'function') return;
    if (!window.Hs || window.Hs.length === 0) return;   // 계산 결과가 없으면 기존 지문을 유지
    window.lastComputed = window.captureComputedFingerprint();
}

// 💡 [2026-12-14] 1스텝 요금 값이 바뀌면 '고치기 전 → 고친 뒤'를 작업 기록에 남긴다.
//    되돌리기는 최근 10개·이번 접속에서만 되므로, 며칠 뒤나 새로고침 뒤에 알아챈 실수는 원래 값을 알아야 그 칸만 고칠 수 있다.
//    작업마다 문구를 만들지 않고 장부(M·C)를 앞뒤로 비교한다 — 앞으로 생길 입력 경로도 빠지지 않는다.
//    부서 마스터(M)가 바뀐 부서는 M만 적는다. 강좌 요금표(C)는 거기서 다시 계산된 결과이기 때문이다.
const FEE_FIELDS = {
    M: [['cnt', '강좌수'], ['inst_m', '월 강사료', 1], ['mgmt_m', '월 수용비', 1], ['b', '기초 교재비', 1], ['m', '기초 재료비', 1], ['unit', '주간단위'], ['mh', '차수별시수'], ['isActive', '운영']],
    C: [['instTot', '강사료', 1], ['mgmtTot', '수용비', 1], ['b', '기초 교재비', 1], ['m', '기초 재료비', 1], ['unit', '주간단위'], ['mh', '차수별시수'], ['isActive', '운영']],
};
window.FEE_DETAIL_MAX = 30;
window.describeFeeChanges = function(before, after) {
    const fmtV = (v, money, key) => key === 'isActive' ? (v === false ? '미운영' : '운영')
        : v == null || v === '' ? '(없음)' : money ? `${window.fmt(v)}원` : String(v);
    const qText = qs => qs.length === 4 ? '1~4분기' : `${qs.join('·')}분기`;
    const lines = [], deptOf = nm => nm.replace(/\([A-Z]\)$/, '');
    const touchedDept = new Set();
    const side = (kind, b, a) => {
        const out = [];
        [...new Set([...Object.keys(b || {}), ...Object.keys(a || {})])].sort().forEach(nm => {
            if (kind === 'C' && touchedDept.has(deptOf(nm))) return;
            const bx = (b || {})[nm], ax = (a || {})[nm];
            const what = kind === 'M' ? '부서' : '강좌';
            if (!bx || !ax) {
                if (kind === 'C') return;            // 강좌가 생기고 없어지는 것은 부서(강좌수·삭제)를 바꾼 결과다
                touchedDept.add(nm);
                const x = bx || ax, groups = new Map();
                [1, 2, 3, 4].filter(q => x[q]).forEach(q => {
                    const t = FEE_FIELDS.M.filter(([k]) => k !== 'isActive').map(([k, label, money]) => `${label} ${fmtV(x[q][k], money, k)}`).join(', ');
                    groups.set(t, (groups.get(t) || []).concat(q));
                });
                out.push(`${bx ? '부서 삭제' : '부서 추가'}: ${nm}` + [...groups].map(([t, qs]) => ` (${qText(qs)} ${t})`).join(''));
                return;
            }
            const groups = new Map();
            FEE_FIELDS[kind].forEach(([k, label, money]) => [1, 2, 3, 4].forEach(q => {
                const ov = (bx[q] || {})[k], nv = (ax[q] || {})[k];
                if (!bx[q] && !ax[q]) return;
                if (k === 'isActive' ? (ov !== false) === (nv !== false) : String(ov ?? '') === String(nv ?? '')) return;
                const key = `${nm} ${label} ${fmtV(ov, money, k)} → ${fmtV(nv, money, k)}`;
                groups.set(key, (groups.get(key) || []).concat(q));
            }));
            if (groups.size && kind === 'M') touchedDept.add(nm);
            groups.forEach((qs, key) => out.push(`${what} ${key} (${qText(qs)})`));
        });
        return out;
    };
    lines.push(...side('M', before.M, after.M), ...side('C', before.C, after.C));
    return lines;
};

// 💡 [2026-12-14] 2스텝 이후(수강·조정·환불, 지원 대상, 설정)도 같은 방식으로 앞뒤를 비교한다.
//    ⚠ 사람이 넣는 칸만 본다. 환불액(rt)·지원금 나눔(baseline·frozenSplit) 같은 칸은 엔진이 다시 계산해 넣으므로
//      그대로 비교하면 조정 하나에 다른 학생 수십 명의 줄이 쏟아진다. 연락처·귀가 방법은 금액과 무관하고 개인정보라 적지 않는다.
//    한꺼번에 많이 생기는 것(명단 업로드 등)은 묶어서 센다. 지운 조정·환불은 내용을 그대로 남긴다 — 다시 넣을 수 있게.
const LOG_BULK = 5;
const won = v => `${window.fmt(v || 0)}원`;
const stuName = x => `${window.dsp(x.g, x.b, x.n)} ${x.name}`;
const sessName = (q, s) => `${q}분기 ${(+s || 0) + 1}차`;
const PRI_NAME = { T: '수강료', B: '교재비', M: '재료비' };
const priText = v => v ? String(v).split(',').map(x => PRI_NAME[x] || x).join('→') : '(기본)';
const adjText = a => `'${a.title || '제목 없음'}' 수강료 ${won(a.amtT)} · 교재비 ${won(a.amtB)}${a.amtM ? ` · 재료비 ${won(a.amtM)}` : ''}`;
const refText = r => (window.refTyName ? window.refTyName({ ty: r.ty, sessIdx: r.sessIdx, ah: r.ah }) : r.ty)
    + (r.bkRefTy === 'FULL' ? ' · 교재/재료비 전액 반환' : r.bkRefTy === 'MANUAL' ? ` · 교재/재료비 반환 ${won((r.bkRefAmt || 0) + (r.bkRefAmtM || 0))}` : '');
const listDiff = (b, a, f) => {                       // 같은 내용이 여러 개일 수 있어 개수까지 센다
    const cnt = (xs, sign, m) => (xs || []).forEach(x => { const k = f(x); m.set(k, (m.get(k) || 0) + sign); });
    const m = new Map(); cnt(a, 1, m); cnt(b, -1, m);
    const add = [], del = [];
    m.forEach((n, k) => { for (let i = 0; i < Math.abs(n); i++) (n > 0 ? add : del).push(k); });
    return { add, del };
};
function describeStudentChanges(before, after) {
    const out = [];
    const key = e => `${window.uid(e.g, e.b, e.n, e.name)}|${e.q}|${e.course}`;
    const mapOf = es => new Map((es || []).map(e => [key(e), e]));
    const bE = mapOf(before.E), aE = mapOf(after.E);
    const gone = [...bE.keys()].filter(k => !aE.has(k)), born = [...aE.keys()].filter(k => !bE.has(k));
    // 같은 학생·분기에서 하나가 사라지고 하나가 생겼으면 강좌를 옮긴 것이다
    const moved = [];
    gone.slice().forEach(k => {
        const stu = k.split('|').slice(0, 2).join('|');
        const j = born.findIndex(x => x.split('|').slice(0, 2).join('|') === stu);
        if (j < 0) return;
        moved.push([bE.get(k), aE.get(born[j])]);
        gone.splice(gone.indexOf(k), 1); born.splice(j, 1);
    });
    moved.forEach(([b, a]) => out.push(`강좌 이동: ${stuName(a)} ${a.q}분기 ${b.course} → ${a.course}`));
    const history = e => [...(e.adjusts || []).map(x => '조정 ' + adjText(x)), ...(e.refunds || []).map(x => '환불 ' + refText(x))];
    const groupLine = (label, list) => {
        const byQC = new Map();
        list.forEach(e => { const k = `${e.q}분기 ${e.course}`; byQC.set(k, (byQC.get(k) || 0) + 1); });
        out.push(`${label} ${list.length}건 (${[...byQC].slice(0, 4).map(([k, n]) => `${k} ${n}명`).join(', ')}${byQC.size > 4 ? ' 등' : ''})`);
    };
    const bornE = born.map(k => aE.get(k));
    if (bornE.length > LOG_BULK) groupLine('수강 추가', bornE);
    else bornE.forEach(e => out.push(`수강 추가: ${stuName(e)} ${e.q}분기 ${e.course}`));
    const goneE = gone.map(k => bE.get(k));
    const goneWithHist = goneE.filter(e => history(e).length), goneBare = goneE.filter(e => !history(e).length);
    goneWithHist.forEach(e => out.push(`수강 삭제: ${stuName(e)} ${e.q}분기 ${e.course} — 함께 지워진 ${history(e).join(' / ')}`));
    if (goneBare.length > LOG_BULK) groupLine('수강 삭제', goneBare);
    else goneBare.forEach(e => out.push(`수강 삭제: ${stuName(e)} ${e.q}분기 ${e.course}`));
    // 한 학생이 한 분기에 여러 강좌를 들으면 지원금을 쓰는 강좌 순서(seq)를 사람이 정한다 — 순서가 바뀌었는지만 본다
    const orderOf = es => { const m = new Map(); (es || []).forEach(e => { const k = `${window.uid(e.g, e.b, e.n, e.name)}|${e.q}`; (m.get(k) || m.set(k, []).get(k)).push(e); });
        m.forEach((list, k) => m.set(k, list.slice().sort((x, y) => (x.seq || 0) - (y.seq || 0) || x.course.localeCompare(y.course)).map(x => x.course))); return m; };
    const bO = orderOf(before.E), aO = orderOf(after.E);
    aO.forEach((list, k) => {
        const old = bO.get(k);
        if (!old || list.length < 2 || old.length !== list.length || old.slice().sort().join() !== list.slice().sort().join() || old.join() === list.join()) return;
        const e = (after.E || []).find(x => `${window.uid(x.g, x.b, x.n, x.name)}|${x.q}` === k);
        out.push(`지원금 차감 강좌 순서: ${stuName(e)} ${e.q}분기 ${old.join(' → ')} ⇒ ${list.join(' → ')}`);
    });
    // 남아 있는 수강: 조정·환불·개별 공제 순서·전입 잔액
    [...aE.keys()].filter(k => bE.has(k)).concat(moved.map(([, a]) => key(a))).forEach(k => {
        const a = aE.get(k), b = bE.get(k) || moved.find(([, x]) => x === a)[0];
        const who = `${stuName(a)} ${a.q}분기 ${a.course}`;
        const ad = listDiff(b.adjusts, a.adjusts, adjText);
        ad.add.forEach(t => out.push(`조정 추가: ${who} ${t}`)); ad.del.forEach(t => out.push(`조정 삭제: ${who} ${t}`));
        const rf = listDiff(b.refunds, a.refunds, refText);
        rf.add.forEach(t => out.push(`환불 추가: ${who} ${t}`)); rf.del.forEach(t => out.push(`환불 삭제: ${who} ${t}`));
        [['overrideCho3', '초3 공제 순서', priText], ['overrideFree', '자유수강권 공제 순서', priText],
         ['transCho3Amt', '초3 지원금액 변경', v => v == null ? '(없음)' : won(v)]].forEach(([f, label, show]) => {
            if (String(b[f] ?? '') !== String(a[f] ?? '')) out.push(`${label}: ${who} ${show(b[f])} → ${show(a[f])}`);
        });
    });
    return out;
}
function describeSupportChanges(before, after) {
    const out = [];
    const key = f => window.uid(f.g, f.b, f.n, f.name);
    const bF = new Map((before.F || []).map(f => [key(f), f])), aF = new Map((after.F || []).map(f => [key(f), f]));
    const reasonOf = f => (f.reason && window.FREE_REASON_LABELS && window.FREE_REASON_LABELS[f.reason]) || '자유수강권';
    const start = f => sessName(f.startQ || 1, f.startSess);
    const end = f => f.endQ ? `${sessName(f.endQ, f.endSess)}${f.endHour != null ? ` ${f.endHour}시수` : ''}` : '(끝 없음)';
    const added = [...aF.keys()].filter(k => !bF.has(k)).map(k => aF.get(k)), removed = [...bF.keys()].filter(k => !aF.has(k)).map(k => bF.get(k));
    if (added.length > LOG_BULK) out.push(`지원 대상 추가 ${added.length}명`);
    else added.forEach(f => out.push(`지원 대상 추가: ${stuName(f)} ${reasonOf(f)} ${start(f)}부터`));
    if (removed.length > LOG_BULK) out.push(`지원 대상 삭제 ${removed.length}명`);
    else removed.forEach(f => out.push(`지원 대상 삭제: ${stuName(f)} ${reasonOf(f)} ${start(f)}부터`));
    [...aF.keys()].filter(k => bF.has(k)).forEach(k => {
        const b = bF.get(k), a = aF.get(k), who = stuName(a);
        if (reasonOf(b) !== reasonOf(a)) out.push(`지원 사유: ${who} ${reasonOf(b)} → ${reasonOf(a)}`);
        if (start(b) !== start(a)) out.push(`지원 시작: ${who} ${start(b)} → ${start(a)}`);
        if (end(b) !== end(a)) out.push(`지원 끝: ${who} ${end(b)} → ${end(a)}`);
        if ((b.layer || '') !== (a.layer || '')) out.push(`계층: ${who} ${b.layer || '(미입력)'} → ${a.layer || '(미입력)'}`);
        if (String(b.transFreeAmt ?? '') !== String(a.transFreeAmt ?? '')) out.push(`자유수강권 지원금액 변경: ${who} ${b.transFreeAmt == null ? '(없음)' : won(b.transFreeAmt)} → ${a.transFreeAmt == null ? '(없음)' : won(a.transFreeAmt)}`);
        if (JSON.stringify(b.courses || {}) !== JSON.stringify(a.courses || {})) out.push(`지원 강좌 지정 변경: ${who}`);
    });
    return out;
}
function describeSettingChanges(before, after) {
    const out = [], b = before.SysSet || {}, a = after.SysSet || {};
    const ACC = { INTEGRATED: '교재통합형', SEPARATED: '교재분리형' }, DED = { ITEM_FIRST: '항목 우선', COURSE_FIRST: '강좌 우선' };
    [['accType', '회계 유형', v => ACC[v] || v || '(없음)'], ['deductMode', '공제 방식', v => DED[v] || v || '(기본)'],
     ['cho3Priority', '초3 공제 순서', priText], ['freePriority', '자유수강권 공제 순서', priText],
     ['cho3Annual', '초3 지원금 연간 총액', won], ['cho3H1Cap', '초3 지원금 상반기 한도', won], ['freeAnnual', '자유수강권 연간 총액', won],
     ['cho3Grades', '초3 지원 대상 학년', v => (v || []).join('·') + '학년'], ['useMaterialFee', '재료비 사용', v => v ? '사용' : '안 씀'],
    ].forEach(([f, label, show]) => { if (JSON.stringify(b[f] ?? null) !== JSON.stringify(a[f] ?? null)) out.push(`설정 ${label}: ${show(b[f])} → ${show(a[f])}`); });
    const names = new Map((after.E || []).concat(before.E || []).map(e => [window.uid(e.g, e.b, e.n, e.name), stuName(e)]));
    const off = s => Object.keys(s.refundOffset || {});
    const offText = k => { const [q, id] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)]; return `${names.get(id) || id} ${q}분기`; };
    const od = listDiff(off(b), off(a), x => x);
    od.add.forEach(k => out.push(`환불 지원금 상계 지정: ${offText(k)}`)); od.del.forEach(k => out.push(`환불 지원금 상계 해제(이월): ${offText(k)}`));
    return out;
}
// 장부 전체(M·C·E·F·SysSet)를 앞뒤로 비교한 줄들. 너무 많으면 앞의 FEE_DETAIL_MAX줄만 남긴다.
window.describeLedgerChanges = function(before, after) {
    const lines = [...window.describeFeeChanges(before, after), ...describeStudentChanges(before, after),
        ...describeSupportChanges(before, after), ...describeSettingChanges(before, after)];
    return lines.length > window.FEE_DETAIL_MAX ? lines.slice(0, window.FEE_DETAIL_MAX).concat(`… 외 ${lines.length - window.FEE_DETAIL_MAX}건`) : lines;
};
// 기록이 실패해도 작업(저장)은 막지 않는다 — 기록은 덤이다
const ledgerChanges = (pre, now) => { if (pre === now) return []; try { return window.describeLedgerChanges(JSON.parse(pre), JSON.parse(now)); } catch (e) { console.error('작업 기록 비교 실패', e); return []; } };

window.commitState = function(actionCallback, customData = null, label = '') {
    const preSnapshot = snapshotState();
    const preClosed = JSON.stringify((window.SysSet || {}).closedSess || {});
    if (actionCallback) actionCallback();
    window.recomputeAll();

    // 실제로 데이터가 바뀐 경우에만 작업 이력에 쌓는다.
    // (예: 분기 탭 전환처럼 재연산만 하고 실제 변경은 없는 commitState 호출이
    //  이력을 어지럽히거나 '다시 적용' 목록을 날려 버리는 것을 방지)
    const postSnapshot = snapshotState();
    if (postSnapshot !== preSnapshot) {
        const barrier = preClosed !== JSON.stringify((window.SysSet || {}).closedSess || {});   // 마감 기록이 바뀌었으면 경계
        const detail = ledgerChanges(preSnapshot, postSnapshot);
        pushUndo(preSnapshot, label || '직전 작업', barrier, detail);
        window.undoLabel = label || '직전 작업';
        window.dirtySinceBackup = true;
        if (typeof window.logActivity === 'function') window.logActivity(label || '이름 없는 작업', detail);
        if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
    }

    refreshComputedFingerprint();

    if (typeof window.save === 'function') window.save();
    window.renderAll(customData);
};

// 이력의 한 시점(장부 JSON)으로 장부를 바꾼다. 안전장치: 마감 기록이 다른 시점이면 거부한다(경계 규칙의 이중 확인).
function restoreHistoryState(json) {
    const d = JSON.parse(json);
    if (JSON.stringify((d.SysSet || {}).closedSess || {}) !== JSON.stringify((window.SysSet || {}).closedSess || {})) {
        throw new Error('마감 기록이 다른 시점으로는 되돌릴 수 없습니다');
    }
    window.C = d.C; window.M = d.M; window.F = d.F; window.E = d.E; window.SysSet = d.SysSet;
    window.dirtySinceBackup = true; // 되돌리기도 백업 파일과 달라지는 변경이다
    window.recomputeAll();
    refreshComputedFingerprint();
    if (typeof window.save === 'function') window.save();
    window.renderAll();
}

// i번째 작업과 그 뒤의 작업을 모두 취소한다(= i번째 작업 직전 시점으로). 확인은 부르는 쪽이 받는다.
window.undoTo = function(i) {
    if (!window.canUndoTo(i)) return false;
    if (window.undoPos === window.undoHistory.length) window.undoTip = snapshotState();   // '지금'을 기억해 둬야 끝까지 다시 적용할 수 있다
    const undone = window.undoHistory.slice(i, window.undoPos).map(e => e.label);
    const pre = snapshotState();
    restoreHistoryState(window.undoHistory[i].before);
    window.undoPos = i;
    window.undoLabel = i > 0 ? window.undoHistory[i - 1].label : '';
    if (typeof window.logActivity === 'function') window.logActivity(`되돌리기: ${undone.reverse().join(', ')}`, ledgerChanges(pre, snapshotState()));
    if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
    return true;
};
// 되돌린 작업을 j번째까지 다시 적용한다.
window.redoTo = function(j) {
    if (!window.canRedoTo(j)) return false;
    const redone = window.undoHistory.slice(window.undoPos, j + 1).map(e => e.label);
    const pre = snapshotState();
    restoreHistoryState(j + 1 < window.undoHistory.length ? window.undoHistory[j + 1].before : window.undoTip);
    window.undoPos = j + 1;
    window.undoLabel = window.undoHistory[j].label;
    if (window.undoPos === window.undoHistory.length) window.undoTip = null;
    if (typeof window.logActivity === 'function') window.logActivity(`다시 적용: ${redone.join(', ')}`, ledgerChanges(pre, snapshotState()));
    if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
    return true;
};

// 직전 작업 1건 되돌리기(예전 버튼 동작 — 테스트·단축 경로용). 화면의 [되돌리기]는 작업 이력 창을 연다.
window.undoLastAction = async function() {
    const i = window.undoPos - 1;
    if (!window.canUndoTo(i)) {
        const msg = (i >= 0 && i <= window.undoBarrier())
            ? '마감·마감 해제는 되돌릴 수 없습니다. 잠금은 [청구서 발행]이 걸고, 잠긴 차수를 고치려 하면 풀지 묻습니다.'
            : '되돌릴 수 있는 작업이 없습니다.';
        if (typeof window.showToast === 'function') window.showToast(msg);
        return;
    }
    // 💡 실행 전에 "무엇을" 되돌리는지 먼저 보여주고 사용자가 직접 결정하게 한다.
    const labelText = window.undoHistory[i].label;
    const warn = typeof window.undoIssueWarning === 'function' ? window.undoIssueWarning(window.undoHistory[i].at) : '';
    if (!(await window.showConfirm(`되돌릴 작업: "${labelText}"\n\n이 작업 이전 상태로 되돌리시겠습니까?${warn}`))) return;
    window.undoTo(i);
    if (typeof window.showToast === 'function') window.showToast(`"${labelText}" 작업을 되돌렸어요.`);
};

window.updateUndoButton = function() {
    const btn = window.$('btnUndo');
    if (!btn) return;
    // 💡 disabled 속성을 쓰면 클릭 이벤트 자체가 막혀서 이력 창을 열 수 없으므로, 시각적으로만 흐리게 한다.
    let nUndo = 0; for (let i = 0; i < window.undoPos; i++) if (window.canUndoTo(i)) nUndo++;
    const nRedo = window.undoHistory.length - window.undoPos;
    btn.classList.toggle('opacity-50', nUndo + nRedo === 0);
    btn.title = (nUndo || nRedo)
        ? `작업 이력: 되돌릴 수 있는 작업 ${nUndo}개${nRedo ? `, 다시 적용할 수 있는 작업 ${nRedo}개` : ''}`
        : '작업 이력 보기 (지금 되돌릴 작업은 없습니다)';
};

// 7. 모듈별 UI 통합 재렌더링 트리거
window.renderAll = function(customData = null) {
    if (typeof window.updateSettingsBadge === 'function') window.updateSettingsBadge();
    if (typeof window.renderM === 'function') window.renderM();
    if (typeof window.renderC === 'function') window.renderC();
    if (typeof window.renderF === 'function') window.renderF();
    if (typeof window.renderE === 'function') window.renderE();
    if (typeof window.renderSetTabs === 'function') window.renderSetTabs();
    if (window.mdlConsole && window.mdlConsole._isShown && typeof window.renderConsole === 'function') window.renderConsole();
    if (window.mdlCrsSummary && window.mdlCrsSummary._isShown && typeof window.renderCourseModalBody === 'function') window.renderCourseModalBody(customData?.savedUids || []);
    if (typeof window.renderHome === 'function') window.renderHome();   // [홈] 장부 현황·백업 알림(2026-11-30)
    // 5·6스텝을 보는 중에 콘솔에서 환불·조정을 바꾸면 그 화면도 다시 그린다(2026-12-02, 사용자 신고)
    if (typeof window.isStep5Open === 'function' && window.isStep5Open() && typeof window.refreshStep5Views === 'function') window.refreshStep5Views();
};

// 8. 분기 탭 제어 시스템
// 💡 [2026-12-14] 접속하면 마지막으로 보던 분기에서 시작한다(예전엔 늘 1분기).
//    · 기억은 이 브라우저의 localStorage에 장부 칸별로 둔다(튜토리얼과 실무가 따로). 장부(SysSet)에 넣지 않는 이유:
//      분기 버튼만 눌러도 되돌리기·작업 기록·'백업 안 함' 표시가 생기고 백업 파일에까지 들어가기 때문이다.
//    · 기억이 없으면(처음 여는 브라우저 등) 수강생이 있는 마지막 분기, 그것도 없으면 1분기.
//    · 둘러보기(?tour)는 늘 1분기로 보여 주고 기억을 바꾸지 않는다.
//    · 시작 분기가 바뀐 줄 모르고 입력하지 않도록, 홈에서 스텝으로 들어갈 때 분기를 띄운다(flashQuarter).
window.lastQKey = () => 'lastQ:' + window.slotKeyFor(window.SysSet);
window.startQuarter = function() {
    if (typeof window.isTour === 'function' && window.isTour()) return 1;
    let q = 0; try { q = Number(localStorage.getItem(window.lastQKey())); } catch (e) { /* 기억을 못 읽으면 아래로 */ }
    if ([1, 2, 3, 4].includes(q)) return q;
    const qs = (window.E || []).map(e => Number(e.q)).filter(x => [1, 2, 3, 4].includes(x));
    return qs.length ? Math.max(...qs) : 1;
};
window.setQTab = function(q) {
    window.gQ = q;
    if (!(typeof window.isTour === 'function' && window.isTour())) { try { localStorage.setItem(window.lastQKey(), String(q)); } catch (e) { /* 기억 못 해도 작업은 계속 */ } }
    [1,2,3,4].forEach(i => window.$('btnQTab'+i)?.classList.remove('active'));
    window.$('btnQTab'+q)?.classList.add('active');
    ['s4_q'].forEach(id => { if(window.$(id)) window.$(id).value = String(q); });
    // 2스텝 업로드·개별 등록은 위쪽 분기에 들어간다 — 어느 분기인지 제목 옆에 보여 준다(2026-12-14)
    if (document.querySelectorAll) document.querySelectorAll('.q-now-label').forEach(el => { el.textContent = `${q}분기`; });
    window.f_eq = String(q);
    if(window.$('lblMasterTab')) window.$('lblMasterTab').innerHTML = `<i class="bi bi-building"></i> [${q}분기] 부서 마스터`;
    if(window.$('lblCourseTab')) window.$('lblCourseTab').innerHTML = `<i class="bi bi-list-check"></i> [${q}분기] 강좌 요금표`;
    window.commitState(() => { if (typeof window.regenerateC === 'function') window.regenerateC(); }, null, '분기 탭 전환');
    if (typeof window.initStep5 === 'function') window.initStep5();
};

// 💡 [2026-12-14] 분기를 쓰는 스텝에 들어갈 때 가운데에 「N분기」를 띄웠다가 위쪽 분기 버튼으로 날려 보낸다.
//    어느 분기에 입력하는지 놓치지 않게 하려는 것. 사용자 결정: 홈에서 스텝으로 들어갈 때만 띄운다 — 처음엔 스텝에 들어갈
//    때마다 띄웠는데 탭을 오갈 때마다 떠서 피로했다. 스텝끼리 오갈 때는 이미 그 분기에서 일하는 중이다.
//    · 3스텝(연간 지원금 통합 관리)은 분기를 쓰지 않아 띄우지 않는다. 홈도 마찬가지.
//    · 작업을 막지 않는다(pointer-events: none). 움직임 줄이기를 켠 컴퓨터에서는 날지 않고 잠깐 보였다 사라진다.
window.QUARTER_STEPS = ['#step1', '#step2', '#step4', '#step5', '#step6'];
window.flashQuarter = function() {
    const btn = window.$('btnQTab' + window.gQ); if (!btn || !document.body || typeof document.body.animate !== 'function') return;
    const old = window.$('qFlash'); if (old) old.remove();
    const el = document.createElement('div');
    el.id = 'qFlash'; el.className = 'q-flash'; el.textContent = `${window.gQ}분기`; el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    const hit = () => { el.remove(); btn.classList.remove('q-flash-hit'); void btn.offsetWidth; btn.classList.add('q-flash-hit'); };
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
        el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1000, fill: 'forwards' }).onfinish = hit;
        return;
    }
    const b = btn.getBoundingClientRect(), r = el.getBoundingClientRect();
    const dx = (b.left + b.width / 2) - (r.left + r.width / 2), dy = (b.top + b.height / 2) - (r.top + r.height / 2);
    el.animate([
        { opacity: 0, transform: 'translate(-50%, -50%) scale(.8)' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.15 },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.55 },
        { opacity: 0, transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.2)` },
    ], { duration: 1100, easing: 'ease-in-out', fill: 'forwards' }).onfinish = hit;
};
document.addEventListener('shown.bs.tab', ev => {
    const t = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-bs-target');
    const from = ev.relatedTarget && ev.relatedTarget.getAttribute && ev.relatedTarget.getAttribute('data-bs-target');   // 떠나온 탭
    if (ev.target && ev.target.closest && ev.target.closest('#myTab') && from === '#homePane' && window.QUARTER_STEPS.includes(t)) window.flashQuarter();
    if (ev.target && ev.target.closest && ev.target.closest('#myTab') && t) window.track('step_view', { step: t.replace('#', '') });
});

// 9. 환경설정 및 회계 유형 제어
window.tempAccType = 'INTEGRATED';

// 💡 [2026-11-30] 회계 유형은 환경설정에서 고른다(예전에는 첫 실행 웰컴 창에서만).
//    부서·강좌·수강생이 하나라도 있으면 바꿀 수 없다 — 교재비·재료비를 나누는 방식이라 금액에 영향을 준다.
//    (자유수강권 명단만 있는 상태는 금액이 없으므로 바꿔도 된다.)
window.accTypeLabel = t => t === 'SEPARATED' ? '교재분리형(수강료·교재비·재료비 3단)' : '교재통합형(수강료·교재비 2단)';
window.isAccTypeLocked = () => Object.keys(window.M || {}).length > 0 || Object.keys(window.C || {}).length > 0 || (window.E || []).length > 0;
// 회계 유형을 SysSet에 적용: 재료비 사용 여부와, 형식이 안 맞는 공제 우선순위를 기본값으로 맞춘다(웰컴 창과 같은 규칙).
window.applyAccType = function(t) {
    const is3D = t === 'SEPARATED';
    window.SysSet.accType = is3D ? 'SEPARATED' : 'INTEGRATED';
    window.SysSet.useMaterialFee = is3D;
    const ok = v => !!v && (is3D ? v.includes('M') || v === 'T' : !v.includes('M'));
    if (!ok(window.SysSet.cho3Priority)) window.SysSet.cho3Priority = is3D ? 'T,B,M' : 'T,B';
    if (!ok(window.SysSet.freePriority)) window.SysSet.freePriority = is3D ? 'T,B,M' : 'T,B';
};
// 빈 장부에 첫 부서를 만들 때 한 번 확인한다 — 이 순간부터 회계 유형을 바꿀 수 없게 되므로.
//   환경설정을 거치지 않고 1스텝으로 바로 간 사용자가 기본값(통합형)으로 모르고 시작하는 것을 막는다.
window.confirmAccTypeBeforeFirstDept = async function() {
    if (window.isAccTypeLocked() || (window.SysSet && window.SysSet.isSandbox)) return true;
    return window.showConfirm(`회계 유형 "${window.accTypeLabel(window.SysSet.accType)}"으로 장부를 시작합니다.\n\n부서를 등록한 뒤에는 회계 유형을 바꿀 수 없습니다.\n다른 유형이면 [취소]를 누르고 상단 ⚙️ 환경설정에서 먼저 바꿔 주세요.`);
};
// 환경설정 창에서 회계 유형을 바꾸면 공제 우선순위 선택지도 그 유형(2단/3단)으로 다시 그린다.
window.onSettingsAccType = function() {
    const t = document.querySelector('input[name="optAccType"]:checked')?.value || 'INTEGRATED';
    const def = t === 'SEPARATED' ? 'T,B,M' : 'T,B';
    window.renderPriorityOptions('cho3SettingGroup', 'optCho3', def, t);
    window.renderPriorityOptions('freeSettingGroup', 'optFree', def, t);
};

window.renderPriorityOptions = function(containerId, name, checkedVal, typeOverride) {
    const is3D = (typeOverride || window.SysSet.accType) === 'SEPARATED';
    const opts2D = [ { v: 'T,B', l: '수강료 ➔ 교재비' }, { v: 'B,T', l: '교재비 ➔ 수강료' }, { v: 'T', l: '<span class="text-danger">수강료 전용 (교재비 공제 불가)</span>' } ];
    const opts3D = [ { v: 'T,B,M', l: '수강료 ➔ 교재비 ➔ 재료비' }, { v: 'T,M,B', l: '수강료 ➔ 재료비 ➔ 교재비' }, { v: 'B,M,T', l: '교재비 ➔ 재료비 ➔ 수강료' }, { v: 'M,B,T', l: '재료비 ➔ 교재비 ➔ 수강료' }, { v: 'T', l: '<span class="text-danger">수강료 전용</span>' } ];
    let html = ''; const arr = is3D ? opts3D : opts2D;
    arr.forEach((opt, idx) => {
        const id = `${name}_${idx}`; const isChecked = checkedVal === opt.v ? 'checked' : '';
        html += `<div class="form-check mb-2"><input class="form-check-input" type="radio" name="${name}" value="${opt.v}" id="${id}" ${isChecked}> <label class="form-check-label fw-bold" for="${id}">${opt.l}</label></div>`;
    });
    window.$(containerId).innerHTML = html;
};

// 💡 초3 지원금 대상학년 체크박스(1~6학년). 매년 대상학년이 늘어날 수 있어 복수 선택을 허용한다.
window.renderCho3GradeOptions = function(checkedGrades) {
    const grades = checkedGrades || [3];
    let html = '';
    for (let g = 1; g <= 6; g++) {
        const isChecked = grades.includes(g) ? 'checked' : '';
        html += `<div class="form-check"><input class="form-check-input" type="checkbox" name="optCho3Grade" value="${g}" id="cho3Grade_${g}" ${isChecked}> <label class="form-check-label fw-bold" for="cho3Grade_${g}">${g}학년</label></div>`;
    }
    window.$('cho3GradeGroup').innerHTML = html;
};

window.openSettings = function() {
    const locked = window.isAccTypeLocked();
    document.querySelectorAll('input[name="optAccType"]').forEach(el => { el.checked = (el.value === (window.SysSet.accType || 'INTEGRATED')); el.disabled = locked; });
    if (window.$('accTypeLockNote')) {
        window.$('accTypeLockNote').className = `small fw-normal ms-1 ${locked ? 'text-muted' : 'text-danger'}`;
        window.$('accTypeLockNote').textContent = locked
            ? '🔒 장부에 부서·강좌가 있어 바꿀 수 없습니다(교재비·재료비 구분이 금액에 영향을 줍니다).'
            : '⚠ 부서를 등록하기 전에 정해 주세요. 부서를 등록한 뒤에는 바꿀 수 없습니다.';
    }
    const dM = window.SysSet.deductMode || 'ITEM_FIRST';
    document.querySelectorAll('input[name="optDeductMode"]').forEach(el => { el.checked = (el.value === dM); });
    window.renderPriorityOptions('cho3SettingGroup', 'optCho3', window.SysSet.cho3Priority || 'T,B');
    window.renderPriorityOptions('freeSettingGroup', 'optFree', window.SysSet.freePriority || 'T,B');
    window.renderCho3GradeOptions(window.SysSet.cho3Grades || [3]);
    window.$('optCho3Annual').value = window.SysSet.cho3Annual ?? window.BUDGET.CHO3_ANNUAL;
    window.$('optCho3H1Cap').value = window.SysSet.cho3H1Cap ?? window.BUDGET.CHO3_H1_CAP;
    window.$('optCho3H1None').checked = window.cho3H1IsNone();
    window.syncCho3H1None();
    window.$('optFreeAnnual').value = window.SysSet.freeAnnual ?? window.BUDGET.FREE_ANNUAL;
    if(window.mdlSettings) window.mdlSettings.show();
};

// 💡 [2026-12-14] 초3 상반기 한도 '한도 없음'(27학년도부터 자유수강권처럼 쓸 수 있다는 이야기가 있음).
//    새 칸을 만들지 않고 상반기 한도 = 연간 총액으로 저장한다. 엔진은 그대로이고, 상반기에 쓰고 남은 만큼만 하반기에 쓴다.
//    0은 '한도 없음'이 아니라 '상반기 지원 0원'이라 받지 않는다(saveSettings). 예전 장부·백업도 그대로 읽힌다.
window.cho3H1IsNone = () => (window.SysSet.cho3H1Cap ?? window.BUDGET.CHO3_H1_CAP) >= (window.SysSet.cho3Annual ?? window.BUDGET.CHO3_ANNUAL);
window.syncCho3H1None = function() {
    const box = window.$('optCho3H1None'), cap = window.$('optCho3H1Cap'); if (!box || !cap) return;
    if (box.checked) cap.value = window.$('optCho3Annual').value;
    cap.disabled = !!box.checked;
    const note = window.$('optCho3H1NoneNote'); if (note && note.classList) note.classList.toggle('d-none', !box.checked);
};

window.saveSettings = async function() {
    const cVal = document.querySelector('input[name="optCho3"]:checked')?.value || 'T,B';
    const fVal = document.querySelector('input[name="optFree"]:checked')?.value || 'T,B';
    const dMode = document.querySelector('input[name="optDeductMode"]:checked')?.value || 'ITEM_FIRST';

    // 💡 지원금 금액/대상학년은 매년 정책이 바뀔 수 있어 편집 가능하지만, 잘못된 값이 그대로
    //    저장되면 전체 장부가 즉시 재연산되어 파급 범위가 크므로 저장 전 검증한다.
    const cho3Annual = window.num(window.$('optCho3Annual').value);
    const cho3H1Cap = window.$('optCho3H1None') && window.$('optCho3H1None').checked ? cho3Annual : window.num(window.$('optCho3H1Cap').value);
    const freeAnnual = window.num(window.$('optFreeAnnual').value);
    const cho3Grades = Array.from(document.querySelectorAll('input[name="optCho3Grade"]:checked')).map(el => +el.value);

    if (cho3Annual <= 0 || cho3H1Cap <= 0 || freeAnnual <= 0) {
        return window.showAlert('🚨 지원금 금액은 0원보다 큰 값으로 입력해 주세요.');
    }
    if (cho3H1Cap > cho3Annual) {
        return window.showAlert('🚨 초3 지원금 상반기 한도는 연간 총액보다 클 수 없습니다.');
    }
    if (cho3Grades.length === 0) {
        return window.showAlert('🚨 초3 지원금 대상 학년을 1개 이상 선택해 주세요.');
    }

    const prevGrades = window.SysSet.cho3Grades || [3];
    const gradesChanged = cho3Grades.length !== prevGrades.length || cho3Grades.some(g => !prevGrades.includes(g));
    const budgetChanged = cho3Annual !== (window.SysSet.cho3Annual ?? window.BUDGET.CHO3_ANNUAL)
        || cho3H1Cap !== (window.SysSet.cho3H1Cap ?? window.BUDGET.CHO3_H1_CAP)
        || freeAnnual !== (window.SysSet.freeAnnual ?? window.BUDGET.FREE_ANNUAL)
        || gradesChanged;

    // 💡 마감된 차수의 확정 금액은 core-rules.md 헌법 제2조에 따라 보존되지만,
    //    아직 마감되지 않은 차수는 새 기준으로 즉시 재연산되므로 미리 안내하고 확인받는다.
    if (budgetChanged && Object.keys(window.SysSet.closedSess || {}).length > 0) {
        const proceed = await window.showConfirm(`🔒 이미 마감된 분기/차수가 있습니다.\n${closedSessSummaryText()}\n\n마감된 차수의 확정 금액은 그대로 보존되고, 아직 마감되지 않은 차수부터 새로 입력한 지원금·대상학년 기준이 적용됩니다.\n계속 저장하시겠습니까?`);
        if (!proceed) return;
    }

    // 회계 유형: 잠겨 있지 않을 때(빈 장부)만 바꾼다. 잠겨 있으면 화면 값과 무관하게 그대로 둔다(이중 안전장치).
    const accPick = document.querySelector('input[name="optAccType"]:checked')?.value;
    const accChange = !window.isAccTypeLocked() && accPick && accPick !== (window.SysSet.accType || 'INTEGRATED') ? accPick : null;

    window.commitState(() => {
        if (accChange) window.applyAccType(accChange);
        window.SysSet.cho3Priority = cVal;
        window.SysSet.freePriority = fVal;
        window.SysSet.deductMode = dMode;
        window.SysSet.cho3Annual = cho3Annual;
        window.SysSet.cho3H1Cap = cho3H1Cap;
        window.SysSet.freeAnnual = freeAnnual;
        window.SysSet.cho3Grades = cho3Grades;
    }, null, '환경설정 변경(공제 우선순위/방식/지원금 금액/대상학년)');
    if(window.mdlSettings) window.mdlSettings.hide();
    window.showAlert('✅ 환경설정이 저장되고 정산 장부가 새로운 연산 유형에 맞춰 즉시 재연산되었습니다.');
};

window.updateSettingsBadge = function() {
    const badge = window.$('currentDeductSettingBadge'); if (!badge) return;
    const cP = window.SysSet.cho3Priority || 'T,B'; const fP = window.SysSet.freePriority || 'T,B'; const dM = window.SysSet.deductMode || 'ITEM_FIRST';
    const getPName = v => v.includes('M') ? v.replace(/T/g,'수').replace(/B/g,'교').replace(/M/g,'재').replace(/,/g,'➔') : (v === 'T,B' ? '수강료 우선' : v === 'B,T' ? '교재비 우선' : '수강료 전용');
    const getMName = v => v === 'ITEM_FIRST' ? '항목 우선' : '강좌 우선';
    const tNm = window.SysSet.accType === 'SEPARATED' ? '분리형(3D)' : '통합형(2D)';
    const cho3Annual = window.SysSet.cho3Annual ?? window.BUDGET.CHO3_ANNUAL;
    const freeAnnual = window.SysSet.freeAnnual ?? window.BUDGET.FREE_ANNUAL;
    const cho3Grades = (window.SysSet.cho3Grades || [3]).slice().sort((a,b)=>a-b).join(',');
    badge.innerHTML = `유형: <strong class="text-dark">${tNm} (${getMName(dM)})</strong> | 초3: ${getPName(cP)} | 자유: ${getPName(fP)} | 초3(${cho3Grades}학년) ${window.fmt(cho3Annual)}원 · 자유 ${window.fmt(freeAnnual)}원`;
};

// 💡 2-1. 위젯 토글 함수 (최소화/최대화)
window.toggleSandboxWidget = function() {
    const body = document.getElementById('sandboxWidgetBody');
    const toggleBtn = document.querySelector('#sandboxWidget .card-header button');
    
    if (body.style.display === 'none') {
        body.style.display = 'block';
        toggleBtn.innerText = '-';
    } else {
        body.style.display = 'none';
        toggleBtn.innerText = '+';
    }
};

// 💡 2-4. 샌드박스 스텝 이동 로직은 app-tutorial.js로 이관됨

// 💡 2-2. 샌드박스 종료 및 복귀 함수 (다이렉트 분기점)
// 💡 [2026-11-30] 튜토리얼과 실무 장부는 저장 칸이 다르다(app-db.js slotKeyFor 주석).
//    튜토리얼을 끝내면 튜토리얼 칸만 지우고 실무 장부를 다시 연다 — 실무 장부는 한 번도 건드리지 않는다.
//    (예전에는 한 칸을 같이 써서, 끝낼 때 그 칸을 비우고 웰컴 창부터 다시 시작했다.)
window.exitSandboxAndReset = async function() {
    if (!(await window.showConfirm("튜토리얼을 마치고 실무 장부로 돌아갈까요?\n\n가상 데이터는 지워지고, 실무 장부는 튜토리얼을 시작하기 전 그대로입니다."))) return;
    await window.leaveSandbox();
    location.reload();
};
// 튜토리얼 칸과 '튜토리얼 중' 표시를 지운다. 메모리의 가상 데이터·되돌리기도 비워 실무 칸으로 새어 나가지 않게 한다.
window.leaveSandbox = async function() {
    window.clearUndoHistory();
    window.C = {}; window.M = {}; window.F = []; window.E = []; window.issueLog = [];
    await window.dbDelete(window.sandboxKey());
    await window.dbDelete(window.modeKey());
};

// 💡 2-3. 게이트웨이 로직 수정 (라우팅 및 위젯 호출)
// 💡 [2026-11-30] 예전 웰컴 창의 [실무 장부 만들기](REAL)는 없앴다 — 빈 장부는 홈에서 바로 시작하고 회계 유형은 환경설정.
//    지금은 튜토리얼(SANDBOX)만 이 함수로 시작한다(홈 startTutorial).
window.startGateway = async function(mode) {
    const is3D = window.tempAccType === 'SEPARATED';
    const cho3Pri = is3D ? 'T,B,M' : 'T,B';
    const freePri = is3D ? 'T,B,M' : 'T,B';

    if (mode === 'SANDBOX') {
        // SANDBOX 모드 실행 — 튜토리얼 칸으로 옮겨 간다. 실무 칸은 그대로 둔다(app-db.js slotKeyFor).
        if (typeof window.generateDummyData === 'function') {
            // 실무 장부에서 하던 작업의 되돌리기가 튜토리얼 안에서 눌리면 실무 데이터가 튜토리얼로 들어온다 — 비운다.
            window.clearUndoHistory();
            await window.dbSet(window.modeKey(), 'SANDBOX');
            window.SysSet = {
                closedSess: {},
                accType: window.tempAccType,
                useMaterialFee: is3D,
                cho3Priority: cho3Pri,
                freePriority: freePri,
                deductMode: 'ITEM_FIRST',
                cho3Annual: window.BUDGET.CHO3_ANNUAL,
                cho3H1Cap: window.BUDGET.CHO3_H1_CAP,
                freeAnnual: window.BUDGET.FREE_ANNUAL,
                cho3Grades: [3],
                isSandbox: true // 💡 샌드박스 모드 각인
            };
            
            window.generateDummyData(is3D); 
            if (typeof window.initTutorialWidget === 'function') window.initTutorialWidget();
            
            if (typeof window.save === 'function') await window.save(); 
            window.startupRoutines(); 
            
            setTimeout(() => {
                window.setQTab(2); 
                const step2Btn = document.querySelector('#myTab button[data-bs-target="#step2"]');
                if(step2Btn) step2Btn.click(); 
            }, 100);
        }
    }
};

window.isQuarterLocked = function(q) { return Object.keys(window.SysSet.closedSess || {}).some(k => k.startsWith(q + '_')); };

// ==========================================================================
// 💡 [2026-12-02] 발행 = 마감 (헌법 제5조 6항, 사용자 결정). 사람이 손으로 마감하지 않는다.
//   · N차수 교육비 청구서를 발행하면 그 분기의 1~N차수를 잠근다(lockSessionsUpTo — app-issue.js issueInvoice).
//   · 잠긴 차수를 바꾸는 작업은 "풀까요?"를 묻고, 그 차수부터 뒤 차수까지 푼다(askUnlock).
//     잠긴 차수는 늘 1차수부터 이어져 있다. 중간만 풀면 엔진이 차수 순서대로 예산을 나누는 규칙(앞 차수 확정분
//     선공제)과 어긋나기 때문이다 — 예전 체크박스의 "순서대로 마감, 역순으로 해제"와 같은 규칙.
//   · 푼 차수에서 바뀐 금액은 낸 청구서를 고치지 않고, 다음 청구서에 '이전 차수 정정분'으로 싣는다(app-issue.js).
//   잠금 자료(closedSess)의 모양은 예전 수동 마감과 같다 — 엔진은 바뀌지 않는다.
// ==========================================================================
// ⚠ [2026-12-02] 차수는 엔진·청구서와 같이 **0시수 차수도 순번에 넣어** 센다('4,0,4'는 3차수, 3차수 = sessDetails[2]).
//    예전 4스텝 마감은 0시수를 빼고 세서 '4,0,4' 강좌의 3차수 자료를 빠뜨렸고, 잠그면 그 차수가 0원으로 재생됐다
//    (퍼즈 A14가 찾음). 지금은 0시수 입력이 막혀 있어 구버전 장부에만 해당한다(실제 장부 5개에는 없음).
window.quarterSessCount = function(q) {
    let n = 0;
    Object.keys(window.C || {}).forEach(c => {
        const cq = window.C[c] && window.C[c][q]; if (!cq) return;
        const m = String(cq.mh || '4,4,4').split(',').length;
        if (m > n) n = m;
    });
    return n;
};
// 한 차수의 잠금 자료: 지금 계산(Hs)의 그 차수 몫을 학생·강좌별로 적는다(예전 4스텝 마감과 같은 값)
window.sessLockSnapshot = function(q, s) {
    const snapshot = { _isHardLocked: false };
    (window.Hs || []).filter(h => h.q === q).forEach(h => {
        const mhArr = String((window.C[h.c] && window.C[h.c][q] && window.C[h.c][q].mh) || '4,4,4').split(',');
        if (s >= mhArr.length) return;
        const d = h.sessDetails[s];
        if (!d) return;
        snapshot[`${h.id}_${h.c}`] = { selfAmt: d.finT, selfBk: d.finB, selfMt: d.finM || 0, cho3Amt: d.tc, cho3Bk: d.bc, cho3Mt: d.mc || 0, freeAmt: d.tf, freeBk: d.bf, freeMt: d.mf || 0 };
    });
    return snapshot;
};
// 1~n차수 중 아직 안 잠긴 것을 잠근다. 새로 잠근 열쇠 목록(예: ['4_0','4_1'])을 돌려준다.
window.lockSessionsUpTo = function(q, n, label) {
    const closed = (window.SysSet.closedSess = window.SysSet.closedSess || {});
    const add = [];
    for (let s = 0; s < n; s++) if (!closed[`${q}_${s}`]) add.push(s);
    if (!add.length) return [];
    window.commitState(() => {
        // 잠금 자료는 모두 '잠그기 전' 계산에서 뜬다(잠가도 금액은 그대로 재생되므로 순서와 무관)
        const snaps = add.map(s => window.sessLockSnapshot(q, s));
        add.forEach((s, i) => { window.SysSet.closedSess[`${q}_${s}`] = snaps[i]; });
    }, null, label || `${q}분기 ${add.map(s => s + 1).join('·')}차수 잠금`);
    return add.map(s => `${q}_${s}`);
};
// from차수(0부터)와 그 뒤 차수의 잠금을 푼다. 푼 열쇠 목록을 돌려준다.
window.unlockSessionsFrom = function(q, from, label) {
    const closed = (window.SysSet && window.SysSet.closedSess) || {};
    const del = Object.keys(closed).filter(k => k.startsWith(q + '_') && Number(k.split('_')[1]) >= from);
    if (!del.length) return [];
    window.commitState(() => { del.forEach(k => { delete window.SysSet.closedSess[k]; }); }, null, label || `${q}분기 ${from + 1}차수부터 잠금 풀기`);
    window.track('unlock_sessions', { quarter: String(q), count: del.length });
    return del;
};
// 잠긴 차수를 바꾸려 할 때 묻는다. 풀었거나 원래 안 잠겨 있으면 true, 그만두면 false.
//   from: 이 작업이 바꾸는 가장 앞 차수(0부터). 그 차수와 뒤 차수를 함께 푼다.
window.askUnlock = async function(q, from, what = '') {
    const closed = (window.SysSet && window.SysSet.closedSess) || {};
    const keys = Object.keys(closed).filter(k => k.startsWith(q + '_') && Number(k.split('_')[1]) >= from);
    if (!keys.length) return true;
    const ss = keys.map(k => Number(k.split('_')[1]) + 1).sort((a, b) => a - b);
    const range = ss.length > 1 ? `${ss[0]}~${ss[ss.length - 1]}차수` : `${ss[0]}차수`;
    if (keys.some(k => closed[k] && closed[k]._isHardLocked)) {
        const ans = await window.showPrompt(`🚨 경고: 강제 교정 데이터 초기화 위험\n\n${q}분기 ${range}에는 '엑셀 강제 업로드'로 고정한 데이터가 있습니다.\n풀면 보정된 금액 정보가 모두 [영구 삭제]되며, 시스템 공식으로 전면 재계산됩니다.\n\n정말 푸시려면 '재계산'이라고 입력하세요.`);
        if (ans !== '재계산') return false;
    } else {
        // 💡 [2026-12-14] 사용자가 아는 사실 하나만 묻는다: "그 청구서를 행정실에서 결재받았나?"
        //    · 결재받았어요 → 청구 기록은 그대로 두고 잠금만 푼다. 바뀐 금액은 다음 청구서의 '이전 차수 정정분'(지금 금액 − 그때 청구한 금액).
        //    · 아직 안 냈어요 → 그 청구서 발행을 시스템이 취소한다(기록·잠금이 함께 풀림). 고친 뒤 같은 차수를 다시 발행한다.
        //    예전에는 "잠금을 풀까요?"만 물어서, 아직 안 낸 청구서라면 [발행 취소]를 먼저 해야 한다는 걸 사용자가 알아야 했다.
        //    취소는 가장 최근 청구서부터만 된다 — 그 뒤에 다른 청구서가 나갔으면 이유와 할 일을 알린다.
        const recs = typeof window.invoiceRecsFor === 'function' ? window.invoiceRecsFor(q, ss) : [];
        // 💡 [2026-12-17] 풀기만 해도 청구한 금액과 달라지는 부서가 있으면 묻기 전에 보여 준다(app-issue.js previewUnlockChanges).
        //    미리보기는 덤이다 — 계산이 실패해도 잠금 풀기는 막지 않는다.
        let pv = [];
        try { if (typeof window.previewUnlockChanges === 'function') pv = window.previewUnlockChanges(q, from); } catch (e) { console.error('잠금 풀기 미리보기 실패', e); }
        const pvText = pv.length ? `⚠ 풀기만 해도 청구한 금액과 달라지는 부서가 있습니다.\n` +
            `잠겨 있는 동안 이 차수에 반영되지 않았던 변경(프로그램 계산 방식 업데이트, 지원금액 변경 등)이 풀면 반영되기 때문입니다.\n` +
            window.invoiceCorrLines(pv, { always: true }).map(l => `· ${l}\n`).join('') + '\n' : '';
        if (!recs.length) {
            // 청구 기록 없이 걸린 잠금(예전 방식으로 낸 청구서 등)
            const ok = await window.showConfirm(
                `🔒 ${q}분기 ${range}는 이미 청구해서 잠겨 있습니다${what ? `\n(하려는 작업: ${what})` : ''}.\n\n` +
                pvText + `풀고 고치면, 바뀐 금액${pv.length ? '(위 차액 포함)' : ''}은 다음 [청구서 발행] 때 "이전 차수 정정분"(고친 만큼의 차액)으로 함께 나갑니다. 그때 다시 잠깁니다.\n\n잠금을 풀까요?`);
            if (!ok) return false;
        } else {
            const names = recs.map(r => `${r.q}분기 ${r.sess ? `${r.sess}차수` : '정정'} 청구서(${window.issTimeText(r.at[0])} 발행)`).join(', ');
            const ans = await window.showChoice(
                `🔒 ${q}분기 ${range}는 청구서를 발행해서 잠겨 있습니다${what ? `\n(하려는 작업: ${what})` : ''}.\n\n` +
                pvText +
                `${names}를 행정실에서 결재받았나요?\n\n` +
                `[결재받았어요]\n낸 청구서는 그대로 두고 고칩니다. 고친 만큼의 차액${pv.length ? '(위 차액 포함)' : ''}은 다음 청구서에 "이전 차수 정정분"으로 함께 나갑니다.\n\n` +
                `[아직 안 냈어요]\n이 청구서 발행을 취소합니다. 고친 뒤 [청구서 발행]으로 다시 내세요. 그때 받은 파일은 쓰지 마세요.`,
                { ok: '결재받았어요', alt: '아직 안 냈어요' });
            if (!ans) return false;
            if (ans === 'alt') {
                const block = window.invoiceCancelBlocker(recs);
                if (block) {
                    window.showAlert(`이 청구서만 따로 취소할 수 없습니다.\n\n그 뒤에 ${block.q}분기 ${block.sess ? `${block.sess}차수` : '정정'} 청구서(${window.issTimeText(block.at[0])} 발행)가 나갔기 때문입니다. 그 청구서도 아직 내지 않았다면 5스텝 [발행 이력]에서 가장 최근 것부터 차례로 [발행 취소]한 뒤 고쳐 주세요.\n\n이미 결재받았다면 [결재받았어요]를 고르세요.`);
                    return false;
                }
                recs.slice().reverse().forEach(r => window.cancelIssueNow(r));
                const left = Object.keys((window.SysSet && window.SysSet.closedSess) || {}).filter(k => k.startsWith(q + '_') && Number(k.split('_')[1]) >= from);
                if (left.length) window.unlockSessionsFrom(q, Math.min(...left.map(k => Number(k.split('_')[1]))), `${q}분기 잠금 풀기${what ? ` (${what})` : ''}`);
                return true;
            }
        }
    }
    window.unlockSessionsFrom(q, ss[0] - 1, `${q}분기 ${range} 잠금 풀기${what ? ` (${what})` : ''}`);
    return true;
};

window.addEventListener('DOMContentLoaded', () => {
    if(window.$('mdlStuConsole') && typeof bootstrap !== 'undefined') window.mdlConsole = new bootstrap.Modal(window.$('mdlStuConsole'));
    if(window.$('mdlCourseSummary') && typeof bootstrap !== 'undefined') window.mdlCrsSummary = new bootstrap.Modal(window.$('mdlCourseSummary'));
    if(window.$('mdlFreeStart') && typeof bootstrap !== 'undefined') window.mdlFreeStart = new bootstrap.Modal(window.$('mdlFreeStart'));
    if(window.$('mdlEnrollUpload') && typeof bootstrap !== 'undefined') window.mdlUpload = new bootstrap.Modal(window.$('mdlEnrollUpload'));
    if(window.$('mdlCourseUpload') && typeof bootstrap !== 'undefined') window.mdlCourseUpload = new bootstrap.Modal(window.$('mdlCourseUpload'));
    if(window.$('mdlSettings') && typeof bootstrap !== 'undefined') window.mdlSettings = new bootstrap.Modal(window.$('mdlSettings'));
    if(window.$('mdlDialog') && typeof bootstrap !== 'undefined') window.mdlDialog = new bootstrap.Modal(window.$('mdlDialog'));
    if(window.$('appToast') && typeof bootstrap !== 'undefined') window.mdlToast = new bootstrap.Toast(window.$('appToast'), { delay: 4000 });

    const step4TabBtn = window.$('tabStep4Btn');
    if (step4TabBtn) {
        step4TabBtn.addEventListener('shown.bs.tab', () => {
            const targetMap = { 'STU': '#tStuDtl', 'CRS': '#tCrseDtl', 'STAT': '#tStat' };
            const targetId = targetMap[window.curS4Tab] || '#tStuDtl';
            const btn = document.querySelector(`#s4SubTabs button[data-bs-target="${targetId}"]`);
            if (btn) btn.click();
        });
    }
    if (typeof window.loadData === 'function') {
        window.loadData().then(hasData => {
            // 💡 [2026-11-30] 브라우저 저장소의 장부를 읽다 오류가 났으면 아무것도 저장하지 않는다.
            //    예전에는 '장부 없음'과 똑같이 웰컴 창을 띄워, 거기서 시작하면 읽지 못한 실무 장부를 빈 장부로 덮어썼다.
            if (hasData === 'ERROR') {
                window.loadFailed = true;
                if (typeof window.markSaveState === 'function') window.markSaveState(false, '장부 불러오기 실패');
                window.showAlert('❌ 이 브라우저에 저장된 장부를 읽지 못했습니다.\n\n장부를 지키기 위해 지금은 아무것도 저장하지 않습니다.\n오른쪽 위 [복구]로 최근 백업 파일을 불러와 주세요.');
                if (typeof window.renderHome === 'function') window.renderHome();
                return;
            }
            if (!hasData || (Object.keys(window.M).length === 0 && window.F.length === 0 && window.E.length === 0)) {
                // 빈 장부: 바로 시작한다. 시작 안내(회계 유형·튜토리얼)는 [홈] 탭이 보여 준다(예전 웰컴 창).
                window.startupRoutines(); if (typeof window.updateStorageUsage === 'function') window.updateStorageUsage('');
                if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
                if (typeof window.autoBackupOnOpen === 'function') window.autoBackupOnOpen();   // 백업 폴더 상태(빈 장부는 백업하지 않음)
            } else {
                window.startupRoutines(); if (typeof window.updateStorageUsage === 'function') window.updateStorageUsage(JSON.stringify({C:window.C, M:window.M, F:window.F, E:window.E, SysSet:window.SysSet}));
                // 💡 시스템이 업데이트되어 같은 데이터인데 금액이 달라졌는지 대조한다.
                //    startupRoutines가 첫 전체 재연산을 끝낸 뒤여야 하므로 여기서 부른다.
                //    금액이 달라졌을 때만 모달이 뜬다(평소에는 조용하다).
                if (typeof window.checkCalcResultChanged === 'function') window.checkCalcResultChanged();
                // 💡 [2026-12-01] 그날 처음 열면 백업 폴더에 자동 백업(app-backup.js)
                if (typeof window.autoBackupOnOpen === 'function') window.autoBackupOnOpen();
            }
            if (typeof window.welcomeOnOpen === 'function') window.welcomeOnOpen();   // 처음 온 사람의 첫 화면(app-welcome.js)
        });
    }
    const docTitle = document.querySelector('title'); if (docTitle) docTitle.innerText = `방과후 정산 시스템 (v${window.APP_VERSION})`;
    const badgeEl = window.$('versionBadge'); if (badgeEl) badgeEl.innerText = `v${window.APP_VERSION}`;
});

window.startupRoutines = function() {
    window.setQTab(window.startQuarter());
    if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
    if (typeof window.renderStaticHeaders === 'function') window.renderStaticHeaders();
    if (typeof window.updateSettingsBadge === 'function') window.updateSettingsBadge();

    // 💡 [거시적 통제] 시스템 상태에 따른 위젯 강제 노출/숨김
    const widget = document.getElementById('sandboxWidget');
    if (widget) {
        if (window.SysSet && window.SysSet.isSandbox) {
            widget.style.display = 'block'; // 샌드박스면 무조건 노출
            if (typeof window.initTutorialWidget === 'function') {
                window.initTutorialWidget(); // 새로고침 시 기본과정 1스텝으로 리셋
            }
        } else {
            widget.style.display = 'none'; // 실무 모드면 무조건 숨김(보안)
        }
    }
};

window.resetAllData = async function() {
    // 💡 [2026-11-30] 튜토리얼 중의 [초기화]는 튜토리얼 칸만 지우고 실무 장부로 돌아간다.
    //    예전에는 저장소 전체(dbClear)를 지워서, 튜토리얼 안에서 누르면 실무 장부까지 사라질 구조였다.
    if (window.SysSet && window.SysSet.isSandbox) {
        if (!(await window.showConfirm('튜토리얼의 가상 데이터를 모두 지우고 실무 장부로 돌아갑니다.\n(실무 장부는 지워지지 않습니다)'))) return;
        await window.leaveSandbox();
        return location.reload();
    }
    if(!(await window.showConfirm('🚨 경고: 모든 데이터(부서, 수강생, 정산내역 등)가 영구적으로 삭제됩니다.\n정말 초기화하시겠습니까? (백업 권장)'))) return;
    if((await window.showPrompt('데이터를 모두 지우려면 한글로 "초기화"라고 입력해 주세요.')) !== '초기화') return window.showAlert('초기화가 취소되었습니다.');
    window.C = {}; window.M = {}; window.F = []; window.E = []; window.Ld = {}; window.Hs = [];
    window.SysSet = { closedSess: {}, cho3Priority: 'T,B', freePriority: 'T,B', accType: 'INTEGRATED', deductMode: 'ITEM_FIRST', useMaterialFee: false, cho3Annual: window.BUDGET.CHO3_ANNUAL, cho3H1Cap: window.BUDGET.CHO3_H1_CAP, freeAnnual: window.BUDGET.FREE_ANNUAL, cho3Grades: [3] };
    if (typeof window.dbClear === 'function') await window.dbClear();
    localStorage.removeItem(window.KEY); try { localStorage.removeItem(window.lastQKey()); } catch (e) { /* 없어도 됨 */ }
    location.reload();
};

window.addEventListener('DOMContentLoaded', () => {
    const restoreInput = window.$('restoreFile');
    if(restoreInput) {
        restoreInput.addEventListener('change', async function() {
            const file = this.files[0]; if (!file) return;
            const inSandbox = !!(window.SysSet && window.SysSet.isSandbox);
            if (!(await window.showConfirm(inSandbox
                ? '🚨 지금은 튜토리얼 중입니다. 복구하면 튜토리얼을 마치고, 실무 장부가 선택한 백업 파일로 덮어쓰기 됩니다.\n진행하시겠습니까?'
                : '🚨 경고: 기존 장부 데이터가 모두 지워지고 선택한 백업 파일로 덮어쓰기 됩니다.\n진행하시겠습니까?'))) { this.value = ''; return; }
            try {
                const text = await window.readFileAsText(file); const d = JSON.parse(text);
                // 💡 [2026-12-01] 덮어쓰기 전의 장부를 백업 폴더에 남긴다(폴더를 정해 두었을 때만)
                if (!inSandbox && typeof window.autoBackup === 'function') {
                    if (window.backupDir && !window.backupDirReady) await window.ensureBackupPermission(true);
                    await window.autoBackup('복구전');
                }
                // 💡 [2026-12-01] 발행 기록은 이미 일어난 사실이라 복구로 사라지면 안 된다. 지금 장부에만 있는 발행
                //    기록이 있으면(더 오래된 백업으로 되돌리는 경우) 남길지 묻는다. 남기면 다음 발행이 되돌린 만큼을 정정으로 잡는다.
                const curLog = (!inSandbox && Array.isArray(window.issueLog)) ? window.issueLog : [];
                const inFile = new Set((Array.isArray(d.issueLog) ? d.issueLog : []).map(r => r.id));
                const onlyHere = curLog.filter(r => !inFile.has(r.id));
                let keepLog = false;
                if (onlyHere.length && !(d.SysSet && d.SysSet.isSandbox) && typeof window.showChoice === 'function') {
                    const last = onlyHere[onlyHere.length - 1];
                    const ans = await window.showChoice(
                        `지금 장부에는 이 백업 파일에 없는 발행 기록이 ${onlyHere.length}건 있습니다(마지막: ${last.q}분기 ${String((last.at || [])[0] || '').slice(0, 16).replace('T', ' ')}).\n\n` +
                        `[발행 기록 유지] 같은 학교 장부를 예전 시점으로 되돌리는 경우입니다. 이미 낸 서류 기록을 남겨 두면, 되돌린 만큼이 다음 [수납요구서 발행]·[환불 명단 발행] 때 변동·정정으로 나갑니다.\n\n` +
                        `[백업 파일 그대로] 다른 학교·다른 장부의 백업을 불러오는 경우입니다.`,
                        { ok: '발행 기록 유지', alt: '백업 파일 그대로' });
                    if (!ans) { this.value = ''; return; }
                    keepLog = ans === 'ok';
                }
                // 💡 부팅(loadData)과 같은 함수로 읽는다 — 여기서 필드를 따로 골라 복사하면 목록에서
                //    빠진 필드(예전엔 전입 한도)가 복구 때 조용히 사라진다(app-db.js applyLoadedData 참고).
                window.applyLoadedData(d);
                if (keepLog) window.issueLog = window.issueLog.concat(onlyHere).sort((a, b) => String((a.at || [])[0]).localeCompare(String((b.at || [])[0])));
                window.SysSet.accType = window.SysSet.accType || 'INTEGRATED';
                // 백업 파일에 계산 결과 지문이 있으면 함께 가져온다(없으면 첫 실행 때 새로 잡힌다).
                window.lastComputed = d.lastComputed || null;
                // 💡 [2026-11-30] 백업 파일이 실무 장부면 튜토리얼을 마치고 실무 칸에, 튜토리얼 백업이면 튜토리얼 칸에 넣는다.
                //    어느 칸에 저장할지는 save가 데이터 표시(isSandbox)로 정한다. 여기서는 '지금 어느 쪽' 표시만 맞춘다.
                window.clearUndoHistory();
                if (window.SysSet.isSandbox) await window.dbSet(window.modeKey(), 'SANDBOX');
                else { await window.dbDelete(window.sandboxKey()); await window.dbDelete(window.modeKey()); }
                window.loadFailed = false;   // 부팅 때 장부를 못 읽었어도 [복구]는 저장해야 한다(app-db.js save 주석)
                if (typeof window.logActivity === 'function') window.logActivity(`백업 파일로 복구: ${file.name}`);
                if (typeof window.save === 'function') await window.save();
                window.track('restore_backup', { keep_issue_log: keepLog ? 'yes' : 'no' });
                window.showAlert('✅ 백업 데이터 복구가 성공적으로 완료되었습니다.'); location.reload();
            } catch(err) { window.track('restore_failed'); window.showAlert('❌ 백업 파일이 손상되었거나 형식이 올바르지 않습니다.'); console.error(err); } finally { this.value = ''; }
        });
    }
});

// 💡 업데이트 공지 티커: updates.js(window.APP_UPDATES)를 읽어서 보여준다.
// (예전 구글시트+JSONP 방식은 셀 위치를 추정하는 방식이라 깨지기 쉬웠고, 외부 서비스 장애에도
//  영향을 받았음. fetch()로 JSON을 읽는 방식은 index.html을 더블클릭으로 직접 열었을 때
//  브라우저가 file:// 프로토콜의 fetch를 막아버려서 <script> 태그 방식을 그대로 씀.
//  기능을 배포하는 커밋 안에서 updates.js 배열에 항목을 추가하면 자동으로 반영된다.)
// 💡 활성 공지(게시 기간 안에 있는 것)를 최신순으로 돌려준다.
//    until을 명시하지 않으면 게시 시작일로부터 14일간 자동 노출 후 스스로 사라진다.
//    같은 날짜면 배열에 나중에 추가된(= 더 최근에 배포된) 항목이 먼저 오도록 원래 순서를 역순으로 tie-break.
//
//    ⚠ 2026-09-17에 화면 최상단 '흐르는 띠 배너(티커)'를 없앴다. 업데이트 소식과
//      "그래서 내 장부 금액이 어떻게 됐나"가 서로 다른 곳에 흩어져 있어서, 정작 중요한
//      금액 변동을 사용자가 놓치기 쉬웠다. 지금은 시작 모달 한 곳에서 둘을 같이 보여준다.
window.getActiveUpdates = function() {
    const DAY = 24 * 60 * 60 * 1000;
    const now = new Date();
    return (window.APP_UPDATES || [])
        .map((item, i) => ({ item, i }))
        .filter(({ item }) => {
            const start = new Date(item.date);
            if (isNaN(start)) return false;
            const end = item.until ? new Date(item.until) : new Date(start.getTime() + 14 * DAY);
            return now >= start && now <= end;
        })
        .sort((a, b) => (new Date(b.item.date) - new Date(a.item.date)) || (b.i - a.i))
        .map(({ item }) => item);
};


// ==========================================================================
// 💡 모달 겹침 순서 보정 (2026-09-17)
//
// 부트스트랩은 모든 모달에 같은 z-index(1055)를 준다. 그래서 창을 겹쳐 열면 무엇이 위로
// 오는지를 '연 순서'가 아니라 'index.html에 적힌 순서'가 결정해버린다 — 뒤에 적힌 창이
// 언제나 이긴다.
//
// 실제로 겪은 증상:
//   · 학생 콘솔 → 강좌 콘솔 : 강좌 콘솔이 위로 (우연히 맞음)
//   · 강좌 콘솔 → 학생 콘솔 : 방금 연 학생 콘솔이 뒤에 깔려 안 보임 ❌
//   (mdlStuConsole이 mdlCourseSummary보다 앞에 있어서 생기는 차이일 뿐이다)
//   · 업데이트 창 위에 이력 창을 띄웠을 때도 같은 이유로 뒤에 깔렸다.
//
// 창을 열 때마다 z-index를 한 단 올려주면 DOM 순서와 무관하게 늘 마지막에 연 창이 위로 온다.
// 개별 모달마다 손보는 대신 document 레벨에서 한 번만 걸어둔다 — 앞으로 모달을 추가해도
// 자동으로 적용된다.
// ==========================================================================
const MODAL_Z_BASE = 1055;   // 부트스트랩 .modal 기본 z-index
const MODAL_Z_STEP = 20;     // 모달과 그 backdrop(z-10) 사이에 여유를 둔다

document.addEventListener('show.bs.modal', function (ev) {
    const openCount = document.querySelectorAll('.modal.show').length;
    if (openCount === 0) return;                 // 첫 창은 기본값 그대로 둔다
    const z = MODAL_Z_BASE + openCount * MODAL_Z_STEP;
    ev.target.style.zIndex = z;
    // backdrop은 show가 시작된 뒤에 만들어지므로 다음 틱에 잡는다.
    // 이미 처리한 것과 구분하려고 표시를 남긴다(새로 생긴 것만 올려야 한다).
    setTimeout(() => {
        const fresh = document.querySelectorAll('.modal-backdrop:not([data-stacked])');
        const last = fresh[fresh.length - 1];
        if (last) { last.setAttribute('data-stacked', '1'); last.style.zIndex = z - 10; }
    }, 0);
});

document.addEventListener('hidden.bs.modal', function (ev) {
    ev.target.style.zIndex = '';
    // ⚠ 부트스트랩은 창 하나가 닫히면 body에서 modal-open을 떼어버린다. 아래에 아직 열려
    //   있는 창이 남아 있으면 그 창의 스크롤이 먹통이 되므로 다시 붙여준다.
    if (document.querySelectorAll('.modal.show').length > 0) document.body.classList.add('modal-open');
});
