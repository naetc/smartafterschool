/* ==========================================================================
   [홈] 스텝별 작업 현황 카드 (2026-12-07)

   돌보미의 분기 업무 체크리스트를 우리 식으로 — 각 스텝의 결과를 강좌·차수별 체크리스트로 보여 준다.
     1 부서/강좌     : 강좌마다 개설완료/폐강
     2 수강생        : 1스텝 행에 이어서 강좌마다 인원(강좌명·개설완료는 1스텝 열에만). 0명 강좌·미배정 학생은 확인필요
                       (폐강 예정이면 폐강하면 된다 — 사용자 결정)
     3 자유수강권·초3 : 강좌마다 자유·초3 인원. 지원 기간 안인데 이 분기 수강 기록이 없는 자유수강권 대상은 확인필요
                       (학적·이름이 명단과 어긋나면 지원금이 조용히 안 붙는다)
     4 정산·예외     : 완료 기준 없음(환불·조정은 분기 내내 생긴다). 환불·조정 있는 강좌, 이 분기 한도 초과 학생
     5 서류 발행     : 차수마다 청구서 발행/미발행, 수납요구서·환불 이력서 발행/미발행/정정필요
   상태 이름은 명사(완료·확인필요·미등록·이상없음·발행·일부발행·미발행·정정필요) — 2026-12-07 사용자 결정
   화면은 강좌를 행, 스텝을 열로 한 표 하나 — 강좌명은 1스텝 열에 한 번만(사용자 설계)

   ⚠ 발행 기록은 앱의 진짜 함수([기존에 낸 서류 등록] recordCurrentAsIssued)로 만들고, 엔진도 진짜로 돌린다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const FEE = { t: 120000, b: 0, m: 0, mh: '4,4,4', instTot: 120000, mgmtTot: 0 };
function world() {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-home.js']);
    w.save = () => {}; w.logActivity = () => {}; w.showAlert = () => {}; w.showToast = () => {};
    w.showConfirm = async () => true;
    w.XL.download = () => Promise.resolve();
    w.renderIssueStatus = () => {}; w.renderIssueLog = () => {};   // 5스텝 화면 다시 그리기(하네스 DOM에 dataset이 없다) — 기록은 진짜 함수가 남긴다
    w.val = () => '';
    w.C = { '바둑': { 4: { ...FEE } }, '미술': { 4: { ...FEE } }, '축구': { 3: { ...FEE } } };   // 축구는 3분기만 운영
    w.E = [];
    w.F = [];
    w.gQ = 4;
    return w;
}
const enroll = (name, course, g = 5, n = 1) => ({ q: 4, g, b: 1, n, name, course, refunds: [], adjusts: [] });
const step = (w, n) => { w.commitState(() => {}); return w.homeStepStatus(4).find(s => s.step === n); };
// 체크리스트를 "이름: 표시 · 표시" 문자열로
const list = s => Array.from(s.items, it => `${it.name}: ${Array.from(it.tags, t => t.t).join(' · ')}`);   // 샌드박스 배열 → 이 쪽 배열(deepEqual)

test('[작업 현황] 1스텝: 그 분기 강좌마다 개설완료/폐강', () => {
    const w = world();
    w.C['코딩'] = { 4: { ...FEE, isActive: false } };
    const s = step(w, 1);
    assert.equal(s.badge, '완료');
    assert.deepEqual(list(s), ['미술: 개설완료', '바둑: 개설완료', '코딩: 폐강'], '3분기만 운영하는 축구는 나오지 않는다');
    assert.deepEqual([...s.lines], ['개설 2개 · 폐강 1개']);
    w.C = { '축구': { 3: { ...FEE } } };
    assert.equal(step(w, 1).badge, '미등록');
});

test('[작업 현황] 2스텝: 강좌마다 인원, 0명 강좌와 미배정 학생은 확인필요', () => {
    const w = world();
    assert.equal(step(w, 2).badge, '미등록');
    w.E = [enroll('갑', '바둑'), enroll('을', '바둑', 5, 2)];
    let s = step(w, 2);
    assert.equal(s.badge, '확인필요');
    assert.deepEqual(list(s), ['미술: 0명', '바둑: 2명']);
    assert.equal(s.items[0].tags[0].tone, 'warn', '0명은 눈에 띄게');
    assert.match(s.warns[0], /수강생 없는 강좌 1개/);
    w.E.push(enroll('병', '미술', 5, 3), enroll('정', '미배정(누락)', 5, 4));
    s = step(w, 2);
    assert.deepEqual(list(s), ['미술: 1명', '바둑: 2명', '미배정(누락): 1명']);
    assert.equal(s.items[2].course, undefined, '미배정은 강좌 행이 아니다');
    assert.deepEqual([...s.lines], ['수강생 3명 · 수강 3건'], '미배정은 수강으로 세지 않는다');
    w.E.pop();
    assert.equal(step(w, 2).badge, '완료');
});

test('[작업 현황] 3스텝: 강좌마다 자유·초3 인원, 지원 기간 안인데 수강 기록이 없는 자유수강권 대상은 확인필요', () => {
    const w = world();
    w.E = [enroll('갑', '바둑', 3, 1), enroll('갑', '미술', 3, 1), enroll('을', '바둑', 5, 2)];
    w.F = [
        { g: 5, b: 1, n: 2, name: '을', startQ: 1 },             // 수강 중
        { g: 5, b: 1, n: 9, name: '이름틀림', startQ: 2 },        // 지원 기간 안인데 수강 기록 없음 → 확인필요
        { g: 4, b: 1, n: 1, name: '아직', startQ: 5 },            // 이 분기 뒤부터라 대상 아님
        { g: 4, b: 1, n: 2, name: '끝남', startQ: 1, endQ: 3 },   // 3분기에 지원이 끝남
    ];
    const s = step(w, 3);
    assert.equal(s.badge, '확인필요');
    assert.deepEqual([...s.lines], ['자유수강권 2명(수강 1명) · 초3 1명']);
    assert.deepEqual(list(s), ['5-1-9 이름틀림: 수강 기록 없음', '미술: 자유 0명 · 초3 1명', '바둑: 자유 1명 · 초3 1명']);
    w.F = w.F.filter(f => f.name !== '이름틀림');
    assert.equal(step(w, 3).badge, '완료');
});

test('[작업 현황] 4스텝: 환불·조정 있는 강좌만, 이 분기 한도 초과 학생은 확인필요', () => {
    const w = world();
    w.E = [enroll('갑', '바둑'), enroll('을', '미술', 5, 2)];
    w.E[0].adjusts.push({ title: '할인', amtT: -1000, amtB: 0 });
    let s = step(w, 4);
    assert.equal(s.badge, '이상없음');
    assert.deepEqual([...s.lines], ['환불 0건 · 조정 1건']);
    assert.deepEqual(list(s), ['바둑: 조정 1건']);
    // 한도 초과 판정 자체는 엔진 테스트가 지킨다. 여기서는 '이 분기' 학생만 고르고 한 사람으로 묶는지 본다.
    w.getBudgetOverruns = () => [{ nm: '갑', quarters: [4], over: 3000 }, { nm: '갑', quarters: [4], over: 2000 }, { nm: '다른분기', quarters: [3], over: 1 }];
    s = w.homeStepStatus(4).find(x => x.step === 4);
    assert.equal(s.badge, '확인필요');
    assert.deepEqual(list(s), ['갑: 한도 초과 5,000원', '바둑: 조정 1건']);
});

test('[작업 현황] 5스텝: 미발행 → [기존에 낸 서류 등록]하면 발행 → 낸 뒤 금액이 바뀌면 정정필요', async () => {
    const w = world();
    w.E = [enroll('갑', '바둑'), enroll('을', '미술', 5, 2)];
    let s = step(w, 5);
    assert.equal(s.badge, '미발행');
    assert.deepEqual(list(s), ['1차수 청구서: 미발행', '2차수 청구서: 미발행', '3차수 청구서: 미발행', '수납요구서·환불 이력서: 미발행']);
    await w.recordCurrentAsIssued();
    s = step(w, 5);
    assert.equal(s.badge, '발행');
    assert.deepEqual([...s.lines], ['청구서 3/3차수 · 수납요구서·환불 이력서 발행']);
    assert.deepEqual(list(s), ['1차수 청구서: 발행', '2차수 청구서: 발행', '3차수 청구서: 발행', '수납요구서·환불 이력서: 발행']);
    w.commitState(() => { w.E[0].adjusts.push({ title: '할인', amtT: -5000, amtB: 0 }); });
    s = w.homeStepStatus(4).find(x => x.step === 5);
    assert.equal(s.badge, '정정필요');
    assert.equal(list(s)[3], '수납요구서·환불 이력서: 정정필요');
    assert.match(s.warns[0], /정정 서류/);
});

test('[작업 현황] 5스텝: 청구서만 일부 내면 일부발행', async () => {
    const w = world();
    w.E = [enroll('갑', '바둑')];
    w.commitState(() => {});
    w.recordInvoiceIssue(4, 1, [], null, '', { manual: true });
    const s = w.homeStepStatus(4).find(x => x.step === 5);
    assert.equal(s.badge, '일부발행');
    assert.deepEqual(list(s).slice(0, 2), ['1차수 청구서: 발행', '2차수 청구서: 미발행']);
});

test('[작업 현황] 화면: 강좌 = 행, 스텝 = 열인 표 하나. 강좌명은 한 번만, 칸을 누르면 그 스텝으로', () => {
    const w = world();
    w.E = [enroll('갑', '바둑'), enroll('을', '바둑', 5, 2), enroll('병', '미배정(누락)', 5, 3)];
    w.E[0].adjusts.push({ title: '할인', amtT: -1000, amtB: 0 });
    w.commitState(() => {});
    w.renderHome();
    const html = w.$('homeSteps').innerHTML;
    for (let n = 1; n <= 5; n++) assert.ok(html.includes(`onclick="goStep(${n})"`), `${n}스텝 열이 없다`);
    assert.ok(!html.includes('goStep(6)'));
    const rows = [...html.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/g)].map(m => m[0]);   // 행 전체(여는 태그 포함)
    const row = rows.find(r => r.includes('>바둑<'));
    assert.ok(row, '바둑 행이 없다');
    assert.equal(html.split('>바둑<').length - 1, 1, '강좌명이 두 번 나온다(1스텝 열에만 있어야 한다)');
    const cells = [...row.matchAll(/<td class="home-col home-col-(\d)[^>]*>([\s\S]*?)<\/td>/g)].map(m => [m[1], m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()]);
    assert.deepEqual(cells.slice(0, 4).map(c => c[0]), ['1', '2', '3', '4']);
    assert.match(cells[0][1], /바둑 ?개설완료/);
    assert.equal(cells[1][1], '2명', '같은 행 2스텝 칸에 그 강좌 인원');
    assert.match(cells[2][1], /자유 0명 · 초3 0명/);
    assert.equal(cells[3][1], '조정 1건');
    const attn = rows.find(r => r.includes('home-grid-attn'));
    assert.ok(attn && attn.includes('미배정(누락)'), '미배정은 확인 행에');
    assert.equal((html.match(/rowspan=/g) || []).length, 1, '5스텝은 오른쪽 열 한 칸');
    assert.ok(!/다 됨|확인할 것|자부담\(수납액\)/.test(html));
});
