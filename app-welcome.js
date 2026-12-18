/* ==========================================================================
   파일닉네임: app-welcome.js
   기능설명: 처음 온 사람의 첫 화면과 '시스템 둘러보기' (2026-12-10).
     · 첫 화면은 장부가 비어 있고 이 브라우저에서 처음일 때 한 번만 나온다.
       그 뒤에는 홈 도움말의 [시스템 한눈에 둘러보기]로 언제든 다시 연다.
       선택지는 [시스템 둘러보기]와 [홈으로 가기] 둘뿐이다(복구·회계 유형은 홈에서 — 사용자 결정).
     · 둘러보기는 축소판을 따로 그리지 않고 **진짜 앱 화면**을 학생 200명짜리 예시 학교로 연다(사용자 결정).
       화면 아래 안내 막대를 따라가며, 어느 화면에서든 실제로 눌러 볼 수 있다. 앱이 바뀌면 둘러보기도 따라 바뀐다.
   ⚠ 실무 장부 보호: 둘러보기는 주소에 ?tour를 붙여 앱을 새로 여는 것이고, 그때 저장소 함수(dbGet·dbSet…)를
     메모리로 바꿔 끼운다(installTourStorage). 그래서 무엇을 눌러도 이 브라우저의 장부에 닿지 않고, 닫으면 사라진다.
   ========================================================================== */
'use strict';

const WELCOME_SEEN_KEY = 'bgh_welcome_seen';
window.isTour = () => /^\?tour\b/.test((window.location && window.location.search) || '');

// 저장소를 못 쓰는 브라우저(시크릿 모드 등)에서도 앱이 멈추지 않게 한다
window.markWelcomeSeen = function() { try { localStorage.setItem(WELCOME_SEEN_KEY, '1'); } catch (e) { /* 다음에 한 번 더 보일 뿐이다 */ } };
window.shouldShowWelcome = function() {
    if (window.loadFailed || (window.SysSet && window.SysSet.isSandbox) || !window.isLedgerEmpty()) return false;
    try { return !localStorage.getItem(WELCOME_SEEN_KEY); } catch (e) { return false; }
};
// 앱을 연 직후 한 번 부른다. 장부가 있으면 이미 쓰던 사람이므로, 나중에 초기화해도 첫 화면을 다시 보이지 않는다.
window.welcomeOnOpen = function() {
    if (window.isTour()) return window.beginTour();
    if (window.shouldShowWelcome()) window.showWelcome();
    else if (!window.loadFailed && !window.isLedgerEmpty()) window.markWelcomeSeen();
};

