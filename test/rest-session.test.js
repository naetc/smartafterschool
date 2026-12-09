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
