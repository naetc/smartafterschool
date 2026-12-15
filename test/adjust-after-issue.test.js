/* ==========================================================================
   조정은 수납요구서를 내기 전에만 (2026-12-15 사용자 결정, 헌법 제6조)

   조정 = 수납요구서를 내기 전에 강좌값·학생별 요금을 정하는 일. 환불 = 낸 뒤 돌려주는 일.
   그래서 조정은 2스텝, 환불은 4스텝에서 하고, 이미 낸 수납요구서에 실린 학생·강좌는 조정할 수 없다.

   지켜야 할 성질
     G1 수납요구서를 내기 전에는 조정할 수 있다
     G2 낸 뒤에는 실린 학생의 조정(학생 창·강좌 창 줄·일괄·초기화·조정 기록 삭제)이 모두 막히고 장부가 그대로다.
        안내에는 이유와 다음 할 일(환불 / 발행 취소)이 있다
     G3 낸 뒤에 추가된 학생은 조정할 수 있다 — 다음 [수납요구서 발행]에 그 요금으로 실린 뒤로는 막힌다
     G4 낸 뒤에도 환불은 된다
     G5 [발행 취소]하면 다시 조정할 수 있다
     G6 스냅샷이 없는 예전 발행 기록은 그 분기 전체를 실린 것으로 본다
   ⚠ 앱의 진짜 발행(issueEnroll)·조정 함수·commitState를 부른다. 파일 저장과 선택창만 붙잡는다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const FEE = { t: 360000, b: 40000, m: 0, mh: '4,4,4', instTot: 360000, mgmtTot: 0 };

function world() {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-settle.js']);
    const orig = w.document.getElementById;   // 하네스 DOM에 없는 style.setProperty만 채운다(unlock-keeps-input과 같음)
    w.document.getElementById = id => { const x = orig(id); x.style.setProperty = x.style.setProperty || (() => {}); return x; };
    w.save = () => {}; w.logActivity = () => {}; w.showToast = () => {};
    w.APP_VERSION = 'test';
    w.XL.download = () => Promise.resolve();
    w.showChoice = async () => 'ok';
    w.showConfirm = async () => true;
    w.alerts = []; w.showAlert = m => { w.alerts.push(String(m)); return Promise.resolve(); };
    w.C = { '가강좌': { 3: { ...FEE } } };
    w.M = { '가강좌': { 3: { inst_m: 120000, mgmt_m: 0, unit: 1 } } };
    w.E = ['갑', '을'].map((nm, i) => ({ g: 5, b: 1, n: i + 1, name: nm, q: 3, course: '가강좌', refunds: [], adjusts: [], seq: 0 }));
    w.gQ = 3;
    w.issueLog = [];
    w.commitState(() => {});

    const els = {};
    const el = id => (els[id] = els[id] || { id, value: '', innerHTML: '', disabled: false, dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } });
    w.$ = el; w.val = id => el(id).value;
    w.checked = new Set();
    w.document.querySelector = () => null;
    w.document.querySelectorAll = sel => (sel.includes('crs-stu-chk') ? [...w.checked].map(v => ({ value: v })) : []);
    w.renderConsole = () => {}; w.renderCourseModalBody = () => {};
    w.curCrsQ = 3; w.curCrsName = '가강좌'; w.curCrsIsExact = true;
    return w;
}
const idOf = (w, nm) => { const e = w.E.find(x => x.name === nm); return w.uid(e.g, e.b, e.n, e.name); };
const pick = (w, nm) => { w.cActiveEIdx = w.E.findIndex(x => x.name === nm); w.cUid = idOf(w, nm); };
const consoleAdj = async (w, nm, amtB = -40000) => {
    pick(w, nm);
    w.$('c_adj_title').value = '교재 있음'; w.$('c_adj_t').value = '0'; w.$('c_adj_b').value = String(amtB);
    await w.addConsoleAdj();
};
const nAdj = (w, nm) => w.E.find(x => x.name === nm).adjusts.length;
const blockedMsg = w => w.alerts.find(m => m.includes('수납요구서를 이미 냈습니다'));

test('[G1] 수납요구서를 내기 전에는 조정할 수 있다', async () => {
    const w = world();
    await consoleAdj(w, '갑');
    assert.equal(nAdj(w, '갑'), 1);
    assert.equal(blockedMsg(w), undefined);
});

test('[G2] 낸 뒤에는 실린 학생의 조정이 어느 길로든 막히고 장부가 그대로다', async () => {
    const w = world();
    await consoleAdj(w, '갑');                          // 내기 전 조정(교재 있음)
    await w.issueEnroll();
    assert.ok(w.latestIssueFor(3, 'ENR'), '수납요구서 발행이 기록돼야 한다');
    const before = JSON.stringify(w.E);

    await consoleAdj(w, '을');                           // 학생 창
    const msg = blockedMsg(w);
    assert.ok(msg, '막을 때 이유를 알려야 한다');
    assert.match(msg, /환불/); assert.match(msg, /발행 취소/);

    const id = idOf(w, '을');
    w.$(`inl_t_${id}`).value = '-10000';                 // 강좌 창 줄 조정
    await w.applyInlineAdjustment(id);
    w.$('bulk_adj_t').value = '-10000'; w.checked = new Set([id]);   // 강좌 창 일괄 조정
    await w.applyBulkAdjustment();
    w.checked = new Set([idOf(w, '갑')]);                // 조정 초기화
    await w.resetBulkAdjustment();
    pick(w, '갑');                                       // 조정 기록 삭제
    await w.delConsoleHist('adj', 0);

    assert.equal(JSON.stringify(w.E), before, '막힌 조정이 장부를 바꿨다');
    assert.equal(w.alerts.filter(m => m.includes('수납요구서를 이미 냈습니다')).length, 5);
});

test('[G3] 낸 뒤에 추가된 학생은 조정할 수 있고, 다음 발행에 실리면 막힌다', async () => {
    const w = world();
    await w.issueEnroll();
    w.commitState(() => { w.E.push({ g: 5, b: 1, n: 3, name: '병', q: 3, course: '가강좌', refunds: [], adjusts: [], seq: 0 }); });
    await consoleAdj(w, '병');
    assert.equal(nAdj(w, '병'), 1, '아직 수납요구서에 안 실린 학생은 조정할 수 있어야 한다');
    assert.equal(blockedMsg(w), undefined);

    await w.issueEnroll();                               // 추가 명단과 함께 다시 냄
    await consoleAdj(w, '병', -10000);
    assert.equal(nAdj(w, '병'), 1);
    assert.ok(blockedMsg(w));
});

test('[G4] 낸 뒤에도 환불은 된다', async () => {
    const w = world();
    await w.issueEnroll();
    pick(w, '을');
    Object.entries({ c_ref_ty: 'BEFORE', c_ref_idx: '0', c_ref_ah: '0', c_ref_bk_ty: 'FULL' }).forEach(([k, v]) => { w.$(k).value = v; });
    w.document.querySelector = sel => (sel.includes('c_ref_mode') ? { value: 'carry' } : null);
    await w.addConsoleRef();
    assert.equal(w.E.find(x => x.name === '을').refunds.length, 1);
    assert.equal(blockedMsg(w), undefined);
});

test('[G5] [발행 취소]하면 다시 조정할 수 있다', async () => {
    const w = world();
    await w.issueEnroll();
    await w.cancelIssue(w.latestIssueFor(3, 'ENR').id);
    assert.equal(w.latestIssueFor(3, 'ENR'), null);
    await consoleAdj(w, '을');
    assert.equal(nAdj(w, '을'), 1);
});

test('[G6] 스냅샷이 없는 예전 발행 기록은 그 분기 전체를 실린 것으로 본다', async () => {
    const w = world();
    w.issueLog = [{ id: 'old', form: 'EDU', q: 3, filter: 'ALL', at: ['2026-09-01T00:00:00Z'], status: '제출' }];
    assert.ok(w.adjustIssuedRec(w.E[0]));
    assert.equal(w.adjustIssuedRec({ ...w.E[0], q: 4 }), null, '다른 분기는 막지 않는다');
    await consoleAdj(w, '갑');
    assert.equal(nAdj(w, '갑'), 0);
    assert.ok(blockedMsg(w));
});
