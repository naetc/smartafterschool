/* ==========================================================================
   3스텝 자유수강권·초3 명단의 학생별 사용액·잔액 열과 머리글 정렬·잔액 거르기 (2026-12-15)

   예전 표의 "현재 조정된 잔액"은 실제 잔액이 아니라 시작 한도(전입생이면 조정된 금액)였고,
   "연간 총지원금"은 설정과 상관없이 600,000 / 500,000으로 고정돼 있었다.
   [검사] 엔진이 계산한 Hs로 사용액을 직접 더해 화면 숫자와 맞춰 본다(정답을 미리 적지 않는다).
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

// 한 달 100,000원(분기 300,000원) 강좌. 자유 학생 둘(하나는 전입 200,000원), 초3 학생 둘.
function world() {
    const w = freshUi({}, []);
    w.M = { '바둑': { 1: { cnt: 1, inst_m: 100000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' }, 3: { cnt: 1, inst_m: 100000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' } } };
    w.regenerateC();
    const en = (g, n, name, qs) => qs.map(q => ({ q, g, b: 1, n, name, course: '바둑', refunds: [], adjusts: [] }));
    w.E = [...en(1, 1, '자유한분기', [1]), ...en(1, 2, '자유전입', [1, 3]), ...en(3, 3, '초3두분기', [1, 3]), ...en(3, 4, '초3한분기', [3])];
    w.F = [
        { g: 1, b: 1, n: 1, name: '자유한분기', startQ: 1, startSess: 0, courses: {} },
        { g: 1, b: 1, n: 2, name: '자유전입', startQ: 1, startSess: 0, courses: {}, transFreeAmt: 200000 },
        { g: 1, b: 1, n: 5, name: '자유미수강', startQ: 1, startSess: 0, courses: {} },
    ];
    w.commitState(() => {});
    return w;
}
// 표의 줄마다 [이름, 연간 지원금, 사용액, 잔액] — 칸 위치가 아니라 머리글 이름으로 찾는다(열이 늘어도 맞게).
const rows = (w, id) => {
    const [head, body] = w.el(id).innerHTML.split('<tbody>');
    const ths = [...head.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(m => m[1].replace(/<[^>]*>/g, '').replace(/[▲▼⇅]/g, '').trim());
    const col = label => { const i = ths.indexOf(label); if (i < 0) throw new Error('머리글 없음: ' + label + ' / ' + ths.join(',')); return i; };
    return [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => {
        const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => c[1].replace(/<[^>]*>/g, '').trim());
        const num = s => Number(s.replace(/[^0-9-]/g, ''));
        return { name: (/openStuConsole\([^)]*\)">([^<]*)</.exec(m[1]) || [])[1], cap: num(cells[col('연간 지원금')]), used: num(cells[col('사용액')]), bal: num(cells[col('잔액')]) };
    });
};
const usedBy = (w, name, kind) => w.Hs.filter(h => h.e.name === name).reduce((a, h) => a + (kind === 'f' ? h.tf + h.bf + (h.mf || 0) : h.tc + h.bc + (h.mc || 0)), 0);

test('[3스텝 잔액] 자유수강권: 연간 지원금 = 학생 한도, 사용액 = 엔진 차감 합, 잔액 = 한도 − 사용액', () => {
    const w = world();
    w.renderF();
    const r = rows(w, 'tbFree');
    assert.deepEqual(r.map(x => x.name), ['자유한분기', '자유전입', '자유미수강'], '기본은 학적순');
    for (const x of r) {
        const cap = x.name === '자유전입' ? 200000 : w.SysSet.freeAnnual;
        assert.equal(x.cap, cap, x.name + ' 한도');
        assert.equal(x.used, usedBy(w, x.name, 'f'), x.name + ' 사용액');
        assert.equal(x.bal, cap - x.used, x.name + ' 잔액');
    }
    assert.ok(r[0].used > 0 && r[1].bal === 0 && r[2].used === 0, '쓴 학생·다 쓴 학생·안 쓴 학생이 고루 있어야 검사가 된다');
});

test('[3스텝 잔액] 초3: 설정의 연간 총액을 따르고(고정 500,000 아님) 사용액·잔액이 맞다', () => {
    const w = world();
    w.SysSet.cho3Annual = 400000;
    w.commitState(() => {});
    w.renderF();
    const r = rows(w, 'tbCho3');
    assert.deepEqual(r.map(x => x.name), ['초3두분기', '초3한분기']);
    for (const x of r) {
        assert.equal(x.cap, 400000);
        assert.equal(x.used, usedBy(w, x.name, 'c'));
        assert.equal(x.bal, 400000 - x.used);
    }
});

test('[3스텝 정렬] 머리글을 누르면 오름 → 내림 → 학적순으로 돌아간다', () => {
    const w = world();
    w.renderF();
    w.sortS3('free', 'bal');
    const up = rows(w, 'tbFree').map(x => x.bal);
    assert.deepEqual(up, [...up].sort((a, b) => a - b));
    assert.match(w.el('tbFree').innerHTML, /잔액 <small>▲/);
    w.sortS3('free', 'bal');
    const down = rows(w, 'tbFree').map(x => x.bal);
    assert.deepEqual(down, [...up].sort((a, b) => b - a));
    w.sortS3('free', 'bal');
    assert.deepEqual(rows(w, 'tbFree').map(x => x.name), ['자유한분기', '자유전입', '자유미수강']);
});

test('[3스텝 거르기] 잔액 남은 학생 / 다 쓴 학생, 뱃지를 누르면 거르기가 풀린다', () => {
    const w = world();
    w.el('selFreeBal').value = 'ZERO';
    w.renderF();
    assert.deepEqual(rows(w, 'tbFree').map(x => x.name), ['자유전입']);
    assert.equal(String(w.el('cnt_f').innerText), '3명 중 1');
    w.el('selFreeBal').value = 'LEFT';
    w.renderF();
    assert.deepEqual(rows(w, 'tbFree').map(x => x.name), ['자유한분기', '자유미수강']);
    w.routeToFilter('FREE');
    assert.equal(w.el('selFreeBal').value, 'ALL');
});
