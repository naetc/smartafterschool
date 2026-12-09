/* ==========================================================================
   파일닉네임: test/regression-2026-12-09.test.js
   기능설명: 뒤 분기가 확정(잠금·환불 이월)된 채 앞 분기를 다시 계산해도 한도를 넘지 않는다 (헌법 제5조)

   [결함] 엔진은 1분기부터 순서대로 지원금을 나누면서, 확정된 몫(잠긴 차수·환불 이월 강좌)은
   **그 분기 차례가 와야** 한도에서 뺐다. 그래서 2분기를 잠근 채 1분기만 풀어 고치면 1분기가
   2분기 확정 몫까지 가져가고, 2분기는 확정 금액을 그대로 재생해 학생 한도를 넘었다(과다 청구).
   [발견] 2026-12-09 홈 작업 현황의 '지원금 한도' 검토 중. "순서대로 잠그고 역순으로 푼다"는
   전제가 분기 안에서만 지켜져(잠금 풀기는 그 분기 안에서만 뒤 차수까지 푼다) 드러나지 않았다.
   [원칙] 규칙은 그대로다 — 확정된 몫은 건드리지 않고, 풀린 부분은 남은 한도 안에서 다시 계산한다.
   역순으로 다 풀든 뒤 분기를 잠근 채 앞 분기만 고치든 사용자가 고르고, 엔진은 그 선택대로 계산한다.

   ⚠ 잠금·풀기·요금 수정은 앱의 진짜 함수(lockSessionsUpTo·unlockFromStep4·updateC)로 한다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const fee = t => ({ t, b: 0, m: 0, mh: '4,4,4', instTot: t, mgmtTot: 0 });
const en = (q, course, g = 3) => ({ q, g, b: 1, n: 1, name: '가', course, refunds: [], adjusts: [] });

function world(courses, sys = {}, free = false) {
    const w = freshUi(sys, ['app-ui-settle.js']);
    w.save = () => {}; w.logActivity = () => {}; w.showToast = () => {}; w.showAlert = () => {};
    w.showConfirm = async () => true; w.renderSetTabs = () => {};
    w.C = {}; w.E = [];
    courses.forEach(([q, c, t]) => { (w.C[c] = w.C[c] || {})[q] = fee(t); w.E.push(en(q, c, free ? 5 : 3)); });
    w.F = free ? [{ g: 5, b: 1, n: 1, name: '가', startQ: 1, startSess: 0, courses: {} }] : [];
    w.commitState(() => {});
    return w;
}
// 1스텝 강좌 요금표에서 강사료를 고치는 것과 같은 함수
async function setFee(w, q, c, t) {
    w.gQ = q;
    await w.updateC(c, 'instTot', { value: t.toLocaleString(), classList: { add() {}, remove() {} }, dataset: {} });
}
const row = (w, q, c) => { const h = w.Hs.find(x => x.q === q && x.c === c); return { 초3: h.tc + h.bc, 자유: h.tf + h.bf, 자부담: h.finT + h.finB }; };

test('[12-09] 초3 상반기: 2분기를 잠근 채 1분기만 풀어 올리면, 넘는 몫은 1분기 자부담 — 2분기는 그대로', async () => {
    const w = world([[1, '바둑', 100000], [2, '미술', 150000]]);
    w.lockSessionsUpTo(1, 3); w.lockSessionsUpTo(2, 3);
    await w.unlockFromStep4(1, 0);
    assert.equal(Object.keys(w.SysSet.closedSess).join(), '2_0,2_1,2_2', '1분기만 풀린다');
    await setFee(w, 1, '바둑', 150000);
    assert.equal(w.C['바둑'][1].t, 150000);
    assert.equal(w.getBudgetOverruns().length, 0, '한도를 넘지 않는다');
    assert.deepEqual(row(w, 1, '바둑'), { 초3: 100000, 자유: 0, 자부담: 50000 });
    assert.deepEqual(row(w, 2, '미술'), { 초3: 150000, 자유: 0, 자부담: 0 }, '잠긴 2분기는 그대로');
});

test('[12-09] 사용자가 역순으로 다 풀면 1분기부터 다시 나눈다 — 넘는 몫은 2분기 자부담', async () => {
    const w = world([[1, '바둑', 100000], [2, '미술', 150000]]);
    w.lockSessionsUpTo(1, 3); w.lockSessionsUpTo(2, 3);
    await w.unlockFromStep4(2, 0); await w.unlockFromStep4(1, 0);
    await setFee(w, 1, '바둑', 150000);
    assert.equal(w.getBudgetOverruns().length, 0, '한도를 넘지 않는다');
    assert.deepEqual(row(w, 1, '바둑'), { 초3: 150000, 자유: 0, 자부담: 0 });
    assert.deepEqual(row(w, 2, '미술'), { 초3: 100000, 자유: 0, 자부담: 50000 });
});

test('[12-09] 초3 연간: 3분기가 잠긴 채 1분기를 올리면 상반기 한도 안이어도 연간 한도에서 막는다', async () => {
    const w = world([[1, '바둑', 100000], [3, '미술', 400000]]);
    w.lockSessionsUpTo(1, 3); w.lockSessionsUpTo(3, 3);
    await w.unlockFromStep4(1, 0);
    await setFee(w, 1, '바둑', 200000);
    assert.equal(w.getBudgetOverruns().length, 0, '한도를 넘지 않는다');
    assert.deepEqual(row(w, 1, '바둑'), { 초3: 100000, 자유: 0, 자부담: 100000 });
    assert.deepEqual(row(w, 3, '미술'), { 초3: 400000, 자유: 0, 자부담: 0 });
});

test('[12-09] 자유수강권: 2분기가 잠긴 채 1분기를 올려도 연간 한도를 넘지 않는다', async () => {
    const w = world([[1, '바둑', 100000], [2, '미술', 200000]], { freeAnnual: 300000 }, true);
    w.lockSessionsUpTo(1, 3); w.lockSessionsUpTo(2, 3);
    await w.unlockFromStep4(1, 0);
    await setFee(w, 1, '바둑', 200000);
    assert.equal(w.getBudgetOverruns().length, 0, '한도를 넘지 않는다');
    assert.deepEqual(row(w, 1, '바둑'), { 초3: 0, 자유: 100000, 자부담: 100000 });
    assert.deepEqual(row(w, 2, '미술'), { 초3: 0, 자유: 200000, 자부담: 0 });
});

test('[12-09] 한도가 남으면 그대로 — 뒤 분기가 잠겨 있어도 앞 분기는 남은 한도까지 받는다', async () => {
    const w = world([[1, '바둑', 50000], [2, '미술', 100000]]);
    w.lockSessionsUpTo(1, 3); w.lockSessionsUpTo(2, 3);
    await w.unlockFromStep4(1, 0);
    await setFee(w, 1, '바둑', 150000);                    // 상반기 25만 = 15만 + 10만, 꼭 맞다
    assert.deepEqual(row(w, 1, '바둑'), { 초3: 150000, 자유: 0, 자부담: 0 });
    assert.deepEqual(row(w, 2, '미술'), { 초3: 100000, 자유: 0, 자부담: 0 });
});
