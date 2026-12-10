/* ==========================================================================
   자유수강권 지원기간이 분기 중간에 걸친 학생의 환불(이월) — 쓸 차수가 없어진 자유수강권부터 돌려준다 (2026-12-10)

   [결함] 환불 몫을 "자부담 → 나중에 쓴 지원금 → 먼저 쓴 지원금" 순서로만 벗기고, 환불한 차수가 지원기간 안인지
   보지 않았다. 육아기 단축 초3 학생은 다른 차수가 자부담이 됐고, 일반 자유수강권 학생은 장부의 자부담이 그대로인데
   환불 이력서에는 자부담 환불로 나왔다(잘못 돌려줄 위험).
   [발견] 퍼즈 A16 seed 617·1181. 예전 육아기 환불 테스트는 차수 하나짜리 강좌라 이 조합을 보지 못했다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine } = require('./harness');

const CHILD = { reason: 'CHILDCARE_REDUCED' };
// 수강료 60,000원(4,4,4 = 차수당 20,000원), 1분기
function world({ g = 5, f = {}, sys = {} }) {
    const w = freshEngine(sys);
    w.save = () => {};
    w.C = { '바둑': { 1: { t: 60000, b: 0, m: 0, mh: '4,4,4', unit: 1 } } };
    w.E = [{ q: 1, g, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [], seq: 0 }];
    w.F = [{ g, b: 1, n: 1, name: '가', startQ: 1, startSess: 0, courses: {}, ...f }];
    w.commitState(() => {});
    return w;
}
const refund = (w, ty, sessIdx, ah) => w.commitState(() => {
    const e = w.E[0];
    w.captureEnrollmentBaseline(e);
    e.refunds.push({ ty, sessIdx, ah, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
    w.updateFrozenSplit(e);
});
const row = w => { const h = w.Hs[0]; return { 초3: h.tc, 자유: h.tf, 자부담: h.finT }; };
const slip = (w, i = 0) => { const s = w.computeRefundBudgetSplit(w.E[0], w.E[0].refunds[i]); return { 초3: s.cho3T, 자유: s.freeT, 자부담: s.selfT }; };

test('[지원기간 환불] 육아기 단축 초3 학생: 3차수부터 지원, 3차수 포기 → 자유수강권 환불, 2차수는 초3 그대로', () => {
    const w = world({ g: 3, f: { ...CHILD, startSess: 2, endQ: 4, endSess: 2 } });
    assert.deepEqual(row(w), { 초3: 40000, 자유: 20000, 자부담: 0 });
    refund(w, 'STUDENT', 2, 0);
    assert.deepEqual(row(w), { 초3: 40000, 자유: 0, 자부담: 0 }, '예전: 2차수가 자부담 20,000원');
    assert.deepEqual(slip(w), { 초3: 0, 자유: 20000, 자부담: 0 });
});

test('[지원기간 환불] 육아기 단축 초3 학생: 1차수까지 지원, 1차수 일할 → 자유수강권 환불', () => {
    const w = world({ g: 3, f: { ...CHILD, endQ: 1, endSess: 0 } });
    assert.deepEqual(row(w), { 초3: 40000, 자유: 20000, 자부담: 0 });
    refund(w, 'DISEASE', 0, 2);
    assert.deepEqual(row(w), { 초3: 40000, 자유: 10000, 자부담: 0 }, '예전: 3차수가 자부담 10,000원');
    assert.deepEqual(slip(w), { 초3: 0, 자유: 10000, 자부담: 0 });
});

test('[지원기간 환불] 일반 자유수강권 학생: 3차수부터 지원, 3차수 포기 → 환불 이력서도 자유수강권', () => {
    const w = world({ f: { startSess: 2 } });
    assert.deepEqual(row(w), { 초3: 0, 자유: 20000, 자부담: 40000 });
    refund(w, 'STUDENT', 2, 0);
    assert.deepEqual(row(w), { 초3: 0, 자유: 0, 자부담: 40000 });
    assert.deepEqual(slip(w), { 초3: 0, 자유: 20000, 자부담: 0 }, '예전: 자부담 20,000원 환불로 나와 학부모에게 잘못 돌려줄 수 있었다');
});

test('[지원기간 환불] 일할과 포기를 이어서 넣어도 이력서 줄의 합 = 장부가 바뀐 몫', () => {
    const w = world({ f: { startSess: 2 } });
    refund(w, 'DISEASE', 0, 2);      // 지원 전 차수 → 자부담
    refund(w, 'STUDENT', 2, 0);      // 지원 차수 → 자유수강권
    assert.deepEqual(row(w), { 초3: 0, 자유: 0, 자부담: 30000 });
    assert.deepEqual(slip(w, 0), { 초3: 0, 자유: 0, 자부담: 10000 });
    assert.deepEqual(slip(w, 1), { 초3: 0, 자유: 20000, 자부담: 0 });
    assert.deepEqual(w.E[0].refunds.map(r => r.rt), [10000, 20000], '이력서를 만들어도 환불액은 그대로');
});

test('[지원기간 환불] 지원기간 밖 차수 환불은 원래 순서 그대로다', () => {
    const child = world({ g: 3, f: { ...CHILD, endQ: 1, endSess: 0 } });   // 1차수까지 지원
    refund(child, 'STUDENT', 2, 0);
    assert.deepEqual(slip(child), { 초3: 20000, 자유: 0, 자부담: 0 });
    const normal = world({ f: { startSess: 2 } });                         // 3차수부터 지원
    refund(normal, 'DISEASE', 0, 4);
    assert.deepEqual(slip(normal), { 초3: 0, 자유: 0, 자부담: 20000 });
});

test('[지원기간 환불] 분기 내내 지원되면 육아기 단축 순서(자부담 → 초3 → 자유수강권)는 그대로다', () => {
    const w = world({ g: 3, f: { ...CHILD, endQ: 4, endSess: 2 }, sys: { freeAnnual: 40000 } });
    assert.deepEqual(row(w), { 초3: 20000, 자유: 40000, 자부담: 0 });
    refund(w, 'STUDENT', 2, 0);
    assert.deepEqual(slip(w), { 초3: 20000, 자유: 0, 자부담: 0 });
});