// ── 예시 학교 (학생 200명, 부서 6개 × 2반) ─────────────────────────────────
const WELCOME_DEPTS = [
    ['로봇과학', 35000, 1000, 40000], ['생명과학', 38000, 1000, 45000], ['컴퓨터교실', 30000, 1000, 15000],
    ['창의미술', 40000, 2000, 35000], ['바둑교실', 32000, 1000, 20000], ['가상마술', 35000, 1000, 25000],
];
// 환불 세 가지를 보여 줄 학생(명단의 몇 번째인지로 고정). 돌려줄 돈이 학부모·초3·자유수강권으로 하나씩 간다.
window.WELCOME_REFUNDS = [
    { i: 4, name: '김하늘', dept: '바둑교실', free: false, type: '개시전', story: '수업을 시작하기 전에 취소했습니다.',
        rule: '학부모가 낸 돈을 <strong>모두 학부모에게</strong> 돌려주도록 계산합니다.', me: '교재비를 돌려줄지는 직접 고릅니다.',
        r: { ty: 'BEFORE', sessIdx: 0, ah: 0, bkRefTy: 'FULL' } },
    { i: 2, name: '이서준', dept: '로봇과학', free: false, type: '일할계산', story: '2차수에 아파서 4시수 중 2시수를 빠졌습니다.',
        rule: '빠진 만큼 환불합니다. 초3 지원금으로 낸 돈이라 학부모에게 가지 않고, <strong>초3 지원금 잔액</strong>으로 돌아가 다음 분기에 쓸 수 있습니다.',
        r: { ty: 'DISEASE', sessIdx: 1, ah: 2, bkRefTy: 'NONE' } },
    { i: 1, name: '박도윤', dept: '생명과학', free: true, type: '포기', story: '2차수 4시수 중 2시수를 듣고 그만뒀습니다.',
        rule: '2차수는 절반, 듣지 않은 3차수는 모두 환불합니다(한 차수를 절반 넘게 들었으면 그 차수는 환불이 없습니다). 이 돈은 <strong>자유수강권 잔액</strong>으로 돌아갑니다.',
        r: { ty: 'STUDENT', sessIdx: 1, ah: 2, bkRefTy: 'NONE' } },
];
window.welcomeSchool = function() {
    const C = {}, M = {}, E = [], F = [];
    WELCOME_DEPTS.forEach(([dept, inst, mgmt, book]) => {
        M[dept] = { 1: { cnt: 2, inst_m: inst, mgmt_m: mgmt, b: book, m: 0, unit: 1, mh: '4,4,4' } };
        ['A', 'B'].forEach(x => { C[`${dept}(${x})`] = { 1: { t: (inst + mgmt) * 3, b: book, m: 0, mh: '4,4,4', instTot: inst * 3, mgmtTot: mgmt * 3, unit: 1, _isAuto: true, isActive: true } }; });
    });
    const names = Object.keys(C), L = '김이박최정강조윤장임한오서신권황안송전홍', A = '지서준하민도예현다우연은시주태유승나채수', B = '훈윤우은준호연민서빈아현진율원혁성환제솔';
    // 진짜 학교처럼 고르게 섞는다. 열 때마다 달라지지 않도록 씨앗을 고정한 난수를 쓴다.
    let seed = 20261210;
    const rnd = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 4294967296 * n); };
    const used = new Set(window.WELCOME_REFUNDS.map(x => x.name));   // 이름은 겹치지 않게
    const newName = () => { let nm; do nm = L[rnd(20)] + A[rnd(20)] + B[rnd(20)]; while (used.has(nm)); used.add(nm); return nm; };
    for (let i = 0; i < 200; i++) {
        const fix = window.WELCOME_REFUNDS.find(x => x.i === i);
        const stu = { g: i % 6 + 1, b: Math.floor(i / 6) % 4 + 1, n: Math.floor(i / 24) + 1, name: fix ? fix.name : newName() };
        const isFree = fix ? fix.free : rnd(100) < 12;
        if (isFree) F.push({ ...stu, startQ: 1, startSess: 0, courses: {} });
        const cnt = fix ? 1 : 1 + rnd(3), from = rnd(names.length);
        for (let k = 0; k < cnt; k++) E.push({ q: 1, ...stu, course: fix ? `${fix.dept}(A)` : names[(from + k * 5) % names.length], refunds: [], adjusts: [], seq: k });
    }
    return { C, M, E, F, issueLog: [],
        SysSet: { closedSess: {}, accType: 'INTEGRATED', useMaterialFee: false, cho3Priority: 'T,B', freePriority: 'T,B', deductMode: 'ITEM_FIRST',
            cho3Annual: window.BUDGET.CHO3_ANNUAL, cho3H1Cap: window.BUDGET.CHO3_H1_CAP, freeAnnual: window.BUDGET.FREE_ANNUAL, cho3Grades: [3], isSandbox: true } };
};
// 하는 일은 다섯 단계 — 사람이 할 일과 시스템이 하는 일을 나눠 보여 준다(사용자 제안 2026-12-10).
// 첫 화면의 표와 둘러보기 안내 막대가 함께 쓴다. 단계 이름은 앱 위쪽 탭(1~5스텝)과 같은 차례다.
window.WELCOME_PHASES = [
    ['부서·강좌', '강사료·수용비·교재비를 넣습니다', '강좌별 분기 요금표를 만듭니다'],
    ['수강생·요금', '엑셀 명단을 올리고, 요금이 다른 학생은 수납요구서를 내기 전에 조정합니다', '잘못된 줄을 찾아 알려 줍니다'],
    ['지원 대상', '자유수강권 대상을 올립니다', '초3 지원금은 학년을 보고 적용합니다'],
    ['정산·환불', '환불이 생기면 사유를 고릅니다', '지원금을 나누고 환불액을 계산합니다'],
    ['서류', '발행을 눌러 행정실에 냅니다', '바뀐 학생·새 환불만 골라 서류를 만듭니다'],
];

