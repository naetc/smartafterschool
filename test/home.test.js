/* ==========================================================================
   [홈] 탭 (2026-11-30)

   · 장부를 읽다 오류가 나면 아무것도 저장하지 않는다 — 예전 웰컴 창 흐름에서는 그대로 시작하면
     읽지 못한 실무 장부를 빈 장부로 덮어썼다. 진짜 부팅 코드(DOMContentLoaded)를 그대로 돌린다.
   · 금액 변동 없는 업데이트는 팝업 대신 홈에, 금액이 바뀐 업데이트는 지금처럼 팝업.
   · 장부 현황 숫자 = 정산 결과, 마지막 백업 시각 기록(튜토리얼 백업은 기록 안 함), 시작 안내 표시 조건.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { freshUi } = require('./harness');

const ROOT = path.join(__dirname, '..');
const KEY = 'bgh_260628';

function boot(store) {
    const w = freshUi({}, []);
    ['app-db.js', 'app-ui-home.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf-8'), w, { filename: f }));
    w.updateStorageUsage = () => {};
    w.dbGet = async k => store.get(k);
    w.dbSet = async (k, v) => { store.set(k, v); };
    w.dbDelete = async k => { store.delete(k); };
    w.showConfirm = async () => true;
    w.alerts = []; w.showAlert = m => { w.alerts.push(m); };
    w.showToast = () => {};
    w.location = { reload() {} };
    w.setTimeout = () => 0;
    return w;
}
// 진짜 부팅: index.html이 다 읽힌 뒤 도는 DOMContentLoaded 리스너(장부 불러오기 → 시작)
async function runBoot(w) {
    w.__listeners.filter(l => l.type === 'DOMContentLoaded' && String(l.fn).includes('loadData().then')).forEach(l => l.fn());
    for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
}

test('[홈] 부팅 때 장부를 읽지 못하면 아무것도 저장하지 않는다(실무 장부 덮어쓰기 방지)', async () => {
    const store = new Map([[KEY, '{망가진 JSON']]);
    const w = boot(store);
    await runBoot(w);
    assert.equal(w.loadFailed, true);
    assert.match(w.alerts.join('\n'), /읽지 못했습니다/);
    assert.equal(store.get(KEY), '{망가진 JSON', '부팅이 덮어쓰지 않았다');
    // 그 상태에서 사용자가 무언가 편집해도 저장되지 않는다
    w.commitState(() => { w.F.push({ g: 1, b: 1, n: 1, name: '새로' }); }, null, '편집');
    for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
    assert.equal(store.get(KEY), '{망가진 JSON', '편집도 저장되지 않는다');
});

test('[홈] 빈 저장소면 바로 시작하고(웰컴 창 없음) 홈에 시작 안내를 띄운다', async () => {
    const store = new Map();
    const w = boot(store);
    await runBoot(w);
    assert.ok(!w.loadFailed);
    assert.match(w.$('homeStart').innerHTML, /장부 시작하기/);
    assert.match(w.$('homeStart').innerHTML, /교재통합형/);
    // 부서가 생기면 시작 안내는 사라진다
    w.commitState(() => { w.M['바둑'] = { 1: { cnt: 1, inst_m: 0, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' } }; }, null, '부서');
    assert.equal(w.$('homeStart').innerHTML, '');
});

test('[홈] 튜토리얼 중에는 안내 띠, 시작 안내·백업 경고는 없다', () => {
    const w = boot(new Map());
    w.SysSet.isSandbox = true;
    w.renderHome();
    assert.match(w.$('homeSandbox').innerHTML, /튜토리얼\(가상 데이터\) 중/);
    assert.equal(w.$('homeStart').innerHTML, '');
    assert.match(w.$('homeBackup').innerHTML, /백업할 필요가 없습니다/);
});

test('[홈] 장부 현황 = 정산 결과(분기별), 마감 차수는 1부터', () => {
    const w = boot(new Map());
    w.C = { '바둑': { 4: { t: 60000, b: 10000, m: 0, mh: '4,4,4' } }, '미술': { 3: { t: 50000, b: 0, m: 0, mh: '4,4,4' } } };
    w.E = [
        { q: 4, g: 3, b: 1, n: 1, name: '초3', course: '바둑', refunds: [], adjusts: [] },
        { q: 4, g: 5, b: 1, n: 2, name: '일반', course: '바둑', refunds: [], adjusts: [] },
        { q: 3, g: 5, b: 1, n: 2, name: '일반', course: '미술', refunds: [], adjusts: [] },
    ];
    w.SysSet.closedSess = { '4_0': {}, '4_1': {}, '3_0': {} };
    w.recomputeAll();
    const s = w.homeStats(4);
    const H = w.Hs.filter(h => h.q === 4), S = ks => H.reduce((a, h) => a + ks.reduce((t, k) => t + (h[k] || 0), 0), 0);
    assert.deepEqual([s.courses, s.students, s.enrolls], [1, 2, 2]);
    assert.equal(s.cho3, S(['tc', 'bc', 'mc'])); assert.ok(s.cho3 > 0);
    assert.equal(s.self, S(['finT', 'finB', 'finM']));
    assert.equal(s.cho3 + s.freeAmt + s.self, S(['sT', 'sB', 'sM']), '초3 + 자유 + 자부담 = 청구액');
    assert.deepEqual([...s.closed], [1, 2]);
});

test('[홈] [백업]하면 마지막 백업 시각을 장부와 따로 기록한다(튜토리얼 백업은 기록 안 함)', async () => {
    const store = new Map();
    const w = boot(store);
    w.Blob = function () {}; w.URL = { createObjectURL: () => 'x' }; w.document.createElement = () => ({ click() {} });
    await w.sysBackup();
    await new Promise(r => setImmediate(r));
    const t = store.get(KEY + '_lastBackup');
    assert.ok(typeof t === 'number' && Date.now() - t < 5000);
    assert.equal(store.has(KEY), false, '백업 시각은 장부 칸에 섞이지 않는다');
    const w2 = boot(store); store.set(KEY, JSON.stringify({ C: {}, M: {}, F: [], E: [], SysSet: {} }));
    await w2.loadData();
    assert.equal(w2.lastBackupAt, t, '다시 열면 불러온다');

    const sb = new Map(); const ws = boot(sb); ws.SysSet.isSandbox = true;
    ws.Blob = function () {}; ws.URL = { createObjectURL: () => 'x' }; ws.document.createElement = () => ({ click() {} });
    await ws.sysBackup(); await new Promise(r => setImmediate(r));
    assert.equal(sb.has(KEY + '_lastBackup'), false);
});

test('[홈] 금액 변동 없는 업데이트는 팝업 없이 홈에, 금액이 바뀌면 팝업', () => {
    const w = boot(new Map());
    w.C = { '바둑': { 1: { t: 60000, b: 0, m: 0, mh: '4,4,4' } } };
    w.E = [{ q: 1, g: 3, b: 1, n: 1, name: '학생', course: '바둑', refunds: [], adjusts: [] }];
    w.recomputeAll();
    let popups = 0; w.renderCalcChangeModal = () => { popups++; };
    const fp = w.captureComputedFingerprint();
    w.loadedComputed = { ...fp, ver: '옛버전' };
    w.checkCalcResultChanged();
    assert.equal(popups, 0, '금액 그대로면 팝업 없음');
    assert.equal(w.homeUpdatedFrom, '옛버전');
    assert.match(w.$('homeNews').innerHTML, /옛버전 → v/);

    const rows = JSON.parse(JSON.stringify(fp.rows)); const k = Object.keys(rows)[0]; rows[k][0] += 1000;
    w.loadedComputed = { ...fp, rows, ver: '옛버전' };
    w.checkCalcResultChanged();
    assert.equal(popups, 1, '금액이 바뀌면 지금처럼 팝업');
});
