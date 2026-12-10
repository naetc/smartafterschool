/* ==========================================================================
   자유수강권 지원기간이 분기 중간에 걸친 학생 — 분기 상한은 차수별 실제 청구액으로 센다 (2026-12-10)

   [결함] 상한(freeCeilT)을 환불·조정 뒤 남은 분기 총액을 시수 비율로 다시 나눠 구했다. 환불·조정은 특정 차수의
   금액만 바꾸므로 다시 나눈 값은 실제 차수 청구액과 다르고, 지원 대상 금액이 자부담이 되거나(과다 청구)
   지원 대상이 아닌 몫까지 예산에서 빠져 다른 강좌가 덜 받았다.
   [발견] 퍼즈 A16 seed 534 추적. 시험 수정본의 휴강 차수 누락은 seed 957이 잡았다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine } = require('./harness');

function world({ f, mh = '4,4,4', courses = [['바둑', 60000]], cap = 600000 }) {
    const w = freshEngine({ freeAnnual: cap });
    w.save = () => {};
    w.C = {}; w.E = [];
    courses.forEach(([c, t], i) => {
        w.C[c] = { 1: { t, b: 0, m: 0, mh, unit: 1 } };
        w.E.push({ q: 1, g: 5, b: 1, n: 1, name: '가', course: c, refunds: [], adjusts: [], seq: i });
    });
    w.F = [{ g: 5, b: 1, n: 1, name: '가', startQ: 1, startSess: 0, courses: {}, ...f }];
    w.commitState(() => {});
    return w;
}
const row = (w, c = '바둑') => { const h = w.Hs.find(x => x.c === c); return { 자유: h.tf, 자부담: h.finT }; };
const offset = w => { w.SysSet.refundOffset = { [w.refundOffsetKey(1, w.Hs[0].id)]: { at: 't' } }; };
const until2 = { reason: 'CHILDCARE_REDUCED', endQ: 1, endSess: 1, endHour: 4 };

test('[지원기간] 2차수까지 지원되는 학생이 3차수부터 포기(상계)하면 남은 금액은 모두 자유수강권이다', () => {
    const w = world({ f: until2 });
    assert.deepEqual(row(w), { 자유: 40000, 자부담: 20000 });
    w.commitState(() => {
        const e = w.E[0];
        w.captureEnrollmentBaseline(e);
        e.refunds.push({ ty: 'STUDENT', sessIdx: 2, ah: 0, bkRefTy: 'NONE' });
        w.updateFrozenSplit(e);
        offset(w);
    });
    assert.deepEqual(row(w), { 자유: 40000, 자부담: 0 }, '예전: 남은 40,000원의 2/3만 자유수강권, 13,340원 자부담');
});

test('[지원기간] 지원기간 밖 차수에 붙은 감액 조정은 지원기간 안 차수의 자유수강권을 줄이지 않는다', () => {
    const w = world({ f: until2 });
    w.commitState(() => w.E[0].adjusts.push({ title: '조정', amtT: -20000, amtB: 0, amtM: 0 }));
    assert.deepEqual(row(w), { 자유: 40000, 자부담: 0 });
});

test('[지원기간] 지원기간 밖 차수에 붙은 증액 조정이 다른 강좌의 자유수강권을 먹지 않는다', () => {
    const w = world({ f: until2, courses: [['바둑', 60000], ['미술', 60000]], cap: 80000 });
    w.commitState(() => w.E[0].adjusts.push({ title: '조정', amtT: 30000, amtB: 0, amtM: 0 }));
    assert.deepEqual(row(w, '바둑'), { 자유: 40000, 자부담: 50000 });
    assert.deepEqual(row(w, '미술'), { 자유: 40000, 자부담: 20000 }, '예전: 바둑이 60,000원을 잡아 두어 미술은 20,000원만 받았다');
});

test('[지원기간] 휴강인 마지막 차수에 붙은 증액 조정도 지원기간 안이면 자유수강권이다', () => {
    const w = world({ f: { startSess: 1 }, mh: '4,4,0' });
    w.commitState(() => w.E[0].adjusts.push({ title: '조정', amtT: 10000, amtB: 0, amtM: 0 }));
    assert.deepEqual(row(w), { 자유: 40000, 자부담: 30000 });
});

test('[지원기간] 환불·조정이 없으면 예전과 같다', () => {
    assert.deepEqual(row(world({ f: { startSess: 2 } })), { 자유: 20000, 자부담: 40000 });
    assert.deepEqual(row(world({ f: until2 })), { 자유: 40000, 자부담: 20000 });
});
