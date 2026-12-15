/* ==========================================================================
   3스텝 표에서 바로 고치기 (2026-12-15) — 예전 '전입생 통합 콘솔'을 대신함

   · 연간 지원금을 누르면 여는 [지원금액 변경] 창: 저장할 때만 장부가 바뀐다. 저장 값은 예전 콘솔과 같은 칸
     (자유 = F.transFreeAmt, 초3 = 그 학생 모든 등록의 E.transCho3Amt). 기본 지원금과 같으면 값을 지운다.
   · 계층(f.layer): 금액 계산에 쓰지 않는 기록용. [불변식] 계층을 어떻게 바꿔도 엔진 결과(Hs)는 1원도 안 바뀐다.
   · 계층이 육아기인데 지원 사유가 정해지지 않으면 '확인 필요'로 알린다(금액이 '일반'으로 계산되고 있으므로).
   · 명단 업로드의 선택 열 '계층': 이미 있는 학생도 계층만 채운다. 이름이 다르면 비우고 줄 번호·비슷한 이름을 알린다.
   · 6스텝 교육청 제출: 학생별 시트의 계층 칸 = 고른 계층에 1, 정산 시트의 계층별 학생 수 합 = 명단 인원.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert0 = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { freshUi } = require('./harness');
// vm 샌드박스의 배열·객체는 다른 realm이라 deepEqual 전에 JSON으로 옮긴다.
const assert = { ...assert0, deepEqual: (a, b, m) => assert0.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m) };

// 한 달 100,000원(분기 300,000원) 강좌 두 분기. 자유 학생 셋, 초3 학생 하나(두 분기 등록).
function world() {
    const w = freshUi({}, ['app-ui-export.js']);
    const cfg = { cnt: 1, inst_m: 100000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' };
    w.M = { '바둑': { 1: { ...cfg }, 2: { ...cfg } } };
    w.regenerateC();
    const en = (g, n, name, qs) => qs.map(q => ({ q, g, b: 1, n, name, course: '바둑', refunds: [], adjusts: [] }));
    w.E = [...en(1, 1, '가자유', [1, 2]), ...en(1, 2, '나자유', [1]), ...en(1, 3, '다자유', [2]), ...en(3, 4, '라초삼', [1, 2])];
    w.F = [
        { g: 1, b: 1, n: 1, name: '가자유', startQ: 1, startSess: 0, courses: {} },
        { g: 1, b: 1, n: 2, name: '나자유', startQ: 1, startSess: 0, courses: {} },
        { g: 1, b: 1, n: 3, name: '다자유', startQ: 1, startSess: 0, courses: {} },
    ];
    w.showAlert = m => { w.alerts.push(String(m)); return Promise.resolve(); };
    w.showToast = () => {}; w.alerts = [];
    w.commitState(() => {});
    return w;
}
const id = (w, name) => { const f = w.F.find(x => x.name === name) || w.E.find(x => x.name === name); return w.uid(f.g, f.b, f.n, f.name); };
const money = w => JSON.stringify(w.Hs.map(h => [h.id, h.q, h.c, h.sT, h.sB, h.sM, h.tc, h.bc, h.mc, h.tf, h.bf, h.mf, h.finT, h.finB, h.finM]));
const fuse = (w, name) => (w.supportUsage()[id(w, name)] || {}).f || 0;

test('[지원금액 변경] 저장하면 예전 콘솔과 같은 칸에 들어가고, 기본 지원금과 같으면 지운다', () => {
    const w = world();
    const k = id(w, '가자유');
    w.openSupportAmt('f', k);
    assert0.equal(w.el('saInput').value, w.fmt(w.SysSet.freeAnnual), '처음엔 기본 지원금이 들어 있어야 한다');
    w.el('saInput').value = '250,000';
    assert0.equal(w.saveSupportAmt(), true);
    assert0.equal(w.F.find(f => f.name === '가자유').transFreeAmt, 250000);
    w.renderF();
    assert0.match(w.el('tbFree').innerHTML, /250,000 <i[^>]*><\/i><\/button> <span class="badge[^>]*>조정</, '명단에 조정 표시가 없다');
    // 기본값으로 되돌리기 → 저장하면 값이 없어진다
    w.openSupportAmt('f', k); w.resetSupportAmt(); w.saveSupportAmt();
    assert0.equal('transFreeAmt' in w.F.find(f => f.name === '가자유'), false, '기본 지원금과 같은데 값이 남았다');
});

test('[지원금액 변경] 초3은 그 학생의 모든 분기 등록에 같은 값이 들어간다', () => {
    const w = world();
    w.openSupportAmt('c', id(w, '라초삼'));
    w.el('saInput').value = '120000';
    w.saveSupportAmt();
    assert.deepEqual(w.E.filter(e => e.name === '라초삼').map(e => e.transCho3Amt), [120000, 120000]);
    w.renderF();
    assert0.match(w.el('tbCho3').innerHTML, /120,000/);
});

test('[지원금액 변경] 이미 쓴 금액보다 적으면 그 자리에서 알리고, 빈칸은 저장하지 않는다', () => {
    const w = world();
    const used = fuse(w, '가자유');
    assert0.ok(used > 0, '시험 전제: 가자유는 자유수강권을 썼다');
    w.openSupportAmt('f', id(w, '가자유'));
    w.el('saInput').value = String(used - 10000);
    w.supportAmtInput();
    assert0.match(w.el('saWarn').innerHTML, new RegExp(`이미 사용한 금액보다 ${w.fmt(10000)}원 적습니다`));
    w.el('saInput').value = '';
    assert0.equal(w.saveSupportAmt(), false);
    assert0.equal('transFreeAmt' in w.F.find(f => f.name === '가자유'), false, '빈칸인데 저장됐다');
});

test('[지원금액 변경] 마감·동결로 확정된 금액을 넘으면 한 번 더 눌러야 저장된다', () => {
    const w = world();
    w.previewTransferOverrun = () => [{ kind: '자유수강권', used: 300000, cap: 100000, over: 200000 }];
    w.openSupportAmt('f', id(w, '가자유'));
    w.el('saInput').value = '100000';
    assert0.equal(w.saveSupportAmt(), false, '첫 번째 누름에 저장됐다');
    assert0.equal('transFreeAmt' in w.F.find(f => f.name === '가자유'), false);
    assert0.match(w.el('saWarn').innerHTML, /확정된 금액/);
    assert0.equal(w.el('saSave').innerText, '그래도 저장');
    assert0.equal(w.saveSupportAmt(), true);
    assert0.equal(w.F.find(f => f.name === '가자유').transFreeAmt, 100000);
});

test('[계층] 어떤 계층을 골라도 엔진 결과는 1원도 바뀌지 않는다(기록용)', () => {
    const w = world();
    const before = money(w);
    w.FREE_LAYERS.forEach((l, j) => {
        w.F.forEach((f, i) => w.setFreeLayer(i, w.FREE_LAYERS[(i + j) % w.FREE_LAYERS.length]));
        assert0.equal(money(w), before, `계층 "${l}" 조합에서 금액이 바뀌었다`);
    });
    w.F.forEach((f, i) => w.setFreeLayer(i, ''));
    assert0.equal(w.F.some(f => 'layer' in f), false, '미입력으로 돌렸는데 값이 남았다');
    w.setFreeLayer(0, '없는 계층');
    assert0.equal('layer' in w.F[0], false, '목록에 없는 계층이 저장됐다');
});

test('[계층] 육아기인데 지원 기간이 안 정해지면 확인 필요로 알리고, 거르기로 그 학생만 본다', () => {
    const w = world();
    w.setFreeLayer(1, w.FREE_LAYER_CHILDCARE);
    assert0.match(w.alerts.join('\n'), /지원 기간/, '육아기를 고를 때 지원 기간 안내가 없다');
    w.renderF();
    assert0.match(w.el('tbFree').innerHTML, /table-danger[\s\S]*종료 시점 미설정/);
    w.el('selFreeLayer').value = 'ISSUE';
    w.renderF();
    assert.deepEqual(w.renderedNames('tbFree'), ['나자유']);
    // 지원 시점 창에서 육아기로 정하면 확인 필요가 풀린다
    w.F[1].reason = 'CHILDCARE_REDUCED'; w.F[1].endQ = 2; w.F[1].endSess = 2;
    assert0.equal(w.freeLayerIssue(w.F[1]), '');
    // 계층을 안 골랐어도 육아기 사유 학생은 육아기로 센다
    delete w.F[1].layer;
    assert0.equal(w.freeLayerOf(w.F[1]), w.FREE_LAYER_CHILDCARE);
});

test('[거르기] 이름·학적 찾기와 계층 미입력', () => {
    const w = world();
    w.el('txtFreeSearch').value = '나자';
    w.renderF();
    assert.deepEqual(w.renderedNames('tbFree'), ['나자유']);
    w.el('txtFreeSearch').value = '1-1-3';
    w.renderF();
    assert.deepEqual(w.renderedNames('tbFree'), ['다자유']);
    w.el('txtFreeSearch').value = '';
    w.setFreeLayer(0, '한부모가족');
    w.el('selFreeLayer').value = 'NONE';
    w.renderF();
    assert.deepEqual(w.renderedNames('tbFree').sort(), ['나자유', '다자유']);
});

test('[업로드] 계층 열: 이미 있는 학생은 계층만 채우고, 이름이 다르면 비우고 줄 번호·비슷한 이름을 알린다', async () => {
    const w = world();
    w.F[0].startQ = 2;
    w.el('fileFree').files = [{}];
    w.readFileAsArrayBuffer = async () => null;
    w.parseXlsx = () => [
        { 학년: 1, 반: 1, 번호: 1, 이름: '가자유', 시작분기: 1, 시작차수: 1, 계층: '한부모가족' },
        { 학년: 1, 반: 1, 번호: 2, 이름: '나자유', 계층: '수급자' },
        { 학년: 1, 반: 1, 번호: 9, 이름: '마신규', 계층: '법정 차상위' },
    ];
    await w.upFree();
    assert0.equal(w.F[0].layer, '한부모가족');
    assert0.equal(w.F[0].startQ, 2, '이미 있는 학생의 지원 시점을 바꿨다');
    assert0.equal('layer' in w.F[1], false, '틀린 이름을 계층으로 넣었다');
    assert0.equal(w.F.find(f => f.name === '마신규').layer, '법정차상위', '띄어쓰기만 다른 이름은 받아야 한다');
    const msg = w.alerts.join('\n');
    assert0.match(msg, /신규: 1건 · 계층 채움 2명/);
    assert0.match(msg, /3줄 나자유: '수급자' → '기초생활수급자'인가요\?/);
});

test('[6스텝 교육청 제출] 학생별 시트의 계층 칸과 정산 시트의 계층별 학생 수', () => {
    const w = world();
    w.setFreeLayer(0, '기초생활수급자');
    w.F[2].reason = 'CHILDCARE_REDUCED'; w.F[2].endQ = 2; w.F[2].endSess = 2; w.commitState(() => {});
    const m = w.supportLedgerModel();
    const sh = m.sheets.find(s => s.name === '자유수강권 학생별');
    const layerCols = sh.columns.filter(c => /^계층\d$/.test(c.key));
    assert.deepEqual(layerCols.map(c => c.label), w.FREE_LAYERS, '계층 열이 교육청 서식 순서와 다르다');
    const picked = r => layerCols.filter(c => r[c.key] === 1).map(c => c.label);
    assert.deepEqual(sh.rows.map(r => [r['이름'], picked(r)]), [['가자유', ['기초생활수급자']], ['나자유', []], ['다자유', [w.FREE_LAYER_CHILDCARE]]]);
    const d = w.freeSettleData(2);
    assert0.equal(d.layers.reduce((a, x) => a + x.n, 0), d.roster, '계층별 학생 수 합이 명단 인원과 다르다');
    assert.deepEqual(d.layers, [{ layer: '기초생활수급자', n: 1 }, { layer: w.FREE_LAYER_CHILDCARE, n: 1 }, { layer: '계층 미입력', n: 1 }]);
});

test('[화면] 계층 거르기 선택지가 FREE_LAYERS와 같고, 옛 콘솔 버튼·창이 없다', () => {
    const w = world();
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const sel = /<select id="selFreeLayer"[^>]*>([\s\S]*?)<\/select>/.exec(html)[1];
    const opts = [...sel.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]).filter(v => !['ALL', 'NONE', 'ISSUE'].includes(v));
    assert.deepEqual(opts, w.FREE_LAYERS);
    assert0.doesNotMatch(html, /openTransferModal|mdlTransferManage|전입생 통합 콘솔/);
    assert0.match(html, /id="mdlSupportAmt"[\s\S]*지원금액 변경/);
});

test('[백업·복구] 계층과 지원금액 변경이 백업 파일을 거쳐도 그대로 남는다', async () => {
    const { freshEngine, backupText, simulateRestore, simulateReload } = require('./harness');
    const w = freshEngine({}, ['app-db.js']);
    w.C['바둑'] = { 1: { t: 300000, b: 0, m: 0, mh: '4,4,4' } };
    w.F = [{ g: 1, b: 1, n: 1, name: '가자유', startQ: 1, startSess: 0, courses: {}, layer: '한부모가족', transFreeAmt: 250000 }];
    w.E = [{ g: 1, b: 1, n: 1, name: '가자유', q: 1, course: '바둑', refunds: [], adjusts: [] }];
    w.recomputeAll();
    const { saved, errors } = await simulateRestore(backupText(w));
    assert.deepEqual(errors, []);
    const r = await simulateReload(saved);
    assert0.equal(r.F[0].layer, '한부모가족', '복구 뒤 계층이 사라졌다');
    assert0.equal(r.F[0].transFreeAmt, 250000);
});
