/* ==========================================================================
   차수별시수 입력 검사 — 어느 입력 경로든 같은 기준 (2026-12-09)

   · 휴강(0시수) 차수는 받는다(휴교 등). 모든 차수가 0이거나 형식이 틀리면(빈 칸·글자) 받지 않는다.
   · [결함] 1스텝 [개별 등록](addDeptMaster)만 검사하지 않아 "4,a,4"·"0,0,0"도 그대로 저장됐다.
   · 예전(2026-07-11~)에는 0을 오타로 보고 막았는데, 엔진은 2026-09-17부터 휴강 차수를 계산하고 헌법 제5조 6항도
     휴강을 포함한 순번을 정했다. 화면 쪽 순번은 test/rest-session.test.js가 본다.
   [검사] 네 입력 경로(개별 등록·부서 마스터 수정·강좌 요금표 수정·부서 엑셀 업로드)를 앱의 진짜 함수로 부른다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { freshUi } = require('./harness');
const XLSXNode = require(path.join(__dirname, '..', 'vendor/xlsx/xlsx.full.min.js'));

function world() {
    const w = freshUi({}, ['app-ui-export.js']);
    w.XLSX = XLSXNode;
    w.alerts = [];
    w.showAlert = m => w.alerts.push(String(m));
    w.showConfirm = async () => true;
    w.confirmAccTypeBeforeFirstDept = async () => true;
    w.mdlCourseUpload = { show() {}, hide() {} };
    w.el('c_cnt').value = '1'; w.el('c_unit').value = '1';
    w.el('c_mh').focus = () => {};                 // 하네스의 가짜 입력칸에는 focus가 없다
    return w;
}
async function addDept(w, mh) {
    const inputs = { c_dept: '바둑', c_inst_m: '40000', c_mgmt_m: '0', c_b: '0', c_mh: mh };
    w.val = id => (inputs[id] != null ? inputs[id] : '');
    await w.addDeptMaster();
}
const el = value => ({ value, classList: { add() {}, remove() {} }, dataset: {} });

for (const bad of ['0,0,0', '0', '4,,4', '4,a,4', '-4,4']) {
    test(`[차수별시수] [개별 등록]은 "${bad}"를 받지 않고 이유를 알린다`, async () => {
        const w = world();
        await addDept(w, bad);
        assert.equal(w.M['바둑'], undefined, '부서가 만들어지면 안 된다');
        assert.match(w.alerts.join('\n'), /휴강한 차수는 0으로/);
    });
}

test('[차수별시수] [개별 등록]은 바른 값을 띄어쓰기를 지워 저장한다', async () => {
    const w = world();
    await addDept(w, ' 4, 4 ,3 ');
    assert.equal(w.M['바둑'][1].mh, '4,4,3');
    assert.equal(w.C['바둑'][1].mh, '4,4,3');
});

test('[차수별시수] 휴강(0시수) 차수는 받고, 수강료는 수업 있는 시수만큼 — 미리보기에 휴강 표시', async () => {
    const w = world();
    await addDept(w, '4,0,3');
    assert.equal(w.M['바둑'][1].mh, '4,0,3');
    assert.equal(w.C['바둑'][1].t, 70000, '월 40,000원 ÷ 4시수 × 7시수');
    assert.equal(w.mhPreviewText('4,0,3'), '→ 3차수 · 총 7시수 · 2차 휴강');
    assert.equal(w.mhPreviewText('4,4,4'), '→ 3차수 · 총 12시수');
});

test('[차수별시수] 부서 마스터·강좌 요금표 수정: 휴강은 받고, 모든 차수 0은 받지 않는다', async () => {
    const w = world();
    await addDept(w, '4,4,4');
    w.gQ = 1;
    await w.updateM('바둑', 'mh', el('0,0,0'));
    assert.equal(w.M['바둑'][1].mh, '4,4,4');
    w.updateC('바둑', 'mh', el('0,0,0'));
    assert.equal(w.C['바둑'][1].mh, '4,4,4');
    assert.equal(w.alerts.filter(a => /휴강한 차수는 0으로/.test(a)).length, 2);
    await w.updateM('바둑', 'mh', el('4,0,4'));
    assert.equal(w.M['바둑'][1].mh, '4,0,4');
});

test('[차수별시수] 부서 엑셀 업로드: 형식이 틀린 부서가 있으면 반영하지 않고, 휴강은 받는다', async () => {
    const up = async rows => {
        const w = world();
        const wb = XLSXNode.utils.book_new();
        XLSXNode.utils.book_append_sheet(wb, XLSXNode.utils.json_to_sheet(rows), '부서');
        const buf = XLSXNode.write(wb, { type: 'buffer', bookType: 'xlsx' });
        w.$('fileCourse').files = [{ name: 'x.xlsx' }];
        w.readFileAsArrayBuffer = async () => buf;
        await w.upCourse();
        return w;
    };
    const row = mh => ({ '부서명': '바둑', '강좌수': 1, '월 강사료': 40000, '월 수용비': 0, '주간단위': 1, '차수별시수': mh });
    const bad = await up([row('4,,3')]);
    assert.equal(bad.M['바둑'], undefined);
    assert.match(bad.alerts.join('\n'), /바둑 \(입력값: "4,,3"\)/);
    assert.match(bad.alerts.join('\n'), /휴강한 차수는 0으로/);
    const ok = await up([row('4,0,3')]);
    assert.equal(ok.M['바둑'][1].mh, '4,0,3');
});
