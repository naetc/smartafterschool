/* ==========================================================================
   [홈] 작업 현황 = 사용자가 한 일 체크리스트 (2026-12-09 개편, 처음 만든 날 2026-12-07)

   스텝마다 '업무 행위'를 두고, 시스템이 장부만 보고 판단할 수 있는 것만 상태를 붙인다.
     1 부서/강좌     : 강좌 개설 · 수강료 입력(0원 강좌는 확인필요 — 일부러 0원으로 두는 일은 없다, 사용자 확인)
     2 수강생        : 수강 명단 등록 · 강좌 배정(미배정) · 수강생 없는 강좌 · 연락처·귀가방법(선택 항목 — 상태 없이 수만) · 동명이인(뱃지)
     3 자유수강권·초3 : 명단 등록(0명도 정상) · 명단 맞추기(학적·이름 어긋남만 — 이번 분기에 수강 안 하는 대상은 정상) · 중복 등록 · 초3(수만)
     4 정산·환불     : 지원금 한도 · 환불(아직 입력 안 한 게 있는지는 시스템이 모른다 → 수만). 요금 조정 수는 2스텝(2026-12-15)
     5 서류 발행     : 수납요구서(발행/미발행/변동있음) · 환불 명단(환불이 있을 때) · 청구서 발행(차수) · 청구서 정정분(있을 때)
   판단할 수 없는 것(이월을 '고른' 것인지, 6스텝 출력)은 넣지 않는다 — 영영 안 지워지는 경고는 거짓 경보다.

   ⚠ 발행 기록은 앱의 진짜 함수([기존에 낸 서류 등록] recordCurrentAsIssued)로 만들고, 엔진도 진짜로 돌린다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const FEE = { t: 120000, b: 0, m: 0, mh: '4,4,4', instTot: 120000, mgmtTot: 0 };
function world() {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-home.js']);
    w.save = () => {}; w.logActivity = () => {}; w.showAlert = () => {}; w.showToast = () => {};
    w.showConfirm = async () => true; w.showChoice = async () => 'ok';
    w.XL.download = () => Promise.resolve();
    w.__realRenderIssueStatus = w.renderIssueStatus;
    w.renderIssueStatus = () => {}; w.renderIssueLog = () => {};   // 5스텝 화면 다시 그리기(하네스 DOM에 dataset이 없다) — 기록은 진짜 함수가 남긴다
    w.val = () => '';
    // 실제 앱처럼 1~4분기 설정이 다 있다(부서 등록이 4개 분기를 함께 만든다) — 4분기에만 있으면 '신규 개설'로 보인다
    const all = () => ({ 1: { ...FEE }, 2: { ...FEE }, 3: { ...FEE }, 4: { ...FEE } });
    w.C = { '바둑': all(), '미술': all(), '축구': { 3: { ...FEE } } };   // 축구는 3분기만 운영
    w.E = [];
    w.F = [];
    w.gQ = 4;
    return w;
}
const enroll = (name, course, g = 5, n = 1) => ({ q: 4, g, b: 1, n, name, course, refunds: [], adjusts: [] });
const step = (w, n) => { w.commitState(() => {}); return w.homeStepStatus(4).find(s => s.step === n); };
// 업무 행위 하나: { state, text, items: ['이름: 표시 · 표시'] }
const actOf = (s, key) => { const a = s.acts.find(x => x.key === key); return a && { state: a.state, text: a.text, items: Array.from(a.items, it => `${it.name}: ${Array.from(it.tags, t => t.t).join(' · ')}`) }; };
const keys = s => Array.from(s.acts, a => a.key);

test('[작업 현황] 1스텝: 강좌 개설, 수강료 0원 강좌는 확인필요', () => {
    const w = world();
    w.C['코딩'] = { 4: { ...FEE, isActive: false } };
    let s = step(w, 1);
    assert.equal(s.badge, '완료');
    assert.deepEqual(actOf(s, 'open'), { state: 'done', text: '2개 (폐강 1개)', items: [] }, '3분기만 운영하는 축구는 세지 않는다');
    assert.equal(actOf(s, 'fee').state, 'done');
    w.C['미술'][4].t = 0;
    s = step(w, 1);
    assert.equal(s.badge, '확인필요');
    assert.deepEqual(actOf(s, 'fee').items, ['미술: 0원']);
    w.C = { '축구': { 3: { ...FEE } } };
    s = step(w, 1);
    assert.equal(s.badge, '미등록');
    assert.deepEqual(keys(s), ['open'], '강좌가 없으면 수강료는 묻지 않는다');
});

test('[작업 현황] 2스텝: 명단 등록·강좌 배정·수강생 없는 강좌', () => {
    const w = world();
    let s = step(w, 2);
    assert.equal(s.badge, '미등록');
    assert.deepEqual(keys(s), ['roster']);
    w.E = [enroll('갑', '바둑'), enroll('을', '바둑', 5, 2)];
    s = step(w, 2);
    assert.equal(s.badge, '확인필요');
    assert.deepEqual(actOf(s, 'empty').items, ['미술: 0명']);
    w.E.push(enroll('병', '미술', 5, 3), enroll('정', '미배정(누락)', 5, 4));
    s = step(w, 2);
    assert.equal(actOf(s, 'roster').text, '수강생 3명 · 수강 3건', '미배정은 수강으로 세지 않는다');
    assert.deepEqual(actOf(s, 'assign').items, ['5-1-4 정: 미배정']);
    assert.ok(!actOf(s, 'empty'), '0명 강좌가 없으면 줄이 없다');
    w.E.pop();
    s = step(w, 2);
    assert.equal(s.badge, '완료');
    assert.equal(actOf(s, 'assign').state, 'done');
});

test('[작업 현황] 2스텝: 연락처·귀가방법은 선택 항목 — 상태 없이 채워진 수만(다른 분기에 적은 값도 센다)', () => {
    const w = world();
    w.E = [enroll('갑', '바둑'), enroll('갑', '미술'), enroll('을', '바둑', 5, 2)];
    w.E[0].phone = '01012345678'; w.E[0].goHome = '도보';
    w.E.push({ ...enroll('을', '바둑', 5, 2), q: 3, phone: '01099998888' });   // 3분기에 적은 연락처
    const s = step(w, 2);
    assert.deepEqual(actOf(s, 'contact'), { state: 'info', text: '연락처 2/2명 · 귀가방법 1/3건 (선택 항목)', items: [] });
    assert.equal(s.badge, '완료', '빈 연락처·귀가방법은 경고하지 않는다');
});

test('[작업 현황] 2스텝: 동명이인은 뱃지로 알리고 경고하지 않는다', () => {
    const w = world();
    w.E = [enroll('김민준', '바둑', 3, 5), enroll('김민준', '미술', 4, 7), enroll('김민준', '미술', 3, 5), enroll('을', '바둑', 5, 2)];
    const s = step(w, 2);
    assert.deepEqual(actOf(s, 'homonym'), { state: 'info', text: '1쌍 — 이름이 같고 학적이 다른 서로 다른 학생입니다', items: ['김민준: 동 · 3-1-5 · 4-1-7'] });
    assert.equal(s.acts.find(a => a.key === 'homonym').items[0].tags[0].tone, 'hint');
    assert.equal(s.badge, '완료');
    w.E = [enroll('김민준', '바둑', 3, 5), enroll('김민준', '미술', 3, 5)];   // 같은 학생이 두 강좌 — 동명이인 아님
    assert.ok(!actOf(step(w, 2), 'homonym'));
});

test('[작업 현황] 3스텝: 이번 분기에 수강하지 않는 대상은 경고하지 않는다, 0명도 정상', () => {
    const w = world();
    w.E = [enroll('갑', '바둑', 3, 1), enroll('갑', '미술', 3, 1), enroll('을', '바둑', 5, 2)];
    let s = step(w, 3);
    assert.deepEqual(actOf(s, 'free'), { state: 'info', text: '0명 — 대상 학생이 없으면 그대로 두면 됩니다', items: [] });
    assert.equal(s.badge, '완료');
    w.F = [
        { g: 5, b: 1, n: 2, name: '을', startQ: 1 },             // 수강 중
        { g: 5, b: 1, n: 9, name: '쉬는학생', startQ: 2 },        // 이 분기에 수강하지 않음 — 정상(2026-12-07 실제 장부에서 거짓 경보)
        { g: 4, b: 1, n: 1, name: '아직', startQ: 5 },            // 이 분기 뒤부터라 대상 아님
        { g: 4, b: 1, n: 2, name: '끝남', startQ: 1, endQ: 3 },   // 3분기에 지원이 끝남
    ];
    s = step(w, 3);
    assert.equal(s.badge, '완료', '이 분기에 수강하지 않는 대상을 경고했다');
    assert.equal(actOf(s, 'free').text, '2명이 이번 분기 지원 대상 (이 중 수강 1명)');
    assert.equal(actOf(s, 'match').state, 'done');
    assert.equal(actOf(s, 'cho3').text, '1명 (학년으로 자동 지정)');
});

test('[작업 현황] 3스텝: 명단이 어긋나면 확인필요 — 이름만 같으면 "동명이인이면 정상" 뱃지', () => {
    const w = world();
    w.E = [enroll('병', '바둑', 5, 3), enroll('홍길동', '미술', 5, 4)];
    w.F = [
        { g: 5, b: 1, n: 30, name: '병', startQ: 1 },        // 수강 명단은 5-1-3 → 학적 다름(동명이인일 수도)
        { g: 5, b: 1, n: 4, name: '홍길돈', startQ: 1 },      // 수강 명단은 '홍길동' → 이름 다름
        { g: 6, b: 2, n: 1, name: '쉬는학생', startQ: 1 },     // 어긋난 게 아니라 수강하지 않는 학생
    ];
    let s = step(w, 3);
    assert.equal(s.badge, '확인필요');
    assert.deepEqual(actOf(s, 'match').items, ['5-1-30 병: 수강 명단은 5-1-3 · 동명이인이면 정상', "5-1-4 홍길돈: 수강 명단은 '홍길동'"]);
    assert.match(actOf(s, 'match').text, /학적·이름이 다른 학생 2명/);
    // 이미 다른 자유수강권 대상과 맞는 수강생은 짝으로 보지 않는다(동명이인)
    w.F = [{ g: 5, b: 1, n: 3, name: '병', startQ: 1 }, { g: 4, b: 1, n: 7, name: '병', startQ: 1 }];
    assert.equal(step(w, 3).badge, '완료');
});

test('[작업 현황] 3스텝: 이름만 같고 학적이 두 칸 이상 다르면 동명이인으로 보고 경고하지 않는다(뱃지만)', () => {
    // 2026-12-09 실제 장부: 이름만 같은 4건이 모두 학년까지 다른 동명이인이었다
    const w = world();
    w.E = [enroll('병', '바둑', 3, 7), enroll('정', '미술', 5, 9)];
    w.F = [
        { g: 6, b: 2, n: 7, name: '병', startQ: 1 },    // 학년·반 다름 → 동명이인
        { g: 5, b: 1, n: 8, name: '정', startQ: 1 },    // 번호만 다름 → 잘못 적었을 수도 → 확인필요
    ];
    w.E[0].b = 1;
    const s = step(w, 3);
    assert.deepEqual(actOf(s, 'match').items, ['5-1-8 정: 수강 명단은 5-1-9 · 동명이인이면 정상']);
    assert.deepEqual(actOf(s, 'fhomonym'), { state: 'info', text: '1명 — 학적이 많이 달라 다른 학생(동명이인)으로 봤습니다. 같은 학생이면 3스텝에서 학적 고치기', items: ['6-2-7 병: 동 · 수강 명단은 3-1-7'] });
    w.F.pop();
    assert.equal(step(w, 3).badge, '완료', '동명이인만 있으면 경고하지 않는다');
});

test('[작업 현황] 3스텝: 같은 학생이 두 번 등록되면 확인필요', () => {
    const w = world();
    w.E = [enroll('을', '바둑', 5, 2)];
    w.F = [{ g: 5, b: 1, n: 2, name: '을', startQ: 1 }, { g: 5, b: 1, n: 2, name: '을', startQ: 2 }];
    const s = step(w, 3);
    assert.equal(s.badge, '확인필요');
    assert.deepEqual(actOf(s, 'dup').items, ['5-1-2 을: 2건']);
});

test('[작업 현황] 4스텝: 환불은 수만, 요금 조정은 2스텝에서 세고, 이 분기 한도 초과 학생은 확인필요', () => {
    const w = world();
    w.E = [enroll('갑', '바둑'), enroll('을', '미술', 5, 2)];
    w.E[0].adjusts.push({ title: '할인', amtT: -1000, amtB: 0 }, { title: '[예외설정] 초3:교재비우선', amtT: 0, amtB: 0 });
    let s = step(w, 4);
    assert.equal(s.badge, '이상없음');
    assert.deepEqual(actOf(s, 'exc'), { state: 'info', text: '환불 0건', items: [] });
    assert.match(actOf(step(w, 2), 'adj').text, /^조정 1건/, '예전 개별공제 표시줄은 세지 않는다');
    // 한도 초과 판정 자체는 엔진 테스트가 지킨다. 여기서는 '이 분기' 학생만 고르고 한 사람으로 묶는지 본다.
    w.getBudgetOverruns = () => [{ nm: '갑', quarters: [4], over: 3000 }, { nm: '갑', quarters: [4], over: 2000 }, { nm: '다른분기', quarters: [3], over: 1 }];
    s = w.homeStepStatus(4).find(x => x.step === 4);
    assert.equal(s.badge, '확인필요');
    assert.deepEqual(actOf(s, 'budget').items, ['갑: 한도 초과 5,000원']);
});

test('[작업 현황] 5스텝: 미발행 → [기존에 낸 서류 등록]하면 발행 → 낸 뒤 낼 돈이 바뀌면 변동있음', async () => {
    const w = world();
    w.E = [enroll('갑', '바둑'), enroll('을', '미술', 5, 2)];
    let s = step(w, 5);
    assert.equal(s.badge, '미발행');
    assert.equal(actOf(s, 'invoice').text, '1·2·3차수 미발행');
    assert.equal(actOf(s, 'docs').text, '미발행');
    await w.recordCurrentAsIssued();
    s = step(w, 5);
    assert.equal(s.badge, '발행');
    assert.deepEqual([actOf(s, 'invoice').text, actOf(s, 'docs').text], ['1·2·3차수 발행', '발행']);
    w.commitState(() => { w.E[0].adjusts.push({ title: '할인', amtT: -5000, amtB: 0 }); });
    s = w.homeStepStatus(4).find(x => x.step === 5);
    assert.equal(s.badge, '변동있음');
    assert.equal(actOf(s, 'docs').state, 'warn');
    assert.match(actOf(s, 'docs').text, /수강 변동 명단/);
    assert.equal(actOf(s, 'refund'), undefined, '환불이 없는데 환불 명단 할 일을 보였다');
});

test('[작업 현황] 5스텝: 청구서만 일부 내면 일부발행', async () => {
    const w = world();
    w.E = [enroll('갑', '바둑')];
    w.commitState(() => {});
    w.recordInvoiceIssue(4, 1, [], null, '', { manual: true });
    const s = w.homeStepStatus(4).find(x => x.step === 5);
    assert.equal(s.badge, '일부발행');
    assert.equal(actOf(s, 'invoice').text, '1차수 발행 · 2·3차수 미발행');
});

test('[작업 현황] 화면: 스텝마다 카드 한 장(가로), 누르면 그 스텝으로. 확인할 것만 이름을 펼치고 탭 내용(강좌별 인원)은 옮기지 않는다', () => {
    const w = world();
    w.E = [enroll('갑', '바둑'), enroll('을', '바둑', 5, 2)].concat([1, 2, 3, 4, 5].map(i => enroll(`누락${i}`, '미배정(누락)', 6, i)));
    w.commitState(() => {});
    w.renderHome();
    const html = w.$('homeSteps').innerHTML;
    for (let n = 1; n <= 5; n++) assert.ok(html.includes(`onclick="goStep(${n})"`), `${n}스텝이 없다`);
    assert.ok(!html.includes('goStep(6)'));
    assert.equal((html.match(/class="card h-100 home-card/g) || []).length, 5);
    assert.ok(html.includes('6-1-1 누락1') && html.includes('6-1-3 누락3') && !html.includes('누락4'), '확인할 것은 3건까지');
    assert.ok(html.includes('외 2건 — 2스텝에서 보기'));
    assert.ok(!html.includes('2명</') && !/자유 \d+명/.test(html), '강좌별 인원·자유/초3 수를 옮겨 놓지 않는다');
    assert.ok(!html.includes('<table'));
});

// ── 청구서 정정분: 홈 카드와 5스텝 현황판이 같은 말을 해야 한다 (2026-12-21) ──────────────
//   전에는 현황판이 '정정분 발행 필요'인데 홈 카드는 정정분을 몰라, 다 청구한 분기는 '발행'(완료)으로 보였다.
//   누를 버튼이 있을 때만 경고한다 — 뒤 분기 청구서에 실릴 것은 지금 할 일이 없으니 알림만.
function corrWorld(qs) {
    const w = world();
    qs.forEach(q => w.E.push({ ...enroll('가', '바둑'), q, refunds: [], adjusts: [] }, { ...enroll('나', '미술', 5, 2), q, refunds: [], adjusts: [] }));
    w.commitState(() => {});
    return w;
}
const bill = (w, q, n) => { for (let i = 0; i < n; i++) w.recordInvoiceIssue(q, w.nextInvoiceSess(q), [], null, '', { manual: true }); };
// 잠금을 풀고 1차수에 2시수만 듣고 그만둔 환불을 넣는다(이미 청구한 뒤 차수도 함께 바뀐다)
const lateRefund = async (w, q) => {
    assert.equal(await w.askUnlock(q, 0, '환불'), true);
    w.commitState(() => {
        const e = w.E.find(x => x.q === q && x.course === '바둑');
        w.captureEnrollmentBaseline(e);
        e.refunds.push({ sessIdx: 0, ty: 'STUDENT', ah: 2, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
        w.updateFrozenSplit(e);
    });
    assert.ok(w.pendingInvoiceCorrections(4).length, '전제: 정정분이 있어야 한다');
};
const corrAct = (w, q) => { const s = w.homeStepStatus(q).find(x => x.step === 5), a = s.acts.find(x => x.key === 'invcorr'); return { badge: s.badge, act: a && [a.state, a.text] }; };

test('[작업 현황] 5스텝 정정분: 없으면 줄이 없고, 남은 차수가 있으면 그 청구서 버튼을 알려 준다', async () => {
    const w = corrWorld([4]);
    bill(w, 4, 1);
    assert.equal(corrAct(w, 4).act, undefined, '정정분이 없는데 안내했다');
    await lateRefund(w, 4);
    w.recordIssueSet(w.buildRefundSet(4));      // 환불 명단은 낸 상태 — 배지가 정정분을 말하는지 본다
    const r = corrAct(w, 4);
    assert.equal(r.badge, '정정분 있음');
    assert.deepEqual(r.act, ['warn', '4분기 1차수에서 청구한 뒤 바뀐 금액 — [2차수 청구서 발행]에 함께 실립니다']);
});

test('[작업 현황] 5스텝 정정분: 모든 차수를 청구했고 뒤 분기도 없으면 [정정 청구서 발행]', async () => {
    const w = corrWorld([4]);
    bill(w, 4, 3);
    await lateRefund(w, 4);
    w.recordIssueSet(w.buildRefundSet(4));
    const r = corrAct(w, 4);
    assert.equal(r.badge, '정정분 있음', '다 낸 것처럼 보인다');
    assert.deepEqual(r.act, ['warn', '4분기 1·2·3차수에서 청구한 뒤 바뀐 금액 — [정정 청구서 발행]으로 냅니다']);
});

test('[작업 현황] 5스텝 정정분: 뒤 분기 청구서에 실릴 것은 경고하지 않고 어디에 실리는지만 알린다', async () => {
    const w = corrWorld([3, 4]);
    bill(w, 3, 3); bill(w, 4, 1);
    await lateRefund(w, 3);
    w.recordIssueSet(w.buildRefundSet(3));
    const r3 = corrAct(w, 3);
    assert.notEqual(r3.badge, '정정분 있음');
    assert.deepEqual(r3.act, ['info', '3분기 1·2·3차수에서 청구한 뒤 바뀐 금액 — 4분기 2차수 청구서에 실립니다']);
    // 실제로 싣게 될 4분기에서는 할 일로 보인다
    const r4 = corrAct(w, 4);
    assert.equal(r4.act[0], 'warn');
    assert.match(r4.act[1], /^3분기 1·2·3차수에서 .*\[2차수 청구서 발행\]/);
});

test('[5스텝 현황판] 정정분 배지가 홈 카드와 같은 기준이다', async () => {
    const w = corrWorld([3, 4]);
    w.renderIssueStatus = w.__realRenderIssueStatus;
    bill(w, 3, 3); bill(w, 4, 1);
    await lateRefund(w, 3);
    const box = { innerHTML: '' }, $ = w.$;
    w.$ = id => id === 'issStatus' ? box : null;
    const html = q => { w.gQ = q; w.renderIssueStatus(); return box.innerHTML; };
    const h3 = html(3), h4 = html(4);
    w.$ = $;
    assert.match(h3, /뒤 분기에 정정 예정/); assert.doesNotMatch(h3, /정정분 발행 필요/);
    assert.match(h3, /4분기 2차수 청구서에 실립니다/);
    assert.match(h4, /정정분 발행 필요/); assert.match(h4, /\[2차수 청구서 발행\]에 함께 실립니다/);
});
