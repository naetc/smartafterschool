/* ==========================================================================
   4스텝 '청구 잠금' 차수 칸: 잠김 / 풀림(청구했다가 푼 차수) / 청구 안 함 (2026-12-09)

   예전에는 청구했다가 푼 차수도 "아직 청구하지 않은 차수"로 안내했다.
   다시 잠그는 버튼은 두지 않는다 — 발행 = 마감이라 다음 청구서를 낼 때 다시 잠긴다(헌법 제5조 5항).
   ⚠ 청구·풀기는 앱의 진짜 함수(recordInvoiceIssue·unlockFromStep4)로 한다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

test('[4스텝 잠금 칸] 1~2차수 청구 뒤 2차수부터 풀면: 1차 잠김 · 2차 풀림(청구함) · 3차 청구 안 함', async () => {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-settle.js']);
    w.save = () => {}; w.logActivity = () => {}; w.showToast = () => {}; w.showAlert = () => {};
    w.showConfirm = async () => true;
    w.showChoice = async () => 'ok';   // 잠금 해제 창 [결재받았어요](2026-12-14) = 예전 [풀기]
    w.C = { '바둑': { 4: { t: 120000, b: 0, m: 0, mh: '4,4,4', instTot: 120000, mgmtTot: 0 } } };
    w.E = [{ q: 4, g: 5, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }];
    w.F = []; w.gQ = 4;
    w.el('closeSessChecks').style.setProperty = () => {};
    w.commitState(() => {});
    w.recordInvoiceIssue(4, 1, [], null, null);
    w.recordInvoiceIssue(4, 2, [], null, null);
    await w.unlockFromStep4(4, 1);
    w.renderSetTabs();
    const html = w.el('closeSessChecks').innerHTML;
    const cells = html.split(/(?=<button|<span class="small)/).slice(1);
    assert.equal(cells.length, 3);
    assert.match(cells[0], /🔒 1차/);
    assert.match(cells[1], /🔓 2차 풀림/);
    assert.match(cells[1], /다음 청구서에 '이전 차수 정정분'으로 실리고, 그때 다시 잠깁니다/);
    assert.match(cells[2], /title="아직 청구하지 않은 차수/);
    assert.doesNotMatch(cells[1], /아직 청구하지 않은/, '청구한 차수를 청구 안 했다고 안내하지 않는다');
});
