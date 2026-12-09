/* ==========================================================================
   일할 환불은 그 차수 안분 수강료 기준이다 (2026-12-09, 헌법 제6조 10항)

   일할 환불액 = 올림10원(그 차수 안분 수강료 × 빠진 시수 ÷ 그 차수 시수), 단 그 차수에 남은 금액까지.
   차수 안분 수강료는 포기 환불과 같은 값(분기 수강료를 시수 비율로 나눔, 10원 절사, 단수는 마지막 차수).
   [결함] 예전에는 부서 마스터의 시간당 단가(10원 올림) × 빠진 시수였다. 차수 금액은 분기 수강료를 버림으로 나눈 값이라
   차수 전체를 일할로 환불하면 차수 금액보다 10~20원대 많아졌고, 넘친 몫을 1차수에서 뺐다.
   요금표를 직접 고친 강좌는 마스터 단가와 요금표가 달라 차이가 더 컸다.
   ⚠ 강좌 요금은 앱의 진짜 요금 계산(regenerateC — 부서 마스터에서 강좌 요금표를 만든다)으로 만든다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

// 월 강사료 10,000 · 월 수용비 1,000 · 주간단위 2 · 4,4,4 → 분기 16,500원 = 차수 5,500 / 5,500 / 5,500
// (예전 일할 단가: 11,000 ÷ 8 = 1,375 → 10원 올림 1,380)
function world(mh = '4,4,4') {
    const w = freshUi(); w.save = () => {};
    w.M = { '바둑': { 1: { cnt: 1, inst_m: 10000, mgmt_m: 1000, b: 0, m: 0, unit: 2, mh } } };
    w.regenerateC();
    return w;
}
const refundOf = (w, refunds) => {
    const e = { q: 1, g: 5, b: 1, n: 1, name: '가', course: '바둑', adjusts: [], refunds: refunds.map(r => ({ bkRefTy: 'NONE', ...r })) };
    const res = w.recalcEnrollment(e);
    return { rt: e.refunds.map(r => r.rt), sess: res.sessionT, cT: res.cT };
};

test('[일할] 차수 전체를 일할로 환불하면 그 차수 금액과 정확히 같고, 다른 차수는 그대로다', () => {
    const w = world();
    assert.equal(w.C['바둑'][1].t, 16500);
    const r = refundOf(w, [{ ty: 'DISEASE', sessIdx: 1, ah: 4 }]);
    assert.deepEqual(r.rt, [5500], '예전에는 1,380 × 4 = 5,520원');
    assert.deepEqual(Array.from(r.sess), [5500, 0, 5500], '예전에는 1차수에서 20원이 빠졌다(5,480)');
    assert.equal(r.cT, 11000);
});

test('[일할] 일부 시수는 그 차수 금액 × 시수 ÷ 차수 시수를 10원 단위로 올린다(수익자 우선)', () => {
    const r = refundOf(world(), [{ ty: 'DISEASE', sessIdx: 1, ah: 3 }]);
    assert.deepEqual(r.rt, [4130], '5,500 × 3/4 = 4,125 → 4,130 (예전 1,380 × 3 = 4,140)');
    assert.deepEqual(Array.from(r.sess), [5500, 1370, 5500]);
});

test('[일할] 같은 차수에 나눠 넣어도 그 차수에 남은 금액을 넘지 않는다', () => {
    const r = refundOf(world(), [{ ty: 'DISEASE', sessIdx: 1, ah: 1 }, { ty: 'DISEASE', sessIdx: 1, ah: 3 }]);
    assert.deepEqual(r.rt, [1380, 4120], '1,375 → 1,380, 4,125 → 4,130이지만 남은 4,120까지');
    assert.deepEqual(Array.from(r.sess), [5500, 0, 5500]);
});

test('[일할] 마지막 차수는 단수를 흡수한 그 차수 금액 기준', () => {
    const w = world('4,4,3');                          // 분기 = 15,000 + 1,380(올림) … 차수 금액은 regenerateC 결과로 본다
    const t = w.C['바둑'][1].t, mh = [4, 4, 3];
    const last = w.getSessSplit(t, 2, mh);
    const r = refundOf(w, [{ ty: 'DISEASE', sessIdx: 2, ah: 3 }]);
    assert.deepEqual(r.rt, [last]);
    assert.equal(r.sess[2], 0);
});

test('[일할] 요금표를 직접 고친 강좌는 고친 요금(차수 안분) 기준 — 부서 마스터 단가를 다시 읽지 않는다', () => {
    const w = world();
    w.C['바둑'][1].t = 12000; w.C['바둑'][1]._isAuto = false;   // 4,000 / 4,000 / 4,000
    const r = refundOf(w, [{ ty: 'DISEASE', sessIdx: 0, ah: 2 }]);
    assert.deepEqual(r.rt, [2000], '예전에는 마스터 단가 1,380 × 2 = 2,760원');
});

test('[일할] 휴강 차수 다음 차수도 그 차수 기준(휴강 차수는 0원)', () => {
    const w = world('4,0,4');
    const r = refundOf(w, [{ ty: 'DISEASE', sessIdx: 2, ah: 4 }]);
    assert.equal(r.sess[1], 0);
    assert.equal(r.sess[2], 0);
    assert.equal(r.sess[0], w.getSessSplit(w.C['바둑'][1].t, 0, [4, 0, 4]), '1차수는 그대로');
});
