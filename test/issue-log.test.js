/* ==========================================================================
   발행 이력 1단계 (2026-12-01) — 설계: 설계_발행이력.md

   지켜야 할 성질
     I1 서식을 만들면 기록이 생기고, 같은 숫자로 다시 만들면 새 기록 없이 시각만 더한다
     I2 발행 직후 "지난 발행 이후 바뀐 것"은 0건, 편집하면 바뀐 학생·강좌를 센다
     I3 되돌리기(작업 기록)로 편집을 취소해도 발행 기록은 남는다
     I4 백업 → 복구 → 새로고침 뒤에도 발행 기록이 그대로다
     I5 다시 받기는 그때 숫자 그대로(서식 코드·장부가 바뀌어도)
     I6 실제 사례: 두 강좌 환불 → 수납요구서 발행 → 상계 → 수납요구서 발행 → 영어 환불이면,
        지난 발행 대비 영어 자부담 변화는 −15,880 계열(중간 상계분을 이중으로 세지 않음)
   ⚠ 앱의 진짜 export 함수·commitState를 부른다. 파일 저장(XL.download·XLSX.writeFile)만 붙잡는다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine, backupText, simulateRestore, simulateReload } = require('./harness');

const FILES = ['app-db.js', 'app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js'];

function world(sys = {}) {
    const w = freshEngine({ freeAnnual: 600000, ...sys }, FILES);
    w.save = () => {}; w.logActivity = () => {}; w.showAlert = () => {}; w.showToast = () => {};
    w.APP_VERSION = 'test';
    w.downloads = [];
    w.XL.download = (model, name) => { w.downloads.push({ name, model: JSON.parse(JSON.stringify(model)) }); return Promise.resolve(); };
    w.XLSX = { utils: { book_new: () => ({ s: [] }), json_to_sheet: rows => ({ rows: JSON.parse(JSON.stringify(rows)) }), book_append_sheet: (wb, ws, n) => wb.s.push({ n, rows: ws.rows }) },
        writeFile: (wb, name) => w.downloads.push({ name, sheets: wb.s }) };
    w.document.querySelectorAll = () => [];
    w.val = id => (id === 'p_sInvoice' ? 'ALL' : '');
    return w;
}
const FEE = { t: 300000, b: 50000, m: 0, mh: '4,4,4', instTot: 285000, mgmtTot: 15000 };
function caseWorld() {
    // 사례와 같은 모양: 자유수강권 학생, 4분기 강좌 3개, 자유 한도가 모자라 자부담이 있는 상태
    const w = world({ freeAnnual: 200000 });
    w.C = { '과학실험(A)': { 4: { ...FEE } }, '로봇과학(A)': { 4: { ...FEE } }, '영어(A)': { 4: { ...FEE } } };
    w.F = [{ g: 5, b: 1, n: 1, name: '학생', startQ: 1, startSess: 0, courses: {} }];
    w.E = ['로봇과학(A)', '영어(A)', '과학실험(A)'].map((c, i) => ({ g: 5, b: 1, n: 1, name: '학생', q: 4, course: c, refunds: [], adjusts: [], seq: i }));
    w.gQ = 4;
    w.commitState(() => {});
    return w;
}
const refund = (w, course) => w.commitState(() => {
    const e = w.E.find(x => x.course === course);
    w.captureEnrollmentBaseline(e);
    e.refunds.push({ sessIdx: 0, ty: 'BEFORE', ah: 0, bkRefTy: 'FULL', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
    w.updateFrozenSplit(e);
});
const issueEdu = w => { w.buildEduTabs(); w.exEdu(); };
const selfOf = (w, course) => { const h = w.Hs.find(x => x.c === course && x.q === 4); return h.finT + h.finB + (h.finM || 0); };

test('[I1] 서식을 만들면 기록, 같은 숫자로 다시 만들면 시각만 더한다', () => {
    const w = caseWorld();
    w.exInvoice();
    assert.equal(w.issueLog.length, 1);
    assert.equal(w.issueLog[0].form, 'INVOICE');
    w.exInvoice();
    assert.equal(w.issueLog.length, 1, '같은 숫자인데 새 기록을 만들었다');
    assert.equal(w.issueLog[0].at.length, 2);
    w.val = id => (id === 'p_sInvoice' ? '1' : '');
    w.exInvoice();
    assert.equal(w.issueLog.length, 2, '"1차수만"은 다른 서류로 따로 기록해야 한다');
    issueEdu(w); w.exRef();
    assert.deepEqual(JSON.parse(JSON.stringify(w.issueLog.map(r => r.form))), ['INVOICE', 'INVOICE', 'EDU']);   // 환불이 없으면 이력서는 만들어지지 않는다
});

test('[I2] 발행 직후 차이 0, 편집하면 바뀐 것을 센다', () => {
    const w = caseWorld();
    issueEdu(w);
    const rec = w.latestSubmittedIssue('EDU', 4, 'ALL');
    assert.ok(w.issueSnapshotDiff(rec.snap, w.issueSnapshot(4)).same);
    refund(w, '과학실험(A)');
    const d = w.issueSnapshotDiff(rec.snap, w.issueSnapshot(4));
    assert.equal(d.same, false);
    assert.equal(d.refundsAdded.length, 1);
    assert.ok(d.changed.some(c => c.c === '과학실험(A)'));
});

test('[I3] 되돌리기로 편집을 취소해도 발행 기록은 남는다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    issueEdu(w);
    assert.equal(w.issueLog.length, 1);
    // 작업 기록 창 대신 같은 동작(undoTo)을 직접 부른다(undoLastAction은 확인창·화면 갱신을 띄운다)
    w.updateUndoButton = () => {};
    assert.ok(w.undoTo(w.undoPos - 1), '되돌릴 작업이 없다');
    assert.equal(w.E.find(e => e.course === '과학실험(A)').refunds.length, 0, '되돌리기가 환불을 취소하지 못했다');
    assert.equal(w.issueLog.length, 1, '되돌리기가 발행 기록까지 지웠다');
});

test('[I4] 백업 → 복구 → 새로고침 뒤에도 발행 기록이 그대로다', async () => {
    const w = caseWorld();
    issueEdu(w); w.exInvoice();
    const before = JSON.stringify(w.issueLog);
    const { saved } = await simulateRestore(backupText(w));
    const w2 = await simulateReload(saved);
    assert.equal(JSON.stringify(w2.issueLog), before);
});

test('[I5] 다시 받기는 그때 숫자 그대로 — 장부가 바뀐 뒤에도', async () => {
    const w = caseWorld();
    w.exInvoice();
    const first = w.downloads[0].model.sheets;
    refund(w, '영어(A)');
    w.downloads = [];
    await w.redownloadIssue(w.issueLog[0].id);
    assert.equal(JSON.stringify(w.downloads[0].model.sheets), JSON.stringify(first));
    assert.equal(w.issueLog.length, 1, '다시 받기가 새 기록을 만들었다');
});

test('[I6] 실제 사례: 중간에 낸 수납 서류를 기준으로 정정분이 정확하다', () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)'); refund(w, '로봇과학(A)');
    issueEdu(w);                                              // ① 두 강좌 환불 뒤 수납요구서 발행
    const engBefore = selfOf(w, '영어(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });   // ② 상계
    const engOffset = selfOf(w, '영어(A)');
    assert.ok(engOffset < engBefore, '상계로 영어 자부담이 줄어야 사례와 같은 모양이다');
    issueEdu(w);                                              // ② 상계 뒤 수납요구서 정정 발행
    refund(w, '영어(A)');                                     // ③ 영어 환불
    const rec = w.latestSubmittedIssue('EDU', 4, 'ALL');
    const d = w.issueSnapshotDiff(rec.snap, w.issueSnapshot(4));
    const eng = d.changed.find(c => c.c === '영어(A)');
    const selfIdx = [11, 12, 13];
    const sum = r => selfIdx.reduce((a, i) => a + r[i], 0);
    assert.equal(sum(eng.before), engOffset, '기준이 중간(상계 뒤) 발행이 아니다');
    assert.equal(sum(eng.before) - sum(eng.after), engOffset, '영어 환불로 돌려줄 자부담은 상계 뒤 금액이어야 한다(이중 반환 방지)');
});
