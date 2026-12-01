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

// ── 2단계: 정정 서식 ────────────────────────────────────────────────────────
const sheetOf = (w, name) => w.downloads[w.downloads.length - 1].model.sheets.find(s => s.name === name);

test('[C1] 실제 사례: 영어 환불 뒤 정정 서식의 반환액은 상계 뒤 금액(이중 반환 없음)', () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)'); refund(w, '로봇과학(A)');
    issueEdu(w);
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    w.exCorrection('EDU');                                   // ② 상계로 바뀐 영어 자부담을 정정 서식으로 낸다
    const engOffset = selfOf(w, '영어(A)');
    refund(w, '영어(A)');                                     // ③ 영어 환불
    w.exCorrection('EDU');
    const pay = sheetOf(w, '과오납반환·추가징수').rows;
    assert.equal(pay.length, 1);
    assert.equal(pay[0]['반환'], engOffset, '반환액이 상계 뒤 영어 자부담과 달라 이중 반환된다');
    assert.equal(pay[0]['추가징수'], 0);
    const rec = w.latestSubmittedIssue('EDU', 4, 'ALL');
    assert.equal(rec.kind, '정정');
    assert.ok(w.issueSnapshotDiff(rec.snap, w.issueSnapshot(4)).same, '정정 서식을 낸 뒤에는 바뀐 것이 0건이어야 한다');
});

// [C2] 연쇄 일치(정답을 몰라도 되는 불변식): 무작위 편집과 정정 발행을 섞어도
//      첫 발행 자부담 + Σ(추가징수 − 반환) = 지금 자부담 (학생마다), 대조표 증감 합 = 직전 기준 → 지금 변화
test('[C2] 무작위 편집·정정을 섞어도 첫 발행 + 정정분 합 = 지금 (30개 장부)', () => {
    const { buildScenario } = require('./fuzz-engine');
    const vm = require('vm'), fs = require('fs'), path = require('path');
    let checked = 0;
    for (let seed = 1; seed <= 30; seed++) {
        const w = buildScenario(seed);
        ['app-xlsx.js', 'app-issue.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf-8'), w, { filename: f }));
        w.save = () => {}; w.logActivity = () => {}; w.showAlert = () => {}; w.issueLog = [];
        w.downloads = []; w.XL.download = (m, n) => { w.downloads.push({ name: n, model: JSON.parse(JSON.stringify(m)) }); return Promise.resolve(); };
        w.XLSX = { utils: { book_new: () => ({ s: [] }), json_to_sheet: r => ({ rows: r }), book_append_sheet: () => {} }, writeFile: () => {} };
        w.document.querySelectorAll = () => [];
        // 수납요구서가 만들어지는(자부담 수강료·교재비가 있는) 분기를 고른다
        const q = [1, 2, 3, 4].find(x => { w.gQ = x; w.buildEduTabs(); return w.eduDataCached.length > 0; });
        if (!q) continue;
        w.gQ = q;
        w.buildEduTabs(); w.exEdu();
        const first = w.issueSnapshot(q);
        const selfBy = snap => { const m = {}; snap.rows.forEach(r => { m[r[0]] = (m[r[0]] || 0) + r[11] + r[12] + r[13]; }); return m; };
        const acc = selfBy(first);
        let rnd = seed * 7;
        const pick = arr => arr[(rnd = (rnd * 1103515245 + 12345) % 2147483648) % arr.length];
        for (let step = 0; step < 4; step++) {
            const es = w.E.filter(e => e.q === q);
            const e = pick(es);
            const kind = pick(['adjust', 'refund', 'offset']);
            w.commitState(() => {
                if (kind === 'adjust') e.adjusts.push({ title: 'x', amtT: pick([-20000, -5000, 10000]), amtB: 0, amtM: 0 });
                else if (kind === 'refund') { w.captureEnrollmentBaseline(e); e.refunds.push({ sessIdx: 0, ty: 'BEFORE', ah: 0, bkRefTy: pick(['NONE', 'FULL']), bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 }); w.updateFrozenSplit(e); }
                else { w.SysSet.refundOffset = w.SysSet.refundOffset || {}; const k = w.refundOffsetKey(q, w.uid(e.g, e.b, e.n, e.name)); if (w.SysSet.refundOffset[k]) delete w.SysSet.refundOffset[k]; else w.SysSet.refundOffset[k] = { at: 'x' }; }
            });
            const base = w.latestSubmittedIssue('EDU', q, 'ALL');
            const d = w.issueSnapshotDiff(base.snap, w.issueSnapshot(q));
            if (d.same) continue;
            const is3D = w.SysSet.accType === 'SEPARATED';
            const selfTB = snap => snap.rows.reduce((t, r) => t + r[11] + r[12] + (is3D ? r[13] : 0), 0);
            const expectEdu = selfTB(w.issueSnapshot(q)) - selfTB(base.snap);
            w.downloads = [];
            w.exCorrection('EDU');
            const sh = name => w.downloads[0].model.sheets.find(s => s.name === name).rows;
            sh('과오납반환·추가징수').forEach(r => {
                const id = w.uid(...String(r['학적']).split('-').map(Number), r['이름']);
                acc[id] = (acc[id] || 0) + r['추가징수'] - r['반환'];
            });
            // 대조표 자부담 증감 합 = 반환·추가징수 순합
            const dSelf = sh('정정대조표').reduce((a, r) => a + r['self_d'], 0);
            const dPay = sh('과오납반환·추가징수').reduce((a, r) => a + r['추가징수'] - r['반환'], 0);
            assert.equal(dSelf, dPay, `seed ${seed}: 대조표 자부담 증감 ${dSelf} ≠ 반환·추가징수 ${dPay}`);
            // 3단계: 수납요구서정정 증감 합 = 수납 대상(수강료·교재비, 3D면 재료비) 자부담 변화
            const dEdu = sh('수납요구서정정').reduce((t, r) => t + r['증감'], 0);
            assert.equal(dEdu, expectEdu, `seed ${seed}: 수납요구서정정 증감 ${dEdu} ≠ 자부담 변화 ${expectEdu}`);
            checked++;
        }
        const now = selfBy(w.issueSnapshot(q));
        Object.keys({ ...now, ...acc }).forEach(id => assert.equal(acc[id] || 0, now[id] || 0, `seed ${seed} ${id}: 첫 발행 + 정정분 ≠ 지금`));
    }
    assert.ok(checked >= 20, `정정 서식을 만든 경우가 너무 적다: ${checked}`);
});

