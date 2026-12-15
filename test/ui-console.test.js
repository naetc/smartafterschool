/* ==========================================================================
   학생 통합 콘솔 — 화면에 남아야 할 사용자 설정 (2026-11-25)

   [결함 1] 콘솔에서 ▲▼로 강좌 차감 순서(e.seq)를 바꾸고 콘솔을 다시 열면 원래 순서로 보였다.
            순서는 저장돼 있었고 엔진·4스텝도 seq를 따랐는데, 콘솔만 장부(E) 순서로 그렸다.
   [불변식] 콘솔을 열 때 강좌 목록 순서 = 엔진의 차감 순서(seq → 강좌명)
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

function consoleUi() {
    const w = freshUi({}, ['app-ui-settle.js']);
    w.renderConsole = () => {};           // 화면 그리기는 브라우저에서 확인한다
    w.getStuAdjustInfoChips = () => '';
    w.mdlConsole = { show() {} };
    w.gQ = 1;
    return w;
}
const enroll = (course, extra = {}) => ({ g: 3, b: 1, n: 7, name: '학생', q: 1, course, refunds: [], adjusts: [], ...extra });

test('[콘솔] 차감 순서를 바꾼 뒤 다시 열면 바꾼 순서로 보인다', () => {
    const w = consoleUi();
    // 장부에는 가나다 순으로 들어가 있지만, 사용자가 바둑을 맨 위로 올려 둔 상태
    w.E = [enroll('로봇과학', { seq: 1 }), enroll('바둑교실', { seq: 0 }), enroll('창의미술', { seq: 2 })];
    const uid = w.uid(3, 1, 7, '학생');
    w.openStuConsole(uid);
    assert.deepEqual(w.cEnrolls.map(i => w.E[i].course), ['바둑교실', '로봇과학', '창의미술']);
    assert.equal(w.E[w.cActiveEIdx].course, '바둑교실', '처음 선택되는 강좌도 맨 위 강좌여야 한다');
});

test('[콘솔] ▲ 버튼으로 바꾼 순서가 콘솔을 닫았다 다시 열어도 유지된다', () => {
    const w = consoleUi();
    w.commitState = fn => fn();          // 저장 경로는 다른 테스트가 지킨다. 여기서는 순서 결과만 본다
    w.isQuarterLocked = () => false;
    w.E = [enroll('로봇과학'), enroll('바둑교실'), enroll('창의미술')];
    const uid = w.uid(3, 1, 7, '학생');
    w.openStuConsole(uid);
    w.moveCourseSeq(2, -1);              // 창의미술 ▲
    w.moveCourseSeq(2, -1);              // 창의미술 ▲ → 맨 위
    const shown = w.cEnrolls.map(i => w.E[i].course);
    w.openStuConsole(uid);               // 다시 열기
    assert.deepEqual(w.cEnrolls.map(i => w.E[i].course), shown);
    assert.equal(shown[0], '창의미술');
});

/* [결함 2] 개별공제(강좌별 예외설정)를 저장하고 콘솔을 다시 열면 기본값으로 보였다 — 콘솔이 늘 첫 강좌를 선택해서.
   [불변식] 다시 열면 마지막으로 보던 강좌가 선택된다.
   2026-12-15: 개별공제는 새로 걸지 않는다(사용자 결정 A안). 마지막 강좌 기억은 조정·환불 입력에도 그대로 쓰여 남긴다. */
test('[콘솔] 두 번째 강좌를 고르고 다시 열면 그 강좌가 선택된다', () => {
    const w = consoleUi();
    w.E = [enroll('로봇과학'), enroll('바둑교실')];
    const uid = w.uid(3, 1, 7, '학생');
    w.openStuConsole(uid);
    w.setConsoleActive(1);                       // 바둑교실 선택
    w.openStuConsole(uid);                       // 다시 열기
    assert.equal(w.E[w.cActiveEIdx].course, '바둑교실', '다시 열면 마지막으로 보던 강좌가 선택돼야 한다');
});

test('[콘솔] 개별공제는 새로 걸 수 없다(저장 함수 없음) — 2026-12-15', () => {
    const w = consoleUi();
    assert.equal(typeof w.saveConsoleRule, 'undefined');
});

/* [2026-12-15] 학생·강좌 창은 연 스텝의 일만 한다: 2스텝 = 요금 조정, 4스텝 = 환불, 그 밖(1·3·5·6스텝) = 보기만.
   [불변식] 보기 전용에서는 강좌 창이 조회전용으로 열려 조정·환불 입력이 없다. */
const stepWorld = active => {
    const w = consoleUi();
    const orig = w.document.getElementById;
    w.document.getElementById = id => {
        const x = orig(id);
        if (/^step\d$/.test(id)) x.classList = { add() {}, remove() {}, toggle() {}, contains: c => c === 'active' && id === active };
        return x;
    };
    return w;
};
test('[창] 연 스텝에 따라 하는 일이 정해진다: 2스텝 조정, 4스텝 환불, 그 밖 보기만', () => {
    assert.deepEqual(['step1', 'step2', 'step3', 'step4', 'step5', 'step6'].map(s => stepWorld(s).consoleWork()),
        ['VIEW', 'ADJ', 'VIEW', 'REF', 'VIEW', 'VIEW']);
});
test('[창] 보기 전용 스텝에서 강좌 창을 열면 조회전용이고, 2·4스텝에서는 그 일의 탭만', () => {
    const open = step => {
        const w = stepWorld(step);
        w.mdlCrsSummary = { show() {} }; w.renderCourseModalBody = () => {};
        w.isFullyLocked = () => false; w.isQuarterLocked = () => false;
        w.C = { '바둑': { 1: { t: 1, b: 0, m: 0, mh: '4' } } };
        w.openCourseSummary('바둑', 1);
        return [w.curCrsMode, w.curBulkTab, w.$('bulkActionWrap').style.display];
    };
    assert.deepEqual(open('step3'), ['REPORT', 'VIEW', 'none']);
    assert.deepEqual(open('step2'), ['EDIT', 'ADJ', 'block']);
    assert.deepEqual(open('step4'), ['EDIT', 'REF', 'block']);
});