// ── 첫 화면 ─────────────────────────────────────────────────────────────
window.showWelcome = function() {
    const pane = window.$('welcomePane'), main = window.$('mainContainer');
    if (!pane || !main) return;
    window.$('welcomeBody').innerHTML = '<h4 class="fw-bold mb-1">방과후 정산, 서류까지 한 번에</h4><p class="text-muted mb-3">내가 할 일은 다섯 가지입니다. 계산과 서류 만들기는 시스템이 합니다.</p>'
        + '<div class="table-responsive"><table class="table mb-0"><thead><tr><th>단계</th><th class="text-primary"><i class="bi bi-person-fill"></i> 내가 할 일</th><th class="text-success"><i class="bi bi-cpu"></i> 시스템이 하는 일</th></tr></thead><tbody>'
        + window.WELCOME_PHASES.map(([t, me, sys], i) => `<tr><td class="fw-bold text-nowrap">${i + 1}. ${t}</td><td>${me}</td><td class="text-muted">${sys}</td></tr>`).join('')
        + '</tbody></table></div>'
        + '<div class="d-flex flex-wrap gap-2 mt-4"><button class="btn btn-primary btn-lg fw-bold" onclick="startTour()">시스템 둘러보기 <i class="bi bi-arrow-right"></i></button>'
        + '<button class="btn btn-lg btn-outline-secondary" onclick="leaveWelcome()"><i class="bi bi-house-door"></i> 홈으로 가기</button></div>'
        + '<div class="small text-muted mt-3">학생 200명의 예시 데이터로 실제 화면을 차례로 보여 드립니다. 직접 넣을 것은 없고, 우리 학교 장부는 바뀌지 않습니다.</div>';
    pane.style.display = '';
    main.style.display = 'none';
};
window.leaveWelcome = function() {
    window.markWelcomeSeen();
    window.$('welcomePane').style.display = 'none';
    window.$('mainContainer').style.display = '';
    const btn = window.$('tabHomeBtn'); if (btn) btn.click();
    window.renderHome();
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
};

// ── 시스템 둘러보기 ────────────────────────────────────────────────────
// 같은 앱을 주소 뒤에 ?tour를 붙여 다시 연다. 이때는 저장소 함수를 메모리로 바꿔 끼우므로 실무 장부에 닿을 길이 없다.
window.startTour = function() {
    window.track('tour_start');
    window.markWelcomeSeen();
    window.leavingForTour = true;              // 장부는 이미 저장돼 있다 — '백업하셨나요?'로 붙잡지 않는다(app-db.js)
    location.href = location.pathname + '?tour';
};
window.leaveTour = function() { location.href = location.pathname; };

