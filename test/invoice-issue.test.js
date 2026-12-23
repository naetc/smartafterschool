/* ==========================================================================
   교육비 청구서 = 차수별 청구, 발행 = 마감 (2026-12-02, 헌법 제5조 6항 — 설계_발행이력.md §14)

   사용자 결정: 교육비 청구서만 차수마다 낸다. 발행하면 그 차수까지 자동으로 잠그고, 잠긴 차수를 고치려 하면
   풀지 묻는다. 푼 차수에서 바뀐 금액은 낸 청구서를 고치지 않고 다음 청구서에 '이전 차수 정정분'으로 싣는다.

   지켜야 할 성질
     V1 N차수 청구서를 발행하면 기록 1건(INV)·그 분기 1~N차수 잠금. 잠가도 금액은 1원도 안 바뀐다.
        파일은 이번 청구 차수가 맨 앞, 나머지 차수·분기 합산은 상태를 적은 참고 탭.
     V2 잠긴 채로 둔 차수는 환불해도 안 바뀌어 정정분이 없다(바뀐 몫은 열린 차수 청구서에 그대로 반영).
     V3 잠금을 풀고 1차수를 환불하면 2차수 청구서에 1차수 정정분(지금 − 청구한 금액)이 실리고,
        지급액 요약 = 이번 청구 + 정정분, 발행하면 정정분이 0이 되고 다시 잠긴다.
     V4 연쇄(정답을 몰라도 되는 불변식): 무작위 편집·잠금 풀기·청구서 발행을 섞어도, 발행 직후엔
        차수·부서마다 Σ(청구 + 실린 정정분) = 지금 청구서 금액. 잠금은 늘 1차수부터 이어져 있다.
     V5 [발행 취소]는 가장 최근 청구서만, 그 발행이 건 잠금도 풀고 실린 차수·정정분은 다시 '청구 안 함'
     V6 모든 차수를 청구한 분기의 정정분: 다음 분기가 있으면 거기 싣고(지금은 발행 안 함), 4분기면 정정 청구서
     V7 예전 방식(분기 서류 파일에 청구서가 들어 있던 기록)은 차수마다 청구한 것으로 본다
     V8 askUnlock: 고른 차수부터 뒤 차수까지 풀고, 그만두면 그대로다
   ⚠ 앱의 진짜 commitState·발행 함수를 부른다. 파일 저장(XL.download)과 선택창만 붙잡는다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine, backupText, simulateRestore, simulateReload } = require('./harness');

const FILES = ['app-db.js', 'app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-ui-settle.js'];
function stub(w) {
    w.save = () => {}; w.logActivity = () => {}; w.showAlert = msg => { w.alerts.push(msg); }; w.showToast = () => {};
    w.alerts = [];
    w.renderSetTabs = () => {};                  // 4스텝 화면은 그리지 않는다
    w.APP_VERSION = 'test';
    w.downloads = [];
    w.XL.download = (model, name) => { w.downloads.push({ name, model: JSON.parse(JSON.stringify(model)) }); return Promise.resolve(); };
    w.document.querySelectorAll = () => [];
    w.val = id => (id === 'p_sInvoice' ? 'ALL' : '');
    w.choices = []; w.answer = 'ok';
    w.showChoice = async msg => { w.choices.push(msg); return w.answer; };
    w.confirms = []; w.confirmAnswer = true;
    w.showConfirm = async msg => { w.confirms.push(msg); return w.confirmAnswer; };
    return w;
}
const FEE = { t: 300000, b: 50000, m: 0, mh: '4,4,4', instTot: 285000, mgmtTot: 15000 };
function caseWorld(qs = [4]) {
    const w = stub(freshEngine({ freeAnnual: 200000 }, FILES));
    w.C = {};
    ['과학실험(A)', '로봇과학(A)', '영어(A)'].forEach(c => { w.C[c] = {}; qs.forEach(q => { w.C[c][q] = { ...FEE }; }); });
    w.F = [{ g: 5, b: 1, n: 1, name: '학생', startQ: 1, startSess: 0, courses: {} }];
    w.E = [];
    qs.forEach(q => ['로봇과학(A)', '영어(A)', '과학실험(A)'].forEach((c, i) => w.E.push({ g: 5, b: 1, n: 1, name: '학생', q, course: c, refunds: [], adjusts: [], seq: i })));
    w.E.push(...qs.map(q => ({ g: 4, b: 2, n: 3, name: '둘째', q, course: '과학실험(A)', refunds: [], adjusts: [], seq: 0 })));
    w.gQ = qs[qs.length - 1];
    w.commitState(() => {});
    return w;
}
const enr = (w, course, q = 4, name = '학생') => w.E.find(x => x.course === course && x.q === q && x.name === name);
// 차수 환불(포기): sIdx 차수에서 ah시수만 들었다
const sessRefund = (w, course, sIdx, ah = 2, q = 4) => w.commitState(() => {
    const e = enr(w, course, q);
    w.captureEnrollmentBaseline(e);
    e.refunds.push({ sessIdx: sIdx, ty: 'STUDENT', ah, bkRefTy: 'NONE', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
    w.updateFrozenSplit(e);
});
const adjust = (w, course, amtT, q = 4) => w.commitState(() => { enr(w, course, q).adjusts.push({ title: '조정', amtT, amtB: 0, amtM: 0 }); });
const issueInv = async w => { w.downloads = []; const r = await w.issueInvoice(); return { rec: r, file: w.downloads[0] }; };
const sheet = (file, name) => file && file.model.sheets.find(s => s.name === name);
const money = w => JSON.stringify(w.Hs.map(h => [h.id, h.c, h.q, h.tc, h.tf, h.finT, h.finB, Object.values(h.sessDetails || {}).map(d => [d.tT, d.tc, d.tf, d.finT])]));
const closedKeys = w => Object.keys(w.SysSet.closedSess || {}).sort().join();

test('[V1] N차수 청구서 발행: 기록 1건·1~N차수 잠금·금액 불변, 파일은 이번 청구가 맨 앞', async () => {
    const w = caseWorld();
    assert.equal(w.nextInvoiceSess(4), 1);
    const before = money(w);
    const { rec, file } = await issueInv(w);
    assert.equal(rec.form, 'INV'); assert.equal(rec.sess, 1);
    assert.equal(closedKeys(w), '4_0');
    assert.equal(money(w), before, '잠갔더니 금액이 바뀌었다');
    assert.equal(w.nextInvoiceSess(4), 2);
    assert.match(file.name, /4분기_교육비청구서_1차수_/);
    const names = file.model.sheets.map(s => s.name);
    assert.equal(names.join(), ['청구서(1차수)', '케이스별 상세(1차수)', '청구서(2차수)', '케이스별 상세(2차수)', '청구서(3차수)', '케이스별 상세(3차수)', '청구서(4분기)', '케이스별 상세', '자유수강권 학생별(차수)', '초3 학생별(차수)'].join());   // 2026-12-15 학생별 차수 시트
    assert.match(file.model.sheets[0].title, /【이번 청구】/);
    assert.match(file.model.sheets[2].title, /【예정/);
    assert.match(file.model.sheets[6].title, /【분기 합산 · 참고용】/);
    assert.ok(!sheet(file, '이전 차수 정정분'), '정정분이 없는데 시트를 넣었다');
    // 청구한 금액 = 그때 1차수 청구서
    assert.equal(JSON.stringify(rec.bill['4|1']['과학실험']), JSON.stringify(w.INV_KEYS.map(k => file.model.sheets[0].rows.find(r => r['부서명'] === '과학실험')[k] || 0)));
    // 2차수 발행 → 1·2차수 잠김, 1차수 탭은 '청구함'
    const r2 = await issueInv(w);
    assert.equal(closedKeys(w), '4_0,4_1');
    assert.equal(r2.file.model.sheets[0].name, '청구서(2차수)');
    assert.match(sheet(r2.file, '청구서(1차수)').title, /【청구함/);
    assert.equal(money(w), before);
});

test('[V2] 잠긴 차수는 환불해도 안 바뀐다 → 정정분 없음, 바뀐 몫은 열린 차수 청구서에', async () => {
    const w = caseWorld();
    await issueInv(w);                                  // 1차수 청구·잠금
    const inv1 = JSON.stringify(w.invoiceDeptRows(4, 1));
    sessRefund(w, '과학실험(A)', 1, 2);                  // 2차수 포기(열린 차수)
    assert.equal(JSON.stringify(w.invoiceDeptRows(4, 1)), inv1, '잠긴 1차수가 바뀌었다');
    assert.equal(w.pendingInvoiceCorrections(4).length, 0);
    const { file } = await issueInv(w);
    assert.ok(!sheet(file, '이전 차수 정정분'));
});

test('[V3] 잠금을 풀고 1차수를 환불하면 2차수 청구서에 1차수 정정분이 실린다', async () => {
    const w = caseWorld();
    await issueInv(w);
    const billed1 = w.invoiceDeptRows(4, 1).find(r => r['부서명'] === '과학실험')['원가_수강료(계)'];
    assert.equal(await w.askUnlock(4, 0, '환불'), true);
    assert.equal(closedKeys(w), '');
    sessRefund(w, '과학실험(A)', 0, 2);                  // 1차수에서 그만둠
    const now1 = (w.invoiceDeptRows(4, 1).find(r => r['부서명'] === '과학실험') || {})['원가_수강료(계)'] || 0;
    assert.ok(now1 < billed1, '사례 전제: 1차수 과학실험 원가가 줄어야 한다');
    const pc = w.pendingInvoiceCorrections(4);
    assert.ok(pc.length >= 1 && pc.every(c => c.q === 4 && c.s === 1));
    const { rec, file } = await issueInv(w);
    assert.equal(rec.sess, 2);
    assert.match(w.choices[w.choices.length - 1], /4분기 1차수에서 바뀐 금액을 "이전 차수 정정분"으로 함께 싣습니다\.\n   - 과학실험: 수강료 원가 -[\d,]+원\n/);
    const cs = sheet(file, '이전 차수 정정분').rows.find(r => r['부서명'] === '과학실험');
    assert.equal(cs['원가_b'], billed1); assert.equal(cs['원가_a'], now1); assert.equal(cs['원가_d'], now1 - billed1);
    assert.equal(cs['원가_i'] + cs['원가_m'], cs['원가_d']);
    // 지급액 요약: 이번 지급액 = 2차수 청구 + 정정분 (모든 열)
    const pay = sheet(file, '지급액 요약').rows;
    const rowOf = (d, k) => pay.find(r => r['부서명'] === d && r['구분'] === k);
    ['과학실험', '합계'].forEach(d => w.INV_KEYS.slice(1).forEach(k => {
        const c = rowOf(d, '2차수 청구'), x = rowOf(d, '이전 차수 정정분'), p = rowOf(d, '이번 지급액');
        assert.equal(p[k], c[k] + (x ? x[k] : 0), `${d} ${k}`);
    }));
    assert.equal(rowOf('과학실험', '이번 지급액')['원가_수강료(계)'], w.invoiceDeptRows(4, 2).find(r => r['부서명'] === '과학실험')['원가_수강료(계)'] + now1 - billed1);
    // 발행하면 정정분 0, 1·2차수 다시 잠김
    assert.equal(w.pendingInvoiceCorrections(4).length, 0);
    assert.equal(closedKeys(w), '4_0,4_1');
});

test('[V4] 무작위 편집·잠금 풀기·청구서 발행을 섞어도 발행 직후 Σ(청구 + 정정분) = 지금 (40개 장부)', async () => {
    let issued = 0, withCorr = 0;
    for (let seed = 1; seed <= 40; seed++) {
        const w = caseWorld([3, 4]);
        let r = seed * 9973;
        const rnd = n => (r = (r * 1103515245 + 12345) % 2147483648) % n;
        const courses = ['과학실험(A)', '로봇과학(A)', '영어(A)'];
        for (let step = 0; step < 14; step++) {
            const q = [3, 4][rnd(2)];
            w.gQ = q;
            const x = rnd(10);
            if (x < 3) {
                const before = money(w), keys = closedKeys(w);
                const { rec } = await issueInv(w);
                if (rec) {
                    issued++; if (Object.keys(rec.corr).length) withCorr++;
                    // 잠가도 금액은 그대로
                    assert.equal(money(w), before, `seed ${seed} step ${step}: 청구서 발행(잠금)이 금액을 바꿨다`);
                    // 연쇄: 이 분기까지 정정분 0 = 청구 장부와 지금이 같다
                    assert.equal(w.pendingInvoiceCorrections(q).length, 0, `seed ${seed} step ${step}: 발행 뒤에도 정정분이 남았다`);
                    const { billed } = w.invoiceLedger();
                    Object.keys(billed).filter(k => +k.split('|')[0] <= q).forEach(k => {
                        const [bq, bs] = k.split('|').map(Number);
                        const now = {}; w.invoiceDeptRows(bq, bs).forEach(row => { now[row['부서명']] = w.INV_KEYS.map(c => row[c] || 0); });
                        new Set([...Object.keys(now), ...Object.keys(billed[k])]).forEach(d => assert.equal(
                            JSON.stringify((billed[k][d] || w.INV_KEYS.map(() => 0))), JSON.stringify(now[d] || w.INV_KEYS.map(() => 0)), `seed ${seed} ${k} ${d}: 청구 장부 ≠ 지금`));
                    });
                } else assert.equal(closedKeys(w), keys, '발행하지 않았는데 잠금이 바뀌었다');
            } else if (x < 5) {
                const s = rnd(3);
                await w.askUnlock(q, s, '무작위');
            } else if (x < 8) {
                const c = courses[rnd(3)], s = rnd(3);
                const ah = 1 + rnd(3), e = enr(w, c, q);
                // 화면과 같게: 이미 포기한 강좌의 겹친 환불은 막고, 앱이 정한 차수부터 푼다(2026-12-10)
                const blocked = (w.refundOverlap(e, 'STUDENT', s, 'NONE') || {}).kind === 'block';
                const from = w.refundUnlockFrom(q, c, 'STUDENT', s, [{ e, refunds: [...e.refunds, { sessIdx: s, ty: 'STUDENT', ah, bkRefTy: 'NONE' }] }]);
                if (!blocked && await w.askUnlock(q, from, '환불')) sessRefund(w, c, s, ah, q);
            } else {
                const c = courses[rnd(3)];
                if (await w.unlockForEdit(q, c, '조정')) adjust(w, c, [-20000, -5000, 10000][rnd(3)], q);
            }
            // 잠금은 늘 1차수부터 이어져 있다
            [3, 4].forEach(qq => {
                const ss = Object.keys(w.SysSet.closedSess).filter(k => k.startsWith(qq + '_')).map(k => +k.split('_')[1]).sort();
                ss.forEach((s, i) => assert.equal(s, i, `seed ${seed}: ${qq}분기 잠금이 중간에 비었다 (${ss})`));
            });
        }
    }
    assert.ok(issued >= 60, `청구서 발행이 너무 적다: ${issued}`);
    assert.ok(withCorr >= 10, `정정분을 실은 발행이 너무 적다: ${withCorr}`);
});

// 💡 V4가 찾은 엔진 결함 두 가지를 고정한다(2026-12-02, app-engine.js). 둘 다 "이월로 격리한 환불 강좌가
//    있는 분기를 차수 일부만 잠그면, 환불로 아낀 지원금이 같은 분기 열린 차수로 새어 나가 금액이 바뀐다".
//    ① 잠긴 차수가 하나라도 있으면 격리(baseline 선공제)를 통째로 건너뛰었다
//    ② baseline을 다시 구하는 '환불이 없었다면' 가상 계산이 잠금 자료(환불 후 금액)를 그대로 썼다
test('[V10] 이월 환불 강좌가 있는 분기를 차수 일부만 잠가도 금액·이월액이 그대로다', () => {
    const fourthFree = w => w.Hs.filter(h => h.q === 4 && h.nm === '학생').reduce((s, h) => s + h.tf + h.bf + (h.mf || 0), 0);
    // ① 환불 뒤 잠금: 로봇과학 2차수 포기(지원금 아낌), 영어 3차수 포기
    {
        const w = caseWorld([3, 4]);
        sessRefund(w, '로봇과학(A)', 1, 2, 3);
        sessRefund(w, '영어(A)', 2, 1, 3);
        const before = money(w), carry = fourthFree(w);
        assert.ok(carry > 0, '전제: 3분기에 아낀 지원금이 4분기로 넘어가야 한다');
        w.lockSessionsUpTo(3, 1); assert.equal(money(w), before, '① 1차수 잠금이 금액을 바꿨다');
        w.lockSessionsUpTo(3, 2); assert.equal(money(w), before, '① 1~2차수 잠금이 금액을 바꿨다');
        assert.equal(fourthFree(w), carry, '① 4분기로 넘어간 지원금이 줄었다(이월이 상계처럼 계산됨)');
        w.lockSessionsUpTo(3, 3); assert.equal(money(w), before, '① 분기 전체 잠금이 금액을 바꿨다');
    }
    // ② 잠금 뒤 환불, 다시 잠금 (청구서 1차수 발행 → 2차수 환불 → 2차수 발행 순서)
    {
        const w = caseWorld([3, 4]);
        adjust(w, '로봇과학(A)', 10000, 3);
        sessRefund(w, '로봇과학(A)', 0, 2, 3);
        w.lockSessionsUpTo(3, 1);
        sessRefund(w, '로봇과학(A)', 1, 1, 3);
        const before = money(w), carry = fourthFree(w);
        w.lockSessionsUpTo(3, 2); assert.equal(money(w), before, '② 잠금 뒤 환불한 강좌를 더 잠갔더니 금액이 바뀌었다');
        assert.equal(fourthFree(w), carry, '② 4분기로 넘어간 지원금이 바뀌었다');
    }
});

test('[V5] [발행 취소]: 가장 최근 청구서만, 그 발행이 건 잠금도 푼다', async () => {
    const w = caseWorld();
    const { rec: r1 } = await issueInv(w);
    const { rec: r2 } = await issueInv(w);
    assert.equal(w.canCancelIssue(r1), false);
    assert.equal(w.canCancelIssue(r2), true);
    await w.cancelIssue(r2.id);
    assert.equal(w.issueLog.length, 1);
    assert.equal(closedKeys(w), '4_0', '취소한 발행이 건 잠금(2차수)이 남았다');
    assert.equal(w.nextInvoiceSess(4), 2);
    // 수납요구서(SET) 발행은 청구서 취소 가능 여부와 상관없다
    w.downloads = []; await w.issueEnroll();
    assert.equal(w.canCancelIssue(r1), true, '수납요구서 발행이 청구서 취소를 막았다');
});

test('[V6] 다 청구한 분기의 정정분: 다음 분기가 있으면 거기 싣고, 4분기면 정정 청구서', async () => {
    const w = caseWorld([3, 4]);
    w.gQ = 3;
    for (let i = 0; i < 3; i++) await issueInv(w);
    assert.equal(w.nextInvoiceSess(3), 0);
    await w.askUnlock(3, 2); sessRefund(w, '영어(A)', 2, 1, 3);
    assert.ok(w.pendingInvoiceCorrections(3).length > 0);
    const n = w.issueLog.length;
    assert.equal((await issueInv(w)).rec, undefined);
    assert.equal(w.issueLog.length, n, '다음 분기가 있는데 정정 청구서를 냈다');
    assert.match(w.alerts.pop(), /다음 분기 첫 청구서/);
    // 4분기 1차수 청구서에 3분기 정정분이 실린다
    w.gQ = 4;
    const { rec, file } = await issueInv(w);
    assert.equal(rec.sess, 1);
    assert.ok(sheet(file, '이전 차수 정정분').rows.some(r => r['분기'] === '3분기' && r['차수'] === '3차수' && r['부서명'] === '영어'));
    assert.equal(closedKeys(w), '3_0,3_1,3_2,4_0', '정정분을 실은 3분기 차수도 다시 잠겨야 한다');
    // 4분기를 다 청구한 뒤 정정 → 정정 청구서
    await issueInv(w); await issueInv(w);
    await w.askUnlock(4, 0); sessRefund(w, '로봇과학(A)', 0, 1, 4);
    const c = await issueInv(w);
    assert.equal(c.rec.sess, 0);
    assert.match(c.file.name, /4분기_교육비청구서_정정_/);
    assert.equal(c.file.model.sheets[0].name, '이전 차수 정정분');
    assert.equal(w.pendingInvoiceCorrections(4).length, 0);
});

test('[V7] 예전 방식 기록(분기 서류 파일에 차수별 청구서)은 차수마다 청구한 것으로 본다', async () => {
    const w = caseWorld();
    // v261201a~e [서류 발행] 모양: 쪽 구분 없는 SET에 수납요구서와 청구서
    w.recordIssueSet({ q: 4, cur: w.issueSnapshot(4), base: null, corr: null, files: [
        { doc: 'EDU', file: 'e.xlsx', sheets: w.eduModel(4).sheets },
        { doc: 'INVOICE', file: 'x.xlsx', sheets: w.invoiceModel(4).sheets }] });
    assert.equal(w.billedSessions(4).join(), '1,2,3');
    assert.equal(w.nextInvoiceSess(4), 0);
    assert.equal(w.pendingInvoiceCorrections(4).length, 0);
    // 예전엔 잠그지 않았을 수 있다 → 바뀌면 정정분이 생기고, 4분기라 정정 청구서로 낸다
    sessRefund(w, '과학실험(A)', 0, 2);
    assert.ok(w.pendingInvoiceCorrections(4).some(c => c.s === 1 && c.dept === '과학실험'));
    const { rec } = await issueInv(w);
    assert.equal(rec.sess, 0);
    assert.equal(closedKeys(w), '4_0,4_1,4_2', '정정 청구서를 내면 청구한 차수가 잠긴다');
});

test('[V8] askUnlock: 고른 차수부터 뒤 차수까지 풀고, 그만두면 그대로다', async () => {
    const w = caseWorld();
    for (let i = 0; i < 3; i++) await issueInv(w);
    assert.equal(closedKeys(w), '4_0,4_1,4_2');
    w.answer = null;                                   // 잠금 해제 창에서 닫기(2026-12-14부터 "결재받았나요?" 선택 창)
    assert.equal(await w.askUnlock(4, 1), false);
    assert.equal(closedKeys(w), '4_0,4_1,4_2');
    w.answer = 'ok';                                   // [결재받았어요]
    assert.equal(await w.askUnlock(4, 1, '테스트'), true);
    assert.equal(closedKeys(w), '4_0');
    assert.match(w.choices[w.choices.length - 1], /2~3차수/);
    const n = w.choices.length;
    assert.equal(await w.askUnlock(4, 2), true, '이미 풀린 차수는 묻지 않고 통과');
    assert.equal(w.choices.length, n);
});

test('[V9] 청구 기록은 백업 → 복구 → 새로고침 뒤에도 그대로, 다시 받기는 그때 파일 그대로', async () => {
    const w = caseWorld();
    const { file } = await issueInv(w);
    await w.askUnlock(4, 0); sessRefund(w, '과학실험(A)', 0, 2);
    const r2 = await issueInv(w);
    const { saved, errors } = await simulateRestore(backupText(w));
    assert.deepEqual(errors, []);
    const w2 = stub(await simulateReload(saved, FILES.filter(f => f !== 'app-db.js')));
    assert.equal(w2.issueLog.filter(r => r.form === 'INV').length, 2);
    assert.equal(w2.billedSessions(4).join(), '1,2');
    assert.equal(w2.pendingInvoiceCorrections(4).length, 0);
    for (const [rec, f] of [[w.issueLog[0], file], [w.issueLog[1], r2.file]]) {
        w2.downloads = [];
        await w2.redownloadIssue(rec.id, 'INVOICE');
        assert.equal(JSON.stringify(w2.downloads[0].model.sheets), JSON.stringify(f.model.sheets));
    }
});

// [2026-12-17] 정정분 요약 문구: '원가 0원'만 적으면 지원금 조정처럼 누가 내는지만 바뀐 정정분이 "안 바뀐 것"으로 읽혔다(사용자 지적).
//   화면 말(수강료 원가·초3 지원금·자유수강권·자부담)로 무엇이 바뀌었는지 적는다.
test('[V11] 정정분 요약: 원가가 그대로여도 누가 내는지 바뀐 것을 말한다', () => {
    const w = caseWorld();
    const K = w.INV_KEYS;
    const d = (dept, o) => ({ q: 4, s: 1, dept, delta: K.map(k => o[k] || 0) });
    const WHAT = w.invoiceCorrWhat;
    // 지원금 조정: 원가 그대로, 초3 −1만 · 자부담 +1만
    assert.equal(WHAT([d('A', { '초3공제_수강료(계)': -10000, '자부담_최종청구(계)': 10000 })]),
        '수강료 원가는 그대로(초3 지원금 -10,000원 · 자부담 +10,000원)');
    // 환불: 원가·자부담이 같이 줄면 괄호 없이
    assert.equal(WHAT([d('A', { '청구인원': -1, '원가_수강료(계)': -30000, '자부담_최종청구(계)': -30000 })]),
        '청구인원 -1명, 수강료 원가 -30,000원');
    // 원가 감소가 지원금에서 나면 나눠서
    assert.equal(WHAT([d('A', { '원가_수강료(계)': -30000, '자유공제_수강료(계)': -30000 })]),
        '수강료 원가 -30,000원(자유수강권 -30,000원)');
    // 두 부서가 상쇄
    const off = WHAT([d('A', { '원가_수강료(계)': 10000, '자부담_최종청구(계)': 10000 }), d('B', { '원가_수강료(계)': -10000, '자부담_최종청구(계)': -10000 })]);
    assert.match(off, /합계는 0원/); assert.match(off, /이전 차수 정정분/);
    // 강사료·수용비 나눔만
    assert.match(WHAT([d('A', { '원가_강사료': 1000, '원가_수용비': -1000 })]), /강사료·수용비 나눔만/);
    // 어떤 경우에도 '원가 0원'이라고 쓰지 않는다
    for (const cs of [[d('A', { '초3공제_수강료(계)': -1, '자유공제_수강료(계)': 1 })], [d('A', { '청구인원': 1 })]])
        assert.doesNotMatch(WHAT(cs), /원가 0원/);
});

// [2026-12-17] 정정분을 부서마다 한 줄로(사용자: "부서 2곳이 아니라 바뀐 부서를 바로, 부서별로 뭐가 바뀌었는지")
test('[V12] 정정분 줄: 부서마다 무엇이 바뀌었는지, 차수가 여럿이면 차수도', () => {
    const w = caseWorld();
    const K = w.INV_KEYS;
    const d = (s, dept, o) => ({ q: 4, s, dept, delta: K.map(k => o[k] || 0) });
    const swap = n => ({ '초3공제_수강료(계)': n, '자유공제_수강료(계)': -n });
    assert.deepEqual([...w.invoiceCorrLines([d(1, '영어', swap(38000)), d(1, '컴퓨터', swap(19250))])], [
        '영어: 수강료 원가는 그대로(초3 지원금 +38,000원 · 자유수강권 -38,000원)',
        '컴퓨터: 수강료 원가는 그대로(초3 지원금 +19,250원 · 자유수강권 -19,250원)']);
    assert.equal(w.invoiceCorrWhere([d(1, '영어', swap(1)), d(1, '컴퓨터', swap(1))]), '4분기 1차수');
    const two = [d(1, '영어', swap(1)), d(2, '영어', swap(-1))];
    assert.equal(w.invoiceCorrWhere(two), '4분기 1·2차수');
    assert.match(w.invoiceCorrLines(two)[1], /^4분기 2차수 영어: /);
    const many = Array.from({ length: 9 }, (_, i) => d(1, `부서${i}`, swap(100)));
    const ls = w.invoiceCorrLines(many);
    assert.equal(ls.length, 6); assert.match(ls[5], /^외 4건 — .*'이전 차수 정정분' 시트/);
});

// [2026-12-17] 잠금 풀기 미리보기: 풀기만 해도 달라지는 금액을 묻기 전에 보여 준다.
//   사용자 사례(12-10): 잠긴 동안 계산 방식이 바뀌어(초3→자유 순서), 풀자마자 1차수 영어·컴퓨터에 정정분이 생겼는데
//   창에는 아무 말이 없어 바로 뒤에 한 폐강이 원인처럼 보였다. 여기서는 '잠긴 채로 지원금액을 바꾼' 경우로 같은 상황을 만든다.
test('[V13] 잠금 풀기 미리보기: 풀면 생길 정정분과 같고, 장부·금액에 흔적을 남기지 않는다', async () => {
    const w = caseWorld();
    await issueInv(w);                                                   // 1차수 청구·잠금
    assert.equal(w.previewUnlockChanges(4, 0).length, 0, '미뤄진 변경이 없으면 미리보기도 비어야 한다');
    w.commitState(() => { w.F[0].transFreeAmt = 0; });                  // 잠긴 채로 자유수강권 0원
    assert.equal(w.pendingInvoiceCorrections(4).length, 0, '전제: 잠긴 동안은 정정분이 없다');
    const snap = JSON.stringify({ C: w.C, M: w.M, F: w.F, E: w.E, SysSet: w.SysSet }), m0 = money(w);
    const pv = w.previewUnlockChanges(4, 0);
    assert.ok(pv.length > 0, '풀면 달라지는 부서가 보여야 한다');
    assert.equal(JSON.stringify({ C: w.C, M: w.M, F: w.F, E: w.E, SysSet: w.SysSet }), snap, '미리보기가 장부를 바꿨다');
    assert.equal(money(w), m0, '미리보기가 금액을 바꿨다');
    assert.equal(w.pendingInvoiceCorrections(4).length, 0);
    // 창에 보이고, 실제로 풀면 같은 정정분이 생긴다
    w.answer = 'ok';
    await w.askUnlock(4, 0, '4스텝에서 잠금 풀기');
    const msg = w.choices[w.choices.length - 1];
    assert.match(msg, /풀기만 해도 청구한 금액과 달라지는 부서가 있습니다/);
    assert.match(msg, /4분기 1차수 [^:\n]+: 수강료 원가는 그대로\(자유수강권 -[\d,]+원 · 자부담 \+[\d,]+원\)/);
    const real = w.pendingInvoiceCorrections(4).map(c => [c.q, c.s, c.dept, c.delta.join()]);
    assert.deepEqual(pv.map(c => [c.q, c.s, c.dept, c.delta.join()]), real);
});

test('[V13] 잠금 풀기 창: 미뤄진 변경이 없으면 경고를 띄우지 않는다', async () => {
    const w = caseWorld();
    await issueInv(w);
    w.answer = 'ok';
    await w.askUnlock(4, 0, '4스텝에서 잠금 풀기');
    assert.doesNotMatch(w.choices[w.choices.length - 1], /풀기만 해도/);
    assert.equal(w.pendingInvoiceCorrections(4).length, 0);
});

// [2026-12-22 사용자 지적] 예전 방식 기록은 발행 이력에 "청구했다"는 말이 없어, 차수 청구 기록이 없는데 '청구함'으로 보였다.
//   또 정정 청구서의 차수 시트가 지금(정정 반영) 금액인데 제목은 '청구함 · 처음 청구 시각'이라 그때 낸 금액으로 읽혔다.
//   결정(A안): 저장된 기록은 그대로 두고 화면에서만 지금 구조(수납요구서 · 차수 청구서 · 정정분)로 풀어 보여 준다.
test('[V14] 예전 방식 기록은 발행 이력에서 차수 청구서·정정분 줄로 풀리고, 청구 시각은 처음 청구한 발행이다', async () => {
    const w = caseWorld();
    const legacy = (base, corr, at) => {
        const r = w.recordIssueSet({ q: 4, cur: w.issueSnapshot(4), base, corr, files: [
            { doc: 'EDU', file: 'e.xlsx', sheets: w.eduModel(4).sheets },
            { doc: 'INVOICE', file: 'x.xlsx', sheets: w.invoiceModel(4).sheets }] });
        r.at = [at];
        return r;
    };
    const r1 = legacy(null, null, '2026-12-01T06:57:00.000Z');
    sessRefund(w, '과학실험(A)', 0, 2);
    const r2 = legacy(r1, {}, '2026-12-01T06:58:00.000Z');
    assert.notEqual(r1, r2);
    // 청구한 금액 = 가장 최근 발행(정정분 없음), 청구 시각 = 처음 청구한 발행
    assert.equal(w.pendingInvoiceCorrections(4).length, 0);
    const { when } = w.invoiceLedger();
    assert.equal(when['4|1'], w.issTimeText(r1.at[0]));
    // 발행 이력: 발행 한 건이 두 줄(서류 · 청구서), 청구서 단추는 청구서 줄에만
    const el = { innerHTML: '' };
    w.$ = id => (id === 'prev_iss' ? el : null);
    w.renderIssueLog();
    const html = el.innerHTML;
    assert.equal((html.match(/1·2·3차수 청구서</g) || []).length, 1, html);
    assert.equal((html.match(/1·2·3차수 정정분</g) || []).length, 1);
    assert.match(html, /에 청구한 금액에서 바뀐 것<br>4분기 1차수 과학실험: /);
    assert.equal((html.match(/'INVOICE'\)\)/g) || []).length, 2, '청구서 단추가 발행마다 하나');
    assert.equal((html.match(/rowspan="2"/g) || []).length, 6, '분기·시각·취소 칸을 묶는다');
    // 정정 청구서: 바뀐 차수는 '정정 반영 금액', 그대로인 차수는 '금액 그대로'
    sessRefund(w, '로봇과학(A)', 1, 2);
    const { rec, file } = await issueInv(w);
    assert.equal(rec.sess, 0);
    const s2 = sheet(file, '청구서(2차수)'), s1 = sheet(file, '청구서(1차수)');
    assert.match(s2.title, new RegExp(`【정정 반영 금액 · 처음 청구 ${w.issTimeText(r1.at[0])}】`));
    assert.match(s2.notes[0], /'이전 차수 정정분' 시트/);
    // 1차수는 r2(예전 방식의 다시 낸 발행)에서 이미 정정됐다 → '금액 그대로'가 아니라 그 정정을 반영한 금액이라고 적는다(V15)
    assert.match(s1.title, new RegExp(`【청구함 · 처음 청구 ${w.issTimeText(r1.at[0])} · ${w.issTimeText(r2.at[0])} 정정 반영】`));
    assert.doesNotMatch(s1.notes.join(), /정정분을 반영한 지금 금액/);
});

// [2026-12-23 사용자 지적] 정정분을 이미 낸 차수가 뒤 청구서 파일에서 '청구함 · 처음 청구 시각 · 금액 그대로'로 나와,
//   정정이 반영된 숫자를 처음 청구한 금액으로 읽게 했다. 정정분을 낸 시각을 제목에 함께 적는다.
test('[V15] 정정분을 낸 뒤의 청구서: 그 차수 시트는 처음 청구 시각과 정정 반영 시각을 함께 적는다', async () => {
    const w = caseWorld();
    const { rec: r1 } = await issueInv(w);                // 1차수 청구
    assert.equal(await w.askUnlock(4, 0, '환불'), true);
    sessRefund(w, '과학실험(A)', 0, 2);                    // 1차수 금액이 바뀜
    const { rec: r2 } = await issueInv(w);                // 2차수 청구 + 1차수 정정분
    assert.equal(r2.sess, 2);
    assert.equal(w.invoiceLedger().fixed['4|1'], w.issTimeText(r2.at[0]));
    assert.equal(w.invoiceLedger().fixed['4|2'], undefined);
    const { rec: r3, file } = await issueInv(w);          // 3차수 청구(정정분 없음)
    assert.equal(r3.sess, 3);
    const s1 = sheet(file, '청구서(1차수)'), s2 = sheet(file, '청구서(2차수)');
    assert.match(s1.title, new RegExp(`【청구함 · 처음 청구 ${w.issTimeText(r1.at[0])} · ${w.issTimeText(r2.at[0])} 정정 반영】`));
    assert.match(s1.notes[0], new RegExp(`${w.issTimeText(r2.at[0])}에 낸 정정분까지 반영한 금액`));
    assert.doesNotMatch(s1.title, /금액 그대로/);
    assert.match(s2.title, /【청구함 · .+ · 금액 그대로】/);
    assert.deepEqual(Object.keys(w.invoiceLedger().fixed), ['4|1']);
});
