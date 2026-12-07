/* ==========================================================================
   업로드는 장부의 기존 내용이 바뀌거나 지워질 때만 묻는다 (2026-12-07)

   [예전] 부서·명단 업로드는 파일을 읽자마자 늘 [추가(병합)]·[덮어쓰기]를 물었다.
          두 방식의 차이는 '파일에 없는 기존 부서·수강을 지우느냐'뿐이라, 빈 장부에서도 의미 없이 물었다.
   [지금] 반영 결과를 미리 셈해서
          · 명단: 파일에 없는(그리고 환불·조정 기록이 없는) 기존 수강이 있을 때만, 그 학생들을 보여 주며 뺄지 묻는다.
          · 부서: 기존 부서의 값이 바뀌거나 파일에 없는 기존 부서가 있을 때만 묻는다.
          그 밖에는 바로 반영한다(되돌리기 가능).
   [불변식] [빼고 반영]은 '파일에 없는 기존 수강'만 뺀다 — 파일에 있는 기존 수강은 [추가]와 똑같이 그대로 둔다
           (예전 [덮어쓰기]는 지웠다가 다시 만들어 비고·개별공제가 지워졌다).

   ⚠ 진짜 엑셀 파일을 만들어 앱의 진짜 upEnroll·upCourse에 넣는다. 확인 창은 show()가 불렸는지만 본다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { freshUi } = require('./harness');
const XLSXNode = require(path.join(__dirname, '..', 'vendor/xlsx/xlsx.full.min.js'));

const xlsx = rows => {
    const wb = XLSXNode.utils.book_new();
    XLSXNode.utils.book_append_sheet(wb, XLSXNode.utils.json_to_sheet(rows), '통합');
    return XLSXNode.write(wb, { type: 'buffer', bookType: 'xlsx' });
};
const modal = () => ({ shown: 0, show() { this.shown++; }, hide() {} });

function world() {
    const w = freshUi({}, ['app-ui-export.js']);
    w.XLSX = XLSXNode;
    w.showAlert = () => {};
    w.confirmAccTypeBeforeFirstDept = async () => true;
    w.mdlUpload = modal(); w.mdlCourseUpload = modal();
    return w;
}
const withCourses = w => {
    const cfg = { t: 60000, b: 0, m: 0, mh: '4,4,4' };
    w.C = { '가강좌': { 1: { ...cfg } }, '나강좌': { 1: { ...cfg } } };
    return w;
};
const stu = (name, n, course = '가강좌') => ({ '강좌명': course, '학년': 3, '반': 1, '번호': n, '이름': name });
async function upEnroll(w, rows) {
    const buf = xlsx(rows);
    w.$('fileEnroll').files = [{ name: 'x.xlsx' }]; w.$('exEnQ').value = '1';
    w.readFileAsArrayBuffer = async () => buf;
    await w.upEnroll();
}
async function upCourse(w, rows) {
    const buf = xlsx(rows);
    w.$('fileCourse').files = [{ name: 'x.xlsx' }];
    w.readFileAsArrayBuffer = async () => buf;
    await w.upCourse();
}
const names = w => w.E.map(e => `${e.name}/${e.course}`).sort();

// ── 수강생 명단 ─────────────────────────────────────────────

test('[명단] 빈 장부에 올리면 묻지 않고 바로 반영한다', async () => {
    const w = withCourses(world());
    await upEnroll(w, [stu('갑', 1), stu('을', 2), stu('병', 3, '나강좌')]);
    assert.equal(w.mdlUpload.shown, 0, '빈 장부인데 추가/덮어쓰기를 물었다');
    assert.deepEqual(names(w), ['갑/가강좌', '병/나강좌', '을/가강좌']);
});

test('[명단] 같은 명단을 다시 올리거나 새 학생만 늘면 묻지 않는다', async () => {
    const w = withCourses(world());
    await upEnroll(w, [stu('갑', 1), stu('을', 2)]);
    await upEnroll(w, [stu('갑', 1), stu('을', 2), stu('정', 4)]);
    assert.equal(w.mdlUpload.shown, 0);
    assert.deepEqual(names(w), ['갑/가강좌', '을/가강좌', '정/가강좌']);
});

test('[명단] 파일에 없는 기존 수강이 있으면 그 학생을 보여 주며 묻는다', async () => {
    const w = withCourses(world());
    await upEnroll(w, [stu('갑', 1), stu('을', 2)]);
    await upEnroll(w, [stu('갑', 1)]);
    assert.equal(w.mdlUpload.shown, 1, '을이 빠지는데 묻지 않았다');
    assert.match(w.$('mdlEnrollUploadBody').innerHTML, /을\(가강좌\)/);
    assert.equal(w.E.length, 2, '고르기 전에는 장부가 바뀌지 않는다');
});

test('[명단] [그대로 남기고 반영]은 아무도 빼지 않는다', async () => {
    const w = withCourses(world());
    await upEnroll(w, [stu('갑', 1), stu('을', 2)]);
    await upEnroll(w, [stu('갑', 1), stu('무', 5)]);
    w.execEnrollUpload('APPEND');
    assert.deepEqual(names(w), ['갑/가강좌', '무/가강좌', '을/가강좌']);
});

test('[명단] [빼고 반영]은 파일에 없는 수강만 빼고, 환불·조정 기록이 있으면 남긴다', async () => {
    const w = withCourses(world());
    await upEnroll(w, [stu('갑', 1), stu('을', 2), stu('병', 3), stu('정', 4, '나강좌')]);
    const by = nm => w.E.find(e => e.name === nm);
    by('병').refunds.push({ ty: 'BEFORE', idx: 0, ah: 0 });   // 기록 있음 → 남김
    by('갑').mm = '형제 할인 대상'; by('갑').overrideCho3 = 'B,T';  // 파일에 있는 학생의 비고·개별공제
    await upEnroll(w, [stu('갑', 1)]);                          // 가강좌만 올림: 을·병이 파일에 없음
    assert.equal(w.mdlUpload.shown, 1);
    assert.match(w.$('mdlEnrollUploadBody').innerHTML, /환불·조정 기록이 있는 1건/);
    w.execEnrollUpload('DROP_MISSING');
    assert.deepEqual(names(w), ['갑/가강좌', '병/가강좌', '정/나강좌'], '을만 빠지고, 기록 있는 병과 파일에 없는 강좌(나강좌)의 정은 남는다');
    assert.equal(by('갑').mm, '형제 할인 대상', '파일에 있는 학생의 비고가 지워졌다');
    assert.equal(by('갑').overrideCho3, 'B,T', '파일에 있는 학생의 개별공제가 지워졌다');
    assert.equal(w.rcState.report.removed, 1);
});

test('[명단] 파일에 없는 수강이 모두 기록이 있어 뺄 게 없으면 묻지 않는다', async () => {
    const w = withCourses(world());
    await upEnroll(w, [stu('갑', 1), stu('을', 2)]);
    w.E.find(e => e.name === '을').adjusts.push({ title: '할인', amtT: -1000, amtB: 0 });
    await upEnroll(w, [stu('갑', 1)]);
    assert.equal(w.mdlUpload.shown, 0);
    assert.equal(w.E.length, 2);
});

test('[명단] [취소]하면 장부가 그대로다', async () => {
    const w = withCourses(world());
    await upEnroll(w, [stu('갑', 1), stu('을', 2)]);
    await upEnroll(w, [stu('무', 5)]);
    w.cancelEnrollUpload();
    assert.deepEqual(names(w), ['갑/가강좌', '을/가강좌']);
    assert.deepEqual([...w.pendingEnrollData], []);
});

// ── 부서 ─────────────────────────────────────────────

const dept = (name, inst = 120000) => ({ '부서명': name, '강좌수': 1, '월 강사료': inst, '월 수용비': 0, '분기 기초 교재비': 0, '주간단위': 1, '차수별시수': '4,4,4' });

test('[부서] 빈 장부에 올리면 묻지 않고 바로 반영한다', async () => {
    const w = world();
    await upCourse(w, [dept('미술'), dept('코딩')]);
    assert.equal(w.mdlCourseUpload.shown, 0, '빈 장부인데 추가/덮어쓰기를 물었다');
    assert.deepEqual(Object.keys(w.M).sort(), ['미술', '코딩']);
});

test('[부서] 같은 파일을 다시 올리거나 새 부서만 늘면 묻지 않는다', async () => {
    const w = world();
    await upCourse(w, [dept('미술')]);
    await upCourse(w, [dept('미술'), dept('코딩')]);
    assert.equal(w.mdlCourseUpload.shown, 0);
    assert.deepEqual(Object.keys(w.M).sort(), ['미술', '코딩']);
});

test('[부서] 기존 부서의 값이 바뀌면 바뀌는 항목을 보여 주며 묻는다', async () => {
    const w = world();
    await upCourse(w, [dept('미술')]);
    await upCourse(w, [dept('미술', 150000)]);
    assert.equal(w.mdlCourseUpload.shown, 1);
    assert.match(w.$('mdlCourseUploadBody').innerHTML, /미술\(월 강사료\)/);
    assert.equal(w.M['미술'][1].inst_m, 120000, '고르기 전에는 장부가 바뀌지 않는다');
    w.execCourseUpload('APPEND');
    assert.equal(w.M['미술'][3].inst_m, 150000);
});

test('[부서] 파일에 없는 기존 부서가 있으면 묻고, [지우고 반영]은 지금처럼 수강생을 미배정으로 옮긴다', async () => {
    const w = world();
    await upCourse(w, [dept('미술'), dept('코딩')]);
    w.E = [{ q: 1, g: 3, b: 1, n: 1, name: '갑', course: '코딩', refunds: [], adjusts: [] }];
    await upCourse(w, [dept('미술')]);
    assert.equal(w.mdlCourseUpload.shown, 1);
    assert.match(w.$('mdlCourseUploadBody').innerHTML, /코딩\(수강 1건\)/);
    w.execCourseUpload('OVERWRITE');
    assert.deepEqual(Object.keys(w.M), ['미술']);
    assert.equal(w.E[0].course, '미배정(누락)');
});

test('[부서] [그대로 남기고 반영]은 파일에 없는 부서를 지우지 않는다', async () => {
    const w = world();
    await upCourse(w, [dept('미술'), dept('코딩')]);
    await upCourse(w, [dept('미술')]);
    w.execCourseUpload('APPEND');
    assert.deepEqual(Object.keys(w.M).sort(), ['미술', '코딩']);
});