const tourTabs = (...sels) => sels.forEach(s => { const b = document.querySelector(s); if (b) b.click(); });
const tourSub = id => `[data-bs-target="${id}"]`;
const tourRefundStep = k => {
    const x = window.WELCOME_REFUNDS[k];
    return { console: true, modal: 'mdlStuConsole', phase: 4, title: `환불 ${k + 1}/3 — ${x.type}`,
        me: () => `${x.name} 학생이 ${x.story} ${x.me || ''} ` + (((tourEnroll(k) || {}).refunds || []).length
            ? '<strong><i class="bi bi-check-circle-fill text-warning"></i> 환불이 들어갔습니다.</strong> [다음]을 눌러 주세요.'
            : '오른쪽 <strong>환불 처리</strong> 영역에 설정해 두었으니 빨간 <strong>[환불 승인]</strong>을 눌러 보세요.'),
        sys: x.rule,
        enter: () => { tourTabs(tourSub('#step4'), tourSub('#tStuDtl')); window.tourOpenRefund(k); }, leave: () => window.tourApplyRefund(k) };
};
// 요금이 남과 다른 학생 — 세팅 때 늘 하는 일이라 명단 바로 다음에 보여 준다(사용자 지적 2026-12-11)
const TOUR_ADJ = { course: '로봇과학(A)', title: '교재 있음', amtT: 0, amtB: -40000, amtM: 0 };
window.TOUR_STEPS = [
    { title: '강좌 요금 넣기', phase: 1, me: '부서마다 한 달 강사료·수용비와 교재비를 적습니다. 엑셀로 한꺼번에 올려도 됩니다. (보이는 화면에는 예시 데이터를 넣어 두었습니다)', sys: '적은 금액으로 아래 <strong>강좌 요금표</strong>를 만듭니다.', enter: () => tourTabs(tourSub('#step1')) },
    { title: '수강생 명단 올리기', phase: 2, me: '분기마다 명단을 엑셀 양식에 붙여 넣어 올립니다. (보이는 화면에는 예시 데이터 200명을 넣어 두었습니다)', sys: '잘못된 줄이 있으면 어디가 왜 잘못됐는지 알려 줍니다.', enter: () => tourTabs(tourSub('#step2')) },
    { title: '강좌 요금 조정하기', modal: 'mdlCourseSummary', phase: 2,
        me: () => { const e = tourAdjEnroll(); return '요금이 다른 학생은 <strong>강좌 이름을 눌러</strong> 조정합니다. '
            + (!e ? '' : e.adjusts.length ? '<strong><i class="bi bi-check-circle-fill text-warning"></i> 조정이 들어갔습니다.</strong> [다음]을 눌러 주세요.'
                : `${e.name} 학생은 교재가 있어 교재비를 뺍니다. 노란 칸에 적어 두었으니 <strong>[저장]</strong>을 눌러 보세요.`); },
        sys: '그 학생의 요금만 바꾸고, 지원금과 학부모 부담을 다시 계산합니다.',
        enter: () => { tourTabs(tourSub('#step2')); window.tourOpenAdjust(); }, leave: () => window.tourApplyAdjust() },
    { title: '지원 대상 올리기', phase: 3, me: '자유수강권 대상 학생을 올립니다. (보이는 화면에는 예시 데이터를 넣어 두었습니다)', sys: '초3 지원금은 <strong>학년을 보고 저절로</strong> 적용합니다.', enter: () => tourTabs(tourSub('#step3')) },
    { title: '정산 결과 확인', phase: 4, me: '자료 입력은 끝났습니다. 금액이 맞는지 살펴봅니다. <strong>학생별, 강좌별, 분기별</strong>로 조회할 수 있습니다.', sys: '학생마다 <strong>수강료와 교재비</strong>를 초3 지원금, 자유수강권, 학부모 부담으로 나눕니다.', enter: () => tourTabs(tourSub('#step4'), tourSub('#tStuDtl')) },
    tourRefundStep(0), tourRefundStep(1), tourRefundStep(2),
    { title: '서류 1 — 교육비 청구서', phase: 5, me: '<strong>차수마다</strong> 발행해 행정실에 냅니다. (지금 화면은 분기 합계입니다)', sys: '강사와 업체에 줄 <strong>수강료</strong>를 환불까지 반영해 계산합니다. 교재비는 들어가지 않습니다.', enter: () => tourTabs('#tabStep5Btn', tourSub('#v-inv')), view: '#v-inv .table-responsive' },
    { title: '서류 2 — 수납요구서', phase: 5, me: '분기마다 발행해 행정실에 냅니다.', sys: '학부모에게 받을 돈을 강좌와 항목(수강료·교재비)마다 나눕니다. 환불도 반영합니다.', enter: () => tourTabs('#tabStep5Btn', tourSub('#v-edu')), view: '#v-edu' },
    { title: '서류 3 — 환불 이력서', phase: 5, me: '수납요구서와 함께 냅니다. <strong>학부모에게 돌려줄 돈은 [자부담분]</strong>입니다.', sys: '환불한 돈이 초3 지원금, 자유수강권, 학부모 부담 중 어디서 나온 것인지 나눕니다.', enter: () => tourTabs('#tabStep5Btn', tourSub('#v-ref')) },
    { title: '엑셀 파일로 받기', phase: 5, me: '오른쪽 위 <strong>[수납요구서 발행]</strong>과 <strong>[1차수 청구서 발행]</strong>을 눌러 보세요. 환불이 있으면 <strong>[환불 명단 발행]</strong>도요.', sys: '엑셀 파일을 만듭니다. 수납요구서를 낸 뒤 추가·취소·금액 변경이 생기면 수강 변동 명단을, 환불은 아직 안 낸 것만 모아 환불 명단을 만듭니다.', enter: () => tourTabs('#tabStep5Btn', tourSub('#v-iss')), spot: '#btnIssueEnroll' },
    { title: '명단과 보고서', phase: 5, me: '필요한 것을 왼쪽에서 골라 받습니다.', sys: '수강 현황, 증빙 명단, 출석부, 보고서를 만듭니다.', enter: () => tourTabs('#tabStep6Btn', tourSub('#v-enr')) },
    { title: '이제 우리 학교로 시작해 보세요', text: '홈으로 가서 <strong>[1. 부서·강좌 설정]</strong>부터 우리 학교 것을 넣으면 됩니다.', enter: () => tourTabs(tourSub('#step4'), tourSub('#tStuDtl')) },
];

