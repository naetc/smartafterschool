/* ==========================================================================
   접속할 때 시작 분기 (2026-12-14)

   예전엔 늘 1분기에서 시작했다. 이제 마지막으로 보던 분기에서 시작한다.
   · 기억이 없으면 수강생이 있는 마지막 분기, 그것도 없으면 1분기.
   · 튜토리얼과 실무 장부는 기억이 따로다. 둘러보기(?tour)는 늘 1분기이고 기억을 바꾸지 않는다.
   · 장부(SysSet)에는 넣지 않는다 — 분기만 바꿔도 되돌리기·작업 기록이 생기면 안 된다.
   [검사] 앱의 진짜 setQTab·startupRoutines를 쓴다. 브라우저 저장소(localStorage)는 실제처럼 값을 기억하게 한다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

function world(store, { E = [], sandbox = false, search = '' } = {}) {
    // 장부 칸(slotKeyFor)은 app-db.js, 둘러보기 판별(isTour)은 app-welcome.js에 있다 — 진짜를 불러온다.
    const w = freshUi({}, ['app-db.js', 'app-welcome.js']);
    w.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
    w.location = Object.assign(w.location || {}, { search });
    w.E = E; if (sandbox) w.SysSet.isSandbox = true;
    return w;
}
const reopen = (store, opt) => { const w = world(store, opt); w.startupRoutines(); return w; };

test('[시작 분기] 마지막으로 보던 분기에서 다시 시작한다', () => {
    const store = {};
    const w = reopen(store);
    assert.equal(w.gQ, 1, '처음이고 수강생도 없으면 1분기');
    w.setQTab(3);
    assert.equal(reopen(store).gQ, 3);
});

test('[시작 분기] 기억이 없으면 수강생이 있는 마지막 분기에서 시작한다', () => {
    const E = [1, 2].map(q => ({ q, g: 3, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }));
    assert.equal(reopen({}, { E }).gQ, 2);
});

test('[시작 분기] 분기만 바꿔서는 되돌리기·작업 기록이 생기지 않는다', () => {
    const store = {};
    const w = reopen(store);
    const undo = (w.undoHistory || []).length;
    w.setQTab(4);
    assert.equal((w.undoHistory || []).length, undo);
    assert.equal(w.SysSet.lastQ, undefined);
});

test('[시작 분기] 튜토리얼과 실무 장부는 따로 기억하고, 둘러보기는 1분기이며 기억을 바꾸지 않는다', () => {
    const store = {};
    reopen(store).setQTab(3);
    const t = reopen(store, { sandbox: true });
    assert.equal(t.gQ, 1, '튜토리얼은 실무의 3분기를 따라가지 않는다');
    t.setQTab(2);
    assert.equal(reopen(store).gQ, 3, '튜토리얼에서 바꿔도 실무는 그대로');
    const tour = reopen(store, { search: '?tour' });
    assert.equal(tour.gQ, 1);
    tour.setQTab(4);
    assert.equal(reopen(store).gQ, 3, '둘러보기에서 바꿔도 실무는 그대로');
});
