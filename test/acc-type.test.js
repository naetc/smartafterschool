/* ==========================================================================
   회계 유형을 환경설정에서 고르기 (2026-11-30)

   예전에는 첫 실행 웰컴 창에서만 고를 수 있었다. 이제 환경설정 0번 항목.
   · 부서·강좌·수강생이 생기기 전까지만 바꿀 수 있다(교재비·재료비 구분이 금액에 영향).
   · 빈 장부에 첫 부서를 만들 때 한 번 확인한다(환경설정을 건너뛴 사용자가 기본값으로 모르고 시작하지 않게).
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

// 환경설정 창에서 고른 값을 흉내 낸다(라디오·체크박스 선택값)
function pickSettings(w, { acc, cho3 = 'T,B', free = 'T,B' }) {
    const picked = {
        'input[name="optAccType"]:checked': acc ? { value: acc } : null,
        'input[name="optCho3"]:checked': { value: cho3 },
        'input[name="optFree"]:checked': { value: free },
        'input[name="optDeductMode"]:checked': { value: 'ITEM_FIRST' },
    };
    w.document.querySelector = sel => picked[sel] || null;
    w.document.querySelectorAll = sel => (sel.includes('optCho3Grade') ? [{ value: '3' }] : []);
    w.$('optCho3Annual').value = String(w.SysSet.cho3Annual);
    w.$('optCho3H1Cap').value = String(w.SysSet.cho3H1Cap);
    w.$('optFreeAnnual').value = String(w.SysSet.freeAnnual);
}

function world() {
    const w = freshUi({}, []);
    w.showAlert = () => {};
    w.showConfirm = async () => true;
    return w;
}

test('[회계 유형] 잠금: 부서·강좌·수강생이 있으면 잠기고, 자유수강권 명단만 있으면 안 잠긴다', () => {
    const w = world();
    assert.equal(w.isAccTypeLocked(), false);
    w.F = [{ g: 1, b: 1, n: 1, name: '자유' }];
    assert.equal(w.isAccTypeLocked(), false, '자유수강권 명단은 금액이 없다');
    w.M = { '바둑': {} };
    assert.equal(w.isAccTypeLocked(), true);
});

test('[회계 유형] 빈 장부에서 환경설정으로 분리형을 고르면 재료비·3단 우선순위까지 함께 맞춘다', async () => {
    const w = world();
    pickSettings(w, { acc: 'SEPARATED', cho3: 'T,B,M', free: 'T,M,B' });
    await w.saveSettings();
    assert.equal(w.SysSet.accType, 'SEPARATED');
    assert.equal(w.SysSet.useMaterialFee, true);
    assert.equal(w.SysSet.cho3Priority, 'T,B,M');
    assert.equal(w.SysSet.freePriority, 'T,M,B');
});

test('[회계 유형] 부서가 있으면 환경설정 화면 값이 바뀌어 있어도 유형을 바꾸지 않는다', async () => {
    const w = world();
    w.M = { '바둑': { 1: { cnt: 1, inst_m: 0, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' } } };
    pickSettings(w, { acc: 'SEPARATED' });
    await w.saveSettings();
    assert.equal(w.SysSet.accType, 'INTEGRATED');
    assert.equal(w.SysSet.useMaterialFee, false);
});

test('[회계 유형] 형식이 안 맞는 공제 우선순위는 그 유형의 기본값으로', () => {
    const w = world();
    w.applyAccType('SEPARATED');
    assert.deepEqual([w.SysSet.cho3Priority, w.SysSet.freePriority], ['T,B,M', 'T,B,M']);
    w.SysSet.freePriority = 'T';                     // 수강료 전용은 두 유형 모두 있는 선택지
    w.applyAccType('INTEGRATED');
    assert.deepEqual([w.SysSet.cho3Priority, w.SysSet.freePriority], ['T,B', 'T']);
});

test('[회계 유형] 빈 장부의 첫 부서 등록 때만 유형을 확인한다(취소하면 등록 안 됨, 튜토리얼은 묻지 않음)', async () => {
    const w = world();
    const asked = [];
    let answer = false;
    w.showConfirm = async m => { asked.push(m); return answer; };
    const add = async name => { w.$('c_dept').value = name; ['c_cnt', 'c_inst', 'c_mgmt', 'c_b', 'c_m', 'c_unit'].forEach(id => { w.$(id).value = '1'; }); w.$('c_mh').value = '4,4,4'; await w.addDeptMaster(); };

    await add('바둑');
    assert.equal(asked.length, 1); assert.match(asked[0], /교재통합형.*장부를 시작합니다/s);
    assert.equal(Object.keys(w.M).length, 0, '취소하면 부서가 생기지 않는다');

    answer = true;
    await add('바둑');
    assert.equal(asked.length, 2); assert.ok(w.M['바둑'], '확인하면 등록');
    await add('미술');
    assert.equal(asked.length, 2, '두 번째 부서부터는 묻지 않는다');

    const s = world(); s.SysSet.isSandbox = true;
    let n = 0; s.showConfirm = async () => { n++; return true; };
    assert.equal(await s.confirmAccTypeBeforeFirstDept(), true); assert.equal(n, 0, '튜토리얼은 가상 데이터라 묻지 않는다');
});
