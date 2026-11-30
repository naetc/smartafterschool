/* ==========================================================================
   작업 이력 · 되돌리기 · 다시 적용 (2026-11-30)

   규칙(사용자 결정): 최근 10개까지 되돌릴 수 있다. 단 마감·마감 해제가 경계다 —
   마감 기록을 바꾼 작업과 그 이전으로는 되돌릴 수 없고, 마감·해제는 4스텝에서 직접 한다.

   불변식(정답을 몰라도 쓰는 성질):
     I1. 되돌리기·다시 적용은 마감 기록(SysSet.closedSess)을 절대 바꾸지 않는다.
     I2. i번째 작업으로 되돌리면 장부 = 그 작업을 하기 직전 장부(테스트가 작업마다 따로 찍어 둔 사진).
     I3. 되돌렸다가 끝까지 다시 적용하면 되돌리기 전 장부와 1바이트도 다르지 않다.
     I4. 되돌린 뒤 새 작업을 하면 다시 적용 목록은 사라진다. 이력은 10개를 넘지 않는다.
   앱의 진짜 commitState·toggleSessCheck(4스텝 마감 체크박스)·undoTo·redoTo·undoLastAction을 쓴다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { freshUi } = require('./harness');

function world() {
    const w = freshUi({}, ['app-ui-settle.js']);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app-db.js'), 'utf-8'), w, { filename: 'app-db.js' });
    w.dbSet = async () => {}; w.dbGet = async () => undefined; w.save = async () => {};
    w.renderAll = () => {};                 // 화면 다시 그리기는 이 검사와 무관(가짜 DOM)
    w.showAlert = () => {}; w.showToast = () => {};
    w.showConfirm = async () => true;
    w.C = { '바둑': { 1: { t: 60000, b: 10000, m: 0, mh: '4,4,4' }, 2: { t: 60000, b: 10000, m: 0, mh: '4,4,4' } } };
    w.E = [1, 2, 3].map(n => ({ q: 1 + (n % 2), g: 3, b: 1, n, name: '학생' + n, course: '바둑', refunds: [], adjusts: [] }));
    w.recomputeAll();
    w.clearUndoHistory();
    return w;
}
const state = w => JSON.stringify({ C: w.C, M: w.M, F: w.F, E: w.E, SysSet: w.SysSet });
const closed = w => JSON.stringify(w.SysSet.closedSess || {});

test('[되돌리기] 직전 작업이 마감이면 되돌리기가 마감을 풀지 않는다(마감은 4스텝에서 직접)', async () => {
    const w = world();
    w.commitState(() => { w.E[0].adjusts.push({ title: '조정', amtT: -1000, amtB: 0, amtM: 0 }); }, null, '조정');
    await w.toggleSessCheck(1, 0, true);
    const before = closed(w);
    assert.notEqual(before, '{}', '마감됨');
    let toast = ''; w.showToast = m => { toast = m; };
    await w.undoLastAction();
    assert.equal(closed(w), before, '되돌리기가 마감을 풀었다');
    assert.match(toast, /마감·마감 해제는 되돌릴 수 없습니다/);
    // 마감 해제도 마찬가지
    w.showConfirm = async () => true;
    await w.toggleSessCheck(1, 0, false);
    assert.equal(closed(w), '{}');
    await w.undoLastAction();
    assert.equal(closed(w), '{}', '되돌리기가 해제를 취소(=다시 마감)하지 않는다');
});

test('[되돌리기] 여러 단계: 고른 시점으로 돌아가고, 다시 적용하면 원래대로', () => {
    const w = world();
    const snaps = [];
    for (let k = 0; k < 4; k++) { snaps.push(state(w)); w.commitState(() => { w.E[0].adjusts.push({ title: '조정' + k, amtT: -1000, amtB: 0, amtM: 0 }); }, null, '조정' + k); }
    const now = state(w);
    assert.equal(w.undoHistory.length, 4);
    assert.equal(w.undoTo(1), true);                       // 조정1·2·3 취소
    assert.equal(state(w), snaps[1]);
    assert.equal(w.undoPos, 1);
    assert.equal(w.redoTo(2), true);                       // 조정1·2 다시
    assert.equal(state(w), snaps[3]);
    assert.equal(w.redoTo(3), true);
    assert.equal(state(w), now, '끝까지 다시 적용하면 원래대로');
    // 되돌린 뒤 새 작업 → 다시 적용 목록 사라짐
    w.undoTo(2);
    w.commitState(() => { w.F.push({ g: 1, b: 1, n: 9, name: '새' }); }, null, '새 작업');
    assert.equal(w.undoHistory.length, 3); assert.equal(w.undoPos, 3);
    assert.equal(w.canRedoTo(3), false);
});

test('[되돌리기] 이력은 10개까지, 넘치면 오래된 것부터 버린다', () => {
    const w = world();
    for (let k = 0; k < 13; k++) w.commitState(() => { w.F.push({ g: 1, b: 1, n: k, name: 'f' + k }); }, null, 'f' + k);
    assert.equal(w.undoHistory.length, 10);
    assert.equal(w.undoHistory[0].label, 'f3');
});

// ── 무작위 불변식 검사 ──
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const RUNS = +process.env.UNDO_RUNS || 150;

test(`[되돌리기] 무작위 ${RUNS}회: I1 마감 불변 · I2 정확한 시점 · I3 왕복 · I4 다시 적용 정리`, async () => {
    for (let seed = 1; seed <= RUNS; seed++) {
        const r = rng(seed), w = world();
        const beforeOf = new Map();          // 작업 이름 → 그 작업 직전 장부(테스트가 따로 찍은 사진)
        let op = 0;
        const edit = () => {
            const name = `작업${++op}`;
            beforeOf.set(name, state(w));
            const pick = Math.floor(r() * 3);
            w.commitState(() => {
                if (pick === 0) w.E[Math.floor(r() * w.E.length)].adjusts.push({ title: name, amtT: -1000 * (1 + Math.floor(r() * 5)), amtB: 0, amtM: 0 });
                else if (pick === 1) w.E.push({ q: 2, g: 4, b: 2, n: 50 + op, name: '추가' + op, course: '바둑', refunds: [], adjusts: [] });
                else w.F.push({ g: 5, b: 1, n: op, name: '자유' + op });
            }, null, name);
        };
        for (let k = 0; k < 25; k++) {
            const x = r(), tag = `seed ${seed} step ${k}`;
            if (x < 0.45) { edit(); continue; }
            if (x < 0.55) {                                   // 1분기 다음 차수 마감 / 마지막 차수 해제
                const cs = w.SysSet.closedSess || {};
                const n = [0, 1, 2].filter(i => cs[`1_${i}`]).length;
                if (r() < 0.6 && n < 3) await w.toggleSessCheck(1, n, true);
                else if (n > 0) await w.toggleSessCheck(1, n - 1, false);
                continue;
            }
            const c0 = closed(w), s0 = state(w);
            if (x < 0.8) {                                    // 아무 시점이나 골라 되돌리기(못 가는 시점이면 아무 일도 없어야)
                const i = Math.floor(r() * (w.undoHistory.length + 1)) - 1;
                const ok = w.canUndoTo(i), label = ok ? w.undoHistory[i].label : null;
                const tipBefore = s0, posBefore = w.undoPos, lenBefore = w.undoHistory.length;
                assert.equal(w.undoTo(i), ok, tag);
                if (!ok) { assert.equal(state(w), s0, `${tag}: 못 가는 시점인데 장부가 바뀜`); continue; }
                assert.equal(state(w), beforeOf.get(label), `${tag}: I2 ${label} 직전이 아님`);
                // I3: 이번에 되돌린 만큼 다시 적용하면 원래대로
                if (r() < 0.3 && posBefore === lenBefore) { w.redoTo(lenBefore - 1); assert.equal(state(w), tipBefore, `${tag}: I3 왕복 실패`); }
            } else if (x < 0.95) {
                const j = w.undoPos + Math.floor(r() * 3);
                const ok = w.canRedoTo(j);
                assert.equal(w.redoTo(j), ok, tag);
                if (!ok) assert.equal(state(w), s0, `${tag}: 다시 적용 못 하는데 바뀜`);
            } else {
                await w.undoLastAction();
            }
            assert.equal(closed(w), c0, `${tag}: I1 되돌리기·다시 적용이 마감 기록을 바꿈`);
            assert.ok(w.undoHistory.length <= 10, `${tag}: I4 10개 초과`);
            for (let i = 0; i <= w.undoBarrier(); i++) assert.equal(w.canUndoTo(i), false, `${tag}: 경계 이전이 열려 있음`);
        }
    }
});

test('[작업 기록] 실무 작업은 이름·시각을 최근 50건 저장하고, 튜토리얼 작업과 백업 파일에는 섞이지 않는다', async () => {
    const w = world();
    const store = new Map();
    w.dbSet = async (k, v) => { store.set(k, v); }; w.dbGet = async k => store.get(k);
    for (let k = 0; k < 55; k++) w.commitState(() => { w.F.push({ g: 1, b: 1, n: k, name: 'f' + k }); }, null, '기록' + k);
    await new Promise(r => setImmediate(r));
    const saved = store.get('bgh_260628_activity');
    assert.equal(saved.length, 50); assert.equal(saved[49].text, '기록54');
    w.undoTo(w.undoPos - 1);
    await new Promise(r => setImmediate(r));
    assert.equal(store.get('bgh_260628_activity').slice(-1)[0].text, '되돌리기: 기록54');
    // 튜토리얼 작업은 저장하지 않는다
    w.SysSet.isSandbox = true;
    w.commitState(() => { w.F.push({ g: 1, b: 1, n: 99, name: '가상' }); }, null, '가상 작업');
    await new Promise(r => setImmediate(r));
    assert.ok(!store.get('bgh_260628_activity').some(e => e.text === '가상 작업'));
    assert.equal(w.sandboxActivity.slice(-1)[0].text, '가상 작업');
    // 백업 파일에는 기록이 없다
    w.SysSet.isSandbox = false;
    let text = ''; w.Blob = function (p) { text = p.join(''); }; w.URL = { createObjectURL: () => 'x' }; w.document.createElement = () => ({ click() {} });
    await w.sysBackup();
    assert.ok(!text.includes('기록54') && !('activityLog' in JSON.parse(text)));
    // 다시 열면 불러온다
    const w2 = world(); w2.dbGet = async k => store.get(k);
    store.set('bgh_260628', JSON.stringify({ C: {}, M: {}, F: [], E: [], SysSet: {} }));
    await w2.loadData();
    assert.equal(w2.activityLog.length, 50);
});
