/* ==========================================================================
   분기 단위 개설 단계: 개설 전 / 신규 개설 / 폐강 (2026-12-09 사용자 요청)

   "폐강은 이미 있던 부서가 닫힌 것, 학기 도중 새로 연 부서는 신규개설" — 분기 단위로 구분한다.
   장부에는 분기별 운영 켜짐/꺼짐만 있고, 학기 도중 만든 부서는 마감된 앞 분기가 자동으로 꺼진 채 생긴다.
   그래서 분기 순서로 가린다(app-core.js openStage):
     처음 운영한 분기 앞의 꺼진 분기 = 개설 전 · 처음 운영한 분기(2분기 이후) = 신규 개설 · 운영한 뒤 꺼진 분기 = 폐강
   화면 표시만 바꾼다 — 운영 여부도 금액도 그대로다.
   ⚠ 학기 도중 부서는 앱의 진짜 [개별 등록](addDeptMaster)으로 만든다(흉내 내면 버그를 가린다).
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const rec = pattern => Object.fromEntries([...pattern].map((c, i) => [i + 1, c === '-' ? undefined : { isActive: c === 'o' }]).filter(([, v]) => v));
const stages = (w, pattern) => [1, 2, 3, 4].map(q => w.openStage(rec(pattern), q)).join(' ');

test('[개설 단계] 분기 순서로 가린다', () => {
    const w = freshUi();
    assert.equal(stages(w, 'oooo'), 'open open open open');
    assert.equal(stages(w, 'xxoo'), 'before before new open', '3분기에 새로 연 부서의 1·2분기는 폐강이 아니다');
    assert.equal(stages(w, 'ooxx'), 'open open closed closed', '운영하던 부서가 닫힘 = 폐강');
    assert.equal(stages(w, 'xoxo'), 'before new closed open', '다시 연 분기는 운영 중');
    assert.equal(stages(w, 'xxxx'), 'closed closed closed closed', '한 번도 운영하지 않으면 폐강');
    assert.equal(stages(w, '--oo'), 'before before new open', '앞 분기 설정이 없어도 같다');
});

async function addDeptMidYear(w, dept, lockedQs) {
    w.SysSet.closedSess = Object.fromEntries(lockedQs.map(q => [`${q}_0`, true]));
    w.showConfirm = async () => true; w.showAlert = () => {}; w.showToast = () => {};
    const inputs = { c_dept: dept, c_inst_m: '100,000', c_mgmt_m: '0', c_b: '0', c_mh: '4,4,4' };
    w.val = id => (inputs[id] != null ? inputs[id] : '');
    w.el('c_cnt').value = '1'; w.el('c_unit').value = '1';
    await w.addDeptMaster();
}

test('[개설 단계] 1·2분기 마감 뒤 [개별 등록]한 부서: 1·2분기 개설 전, 3분기 신규 개설 — 1스텝 화면', async () => {
    const w = freshUi();
    await addDeptMidYear(w, '코딩', [1, 2]);
    assert.equal(stages(w, [1, 2, 3, 4].map(q => w.M['코딩'][q].isActive === false ? 'x' : 'o').join('')), 'before before new open');
    const at = (q, id) => { w.gQ = q; w.renderM(); w.renderC(); return w.el(id).innerHTML; };
    assert.match(at(1, 'tbMaster'), /개설 전/);
    assert.doesNotMatch(at(1, 'tbMaster'), />(폐강|미운영)</, '뱃지가 폐강이 아니다(머리글 도움말의 "폐강"은 상관없음)');
    assert.match(at(1, 'tbMaster'), /title="3분기부터 개설합니다/);
    assert.match(at(3, 'tbMaster'), /신규 개설/);
    assert.match(at(3, 'tbCourse'), /신규 개설/, '강좌 요금표에도');
    assert.doesNotMatch(at(4, 'tbMaster') + at(4, 'tbCourse'), />(신규 개설|개설 전|폐강)</, '그 뒤 분기는 뱃지 없음');
});

test('[개설 단계] 운영하던 부서를 끈 분기는 폐강, 강좌 하나만 끈 경우도 폐강', () => {
    const w = freshUi();
    const cfg = { cnt: 1, inst_m: 0, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' };
    w.M = { '바둑': { 1: { ...cfg }, 2: { ...cfg }, 3: { ...cfg, isActive: false }, 4: { ...cfg, isActive: false } } };
    w.C = { '바둑': { 1: { t: 1 }, 2: { t: 1, isActive: false }, 3: { t: 1, isActive: false }, 4: { t: 1, isActive: false } } };
    w.gQ = 3; w.renderM();
    assert.match(w.el('tbMaster').innerHTML, />폐강</);
    w.gQ = 2; w.renderC();
    assert.match(w.el('tbCourse').innerHTML, />폐강</);
    assert.doesNotMatch(w.el('tbCourse').innerHTML, /개설 전|신규 개설/);
});

test('[개설 단계] 홈 작업 현황: 개설 전 강좌는 폐강으로 세지 않고, 신규 개설을 따로 센다', () => {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-home.js']);
    w.save = () => {}; w.logActivity = () => {};
    const FEE = { t: 120000, b: 0, m: 0, mh: '4,4,4', instTot: 120000, mgmtTot: 0 };
    const off = { ...FEE, isActive: false };
    w.C = {
        '바둑': { 1: { ...FEE }, 2: { ...FEE }, 3: { ...FEE } },
        '코딩': { 1: { ...off }, 2: { ...off }, 3: { ...FEE } },     // 3분기 신규 개설
        '미술': { 1: { ...FEE }, 2: { ...FEE }, 3: { ...off } },     // 3분기 폐강
    };
    w.E = []; w.F = [];
    const openText = q => { w.gQ = q; w.commitState(() => {}); return w.homeStepStatus(q).find(s => s.step === 1).acts.find(a => a.key === 'open').text; };
    assert.equal(openText(1), '2개', '코딩은 개설 전 — 폐강 아님');
    assert.equal(openText(3), '2개 (신규 개설 1개 · 폐강 1개)');
});
