/* ==========================================================================
   휴강(0시수) 차수 — 화면도 엔진과 같은 차수 순번을 쓴다 (2026-12-09, 헌법 제5조 6항)

   엔진·잠금 자료·청구서는 휴강 차수를 포함한 원래 순번이다("4,0,3"의 3번째 차수 = 3차수).
   [결함] 4스텝 잠금 칸·'전부 잠김' 판단·환불 시수 목록, 3스텝 지원시점·시작 차수 목록이 휴강을 빼고 세어
     · 잠금 칸에 실제 3차수가 없었고('2차'가 휴강 차수를 가리킴),
     · 3스텝에서 실제 3차수가 '2차수'(값 1)로 나와 엔진은 휴강 차수로 읽고 3차수를 처음부터 지원했고,
     · 환불 시수 목록이 뒤 차수의 시수를 잘못 보여 줬다.
   [검사] "4,0,3" 강좌(월 강사료 40,000원, 주간단위 1 → 4·0·3시수, 40,000 / 0 / 30,000원)로 화면 함수를 직접 부른다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

function world({ billed = 0 } = {}) {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-settle.js']);
    w.save = () => {}; w.logActivity = () => {}; w.showToast = () => {}; w.showAlert = () => {}; w.showConfirm = async () => true;
    w.M = { '바둑': { 1: { cnt: 1, inst_m: 40000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,0,3' } } };
    w.regenerateC();
    w.E = [{ q: 1, g: 5, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }]; w.F = []; w.gQ = 1;
    w.el('closeSessChecks').style.setProperty = () => {};
    w.commitState(() => {});
    for (let N = 1; N <= billed; N++) w.recordInvoiceIssue(1, N, [], null, null);
    return w;
}
const opts = html => [...html.matchAll(/<option value="(\d+)"([^>]*)>([^<]*)</g)].map(m => `${m[1]}:${m[3].trim()}${/disabled/.test(m[2]) ? '[막음]' : ''}`);

test('[휴강] 엔진 차수별 청구 — 휴강 차수는 0원, 번호는 그대로', () => {
    const w = world();
    assert.equal([0, 1, 2].map(i => w.Hs[0].sessDetails[i].tT).join('/'), '40000/0/30000');
    assert.equal(w.invoiceSessionNos(1).join(','), '1,2,3');
});

test('[휴강] 4스텝 청구 잠금 칸: 1차 · 2차(휴강) · 3차가 모두 보인다', () => {
    const w = world({ billed: 3 });
    w.renderSetTabs();
    const t = w.el('closeSessChecks').innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.match(t, /🔒 1차 .*🔒 2차\(휴강\) .*🔒 3차/);
});

test("[휴강] 4스텝 '전부 잠김' 판단은 마지막 차수(3차수)까지 잠겨야 참", () => {
    assert.equal(world({ billed: 2 }).isFullyLocked(1, '바둑'), false, '1~2차수만 청구 — 3차수는 열림');
    assert.equal(world({ billed: 3 }).isFullyLocked(1, '바둑'), true);
});

test('[휴강] 4스텝 환불: 휴강 차수는 고를 수 없고, 3차수 시수는 0~3', () => {
    const w = world();
    // 강좌 콘솔 일괄 환불
    w.curCrsName = '바둑'; w.curCrsQ = 1; w.curCrsIsExact = true;
    w.buildBulkRefOptions();
    assert.deepEqual(opts(w.el('bulk_ref_idx').innerHTML), ['0:1차수 환불', '1:2차수 (휴강)[막음]', '2:3차수 환불']);
    w.el('bulk_ref_idx').value = '2'; w.updateBulkRefHours();
    assert.deepEqual(opts(w.el('bulk_ref_ah').innerHTML).map(x => x.split(':')[1]), ['0시수', '1시수', '2시수', '3시수']);
    // 학생 콘솔 개별 환불
    w.cActiveEIdx = 0; w.el('c_ref_idx').value = '2'; w.updateConsoleRefHours();
    assert.deepEqual(opts(w.el('c_ref_ah').innerHTML).map(x => x.split(':')[1]), ['0시수', '1시수', '2시수', '3시수']);
});

test('[휴강] 3스텝 지원시점: 3차수는 값 2(엔진 순번), 휴강 차수는 고를 수 없고, 시수는 3차수의 1~3', () => {
    const w = world();
    const sel = (selected = '') => ({ options: [], value: '', innerHTML: '', getAttribute: k => (k === 'data-selected' ? selected : null), setAttribute() {} });
    const sS = sel('2'), sH = sel('2'), sQ = { value: '1' };
    sS.value = '2';
    const row = { getAttribute: () => '바둑', querySelector: q => ({ '.fs-q': sQ, '.fs-s': sS, '.fs-h': sH })[q] };
    const anchor = { closest: () => row };
    w.updateFsSessOptions(anchor);
    assert.deepEqual(opts(sS.innerHTML), ['0:1차수', '1:2차수 (휴강)[막음]', '2:3차수']);
    assert.match(sS.innerHTML, /<option value="2" selected>3차수/);
    w.updateFsHours(anchor);
    assert.deepEqual(opts(sH.innerHTML).map(x => x.split(':')[1]), ['1시수부터~', '2시수부터~', '3시수부터~']);
    // 고른 값(3차수 2시수부터)을 엔진이 그대로 읽는다: 3차수 30,000원 중 2·3시수째 → 20,000원 지원 대상
    assert.equal(w.getFreeSessionEligible(30000, 2, { q: 1, s: 2, h: 2 }, 1, 3), 20000);
});

test('[휴강] 3스텝 지원시점: 저장된 시작 차수가 휴강이면 그 뒤 첫 수업 차수를 고른다', () => {
    const w = world();
    const sS = { options: [], value: '', innerHTML: '', getAttribute: () => '1', setAttribute() {} };
    const row = { getAttribute: () => '바둑', querySelector: q => ({ '.fs-q': { value: '1' }, '.fs-s': sS })[q] };
    w.updateFsSessOptions({ closest: () => row });
    assert.match(sS.innerHTML, /<option value="2" selected>3차수/);
});

test('[휴강] 자유수강권 개별 등록의 시작 차수 목록 — 휴강을 포함해 센다(4,0,4,4면 4차수까지)', () => {
    const w = world();
    w.C = { '바둑': { 1: { ...w.C['바둑'][1], mh: '4,0,4,4' } } };   // 목록은 최소 3차수라 4차수 강좌로 본다
    const f = w.el('f_ss'); f.value = '1';
    w.populateFreeSessDefault();
    assert.match(f.innerHTML, /4차수부터/);
});

// ── 모든 강좌가 쉰 차수의 청구서 (2026-12-11 사용자 결정: 건너뛰지 않고 '청구 내역 없음'으로 낸다) ──
//   [결함] 파일에 그 차수 시트가 없어, 이미 낸 1차수(또는 아직 안 낸 2차수) 청구서가 맨 앞에 나왔다.
function issueWorld(mh) {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-settle.js']);
    ['save', 'logActivity', 'showToast', 'renderSetTabs', 'renderIssueStatus', 'renderIssueLog'].forEach(k => { w[k] = () => {}; });
    w.autoBackup = async () => {}; w.alerts = []; w.showAlert = m => w.alerts.push(m); w.showConfirm = async () => true;
    w.choices = []; w.answer = 'ok'; w.showChoice = async m => { w.choices.push(m); return w.answer; };
    w.files = []; w.XL.download = async m => { w.files.push(m); };
    w.M = { '바둑': { 1: { cnt: 1, inst_m: 40000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh } } };
    w.regenerateC();
    w.E = [{ q: 1, g: 5, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }]; w.F = []; w.gQ = 1;
    w.commitState(() => {});
    return w;
}
['4,0,4', '0,4,4', '4,4,0', '4,0,0'].forEach(mh => {
    test(`[휴강 청구서] ${mh}: 발행할 때마다 파일 맨 앞은 그 차수의 【이번 청구】다`, async () => {
        const w = issueWorld(mh), hours = mh.split(',').map(Number);
        for (let N = 1; N <= w.invoiceSessionNos(1).length; N++) {
            await w.issueInvoice();
            const sh = w.files[N - 1].sheets[0];
            assert.equal(sh.name, `청구서(${N}차수)`);
            assert.match(sh.title, /【이번 청구】/);
            const rest = !hours[N - 1];
            assert.equal(sh.rows.length === 0, rest);
            assert.equal(/청구 내역 없음/.test(sh.emptyText || ''), rest);
            assert.equal(/청구 내역 없음/.test(w.choices[N - 1]), rest, '발행 창 안내');
            assert.deepEqual(Object.keys(w.SysSet.closedSess).length, N, '발행한 차수까지 잠긴다');
            const names = w.files[N - 1].sheets.map(s => s.name);
            assert.equal(new Set(names).size, names.length, '시트 이름이 겹친다');
        }
        assert.equal(w.pendingInvoiceCorrections(1).length, 0);
    });
});

test('[휴강 청구서] 확인만 하면 기록·잠금이 없고, 쉰 차수 청구서에도 이전 차수 정정분이 실린다', async () => {
    const w = issueWorld('4,0,4');
    await w.issueInvoice();
    w.answer = 'alt'; await w.issueInvoice();
    assert.equal(w.files[1].sheets[0].name, '청구서(2차수)');
    assert.equal(w.issueLog.length, 1);
    // 1차수 잠금을 풀고 환불 → 2차수(휴강) 청구서에 정정분
    w.SysSet.closedSess = {};
    w.commitState(() => { const e = w.E[0]; w.captureEnrollmentBaseline(e); e.refunds.push({ sessIdx: 0, ty: 'STUDENT', ah: 2, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 }); w.updateFrozenSplit(e); });
    const corr = w.pendingInvoiceCorrections(1);
    assert.ok(corr.length, '정정분이 생기지 않았다 — 시나리오 확인');
    w.answer = 'ok'; await w.issueInvoice();
    const f = w.files[2];
    assert.equal(f.sheets[0].name, '청구서(2차수)');
    assert.ok(f.sheets.some(s => s.name === '이전 차수 정정분'));
    assert.equal(w.pendingInvoiceCorrections(1).length, 0);
});
