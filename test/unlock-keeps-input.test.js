/* ==========================================================================
   잠긴 차수를 고칠 때 "풀까요?" → [확인] 뒤에도 사용자가 입력한 값 그대로 저장된다 (2026-12-07)

   [결함] 잠금을 풀면 commitState → renderAll이 열려 있는 콘솔을 다시 그린다.
          다시 그리면 입력칸이 기본값으로 돌아가는데(환불 유형 = 개시전, 강좌 콘솔 체크박스 = 전부 선택),
          여러 버튼이 입력값을 잠금을 푼 '뒤에' 읽고 있었다.
          · 학생 콘솔 [환불 승인]   → 일할 2시수(15,000원)를 골랐는데 개시전 전액(110,000원)으로 저장
          · 학생 콘솔 [개별공제 저장] → 고른 예외 순서 대신 기본값으로 저장
          · 강좌 콘솔 [일괄 조정]·[조정 초기화] → 고른 학생이 아니라 강좌 전체에 적용
          · 학생 콘솔 [조정액 반영]·강좌 콘솔 줄 조정 → 입력값이 지워져 "입력해 주세요"로 끝남
          2026-12-07 두 프로그램 비교 실행 중 발견, 브라우저에서 실제 클릭으로 재현.
   [불변식] 잠금 확인을 거쳐도, 저장되는 값 = 사용자가 [확인] 전에 입력한 값.

   ⚠ 잠금 풀기·저장은 앱의 실제 askUnlock·commitState·renderAll을 탄다. 다시 그리기만 흉내 낸다 —
     하네스에 DOM이 없어서다. 흉내는 실제 renderConsole·renderCourseModalBody가 하는 일
     (입력칸을 기본값으로 새로 만들기, 학생 체크박스를 모두 checked로 새로 만들기)과 같다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const FEE = { t: 360000, b: 0, m: 0, mh: '4,4,4', instTot: 360000, mgmtTot: 0 };   // 시수당 30,000원
const CONSOLE_DEFAULTS = { c_ref_ty: 'BEFORE', c_ref_idx: '0', c_ref_ah: '0', c_ref_bk_ty: 'NONE', c_ref_bk_amt: '',
    c_adj_title: '', c_adj_t: '', c_adj_b: '', c_rule_cho3: '', c_rule_free: '' };

function world() {
    const w = freshUi({}, ['app-ui-settle.js']);
    const orig = w.document.getElementById;
    w.document.getElementById = id => { const x = orig(id); x.style.setProperty = x.style.setProperty || (() => {}); return x; };
    w.save = () => {};
    w.C = { '가강좌': { 3: { ...FEE } } };
    w.M = { '가강좌': { 3: { inst_m: 120000, mgmt_m: 0, unit: 1 } } };   // 일할 단가 = 월 120,000 ÷ 4 = 시수당 30,000원
    w.E = ['갑', '을'].map((nm, i) => ({ g: 5, b: 1, n: i + 1, name: nm, q: 3, course: '가강좌', refunds: [], adjusts: [], seq: 0 }));
    w.commitState(() => {});

    // 입력칸(학생 콘솔)
    const els = {};
    const el = id => (els[id] = els[id] || { id, value: '', innerHTML: '', disabled: false, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => null, querySelectorAll: () => [] });
    w.$ = el; w.val = id => el(id).value;
    w.form = els;
    let mode = 'carry';
    w.setMode = m => { mode = m; };
    // 강좌 콘솔 체크박스: 고른 학생만 checked
    w.checked = new Set();
    w.document.querySelector = sel => (sel.includes('c_ref_mode') ? { value: mode } : null);
    w.document.querySelectorAll = sel => (sel.includes('crs-stu-chk') ? [...w.checked].map(v => ({ value: v })) : []);

    // 다시 그리기 — 실제 화면처럼 입력칸을 기본값으로 새로 만든다
    w.mdlConsole = { _isShown: true };
    w.renderConsole = () => { Object.entries(CONSOLE_DEFAULTS).forEach(([k, v]) => { el(k).value = v; }); mode = w.isRefundOffset(3, w.cUid) ? 'offset' : 'carry'; };
    w.mdlCrsSummary = { _isShown: true };
    w.renderCourseModalBody = () => {
        w.E.forEach(e => w.checked.add(w.uid(e.g, e.b, e.n, e.name)));            // 새로 그린 줄은 모두 checked
        Object.keys(els).filter(k => k.startsWith('inl_')).forEach(k => { els[k].value = ''; });
    };

    w.isFullyLocked = () => false;
    w.showConfirm = async () => true;
    w.alerts = []; w.showAlert = m => { w.alerts.push(m); };
    w.showToast = () => {};
    w.cActiveEIdx = 0; w.cUid = w.uid(5, 1, 1, '갑');
    w.curCrsQ = 3; w.curCrsName = '가강좌'; w.curCrsIsExact = true;
    return w;
}
// 3분기 1~3차수를 청구(잠금)해 둔다
const lockAll = w => { w.SysSet.closedSess = { '3_0': {}, '3_1': {}, '3_2': {} }; };
const setForm = (w, vals) => Object.entries(vals).forEach(([k, v]) => { w.$(k).value = v; });

test('[학생 콘솔 환불] 잠긴 차수에 일할 환불을 넣어도 고른 유형·차수·시수로 저장된다', async () => {
    const w = world(); lockAll(w);
    setForm(w, { c_ref_ty: 'DISEASE', c_ref_idx: '0', c_ref_ah: '2', c_ref_bk_ty: 'NONE' });
    await w.addConsoleRef();
    assert.equal(w.E[0].refunds.length, 1);
    const r = w.E[0].refunds[0];
    assert.equal(r.ty, 'DISEASE', `일할계산을 골랐는데 ${r.ty}(${r.tyNm})로 저장됐다`);
    assert.equal(r.ah, 2);
    assert.equal(r.rt, 60000, '2시수 × 30,000원');
});

test('[학생 콘솔 환불] 잠긴 차수에서 상계를 골라도 상계로 저장된다', async () => {
    const w = world(); lockAll(w);
    setForm(w, { c_ref_ty: 'DISEASE', c_ref_idx: '1', c_ref_ah: '2', c_ref_bk_ty: 'NONE' });
    w.setMode('offset');
    await w.addConsoleRef();
    assert.equal(w.E[0].refunds[0].ty, 'DISEASE');
    assert.ok(w.isRefundOffset(3, w.cUid), '상계를 골랐는데 이월로 저장됐다');
});

// 2026-12-15: 개별공제는 새로 걸지 않는다(사용자 결정 A안). 예전에 걸어 둔 설정은 이력의 [해제]로만 지운다.
test('[학생 콘솔 개별공제 해제] 잠긴 강좌에서도 예전 설정을 해제하면 기본값으로 돌아간다', async () => {
    const w = world();
    w.commitState(() => { w.E[0].overrideCho3 = 'B,T'; w.E[0].overrideFree = 'T'; w.E[0].adjusts.push({ title: '[예외설정] 초3:교재비우선', amtT: 0, amtB: 0 }); });
    lockAll(w);
    await w.delConsoleHist('adj', 0);
    assert.equal(w.E[0].overrideCho3, null);
    assert.equal(w.E[0].overrideFree, null);
    assert.equal(w.E[0].adjusts.length, 0);
});

test('[학생 콘솔 조정] 잠긴 강좌에서도 입력한 조정액이 저장된다', async () => {
    const w = world(); lockAll(w);
    setForm(w, { c_adj_title: '교재 있음', c_adj_t: '-10000', c_adj_b: '0' });
    await w.addConsoleAdj();
    assert.deepEqual(w.alerts, []);
    assert.equal(w.E[0].adjusts.length, 1);
    assert.equal(w.E[0].adjusts[0].amtT, -10000);
});

test('[강좌 콘솔 일괄 조정] 잠긴 강좌에서도 고른 학생에게만 적용된다', async () => {
    const w = world(); lockAll(w);
    w.checked.add(w.uid(5, 1, 1, '갑'));                 // 갑만 선택
    setForm(w, { bulk_adj_t: '-5000', bulk_adj_b: '0', bulk_memo: '할인' });
    await w.applyBulkAdjustment();
    assert.equal(w.E[0].adjusts.length, 1, '고른 학생(갑)에 적용되지 않았다');
    assert.equal(w.E[1].adjusts.length, 0, '고르지 않은 학생(을)에게도 조정이 들어갔다');
});

test('[강좌 콘솔 조정 초기화] 잠긴 강좌에서도 고른 학생만 초기화된다', async () => {
    const w = world();
    w.E.forEach(e => e.adjusts.push({ title: '할인', amtT: -5000, amtB: 0, amtM: 0 }));
    w.commitState(() => {});
    lockAll(w);
    w.checked.clear();                                  // 위 저장 때 다시 그려져 모두 선택된 상태 → 사용자가 갑만 남김
    w.checked.add(w.uid(5, 1, 1, '갑'));
    await w.resetBulkAdjustment();
    assert.equal(w.E[0].adjusts.length, 0, '고른 학생(갑)이 초기화되지 않았다');
    assert.equal(w.E[1].adjusts.length, 1, '고르지 않은 학생(을)의 조정까지 지워졌다');
});

test('[강좌 콘솔 줄 조정] 잠긴 강좌에서도 그 줄에 입력한 조정액이 저장된다', async () => {
    const w = world(); lockAll(w);
    const id = w.uid(5, 1, 1, '갑');
    setForm(w, { [`inl_t_${id}`]: '-3000', [`inl_b_${id}`]: '0', [`inl_memo_${id}`]: '할인' });
    await w.applyInlineAdjustment(id);
    assert.deepEqual(w.alerts, []);
    assert.equal(w.E[0].adjusts.length, 1);
    assert.equal(w.E[0].adjusts[0].amtT, -3000);
});

test('[대조군] 잠기지 않은 차수는 지금처럼 그대로 저장된다', async () => {
    const w = world();
    setForm(w, { c_ref_ty: 'DISEASE', c_ref_idx: '0', c_ref_ah: '2', c_ref_bk_ty: 'NONE' });
    await w.addConsoleRef();
    assert.equal(w.E[0].refunds[0].ty, 'DISEASE');
});