const tourEnroll = k => {
    const x = window.WELCOME_REFUNDS[k];
    return window.E.find(e => e.name === x.name && e.course === `${x.dept}(A)`);
};
// 조정해 볼 학생: 그 강좌 표에서 맨 위(학적순)의 일반 학생 — 지원금을 받지 않아야 조정한 만큼 학부모 부담이 바뀌어 보인다
const tourAdjEnroll = () => window.E.filter(e => e.course === TOUR_ADJ.course && e.q === 1 && !window.isCho3Grade(e.g) && !window.WELCOME_REFUNDS.some(x => x.name === e.name)
    && !window.F.some(f => window.uid(f.g, f.b, f.n, f.name) === window.uid(e.g, e.b, e.n, e.name))).sort((a, b) => a.g - b.g || a.b - b.b || a.n - b.n)[0];
window.tourOpenAdjust = function() {
    window.openCourseSummary(TOUR_ADJ.course, 1);
    const e = tourAdjEnroll();
    if (!e || e.adjusts.length) return;
    const id = window.uid(e.g, e.b, e.n, e.name);
    const set = (k, v) => { const el = window.$(k + id); if (el) el.value = String(v); return el; };
    set('inl_memo_', TOUR_ADJ.title);
    const el = set('inl_b_', TOUR_ADJ.amtB);
    if (el && el.scrollIntoView) setTimeout(() => el.scrollIntoView({ block: 'center' }), 500);   // 창이 다 열린 다음에
};
// [저장]을 누르지 않고 [다음]으로 가면 대신 넣는다
window.tourApplyAdjust = function() {
    const e = tourAdjEnroll();
    if (!e || e.adjusts.length || window.isQuarterLocked(1)) return;
    const { title, amtT, amtB, amtM } = TOUR_ADJ;
    window.commitState(() => { e.adjusts.push({ title, amtT, amtB, amtM }); }, null, `${e.course} 개별 조정 저장`);
};
// 환불할 학생의 콘솔을 열고 환불 칸을 채워 둔다(아직 환불하지 않았을 때만)
window.tourOpenRefund = function(k) {
    const e = tourEnroll(k), r = window.WELCOME_REFUNDS[k].r;
    if (!e) return;                                 // 둘러보다 지웠으면 넘어간다
    window.openStuConsole(window.uid(e.g, e.b, e.n, e.name));
    if (e.refunds.length) return;
    setTimeout(() => {                              // 콘솔이 입력칸을 다 그린 다음에(renderConsole의 setTimeout 0 뒤)
        const set = (id, v) => { const el = window.$(id); if (el) el.value = String(v); };
        set('c_ref_ty', r.ty); set('c_ref_idx', r.sessIdx);
        if (typeof window.updateConsoleRefHours === 'function') window.updateConsoleRefHours();
        set('c_ref_ah', r.ah); set('c_ref_bk_ty', r.bkRefTy);
        if (typeof window.toggleRefInputs === 'function') window.toggleRefInputs();
        window.previewConsoleRef();
    }, 50);
};
// [환불 승인]을 누르지 않고 [다음]으로 가면 대신 넣는다 — 뒤의 서류 단계에 환불이 보여야 한다
window.tourApplyRefund = function(k) {
    const e = tourEnroll(k), x = window.WELCOME_REFUNDS[k], r = x.r;
    if (!e || e.refunds.length || window.isQuarterLocked(1)) return;
    const tyNm = r.ty === 'BEFORE' ? '개시전(전액)' : `${r.sessIdx + 1}차 ${r.ty === 'DISEASE' ? '일할계산' : '포기'}(${r.ah}시수)`;
    window.commitState(() => {
        window.captureEnrollmentBaseline(e);
        e.refunds.push({ ...r, reqBk: false, bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0, tyNm });
        window.updateFrozenSplit(e);
    }, null, `[${e.name}] ${e.course} 환불 등록(${tyNm}, 이월)`);
};

