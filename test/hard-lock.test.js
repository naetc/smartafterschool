/* ==========================================================================
   강제 마감(🛠️) 장부 하위 호환 (2026-11-30)

   '교정본 다운로드'·'강제 마감 업로드'는 없앴다 — 금액은 공식 예외 절차(조정·환불, 헌법 제6조)로만
   바꾸도록 하기 위해서다(사용자 결정). 다만 이미 강제 마감된 장부가
   어딘가 남아 있을 수 있다. 그 장부는
     · 업로드한 금액 그대로 열려야 하고(엔진이 다시 계산해 바꾸면 안 된다 — 헌법 제7조)
     · 백업→복구를 거쳐도 금액이 같아야 하고
     · 해제하려면 지금처럼 "재계산"을 입력해야 한다.
   장부는 예전 upMigration이 만들던 모양 그대로 만든다:
     closedSess['분기_차수'] = { _isHardLocked: true, '학적-이름_강좌': {cho3Amt, ..., selfMt} }
     (분기 금액을 1차에 몰아넣고 나머지 차수는 0)
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi, backupText, simulateRestore, simulateReload } = require('./harness');

const LOCKED = { cho3Amt: 37000, cho3Bk: 3000, cho3Mt: 0, freeAmt: 0, freeBk: 0, freeMt: 0, selfAmt: 23000, selfBk: 7000, selfMt: 0 };

function hardLockedWorld() {
    const w = freshUi({}, ['app-ui-settle.js', 'app-db.js']);
    w.C = { '바둑': { 1: { t: 60000, b: 10000, m: 0, mh: '4,4,4' } } };
    w.E = [{ q: 1, g: 3, b: 1, n: 1, name: '학생', course: '바둑', refunds: [], adjusts: [] }];
    w.recomputeAll();
    const key = `${w.uid(3, 1, 1, '학생')}_바둑`;
    w.SysSet.closedSess = {
        '1_0': { _isHardLocked: true, [key]: { ...LOCKED } },
        '1_1': { _isHardLocked: true, [key]: { cho3Amt: 0, cho3Bk: 0, cho3Mt: 0, freeAmt: 0, freeBk: 0, freeMt: 0, selfAmt: 0, selfBk: 0, selfMt: 0 } },
        '1_2': { _isHardLocked: true, [key]: { cho3Amt: 0, cho3Bk: 0, cho3Mt: 0, freeAmt: 0, freeBk: 0, freeMt: 0, selfAmt: 0, selfBk: 0, selfMt: 0 } },
    };
    w.recomputeAll();
    return w;
}
const row = w => { const h = w.Hs.find(x => x.q === 1); return [h.tc, h.bc, h.finT, h.finB]; };

test('[강제 마감] 예전 강제 마감 장부는 업로드한 금액 그대로 열린다(엔진이 다시 계산하지 않는다)', () => {
    const w = hardLockedWorld();
    assert.deepEqual([...row(w)], [LOCKED.cho3Amt, LOCKED.cho3Bk, LOCKED.selfAmt, LOCKED.selfBk]);
});

test('[강제 마감] 백업 → 복구 → 다시 열기를 거쳐도 금액이 같다', async () => {
    const w = hardLockedWorld();
    const { saved, errors } = await simulateRestore(backupText(w));
    assert.deepEqual(errors, []);
    const w2 = await simulateReload(saved);
    assert.deepEqual([...row(w2)], [...row(w)]);
    assert.equal(w2.SysSet.closedSess['1_0']._isHardLocked, true);
});

test('[강제 마감] 해제는 지금처럼 "재계산"을 입력해야 한다(역순)', async () => {
    const w = hardLockedWorld();
    w.showAlert = () => {};
    w.renderAll = () => {};                        // 4스텝 화면 다시 그리기는 이 검사와 무관(가짜 DOM에 없는 기능을 쓴다)
    w.showPrompt = async () => '취소';
    await w.toggleSessCheck(1, 2, false);
    assert.ok(w.SysSet.closedSess['1_2'], '"재계산"이 아니면 그대로 잠겨 있다');
    w.showPrompt = async () => '재계산';
    await w.toggleSessCheck(1, 2, false);
    assert.equal(w.SysSet.closedSess['1_2'], undefined, '"재계산"을 입력하면 풀린다');
    assert.ok(w.SysSet.closedSess['1_0'] && w.SysSet.closedSess['1_1'], '앞 차수는 그대로');
});