// ── 3단계: 서식별 정정 요약 ─────────────────────────────────────────────────
test('[C3] 교육비청구서정정: 당초 = 그때 찍힌 청구서, 정정 = 지금 청구서, 두 번째 정정은 첫 정정이 기준', () => {
    const w = caseWorld();
    w.exInvoice();
    const firstRows = JSON.parse(JSON.stringify(w.downloads[0].model.sheets[0].rows));
    refund(w, '과학실험(A)');
    w.exCorrection('INVOICE');
    const inv = sheetOf(w, '교육비청구서정정');
    assert.ok(inv, '청구서 기준 정정에 교육비청구서정정 시트가 없다');
    const now1 = w.currentFormModel('INVOICE', 4, 'ALL')[0].rows;
    const sci = inv.rows.find(r => r['부서명'] === '과학실험');
    assert.equal(sci['원가_b'], firstRows.find(r => r['부서명'] === '과학실험')['원가_수강료(계)']);
    assert.equal(sci['원가_a'], (now1.find(r => r['부서명'] === '과학실험') || {})['원가_수강료(계)'] || 0);
    assert.ok(!inv.rows.some(r => r['부서명'] === '영어'), '바뀌지 않은 부서가 들어 있다');
    // 두 번째 정정: 기준은 첫 정정(그때의 청구서 숫자 formSheets)
    refund(w, '로봇과학(A)');
    w.exCorrection('INVOICE');
    const inv2 = sheetOf(w, '교육비청구서정정');
    assert.ok(!inv2.rows.some(r => r['부서명'] === '과학실험'), '이미 정정한 과학실험이 또 나왔다(기준이 첫 발행에 머물러 있다)');
    assert.ok(inv2.rows.some(r => r['부서명'] === '로봇과학'));
});

test('[C4] 수납요구서정정: 부서·항목별 증감 합 = 반환·추가징수 순합', () => {
    const w = caseWorld();
    issueEdu(w);
    refund(w, '과학실험(A)');
    w.exCorrection('EDU');
    const edu = sheetOf(w, '수납요구서정정').rows;
    const pay = sheetOf(w, '과오납반환·추가징수').rows;
    assert.ok(edu.length > 0);
    assert.equal(edu.reduce((t, r) => t + r['증감'], 0), pay.reduce((t, r) => t + r['추가징수'] - r['반환'], 0));
    assert.ok(edu.every(r => r['부서(학과)'] === '과학실험'));
    assert.ok(!sheetOf(w, '교육비청구서정정'), '수납요구서 기준 정정에는 청구서 정정 시트를 넣지 않는다(그때 청구서 숫자가 없음)');
});

test('[C5] 환불 이력서: 상계 학생이 있으면 "정정 서식 기준" 주의 문구가 붙는다', () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)');
    w.exRef();
    const notes1 = w.downloads[w.downloads.length - 1].model.sheets[0].notes.join(' ');
    assert.ok(!/정정 서식/.test(notes1), '상계 학생이 없는데 주의 문구가 붙었다');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    w.exRef();
    const notes2 = w.downloads[w.downloads.length - 1].model.sheets[0].notes.join(' ');
    assert.match(notes2, /정정 서식/);
});