let tourNow = 0;
window.tourGo = function(n) {
    const steps = window.TOUR_STEPS;
    n = Math.max(0, Math.min(steps.length - 1, n));
    for (let i = tourNow; i < n; i++) if (steps[i].leave) steps[i].leave();
    tourNow = n;
    // 열어 본 창은 닫고 1분기 화면으로 맞춘다. 이 단계에서 쓰는 창은 닫지 않는다 — 닫히는 중에는 다시 열리지 않는다.
    document.querySelectorAll('.modal.show').forEach(m => { if (m.id !== steps[n].modal && typeof bootstrap !== 'undefined') bootstrap.Modal.getOrCreateInstance(m).hide(); });
    if (window.gQ !== 1) window.setQTab(1);
    const s = steps[n];
    s.enter();
    window.renderTourBar();
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
    if (s.view) setTimeout(() => { const t = document.querySelector(s.view); if (t && tourNow === n) t.scrollIntoView({ block: 'start' }); }, 400);
    if (s.spot) setTimeout(() => window.spotlightElement(s.spot), 400);
};
window.tourNext = function() { window.tourGo(tourNow + 1); };
window.tourPrev = function() { window.tourGo(tourNow - 1); };
window.renderTourBar = function() {
    const bar = window.$('tourBar'); if (!bar) return;
    const steps = window.TOUR_STEPS, s = steps[tourNow], last = tourNow === steps.length - 1;
    bar.style.display = '';
    const val = v => (typeof v === 'function' ? v() : v);
    const phases = window.WELCOME_PHASES.map(([t], i) => {
        const on = s.phase === i + 1;
        return `<span class="${on ? 'badge bg-warning text-dark' : 'small opacity-50'}"${on ? ' aria-current="step"' : ''}>${i + 1}. ${t}</span>`;
    }).join('<i class="bi bi-chevron-right small opacity-50" aria-hidden="true"></i>');
    const line = (icon, t, v) => `<div class="tour-line"><span class="tour-who"><i class="bi ${icon}"></i> ${t}</span><span>${val(v)}</span></div>`;
    bar.innerHTML = `<div class="d-flex align-items-center gap-3"><div class="flex-grow-1" aria-live="polite">
            <div class="d-flex flex-wrap align-items-center gap-2"><span class="small fw-bold">시스템 둘러보기</span> ${phases}<span class="small opacity-75 ms-2">${tourNow + 1} / ${steps.length}</span></div>
            <strong class="fs-5">${s.title}</strong>
            ${s.me ? line('bi-person-fill', '내가 할 일', s.me) + line('bi-cpu', '시스템이 하는 일', s.sys) : `<div>${val(s.text)}</div>`}</div>
        <div class="d-flex gap-2 flex-shrink-0 justify-content-end tour-btns">
            ${last ? '' : '<button class="btn btn-sm btn-outline-light" onclick="leaveTour()"><i class="bi bi-house-door"></i> 홈으로 가기</button>'}
            ${tourNow ? '<button class="btn btn-outline-light" onclick="tourPrev()"><i class="bi bi-arrow-left"></i> 이전</button>' : ''}
            ${last ? '<button class="btn btn-warning fw-bold" onclick="leaveTour()"><i class="bi bi-house-door"></i> 홈으로 가기</button>'
                   : '<button class="btn btn-warning fw-bold" onclick="tourNext()">다음 <i class="bi bi-arrow-right"></i></button>'}
        </div></div>`;
};

