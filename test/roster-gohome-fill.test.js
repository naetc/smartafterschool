/* ==========================================================================
   2스텝 [명단 확인·연락처 수정] — [빈 강좌 칸 같은 값으로 채우기] 버튼이 보이는 때 (2026-12-09)

   예전에는 강좌가 둘 이상이면 칸이 다 채워져 있어도 떴다(사용자 지적). 채울 값(채워진 칸)과 빈 칸이
   둘 다 있을 때만 보이고, 입력하는 동안에도 다시 판단한다. 강좌가 하나뿐인 학생은 옮겨 올 칸이 없어 버튼이 없다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

const en = (name, n, course, goHome = '') => ({ q: 4, g: 4, b: 1, n, name, course, refunds: [], adjusts: [], goHome });

function render() {
    const w = freshUi({}, ['app-ui-export.js', 'app-db.js']);
    const fee = { 4: { t: 60000, b: 0, m: 0, mh: '4,4,4' } };
    w.C = { '바둑': fee, '미술': fee };
    w.E = [
        en('다채움', 1, '바둑', '돌봄'), en('다채움', 1, '미술', '돌봄'),
        en('일부', 2, '바둑', '자율귀가'), en('일부', 2, '미술', ''),
        en('다빔', 3, '바둑'), en('다빔', 3, '미술'),
        en('하나', 4, '바둑'),
    ];
    w.recomputeAll();
    w.rcState = { q: 4, report: null, course: null, courses: [] };
    w.renderRosterCheck();
    const html = w.el('rcBody').innerHTML;
    const row = nm => html.split('<tr ').find(r => r.includes(`>${nm}<`));
    return { w, row };
}
const btnOf = r => (r.match(/<button[^>]*rc-ghfill[^>]*>/) || [null])[0];

test('[귀가방법 채우기] 채워진 칸과 빈 칸이 둘 다 있을 때만 버튼이 보인다', () => {
    const { row } = render();
    assert.ok(btnOf(row('일부')) && !/d-none/.test(btnOf(row('일부'))), '일부만 채움 → 보임');
    assert.match(btnOf(row('다채움')), /d-none/, '다 채움 → 숨김');
    assert.match(btnOf(row('다빔')), /d-none/, '다 빔 → 옮겨 올 값이 없어 숨김');
    assert.equal(btnOf(row('하나')), null, '강좌 하나 → 버튼 없음');
});

test('[명단 화면] 학적·이름·연락처 다음에 강좌마다 강좌명 아래 귀가방법 칸 — 강좌가 하나여도 강좌명이 보인다', () => {
    const { row } = render();
    const r = row('일부');
    const tds = r.split('<td').slice(1);
    assert.equal(tds.length, 4, '학적 · 이름 · 연락처 · 강좌별 귀가방법');
    assert.match(tds[2], /rc-ph/, '셋째 칸이 연락처');
    const blocks = tds[3].split('class="rc-ghrow"').slice(1);
    assert.deepEqual(blocks.map(b => (b.match(/rc-cb[^>]*>([^<]*)</) || [])[1]), ['미술', '바둑'], '강좌명이 칸마다 위에');
    blocks.forEach(b => assert.ok(b.indexOf('rc-cb') < b.indexOf('rc-gh"') || b.indexOf('rc-cb') < b.indexOf('class="form-control form-control-sm rc-gh'), '강좌명 다음에 입력칸'));
    assert.match(row('하나'), /rc-cb[^>]*>바둑</, '강좌 하나인 학생도 강좌명');
    assert.doesNotMatch(r, /placeholder=/, '빈 칸에 흐린 글씨를 넣지 않는다 — 입력한 값과 헷갈린다(사용자 지적)');
});

test('[귀가방법 채우기] 입력하는 동안 다시 판단하고, 채우고 나면 숨는다', () => {
    const { w } = render();
    const mk = v => ({ value: v });
    const ins = [mk('돌봄'), mk('')];
    const cls = new Set();
    const btn = { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) }, closest: () => td };
    const td = { querySelector: () => btn, querySelectorAll: () => ins };
    ins.forEach(i => { i.closest = () => td; });
    w.rcGhFillToggle(ins[1]);
    assert.ok(!cls.has('d-none'), '한 칸 비었음 → 보임');
    w.rcFillGoHome(btn);
    assert.equal(ins[1].value, '돌봄');
    assert.ok(cls.has('d-none'), '다 채운 뒤 → 숨김');
    ins[0].value = ''; w.rcGhFillToggle(ins[0]);
    assert.ok(!cls.has('d-none'), '한 칸을 지우면 다시 보임');
});
