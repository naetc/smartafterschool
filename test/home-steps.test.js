/* ==========================================================================
   [홈] 스텝별 작업 현황 카드 (2026-12-07)

   돌보미의 분기 업무 체크리스트를 우리 식으로 — 각 스텝의 결과를 요약해 된 것/안 된 것/확인할 것을 보여 준다.
     1 부서/강좌     : 운영 강좌가 있으면 다 됨
     2 수강생        : 수강이 없으면 아직, 수강생 없는 강좌·미배정 학생이 있으면 확인(폐강 예정이면 폐강하면 된다 — 사용자 결정)
     3 자유수강권·초3 : 지원 기간에 이 분기가 들어가는 자유수강권 대상인데 이 분기 수강 기록이 없으면 확인
                       (학적·이름이 명단과 어긋나면 지원금이 조용히 안 붙는다)
     4 정산·예외     : 완료 기준 없음(환불·조정은 분기 내내 생긴다). 이 분기에 한도 초과 학생이 있으면 확인
     5 서류 발행     : 모든 차수 청구서 + 수납요구서·환불 이력서를 내면 다 됨, 낸 뒤 금액이 바뀌면 확인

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
    w.showConfirm = async () => true;
    w.XL.download = () => Promise.resolve();
    w.renderIssueStatus = () => {}; w.renderIssueLog = () => {};   // 5스텝 화면 다시 그리기(하네스 DOM에 dataset이 없다) — 기록은 진짜 함수가 남긴다
    w.val = () => '';
    w.C = { '바둑': { 4: { ...FEE } }, '미술': { 4: { ...FEE } }, '축구': { 3: { ...FEE } } };   // 축구는 3분기만 운영
    w.E = [];
    w.F = [];
    w.gQ = 4;
    return w;
}
const enroll = (w, name, course, g = 5, n = 1) => ({ q: 4, g, b: 1, n, name, course, refunds: [], adjusts: [] });
const step = (w, n) => { w.commitState(() => {}); return w.homeStepStatus(4).find(s => s.step === n); };

test('[작업 현황] 1스텝: 그 분기에 운영하는 강좌만 센다', () => {
    const w = world();
    assert.equal(step(w, 1).state, 'done');
    assert.deepEqual([...step(w, 1).lines], ['운영 강좌 2개']);
    w.C = { '축구': { 3: { ...FEE } } };
    assert.equal(step(w, 1).state, 'todo');
});

test('[작업 현황] 2스텝: 수강이 없으면 아직, 수강생 없는 강좌와 미배정 학생은 확인', () => {
    const w = world();
    assert.equal(step(w, 2).state, 'todo');
    w.E = [enroll(w, '갑', '바둑'), enroll(w, '을', '바둑', 5, 2)];
    let s = step(w, 2);
    assert.equal(s.state, 'warn');
    assert.deepEqual([...s.lines], ['수강생 2명 · 수강 2건']);
    assert.match(s.warns[0], /수강생 없는 강좌 1개\(미술\)/);
    w.E.push(enroll(w, '병', '미술', 5, 3), enroll(w, '정', '미배정(누락)', 5, 4));
    s = step(w, 2);
    assert.equal(s.warns.length, 1);
    assert.match(s.warns[0], /미배정 학생 1명/);
    assert.deepEqual([...s.lines], ['수강생 3명 · 수강 3건'], '미배정은 수강으로 세지 않는다');
    w.E.pop();
    assert.equal(step(w, 2).state, 'done');
});

test('[작업 현황] 3스텝: 지원 기간 안의 자유수강권 대상인데 수강 기록이 없으면 확인, 초3은 대상 학년 수강생', () => {
    const w = world();
    w.E = [enroll(w, '갑', '바둑', 3, 1), enroll(w, '갑', '미술', 3, 1), enroll(w, '을', '바둑', 5, 2)];
    w.F = [
        { g: 5, b: 1, n: 2, name: '을', startQ: 1 },             // 수강 중
        { g: 5, b: 1, n: 9, name: '이름틀림', startQ: 2 },        // 지원 기간 안인데 수강 기록 없음 → 확인
        { g: 4, b: 1, n: 1, name: '아직', startQ: 4 + 1 },        // 다음 분기부터라 이 분기 대상 아님
        { g: 4, b: 1, n: 2, name: '끝남', startQ: 1, endQ: 3 },   // 3분기에 지원이 끝남
    ];
    const s = step(w, 3);
    assert.equal(s.state, 'warn');
    assert.deepEqual([...s.lines], ['자유수강권 대상 2명(이번 분기 수강 1명)', '초3 대상 1명']);
    assert.match(s.warns[0], /수강 기록이 없는 학생 1명\(이름틀림\)/);
    w.F = w.F.filter(f => f.name !== '이름틀림');
    assert.equal(step(w, 3).state, 'done');
});

test('[작업 현황] 4스텝: 완료 기준 없이 건수만, 이 분기 한도 초과 학생이 있으면 확인', () => {
    const w = world();
    w.E = [enroll(w, '갑', '바둑')];
    w.E[0].adjusts.push({ title: '할인', amtT: -1000, amtB: 0 });
    let s = step(w, 4);
    assert.equal(s.state, 'info');
    assert.deepEqual([...s.lines], ['환불 0건 · 조정 1건']);
    // 한도 초과 판정 자체는 엔진 테스트가 지킨다. 여기서는 '이 분기' 학생만 고르는지 본다.
    w.commitState(() => {});
    w.getBudgetOverruns = () => [{ nm: '갑', quarters: [4] }, { nm: '갑', quarters: [4] }, { nm: '다른분기', quarters: [3] }];
    s = w.homeStepStatus(4).find(x => x.step === 4);
    assert.equal(s.state, 'warn');
    assert.match(s.warns[0], /한도를 넘긴 학생 1명\(갑\)/);
});

test('[작업 현황] 5스텝: 아직 → [기존에 낸 서류 등록]하면 다 됨 → 낸 뒤 금액이 바뀌면 확인', async () => {
    const w = world();
    w.E = [enroll(w, '갑', '바둑'), enroll(w, '을', '미술', 5, 2)];
    let s = step(w, 5);
    assert.equal(s.state, 'todo');
    assert.deepEqual([...s.lines], ['청구서 아직 (전체 3차수)', '수납요구서·환불 이력서 아직']);
    await w.recordCurrentAsIssued();
    s = step(w, 5);
    assert.equal(s.state, 'done');
    assert.deepEqual([...s.lines], ['청구서 1·2·3차 발행 — 모두 발행', '수납요구서·환불 이력서 발행']);
    w.commitState(() => { w.E[0].adjusts.push({ title: '할인', amtT: -5000, amtB: 0 }); });
    s = w.homeStepStatus(4).find(x => x.step === 5);
    assert.equal(s.state, 'warn');
    assert.match(s.warns[0], /정정 서류/);
});

test('[작업 현황] 화면: 카드 5장, 누르면 그 스텝으로, 분기 총액 칸은 없다', () => {
    const w = world();
    w.E = [enroll(w, '갑', '바둑')];
    w.commitState(() => {});
    w.renderHome();
    const html = w.$('homeSteps').innerHTML;
    for (let n = 1; n <= 5; n++) assert.ok(html.includes(`onclick="goStep(${n})"`), `${n}스텝 카드가 없다`);
    assert.ok(!html.includes('goStep(6)'));
    assert.ok(!/자부담\(수납액\)|초3 지원<\/div>/.test(html), '분기 총액 칸이 남아 있다');
});
