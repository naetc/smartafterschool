/* ==========================================================================
   두 학교 결재 첨부에서 찾은 추가 서식 (2026-12-15, 설계_발행이력.md §17)
     6스텝: ① 교육청 학생별 지원 내역 ② 자유수강권 정산·지원금 신청 ③ 교재·재료비 지급 내역
     5스텝: ④ 청구서의 학생별 차수 시트 ⑥ 수강 변동 사유 '자유수강권 대상 추가/해제'
     (⑤ 환불 명단 [합계] 시트는 v261215a에 이미 있다 — 퍼즈 B10)
   금액 합계는 퍼즈 B11~B13이 수천 건으로 본다. 여기서는 모양(교육청 서식과 열 순서), 분류, 사유 이름을 본다.
   ⚠ 앱의 진짜 commitState·서식 함수를 부른다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert0 = require('node:assert/strict');
const J = x => JSON.parse(JSON.stringify(x));   // vm 샌드박스 배열은 다른 realm이라 deepEqual 전에 옮긴다
const assert = { ...assert0, deepEqual: (a, b, m) => assert0.deepEqual(J(a), J(b), m) };
const { freshUi } = require('./harness');

// 바둑(교재비 20,000원)·코딩(교재비 0원) 1~2분기. 자유 학생 1명(1분기 코딩은 개시 전 취소), 초3 학생 1명, 일반 학생 1명.
function world() {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js']);
    w.save = () => {}; w.logActivity = () => {}; w.showToast = () => {};
    w.XL.download = () => Promise.resolve();
    const cfg = (b) => ({ cnt: 1, inst_m: 100000, mgmt_m: 0, b, m: 0, unit: 1, mh: '4,4,4' });
    w.M = { '바둑': { 1: cfg(20000), 2: cfg(20000) }, '코딩': { 1: cfg(0), 2: cfg(0) } };
    w.regenerateC();
    const en = (g, n, name, q, course, extra = {}) => ({ q, g, b: 1, n, name, course, refunds: [], adjusts: [], seq: 0, ...extra });
    w.E = [
        en(1, 1, '자유', 1, '바둑'),
        en(1, 1, '자유', 1, '코딩', { refunds: [{ ty: 'BEFORE', sessIdx: 0, ah: 0, bkRefTy: 'FULL' }] }),
        en(1, 1, '자유', 2, '코딩'),
        en(3, 2, '초삼', 1, '바둑'), en(3, 2, '초삼', 2, '바둑'),
        en(5, 3, '일반', 1, '바둑'),
    ];
    w.F = [{ g: 1, b: 1, n: 1, name: '자유', startQ: 1, startSess: 0, courses: {} }];
    w.issueLog = [];
    w.commitState(() => {});
    return w;
}

test('[① 교육청 학생별] 열 순서가 교육청 서식과 같다: 학적 5칸 · 계층 7칸 · 총지원대상 · 사용금액 · 잔액 · 분기마다 4칸', () => {
    const w = world();
    const sh = w.supportLedgerModel().sheets[0];
    const keys = sh.columns.map(c => c.key);
    assert.deepEqual(keys.slice(0, 5), ['연번', '학년', '반', '번호', '이름']);
    assert.equal(keys.slice(5, 12).every(k => k.startsWith('계층')), true, '계층 7칸(F~L)');
    assert.deepEqual(keys.slice(12, 15), ['총지원대상', '사용금액', '잔액'], 'M·N·O');
    assert.deepEqual(keys.slice(15, 19), ['1_사용액', '1_환불액', '1_최종', '1_비고'], 'P~S');
    assert.equal(keys.length, 15 + 16, '4개 분기 × 4칸');
    const r = sh.rows[0];
    assert.equal(r['계층0'], null, '계층은 학교가 적는다');
    assert.ok(r['1_환불액'] > 0, '1분기 환불의 자유수강권 몫');
    assert.equal(r['1_사용액'], r['1_최종'] + r['1_환불액']);
    assert.match(r['1_비고'], /환불 코딩/);
    assert.equal(r['잔액'], w.SysSet.freeAnnual - r['사용금액']);
    assert.equal(r['3_최종'], null, '등록하지 않은 분기는 빈칸');
});

test('[② 정산·지원금 신청] 3분기를 고르면 1~2분기 집행액과 3분기 소요액, 등록 전이면 소요액은 빈칸', () => {
    const w = world();
    const d2 = w.freeSettleData(2);
    const fin = q => w.Hs.filter(h => h.q === q).reduce((a, h) => a + h.tf + h.bf + (h.mf || 0), 0);
    assert.equal(d2.spent, fin(1));
    assert.equal(d2.need, fin(2));
    assert.equal(d2.users, 1);
    const st = w.freeSettleSheet(3);
    const v = k => st.rows.find(r => r['항목'].startsWith(k))['값'];
    assert.equal(v('1~2분기 집행액'), fin(1) + fin(2));
    assert.equal(v('1~2분기 신청(교부)액'), null, '교부액은 학교가 적는다');
    assert.equal(v('3분기 소요액'), null, '3분기 수강생이 없으면 계산하지 않는다');
});

test('[③ 교재·재료비] 한 학생은 한 재원에만 세고, 지급액은 정산 결과 그대로다', () => {
    const w = world();
    const m = w.materialPayModel(1);
    const row = m.sheets[0].rows.find(r => r['부서명'] === '바둑');
    assert.deepEqual([row['인원_c'], row['인원_f'], row['인원_s'], row['인원_계']], [1, 1, 1, 3]);
    assert.equal(row['업체명'], null);
    const H = w.Hs.filter(h => h.q === 1 && h.c === '바둑');
    assert.equal(row['지급_계'], H.reduce((a, h) => a + h.sB, 0));
    assert.equal(row['지급_c'], H.reduce((a, h) => a + h.bc, 0));
    assert.equal(m.sheets.length, 4, '부서 표 + 재원별 명단 3장');
    assert.equal(w.materialPayModel(3), null, '수강이 없는 분기');
});

test('[④ 청구서] 확인용 파일과 발행 파일에 학생별 차수 시트가 붙고, 차수 합 = 계', () => {
    const w = world();
    const names = w.invoiceModel(1).sheets.map(s => s.name);
    assert.deepEqual(names.slice(-2), ['자유수강권 학생별(차수)', '초3 학생별(차수)']);
    const iss = w.invoiceIssueModel(1, 1, [], {}, {}).sheets.map(s => s.name);
    assert.ok(iss.includes('자유수강권 학생별(차수)'));
    const st = w.invoiceStudentSessSheets(1)[0];
    assert.deepEqual(st.columns.map(c => c.key).slice(5), ['1차', '2차', '3차', '계']);
    st.rows.forEach(r => assert.equal(r['1차'] + r['2차'] + r['3차'], r['계']));
    const h = w.Hs.find(x => x.q === 1 && x.id.includes('자유') && x.c === '바둑');
    assert.equal(st.rows.find(r => r['이름'] === '자유' && r['강좌명'] === '바둑')['계'], h.tf);
    assert.equal(st.rows.some(r => r['강좌명'] === '코딩' && r['이름'] === '자유'), false, '취소로 공제액이 없는 줄은 싣지 않는다');
});

test('[⑥ 수강 변동] 수납요구서 뒤 자유수강권 대상이 되면 사유가 "자유수강권 대상 추가", 빠지면 "해제"', () => {
    const w = world();
    const a = w.issueSnapshot(2);
    w.F.push({ g: 5, b: 1, n: 3, name: '일반', startQ: 1, startSess: 0, courses: {} });
    w.E.push({ q: 2, g: 5, b: 1, n: 3, name: '일반', course: '코딩', refunds: [], adjusts: [], seq: 0 });
    w.commitState(() => {});
    const mid = w.issueSnapshot(2);
    // 일반 학생은 2분기 등록이 새로 생겼으니 '추가'이고, 자유 학생 줄은 그대로다 — 전환은 아래에서 본다
    w.F = w.F.filter(f => f.name !== '자유');
    w.commitState(() => {});
    const b = w.issueSnapshot(2);
    const rs = w.issueChangeReasons(mid, b);
    const it = rs.items.find(x => x.id.includes('자유'));
    assert.deepEqual(it.kinds, ['자유수강권 대상 해제']);
    assert.match(w.issueReasonText(rs, b.names), /자유수강권 대상 해제 1명/);
    w.F.push({ g: 1, b: 1, n: 1, name: '자유', startQ: 1, startSess: 0, courses: {} });
    w.commitState(() => {});
    const rs2 = w.issueChangeReasons(b, w.issueSnapshot(2));
    assert.deepEqual(rs2.items.find(x => x.id.includes('자유')).kinds, ['자유수강권 대상 추가']);
    assert.ok(a.rows.length < mid.rows.length);
});

test('[화면] index.html에 같은 id가 두 번 나오지 않는다 (6스텝 새 화면이 5스텝 수납요구서의 v-edu·prev_edu와 겹쳤던 일)', () => {
    const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
    assert0.deepEqual(dup, []);
});

test('[5스텝 발행 현황] 서류마다 한 줄인 표: 서류 · 언제 내나 · 마지막 발행 · 지금 상태 · 할 일', async () => {
    const w = world();
    let html = '';
    // 발행 함수가 그리는 화면 칸은 빈 가짜 칸(adjust-after-issue와 같음). 상태 표는 issStatus에 그려진다.
    const els = {};
    const box = { set innerHTML(v) { html = v; }, get innerHTML() { return html; } };
    w.$ = id => id === 'issStatus' ? box : (els[id] = els[id] || { id, value: '', innerHTML: '', disabled: false, dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } });
    w.document.querySelector = () => null; w.document.querySelectorAll = () => [];
    w.showChoice = async () => 'ok'; w.showConfirm = async () => true; w.showAlert = async () => {};
    ['renderPreviewRef', 'renderPreviewEdu', 'renderPreviewInvoice', 'renderIssueLog', 'renderSetTabs'].forEach(k => { w[k] = () => {}; });   // 발행 뒤 다른 화면 다시 그리기는 이 시험 밖
    w.gQ = 1;
    w.renderIssueStatus();
    assert0.match(html, /<table[^>]*iss-status-tbl/);
    assert0.match(html, /1분기 서류<\/th><th[^>]*>언제 내나<\/th><th[^>]*>마지막 발행<\/th>/);
    const rows = [...html.matchAll(/<tr class="[^"]*"><td[^>]*><i[^>]*><\/i> ([^<]+)<\/td>/g)].map(m => m[1]);
    assert.deepEqual(rows, ['수납요구서', '환불 명단', '교육비 청구서']);
    assert0.match(html, /<th class="text-center[^"]*">1분기 서류<\/th>/, '머리글이 가운데 정렬이 아니다');
    assert0.match(html, /수납요구서<\/td>.*미발행.*\[수납요구서 발행\]/s);
    assert0.match(html, /환불 명단<\/td>.*1회 발행 필요.*아직 발행 안 한 환불 1건.*\[환불 명단 발행\]<\/strong> → 1회/s);
    assert0.match(html, /교육비 청구서<\/td>.*미발행.*1차수 청구 준비.*2차수 예정/s);
    assert0.doesNotMatch(html, /다 냄|아직 안 냄|다음 청구|청구함/, '예전 말이 남았다');

    // 발행한 뒤: 수납요구서 '첫 발행', 환불 '1회 발행', 청구 '1차수 청구 완료 · 2차수 청구 준비'
    await w.issueEnroll(); await w.issueRefund(); await w.issueInvoice();
    w.renderIssueStatus();
    assert0.match(html, /수납요구서<\/td>.*첫 발행.*그 뒤 바뀐 학생 없음/s);
    assert0.match(html, /환불 명단<\/td>.*1회 발행.*환불 1건 모두 발행/s);
    assert0.match(html, /교육비 청구서<\/td>.*1차수까지 발행.*1차수 청구 완료.*2차수 청구 준비/s);
});
