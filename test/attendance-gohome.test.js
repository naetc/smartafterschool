/* ==========================================================================
   귀가방법은 강좌별 (2026-12-01, 사용자 결정) — 같은 학생이라도 강좌(요일·시간)마다 하원 방법이 다를 수 있다.

   지켜야 할 성질
     G1 스마트 출석부: 강좌 시트마다 그 강좌에 저장된 귀가방법이 찍힌다.
        비어 있으면 같은 강좌의 다른 분기 값, 그것도 없으면 빈칸 — 다른 강좌의 값은 빌려 오지 않는다.
     G2 수강현황 종합 명단도 줄(수강 등록)마다 같은 규칙. 연락처는 학생 단위 그대로.
     G3 명단 확인 저장: 귀가방법은 고친 강좌에만, 연락처는 그 분기 모든 강좌에.
     G4 출석부 화면 뱃지는 귀가방법이 빈 수강을 강좌별로 센다.
   ⚠ 출석부는 앱의 parseTemplatePreview → generateAllAttendanceBooks를 그대로 실행해 진짜 파일을 연다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi, exportBook, exportFile, ensureExcelJs } = require('./harness');

const FEE = { t: 60000, b: 0, m: 0, mh: '4,4,4' };
function world() {
    const w = freshUi({}, ['app-ui-export.js']);
    w.C = { '로봇과학(A)': { 3: { ...FEE }, 4: { ...FEE } }, '영어(A)': { 4: { ...FEE } }, '미술(A)': { 4: { ...FEE } } };
    const stu = { g: 3, b: 1, n: 1, name: '학생', refunds: [], adjusts: [] };
    w.E = [
        { ...stu, q: 4, course: '로봇과학(A)', phone: '010-1111-2222', goHome: '도보' },
        { ...stu, q: 4, course: '영어(A)', goHome: '학원차량' },
        { ...stu, q: 4, course: '미술(A)' },                               // 비어 있음 → 빈칸(다른 강좌 값 X)
        { ...stu, q: 3, course: '로봇과학(A)', goHome: '부모님' },          // 3분기 로봇: 4분기 로봇에 값이 있으니 안 씀
        { g: 3, b: 1, n: 2, name: '둘째', refunds: [], adjusts: [], q: 4, course: '로봇과학(A)' },
        { g: 3, b: 1, n: 2, name: '둘째', refunds: [], adjusts: [], q: 3, course: '로봇과학(A)', goHome: '돌봄교실' },   // 같은 강좌 지난 분기 값
    ];
    w.recomputeAll();
    return w;
}

async function attendanceBook(w, q) {
    const XL = ensureExcelJs(w);
    const tpl = new XL.Workbook();
    const ws = tpl.addWorksheet('양식');
    ws.getCell('A1').value = '출석부';
    ws.getCell('A3').value = '[이름]'; ws.getCell('B3').value = '[귀가방법]'; ws.getCell('C3').value = '[연락처]';
    ws.getCell('A6').value = '담당 확인';
    const buf = await tpl.xlsx.writeBuffer();
    const el = () => ({ classList: { add() {}, remove() {} }, style: {}, innerHTML: '', textContent: '', appendChild() {}, querySelectorAll: () => [] });
    w.document.getElementById = () => el();
    w.ExcelJS = XL;
    w.showConfirm = async () => true;
    await w.parseTemplatePreview({ files: [{ name: 't.xlsx', arrayBuffer: async () => buf }] });
    const file = await exportFile(w, 'generateAllAttendanceBooks', { q });
    assert.ok(file, '출석부 파일이 만들어지지 않았다');
    const out = {};
    file.wb.worksheets.forEach(sh => {
        for (let r = 1; r <= sh.rowCount; r++) {
            const nm = sh.getCell(r, 1).value;
            if (nm === '학생' || nm === '둘째') out[`${sh.name}|${nm}`] = [String(sh.getCell(r, 2).value || ''), String(sh.getCell(r, 3).value || '')];
        }
    });
    return out;
}

test('[G1] 스마트 출석부: 강좌마다 그 강좌의 귀가방법, 빈 강좌는 같은 강좌 지난 분기 값 또는 빈칸', async () => {
    const w = world();
    const b = await attendanceBook(w, 4);
    const of = (course, nm) => { const k = Object.keys(b).find(x => x.includes(course.replace(/\(A\)/, '')) && x.endsWith('|' + nm)); assert.ok(k, `${course} ${nm} 줄이 없다: ${Object.keys(b)}`); return b[k]; };
    assert.equal(of('로봇과학(A)', '학생')[0], '도보');
    assert.equal(of('영어(A)', '학생')[0], '학원차량', '영어 출석부에 다른 강좌 귀가방법이 찍혔다');
    assert.equal(of('미술(A)', '학생')[0], '', '값 없는 강좌가 다른 강좌 귀가방법을 빌려 왔다');
    assert.equal(of('로봇과학(A)', '둘째')[0], '돌봄교실', '같은 강좌 지난 분기 값을 쓰지 않았다');
    assert.equal(of('미술(A)', '학생')[1], '010-1111-2222', '연락처는 학생 단위로 모든 강좌에');
});

test('[G2] 수강현황 종합 명단: 줄마다 그 강좌의 귀가방법, 연락처는 학생 단위', () => {
    const w = world();
    const list = exportBook(w, 'exEnrollReport', { q: 4 }).sheets[2].rows.filter(r => r['이름'] === '학생');
    const by = c => list.find(r => r['강좌명'] === c);
    assert.equal(by('로봇과학(A)')['귀가방법'], '도보');
    assert.equal(by('영어(A)')['귀가방법'], '학원차량');
    assert.equal(by('미술(A)')['귀가방법'], null);
    assert.ok(list.every(r => r['연락처'] === '010-1111-2222'));
});

test('[G3] 명단 확인 저장: 귀가방법은 그 강좌에만, 연락처는 모든 강좌에', () => {
    const w = world();
    const id = w.uid(3, 1, 1, '학생');
    w.applyRosterEdits(4, [{ uid: id, phone: '010-9999-0000', goHomeByCourse: { '미술(A)': '태권도 차량' } }]);
    const q4 = c => w.E.find(e => e.q === 4 && e.name === '학생' && e.course === c);
    assert.equal(q4('미술(A)').goHome, '태권도 차량');
    assert.equal(q4('영어(A)').goHome, '학원차량', '고치지 않은 강좌의 귀가방법이 바뀌었다');
    assert.equal(q4('로봇과학(A)').goHome, '도보');
    assert.ok(['로봇과학(A)', '영어(A)', '미술(A)'].every(c => q4(c).phone === '010-9999-0000'), '연락처는 모든 강좌에');
    w.applyRosterEdits(4, [{ uid: id, goHomeByCourse: { '영어(A)': '' } }]);
    assert.ok(!('goHome' in q4('영어(A)')), '빈 값이면 그 강좌 칸만 지운다');
    assert.equal(q4('로봇과학(A)').goHome, '도보');
});

test('[G4] 출석부 화면 뱃지: 귀가방법이 빈 수강을 강좌별로 센다', () => {
    const w = world();
    const el = { textContent: '', title: '', className: '' };
    w.$ = id => (id === 'attContactStatus' ? el : null);
    w.gQ = 4; w.renderAttContactStatus();
    assert.match(el.textContent, /귀가방법 빈 수강 1건/);   // 학생의 미술만(둘째 로봇은 지난 분기 값으로 채워짐)
    assert.match(el.title, /미술\(A\) 1명/);
    // 명단 확인의 강좌 목록도 그 강좌 값 기준(이번 분기에 저장된 값)
    const st = [...w.rosterCourseStats(4)].map(c => [c.course, c.n, c.missing].join()).join(' / ');
    assert.equal(st, '로봇과학(A),2,1 / 미술(A),1,1 / 영어(A),1,0');
});
