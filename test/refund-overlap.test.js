/* ==========================================================================
   이미 포기 환불한 강좌에 환불을 또 넣을 때 (2026-12-02)

   예전 결함: 1차수 2시수 수강 후 포기(청구 50,000) → 1차수 마감 → 2차수 포기를 또 넣으면
   뒤 차수를 원래 요금으로 한 번 더 환불하고 넘친 몫을 앞 차수에서 깎아 분기 청구가 0원이 됐다.
   잠긴 1차수는 50,000 그대로라 자부담이 음수(-50,000)가 됐다.

   지켜야 할 성질
     O1 이미 포기한 강좌의 같은·뒤 차수 포기·일할 환불은 수강료 0원 — 이미 환불한 시수를 다시 환불하지 않는다.
        잠긴 차수가 있어도 분기 청구액 = 차수별 청구액 합(자부담이 음수가 되지 않는다).
     O2 포기 시점을 앞으로 옮긴 두 번째 포기(3차 포기 뒤 1차 포기)는 1차 수강분만 남는다.
     O3 한 번만 포기한 강좌, 포기 전 결석 일할 → 뒤 차수 포기는 예전과 같다(실제 장부에 있는 입력).
     O4 화면: 교재/재료비 반환 없는 겹친 환불은 막고, 반환이 있으면 확인 후 그것만 넣는다.
        일괄 환불은 이미 포기한 학생을 빼고 몇 명 뺐는지 알린다.
   ⚠ 실제 commitState·addConsoleRef·applyBulkRefund를 부른다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const FEE = { t: 300000, b: 50000, m: 0, mh: '4,4,4', instTot: 285000, mgmtTot: 15000 };
function world() {
    const w = freshUi({ freeAnnual: 600000 }, ['app-ui-settle.js']);
    const orig = w.document.getElementById;
    w.document.getElementById = id => { const x = orig(id); x.style.setProperty = x.style.setProperty || (() => {}); return x; };
    w.save = () => {}; w.logActivity = () => {};
    w.C = { '가강좌': { 3: { ...FEE } } };
    w.F = [{ g: 5, b: 1, n: 1, name: '학생', startQ: 1, startSess: 0, courses: {} }];
    w.E = [{ g: 5, b: 1, n: 1, name: '학생', q: 3, course: '가강좌', refunds: [], adjusts: [], seq: 0 }];
    w.commitState(() => {});
    return w;
}
const refund = (w, ty, sIdx, ah, bkRefTy = 'NONE') => w.commitState(() => {
    const e = w.E[0];
    w.captureEnrollmentBaseline(e);
    e.refunds.push({ sessIdx: sIdx, ty, ah, reqBk: false, bkRefTy, bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
    w.updateFrozenSplit(e);
});
const lock = (w, s) => { w.SysSet.closedSess[`3_${s}`] = w.sessLockSnapshot(3, s); w.commitState(() => {}); };
const h = w => w.Hs.find(x => x.q === 3 && x.c === '가강좌');
const charge = w => { const x = h(w); return x.tc + x.tf + x.finT; };
const sessSum = w => Object.values(h(w).sessDetails).reduce((a, d) => a + d.tc + d.tf + d.finT, 0);
const sess = w => Object.values(h(w).sessDetails).map(d => d.tT);

test('[O1] 포기 → 1차수 마감 → 뒤 차수 포기를 또 넣어도 이미 환불한 시수는 다시 환불하지 않는다', () => {
    for (const [s2, ah2, ty2] of [[1, 1, 'STUDENT'], [2, 1, 'STUDENT'], [0, 3, 'STUDENT'], [1, 2, 'DISEASE'], [2, 4, 'DISEASE']]) {
        const w = world();
        refund(w, 'STUDENT', 0, 2);                 // 1차수 2시수 듣고 포기 → 1차수 절반(50,000)
        assert.equal(charge(w), 50000);
        lock(w, 0);
        const locked = JSON.stringify(sess(w));
        refund(w, ty2, s2, ah2);
        const tag = `${ty2} ${s2 + 1}차 ${ah2}시수`;
        assert.equal(w.E[0].refunds[1].rt, 0, `${tag}: 두 번째 환불이 수강료를 또 환불했다`);
        assert.equal(charge(w), 50000, `${tag}: 분기 청구액이 바뀌었다`);
        assert.equal(sessSum(w), charge(w), `${tag}: 분기 청구 ≠ 차수별 합(자부담 음수)`);
        assert.equal(JSON.stringify(sess(w)), locked, `${tag}: 잠긴 차수가 바뀌었다`);
        assert.ok(h(w).finT >= 0, `${tag}: 자부담 음수`);
    }
});

test('[O2] 3차 포기 뒤 1차 포기를 넣으면 1차 수강분만 남는다', () => {
    const w = world();
    refund(w, 'STUDENT', 2, 2);                     // 3차 2시수 → 1·2차 전부 + 3차 절반
    assert.equal(charge(w), 250000);
    refund(w, 'STUDENT', 0, 1);                     // 1차 1시수 듣고 포기 → 1차의 1/3
    assert.equal(charge(w), 33330);
    assert.equal(sessSum(w), charge(w));
});

test('[O3] 한 번 포기·결석 일할 뒤 포기는 예전과 같다', () => {
    const w = world();
    refund(w, 'STUDENT', 1, 0);                     // 2차 시작 전 포기 → 1차만
    assert.equal(charge(w), 100000);
    const w2 = world();
    w2.M = { '가강좌': { 3: { inst_m: 96000, mgmt_m: 4000 } } };
    refund(w2, 'DISEASE', 0, 1);                    // 1차 결석 1시수(단가 25,000)
    refund(w2, 'STUDENT', 2, 2);                    // 3차 2시수 듣고 포기
    assert.equal(w2.E[0].refunds[0].rt, 25000);
    assert.equal(w2.E[0].refunds[1].rt, 50000);     // 3차의 절반(뒤 차수 없음)
    assert.equal(charge(w2), 225000);
    assert.equal(sessSum(w2), charge(w2));
});

function consoleWorld() {
    const w = world();
    const els = {};
    const el = id => (els[id] = els[id] || { id, value: '', innerHTML: '', disabled: false, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => null, querySelectorAll: () => [] });
    w.$ = el; w.val = id => el(id).value;
    w.document.querySelector = sel => (sel.includes('c_ref_mode') ? { value: 'carry' } : null);
    w.isFullyLocked = () => false;
    w.alerts = []; w.showAlert = m => { w.alerts.push(m); };
    w.confirms = []; w.confirmAnswer = true; w.showConfirm = async m => { w.confirms.push(m); return w.confirmAnswer; };
    w.cActiveEIdx = 0; w.cUid = w.uid(5, 1, 1, '학생');
    w.form = (ty, idx, ah, bk) => { el('c_ref_ty').value = ty; el('c_ref_idx').value = String(idx); el('c_ref_ah').value = String(ah); el('c_ref_bk_ty').value = bk; };
    return w;
}

test('[O4] 콘솔: 반환 없는 겹친 환불은 막고, 교재비 반환이 있으면 확인 후 그것만 넣는다', async () => {
    const w = consoleWorld();
    w.form('STUDENT', 0, 2, 'NONE');
    await w.addConsoleRef();
    assert.equal(w.E[0].refunds.length, 1);
    // 같은 차수 포기 다시 → 막힘
    w.form('STUDENT', 0, 3, 'NONE');
    await w.addConsoleRef();
    assert.equal(w.E[0].refunds.length, 1, '겹친 포기를 막지 않았다');
    assert.match(w.alerts.pop(), /이미 1차에서 포기 환불했습니다[\s\S]*삭제하고 다시 넣어/);
    // 뒤 차수 일할 → 막힘, 포기한 차수의 일할은 허용
    w.form('DISEASE', 1, 1, 'NONE');
    await w.addConsoleRef();
    assert.equal(w.E[0].refunds.length, 1);
    assert.equal(w.refundOverlap(w.E[0], 'DISEASE', 0, 'NONE'), null);
    assert.equal(w.refundOverlap(w.E[0], 'BEFORE', 0, 'NONE'), null);
    // 교재비 전액 반환과 함께 → 확인 후 교재비만
    w.form('STUDENT', 1, 0, 'FULL');
    w.confirmAnswer = false;
    await w.addConsoleRef();
    assert.equal(w.E[0].refunds.length, 1, '확인을 거절했는데 넣었다');
    w.confirmAnswer = true;
    await w.addConsoleRef();
    assert.equal(w.E[0].refunds.length, 2);
    assert.match(w.confirms.find(m => /교재\/재료비 반환만/.test(m)), /수강료는 0원/);
    assert.equal(w.E[0].refunds[1].rt, 0);
    assert.equal(w.E[0].refunds[1].rb, 50000);
    assert.equal(charge(w), 50000);
});

test('[O4] 일괄 환불: 이미 포기한 학생은 빼고 몇 명 뺐는지 알린다', async () => {
    const w = consoleWorld();
    w.E.push({ g: 5, b: 1, n: 2, name: '둘째', q: 3, course: '가강좌', refunds: [], adjusts: [], seq: 0 });
    w.commitState(() => {});
    refund(w, 'STUDENT', 0, 2);                     // 첫째는 이미 포기
    w.curCrsQ = 3; w.curCrsName = '가강좌'; w.curCrsIsExact = true;
    const ids = [w.uid(5, 1, 1, '학생'), w.uid(5, 1, 2, '둘째')];
    w.document.querySelectorAll = sel => (sel.includes('crs-stu-chk') ? ids.map(value => ({ value })) : []);
    w.$('bulk_ref_ty').value = 'STUDENT'; w.$('bulk_ref_idx').value = '1'; w.$('bulk_ref_ah').value = '0';
    w.$('bulk_ref_bk_ty').value = 'NONE'; w.$('bulk_ref_mode').value = 'carry';
    await w.applyBulkRefund();
    assert.equal(w.E[0].refunds.length, 1, '이미 포기한 학생에게 또 넣었다');
    assert.equal(w.E[1].refunds.length, 1);
    assert.match(w.confirms.pop(), /이미 포기 환불한 1명은 뺐습니다/);
    // 모두 이미 포기했으면 확인창 없이 안내만
    const n = w.confirms.length;
    await w.applyBulkRefund();
    assert.equal(w.confirms.length, n);
    assert.match(w.alerts.pop(), /2명 모두 이 강좌를 이미 포기 환불했습니다/);
});
