/* ==========================================================================
   잠긴 차수를 고칠 때 푸는 범위 (2026-12-09, 헌법 제5조 5항 · 제6조)

   [결함] 잠긴(청구한) 강좌를 고칠 때 시스템이 작업 종류를 보고 풀 차수를 정하는데, 조정류는 늘
   '마지막 차수'만, 개시전(전액) 환불도 마지막 차수만(일부만 잠겼으면 아예 안) 풀었다. 그런데
     · 교재비·재료비는 첫 차수에 청구되고, 마지막 차수보다 큰 감액 조정은 앞 차수까지 빠지고,
     · 개시전(전액) 환불은 분기 전체 수강료를 앞 차수부터 뺀다.
   잠긴 앞 차수는 잠금 자료를 그대로 재생하므로, 분기 청구액은 줄었는데 차수별 교육비 청구서와
   '이전 차수 정정분'에는 그만큼이 빠지지 않았다(과다 청구).
   [원칙] 조정은 정산의 정정이라(제6조) 청구 뒤 조정은 그 분기 정산을 첫 차수부터 다시 한다 —
   조정·일괄 조정·조정 초기화·개별공제·조정 기록 삭제는 첫 차수부터 푼다. 개시전(전액) 환불도
   분기 전체라 첫 차수부터. 포기·일할 환불은 정산 뒤의 사건이라 그 차수부터(그대로).
   [검사] "시스템이 정한 범위로 풀고 고친 결과 = 잠금이 없을 때 같은 작업의 결과" — 차수별로 1원까지.
   ⚠ 잠그기·풀기는 앱의 진짜 함수(recordInvoiceIssue·unlockForEdit·askUnlock·refundUnlockFrom)로 한다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

function world({ billed = 3, g = 5 } = {}) {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-settle.js']);
    w.save = () => {}; w.logActivity = () => {}; w.showToast = () => {}; w.showAlert = () => {};
    w.showConfirm = async () => true; w.renderSetTabs = () => {};
    w.showChoice = async () => 'ok';   // 잠금 해제 창 [결재받았어요](2026-12-14) = 예전 [풀기]
    w.C = { '바둑': { 4: { t: 120000, b: 20000, m: 0, mh: '4,4,4', instTot: 120000, mgmtTot: 0 } } };
    w.E = [{ q: 4, g, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }];
    w.F = g === 5 ? [{ g: 5, b: 1, n: 1, name: '가', startQ: 1, startSess: 0, courses: {} }] : [];
    w.SysSet.freeAnnual = 100000;                  // 지원금이 모자라 수강료·교재비 중 어디에 먼저 가는지가 금액을 가른다
    w.gQ = 4;
    w.commitState(() => {});
    for (let N = 1; N <= billed; N++) w.recordInvoiceIssue(4, N, [], null, null);
    return w;
}
const view = w => JSON.stringify(w.Hs.map(h => [h.c, h.sT, h.sB, h.tc, h.bc, h.tf, h.bf, h.finT, h.finB,
    [0, 1, 2].map(i => { const d = h.sessDetails[i]; return [d.tT, d.tB, d.tc, d.bc, d.tf, d.bf, d.finT, d.finB]; })]));
const sessSum = w => { const h = w.Hs[0]; return [0, 1, 2].reduce((a, i) => a + h.sessDetails[i].tT + h.sessDetails[i].tB, 0); };

// 잠긴 장부와 잠금이 없는 장부에 같은 작업을 하고 비교한다. 잠긴 쪽은 작업 전에 시스템이 정한 범위로 푼다.
async function compare(edit, unlock, opts) {
    const locked = world(opts), open = world({ ...opts, billed: 0 });
    await unlock(locked);
    locked.commitState(() => edit(locked)); open.commitState(() => edit(open));
    return { locked, open };
}
const adj = (amtT, amtB) => w => w.E[0].adjusts.push({ title: '조정', amtT, amtB, amtM: 0 });
const refund = r => w => { const e = w.E[0]; w.captureEnrollmentBaseline(e); e.refunds.push({ sessIdx: 0, ah: 0, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0, ...r }); w.updateFrozenSplit(e); };
const viaAdjust = w => w.unlockForEdit(4, '바둑', '조정');
const viaRefund = (ty, si = 0) => w => w.askUnlock(4, w.refundUnlockFrom(4, '바둑', ty, si), '환불');

const CASES = [
    ['교재비 감액 조정', adj(0, -10000), viaAdjust],
    ['마지막 차수보다 큰 수강료 감액 조정', adj(-50000, 0), viaAdjust],
    ['마지막 차수 안의 수강료 감액 조정', adj(-10000, 0), viaAdjust],
    ['수강료 증액 조정', adj(30000, 0), viaAdjust],
    ['개별공제 순서 변경(교재비 먼저)', w => { w.E[0].overrideFree = 'B,T'; }, viaAdjust],
    ['개시전(전액) 환불 — 1~3차수 청구', refund({ ty: 'BEFORE' }), viaRefund('BEFORE')],
    ['포기 환불 2차수 — 그 차수부터', refund({ ty: 'STUDENT', sessIdx: 1, ah: 0 }), viaRefund('STUDENT', 1)],
];
CASES.forEach(([name, edit, unlock]) => {
    test(`[잠금 풀기 범위] ${name}: 잠긴 채 고친 결과 = 잠금 없이 고친 결과`, async () => {
        const { locked, open } = await compare(edit, unlock);
        assert.equal(view(locked), view(open));
        assert.equal(sessSum(locked), locked.Hs[0].sT + locked.Hs[0].sB, '차수별 청구 합계 = 분기 청구액');
    });
});

test('[잠금 풀기 범위] 개시전(전액) 환불 — 1~2차수만 청구해도 잠긴 차수를 모두 푼다', async () => {
    const { locked, open } = await compare(refund({ ty: 'BEFORE' }), viaRefund('BEFORE'), { billed: 2 });
    assert.equal(view(locked), view(open));
    assert.equal(sessSum(locked), 20000, '수강료는 전부 빠지고 반환하지 않은 교재비만 남는다');
});

test('[잠금 풀기 범위] 조정은 첫 차수부터 묻고 풀며, 바뀐 몫은 정정분으로 잡힌다', async () => {
    const w = world();
    let asked = '';
    w.showChoice = async m => { asked = m; return 'ok'; };
    await w.unlockForEdit(4, '바둑', '조정');
    assert.match(asked, /4분기 1~3차수는 청구서를 발행해서 잠겨/);
    assert.equal(Object.keys(w.SysSet.closedSess).length, 0);
    w.commitState(() => adj(-50000, 0)(w));
    assert.ok(w.invoiceIssuePlan(4).corr.length > 0, '수강료 감액이 이전 차수 정정분으로(교육비 청구서는 수강료만 — 교재비는 수납요구서)');
});

// ── [2026-12-10] 환불이 그 차수보다 앞 차수의 청구액까지 바꾸는 경우 — 바뀌는 첫 차수부터 푼다 ──────────
// 실제 화면 함수(addConsoleRef·delConsoleHist)로 넣고 지운다. 입력칸만 흉내 낸다.
function fillRefund(w, v) {
    const $0 = w.$;
    w.val = id => (id in v ? String(v[id]) : '');
    w.$ = id => (id in v ? { value: String(v[id]) } : ($0 ? $0(id) : null));
    w.cActiveEIdx = 0; w.cEnrolls = [0]; w.document.querySelector = () => null;
}
const quit3 = { c_ref_idx: 2, c_ref_ty: 'STUDENT', c_ref_ah: 0, c_ref_bk_ty: 'NONE' };
async function viaScreen(opts, input, before = () => {}) {
    const locked = world({ ...opts, billed: 0 }), open = world({ ...opts, billed: 0 });
    [locked, open].forEach(w => w.commitState(() => before(w)));
    for (let N = 1; N <= 2; N++) locked.recordInvoiceIssue(4, N, [], null, null);
    let asked = ''; locked.showChoice = async m => { asked += m; return 'ok'; };
    for (const w of [locked, open]) { fillRefund(w, input); await w.addConsoleRef(); }
    return { locked, open, asked: () => asked };
}
[5, 6].forEach(g => test(`[잠금 풀기 범위] 3차수 포기 + 교재비 반환: 1차수 교재비까지 반영한다 (${g === 5 ? '자유수강권' : '일반'})`, async () => {
    const { locked, open, asked } = await viaScreen({ g }, { ...quit3, c_ref_bk_ty: 'FULL' });
    assert.equal(locked.E[0].refunds.length, 1);
    assert.equal(view(locked), view(open));
    assert.equal(locked.Hs[0].finB, 0, '예전: 자유수강권 학생은 교재비 자부담이 −20,000원');
    assert.equal(locked.Hs[0].sessDetails[0].tB, 0);
    assert.match(asked(), /1~2차수는 청구서를 발행해서 잠겨/);
}));
test('[잠금 풀기 범위] 감액 조정 강좌의 마지막 차수 포기: 감액이 청구서에서 사라지지 않는다', async () => {
    const { locked, open } = await viaScreen({ g: 6 }, quit3, adj(-10000, 0));
    assert.equal(view(locked), view(open));
    assert.equal(sessSum(locked), 90000, '수강료 120,000 − 조정 10,000 − 환불 40,000 + 교재비 20,000');
});
test('[잠금 풀기 범위] 교재비 반환 환불을 지워도 1차수 교재비가 되살아난다', async () => {
    const { locked, open } = await viaScreen({ g: 5 }, { ...quit3, c_ref_bk_ty: 'FULL' });
    for (let N = 1; N <= 3; N++) locked.recordInvoiceIssue(4, N, [], null, null);
    for (const w of [locked, open]) await w.delConsoleHist('ref', 0, 0);
    assert.equal(locked.E[0].refunds.length, 0);
    assert.equal(view(locked), view(open));
});
test('[잠금 풀기 범위] 앞 차수가 안 바뀌는 환불은 예전처럼 그 차수부터만 푼다', async () => {
    const { locked, asked } = await viaScreen({ g: 6 }, quit3);
    assert.equal(asked(), '', '1~2차수만 청구했으니 3차수 포기는 묻지 않는다');
    assert.equal(Object.keys(locked.SysSet.closedSess).join(), '4_0,4_1');
});
