/* ==========================================================================
   청구서로 잠긴 차수를 고칠 때 "결재받았나요?" (2026-12-14)

   [왜] 예전 창은 "잠금을 풀까요?"만 물었다. 아직 행정실에 안 낸 청구서라면 [발행 취소]를 먼저 해야
        같은 차수를 다시 낼 수 있다는 것을 사용자가 알아야 했다. 사용자가 아는 사실 하나만 묻는다.
   · [결재받았어요] → 청구 기록은 그대로, 잠금만 푼다. 바뀐 금액은 다음 청구서의 '이전 차수 정정분'.
   · [아직 안 냈어요] → 그 청구서 발행을 시스템이 취소한다(기록·잠금이 함께 풀려 같은 차수를 다시 낸다).
     취소는 가장 최근 청구서부터만 되므로, 그 뒤에 다른 청구서가 나갔으면 아무것도 바꾸지 않고 이유를 알린다.
   [검사] 앱의 진짜 recordInvoiceIssue·askUnlock·invoiceIssuePlan을 쓴다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

function world() {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-settle.js']);
    w.save = () => {}; w.logActivity = () => {}; w.showToast = () => {};
    w.alerts = []; w.showAlert = m => w.alerts.push(m);
    w.choices = []; w.answer = 'ok'; w.showChoice = async m => { w.choices.push(m); return w.answer; };
    w.showConfirm = async () => true; w.renderSetTabs = () => {}; w.renderIssueLog = () => {}; w.renderIssueStatus = () => {};   // 4·5스텝 화면 그리기는 이 검사와 무관(다른 잠금 테스트와 같음)
    const fee = { t: 120000, b: 0, m: 0, mh: '4,4,4', instTot: 120000, mgmtTot: 0 };
    w.C = { '바둑': { 3: { ...fee }, 4: { ...fee } } };
    w.E = [3, 4].map(q => ({ q, g: 5, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }));
    w.F = []; w.gQ = 4;
    w.commitState(() => {});
    return w;
}
const closed = w => Object.keys(w.SysSet.closedSess || {}).sort().join(',');
const invs = w => w.issueLog.filter(r => r.form === 'INV').map(r => `${r.q}-${r.sess}`).join(',');

test('[결재받았나요] 결재받았어요: 청구 기록은 그대로 두고 잠금만 푼다(다음 청구는 2차수)', async () => {
    const w = world();
    w.recordInvoiceIssue(4, 1, [], null, null);
    assert.equal(closed(w), '4_0');
    assert.equal(await w.askUnlock(4, 0, '조정'), true);
    assert.match(w.choices[0], /4분기 1차수 청구서\(.*발행\)를 행정실에서 결재받았나요/);
    assert.equal(closed(w), '');
    assert.equal(invs(w), '4-1');
    assert.equal(w.invoiceIssuePlan(4).N, 2);
});

test('[결재받았나요] 아직 안 냈어요: 그 청구서 발행을 취소해 같은 차수를 다시 낼 수 있다', async () => {
    const w = world();
    w.recordInvoiceIssue(4, 1, [], null, null);
    w.answer = 'alt';
    assert.equal(await w.askUnlock(4, 0, '조정'), true);
    assert.equal(invs(w), '', '발행 기록이 지워진다');
    assert.equal(closed(w), '', '잠금도 풀린다');
    assert.equal(w.invoiceIssuePlan(4).N, 1, '다시 1차수부터 발행');
});

test('[결재받았나요] 1·2차수를 잠근 청구서가 둘이면 둘 다 묻고, 아직 안 냈으면 둘 다 취소한다', async () => {
    const w = world();
    w.recordInvoiceIssue(4, 1, [], null, null);
    w.recordInvoiceIssue(4, 2, [], null, null);
    w.answer = 'alt';
    assert.equal(await w.askUnlock(4, 0), true);
    assert.match(w.choices[0], /1차수 청구서.*, 4분기 2차수 청구서/);
    assert.equal(invs(w), '');
    assert.equal(closed(w), '');
});

test('[결재받았나요] 그 뒤에 다른 청구서가 나갔으면 취소하지 않고 이유와 할 일을 알린다', async () => {
    const w = world();
    w.gQ = 3; w.recordInvoiceIssue(3, 1, [], null, null);
    w.gQ = 4; w.recordInvoiceIssue(4, 1, [], null, null);
    const before = [invs(w), closed(w)];
    w.answer = 'alt';
    assert.equal(await w.askUnlock(3, 0, '조정'), false);
    assert.deepEqual([invs(w), closed(w)], before, '아무것도 바뀌지 않는다');
    assert.match(w.alerts[0], /4분기 1차수 청구서.*가장 최근 것부터/s);
});

test('[결재받았나요] 닫으면 그대로다', async () => {
    const w = world();
    w.recordInvoiceIssue(4, 1, [], null, null);
    w.answer = null;
    assert.equal(await w.askUnlock(4, 0), false);
    assert.equal(closed(w), '4_0');
    assert.equal(invs(w), '4-1');
});
