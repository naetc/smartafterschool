/* ==========================================================================
   초3 지원금 상반기 '한도 없음' (2026-12-14)

   27학년도부터 초3 지원금을 상반기 한도 없이(자유수강권처럼) 쓴다는 이야기가 있다.
   · 체크하면 상반기 한도 = 연간 총액으로 저장한다(새 칸 없음, 엔진 그대로). 0은 '상반기 0원'이라 받지 않는다.
   · 연간 총액을 바꾸면 따라간다. 설정 창을 다시 열면 체크된 채로 보인다.
   [검사] 앱의 진짜 openSettings·saveSettings와 엔진 계산을 쓴다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

function world() {
    const w = freshUi({}, []);
    w.showAlert = m => { w.alert = m; };
    w.showConfirm = async () => true;
    const picked = {
        'input[name="optCho3"]:checked': { value: 'T,B' }, 'input[name="optFree"]:checked': { value: 'T,B' },
        'input[name="optDeductMode"]:checked': { value: 'ITEM_FIRST' },
    };
    w.document.querySelector = sel => picked[sel] || null;
    w.document.querySelectorAll = sel => (sel.includes('optCho3Grade') ? [{ value: '3' }] : []);
    w.renderPriorityOptions = () => {}; w.renderCho3GradeOptions = () => {};
    // 한 달 100,000원(분기 300,000원) 강좌를 1분기·3분기에 듣는 초3 학생
    w.M = { '바둑': { 1: { cnt: 1, inst_m: 100000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' }, 3: { cnt: 1, inst_m: 100000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' } } };
    w.regenerateC();
    w.E = [1, 3].map(q => ({ q, g: 3, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }));
    w.F = [];
    w.commitState(() => {});
    return w;
}
const open = w => { if (w.openSettings) w.openSettings(); else w.openSettingsModal(); };
const save = async (w, { annual, cap, none }) => {
    w.$('optCho3Annual').value = String(annual); w.$('optFreeAnnual').value = '600000';
    w.$('optCho3H1Cap').value = String(cap); w.$('optCho3H1None').checked = none;
    w.syncCho3H1None();
    await w.saveSettings();
};

test('[상반기 한도 없음] 체크하면 상반기 한도 = 연간 총액, 1분기에 연간 총액까지 지원한다', async () => {
    const w = world();
    assert.deepEqual([w.Hs[0].tc, w.Hs[1].tc], [250000, 250000], '지금(상반기 250,000원)');
    await save(w, { annual: 500000, cap: 250000, none: true });
    assert.equal(w.SysSet.cho3H1Cap, 500000);
    assert.deepEqual([w.Hs[0].tc, w.Hs[0].finT, w.Hs[1].tc], [300000, 0, 200000]);
    assert.equal(w.$('optCho3H1Cap').disabled, true, '체크하면 한도 칸은 못 고친다');
});

test('[상반기 한도 없음] 연간 총액을 바꾸면 따라가고, 창을 다시 열면 체크돼 있다. 끄면 다시 한도를 적는다', async () => {
    const w = world();
    await save(w, { annual: 600000, cap: 0, none: true });
    assert.deepEqual([w.SysSet.cho3Annual, w.SysSet.cho3H1Cap], [600000, 600000]);
    w.$('optCho3H1None').checked = false;
    open(w);
    assert.equal(w.$('optCho3H1None').checked, true);
    await save(w, { annual: 500000, cap: 250000, none: false });
    assert.equal(w.SysSet.cho3H1Cap, 250000);
    open(w);
    assert.equal(w.$('optCho3H1None').checked, false);
});

test('[상반기 한도 없음] 체크하지 않고 0을 적으면 지금처럼 받지 않는다(0은 상반기 지원 0원이라)', async () => {
    const w = world();
    await save(w, { annual: 500000, cap: 0, none: false });
    assert.equal(w.SysSet.cho3H1Cap, 250000);
    assert.match(w.alert, /0원보다 큰 값/);
});
