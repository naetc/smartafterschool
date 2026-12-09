/* ==========================================================================
   조정이 있는 강좌의 환불 — 환불로 줄어든 몫에 조정을 섞지 않는다 (2026-12-09)

   이월 격리 환불(frozenSplit)은 "환불이 없었다면의 지원금(baseline)"에서 환불로 줄어든 몫만 벗겨 낸다.
   [결함] 줄어든 몫을 "요금표 수강료 − 지금 청구액"으로 셌다(updateFrozenSplit). 지금 청구액에는 조정이 들어 있어
     · 감액 조정이 있으면 조정액까지 환불로 세어 확정 지원금이 너무 작아졌고, 모자란 몫을 같은 분기 남은 한도에서
       다시 끌어와 **같은 학생의 다른 강좌 지원금이 줄었다**(환불 강좌만 바뀐다는 이월 격리가 깨짐),
     · 증액 조정이 있으면 환불액을 덜 세어 확정 지원금이 청구액보다 컸다.
   baseline은 "환불만 뺀(조정은 반영된)" 청구액 기준이므로(baselineChargeKey), 줄어든 몫도 그 청구액에서 센다.
   [발견] 2026-12-09 퍼즈 A16 seed 116 추적 중. 실제 장부 5개(환불 동결 강좌 95건)에는 조정이 함께 있는 강좌가 없다.
   ⚠ 환불은 앱과 같은 순서(captureEnrollmentBaseline → push → updateFrozenSplit)로 commitState 안에서 넣는다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine } = require('./harness');

function world({ cap, adjT }) {
    const w = freshEngine({ cho3Annual: cap, cho3H1Cap: cap });
    w.save = () => {};
    w.C = {
        '바둑': { 1: { t: 120000, b: 0, m: 0, mh: '4,4,4', unit: 1 } },   // 차수 40,000씩
        '미술': { 1: { t: 20000, b: 0, m: 0, mh: '4,4,4', unit: 1 } },
    };
    const en = (course, seq) => ({ q: 1, g: 3, b: 1, n: 1, name: '가', course, refunds: [], adjusts: [], seq });
    w.E = [en('바둑', 0), en('미술', 1)];
    w.E[0].adjusts.push({ title: '조정', amtT: adjT, amtB: 0, amtM: 0 });
    w.F = [];
    w.commitState(() => {});
    return w;
}
const refund = w => w.commitState(() => {
    const e = w.E[0];
    w.captureEnrollmentBaseline(e);
    e.refunds.push({ ty: 'DISEASE', sessIdx: 2, ah: 1, bkRefTy: 'NONE' });   // 3차수 1시수 = 10,000원
    w.updateFrozenSplit(e);
});
const cho3 = (w, c) => { const h = w.Hs.find(x => x.c === c); return h.tc + h.bc; };

test('[조정+환불] 감액 조정 강좌를 환불해도 같은 학생의 다른 강좌 지원금은 그대로다', () => {
    const w = world({ cap: 130000, adjT: -10000 });          // 바둑 110,000 + 미술 20,000 = 한도 130,000
    assert.equal(cho3(w, '바둑'), 110000); assert.equal(cho3(w, '미술'), 20000);
    refund(w);
    assert.equal(w.E[0].refunds[0].rt, 10000);
    assert.equal(w.E[0].frozenSplit.tc, 100000, '줄어든 몫 = 10,000원(환불)뿐 — 예전엔 조정 10,000원까지 20,000원');
    assert.equal(cho3(w, '바둑'), 100000);
    assert.equal(cho3(w, '미술'), 20000, '예전엔 바둑이 모자란 10,000원을 끌어가 미술이 10,000원 자부담이 됐다');
});

test('[조정+환불] 증액 조정 강좌를 환불하면 확정 지원금이 청구액을 넘지 않는다', () => {
    const w = world({ cap: 150000, adjT: 10000 });           // 바둑 130,000 + 미술 20,000 = 한도 150,000
    refund(w);
    assert.equal(w.E[0].frozenSplit.tc, 120000, '줄어든 몫 = 10,000원 — 예전엔 0원으로 세어 130,000원으로 남았다');
    assert.equal(cho3(w, '바둑'), 120000);
    assert.equal(cho3(w, '미술'), 20000);
});

test('[조정+환불] 조정이 없으면 예전과 같다', () => {
    const w = world({ cap: 140000, adjT: 0 });
    refund(w);
    assert.equal(w.E[0].frozenSplit.tc, 110000);
    assert.equal(cho3(w, '미술'), 20000);
});
