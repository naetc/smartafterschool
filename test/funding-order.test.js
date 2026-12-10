/* ==========================================================================
   지원금을 쓰는 순서(헌법 제3조의2) — 초3 → 자유수강권, 육아기 단축 초3 학생만 반대 (2026-12-10)

   [결함] 차수에 나눌 때 모든 학생에게 자유수강권을 먼저 채웠다(2026-07-27부터). 환불은 초3을 먼저 썼다고 보고
   자유수강권부터 빼므로, 초3·자유를 한 강좌에 함께 쓰는 학생은 환불 이력서와 장부가 어긋났다.
   [발견] 퍼즈 A16 seed 793.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine } = require('./harness');

// 수강료 60,000원(차수당 20,000원), 초3 한도 30,000원
function world(f = {}, sys = { cho3Annual: 30000, cho3H1Cap: 30000 }) {
    const w = freshEngine(sys);
    w.save = () => {};
    w.C = { '바둑': { 1: { t: 60000, b: 0, m: 0, mh: '4,4,4', unit: 1 } } };
    w.E = [{ q: 1, g: 3, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [], seq: 0 }];
    w.F = [{ g: 3, b: 1, n: 1, name: '가', startQ: 1, startSess: 0, courses: {}, ...f }];
    w.commitState(() => {});
    return w;
}
const sess = w => Object.values(w.Hs[0].sessDetails).map(d => [d.tc, d.tf, d.finT]);   // 차수마다 [초3, 자유, 자부담]

test('[순서] 차수에도 초3부터 채운다', () => {
    assert.deepEqual(sess(world()), [[20000, 0, 0], [10000, 10000, 0], [0, 20000, 0]]);
});

test('[순서] 자유수강권이 2차수부터인 일반 학생도 초3부터 채우고, 자유수강권은 지원기간에만 들어간다', () => {
    assert.deepEqual(sess(world({ startSess: 1 })), [[20000, 0, 0], [10000, 10000, 0], [0, 20000, 0]]);
});

test('[순서] 육아기 단축 초3 학생만 자유수강권부터 채운다', () => {
    assert.deepEqual(sess(world({ reason: 'CHILDCARE_REDUCED', endQ: 1, endSess: 1 })), [[0, 20000, 0], [0, 20000, 0], [20000, 0, 0]]);
});

// 2026-12-10 전에 청구한 차수는 자유수강권부터 채운 나눔 그대로 잠겨 있다(헌법 제5조 — 고치지 않는다).
test('[청구한 차수] 환불은 청구한 차수가 쓴 돈을 건드리지 않고 열린 차수의 돈에서 뺀다', () => {
    const w = world(), id = w.Hs[0].id;
    const lock = (c, f) => ({ [`${id}_바둑`]: { cho3Amt: c, freeAmt: f, selfAmt: 0, cho3Bk: 0, freeBk: 0, selfBk: 0 } });
    w.SysSet.closedSess = { '1_0': lock(0, 20000), '1_1': lock(10000, 10000) };
    w.recomputeAll();
    assert.deepEqual(sess(w), [[0, 20000, 0], [10000, 10000, 0], [20000, 0, 0]]);
    w.commitState(() => {
        const e = w.E[0];
        w.captureEnrollmentBaseline(e);
        e.refunds.push({ ty: 'STUDENT', sessIdx: 2, ah: 0, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
        w.updateFrozenSplit(e);
    });
    const s = w.computeRefundBudgetSplit(w.E[0], w.E[0].refunds[0]);
    assert.deepEqual(sess(w), [[0, 20000, 0], [10000, 10000, 0], [0, 0, 0]]);
    assert.deepEqual([s.cho3T, s.freeT, s.selfT], [20000, 0, 0], '예전: 자유수강권 20,000원 환불로 나왔다');
});

test('[순서] 1·2차수를 청구한 뒤 3차수를 포기하면 청구한 차수는 그대로, 환불 이력서 = 장부', () => {
    for (const locked of [0, 1, 2]) {
        const w = world(), before = sess(w);
        for (let k = 0; k < locked; k++) w.SysSet.closedSess[`1_${k}`] = w.sessLockSnapshot(1, k);
        w.commitState(() => {
            const e = w.E[0];
            w.captureEnrollmentBaseline(e);
            e.refunds.push({ ty: 'STUDENT', sessIdx: 2, ah: 0, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
            w.updateFrozenSplit(e);
        });
        const s = w.computeRefundBudgetSplit(w.E[0], w.E[0].refunds[0]);
        assert.deepEqual(sess(w), [before[0], before[1], [0, 0, 0]], `${locked}차수까지 청구`);
        assert.deepEqual([s.cho3T, s.freeT, s.selfT], [0, 20000, 0], `${locked}차수까지 청구`);
    }
});
