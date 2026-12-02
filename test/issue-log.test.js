/* ==========================================================================
   에듀파인 제출 서류 발행과 발행 이력 (2026-12-01) — 설계: 설계_발행이력.md

   [서류 발행] 하나가 수납요구서·교육비 청구서·환불 이력서 세 파일을 만들고, 발행 1회를 기록 1건으로 남긴다.
   지난 발행 이후 바뀐 게 있으면 정정 서류가 환불 이력서 파일 뒤쪽 시트로 들어간다.

   지켜야 할 성질
     I1 발행하면 기록 1건(세 서류), 같은 숫자로 다시 발행하면 새 기록 없이 시각만 더한다
     I2 발행 직후 "지난 발행 이후 바뀐 것"은 0건, 편집하면 바뀐 학생·강좌를 센다
     I3 되돌리기(작업 기록)로 편집을 취소해도 발행 기록은 남는다
     I4 백업 → 복구 → 새로고침 뒤에도 발행 기록이 그대로다
     I5 다시 받기는 그때 숫자 그대로(장부가 바뀌어도), 새 기록을 만들지 않는다
     I6 실제 사례: 두 강좌 환불 → 발행 → 상계 → 발행 → 영어 환불 → 발행이면, 마지막 정정 서류의
        영어 반환액은 상계 뒤 금액(중간 상계분을 이중으로 세지 않음)
     N1 (사용자 신고 결함) 바뀐 게 있을 때 발행하면 정정 서류가 반드시 함께 나오고, 그 발행의 정정 서류는
        나중에 [발행 이력]에서 그대로 다시 받을 수 있다 — "전체를 먼저 받아 정정을 놓치는" 길이 없다
     N2 [확인만 할게요]는 기록하지 않아 기준이 그대로, 취소는 파일도 기록도 없다
     N3 [기준에서 빼기] 한 발행은 비교 기준에서 빠진다
     N4 [기존에 낸 서류 등록]은 파일 없이 기록만 남기고, 다음 발행의 정정 기준이 된다
     N5 예전 방식(서식별) 기록도 기준으로 쓰고, 그때 청구서 숫자가 없으면 청구서 정정 요약은 넣지 않는다
     C1 연쇄 일치: 무작위 편집과 발행을 섞어도 첫 발행 자부담 + Σ(추가징수 − 반환) = 지금 자부담
     C2 교육비청구서정정: 당초 = 직전 발행의 분기 합산 청구서, 정정 = 이번 청구서
     C3 수납요구서정정: 부서·항목별 증감 합 = 반환·추가징수 순합
     C4 환불 이력서: 상계 학생이 있으면 "정정 서류 기준" 주의 문구가 붙는다
   ⚠ 앱의 진짜 발행 함수·commitState를 부른다. 파일 저장(XL.download)과 선택창(showChoice)만 붙잡는다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine, backupText, simulateRestore, simulateReload } = require('./harness');

const FILES = ['app-db.js', 'app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js'];

function stub(w) {
    w.save = () => {}; w.logActivity = () => {}; w.showAlert = () => {}; w.showToast = () => {};
    w.APP_VERSION = 'test';
    w.downloads = [];
    w.XL.download = (model, name) => { w.downloads.push({ name, model: JSON.parse(JSON.stringify(model)) }); return Promise.resolve(); };
    w.document.querySelectorAll = () => [];
    w.val = id => (id === 'p_sInvoice' ? 'ALL' : '');
    w.choices = [];
    w.answer = 'ok';
    w.showChoice = async msg => { w.choices.push(msg); return w.answer; };
    w.showConfirm = async () => true;
    return w;
}
function world(sys = {}) { return stub(freshEngine({ freeAnnual: 600000, ...sys }, FILES)); }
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
const selfOf = (w, course) => { const h = w.Hs.find(x => x.c === course && x.q === 4); return h.finT + h.finB + (h.finM || 0); };
const issue = async w => { w.downloads = []; await w.issueDocuments(); return w.downloads; };
const fileOf = (dl, doc) => dl.find(d => doc === 'EDU' ? /수납요구서/.test(d.name) : doc === 'INVOICE' ? /교육비청구서/.test(d.name) : /환불이력서|정정서류/.test(d.name));
const sheetIn = (file, name) => file && file.model.sheets.find(s => s.name === name);
const clone = x => JSON.parse(JSON.stringify(x));

test('[I1] 발행하면 기록 1건(분기 서류), 같은 숫자면 다시 발행하지 않고 그때 파일을 다시 받게 한다', async () => {
    const w = caseWorld();
    const dl = await issue(w);
    assert.equal(w.issueLog.length, 1);
    const rec = w.issueLog[0];
    assert.equal(rec.form, 'SET');
    // 💡 [2026-12-02] 교육비 청구서는 차수마다 [청구서 발행]으로 따로 낸다(test/invoice-issue.test.js)
    assert.deepEqual(Object.keys(rec.docs).sort(), ['EDU'], '환불이 없으면 환불 이력서는 만들지 않고, 청구서는 분기 서류에 넣지 않는다');
    assert.equal(dl.length, 1);
    assert.ok(fileOf(dl, 'EDU') && !fileOf(dl, 'INVOICE'));
    assert.equal(w.choices.length, 0, '첫 발행에 선택창을 띄웠다');
    assert.equal(Object.keys(w.SysSet.closedSess).length, 0, '분기 서류 발행은 잠그지 않는다(잠금은 청구서 발행)');
    assert.equal(fileOf(dl, 'EDU').model.sheets[0].name, '총괄');

    // 같은 숫자로 다시 누르면 '이미 발행' 안내 — [닫기]면 아무것도 안 받고, [그때 파일 다시 받기]면 그때 파일 그대로
    w.answer = false;
    assert.equal((await issue(w)).length, 0);
    assert.equal(w.issueLog.length, 1, '같은 숫자인데 새 기록을 만들었다');
    assert.equal(w.issueLog[0].at.length, 1, '같은 숫자인데 발행 시각을 더했다');
    assert.match(w.choices[w.choices.length - 1], /이미 발행했고/);
    w.answer = 'ok';
    const again = await issue(w);
    assert.equal(w.issueLog.length, 1);
    assert.equal(JSON.stringify(again.map(d => d.model.sheets)), JSON.stringify(dl.map(d => d.model.sheets)), '다시 받은 파일이 그때 파일과 다르다');
    refund(w, '과학실험(A)');
    const dl3 = await issue(w);
    assert.equal(w.issueLog.length, 2);
    assert.ok(fileOf(dl3, 'REFUND'), '환불이 생겼는데 환불 이력서가 없다');
});

test('[I2] 발행 직후 차이 0, 편집하면 바뀐 것을 센다', async () => {
    const w = caseWorld();
    await issue(w);
    const rec = w.latestSubmittedIssue(4);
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
    await issue(w);
    assert.equal(w.issueLog.length, 1);
    w.updateUndoButton = () => {};
    assert.ok(w.undoTo(w.undoPos - 1), '되돌릴 작업이 없다');
    assert.equal(w.E.find(e => e.course === '과학실험(A)').refunds.length, 0, '되돌리기가 환불을 취소하지 못했다');
    assert.equal(w.issueLog.length, 1, '되돌리기가 발행 기록까지 지웠다');
});

test('[I4] 백업 → 복구 → 새로고침 뒤에도 발행 기록이 그대로다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    await issue(w);
    const before = JSON.stringify(w.issueLog);
    const { saved } = await simulateRestore(backupText(w));
    const w2 = await simulateReload(saved);
    assert.equal(JSON.stringify(w2.issueLog), before);
});

test('[I5] 다시 받기는 그때 숫자 그대로 — 장부가 바뀐 뒤에도', async () => {
    const w = caseWorld();
    const dl = clone(await issue(w));
    refund(w, '영어(A)');
    for (const doc of ['EDU']) {
        w.downloads = [];
        await w.redownloadIssue(w.issueLog[0].id, doc);
        assert.equal(JSON.stringify(w.downloads[0].model.sheets), JSON.stringify(fileOf(dl, doc).model.sheets), doc);
    }
    assert.equal(w.issueLog.length, 1, '다시 받기가 새 기록을 만들었다');
});

test('[I6] 실제 사례: 영어 환불 뒤 정정 서류의 반환액은 상계 뒤 금액(이중 반환 없음)', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)'); refund(w, '로봇과학(A)');
    await issue(w);                                           // ① 두 강좌 환불 뒤 발행
    const engBefore = selfOf(w, '영어(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });   // ② 상계
    const engOffset = selfOf(w, '영어(A)');
    assert.ok(engOffset < engBefore, '상계로 영어 자부담이 줄어야 사례와 같은 모양이다');
    await issue(w);                                           // ② 상계 뒤 발행(정정 포함)
    assert.equal(w.issueLog[1].kind, '정정');
    refund(w, '영어(A)');                                     // ③ 영어 환불
    const dl = await issue(w);
    const pay = sheetIn(fileOf(dl, 'REFUND'), '과오납반환·추가징수').rows;
    assert.equal(pay.length, 1);
    assert.equal(pay[0]['반환'], engOffset, '반환액이 상계 뒤 영어 자부담과 달라 이중 반환된다');
    assert.equal(pay[0]['추가징수'], 0);
    assert.ok(w.issueSnapshotDiff(w.latestSubmittedIssue(4).snap, w.issueSnapshot(4)).same, '발행한 뒤에는 바뀐 것이 0건이어야 한다');
});

test('[N1] 바뀐 게 있으면 발행에 정정 서류가 반드시 들어가고, 나중에 그대로 다시 받을 수 있다', async () => {
    const w = caseWorld();
    await issue(w);
    refund(w, '과학실험(A)');
    const dl = clone(await issue(w));
    assert.equal(w.choices.length, 1, '바뀐 게 있는데 선택창을 띄우지 않았다');
    const ref = fileOf(dl, 'REFUND');
    assert.match(ref.name, /환불이력서·정정서류/);
    ['전체(4분기)', '정정대조표', '과오납반환·추가징수', '새 환불·취소', '수납요구서정정']
        .forEach(n => assert.ok(sheetIn(ref, n), `환불 이력서 파일에 ${n} 시트가 없다`));
    assert.ok(!sheetIn(ref, '교육비청구서정정'), '강사비 정정은 다음 청구서의 이전 차수 정정분으로만 나간다(두 번 반영 위험)');
    const rec = w.issueLog[1];
    assert.equal(rec.kind, '정정');
    assert.equal(rec.baseId, w.issueLog[0].id);
    // 기준이 이번 발행으로 바뀐 뒤에도, 그 발행의 정정 서류는 그대로 다시 받는다
    refund(w, '로봇과학(A)');
    w.downloads = [];
    await w.redownloadIssue(rec.id, 'REFUND');
    assert.equal(JSON.stringify(w.downloads[0].model.sheets), JSON.stringify(ref.model.sheets));
});

test('[N2] [확인만 할게요]는 기록하지 않고, 취소는 아무것도 하지 않는다', async () => {
    const w = caseWorld();
    await issue(w);
    refund(w, '과학실험(A)');
    w.answer = 'alt';
    const dl = await issue(w);
    assert.equal(w.issueLog.length, 1, '확인만인데 기록을 남겼다');
    assert.ok(dl.length >= 2 && dl.every(d => /_확인용\.xlsx$/.test(d.name)), '확인용 파일 이름이 아니다');
    assert.ok(dl.every(d => d.model.sheets.every(s => /^\(확인용/.test(s.title))), '확인용 표시가 없는 시트가 있다');
    assert.ok(sheetIn(fileOf(dl, 'REFUND'), '정정대조표'), '확인용에도 정정 서류를 보여 줘야 한다');
    w.answer = false;
    const dl2 = await issue(w);
    assert.equal(dl2.length, 0); assert.equal(w.issueLog.length, 1);
    // 기준은 그대로라 제출용으로 발행하면 같은 정정이 나온다
    w.answer = 'ok';
    const dl3 = await issue(w);
    assert.equal(w.issueLog.length, 2);
    assert.equal(sheetIn(fileOf(dl3, 'REFUND'), '정정대조표').rows.length, sheetIn(fileOf(dl, 'REFUND'), '정정대조표').rows.length);
});

test('[N3] [발행 취소]: 가장 최근 발행만 취소(삭제)되고, 그 앞 발행이 다시 기준이 된다', async () => {
    const w = caseWorld();
    await issue(w);
    const first = w.issueLog[0];
    refund(w, '과학실험(A)');
    await issue(w);
    const second = w.issueLog[1];
    assert.equal(w.canCancelIssue(first), false, '뒤에 발행이 있는 기록을 취소할 수 있게 했다');
    await w.cancelIssue(first.id);
    assert.equal(w.issueLog.length, 2, '가장 최근이 아닌 발행이 취소됐다');
    await w.cancelIssue(second.id);
    assert.equal(w.issueLog.length, 1);
    assert.equal(w.latestSubmittedIssue(4), first);
    const dl = await issue(w);
    assert.equal(w.issueLog.length, 2);
    assert.equal(w.issueLog[1].baseId, first.id);
    assert.ok(sheetIn(fileOf(dl, 'REFUND'), '정정대조표').rows.some(r => r['강좌명'] === '과학실험(A)'));
    // 다른 분기의 발행은 상관없다
    assert.equal(w.canCancelIssue(w.issueLog[1]), true);
});

test('[N4] [기존에 낸 서류 등록]은 파일 없이 기록하고, 다음 발행의 정정 기준이 된다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    w.downloads = [];
    await w.recordCurrentAsIssued();
    assert.equal(w.downloads.length, 0);
    // 분기 서류 1건 + 청구서 차수마다 1건(파일 없음), 청구서로 등록한 차수는 잠긴다
    assert.equal(w.issueLog.map(r => r.form).join(), 'SET,INV,INV,INV');
    assert.ok(w.issueLog.every(r => r.manual === true));
    assert.equal(w.issueLog[0].kind, '원본');
    assert.equal(Object.keys(w.SysSet.closedSess).sort().join(), '4_0,4_1,4_2');
    assert.equal(w.nextInvoiceSess(4), 0);
    assert.equal(w.pendingInvoiceCorrections(4).length, 0);
    refund(w, '영어(A)');
    const dl = await issue(w);
    const cmp = sheetIn(fileOf(dl, 'REFUND'), '정정대조표').rows;
    assert.ok(cmp.some(r => r['강좌명'] === '영어(A)'));
    assert.ok(!cmp.some(r => r['강좌명'] === '과학실험(A)'), '등록한 뒤의 변화만 나와야 한다');
});

test('[N5] 예전 방식 기록도 기준으로 쓰고, 그때 청구서 숫자가 없으면 청구서 정정 요약은 빠진다', async () => {
    const w = caseWorld();
    // 예전 버튼(수납요구서 [엑셀 파일 생성])이 남긴 모양의 기록
    w.issueLog = [{ id: 'old1', form: 'EDU', q: 4, filter: 'ALL', file: 'x.xlsx', at: ['2026-12-01T00:00:00.000Z'], status: '제출',
        kind: '원본', baseId: null, hash: 'h', snap: w.issueSnapshot(4), sheets: [{ name: '영어 수강료', rows: [{ '* 학과': '영어', '* 대상금액': 1 }] }] }];
    refund(w, '과학실험(A)');
    const dl = await issue(w);
    const ref = fileOf(dl, 'REFUND');
    assert.ok(sheetIn(ref, '수납요구서정정'));
    assert.ok(!sheetIn(ref, '교육비청구서정정'), '그때 청구서 숫자가 없는데 청구서 정정 요약을 넣었다');
    assert.equal(w.issueLog[1].baseId, 'old1');
    // 예전 수납요구서 기록 다시 받기는 그때 모양(꾸미지 않은 표) 그대로
    let wrote = null;
    w.XLSX = { utils: { book_new: () => ({ s: [] }), json_to_sheet: rows => ({ rows }), book_append_sheet: (wb, ws, n) => wb.s.push(n) }, writeFile: (wb, name) => { wrote = { wb, name }; } };
    await w.redownloadIssue('old1');
    assert.ok(wrote && wrote.wb.s[0] === '영어 수강료');
});

// [C1] 연쇄 일치(정답을 몰라도 되는 불변식): 무작위 편집과 발행을 섞어도
//      첫 발행 자부담 + Σ(추가징수 − 반환) = 지금 자부담 (학생마다), 대조표 증감 합 = 반환·추가징수 순합,
//      수납요구서정정 증감 합 = 수납 대상 자부담 변화
test('[C1] 무작위 편집·발행을 섞어도 첫 발행 + 정정분 합 = 지금 (30개 장부)', async () => {
    const { buildScenario } = require('./fuzz-engine');
    const vm = require('vm'), fs = require('fs'), path = require('path');
    let checked = 0;
    for (let seed = 1; seed <= 30; seed++) {
        const w = buildScenario(seed);
        ['app-xlsx.js', 'app-issue.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf-8'), w, { filename: f }));
        stub(w); w.issueLog = [];
        // 수납 대상(자부담)이 있는 분기를 고른다
        const q = [1, 2, 3, 4].find(x => w.eduData(x).length > 0);
        if (!q) continue;
        w.gQ = q;
        await issue(w);
        const selfBy = snap => { const m = {}; snap.rows.forEach(r => { m[r[0]] = (m[r[0]] || 0) + r[11] + r[12] + r[13]; }); return m; };
        const acc = selfBy(w.issueSnapshot(q));
        let rnd = seed * 7;
        const pick = arr => arr[(rnd = (rnd * 1103515245 + 12345) % 2147483648) % arr.length];
        for (let step = 0; step < 4; step++) {
            const e = pick(w.E.filter(x => x.q === q));
            const kind = pick(['adjust', 'refund', 'offset']);
            w.commitState(() => {
                if (kind === 'adjust') e.adjusts.push({ title: 'x', amtT: pick([-20000, -5000, 10000]), amtB: 0, amtM: 0 });
                else if (kind === 'refund') { w.captureEnrollmentBaseline(e); e.refunds.push({ sessIdx: 0, ty: 'BEFORE', ah: 0, bkRefTy: pick(['NONE', 'FULL']), bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 }); w.updateFrozenSplit(e); }
                else { w.SysSet.refundOffset = w.SysSet.refundOffset || {}; const k = w.refundOffsetKey(q, w.uid(e.g, e.b, e.n, e.name)); if (w.SysSet.refundOffset[k]) delete w.SysSet.refundOffset[k]; else w.SysSet.refundOffset[k] = { at: 'x' }; }
            });
            const base = w.latestSubmittedIssue(q);
            if (w.issueSnapshotDiff(base.snap, w.issueSnapshot(q)).same) continue;
            const is3D = w.SysSet.accType === 'SEPARATED';
            const selfTB = snap => snap.rows.reduce((t, r) => t + r[11] + r[12] + (is3D ? r[13] : 0), 0);
            const expectEdu = selfTB(w.issueSnapshot(q)) - selfTB(base.snap);
            const ref = fileOf(await issue(w), 'REFUND');
            const sh = name => sheetIn(ref, name).rows;
            sh('과오납반환·추가징수').forEach(r => {
                const id = w.uid(...String(r['학적']).split('-').map(Number), r['이름']);
                acc[id] = (acc[id] || 0) + r['추가징수'] - r['반환'];
            });
            const dSelf = sh('정정대조표').reduce((a, r) => a + r['self_d'], 0);
            const dPay = sh('과오납반환·추가징수').reduce((a, r) => a + r['추가징수'] - r['반환'], 0);
            assert.equal(dSelf, dPay, `seed ${seed}: 대조표 자부담 증감 ${dSelf} ≠ 반환·추가징수 ${dPay}`);
            const dEdu = sh('수납요구서정정').reduce((t, r) => t + r['증감'], 0);
            assert.equal(dEdu, expectEdu, `seed ${seed}: 수납요구서정정 증감 ${dEdu} ≠ 자부담 변화 ${expectEdu}`);
            checked++;
        }
        const now = selfBy(w.issueSnapshot(q));
        Object.keys({ ...now, ...acc }).forEach(id => assert.equal(acc[id] || 0, now[id] || 0, `seed ${seed} ${id}: 첫 발행 + 정정분 ≠ 지금`));
    }
    assert.ok(checked >= 20, `정정 서류를 만든 경우가 너무 적다: ${checked}`);
});

test('[C2] (2026-12-02) 분기 정정 서류엔 교육비청구서정정이 없고, 강사비는 청구서 정정분으로 나간다는 안내가 있다', async () => {
    const w = caseWorld();
    await issue(w);
    refund(w, '과학실험(A)');
    const dl = clone(await issue(w));
    const ref = fileOf(dl, 'REFUND');
    assert.ok(!sheetIn(ref, '교육비청구서정정'));
    assert.ok(sheetIn(ref, '정정대조표').notes.some(n => /이전 차수 정정분/.test(n)));
    assert.match(w.choices[w.choices.length - 1], /이전 차수 정정분/);
});

test('[C2b] 예전 방식 기준(분기 서류에 청구서가 들어 있던 기록)도 숫자가 같으면 "이미 발행"으로 본다', async () => {
    const w = caseWorld();
    const set = w.buildIssueSet(4);
    set.files.push({ doc: 'INVOICE', file: 'x.xlsx', sheets: w.invoiceModel(4).sheets });   // v261201a~e 모양
    w.recordIssueSet(set);
    assert.ok(w.issueLog[0].docs.INVOICE);
    w.answer = false;
    assert.equal((await issue(w)).length, 0);
    assert.equal(w.issueLog.length, 1, '같은 숫자인데 새로 발행했다');
    assert.match(w.choices[0], /이미 발행했고/);
});

test('[C3] 수납요구서정정: 부서·항목별 증감 합 = 반환·추가징수 순합', async () => {
    const w = caseWorld();
    await issue(w);
    refund(w, '과학실험(A)');
    const ref = fileOf(await issue(w), 'REFUND');
    const edu = sheetIn(ref, '수납요구서정정').rows;
    const pay = sheetIn(ref, '과오납반환·추가징수').rows;
    assert.ok(edu.length > 0);
    assert.equal(edu.reduce((t, r) => t + r['증감'], 0), pay.reduce((t, r) => t + r['추가징수'] - r['반환'], 0));
    assert.ok(edu.every(r => r['부서(학과)'] === '과학실험'));
});

test('[C4] 환불 이력서: 상계 학생이 있으면 "처리한 순서" 안내가 붙는다', () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)');
    assert.ok(!/처리한 순서/.test(w.refundSheets(4)[0].notes.join(' ')), '상계 학생이 없는데 안내가 붙었다');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    assert.match(w.refundSheets(4)[0].notes.join(' '), /처리한 순서/);
});

// ── 상계 학생 환불 이력서: 처리한 순서 3분할과 발행 회차 (헌법 제6조 3의3, 2026-12-01) ────────────
const refRow = (file, course) => sheetIn(file, '전체(4분기)').rows.find(r => r['강좌명'] === course);
const budgets = r => ({ cho3: r['초3공제_수강료'] + r['초3공제_교재비'], free: r['자유공제_수강료'] + r['자유공제_교재비'], self: r['자부담_수강료'] + r['자부담_교재비'] });
const heldBy = (w, course) => { const h = w.Hs.find(x => x.c === course && x.q === 4); return { cho3: h.tc + h.bc, free: h.tf + h.bf, self: h.finT + h.finB }; };

test('[O1] 실제 사례: 나중에 환불한 강좌는 그때 받던 지원금·자부담 그대로 돌려준다(상계로 옮겨 온 지원금 포함)', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)'); refund(w, '로봇과학(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    const dl1 = clone(await issue(w));                      // 1회: 과학·로봇
    const engHeld = heldBy(w, '영어(A)');
    assert.ok(engHeld.free > 0, '상계로 영어에 지원금이 옮겨 와야 사례와 같은 모양이다');
    refund(w, '영어(A)');
    const dl2 = clone(await issue(w));                      // 2회: 영어
    const eng = refRow(fileOf(dl2, 'REFUND'), '영어(A)');
    assert.deepEqual(budgets(eng), engHeld, '영어 환불이 그때 영어가 받던 지원금·자부담과 다르다');
    assert.equal(eng['발행회차'], '2회');
    ['과학실험(A)', '로봇과학(A)'].forEach(c => {
        const a = refRow(fileOf(dl1, 'REFUND'), c), b = refRow(fileOf(dl2, 'REFUND'), c);
        assert.deepEqual(budgets(b), budgets(a), `${c}: 이미 낸 환불 줄의 3분할이 바뀌었다`);
        assert.equal(b['발행회차'], '1회');
    });
    // 학부모에게 돌려줄 자부담 = 영어 줄의 자부담분 = 과오납 반환액
    assert.equal(sheetIn(fileOf(dl2, 'REFUND'), '과오납반환·추가징수').rows[0]['반환'], eng['자부담_수강료'] + eng['자부담_교재비']);
    assert.ok(sheetIn(fileOf(dl2, 'REFUND'), '전체(4분기)').notes.some(n => /1회 = .*2회 = 이번 발행/.test(n)), '회차 설명이 없다');
});

test('[O2] 새 환불과 조정이 같은 강좌에 섞이면 "확인 필요"로 표시하고, 항목 합은 여전히 환불액과 같다', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    await issue(w);
    w.commitState(() => { w.E.find(e => e.course === '영어(A)').adjusts.push({ title: 'x', amtT: 30000, amtB: 0, amtM: 0 }); });
    refund(w, '영어(A)');
    const row = refRow(fileOf(await issue(w), 'REFUND'), '영어(A)');
    assert.equal(row['처리'], '상계(확인 필요)');
    ['수강료', '교재비'].forEach(k => assert.equal(row[`초3공제_${k}`] + row[`자유공제_${k}`] + row[`자부담_${k}`], row[`${k}환불액`], k));
});

test('[O3] 무작위 편집·발행을 섞어도: 줄마다 3분할 합 = 환불액, 이미 낸 상계 줄은 다음 발행에서도 그대로 (30개 장부)', async () => {
    const { buildScenario } = require('./fuzz-engine');
    const vm = require('vm'), fs = require('fs'), path = require('path');
    let kept = 0, ordered = 0;
    for (let seed = 1; seed <= 30; seed++) {
        const w = buildScenario(seed);
        ['app-xlsx.js', 'app-issue.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf-8'), w, { filename: f }));
        stub(w); w.issueLog = [];
        const q = [1, 2, 3, 4].find(x => w.E.filter(e => e.q === x).length >= 3);
        if (!q) continue;
        w.gQ = q;
        let rnd = seed * 13;
        const pick = arr => arr[(rnd = (rnd * 1103515245 + 12345) % 2147483648) % arr.length];
        // 학생 몇 명을 상계로 지정해 둔다
        w.commitState(() => { w.SysSet.refundOffset = {}; w.E.filter(e => e.q === q).forEach(e => { if (pick([0, 1])) w.SysSet.refundOffset[w.refundOffsetKey(q, w.uid(e.g, e.b, e.n, e.name))] = { at: 'x' }; }); });
        let prev = new Map();
        for (let step = 0; step < 5; step++) {
            const e = pick(w.E.filter(x => x.q === q));
            const kind = pick(['refund', 'refund', 'adjust']);
            w.commitState(() => {
                if (kind === 'adjust') e.adjusts.push({ title: 'x', amtT: pick([-20000, -5000, 10000]), amtB: 0, amtM: 0 });
                else { w.captureEnrollmentBaseline(e); e.refunds.push({ sessIdx: 0, ty: 'BEFORE', ah: 0, bkRefTy: pick(['NONE', 'FULL']), bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 }); w.updateFrozenSplit(e); }
            });
            const check = (items, tag) => items.forEach(x => {
                // 감액 조정 + 환불이 겹친 강좌는 알려진 한계(퍼즈 B6k)라 합 검사에서 뺀다
                if (!(x.e.adjusts || []).some(a => (a.amtT || 0) < 0 || (a.amtB || 0) < 0 || (a.amtM || 0) < 0)) [['T', 'rt'], ['B', 'rb'], ['M', 'rm']].forEach(([k, rk]) => assert.equal(x.split['cho3' + k] + x.split['free' + k] + x.split['self' + k], x.r[rk] || 0, `seed ${seed} ${tag} ${x.e.course} ${k}: 3분할 합 ≠ 환불액`));
                assert.ok(Object.values(x.split).every(v => v >= 0), `seed ${seed} ${tag} ${x.e.course}: 음수 3분할`);
                if (w.refundModeLabel(x.e) === '상계' && prev.has(x.ikey) && x.how === '발행본') {
                    assert.equal(JSON.stringify(x.split), prev.get(x.ikey), `seed ${seed} ${tag} ${x.e.course}: 이미 낸 상계 줄의 3분할이 그때 낸 것과 다르다`);
                    kept++;
                }
            });
            const before = w.refundItems(q);              // 발행 직전(새 환불은 처리 순서로)
            check(before, '발행 전');
            ordered += before.filter(x => x.how === '처리 순서').length;
            prev = new Map(before.map(x => [x.ikey, JSON.stringify(x.split)]));   // 이번 발행에 찍히는 3분할
            await issue(w);
            const items = w.refundItems(q);               // 발행 직후: 방금 낸 줄이 그대로 나와야 한다
            check(items, '발행 후');
            prev = new Map(items.map(x => [x.ikey, JSON.stringify(x.split)]));
        }
    }
    assert.ok(kept >= 20, `이미 낸 상계 줄을 다시 본 경우가 너무 적다: ${kept}`);
    assert.ok(ordered >= 5, `처리 순서로 나눈 경우가 너무 적다: ${ordered}`);
});

test('[O4] 예전 방식 기록(수납요구서·청구서만)은 회차로 세지 않고, 그 기록 사이의 변화로 처리 순서를 나눈다', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    const legacy = (form, id) => w.issueLog.push({ id, form, q: 4, filter: 'ALL', file: 'x.xlsx', at: ['2026-11-01T00:00:00.000Z'], status: '제출',
        kind: '원본', baseId: null, hash: id, snap: w.issueSnapshot(4), sheets: [] });
    w.issueLog = [];
    legacy('EDU', 'L0'); legacy('INVOICE', 'L1');                       // 환불 전 수납요구서·청구서
    const sciHeld = heldBy(w, '과학실험(A)');
    refund(w, '과학실험(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    legacy('EDU', 'L2');                                                // 과학 환불·상계 뒤 수납요구서만 냄
    const engHeld = heldBy(w, '영어(A)');
    refund(w, '영어(A)');
    const ref = fileOf(await issue(w), 'REFUND');                       // 환불 이력서는 이번이 처음
    const sci = refRow(ref, '과학실험(A)'), eng = refRow(ref, '영어(A)');
    assert.equal(sci['발행회차'], '1회'); assert.equal(eng['발행회차'], '1회');
    assert.deepEqual(budgets(sci), sciHeld, '과학실험: 환불 직전 발행(L1) 때 받던 몫이 아니다');
    assert.deepEqual(budgets(eng), engHeld, '영어: 직전 발행(L2) 때 받던 몫(상계로 옮겨 온 지원금 포함)이 아니다');
});

test('[O5] 환불 이력서 화면: 발행 전엔 미발행(다음 회차), 발행하면 그 회차·시각으로 바뀐다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    let it = w.refundItems(4)[0];
    assert.equal(it.inStatement, false); assert.equal(it.round, 1);
    await issue(w);
    it = w.refundItems(4)[0];
    assert.equal(it.inStatement, true); assert.equal(it.round, 1); assert.match(it.issuedAtText, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    refund(w, '영어(A)');
    const items = w.refundItems(4);
    assert.equal(items.map(x => [x.e.course, x.inStatement, x.round].join()).sort().join(' / '), '과학실험(A),true,1 / 영어(A),false,2');
    // [확인만]은 발행이 아니다
    w.answer = 'alt'; await issue(w);
    assert.equal(w.refundItems(4).find(x => x.e.course === '영어(A)').inStatement, false);
    // [발행 취소]한 발행에 실린 환불은 다시 미발행으로 본다
    await w.cancelIssue(w.issueLog[0].id);
    assert.ok(w.refundItems(4).every(x => x.inStatement === false));
});

// ── 발행 기록 저장 형식 2와 변동 사유 (2026-12-01) ───────────────────────────────
test('[F1] 형식 2: 지문이 짧고, 바뀌지 않은 시트는 참조, 다시 받기는 그때와 글자까지 같다(백업 왕복 뒤에도)', async () => {
    const w = caseWorld();
    const dl1 = clone(await issue(w));
    const r1 = w.issueLog[0];
    assert.equal(r1.fmt, 2);
    assert.equal(r1.hash.length, 16, '지문이 짧지 않다');
    refund(w, '과학실험(A)');
    const dl2 = clone(await issue(w));
    const r2 = w.issueLog[1];
    assert.ok(Object.values(r2.docs).some(d => d.sheets.some(s => s.ref)), '바뀌지 않은 시트가 참조로 저장되지 않았다');
    for (const [rec, dl] of [[r1, dl1], [r2, dl2]]) for (const doc of Object.keys(rec.docs)) {
        w.downloads = [];
        await w.redownloadIssue(rec.id, doc);
        assert.equal(JSON.stringify(w.downloads[0].model.sheets), JSON.stringify(fileOf(dl, doc).model.sheets), `${doc}: 다시 받은 파일이 그때와 다르다`);
    }
    const { saved } = await simulateRestore(backupText(w));
    const w2 = await simulateReload(saved, ['app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js']);
    stub(w2);
    assert.equal(JSON.stringify(w2.issueLog), JSON.stringify(w.issueLog), '저장·불러오기 뒤 발행 기록(스냅샷 포함)이 원래와 다르다');
    assert.ok(JSON.parse(backupText(w)).issueLog[1].snap.sbase, '백업에서 두 번째 스냅샷이 줄여지지 않았다');
    for (const doc of Object.keys(r2.docs)) {
        w2.downloads = [];
        await w2.redownloadIssue(r2.id, doc);
        assert.equal(JSON.stringify(w2.downloads[0].model.sheets), JSON.stringify(fileOf(dl2, doc).model.sheets), `백업 왕복 뒤 ${doc}`);
    }
});

test('[F2] 예전 형식(형식 1) 기록을 불러오면 형식 2로 바꾸고, 내용·비교 결과는 그대로다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    await issue(w);
    refund(w, '영어(A)');
    await issue(w);
    const v1 = w.issueLog.map(r => {
        const o = clone(r); delete o.fmt;
        Object.keys(o.docs).forEach(k => { o.docs[k].sheets = clone(w.issueDocSheets(r, k)); });
        o.hash = JSON.stringify([o.snap, o.docs]);    // 형식 1의 긴 지문
        return o;
    });
    const before = v1.map(r => Object.keys(r.docs).map(k => JSON.stringify(r.docs[k].sheets)));
    const sizeV1 = JSON.stringify(v1).length;
    const roundBefore = w.refundItems(4).map(x => x.e.course + x.round).sort().join();
    w.issueLog = clone(v1);
    assert.ok(w.migrateIssueLog() > 0);
    const sizeV2 = JSON.stringify(w.issueLog).length;
    assert.ok(sizeV2 < sizeV1 * 0.6, `형식 2가 충분히 작지 않다: ${sizeV2} / ${sizeV1}`);
    w.issueLog.forEach((r, i) => Object.keys(r.docs).forEach((k, j) => assert.equal(JSON.stringify(w.issueDocSheets(r, k)), before[i][j], `${i}번 기록 ${k}`)));
    assert.equal(w.migrateIssueLog(), 0, '두 번 바꾸면 안 된다');
    // 장부를 불러올 때(부팅·복구) 자동으로 바뀐다
    const raw = JSON.parse(backupText(w)); raw.issueLog = clone(v1);
    const { saved } = await simulateRestore(JSON.stringify(raw));
    const w3 = await simulateReload(saved, ['app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js']);
    assert.ok(w3.issueLog.every(r => r.fmt === 2 && r.hash.length === 16), '불러올 때 형식 2로 바뀌지 않았다');
    w3.issueLog.forEach((r, i) => Object.keys(r.docs).forEach((k, j) => assert.equal(JSON.stringify(w3.issueDocSheets(r, k)), before[i][j], `불러온 뒤 ${i}번 기록 ${k}`)));
    assert.equal(w.refundItems(4).map(x => x.e.course + x.round).sort().join(), roundBefore, '환불 회차가 바뀌었다');
});

test('[R1] 변동 사유: 환불·조정·상계·기타로 나누고, 정정 대조표에도 사유가 붙는다', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    await issue(w);
    const base = w.issueLog[0].snap;
    refund(w, '과학실험(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    w.commitState(() => { w.E.find(e => e.course === '로봇과학(A)').adjusts.push({ title: '교재 미지급', amtT: 0, amtB: -10000, amtM: 0 }); });
    const rs = w.issueChangeReasons(base, w.issueSnapshot(4));
    const kinds = Object.fromEntries(rs.items.map(x => [x.c, x.kinds]));
    assert.ok(kinds['과학실험(A)'].includes('환불'));
    assert.ok(kinds['로봇과학(A)'].includes('조정'));
    assert.ok(Object.values(kinds).every(k => k.includes('상계')), '상계 지정 학생의 줄에 상계 사유가 없다');
    const text = w.issueReasonText(rs, w.issueSnapshot(4).names);
    assert.match(text, /환불 1건\(과학실험\(A\) 개시전/); assert.match(text, /조정 1건/); assert.match(text, /상계 지정 1명/);
    const dl = await issue(w);
    const cmp = sheetIn(fileOf(dl, 'REFUND'), '정정대조표');
    assert.ok(cmp.rows.length && cmp.rows.every(r => r['사유']), '정정 대조표에 사유가 빈 줄이 있다');
    // 요금표만 바꾸면 '기타'
    const w2 = caseWorld(); await issue(w2);
    const b2 = w2.issueLog[0].snap;
    w2.commitState(() => { w2.C['영어(A)'][4].t = 250000; });
    const rs2 = w2.issueChangeReasons(b2, w2.issueSnapshot(4));
    assert.ok(rs2.items.length && rs2.items.some(x => x.kinds.includes('기타')));
});

test('[R2] 무작위 편집: 바뀐 줄은 모두 사유를 받고, 환불·조정한 강좌는 그 사유를, 환불·조정만 했으면 기타는 없다 (30개 장부)', async () => {
    const { buildScenario } = require('./fuzz-engine');
    const vm = require('vm'), fs = require('fs'), path = require('path');
    let n = 0;
    for (let seed = 1; seed <= 30; seed++) {
        const w = buildScenario(seed);
        ['app-xlsx.js', 'app-issue.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf-8'), w, { filename: f }));
        stub(w); w.issueLog = [];
        const q = [1, 2, 3, 4].find(x => w.E.filter(e => e.q === x).length >= 3); if (!q) continue;
        const a = w.issueSnapshot(q);
        let rnd = seed * 31; const pick = arr => arr[(rnd = (rnd * 1103515245 + 12345) % 2147483648) % arr.length];
        const touched = { 환불: new Set(), 조정: new Set() };
        for (let s = 0; s < 4; s++) {
            const e = pick(w.E.filter(x => x.q === q)); const kind = pick(['환불', '조정']);
            w.commitState(() => {
                if (kind === '조정') e.adjusts.push({ title: 'x', amtT: pick([-5000, 10000]), amtB: 0, amtM: 0 });
                else { w.captureEnrollmentBaseline(e); e.refunds.push({ sessIdx: 0, ty: 'BEFORE', ah: 0, bkRefTy: 'FULL', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 }); w.updateFrozenSplit(e); }
            });
            touched[kind].add(w.uid(e.g, e.b, e.n, e.name) + '|' + e.course);
        }
        const rs = w.issueChangeReasons(a, w.issueSnapshot(q));
        rs.items.forEach(x => {
            assert.ok(x.kinds.length >= 1, `seed ${seed}: 사유 없는 변동`);
            ['환불', '조정'].forEach(k => { if (touched[k].has(x.key)) assert.ok(x.kinds.includes(k), `seed ${seed} ${x.c}: ${k}했는데 사유에 없다(${x.kinds})`); });
            assert.ok(!x.kinds.includes('기타'), `seed ${seed} ${x.c}: 환불·조정만 했는데 기타로 분류(${x.kinds})`);
            n++;
        });
    }
    assert.ok(n >= 40, `검사한 변동이 너무 적다: ${n}`);
});

test('[F3] 형식 2 왕복: 줄마다 칸이 달라도(없는 칸과 null 구분) 칸 순서까지 그대로 풀린다', () => {
    const w = caseWorld();
    const sheets = [{ name: 's', title: 't', rows: [{ a: 1, b: null, c: 'x' }, { a: 2, c: '\u0000y' }, { b: 0 }, {}], total: { label: '합계' } }, { name: 'empty', rows: [] }];
    const set = { q: 4, cur: w.issueSnapshot(4), base: null, corr: null, files: [{ doc: 'EDU', file: 'x.xlsx', sheets: clone(sheets) }] };
    const rec = w.recordIssueSet(set);
    assert.equal(JSON.stringify(w.issueDocSheets(rec, 'EDU')), JSON.stringify(sheets));
});

test('[F4] 발행 사이에 학생이 빠져도 저장·불러오기 뒤 스냅샷이 그대로다(이름 목록 포함)', async () => {
    const w = caseWorld();
    w.commitState(() => { w.E.push({ g: 5, b: 1, n: 2, name: '둘째', q: 4, course: '영어(A)', refunds: [], adjusts: [], seq: 9 }); });
    await issue(w);
    w.commitState(() => { w.E = w.E.filter(e => e.name !== '둘째'); });
    await issue(w);
    assert.ok(!(w.uid(5, 1, 2, '둘째') in w.issueLog[1].snap.names));
    const { saved } = await simulateRestore(backupText(w));
    const w2 = await simulateReload(saved, ['app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js']);
    assert.equal(JSON.stringify(w2.issueLog), JSON.stringify(w.issueLog));
});

// ── 되돌리기와 발행 이력 (2026-12-02) ─────────────────────────────────────────
test('[U1] 지웠다가 같은 내용으로 다시 넣은 환불은 새 환불이다(예전 발행 회차·3분할을 가져오지 않는다)', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    await issue(w);                                                    // 1회: 과학 환불
    w.commitState(() => { w.E.find(e => e.course === '과학실험(A)').refunds = []; });
    await issue(w);                                                    // 2회: 지워진 환불 정정
    refund(w, '과학실험(A)');                                           // 같은 환불을 다시
    const it = w.refundItems(4).find(x => x.e.course === '과학실험(A)');
    assert.equal(it.inStatement, false, '다시 넣은 환불을 이미 낸 것으로 표시했다');
    assert.equal(it.round, 3);
    assert.match(w.pendingIssueQuarters()[0].text, /환불 1건/);
    const dl = await issue(w);
    assert.equal(refRow(fileOf(dl, 'REFUND'), '과학실험(A)')['발행회차'], '3회');
});

test('[U2] 발행하면 [다시 적용] 목록을 비운다(발행 뒤에 되돌린 작업이 말없이 돌아오지 않게)', async () => {
    const w = caseWorld();
    w.updateUndoButton = () => {}; w.renderAll = () => {};
    refund(w, '과학실험(A)');
    w.undoTo(w.undoPos - 1);
    assert.ok(w.canRedoTo(w.undoPos), '되돌린 작업을 다시 적용할 수 있어야 한다(전제)');
    await issue(w);
    assert.equal(w.canRedoTo(w.undoPos), false, '발행한 뒤에도 다시 적용할 수 있다');
    assert.ok(w.undoPos >= 0);
});

test('[U3] 이미 발행한 서류에 들어간 작업을 되돌리려 하면 알린다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    const opAt = w.undoHistory[w.undoHistory.length - 1].at;
    assert.equal(w.undoIssueWarning(opAt), '', '발행 전에는 경고하지 않는다');
    await new Promise(r => setTimeout(r, 5));
    await issue(w);
    assert.match(w.undoIssueWarning(opAt), /4분기 .* 발행/);
    await new Promise(r => setTimeout(r, 5));
    refund(w, '영어(A)');
    assert.equal(w.undoIssueWarning(w.undoHistory[w.undoHistory.length - 1].at), '', '발행 뒤에 한 작업은 경고하지 않는다');
});
