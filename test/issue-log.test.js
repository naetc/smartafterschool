/* ==========================================================================
   에듀파인 제출 서류 발행과 발행 이력 — 설계: 설계_발행이력.md §16 (2026-12-15 두 쪽으로 나눔)

   [수납요구서 발행] 분기 초: 수납요구서 + 수강현황 종합. 그 뒤 수강 변동이 있으면 수강 변동 명단 + 수정본.
   [환불 명단 발행]  환불이 생길 때마다: 아직 안 낸 환불만(회차) + 분기 누계(참고) + 지워진 환불이 있으면 정정.
   예전 [서류 발행] 기록(part 없는 SET)은 두 쪽을 모두 낸 것으로 읽는다.

   지켜야 할 성질
     E1 첫 [수납요구서 발행]은 기록 1건(수납 쪽), 같은 숫자면 다시 내지 않고 그때 파일을 다시 받게 한다
     E2 수강 중 환불만 했으면 수납요구서를 다시 낼 필요가 없다(환불은 환불 명단으로)
     E3 개시 전 취소는 수강 변동 명단('취소(개시 전)')과 환불 명단 양쪽에 실린다(사용자 결정 §16-7 1)
     E4 추가된 학생: 변동 명단 차액 합 = 이후 − 이전, 학과별 요약 증감 합 = 차액 합
     E5 [확인만 할게요]는 기록하지 않고, 취소는 아무것도 하지 않는다
     E6 상계로 같은 학생의 다른 강좌 낼 돈이 바뀌면 수강 변동이다
     R1 환불 명단은 이번 회차만, 합계 시트 = 회차 시트 합, 누계 시트 = 분기 전체
     R2 이미 낸 환불을 지우면 다음 환불 명단에 [정정] 시트, 새 환불이 없어도 낸다
     R3 낼 환불이 없으면 기록·파일 없이 알린다
     X1 [발행 취소]는 쪽마다 가장 최근 것만, 취소한 환불 명단의 환불은 다시 '안 냄'
     X2 예전 [서류 발행] 기록은 두 쪽의 기준이 된다(그때 낸 환불은 낸 것으로)
     X3 [기존에 낸 서류 등록]은 두 쪽과 청구서를 파일 없이 기록한다
     C1 연쇄 일치(30개 장부): 수강 변동 명단 차액 합 = 그 줄들의 낼 돈 변화, 환불 명단 회차 합 = 누계
     O1~O5 상계 학생의 처리 순서 3분할과 회차(헌법 제6조 3의3) — 회차 = 환불 명단 발행
     F1~F4 저장 형식 2, I3·I4 되돌리기·복구, U1~U3 되돌리기와 발행
   ⚠ 앱의 진짜 발행 함수·commitState를 부른다. 파일 저장(XL.download)과 선택창(showChoice)만 붙잡는다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine, backupText, simulateRestore, simulateReload } = require('./harness');

const FILES = ['app-db.js', 'app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js'];

function stub(w) {
    w.save = () => {}; w.logActivity = () => {}; w.showToast = () => {};
    w.alerts = []; w.showAlert = msg => { w.alerts.push(msg); };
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
const addRefund = (w, course, r) => w.commitState(() => {
    const e = w.E.find(x => x.course === course && x.name === '학생');
    w.captureEnrollmentBaseline(e);
    e.refunds.push({ sessIdx: 0, ty: 'BEFORE', ah: 0, bkRefTy: 'FULL', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0, ...r });
    w.updateFrozenSplit(e);
});
const refund = (w, course) => addRefund(w, course, {});                                   // 개시 전 취소
const quit = (w, course) => addRefund(w, course, { ty: 'STUDENT', sessIdx: 1, bkRefTy: 'NONE' }); // 수강 중 포기(2차수부터)
const selfOf = (w, course) => { const h = w.Hs.find(x => x.c === course && x.q === 4); return h.finT + h.finB + (h.finM || 0); };
const issueE = async w => { w.downloads = []; await w.issueEnroll(); return w.downloads; };
const issueR = async w => { w.downloads = []; await w.issueRefund(); return w.downloads; };
const issueBoth = async w => { const a = await issueE(w); const b = await issueR(w); return a.concat(b); };
const fileOf = (dl, doc) => dl.find(d => ({ EDU: /수납요구서/, ENROLL: /수강현황종합/, CHG: /수강변동명단/, REFUND: /환불명단/ })[doc].test(d.name));
const sheetIn = (file, name) => file && file.model.sheets.find(s => s.name === name);
const sheetLike = (file, re) => file && file.model.sheets.find(s => re.test(s.name));
const clone = x => JSON.parse(JSON.stringify(x));
const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
const addStudent = (w, name, n, course = '영어(A)') => w.commitState(() => { w.E.push({ g: 5, b: 1, n, name, q: 4, course, refunds: [], adjusts: [], seq: 10 + n }); });

// ── [수납요구서 발행] ────────────────────────────────────────────────────────
test('[E1] 첫 [수납요구서 발행]: 기록 1건, 같은 숫자면 다시 내지 않고 그때 파일을 다시 받게 한다', async () => {
    const w = caseWorld();
    const dl = clone(await issueE(w));
    assert.equal(w.issueLog.length, 1);
    const rec = w.issueLog[0];
    assert.equal(rec.form, 'SET'); assert.equal(rec.part, 'ENR');
    assert.deepEqual(Object.keys(rec.docs).sort(), ['EDU', 'ENROLL'], '첫 발행은 수납요구서 + 수강현황 종합');
    assert.ok(fileOf(dl, 'EDU') && fileOf(dl, 'ENROLL') && !fileOf(dl, 'CHG'));
    assert.equal(fileOf(dl, 'EDU').model.sheets[0].name, '총괄');
    assert.equal(w.choices.length, 0, '첫 발행에 선택창을 띄웠다');
    assert.equal(Object.keys(w.SysSet.closedSess).length, 0, '수납요구서 발행은 잠그지 않는다(잠금은 청구서 발행)');

    w.answer = false;
    assert.equal((await issueE(w)).length, 0);
    assert.equal(w.issueLog.length, 1, '같은 숫자인데 새 기록을 만들었다');
    assert.match(w.choices[w.choices.length - 1], /이미 발행했고/);
    w.answer = 'ok';
    const again = await issueE(w);
    assert.equal(w.issueLog.length, 1);
    assert.equal(JSON.stringify(again.map(d => d.model.sheets)), JSON.stringify(dl.map(d => d.model.sheets)), '다시 받은 파일이 그때 파일과 다르다');
});

test('[E2] 수강 중 환불만 했으면 수납요구서를 다시 낼 필요가 없다 — 환불 명단으로 낸다', async () => {
    const w = caseWorld();
    await issueE(w);
    const before = selfOf(w, '과학실험(A)');
    quit(w, '과학실험(A)');
    assert.ok(selfOf(w, '과학실험(A)') < before, '포기 환불로 낼 돈이 줄어야 이 시험이 뜻이 있다');
    const it = w.refundItems(4)[0];
    assert.equal(it.r.ty, 'STUDENT');
    assert.equal(w.enrollChanges(w.issueLog[0].snap, w.issueSnapshot(4)).items.length, 0, '환불만으로 바뀐 줄을 수강 변동으로 셌다');
    w.answer = false;
    assert.equal((await issueE(w)).length, 0);
    assert.equal(w.issueLog.length, 1);
    assert.match(w.choices[w.choices.length - 1], /환불로만 바뀐 금액 1건은 .*\[환불 명단 발행\]/);
    // 할 일은 환불 명단
    const p = w.issuePendingOf(4);
    assert.equal(p.enrItems.length, 0); assert.equal(p.rf.fresh.length, 1);
    assert.match(p.text, /안 낸 환불 1건 → \[환불 명단 발행\]/);
});

test('[E3] 개시 전 취소는 수강 변동 명단(취소(개시 전))과 환불 명단 양쪽에 실린다', async () => {
    const w = caseWorld();
    await issueE(w);
    refund(w, '과학실험(A)');
    const dl = await issueE(w);
    const chg = sheetIn(fileOf(dl, 'CHG'), '수강 변동').rows;
    assert.equal(chg.length, 1);
    assert.equal(chg[0]['구분'], '취소(개시 전)');
    assert.equal(chg[0]['이후_계'], 0);
    assert.ok(chg[0]['차액'] < 0);
    assert.ok(sheetIn(fileOf(dl, 'CHG'), '수강 변동').notes.some(n => /한쪽만 처리/.test(n)), '두 서류에 실린다는 안내가 없다');
    const rdl = await issueR(w);
    assert.ok(sheetLike(fileOf(rdl, 'REFUND'), /^전체\(/).rows.some(r => r['강좌명'] === '과학실험(A)'));
});

test('[E4] 추가된 학생: 변동 명단 차액 합 = 이후 − 이전, 학과별 요약 증감 합 = 차액 합, 기록은 수정 발행', async () => {
    const w = caseWorld();
    await issueE(w);
    addStudent(w, '둘째', 2);
    const dl = await issueE(w);
    assert.equal(w.choices.length, 1, '바뀐 학생이 있는데 선택창을 띄우지 않았다');
    assert.match(w.choices[0], /학생 1명\(추가 1건\)/);
    const f = fileOf(dl, 'CHG');
    assert.ok(f && /_수정/.test(fileOf(dl, 'EDU').name) && /_수정/.test(fileOf(dl, 'ENROLL').name));
    const rows = sheetIn(f, '수강 변동').rows;
    assert.equal(rows.length, 1); assert.equal(rows[0]['구분'], '추가'); assert.equal(rows[0]['이름'], '둘째');
    assert.equal(rows[0]['이전_계'], 0);
    assert.equal(sum(rows, '차액'), sum(rows, '이후_계') - sum(rows, '이전_계'));
    assert.equal(sum(sheetIn(f, '학과별 요약').rows, '증감'), sum(rows, '차액'));
    const rec = w.issueLog[1];
    assert.equal(rec.kind, '정정'); assert.equal(rec.baseId, w.issueLog[0].id); assert.equal(rec.nChanged, 1);
    assert.ok(rec.docs.CHG);
    // 그 발행의 변동 명단은 나중에 그대로 다시 받는다
    addStudent(w, '셋째', 3);
    w.downloads = [];
    await w.redownloadIssue(rec.id, 'CHG');
    assert.equal(JSON.stringify(w.downloads[0].model.sheets), JSON.stringify(f.model.sheets));
});

test('[E5] [확인만 할게요]는 기록하지 않고, 취소는 아무것도 하지 않는다', async () => {
    const w = caseWorld();
    await issueE(w);
    addStudent(w, '둘째', 2);
    w.answer = 'alt';
    const dl = await issueE(w);
    assert.equal(w.issueLog.length, 1, '확인만인데 기록을 남겼다');
    assert.ok(dl.length === 3 && dl.every(d => /_확인용\.xlsx$/.test(d.name)), '확인용 파일 이름이 아니다');
    assert.ok(dl.every(d => d.model.sheets.every(s => /^\(확인용/.test(s.title))), '확인용 표시가 없는 시트가 있다');
    w.answer = false;
    assert.equal((await issueE(w)).length, 0); assert.equal(w.issueLog.length, 1);
    w.answer = 'ok';
    const dl3 = await issueE(w);
    assert.equal(w.issueLog.length, 2);
    assert.equal(sheetIn(fileOf(dl3, 'CHG'), '수강 변동').rows.length, 1);
});

test('[E6] 상계로 같은 학생의 다른 강좌 낼 돈이 바뀌면 수강 변동이다(지원금 재배분)', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    await issueE(w);
    const eng0 = selfOf(w, '영어(A)');
    // 로봇과학에 쓰이던 자유 지원금이 개시 전 취소로 풀려, 상계 학생이라 영어로 옮겨 간다(O1과 같은 모양)
    refund(w, '로봇과학(A)');
    assert.ok(selfOf(w, '영어(A)') < eng0, '상계로 영어 낼 돈이 줄어야 이 시험이 뜻이 있다');
    const items = w.enrollChanges(w.issueLog[0].snap, w.issueSnapshot(4)).items;
    const eng = items.find(x => x.c === '영어(A)');
    assert.ok(eng, '상계로 영어 낼 돈이 바뀌었는데 수강 변동에 없다');
    assert.equal(eng.kind, '금액 변경');
    assert.equal(eng.kinds.join(), '지원금 재배분');
    assert.equal(items.find(x => x.c === '로봇과학(A)').kind, '취소(개시 전)');
    const dl = await issueE(w);
    const row = sheetIn(fileOf(dl, 'CHG'), '수강 변동').rows.find(r => r['강좌명'] === '영어(A)');
    assert.equal(row['차액'], selfOf(w, '영어(A)') - eng0, '영어 줄 차액이 낼 돈 변화와 다르다');
});

// ── [환불 명단 발행] ─────────────────────────────────────────────────────────
test('[R1] 환불 명단은 이번 회차만, 합계 시트 = 회차 시트 합, 누계 시트 = 분기 전체', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    const d1 = clone(await issueR(w));
    const f1 = fileOf(d1, 'REFUND');
    assert.match(f1.name, /4분기_환불명단_\d{4}_1회\.xlsx$/);
    assert.equal(f1.model.sheets[0].name, '합계');
    assert.ok(sheetIn(f1, '전체(4분기 1회)'));
    assert.equal(w.issueLog[0].part, 'RFD'); assert.equal(w.issueLog[0].round, 1);
    quit(w, '로봇과학(A)');
    const d2 = clone(await issueR(w));
    const f2 = fileOf(d2, 'REFUND');
    const all2 = sheetIn(f2, '전체(4분기 2회)').rows;
    assert.deepEqual(all2.map(r => r['강좌명']), ['로봇과학(A)'], '2회 명단에 1회 환불이 다시 실렸다');
    assert.equal(sheetIn(f2, '누계(4분기)').rows.length, 2, '누계 시트는 분기 전체');
    // 합계 시트의 계 = 회차 시트의 환불 합, 예산별 칸 = 예산 시트 합
    const tot = sheetIn(f2, '합계').rows;
    const refundSum = all2.reduce((t, r) => t + r['수강료환불액'] + r['교재비환불액'], 0);
    assert.equal(sum(tot, '계'), refundSum);
    assert.equal(sum(tot, '수익자부담'), all2.reduce((t, r) => t + r['자부담_수강료'] + r['자부담_교재비'], 0));
    assert.equal(sum(tot, '자유수강권'), all2.reduce((t, r) => t + r['자유공제_수강료'] + r['자유공제_교재비'], 0));
    assert.equal(sum(tot, '초3 지원금'), all2.reduce((t, r) => t + r['초3공제_수강료'] + r['초3공제_교재비'], 0));
    // 낸 환불은 '낸 것'으로
    assert.ok(w.refundItems(4).every(x => x.inStatement));
});

test('[R2] 이미 낸 환불을 지우면 다음 환불 명단에 [정정] 시트, 새 환불이 없어도 낸다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    await issueR(w);
    w.commitState(() => { w.E.find(e => e.course === '과학실험(A)').refunds = []; });
    const p = w.issuePendingOf(4);
    assert.equal(p.rf.removed.length, 1);
    assert.match(p.text, /지워지거나 고친 환불 1건/);
    const dl = await issueR(w);
    assert.equal(w.choices.length, 1);
    const f = fileOf(dl, 'REFUND');
    assert.ok(f, '지워진 환불만 있어도 명단을 내야 한다');
    assert.equal(sheetIn(f, '정정').rows.length, 1);
    assert.equal(sheetIn(f, '정정').rows[0]['강좌명'], '과학실험(A)');
    assert.equal(w.issueLog[1].nRemoved, 1);
    assert.equal(w.issuePendingOf(4), null, '정정을 낸 뒤에도 할 일이 남았다');
});

test('[R3] 낼 환불이 없으면 기록·파일 없이 알린다', async () => {
    const w = caseWorld();
    assert.equal((await issueR(w)).length, 0);
    assert.match(w.alerts.pop(), /환불이 없습니다/);
    refund(w, '과학실험(A)');
    await issueR(w);
    assert.equal((await issueR(w)).length, 0);
    assert.match(w.alerts.pop(), /모두 환불 명단으로 냈습니다/);
    assert.equal(w.issueLog.length, 1);
});

// ── 두 쪽 기록 ───────────────────────────────────────────────────────────────
test('[X1] [발행 취소]는 쪽마다 가장 최근 것만, 취소한 환불 명단의 환불은 다시 안 낸 것', async () => {
    const w = caseWorld();
    await issueE(w);
    const enr1 = w.issueLog[0];
    refund(w, '과학실험(A)');
    await issueR(w);
    const rfd1 = w.issueLog[1];
    assert.equal(w.canCancelIssue(enr1), true, '수납 쪽의 가장 최근 발행인데 취소할 수 없다');
    assert.equal(w.canCancelIssue(rfd1), true);
    addStudent(w, '둘째', 2);
    await issueE(w);
    assert.equal(w.canCancelIssue(enr1), false, '뒤에 수납요구서 발행이 있는데 취소할 수 있다');
    await w.cancelIssue(rfd1.id);
    assert.ok(!w.issueLog.includes(rfd1));
    assert.ok(w.refundItems(4).every(x => x.inStatement === false), '취소한 환불 명단의 환불을 낸 것으로 본다');
    assert.equal(w.latestIssueFor(4, 'RFD'), null);
});

test('[X2] 예전 [서류 발행] 기록(쪽 구분 없음)은 두 쪽의 기준이다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    // v261201a~v261214 모양: 수납요구서 + 환불 이력서를 한 기록에
    const snap = w.issueSnapshot(4);
    const old = w.recordIssueSet({ q: 4, cur: snap, base: null, corr: null, files: [
        { doc: 'EDU', file: 'x.xlsx', sheets: w.eduModel(4).sheets },
        { doc: 'REFUND', file: 'y.xlsx', sheets: w.refundSheets(4), nBase: 4 }] });
    assert.equal(old.part, undefined);
    assert.equal(w.latestIssueFor(4, 'ENR'), old); assert.equal(w.latestIssueFor(4, 'RFD'), old);
    assert.ok(w.refundItems(4).every(x => x.inStatement), '예전 기록에 실린 환불을 안 낸 것으로 본다');
    assert.equal(w.issuePendingOf(4), null);
    quit(w, '로봇과학(A)');
    const dl = await issueR(w);
    assert.deepEqual(sheetIn(fileOf(dl, 'REFUND'), '전체(4분기 2회)').rows.map(r => r['강좌명']), ['로봇과학(A)']);
    // 예전 기록은 두 쪽 모두 가장 최근이어야 취소할 수 있다
    assert.equal(w.canCancelIssue(old), false);
    // 예전 서류별 기록(form EDU)은 수납 쪽 기준
    const w2 = caseWorld();
    w2.issueLog = [{ id: 'old1', form: 'EDU', q: 4, filter: 'ALL', file: 'x.xlsx', at: ['2026-12-01T00:00:00.000Z'], status: '제출',
        kind: '원본', baseId: null, hash: 'h', snap: w2.issueSnapshot(4), sheets: [{ name: '영어 수강료', rows: [{ '* 학과': '영어', '* 대상금액': 1 }] }] }];
    assert.equal(w2.latestIssueFor(4, 'ENR').id, 'old1'); assert.equal(w2.latestIssueFor(4, 'RFD'), null);
    addStudent(w2, '둘째', 2);
    await issueE(w2);
    assert.equal(w2.issueLog[1].baseId, 'old1');
    let wrote = null;
    w2.XLSX = { utils: { book_new: () => ({ s: [] }), json_to_sheet: rows => ({ rows }), book_append_sheet: (wb, ws, n) => wb.s.push(n) }, writeFile: (wb, name) => { wrote = { wb, name }; } };
    await w2.redownloadIssue('old1');
    assert.ok(wrote && wrote.wb.s[0] === '영어 수강료');
});

test('[X3] [기존에 낸 서류 등록]은 수납요구서·환불 명단·청구서를 파일 없이 기록한다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    w.downloads = [];
    await w.recordCurrentAsIssued();
    assert.equal(w.downloads.length, 0);
    assert.equal(w.issueLog.map(r => r.form + (r.part || '')).join(), 'SETENR,SETRFD,INV,INV,INV');
    assert.ok(w.issueLog.every(r => r.manual === true));
    assert.equal(Object.keys(w.SysSet.closedSess).sort().join(), '4_0,4_1,4_2');
    assert.equal(w.issuePendingOf(4), null);
    quit(w, '영어(A)');
    const dl = await issueR(w);
    assert.deepEqual(sheetIn(fileOf(dl, 'REFUND'), '전체(4분기 2회)').rows.map(r => r['강좌명']), ['영어(A)'], '등록한 뒤의 환불만 나와야 한다');
    // 파일 없이 등록한 수납요구서는 [수납요구서 발행]으로 파일을 받을 수 있다
    await issueE(w);
    assert.ok(fileOf(w.downloads, 'EDU'));
});

// [C1] 연쇄 일치(정답을 몰라도 되는 불변식): 무작위 편집과 두 발행을 섞어도
//      · 수강 변동 명단 차액 합 = 그 줄들의 낼 돈(스냅샷 자부담) 변화, 학과별 요약 증감 합 = 차액 합
//      · 변동 명단에 안 실린 변화는 환불만으로 바뀐 줄뿐(지금 자부담 − 지난 자부담 = 실린 차액 + 환불로만 바뀐 줄)
//      · 환불 명단: 회차마다 합계 시트 = 회차 시트, 지워진 환불이 없으면 회차 명단 합 = 누계
test('[C1] 무작위 편집·발행을 섞어도 변동 명단·환불 명단이 장부와 맞는다 (30개 장부)', async () => {
    const { buildScenario } = require('./fuzz-engine');
    const vm = require('vm'), fs = require('fs'), path = require('path');
    let nE = 0, nR = 0;
    for (let seed = 1; seed <= 30; seed++) {
        const w = buildScenario(seed);
        // 퍼즈 시나리오가 app-issue.js를 이미 올린다(B10) — 두 번 올리면 const 중복 선언으로 실패한다
        ['app-xlsx.js'].concat(typeof w.issueSnapshot === 'function' ? [] : ['app-issue.js']).forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf-8'), w, { filename: f }));
        stub(w); w.issueLog = [];
        const q = [1, 2, 3, 4].find(x => w.eduData(x).length > 0);
        if (!q) continue;
        w.gQ = q;
        await issueE(w);
        const is3D = w.SysSet.accType === 'SEPARATED';
        const selfR = r => (r ? r[11] + r[12] + (is3D ? r[13] : 0) : 0);
        const selfTot = snap => snap.rows.reduce((t, r) => t + selfR(r), 0);
        let rnd = seed * 7, removedAny = false;
        const pick = arr => arr[(rnd = (rnd * 1103515245 + 12345) % 2147483648) % arr.length];
        const roundSums = [];
        for (let step = 0; step < 5; step++) {
            const e = pick(w.E.filter(x => x.q === q));
            const kind = pick(['adjust', 'before', 'quit', 'offset', 'unrefund']);
            w.commitState(() => {
                if (kind === 'adjust') e.adjusts.push({ title: 'x', amtT: pick([-20000, -5000, 10000]), amtB: 0, amtM: 0 });
                else if (kind === 'before' || kind === 'quit') { w.captureEnrollmentBaseline(e); e.refunds.push(kind === 'before' ? { sessIdx: 0, ty: 'BEFORE', ah: 0, bkRefTy: pick(['NONE', 'FULL']), bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 } : { sessIdx: 1, ty: 'STUDENT', ah: 0, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 }); w.updateFrozenSplit(e); }
                else if (kind === 'unrefund') { if (e.refunds.length) { e.refunds.pop(); removedAny = true; } }
                else { w.SysSet.refundOffset = w.SysSet.refundOffset || {}; const k = w.refundOffsetKey(q, w.uid(e.g, e.b, e.n, e.name)); if (w.SysSet.refundOffset[k]) delete w.SysSet.refundOffset[k]; else w.SysSet.refundOffset[k] = { at: 'x' }; }
            });
            // 수납 쪽
            const base = w.latestIssueFor(q, 'ENR');
            const cur = w.issueSnapshot(q);
            const ch = w.enrollChanges(base.snap, cur);
            const dl = await issueE(w);
            if (ch.items.length) {
                const f = fileOf(dl, 'CHG');
                const rows = sheetIn(f, '수강 변동').rows;
                const listed = ch.items.reduce((t, x) => t + selfR(x.after) - selfR(x.before), 0);
                assert.equal(sum(rows, '차액'), listed, `seed ${seed}: 변동 명단 차액 합 ≠ 그 줄들의 낼 돈 변화`);
                assert.equal(sum(sheetIn(f, '학과별 요약').rows, '증감'), sum(rows, '차액'), `seed ${seed}: 학과별 요약 ≠ 차액 합`);
                const skipped = ch.skipped.reduce((t, x) => t + selfR(x.after) - selfR(x.before), 0);
                assert.equal(listed + skipped, selfTot(cur) - selfTot(base.snap), `seed ${seed}: 실린 차액 + 환불만 바뀐 줄 ≠ 낼 돈 전체 변화`);
                assert.ok(ch.skipped.every(x => x.kinds.length === 1 && x.kinds[0] === '환불'), `seed ${seed}: 환불 아닌 변화가 명단에서 빠졌다`);
                nE++;
            }
            // 환불 쪽
            const rdl = await issueR(w);
            const rf = fileOf(rdl, 'REFUND');
            if (rf) {
                const all = sheetLike(rf, /^전체\(/);
                const tot = sheetIn(rf, '합계').rows;
                const rows = all ? all.rows : [];
                const items = ['수강료', '교재비'].concat(is3D ? ['재료비'] : []);
                const refundSum = rows.reduce((t, r) => t + items.reduce((s, k) => s + r[`${k}환불액`], 0), 0);
                assert.equal(sum(tot, '계'), rows.reduce((t, r) => t + items.reduce((s, k) => s + r[`초3공제_${k}`] + r[`자유공제_${k}`] + r[`자부담_${k}`], 0), 0), `seed ${seed}: 합계 시트 ≠ 회차 시트`);
                roundSums.push(refundSum);
                nR++;
            }
        }
        if (!removedAny) {
            const ls = w.refundItems(q);
            const cum = ls.reduce((t, x) => t + (x.r.rt || 0) + (x.r.rb || 0) + (is3D ? (x.r.rm || 0) : 0), 0);
            assert.equal(roundSums.reduce((a, b) => a + b, 0), cum, `seed ${seed}: 회차 명단 합 ≠ 누계`);
        }
        assert.equal(w.issuePendingOf(q), null, `seed ${seed}: 두 쪽을 다 낸 뒤에도 할 일이 남았다`);
    }
    assert.ok(nE >= 20, `수강 변동 명단을 만든 경우가 너무 적다: ${nE}`);
    assert.ok(nR >= 20, `환불 명단을 만든 경우가 너무 적다: ${nR}`);
});

test('[C4] 환불 이력서: 상계 학생이 있으면 "처리한 순서" 안내가 붙는다', () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)');
    assert.ok(!/처리한 순서/.test(w.refundSheets(4)[0].notes.join(' ')), '상계 학생이 없는데 안내가 붙었다');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    assert.match(w.refundSheets(4)[0].notes.join(' '), /처리한 순서/);
});

// ── 상계 학생 환불: 처리한 순서 3분할과 발행 회차 (헌법 제6조 3의3, 2026-12-01) ────────────
const refRow = (file, course) => sheetLike(file, /^전체\(/).rows.find(r => r['강좌명'] === course);
const budgets = r => ({ cho3: r['초3공제_수강료'] + r['초3공제_교재비'], free: r['자유공제_수강료'] + r['자유공제_교재비'], self: r['자부담_수강료'] + r['자부담_교재비'] });
const heldBy = (w, course) => { const h = w.Hs.find(x => x.c === course && x.q === 4); return { cho3: h.tc + h.bc, free: h.tf + h.bf, self: h.finT + h.finB }; };

test('[O1] 실제 사례: 나중에 환불한 강좌는 그때 받던 지원금·자부담 그대로 돌려준다(상계로 옮겨 온 지원금 포함)', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)'); refund(w, '로봇과학(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    const dl1 = clone(await issueR(w));                     // 1회: 과학·로봇
    const engHeld = heldBy(w, '영어(A)');
    assert.ok(engHeld.free > 0, '상계로 영어에 지원금이 옮겨 와야 사례와 같은 모양이다');
    refund(w, '영어(A)');
    const dl2 = clone(await issueR(w));                     // 2회: 영어
    const eng = refRow(fileOf(dl2, 'REFUND'), '영어(A)');
    assert.deepEqual(budgets(eng), engHeld, '영어 환불이 그때 영어가 받던 지원금·자부담과 다르다');
    assert.equal(eng['발행회차'], '2회');
    ['과학실험(A)', '로봇과학(A)'].forEach(c => {
        const a = refRow(fileOf(dl1, 'REFUND'), c), b = sheetIn(fileOf(dl2, 'REFUND'), '누계(4분기)').rows.find(r => r['강좌명'] === c);
        assert.deepEqual(budgets(b), budgets(a), `${c}: 이미 낸 환불 줄의 3분할이 바뀌었다`);
        assert.equal(b['발행회차'], '1회');
    });
    assert.ok(sheetIn(fileOf(dl2, 'REFUND'), '누계(4분기)').notes.some(n => /1회 = .*2회 = 이번 발행/.test(n)), '회차 설명이 없다');
});

test('[O2] 새 환불과 조정이 같은 강좌에 섞이면 "확인 필요"로 표시하고, 항목 합은 여전히 환불액과 같다', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    refund(w, '과학실험(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    await issueBoth(w);
    w.commitState(() => { w.E.find(e => e.course === '영어(A)').adjusts.push({ title: 'x', amtT: 30000, amtB: 0, amtM: 0 }); });
    refund(w, '영어(A)');
    const row = refRow(fileOf(await issueR(w), 'REFUND'), '영어(A)');
    assert.equal(row['처리'], '상계(확인 필요)');
    ['수강료', '교재비'].forEach(k => assert.equal(row[`초3공제_${k}`] + row[`자유공제_${k}`] + row[`자부담_${k}`], row[`${k}환불액`], k));
});

test('[O3] 무작위 편집·발행을 섞어도: 줄마다 3분할 합 = 환불액, 이미 낸 상계 줄은 다음 발행에서도 그대로 (30개 장부)', async () => {
    const { buildScenario } = require('./fuzz-engine');
    const vm = require('vm'), fs = require('fs'), path = require('path');
    let kept = 0, ordered = 0;
    for (let seed = 1; seed <= 30; seed++) {
        const w = buildScenario(seed);
        // 퍼즈 시나리오가 app-issue.js를 이미 올린다(B10) — 두 번 올리면 const 중복 선언으로 실패한다
        ['app-xlsx.js'].concat(typeof w.issueSnapshot === 'function' ? [] : ['app-issue.js']).forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf-8'), w, { filename: f }));
        stub(w); w.issueLog = [];
        const q = [1, 2, 3, 4].find(x => w.E.filter(e => e.q === x).length >= 3);
        if (!q) continue;
        w.gQ = q;
        let rnd = seed * 13;
        const pick = arr => arr[(rnd = (rnd * 1103515245 + 12345) % 2147483648) % arr.length];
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
                if (!(x.e.adjusts || []).some(a => (a.amtT || 0) < 0 || (a.amtB || 0) < 0 || (a.amtM || 0) < 0)) [['T', 'rt'], ['B', 'rb'], ['M', 'rm']].forEach(([k, rk]) => assert.equal(x.split['cho3' + k] + x.split['free' + k] + x.split['self' + k], x.r[rk] || 0, `seed ${seed} ${tag} ${x.e.course} ${k}: 3분할 합 ≠ 환불액`));
                assert.ok(Object.values(x.split).every(v => v >= 0), `seed ${seed} ${tag} ${x.e.course}: 음수 3분할`);
                if (w.refundModeLabel(x.e) === '상계' && prev.has(x.ikey) && x.how === '발행본') {
                    assert.equal(JSON.stringify(x.split), prev.get(x.ikey), `seed ${seed} ${tag} ${x.e.course}: 이미 낸 상계 줄의 3분할이 그때 낸 것과 다르다`);
                    kept++;
                }
            });
            const before = w.refundItems(q);
            check(before, '발행 전');
            ordered += before.filter(x => x.how === '처리 순서').length;
            prev = new Map(before.map(x => [x.ikey, JSON.stringify(x.split)]));
            // 수납요구서도 섞어 낸다(수납 쪽 발행은 환불 회차를 바꾸지 않는다)
            if (step % 2) await issueE(w);
            await issueR(w);
            const items = w.refundItems(q);
            check(items, '발행 후');
            prev = new Map(items.map(x => [x.ikey, JSON.stringify(x.split)]));
        }
    }
    assert.ok(kept >= 20, `이미 낸 상계 줄을 다시 본 경우가 너무 적다: ${kept}`);
    assert.ok(ordered >= 5, `처리 순서로 나눈 경우가 너무 적다: ${ordered}`);
});

test('[O4] 예전 방식 기록(수납요구서·청구서만)과 수납요구서 발행은 회차로 세지 않고, 그 기록 사이의 변화로 처리 순서를 나눈다', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    const legacy = (form, id) => w.issueLog.push({ id, form, q: 4, filter: 'ALL', file: 'x.xlsx', at: ['2026-11-01T00:00:00.000Z'], status: '제출',
        kind: '원본', baseId: null, hash: id, snap: w.issueSnapshot(4), sheets: [] });
    w.issueLog = [];
    legacy('EDU', 'L0'); legacy('INVOICE', 'L1');                       // 환불 전 수납요구서·청구서
    const sciHeld = heldBy(w, '과학실험(A)');
    refund(w, '과학실험(A)');
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(4, stu)]: { at: 'x' } }; });
    await issueE(w);                                                    // 과학 환불·상계 뒤 수납요구서만 냄(새 방식)
    const engHeld = heldBy(w, '영어(A)');
    refund(w, '영어(A)');
    const ref = fileOf(await issueR(w), 'REFUND');                      // 환불 명단은 이번이 처음
    const sci = refRow(ref, '과학실험(A)'), eng = refRow(ref, '영어(A)');
    assert.equal(sci['발행회차'], '1회'); assert.equal(eng['발행회차'], '1회');
    assert.deepEqual(budgets(sci), sciHeld, '과학실험: 환불 직전 발행(L1) 때 받던 몫이 아니다');
    assert.deepEqual(budgets(eng), engHeld, '영어: 직전 발행(수납요구서) 때 받던 몫(상계로 옮겨 온 지원금 포함)이 아니다');
});

test('[O5] 환불 이력서 화면: 발행 전엔 미발행(다음 회차), 발행하면 그 회차·시각으로 바뀐다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    let it = w.refundItems(4)[0];
    assert.equal(it.inStatement, false); assert.equal(it.round, 1);
    await issueE(w);
    assert.equal(w.refundItems(4)[0].inStatement, false, '수납요구서 발행이 환불을 낸 것으로 만들었다');
    await issueR(w);
    it = w.refundItems(4)[0];
    assert.equal(it.inStatement, true); assert.equal(it.round, 1); assert.match(it.issuedAtText, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    refund(w, '영어(A)');
    const items = w.refundItems(4);
    assert.equal(items.map(x => [x.e.course, x.inStatement, x.round].join()).sort().join(' / '), '과학실험(A),true,1 / 영어(A),false,2');
    await w.cancelIssue(w.latestIssueFor(4, 'RFD').id);
    assert.ok(w.refundItems(4).every(x => x.inStatement === false));
});

// ── 발행 기록 저장 형식 2와 변동 사유 (2026-12-01) ───────────────────────────────
test('[F1] 형식 2: 지문이 짧고, 바뀌지 않은 시트는 참조, 다시 받기는 그때와 글자까지 같다(백업 왕복 뒤에도)', async () => {
    const w = caseWorld();
    const dl1 = clone(await issueE(w));
    const r1 = w.issueLog[0];
    assert.equal(r1.fmt, 2);
    assert.equal(r1.hash.length, 16, '지문이 짧지 않다');
    w.commitState(() => { w.C['로봇과학(A)'][4].t = 250000; });
    const dl2 = clone(await issueE(w));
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
    await issueBoth(w);
    refund(w, '영어(A)');
    await issueBoth(w);
    const v1 = w.issueLog.map(r => {
        const o = clone(r); delete o.fmt;
        Object.keys(o.docs).forEach(k => { o.docs[k].sheets = clone(w.issueDocSheets(r, k)); });
        o.hash = JSON.stringify([o.snap, o.docs]);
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
    const raw = JSON.parse(backupText(w)); raw.issueLog = clone(v1);
    const { saved } = await simulateRestore(JSON.stringify(raw));
    const w3 = await simulateReload(saved, ['app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js']);
    assert.ok(w3.issueLog.every(r => r.fmt === 2 && r.hash.length === 16), '불러올 때 형식 2로 바뀌지 않았다');
    w3.issueLog.forEach((r, i) => Object.keys(r.docs).forEach((k, j) => assert.equal(JSON.stringify(w3.issueDocSheets(r, k)), before[i][j], `불러온 뒤 ${i}번 기록 ${k}`)));
    assert.equal(w.refundItems(4).map(x => x.e.course + x.round).sort().join(), roundBefore, '환불 회차가 바뀌었다');
});

test('[R4] 변동 사유: 환불·조정·상계·기타로 나눈다', async () => {
    const w = caseWorld();
    const stu = w.uid(5, 1, 1, '학생');
    await issueE(w);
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
    const dl = await issueE(w);
    assert.ok(sheetIn(fileOf(dl, 'CHG'), '수강 변동').rows.every(r => r['사유']), '수강 변동 명단에 사유가 빈 줄이 있다');
    const w2 = caseWorld(); await issueE(w2);
    const b2 = w2.issueLog[0].snap;
    w2.commitState(() => { w2.C['영어(A)'][4].t = 250000; });
    const rs2 = w2.issueChangeReasons(b2, w2.issueSnapshot(4));
    assert.ok(rs2.items.length && rs2.items.some(x => x.kinds.includes('기타')));
});

test('[R5] 무작위 편집: 바뀐 줄은 모두 사유를 받고, 환불·조정한 강좌는 그 사유를, 환불·조정만 했으면 기타는 없다 (30개 장부)', async () => {
    const { buildScenario } = require('./fuzz-engine');
    const vm = require('vm'), fs = require('fs'), path = require('path');
    let n = 0;
    for (let seed = 1; seed <= 30; seed++) {
        const w = buildScenario(seed);
        // 퍼즈 시나리오가 app-issue.js를 이미 올린다(B10) — 두 번 올리면 const 중복 선언으로 실패한다
        ['app-xlsx.js'].concat(typeof w.issueSnapshot === 'function' ? [] : ['app-issue.js']).forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf-8'), w, { filename: f }));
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
    addStudent(w, '둘째', 2);
    await issueE(w);
    w.commitState(() => { w.E = w.E.filter(e => e.name !== '둘째'); });
    await issueE(w);
    assert.equal(w.issueLog.length, 2);
    assert.ok(!(w.uid(5, 1, 2, '둘째') in w.issueLog[1].snap.names));
    const { saved } = await simulateRestore(backupText(w));
    const w2 = await simulateReload(saved, ['app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js']);
    assert.equal(JSON.stringify(w2.issueLog), JSON.stringify(w.issueLog));
});

test('[I3] 되돌리기로 편집을 취소해도 발행 기록은 남는다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    await issueR(w);
    assert.equal(w.issueLog.length, 1);
    w.updateUndoButton = () => {};
    assert.ok(w.undoTo(w.undoPos - 1), '되돌릴 작업이 없다');
    assert.equal(w.E.find(e => e.course === '과학실험(A)').refunds.length, 0, '되돌리기가 환불을 취소하지 못했다');
    assert.equal(w.issueLog.length, 1, '되돌리기가 발행 기록까지 지웠다');
});

test('[I4] 백업 → 복구 → 새로고침 뒤에도 발행 기록이 그대로다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    await issueBoth(w);
    const before = JSON.stringify(w.issueLog);
    const { saved } = await simulateRestore(backupText(w));
    // 두 번째 기록의 스냅샷은 앞 기록 기준으로 줄여 저장된다 — 푸는 app-issue.js까지 실은 앱으로 연다
    const w2 = await simulateReload(saved, ['app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js']);
    assert.equal(JSON.stringify(w2.issueLog), before);
});

// ── 되돌리기와 발행 이력 (2026-12-02) ─────────────────────────────────────────
test('[U1] 지웠다가 같은 내용으로 다시 넣은 환불은 새 환불이다(예전 발행 회차·3분할을 가져오지 않는다)', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    await issueR(w);                                                   // 1회: 과학 환불
    w.commitState(() => { w.E.find(e => e.course === '과학실험(A)').refunds = []; });
    await issueR(w);                                                   // 2회: 지워진 환불 정정
    refund(w, '과학실험(A)');                                           // 같은 환불을 다시
    const it = w.refundItems(4).find(x => x.e.course === '과학실험(A)');
    assert.equal(it.inStatement, false, '다시 넣은 환불을 이미 낸 것으로 표시했다');
    assert.equal(it.round, 3);
    assert.match(w.pendingIssueQuarters()[0].text, /안 낸 환불 1건/);
    const dl = await issueR(w);
    assert.equal(refRow(fileOf(dl, 'REFUND'), '과학실험(A)')['발행회차'], '3회');
});

test('[U2] 발행하면 [다시 적용] 목록을 비운다(발행 뒤에 되돌린 작업이 말없이 돌아오지 않게)', async () => {
    const w = caseWorld();
    w.updateUndoButton = () => {}; w.renderAll = () => {};
    refund(w, '과학실험(A)');
    w.undoTo(w.undoPos - 1);
    assert.ok(w.canRedoTo(w.undoPos), '되돌린 작업을 다시 적용할 수 있어야 한다(전제)');
    await issueE(w);
    assert.equal(w.canRedoTo(w.undoPos), false, '발행한 뒤에도 다시 적용할 수 있다');
    assert.ok(w.undoPos >= 0);
});

test('[U3] 이미 발행한 서류에 들어간 작업을 되돌리려 하면 알린다', async () => {
    const w = caseWorld();
    refund(w, '과학실험(A)');
    const opAt = w.undoHistory[w.undoHistory.length - 1].at;
    assert.equal(w.undoIssueWarning(opAt), '', '발행 전에는 경고하지 않는다');
    await new Promise(r => setTimeout(r, 5));
    await issueR(w);
    assert.match(w.undoIssueWarning(opAt), /4분기 .* 발행/);
    await new Promise(r => setTimeout(r, 5));
    refund(w, '영어(A)');
    assert.equal(w.undoIssueWarning(w.undoHistory[w.undoHistory.length - 1].at), '', '발행 뒤에 한 작업은 경고하지 않는다');
});
