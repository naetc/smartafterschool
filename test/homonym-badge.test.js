/* ==========================================================================
   동명이인 뱃지 (2026-12-09 사용자 요청: "동명이인이라면 항시 그 학생 이름 옆에")

   기준: 장부 전체(모든 분기 수강 명단 + 자유수강권 명단)에서 이름이 같고 학적이 다르면 동명이인.
     · 같은 학생이 여러 강좌·여러 분기에 있는 것은 동명이인이 아니다
     · 이름의 띄어쓰기는 무시한다(학생 식별 uid와 같은 규칙)
   뱃지는 화면에만 — 화면 표를 엑셀로 저장할 때(xl-skip)·인쇄(d-print-none)에서는 빠진다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const en = (name, g, b, n, course = '바둑', q = 1) => ({ q, g, b, n, name, course, refunds: [], adjusts: [], seq: 0 });
const has = html => html.includes('homonym-badge');

test('[동명이인] 이름 같고 학적 다르면 뱃지, 같은 학생의 여러 강좌·분기는 아니다', () => {
    const w = freshUi();
    w.E = [en('김민준', 3, 1, 5), en('김민준', 3, 1, 5, '미술'), en('김민준', 3, 1, 5, '바둑', 2), en('이서연', 4, 2, 1)];
    assert.equal(w.homonymBadge('김민준'), '', '같은 학생이 여러 강좌·분기에 있을 뿐');
    w.F = [{ g: 6, b: 2, n: 3, name: '김 민준' }];     // 자유수강권 명단에만 있는 다른 김민준(띄어쓰기 다름)
    const b = w.homonymBadge('김민준');
    assert.ok(has(b));
    assert.match(b, /title="동명이인 — 이름이 같은 학생: 3-1-5, 6-2-3">동<\/span>/);
    assert.match(b, /xl-skip/, '화면 표를 엑셀로 저장할 때 빠져야 한다');
    assert.match(b, /d-print-none/);
    assert.equal(w.homonymBadge('이서연'), '');
});

test('[동명이인] 명단이 바뀌면 다음 화면 그리기부터 반영된다', async () => {
    const w = freshUi();
    w.E = [en('박지우', 3, 1, 1)];
    assert.equal(w.homonymBadge('박지우'), '');
    await Promise.resolve();                              // 한 번 그리기가 끝난 뒤
    w.E.push(en('박지우', 5, 3, 9));
    assert.ok(has(w.homonymBadge('박지우')));
});

test('[동명이인] 3스텝 자유수강권 명단: 이름 옆에 뱃지(이름 자체는 그대로)', () => {
    const w = freshUi();
    w.C = { '바둑': { 1: { mh: '4,4,4', T: 60000, B: 10000 } } };
    w.F = [{ g: 3, b: 1, n: 5, name: '김민준', startQ: 1, startSess: 0, courses: {} }, { g: 4, b: 1, n: 1, name: '최유나', startQ: 1, startSess: 0, courses: {} }];
    w.E = [en('김민준', 3, 1, 5), en('최유나', 4, 1, 1), en('김민준', 6, 2, 2, '미술')];
    w.renderF();
    const html = w.el('tbFree').innerHTML;
    assert.deepEqual(w.renderedNames('tbFree').sort(), ['김민준', '최유나']);
    const row = nm => html.split('<tr>').find(r => r.includes(`>${nm}</span>`));
    assert.ok(has(row('김민준')));
    assert.ok(!has(row('최유나')));
});

test('[동명이인] 학생 콘솔 제목에도 붙고, 콘솔을 엑셀로 저장할 때 파일 이름에는 들어가지 않는다', () => {
    const w = freshUi({}, ['app-ui-settle.js']);
    w.renderConsole = () => {}; w.getStuAdjustInfoChips = () => ''; w.mdlConsole = { show() {} }; w.gQ = 1;
    w.E = [en('김민준', 3, 1, 5), en('김민준', 6, 2, 2, '미술')];
    w.openStuConsole(w.uid(3, 1, 5, '김민준'));
    const title = w.el('consoleTitle').innerHTML;
    assert.ok(has(title));
    assert.match(title, /^김민준 <span class="badge[^"]*xl-skip/);
});

test('[동명이인] 홈 작업 현황: 학생 이름이 나오는 확인 항목에도 같은 뱃지', () => {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-home.js']);
    w.save = () => {}; w.logActivity = () => {};
    w.C = { '바둑': { 4: { t: 120000, b: 0, m: 0, mh: '4,4,4', instTot: 120000, mgmtTot: 0 } } };
    w.E = [{ ...en('김민준', 3, 1, 5, '미배정(누락)'), q: 4 }, { ...en('이서연', 4, 1, 1, '미배정(누락)'), q: 4 }, { ...en('김민준', 6, 2, 2), q: 1 }];
    w.gQ = 4; w.commitState(() => {});
    const a = w.homeStepStatus(4).find(s => s.step === 2).acts.find(x => x.key === 'assign');
    const tags = Array.from(a.items, it => `${it.name}: ${Array.from(it.tags, t => t.t).join(' · ')}`);
    assert.deepEqual(tags, ['3-1-5 김민준: 동 · 미배정', '4-1-1 이서연: 미배정'], '다른 분기에 있는 동명이인도 장부 전체 기준으로 잡는다');
});
