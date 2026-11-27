/* ==========================================================================
   수강생 명단의 강좌명 검사 (2026-11-27)

   · 그 분기에 운영하지 않는 강좌(1스텝에 그 분기 설정이 없거나 폐강)는 업로드·개별 등록에서 막는다.
     예전에는 통과해서 원가·지원·자부담이 모두 0원인 줄이 조용히 생겼다(요금 정보가 없으므로).
   · 강좌명이 안 맞아 건너뛴 줄에는 비슷한 강좌명을 제안한다(고쳐 넣지는 않는다).
   · 양식은 [적용분기] 운영 강좌 기준: 통합 양식 끝에 [강좌목록] 시트, 강좌별 양식은 그 분기 강좌 시트만.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { freshUi, exportFile } = require('./harness');
const XLSXNode = require(path.join(__dirname, '..', 'vendor/xlsx/xlsx.full.min.js'));

function world() {
    const w = freshUi({}, ['app-ui-export.js', 'app-db.js']);
    const cfg = { t: 60000, b: 0, m: 0, mh: '4,4,4' };
    w.C = {
        '로봇과학(A)': { 4: { ...cfg } }, '로봇과학(B)': { 4: { ...cfg } },
        '바둑': { 4: { ...cfg } }, '컴퓨터활용': { 4: { ...cfg } },
        '축구': { 3: { ...cfg } },                                   // 3분기만 운영
        '미술': { 3: { ...cfg }, 4: { ...cfg, isActive: false } },   // 4분기 폐강
    };
    w.E = [];
    w.showAlert = () => {};
    return w;
}

async function upload(w, rows, q = 4) {
    const wb = XLSXNode.utils.book_new();
    XLSXNode.utils.book_append_sheet(wb, XLSXNode.utils.json_to_sheet(rows), '통합');
    const buf = XLSXNode.write(wb, { type: 'buffer', bookType: 'xlsx' });
    w.XLSX = XLSXNode;
    w.$('fileEnroll').files = [{ name: 'x.xlsx' }];
    w.$('exEnQ').value = String(q);
    w.readFileAsArrayBuffer = async () => buf;
    w.mdlUpload = null;
    await w.upEnroll();
    return w.rcState && w.rcState.report;
}

test('[강좌명] 운영 여부: 1스텝에 그 분기 설정이 있고 폐강이 아니어야 한다', () => {
    const w = world();
    assert.equal(w.isCourseOpen('바둑', 4), true);
    assert.equal(w.isCourseOpen('축구', 4), false, '그 분기 설정 없음');
    assert.equal(w.isCourseOpen('미술', 4), false, '폐강');
    assert.equal(w.isCourseOpen('미술', 3), true);
    assert.equal(w.isCourseOpen('없는강좌', 4), false);
});

test('[강좌명] 비슷한 강좌명 제안: 띄어쓰기·반 표시·포함·글자 차이, 운영 강좌만', () => {
    const w = world();
    const s = (x, q = 4) => [...w.suggestCourses(x, q)];
    assert.deepEqual(s('로봇 과학'), ['로봇과학(A)', '로봇과학(B)'], '반 표시를 뗀 이름이 같다');
    assert.deepEqual(s('로봇과학(a)'), ['로봇과학(A)', '로봇과학(B)'], '대소문자 무시, 같은 이름이 먼저');
    assert.deepEqual(s('바듁'), ['바둑'], '한 글자 차이');
    assert.deepEqual(s('컴퓨터'), ['컴퓨터활용'], '포함');
    assert.deepEqual(s('축구'), [], '그 분기에 운영하지 않는 강좌는 제안하지 않는다');
    assert.deepEqual(s('수영'), []);
    assert.deepEqual(s(''), []);
});

test('[강좌명] 업로드: 운영하지 않는 분기 강좌는 건너뛰고(0원 줄 방지) 운영 분기를 알려 준다, 오타엔 제안', async () => {
    const w = world();
    const rp = await upload(w, [
        { '강좌명': '바둑', '학년': 3, '반': 1, '번호': 1, '이름': '정상' },
        { '강좌명': '축구', '학년': 3, '반': 1, '번호': 2, '이름': '분기다름' },
        { '강좌명': '미술', '학년': 3, '반': 1, '번호': 3, '이름': '폐강' },
        { '강좌명': '로봇 과학', '학년': 3, '반': 1, '번호': 4, '이름': '오타' },
        { '강좌명': '수영', '학년': 3, '반': 1, '번호': 5, '이름': '없음' },
    ]);
    assert.equal(rp.added, 1);
    assert.deepEqual([...w.E.map(e => e.name)], ['정상'], '0원 줄이 생기지 않는다');
    const by = Object.fromEntries(rp.skipped.map(x => [x.name, `${x.reason} | ${x.hint}`]));
    assert.equal(by['분기다름'], '강좌가 4분기에 운영되지 않음 | 1스텝 운영 분기: 3분기');
    assert.equal(by['폐강'], '강좌가 4분기에 운영되지 않음 | 1스텝 운영 분기: 3분기');
    assert.equal(by['오타'], '강좌명이 1스텝에 없음 | 혹시: 로봇과학(A), 로봇과학(B)');
    assert.equal(by['없음'], '강좌명이 1스텝에 없음 | ');
});

test('[강좌명] 개별 학생 등록: 등록 분기에 운영하지 않는 강좌면 막는다', () => {
    const w = world();
    let msg = ''; w.showAlert = m => { msg = m; };
    const fill = (c, q) => { w.$('e_c').value = c; w.$('e_q').value = String(q); w.$('e_g').value = '3'; w.$('e_b').value = '1'; w.$('e_n').value = '1'; w.$('e_nm').value = '학생'; };
    w.$('e_n').focus = () => {};                                   // 등록 뒤 번호 칸으로 커서 이동(가짜 요소엔 없음)
    fill('축구', 4); w.addEnroll();
    assert.equal(w.E.length, 0); assert.match(msg, /4분기에 운영되지 않습니다/);
    fill('축구', 3); w.addEnroll();
    assert.equal(w.E.length, 1, '운영 분기면 등록된다');
});

test('[명단 양식] 적용분기 운영 강좌 기준: 통합 양식 [강좌목록], 강좌별 양식은 그 분기 시트만', async () => {
    const w = world();
    const uni = await exportFile(w, 'dlSampleUnified', { q: 4, exEnQ: '4' });
    assert.equal(uni.filename, '수강생명단_통합양식_4분기.xlsx');
    const names = uni.wb.worksheets.map(s => s.name);
    assert.deepEqual(names, ['작성안내', '통합업로드양식', '강좌목록']);
    const ws = uni.wb.worksheets[2];
    const listed = []; ws.eachRow((r, i) => { if (i > 1) listed.push(r.getCell(1).value); });
    assert.deepEqual(listed, ['로봇과학(A)', '로봇과학(B)', '바둑', '컴퓨터활용'], '4분기 운영 강좌만(축구·폐강 미술 제외)');

    const sep = await exportFile(w, 'dlSampleSeparate', { q: 4, exEnQ: '4' });
    assert.deepEqual(sep.wb.worksheets.map(s => s.name), ['작성안내', '로봇과학(A)', '로봇과학(B)', '바둑', '컴퓨터활용']);
    const sep3 = await exportFile(w, 'dlSampleSeparate', { q: 3, exEnQ: '3' });
    assert.deepEqual(sep3.wb.worksheets.map(s => s.name), ['작성안내', '미술', '축구']);

    // [강좌목록] 시트는 업로드 때 학생으로 읽히지 않는다(예시 행 홍길동은 '로봇과학'이 없어 건너뜀)
    w.readFileAsArrayBuffer = async () => uni.buffer;
    w.XLSX = XLSXNode; w.$('fileEnroll').files = [{ name: 'x.xlsx' }]; w.$('exEnQ').value = '4'; w.mdlUpload = null;
    await w.upEnroll();
    assert.equal(w.E.length, 0);
    assert.deepEqual([...w.rcState.report.skipped.map(s => s.sheet)], ['통합업로드양식'], '[작성안내]·[강좌목록]은 건너뛴 줄로 세지 않는다');
});