// 저장소를 메모리로 바꿔 끼운다. 앱이 장부를 읽기 전(이 파일이 실행될 때) 딱 한 번 부른다.
window.installTourStorage = function() {
    const mem = new Map();
    window.dbGet = async k => mem.get(k);
    window.dbSet = async (k, v) => { mem.set(k, v); };
    window.dbDelete = async k => { mem.delete(k); };
    window.dbClear = async () => { mem.clear(); };
    window.KEY = 'bgh_tour';                          // 혹시 저장소에 닿더라도 실무 장부 칸(KEY)과 이름부터 다르다
    mem.set(window.modeKey(), 'SANDBOX');             // 튜토리얼과 같은 '가상 데이터' 표시를 쓴다(백업 재촉 등이 꺼진다)
    mem.set(window.sandboxKey(), JSON.stringify(window.welcomeSchool()));
    window.exitSandboxAndReset = async () => window.leaveTour();
    window.resetAllData = async () => window.leaveTour();
    window.initTutorialWidget = () => {};
    // 받은 파일이 실제 서류와 섞이지 않게 이름과 제목에 '예시'를 붙인다
    const saveAs = window.saveAs; if (saveAs) window.saveAs = (b, name) => saveAs(b, '예시_' + name);
    if (window.XLSX && window.XLSX.writeFile) { const wf = window.XLSX.writeFile; window.XLSX.writeFile = (wb, name, ...a) => wf(wb, '예시_' + name, ...a); }
    const dl = window.XL && window.XL.download;
    if (dl) window.XL.download = (m, name) => dl({ ...m, sheets: m.sheets.map(sh => (sh.plain ? sh : { ...sh, sub: '예시 데이터 · ' + (sh.sub || '') })) }, name);
};
// 앱이 예시 학교를 다 연 뒤(welcomeOnOpen) 안내 막대를 띄운다
window.beginTour = function() {
    document.body.classList.add('tour');
    const bar = document.createElement('div');
    bar.id = 'tourBar'; bar.className = 'no-print';
    document.body.appendChild(bar);
    // 둘러보는 중 환불을 넣거나 지우면 안내 문구도 바로 바뀐다
    const render = window.renderAll;
    window.renderAll = (...a) => { const v = render(...a); window.renderTourBar(); return v; };
    window.tourGo(0);
};
if (window.isTour()) window.installTourStorage();
