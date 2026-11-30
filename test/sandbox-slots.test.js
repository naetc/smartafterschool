/* ==========================================================================
   튜토리얼과 실무 장부의 저장 칸 분리 (2026-11-30)

   예전에는 한 칸에 저장해서 [튜토리얼 체험하기]가 실무 장부를 가상 데이터로 덮어썼다.
   이제 칸이 나뉘었으므로 지켜야 할 성질은 하나다:

       튜토리얼에 들어갔다 나오면, 그 사이 무엇을 하든 실무 칸은 1바이트도 바뀌지 않는다.

   앱의 진짜 함수(startGateway·commitState·undoLastAction·sysBackup·resetAllData·
   exitSandboxAndReset·loadData·복구 리스너)를 부르고, 브라우저 저장소(IndexedDB)만 메모리 Map으로 바꾼다.
   무작위 조작을 섞어 수백 번 돌린다(정답을 몰라도 되는 불변식 검사).
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { freshUi } = require('./harness');

// 브라우저를 새로 연 상황: 같은 저장소(store)를 쓰는 새 앱
//   freshUi는 저장(save)을 빈 함수로 바꿔 두므로, 진짜 app-db.js를 다시 올려 실제 저장 경로를 쓴다
//   (이 테스트가 지키려는 게 바로 저장 경로다).
function boot(store) {
    const w = freshUi({}, []);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app-db.js'), 'utf-8'), w, { filename: 'app-db.js' });
    w.updateStorageUsage = () => {}; w.markSaveState = () => {};
    w.dbGet = async k => store.get(k);
    w.dbSet = async (k, v) => { store.set(k, v); };
    w.dbDelete = async k => { store.delete(k); };
    w.dbClear = async () => { store.clear(); };
    w.showConfirm = async () => true;
    w.showAlert = () => {};
    w.showToast = () => {};
    w.showPrompt = async () => '초기화';
    w.location = { reload() { w.__reloaded = true; } };
    w.setTimeout = () => 0;            // 튜토리얼 시작 뒤 2스텝으로 넘기는 화면 동작은 건너뛴다
    return w;
}

// 실무 장부 하나를 저장해 둔 저장소
async function realStore() {
    const store = new Map();
    const w = boot(store);
    w.commitState(() => {                     // 실무 장부에 '되돌리기' 기록도 하나 남긴다
        w.C = { '바둑': { 1: { t: 50000, b: 10000, m: 0, mh: '4,4,4' } } };
        w.M = {};
        w.E = [
            { q: 1, g: 3, b: 1, n: 1, name: '실무학생', course: '바둑', refunds: [], adjusts: [], phone: '010-1111-2222' },
            { q: 1, g: 4, b: 2, n: 3, name: '실무학생2', course: '바둑', refunds: [], adjusts: [{ title: '할인', amtT: -5000, amtB: 0, amtM: 0 }] },
        ];
        w.F = [];
    }, null, '실무 편집');
    await w.save();
    return { store, real: store.get(w.KEY), w };
}

const KEY = 'bgh_260628';

test('[튜토리얼 칸] 시작: 실무 칸은 그대로, 가상 데이터는 튜토리얼 칸에, 되돌리기는 비워진다', async () => {
    const { store, real, w } = await realStore();
    assert.ok(w.undoSnapshot, '실무 편집의 되돌리기 기록이 있다');
    await w.startGateway('SANDBOX');
    assert.equal(store.get(KEY), real, '실무 칸 불변');
    assert.equal(store.get(KEY + '_mode'), 'SANDBOX');
    const sb = JSON.parse(store.get(KEY + '_sandbox'));
    assert.equal(sb.SysSet.isSandbox, true);
    assert.ok(sb.E.length > 0, '가상 데이터');
    assert.equal(w.undoSnapshot, null, '실무 되돌리기가 튜토리얼로 넘어오지 않는다');
});

test('[튜토리얼 칸] 새로고침하면 튜토리얼을 다시 열고, 끝내면 실무 장부가 그대로 열린다', async () => {
    const { store, real } = await realStore();
    const w1 = boot(store); await w1.loadData(); await w1.startGateway('SANDBOX');
    const w2 = boot(store); await w2.loadData();
    assert.equal(w2.SysSet.isSandbox, true, '새로고침 → 튜토리얼 계속');
    await w2.exitSandboxAndReset();
    assert.equal(w2.__reloaded, true);
    assert.equal(store.has(KEY + '_sandbox'), false); assert.equal(store.has(KEY + '_mode'), false);
    const w3 = boot(store); await w3.loadData();
    assert.ok(!w3.SysSet.isSandbox, '실무로 열린다');
    assert.equal(store.get(KEY), real, '실무 칸 불변');
    assert.deepEqual([...w3.E.map(e => e.name)], ['실무학생', '실무학생2']);
});

test('[튜토리얼 칸] 튜토리얼 중 [초기화]는 튜토리얼 칸만 지운다', async () => {
    const { store, real, w } = await realStore();
    await w.startGateway('SANDBOX');
    await w.resetAllData();
    assert.equal(store.get(KEY), real);
    assert.equal(store.has(KEY + '_sandbox'), false); assert.equal(store.has(KEY + '_mode'), false);
});

test('[튜토리얼 칸] 칸 분리 전 튜토리얼 중이던 사용자: 실무 칸의 가상 데이터를 튜토리얼 칸으로 옮긴다', async () => {
    const store = new Map();
    const legacy = JSON.stringify({ C: {}, M: {}, F: [], E: [{ q: 1, g: 1, b: 1, n: 1, name: '가상', course: 'x' }], SysSet: { isSandbox: true, closedSess: {} } });
    store.set(KEY, legacy);
    const w = boot(store); await w.loadData();
    assert.equal(w.SysSet.isSandbox, true, '튜토리얼로 열린다');
    assert.equal(store.has(KEY), false, '실무 칸은 비운다(원래 실무 장부는 예전 방식에서 이미 지워졌다)');
    assert.equal(store.get(KEY + '_sandbox'), legacy);
    assert.equal(store.get(KEY + '_mode'), 'SANDBOX');
});

test('[튜토리얼 칸] 튜토리얼 중 실무 백업을 복구하면 튜토리얼을 마치고 실무 칸에 넣는다', async () => {
    const { store, w: w0 } = await realStore();
    let backup = null;
    w0.Blob = function (parts) { backup = parts.join(''); };
    w0.URL = { createObjectURL: () => 'blob:x' };
    w0.document.createElement = () => ({ click() {} });
    await w0.sysBackup();
    const w = boot(store); await w.loadData(); await w.startGateway('SANDBOX');
    store.set(KEY, 'OLD');                                      // 복구가 실무 칸을 실제로 덮어쓰는지 보려고
    let changeFn = null;
    const input = { value: 'x', files: [{ name: 'b.json' }], addEventListener: (t, fn) => { if (t === 'change') changeFn = fn; } };
    w.document.getElementById = id => (id === 'restoreFile' ? input : null);
    w.$ = id => w.document.getElementById(id);
    w.readFileAsText = async () => backup;
    w.__listeners.filter(l => l.type === 'DOMContentLoaded' && String(l.fn).includes('restoreFile')).forEach(l => l.fn());
    await changeFn.call(input);
    assert.equal(JSON.parse(store.get(KEY)).E.length, 2, '실무 칸 = 백업');
    assert.equal(store.has(KEY + '_sandbox'), false); assert.equal(store.has(KEY + '_mode'), false);
});

// ── 무작위: 튜토리얼 안에서 무엇을 어떤 순서로 하든 실무 칸은 그대로 ──
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

// 한 회에 약 0.3초라 npm test에서는 40회. 깊게 돌릴 때: SANDBOX_RUNS=1000 node --test test/sandbox-slots.test.js
const RUNS = +process.env.SANDBOX_RUNS || 40;
test(`[튜토리얼 칸] 무작위 조작 ${RUNS}회: 튜토리얼 안의 편집·되돌리기·백업·새로고침·분기 전환이 실무 칸을 바꾸지 않는다`, async () => {
    for (let seed = 1; seed <= RUNS; seed++) {
        const r = rng(seed);
        const { store, real } = await realStore();
        let w = boot(store); await w.loadData();
        await w.startGateway('SANDBOX');
        const ops = [];
        for (let k = 0; k < 8; k++) {
            const op = Math.floor(r() * 6);
            ops.push(op);
            if (op === 0) w.commitState(() => { w.E.push({ q: 1 + Math.floor(r() * 4), g: 3, b: 1, n: 90 + k, name: '추가' + k, course: Object.keys(w.C)[0], refunds: [], adjusts: [] }); }, null, '추가');
            else if (op === 1 && w.E.length) w.commitState(() => { w.E[Math.floor(r() * w.E.length)].adjusts.push({ title: '조정', amtT: -1000, amtB: 0, amtM: 0 }); }, null, '조정');
            else if (op === 2) await w.undoLastAction();
            else if (op === 3) { w.Blob = function () {}; w.URL = { createObjectURL: () => 'x' }; w.document.createElement = () => ({ click() {} }); await w.sysBackup(); }
            else if (op === 4) { w = boot(store); await w.loadData(); }   // 새로고침
            else w.setQTab(1 + Math.floor(r() * 4));
            await new Promise(res => setImmediate(res));                  // save()는 기다리지 않고 불리므로 저장이 끝나게 둔다
            assert.equal(store.get(KEY), real, `seed ${seed} 조작 ${ops.join(',')}: 실무 칸이 바뀌었다`);
        }
        await w.exitSandboxAndReset();
        const w2 = boot(store); await w2.loadData();
        assert.equal(store.get(KEY), real, `seed ${seed}: 종료 뒤 실무 칸`);
        assert.ok(!w2.SysSet.isSandbox, `seed ${seed}: 종료 뒤 실무로 열린다`);
    }
});
