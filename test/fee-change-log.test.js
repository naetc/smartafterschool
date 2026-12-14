/* ==========================================================================
   작업 기록에 '고치기 전 → 고친 뒤' 요금 값 남기기 (2026-12-14)

   [왜] 테스트로 강좌 요금을 고치고 새로고침했더니 되돌리기 목록이 사라졌고, 작업 기록에는
        "강좌 [X] 요금표 수정(instTot)"만 남아 원래 값을 알 길이 없었다. 실무자도 겪을 수 있다.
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

test('[요금 기록] 되돌리기와 다시 적용도 무엇이 바뀌었는지 남긴다. 요금과 무관한 작업은 덧붙이지 않는다', async () => {
    const w = world();
    await w.updateM('바둑', 'inst_m', el('35,000'));
    w.undoTo(w.undoPos - 1);
    assert.match(last(w).text, /^되돌리기/);
    assert.equal(lines(w), '부서 바둑 월 강사료 35,000원 → 32,000원 (1분기)');
    w.redoTo(w.undoPos);
    assert.equal(lines(w), '부서 바둑 월 강사료 32,000원 → 35,000원 (1분기)');
    w.commitState(() => { w.E.push({ q: 1, g: 3, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }); }, null, '수강생 추가');
    assert.equal(last(w).text, '수강생 추가');
    assert.equal(last(w).detail, undefined);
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
    const d = w.describeFeeChanges({ M: mk(1000), C: {} }, { M: mk(2000), C: {} });
    assert.equal(d.length, 31);
    assert.equal(d[30], '… 외 10건');
});
