/* ==========================================================================
   이미 낸 서류가 있는 분기의 요금을 고칠 때 한 번 묻기 (2026-12-14)

   [왜] 청구서를 낸 분기는 차수가 잠겨 1스텝을 못 고친다. 수납요구서 등만 낸 분기는 잠기지 않아,
        요금을 고치면 학생 금액이 낸 서류와 조용히 달라졌다(작업 기록에만 남음).
   [어떻게] 고치기 전에 장부 복사본에 고쳐 보고, 이미 낸 서류와 금액이 '새로' 달라지는 학생이 있을 때만 묻는다.
        1분기 요금이 2분기 초3 지원금을 바꾸기도 하니 모든 분기를 본다. 달라지는 학생이 없으면 묻지 않는다(거짓 경보 금지).
   [검사] 앱의 진짜 updateM·updateC와 진짜 서류 발행 기록(recordIssueSet)을 쓴다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshUi } = require('./harness');

function world() {
    const w = freshUi({}, ['app-db.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js']);
    w.save = async () => {}; w.dbSet = async () => {}; w.renderAll = () => {}; w.showToast = () => {}; w.showAlert = () => {};
    w.notifyAmountChange = () => {}; w.notifyCourseAmountChange = () => {};
    w.asked = []; w.answer = true;
    w.showConfirm = async msg => { w.asked.push(msg); return w.answer; };
    w.APP_VERSION = 'test';
    w.gQ = 1;
    // 바둑: 한 달 100,000원(분기 300,000원). 로봇: 학생 없음. 초3 학생이 1·2분기에 바둑을 듣는다(상반기 한도 250,000원).
    const v = { cnt: 1, inst_m: 100000, mgmt_m: 0, b: 0, m: 0, unit: 1, mh: '4,4,4' };
    w.M = { '바둑': { 1: { ...v }, 2: { ...v } }, '로봇': { 1: { ...v }, 2: { ...v } } };
    w.regenerateC();
    w.E = [1, 2].map(q => ({ q, g: 3, b: 1, n: 1, name: '가', course: '바둑', refunds: [], adjusts: [] }));
    w.F = [];
    w.commitState(() => {});
    return w;
}
const issue = (w, q) => w.recordIssueSet(w.buildEnrollSet(q));
const el = value => ({ value, classList: { add() {}, remove() {} }, dataset: {} });
const ledger = w => JSON.stringify({ C: w.C, M: w.M, E: w.E, F: w.F, SysSet: w.SysSet });
const money = w => JSON.stringify(w.Hs.map(h => [h.q, h.c, h.tc, h.finT]));

test('[서류 낸 분기 요금] 낸 서류가 없으면 묻지 않고 지금처럼 바로 고친다', async () => {
    const w = world();
    await w.updateM('바둑', 'inst_m', el('50,000'));
    assert.equal(w.asked.length, 0);
    assert.equal(w.M['바둑'][1].inst_m, 50000);
});

test('[서류 낸 분기 요금] 그 분기 서류를 냈으면 몇 명이 달라지는지 묻고, [취소]하면 장부도 금액도 그대로다', async () => {
    const w = world();
    assert.ok(issue(w, 1));
    const before = ledger(w), beforeMoney = money(w), undo = w.undoHistory.length, logs = w.activityLog.length;
    w.answer = false;
    const box = el('50,000');
    await w.updateM('바둑', 'inst_m', box);
    assert.equal(w.asked.length, 1);
    assert.match(w.asked[0], /1분기: 학생 1명/);
    assert.match(w.asked[0], /수강 변동 명단/);
    assert.equal(ledger(w), before, '취소했는데 장부가 바뀌었다');
    assert.equal(money(w), beforeMoney, '미리 고쳐 본 계산이 남았다');
    assert.equal(w.undoHistory.length, undo); assert.equal(w.activityLog.length, logs);
    assert.equal(box.value, '100,000', '칸도 원래 값으로');
    w.answer = true;
    await w.updateM('바둑', 'inst_m', el('50,000'));
    assert.equal(w.M['바둑'][1].inst_m, 50000);
});

test('[서류 낸 분기 요금] 1분기 요금이 서류를 낸 2분기 초3 지원금을 바꾸면 2분기를 알린다', async () => {
    const w = world();
    issue(w, 2);
    w.answer = false;
    await w.updateM('바둑', 'inst_m', el('50,000'));   // 1분기 150,000원 → 상반기 한도 중 100,000원이 2분기로 넘어간다
    assert.equal(w.asked.length, 1);
    assert.match(w.asked[0], /2분기: 학생 1명/);
    assert.doesNotMatch(w.asked[0], /1분기:/);
});

test('[서류 낸 분기 요금] 금액이 달라지는 학생이 없으면 묻지 않는다(학생 없는 강좌)', async () => {
    const w = world();
    issue(w, 1);
    await w.updateM('로봇', 'inst_m', el('50,000'));
    w.updateC('로봇', 'instTot', el('200,000'));
    assert.equal(w.asked.length, 0);
    assert.equal(w.C['로봇'][1].instTot, 200000);
});

test('[서류 낸 분기 요금] 강좌 요금표에서 고칠 때도 묻고, 이미 달라져 있던 학생은 다시 세지 않는다', async () => {
    const w = world();
    issue(w, 1);
    w.answer = false;
    await w.updateC('바둑', 'instTot', el('200,000'));
    assert.equal(w.asked.length, 1);
    assert.match(w.asked[0], /1분기: 학생 1명/);
    assert.equal(w.C['바둑'][1].instTot, 300000);
    w.answer = true;
    await w.updateC('바둑', 'instTot', el('200,000'));
    assert.equal(w.C['바둑'][1].instTot, 200000);
    await w.updateC('바둑', 'instTot', el('210,000'));   // 이 학생은 이미 낸 서류와 달라져 있다 — 새로 달라지는 학생 없음
    assert.equal(w.asked.length, 2);
    assert.equal(w.C['바둑'][1].instTot, 210000);
});
