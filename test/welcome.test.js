/* ==========================================================================
   처음 온 사람의 첫 화면과 '시스템 둘러보기' (2026-12-10)

   · 장부가 비어 있고 이 브라우저에서 처음일 때만 나온다. 쓰던 사람·튜토리얼·장부를 못 읽은 때에는 나오지 않는다.
   · 둘러보기(?tour)는 진짜 앱을 메모리 저장소로 연다. 실무 장부를 읽지도 쓰지도 않는다.
   · 예시 학교는 화면에서 만들 수 있는 장부다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const KEY = 'bgh_260628';

function boot(store = new Map(), local = new Map()) {
    const w = freshUi({}, ['app-db.js', 'app-ui-home.js', 'app-welcome.js']);
    w.localStorage = { getItem: k => (local.has(k) ? local.get(k) : null), setItem: (k, v) => { local.set(k, String(v)); }, removeItem: k => { local.delete(k); } };
    w.updateStorageUsage = () => {};
    w.dbGet = async k => store.get(k);
    w.dbSet = async (k, v) => { store.set(k, v); };
    w.dbDelete = async k => { store.delete(k); };
    w.showAlert = () => {}; w.showToast = () => {}; w.showConfirm = async () => true;
    w.location = { reload() {} };
    w.setTimeout = () => 0;
    w.el('welcomePane').style.display = 'none';
    return w;
}
async function runBoot(w) {
    w.__listeners.filter(l => l.type === 'DOMContentLoaded' && String(l.fn).includes('loadData().then')).forEach(l => l.fn());
    for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
}
const shown = w => w.el('welcomePane').style.display !== 'none';

test('[첫 화면] 빈 장부로 처음 열면 나오고, 홈으로 가면 다음부터는 안 나온다', async () => {
    const store = new Map(), local = new Map();
    const w = boot(store, local);
    await runBoot(w);
    assert.ok(shown(w));
    assert.equal(w.el('mainContainer').style.display, 'none');
    assert.match(w.el('welcomeBody').innerHTML, /시스템 둘러보기/);
    assert.match(w.el('welcomeBody').innerHTML, /홈으로 가기/);
    assert.equal((w.el('welcomeBody').innerHTML.match(/<button/g) || []).length, 2, '선택지는 둘뿐이다');
    w.leaveWelcome();
    assert.ok(!shown(w));
    assert.equal(w.el('mainContainer').style.display, '');
    const w2 = boot(store, local);
    await runBoot(w2);
    assert.ok(!shown(w2));
});

test('[첫 화면] 장부가 있는 사람에게는 나오지 않고, 나중에 장부를 비워도 나오지 않는다', async () => {
    const local = new Map();
    const M = { '바둑': { 1: { cnt: 1, inst_m: 0, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' } } };
    const w = boot(new Map([[KEY, JSON.stringify({ C: {}, M, F: [], E: [], SysSet: { closedSess: {}, accType: 'INTEGRATED' } })]]), local);
    await runBoot(w);
    assert.ok(Object.keys(w.M).length, '장부를 읽었다');
    assert.ok(!shown(w));
    const w2 = boot(new Map(), local);
    await runBoot(w2);
    assert.ok(!shown(w2));
});

test('[첫 화면] 장부를 읽지 못했거나 튜토리얼 중이면 나오지 않는다', async () => {
    const w = boot(new Map([[KEY, '{망가진 JSON']]));
    await runBoot(w);
    assert.equal(w.loadFailed, true);
    assert.ok(!shown(w), '장부가 사라진 것처럼 보이면 안 된다');
    const t = boot(); t.SysSet.isSandbox = true;
    assert.equal(t.shouldShowWelcome(), false);
});

test('[첫 화면] 저장소를 못 쓰는 브라우저에서도 앱이 열린다', async () => {
    const w = boot();
    const deny = () => { throw new Error('SecurityError'); };
    w.localStorage = { getItem: deny, setItem: deny, removeItem: () => {} };
    assert.equal(w.shouldShowWelcome(), false);
    w.markWelcomeSeen();
});

// 둘러보기로 연 앱. 저장소(real)는 실무 장부가 든 진짜 저장소 — 닿으면 기록에 남는다.
function bootTour(real = new Map()) {
    const w = boot();
    const touched = [];
    ['dbGet', 'dbSet', 'dbDelete', 'dbClear'].forEach(k => { w[k] = async key => { touched.push(k + ' ' + key); return k === 'dbGet' ? real.get(key) : undefined; }; });
    w.indexedDB = { open: () => { throw new Error('진짜 저장소를 열었다'); } };
    const bar = w.el('tourBar');
    const added = [];
    w.document.body = { classList: { add: c => added.push(c) }, appendChild() {} };
    w.document.createElement = () => bar;
    w.location = { search: '?tour', pathname: '/v2026_plus/', reload() {} };
    const files = [];
    w.saveAs = (b, n) => files.push(n);
    w.openCourseSummary = () => {}; w.openStuConsole = () => {}; w.previewConsoleRef = () => {};
    w.XL = { download: async (m, n) => { files.push([n, m]); } };
    assert.ok(w.isTour());
    w.installTourStorage();               // 실제로는 이 파일이 실행될 때 저절로 불린다
    return { w, touched, files, added };
}
const plain = x => JSON.parse(JSON.stringify(x));

test('[둘러보기] 주소에 ?tour가 있을 때만 켜지고, 그때만 저장소를 바꿔 끼운다', () => {
    const w = boot();
    [['', false], [undefined, false], ['?tour', true], ['?tour&x=1', true], ['?tourist', false], ['?x=tour', false]].forEach(([s, on]) => {
        w.location = { search: s };
        assert.equal(w.isTour(), on, String(s));
    });
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app-welcome.js'), 'utf8');
    assert.match(src, /^if \(window\.isTour\(\)\) window\.installTourStorage\(\);/m, '파일이 실행될 때(장부를 읽기 전) 바꿔 끼운다');
    const order = [...require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8').matchAll(/<script src="(app-[a-z-]+\.js)/g)].map(m => m[1]);
    assert.equal(order[order.length - 1], 'app-welcome.js', '저장소·엑셀 파일보다 뒤에 실려야 바꿔 끼울 수 있다');
});

test('[둘러보기] 끝까지 눌러도 진짜 저장소를 한 번도 건드리지 않고, 예시 학교가 열린다', async () => {
    const real = new Map([[KEY, JSON.stringify({ C: {}, M: { '실무': { 1: { cnt: 1, inst_m: 0, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' } } }, F: [], E: [{ q: 1, g: 1, b: 1, n: 1, name: '실무학생', course: '실무', refunds: [], adjusts: [] }], SysSet: { closedSess: {}, accType: 'INTEGRATED' } })]]);
    const before = JSON.stringify([...real]);
    const { w, touched, added } = bootTour(real);
    await runBoot(w);
    assert.deepEqual(added, ['tour']);
    assert.ok(!shown(w), '첫 화면은 나오지 않는다');
    assert.equal(new Set(w.E.map(e => [e.g, e.b, e.n].join())).size, 200);
    assert.ok(!w.E.some(e => e.name === '실무학생'));
    const n = w.TOUR_STEPS.length;
    for (let i = 0; i < n + 2; i++) w.tourNext();
    for (let i = 0; i < n + 2; i++) w.tourPrev();
    await w.dbSet(w.slotKeyFor(w.SysSet), '{}'); await w.dbSet(w.KEY, '{}');
    await w.leaveSandbox(); await w.dbClear();
    assert.deepEqual(touched, []);
    assert.equal(JSON.stringify([...real]), before);
});

test('[둘러보기] 강좌 요금 조정을 세팅 단계(명단 다음)에서 보여 주고, 지나가면 한 번만 넣는다', async () => {
    const { w } = bootTour();
    w.openCourseSummary = () => {};
    await runBoot(w);
    const k = w.TOUR_STEPS.findIndex(s => s.title === '강좌 요금 조정하기');
    assert.equal(w.TOUR_STEPS[k].phase, 2);
    for (let i = 0; i < k; i++) w.tourNext();
    assert.match(w.el('tourBar').innerHTML, /\[저장\]<\/strong>을 눌러 보세요/);
    const name = w.el('tourBar').innerHTML.match(/([가-힣]{3}) 학생은 교재/)[1];
    for (let t = 0; t < 2; t++) { w.tourNext(); w.tourPrev(); }
    assert.match(w.el('tourBar').innerHTML, /조정이 들어갔습니다/);
    const adj = w.E.filter(e => e.adjusts.length);
    assert.equal(adj.length, 1);
    assert.equal(adj[0].name, name);
    assert.deepEqual(plain(adj[0].adjusts), [{ title: '교재 있음', amtT: 0, amtB: -40000, amtM: 0 }]);
    const h = w.Hs.find(x => x.e === adj[0]);
    assert.deepEqual([h.sT, h.sB], [108000, 0], '교재비만 빠진다');
    adj[0].adjusts = []; w.SysSet.closedSess['1_0'] = true; w.tourApplyAdjust();
    assert.equal(adj[0].adjusts.length, 0, '잠긴 분기에는 넣지 않는다');
});

test('[둘러보기] 환불을 누르지 않고 지나가도 세 건이 들어가고, 다시 지나가도 겹치지 않는다', async () => {
    const { w } = bootTour();
    await runBoot(w);
    for (let t = 0; t < 2; t++) {
        for (let i = 0; i < w.TOUR_STEPS.length; i++) w.tourNext();
        for (let i = 0; i < w.TOUR_STEPS.length; i++) w.tourPrev();
    }
    const got = w.WELCOME_REFUNDS.map(x => {
        const e = w.E.find(v => v.name === x.name), r = e.refunds[0], sp = w.computeRefundBudgetSplit(e, r);
        assert.equal(e.refunds.length, 1, x.name);
        return [x.type, r.tyNm, r.rt, r.rb, sp.cho3T + sp.cho3B, sp.freeT + sp.freeB, sp.selfT + sp.selfB];
    });
    assert.deepEqual(plain(got), [
        ['개시전', '개시전(전액)', 99000, 20000, 0, 0, 119000],        // 학부모에게
        ['일할계산', '2차 일할계산(2시수)', 18000, 0, 18000, 0, 0],     // 한 차수 36,000 × 2 ÷ 4 → 초3 지원금으로
        ['포기', '2차 포기(2시수)', 58500, 0, 0, 58500, 0],           // 2차수 절반 19,500 + 3차수 39,000 → 자유수강권으로
    ]);
});

test('[둘러보기] 환불을 넣기 전에는 눌러 보라고, 넣은 뒤에는 들어갔다고 안내한다(두 번 누르지 않게)', async () => {
    const { w } = bootTour();
    await runBoot(w);
    const k = w.TOUR_STEPS.findIndex(s => s.console);
    for (let i = 0; i < k; i++) w.tourNext();
    assert.match(w.el('tourBar').innerHTML, /\[환불 승인\]<\/strong>을 눌러 보세요/);
    w.tourApplyRefund(0);
    assert.match(w.el('tourBar').innerHTML, /환불이 들어갔습니다/);
    assert.doesNotMatch(w.el('tourBar').innerHTML, /눌러 보세요/);
});

test('[둘러보기] 단계마다 내가 할 일과 시스템이 하는 일을 나눠 알려 주고, 다섯 단계를 차례로 지난다', async () => {
    const { w } = bootTour();
    await runBoot(w);
    const seen = [];
    w.TOUR_STEPS.forEach((s, i) => {
        if (i) w.tourNext();
        const html = w.el('tourBar').innerHTML;
        assert.ok(html.includes(s.title));
        assert.doesNotMatch(html, /undefined|=>/);
        if (i === w.TOUR_STEPS.length - 1) return;       // 마지막은 마무리 인사
        assert.match(html, /내가 할 일/); assert.match(html, /시스템이 하는 일/);
        assert.ok(html.includes(`aria-current="step">${s.phase}. `), s.title);
        seen.push(s.phase);
    });
    assert.deepEqual([...new Set(seen)], [1, 2, 3, 4, 5]);
    assert.deepEqual(seen, [...seen].sort(), '앞 단계로 되돌아가지 않는다');
    const f = boot(); f.showWelcome();
    f.WELCOME_PHASES.flat().forEach(x => assert.ok(f.el('welcomeBody').innerHTML.includes(x), x));
});

test('[둘러보기] 직접 환불했거나 차수를 잠갔으면 대신 넣지 않는다', async () => {
    const { w } = bootTour();
    await runBoot(w);
    const e = w.E.find(v => v.name === w.WELCOME_REFUNDS[0].name);
    e.refunds.push({ ty: 'DISEASE', sessIdx: 0, ah: 1, bkRefTy: 'NONE', rt: 0, rb: 0, rm: 0 });
    w.tourApplyRefund(0);
    assert.equal(e.refunds.length, 1);
    w.SysSet.closedSess['1_0'] = true;
    w.tourApplyRefund(1);
    assert.equal(w.E.find(v => v.name === w.WELCOME_REFUNDS[1].name).refunds.length, 0);
    w.E.splice(w.E.indexOf(e), 1);       // 학생을 지우고 지나가도 멈추지 않는다
    w.tourApplyRefund(0); w.tourOpenRefund(0);
});

test('[둘러보기] 예시 학교는 화면에서 만들 수 있는 장부다(1스텝이 만드는 강좌 요금과 같고, 학생·등록이 겹치지 않고, 수용비 한도를 넘지 않는다)', () => {
    const w = boot(), s = w.welcomeSchool();
    const C = plain(s.C);
    w.M = s.M; w.C = {}; w.regenerateC();
    assert.deepEqual(plain(w.C), C);
    const keys = s.E.map(e => [e.g, e.b, e.n, e.course].join());
    assert.equal(new Set(keys).size, keys.length);
    const ids = new Map();
    s.E.forEach(e => { const k = [e.g, e.b, e.n].join(); assert.equal(ids.get(k) || e.name, e.name); ids.set(k, e.name); assert.ok(C[e.course], e.course); });
    assert.equal(ids.size, 200);
    assert.equal(new Set(ids.values()).size, 200, '이름도 겹치지 않는다');
    w.WELCOME_REFUNDS.forEach(x => assert.equal(s.E.filter(e => e.name === x.name && e.course === x.dept + '(A)').length, 1, x.name));
    Object.entries(s.M).forEach(([d, m]) => assert.ok(m[1].mgmt_m <= m[1].inst_m * 0.05, d));
    assert.equal(s.SysSet.isSandbox, true);
    assert.equal(JSON.stringify(s), JSON.stringify(w.welcomeSchool()), '열 때마다 같다');
});

test('[둘러보기] 받은 엑셀 파일은 예시라고 적혀 있다', async () => {
    const { w, files } = bootTour();
    w.saveAs({}, '출석부.xlsx');
    const model = { sheets: [{ name: 'a', sub: '1분기' }, { name: '양식', plain: true }] };
    await w.XL.download(model, '수납요구서.xlsx');
    assert.equal(files[0], '예시_출석부.xlsx');
    assert.equal(files[1][1].sheets[0].sub, '예시 데이터 · 1분기');
    assert.equal(files[1][1].sheets[1].sub, undefined, '다시 올리는 양식은 건드리지 않는다');
    assert.equal(model.sheets[0].sub, '1분기');
});

test('[홈] 시작 안내에서 재료비를 따로 받는다고 고르면 회계 유형이 바뀌고, 부서가 생긴 뒤에는 안 바뀐다', () => {
    const w = boot();
    w.renderHome();
    assert.match(w.el('homeStart').innerHTML, /재료비/);
    assert.match(w.el('homeStart').innerHTML, /백업 파일로 복구/);
    w.homePickAccType('SEPARATED');
    assert.deepEqual([w.SysSet.accType, w.SysSet.useMaterialFee, w.SysSet.cho3Priority], ['SEPARATED', true, 'T,B,M']);
    w.homePickAccType('INTEGRATED');
    assert.deepEqual([w.SysSet.accType, w.SysSet.useMaterialFee, w.SysSet.cho3Priority], ['INTEGRATED', false, 'T,B']);
    w.M['바둑'] = { 1: {} };
    w.homePickAccType('SEPARATED');
    assert.equal(w.SysSet.accType, 'INTEGRATED');
});
