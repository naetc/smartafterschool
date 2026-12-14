/* ==========================================================================
   2스텝 개별 학생 등록 (2026-12-14)
   · 등록 분기는 위쪽 분기다(따로 고르던 분기 선택은 없앰 — 화면은 1분기인데 다른 분기에 들어가던 일을 막음).
   · 연락처·귀가방법(선택)을 함께 넣을 수 있다. 엑셀 업로드·명단 확인 창과 같은 규칙:
     연락처는 학생 단위(그 분기 그 학생의 다른 강좌에도), 귀가방법은 그 강좌에만. 비워 두면 이미 적은 연락처를 이어받는다.
   [검사] 앱의 진짜 addEnroll을 부른다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

function world() {
    const w = freshUi({}, []);
    w.showAlert = m => { w.alert = m; };
    const v = { cnt: 1, inst_m: 30000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' };
    w.M = { '바둑': { 1: { ...v }, 2: { ...v }, 3: { ...v }, 4: { ...v } }, '로봇': { 1: { ...v }, 2: { ...v }, 3: { ...v }, 4: { ...v } } };
    w.regenerateC(); w.E = []; w.F = [];
    w.commitState(() => {});
    w.$('e_n').focus = () => {};
    return w;
}
const fill = (w, course, { phone = '', home = '' } = {}) => {
    Object.entries({ e_c: course, e_g: '3', e_b: '1', e_n: '7', e_nm: '가나', e_phone: phone, e_home: home }).forEach(([k, v]) => { w.$(k).value = v; });
};

test('[개별 등록] 위쪽 분기에 들어간다', () => {
    const w = world();
    w.gQ = 3; fill(w, '바둑'); w.addEnroll();
    assert.deepEqual(w.E.map(e => e.q), [3]);
});

test('[개별 등록] 연락처·귀가방법을 함께 넣는다. 연락처는 학생 단위, 귀가방법은 그 강좌에만', () => {
    const w = world();
    w.gQ = 1;
    fill(w, '바둑', { phone: '1012345678', home: '도보' }); w.addEnroll();
    assert.equal(w.E[0].phone, '010-1234-5678', '엑셀처럼 앞자리 0과 하이픈을 맞춘다');
    assert.equal(w.E[0].goHome, '도보');
    fill(w, '로봇'); w.addEnroll();
    assert.equal(w.E[1].phone, '010-1234-5678', '연락처를 비워 두면 이미 적은 연락처를 이어받는다');
    assert.equal(w.E[1].goHome, undefined, '귀가방법은 강좌마다 따로');
    assert.equal(w.$('e_phone').value, '', '다음 학생을 위해 칸을 비운다');
});

test('[개별 등록] 새 연락처를 적으면 그 분기 그 학생의 다른 강좌에도 같은 연락처가 된다(다른 분기는 그대로)', () => {
    const w = world();
    w.gQ = 1; fill(w, '바둑', { phone: '010-1111-1111' }); w.addEnroll();
    w.gQ = 2; fill(w, '바둑', { phone: '010-1111-1111' }); w.addEnroll();
    w.gQ = 1; fill(w, '로봇', { phone: '010-2222-2222' }); w.addEnroll();
    assert.deepEqual(w.E.map(e => [e.q, e.course, e.phone]), [[1, '바둑', '010-2222-2222'], [2, '바둑', '010-1111-1111'], [1, '로봇', '010-2222-2222']]);
});
