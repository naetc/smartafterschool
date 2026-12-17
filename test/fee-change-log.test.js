/* ==========================================================================
   작업 기록에 '고치기 전 → 고친 뒤' 요금 값 남기기 (2026-12-14)

   [왜] 테스트로 강좌 요금을 고치고 새로고침했더니 되돌리기 목록이 사라졌고, 작업 기록에는
        "강좌 [X] 요금표 수정(instTot)"만 남아 원래 값을 알 길이 없었다. 실무자도 겪을 수 있다.
   [2단계] 2스텝 이후(수강·조정·환불·차감 순서, 지원 대상, 설정)도 같은 방식으로 남긴다. 사람이 넣는 칸만 보고,
        엔진이 다시 계산해 넣는 값(환불액·지원금 나눔)과 연락처는 적지 않는다. 지운 조정·환불은 내용을 남긴다.
   [검사] 1스텝의 진짜 입력 함수(부서 마스터·강좌 요금표 수정, 초기화, 운영 끄기, 부서 추가·삭제, 엑셀 업로드)와
        되돌리기를 불러, 저장된 작업 기록(activityLog)에 원래 값과 새 값이 남는지 본다.
   불변식: 요금 값이 바뀐 작업은 원래 값을 하나 이상 남긴다 / 요금이 그대로인 작업은 아무것도 덧붙이지 않는다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { freshUi } = require('./harness');
const XLSXNode = require(path.join(__dirname, '..', 'vendor/xlsx/xlsx.full.min.js'));

function world() {
    const w = freshUi({}, []);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app-db.js'), 'utf-8'), w, { filename: 'app-db.js' });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app-ui-settle.js'), 'utf-8'), w, { filename: 'app-ui-settle.js' });
    w.dbSet = async () => {}; w.dbGet = async () => undefined; w.save = async () => {};
    w.renderAll = () => {}; w.showToast = () => {}; w.showAlert = () => {};
    w.showConfirm = async () => true; w.showPrompt = async () => '삭제';
    w.confirmAccTypeBeforeFirstDept = async () => true;
    w.notifyAmountChange = () => {}; w.notifyCourseAmountChange = () => {};
    w.XLSX = XLSXNode; w.mdlCourseUpload = { show() {}, hide() {} };
    w.gQ = 1;
    const v = { cnt: 1, inst_m: 32000, mgmt_m: 1000, b: 20000, m: 0, unit: 1, mh: '4,4,4' };
    w.M = { '바둑': { 1: { ...v }, 2: { ...v }, 3: { ...v }, 4: { ...v } }, '로봇': { 1: { ...v, inst_m: 35000 }, 2: { ...v, inst_m: 35000 }, 3: { ...v, inst_m: 35000 }, 4: { ...v, inst_m: 35000 } } };
    w.regenerateC();
    w.E = []; w.F = [];
    w.commitState(() => {});
    w.activityLog.length = 0;
    return w;
}
const el = value => ({ value, classList: { add() {}, remove() {} }, dataset: {} });
const last = w => w.activityLog[w.activityLog.length - 1];
const lines = w => (last(w).detail || []).join('\n');

test('[요금 기록] 부서 마스터 수정: 원래 값과 새 값, 분기를 남기고 다시 계산된 강좌 요금표 줄은 적지 않는다', async () => {
    const w = world();
    await w.updateM('바둑', 'inst_m', el('35,000'));
    assert.equal(lines(w), '부서 바둑 월 강사료 32,000원 → 35,000원 (1분기)');
    await w.updateM('바둑', 'mh', el('4,4,0'));
    assert.equal(lines(w), '부서 바둑 차수별시수 4,4,4 → 4,4,0 (1분기)');
});

test('[요금 기록] 강좌 요금표 수정: 직접 고친 칸과 그 때문에 같이 바뀐 칸', async () => {
    const w = world();
    w.updateC('바둑', 'instTot', el('100,000'));
    assert.equal(lines(w), '강좌 바둑 강사료 96,000원 → 100,000원 (1분기)');
    w.updateC('바둑', 'mh', el('4,4,0'));
    assert.match(lines(w), /강좌 바둑 차수별시수 4,4,4 → 4,4,0 \(1분기\)/);
    assert.match(lines(w), /강좌 바둑 강사료 100,000원 → 66,660원 \(1분기\)/, '비례로 줄어든 강사료(버림)도 원래 값이 남아야 한다');
});

test('[요금 기록] 초기화(↻): 지워지는 수동 요금이 남는다', async () => {
    const w = world();
    w.updateC('로봇', 'instTot', el('110,000'));
    w.resetC('로봇', 1);
    assert.equal(lines(w), '강좌 로봇 강사료 110,000원 → 105,000원 (1분기)');
});

test('[요금 기록] 운영 끄기·부서 삭제·부서 추가', async () => {
    const w = world();
    await w.toggleDeptActive('로봇', 1, false);
    assert.equal(lines(w), '부서 로봇 운영 운영 → 미운영 (1분기)');
    await w.delDept('바둑');
    assert.match(lines(w), /^부서 삭제: 바둑 \(1~4분기 강좌수 1, 월 강사료 32,000원, 월 수용비 1,000원, 기초 교재비 20,000원, 기초 재료비 0원, 주간단위 1, 차수별시수 4,4,4\)$/);
    const inputs = { c_dept: '미술', c_cnt: '1', c_inst_m: '40000', c_mgmt_m: '0', c_b: '0', c_unit: '1', c_mh: '4,4,4' };
    w.val = id => (inputs[id] != null ? inputs[id] : '');
    await w.addDeptMaster();
    assert.match(lines(w), /^부서 추가: 미술 \(/);
});

test('[요금 기록] 엑셀 업로드: 네 분기가 같으면 한 줄로 묶는다', async () => {
    const w = world();
    const wb = XLSXNode.utils.book_new();
    XLSXNode.utils.book_append_sheet(wb, XLSXNode.utils.json_to_sheet([
        { '부서명': '바둑', '강좌수': 1, '월 강사료': 33000, '월 수용비': 1000, '분기 기초 교재비': 20000, '주간단위': 1, '차수별시수': '4,4,4' },
        { '부서명': '로봇', '강좌수': 1, '월 강사료': 35000, '월 수용비': 1000, '분기 기초 교재비': 20000, '주간단위': 1, '차수별시수': '4,4,4' }]), '부서');
    w.$('fileCourse').files = [{ name: 'x.xlsx' }];
    w.readFileAsArrayBuffer = async () => XLSXNode.write(wb, { type: 'buffer', bookType: 'xlsx' });
    w.renderCourseUploadAsk = () => w.execCourseUpload('APPEND');
    await w.upCourse();
    assert.equal(lines(w), '부서 바둑 월 강사료 32,000원 → 33,000원 (1~4분기)');
});

test('[요금 기록] 되돌리기와 다시 적용도 무엇이 바뀌었는지 남긴다. 장부가 그대로인 작업은 기록하지 않는다', async () => {
    const w = world();
    await w.updateM('바둑', 'inst_m', el('35,000'));
    w.undoTo(w.undoPos - 1);
    assert.match(last(w).text, /^되돌리기/);
    assert.equal(lines(w), '부서 바둑 월 강사료 35,000원 → 32,000원 (1분기)');
    w.redoTo(w.undoPos);
    assert.equal(lines(w), '부서 바둑 월 강사료 32,000원 → 35,000원 (1분기)');
    const n = w.activityLog.length;
    w.commitState(() => {}, null, '분기 바꾸기');
    assert.equal(w.activityLog.length, n, '바뀐 것이 없으면 기록하지 않는다');
});

test('[요금 기록] 저장되는 작업 기록에 남는다(새로고침해도 볼 수 있다)', async () => {
    const w = world();
    let saved = null;
    w.dbSet = async (k, v) => { if (k === w.activityKey()) saved = v; };
    await w.updateM('바둑', 'b', el('25,000'));
    assert.equal(JSON.stringify(saved[saved.length - 1].detail), JSON.stringify(['부서 바둑 기초 교재비 20,000원 → 25,000원 (1분기)']));
});

test('[요금 기록] 바뀐 줄이 많으면 30줄까지만 남기고 나머지 건수를 적는다', () => {
    const w = world();
    const mk = n => { const o = {}; for (let i = 0; i < 40; i++) o['부서' + String(i).padStart(2, '0')] = { 1: { inst_m: n } }; return o; };
    const d = w.describeLedgerChanges({ M: mk(1000), C: {} }, { M: mk(2000), C: {} });
    assert.equal(d.length, 31);
    assert.equal(d[30], '… 외 10건');
});

// ── 2스텝 이후 ─────────────────────────────────────────────────────────────
function roster(w) {
    w.E = [
        { q: 1, g: 3, b: 1, n: 5, name: '가람', course: '바둑', seq: 0, refunds: [], adjusts: [] },
        { q: 1, g: 3, b: 1, n: 5, name: '가람', course: '로봇', seq: 1, refunds: [], adjusts: [] },
        { q: 1, g: 4, b: 2, n: 1, name: '나래', course: '바둑', refunds: [], adjusts: [] },
    ];
    w.F = [{ g: 3, b: 1, n: 5, name: '가람', startQ: 1, startSess: 0, courses: {} }];
    w.commitState(() => {});
    w.activityLog.length = 0;
    w.cUid = w.uid(3, 1, 5, '가람');
    w.cEnrolls = [0, 1];
    w.unlockForEdit = async () => true; w.askUnlock = async () => true;
    w.bootstrap = { Modal: { getInstance: () => null } };   // 하네스에는 팝업 부품이 없다
    w.el('f_n').focus = () => {};
}

test('[변경 기록] 조정 추가·삭제: 지운 조정의 내용이 남는다. 다른 학생의 지원금 변동 줄은 쏟아지지 않는다', async () => {
    const w = world(); roster(w);
    w.cActiveEIdx = 0;
    const inputs = { c_adj_title: '교재 미구입', c_adj_t: '0', c_adj_b: '-20000' };
    w.val = id => (inputs[id] != null ? inputs[id] : '');
    await w.addConsoleAdj();
    assert.equal(lines(w), "조정 추가: 3-1-5 가람 1분기 바둑 '교재 미구입' 수강료 0원 · 교재비 -20,000원");
    await w.delConsoleHist('adj', 0, 0);
    assert.equal(lines(w), "조정 삭제: 3-1-5 가람 1분기 바둑 '교재 미구입' 수강료 0원 · 교재비 -20,000원");
});

test('[변경 기록] 환불 삭제: 사유·차수·시수가 남고, 엔진이 다시 계산한 환불액 변화는 적지 않는다', async () => {
    const w = world(); roster(w);
    w.commitState(() => {
        const e = w.E[2]; w.captureEnrollmentBaseline(e);
        e.refunds.push({ sessIdx: 2, ty: 'STUDENT', ah: 1, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
        w.updateFrozenSplit(e);
    }, null, '환불 등록');
    assert.equal(lines(w), '환불 추가: 4-2-1 나래 1분기 바둑 3차 포기(1시수)');
    w.updateC('바둑', 'instTot', el('90,000'));
    assert.doesNotMatch(lines(w), /나래/, '요금표를 고쳐 환불액이 다시 계산돼도 환불 줄을 만들지 않는다');
    await w.delConsoleHist('ref', 0, 2);
    assert.equal(lines(w), '환불 삭제: 4-2-1 나래 1분기 바둑 3차 포기(1시수)');
});

test('[변경 기록] 강좌 이동·차감 순서·수강 삭제(함께 지워진 조정)', async () => {
    const w = world(); roster(w);
    w.moveCourseSeq(1, -1);
    assert.equal(lines(w), '지원금 차감 강좌 순서: 3-1-5 가람 1분기 바둑 → 로봇 ⇒ 로봇 → 바둑');
    w.curMoveIdxs = [2]; w.val = id => (id === 'mv_courseSelect' ? '로봇' : '');
    w.execMoveCourse();
    assert.equal(lines(w), '강좌 이동: 4-2-1 나래 1분기 바둑 → 로봇');
    w.commitState(() => { w.E[0].adjusts.push({ title: '형제', amtT: -10000, amtB: 0, amtM: 0 }); });
    await w.delE(0);
    assert.match(lines(w), /^수강 삭제: 3-1-5 가람 1분기 \S+ — 함께 지워진 조정 '형제' 수강료 -10,000원 · 교재비 0원$/);
});

test('[변경 기록] 지원 대상: 추가·시작 시점·삭제', async () => {
    const w = world(); roster(w);
    const inputs = { f_nm: '나래', f_g: '4', f_b: '2', f_n: '1', f_sq: '1', f_ss: '2' };
    w.val = id => (inputs[id] != null ? inputs[id] : '');
    w.addFree();
    assert.equal(lines(w), '지원 대상 추가: 4-2-1 나래 자유수강권 1분기 2차부터');
    w.commitState(() => { w.F[0].startQ = 2; w.F[0].startSess = 2; });
    assert.equal(lines(w), '지원 시작: 3-1-5 가람 1분기 1차 → 2분기 3차');
    w.delF(1);
    assert.equal(lines(w), '지원 대상 삭제: 4-2-1 나래 자유수강권 1분기 2차부터');
});

test('[변경 기록] 설정: 지원금 금액·공제 순서·상계 지정', async () => {
    const w = world(); roster(w);
    w.commitState(() => { w.SysSet.freeAnnual = 500000; w.SysSet.cho3Priority = 'B,T'; });
    assert.match(lines(w), /설정 초3 공제 순서: 수강료→교재비 → 교재비→수강료/);
    assert.match(lines(w), /설정 자유수강권 연간 총액: [\d,]+원 → 500,000원/);
    w.commitState(() => { w.SysSet.refundOffset = { [w.refundOffsetKey(1, w.uid(4, 2, 1, '나래'))]: { at: 'x' } }; });
    assert.equal(lines(w), '환불 지원금 상계 지정: 4-2-1 나래 1분기');
});

test('[변경 기록] 명단을 한꺼번에 올리면 한 줄로 묶는다', async () => {
    const w = world(); roster(w);
    w.commitState(() => { for (let n = 10; n < 30; n++) w.E.push({ q: 1, g: 2, b: 1, n, name: '학생' + n, course: '바둑', refunds: [], adjusts: [] }); });
    assert.equal(lines(w), '수강 추가 20건 (1분기 바둑 20명)');
});

// [2026-12-17] 기록 제목에 분기와 무엇을 했는지(사용자: "운영상태 변경 기록에 분기 표시가 없어" — 2분기·4분기를 구분 못 함)
test('[요금 기록] 기록 제목: 분기와 켜고 끔을 적는다', async () => {
    const w = world();
    w.gQ = 2;
    await w.toggleDeptActive('로봇', 2, false);
    assert.equal(last(w).text, '2분기 부서 [로봇] 폐강(미운영)');
    await w.toggleDeptActive('로봇', 2, true);
    assert.equal(last(w).text, '2분기 부서 [로봇] 운영 다시 시작');
    await w.toggleCourseActive('바둑', 4, false);
    assert.equal(last(w).text, '4분기 강좌 [바둑] 폐강(미운영)');
    w.E.push({ g: 1, b: 1, n: 1, name: '가', q: 3, course: '바둑', refunds: [], adjusts: [] });
    await w.toggleCourseActive('바둑', 3, false);
    assert.equal(last(w).text, '3분기 강좌 [바둑] 폐강(미운영) — 수강생 1명 미배정으로 옮김');
    await w.updateM('바둑', 'inst_m', el('35,000'));
    assert.equal(last(w).text, '2분기 부서 [바둑] 월 강사료 수정');
    w.updateC('로봇', 'instTot', el('110,000'));
    assert.match(last(w).text, /^2분기 강좌 \[로봇\] /);
    w.resetC('로봇', 2);
    assert.match(last(w).text, /^2분기 강좌 \[로봇\] 요금 초기화/);
});
