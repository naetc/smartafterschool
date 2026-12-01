/* ==========================================================================
   파일닉네임: app-issue.js
   기능설명: 에듀파인 제출 서류 발행과 발행 이력 (2026-12-01) — 설계: 설계_발행이력.md,
            ../v2027/2027_설계메모.md 결정 1~7·13

   [왜] 이 시스템은 화면 금액을 저장하지 않고 열 때마다 다시 계산한다(헌법 제7조). 그래서 "그때 낸
   서류의 숫자"를 알 방법이 없었다. 상계 학생이 환불을 나눠 할 때 중간에 낸 서류와 나중 환불 이력서가
   어긋난 실제 사례(2026-11-30 백업)가 계기다.

   [무엇을] (2026-12-01 개편 — 사용자 결정 "발행이라는 행위로 엑셀 다운로드를 통합")
   · [서류 발행] 버튼 하나가 수납요구서·교육비 청구서·환불 이력서 세 파일을 한 번에 만든다. 이 셋은
     분기마다 함께 낸다. 청구서 파일엔 분기 합산과 차수별 청구서가 모두 들어 있어 고를 것이 없다.
   · 지난 발행 이후 금액이 바뀌었으면 정정 서류(정정대조표·과오납 반환/추가 징수·새 환불·서식별 정정
     요약)를 환불 이력서 파일 뒤쪽 시트로 함께 넣는다(사용자 결정 — "같이 넣어 줘"). 그래서 "전체 서식을
     먼저 받아 정정을 놓치는" 일이 생길 수 없다(예전 서식별 버튼에서 실제로 재현된 결함).
   · 그때 바뀐 게 있으면 [제출용으로 발행] / [확인만 할게요]를 고른다. 확인만이면 기록하지 않는다.
   · 기록 1건 = 발행 1회. 그 분기 전체 스냅샷과 세 파일에 찍힌 숫자를 그대로 둔다. 같은 숫자로 다시
     발행하면 새 기록 없이 시각만 더한다. 정정 서류는 "직전 기록 → 이번 발행"으로 만들어 기록 안에 들어
     있으므로, [발행 이력]에서 언제든 그 파일 그대로 다시 받을 수 있다.
   · 기록은 지우지 않는다. 결재에 안 쓴 것은 [기준에서 빼기]로 비교 기준에서만 뺀다.
   · 예전(서식별 버튼 시절) 기록은 그대로 읽고 비교 기준으로도 쓴다.

   [어디에] window.issueLog. 장부와 같은 칸·같은 백업 파일에 들어가지만, 작업 기록(되돌리기) 대상이
   아니다 — 발행은 이미 일어난 사실이라 편집을 되돌려도 "그 서류를 냈다"는 기록은 남아야 한다.
   (app-db.js applyLoadedData·save·sysBackup 참고)

   ⚠ 이 파일은 금액을 계산하지 않는다. 엔진 결과(Hs)와 서식 모델을 옮겨 적고, 기록된 스냅샷과 지금
     스냅샷의 뺄셈만 한다.
   ========================================================================== */
'use strict';

window.ISSUE_FORMS = { EDU: '에듀파인 수납요구서', INVOICE: '교육비 청구서', REFUND: '환불 이력서', SET: '제출 서류' };
const ISSUE_DOCS = [['EDU', '수납요구서'], ['INVOICE', '교육비 청구서'], ['REFUND', '환불 이력서']];
window.ISSUE_DOCS = ISSUE_DOCS;

const issFilterLabel = (form, filter) => (form === 'INVOICE' ? (filter === 'ALL' ? '분기 전체' : `${filter}차수만`) : '');
const issTime = iso => {
    const d = new Date(iso);
    if (isNaN(d)) return String(iso || '');
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// 파일 이름. kind(환불 이력서 파일만): 'refund' | 'both'(환불 + 정정) | 'corr'(환불 없이 정정만)
window.issueFileName = function(doc, q, kind = 'refund', tag = '') {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const md = `${p(d.getMonth() + 1)}${p(d.getDate())}`;
    const name = doc === 'EDU' ? '에듀파인_수납요구서' : doc === 'INVOICE' ? '교육비청구서'
        : kind === 'both' ? '환불이력서·정정서류' : kind === 'corr' ? '정정서류' : '환불이력서';
    return `${q}분기_${name}_${md}${tag}.xlsx`;
};

// 그 분기 전체 스냅샷: 학생·강좌별 청구액과 3분할(항목별), 그리고 환불 건 목록.
// 세 서식이 같은 돈을 세 방향에서 보므로, 이것으로 '지난 발행 → 지금'을 비교한다.
window.issueSnapshot = function(q) {
    const rows = (window.Hs || []).filter(h => h.q === q).map(h => [
        h.id, h.c, h.sT || 0, h.sB || 0, h.sM || 0,
        h.tc || 0, h.bc || 0, h.mc || 0, h.tf || 0, h.bf || 0, h.mf || 0,
        h.finT || 0, h.finB || 0, h.finM || 0,
    ]).sort((a, b) => (a[0] + '|' + a[1]).localeCompare(b[0] + '|' + b[1]));
    const names = {};
    (window.Hs || []).filter(h => h.q === q).forEach(h => { names[h.id] = [h.dp, h.nm]; });
    const refunds = [];
    (window.E || []).filter(e => e.q === q && (e.refunds || []).length).forEach(e => {
        const id = window.uid(e.g, e.b, e.n, e.name);
        e.refunds.forEach((r, i) => refunds.push([id, e.course, i, r.ty, r.sessIdx || 0, r.ah || 0, r.bkRefTy || '', r.rt || 0, r.rb || 0, r.rm || 0]));
    });
    refunds.sort((a, b) => (a[0] + '|' + a[1] + '|' + a[2]).localeCompare(b[0] + '|' + b[1] + '|' + b[2]));
    return { rows, refunds, names };
};

// 두 스냅샷의 차이: 금액이 바뀐 학생·강좌, 새로 생기거나 사라진 환불 건
window.issueSnapshotDiff = function(a, b) {
    const key = r => r[0] + '|' + r[1];
    const ma = new Map(a.rows.map(r => [key(r), r])), mb = new Map(b.rows.map(r => [key(r), r]));
    const changed = [];
    new Set([...ma.keys(), ...mb.keys()]).forEach(k => {
        const x = ma.get(k), y = mb.get(k);
        if (!x || !y || x.slice(2).join() !== y.slice(2).join()) changed.push({ key: k, id: (x || y)[0], c: (x || y)[1], before: x || null, after: y || null });
    });
    const rk = r => r.join('|');
    const ra = new Set(a.refunds.map(rk)), rb = new Set(b.refunds.map(rk));
    const refundsAdded = b.refunds.filter(r => !ra.has(rk(r)));
    const refundsRemoved = a.refunds.filter(r => !rb.has(rk(r)));
    return { changed, students: new Set(changed.map(c => c.id)).size, refundsAdded, refundsRemoved,
        same: changed.length === 0 && refundsAdded.length === 0 && refundsRemoved.length === 0 };
};

// 비교 기준: 그 분기의 가장 최근 기록 중 기준에서 빼지 않은 것. 예전 서식별 기록도 스냅샷은 분기 전체라 그대로 쓴다.
window.latestSubmittedIssue = function(q) {
    const log = window.issueLog || [];
    for (let i = log.length - 1; i >= 0; i--) if (log[i].q === q && log[i].status !== '미제출') return log[i];
    return null;
};

// 기준 기록에 찍힌 '분기 합산 청구서' 행. 모르면 null(예전 방식의 청구서 외 기록), 그때 청구 내역이 없었으면 [].
const formSheetsOf = rec => rec.formSheets || (rec.kind !== '정정' ? rec.sheets : null);
const baseInvoiceRows = rec => {
    if (rec.form === 'SET') return rec.docs && rec.docs.INVOICE ? rec.docs.INVOICE.sheets[0].rows : [];
    if (rec.form === 'INVOICE' && rec.filter === 'ALL') { const f = formSheetsOf(rec); return f ? f[0].rows : null; }
    return null;
};
const issDesc = rec => rec.form === 'SET' ? '제출 서류' : `${window.ISSUE_FORMS[rec.form]}${issFilterLabel(rec.form, rec.filter) ? ' ' + issFilterLabel(rec.form, rec.filter) : ''}`;
const diffText = d => `바뀐 학생 ${d.students}명 (강좌 ${d.changed.length}건${d.refundsAdded.length ? `, 새 환불 ${d.refundsAdded.length}건` : ''}${d.refundsRemoved.length ? `, 지워진 환불 ${d.refundsRemoved.length}건` : ''})`;

// ==========================================================================
// 환불 이력서: 발행 회차와 상계 학생의 '처리한 순서' 3분할 (헌법 제6조 3의3, 2026-12-01)
//   [왜] 상계 학생은 환불 한 건이 같은 분기 다른 강좌의 지원금·자부담도 바꾼다. 환불 이력서가 3분할을
//   "환불이 없던 세상" 기준으로 다시 계산하면, 앞 환불로 옮겨 온 지원금을 나중에 환불한 강좌가 자부담으로
//   돌려주는 것처럼 찍힌다(2026-12-01 사용자 신고: 영어 99,000원이 전부 자부담 → 83,120원 과다 반환 위험).
//   [어떻게] · 이미 발행한 환불: 그때 낸 환불 이력서에 찍힌 3분할을 그대로 쓴다.
//            · 지난 발행 뒤 새 환불: 지난 발행 때 그 강좌가 받던 몫 − 지금 몫. 그 강좌에 새 환불이 하나뿐이고
//              항목마다 합이 환불액과 맞을 때만 쓴다. 아니면(조정 등이 섞임) '확인 필요'로 표시하고 지금 계산을 둔다.
//            · 이월 학생은 baseline/frozenSplit이 이미 처리 순서를 지키므로 그대로 둔다.
//   ⚠ 금액을 새로 계산하지 않는다. 기록된 서류·스냅샷의 숫자를 옮기고 빼기만 한다.
// ==========================================================================
window.issueRefundKey = (id, course, i, r) => [id, course, i, r.ty, r.sessIdx || 0, r.ah || 0, r.bkRefTy || '', r.rt || 0, r.rb || 0, r.rm || 0].join('|');
const refundSheetOf = rec => {
    if (rec.form === 'SET') return rec.docs && rec.docs.REFUND && rec.docs.REFUND.nBase ? rec.docs.REFUND.sheets[0] : null;
    if (rec.form === 'REFUND') { const f = formSheetsOf(rec); return f ? f[0] : null; }
    return null;
};
const SPLIT_KEYS = { cho3: '초3공제', free: '자유공제', self: '자부담' };
const splitFromRow = row => {
    const s = {};
    Object.entries(SPLIT_KEYS).forEach(([k, p]) => [['T', '수강료'], ['B', '교재비'], ['M', '재료비']].forEach(([i, n]) => { s[k + i] = row[`${p}_${n}`] || 0; }));
    return s;
};

// items: refundItems가 만든 건 목록(e, r, rIdx, stuUid, split). 건마다 round·how를 붙이고 상계 건의 split을 바꾼다.
// 회차 = 환불 이력서가 실린 발행의 순번(예전 방식의 수납요구서·청구서만 받은 기록은 세지 않는다).
// 돌려주는 값: 회차별 설명(['2026-12-01 13:50 발행', ..., '이번 발행'])
window.applyIssueOrder = function(q, items) {
    const recs = (window.issueLog || []).filter(r => r.q === q && r.status !== '미제출' && r.snap);
    const sets = recs.map(r => new Set((r.snap.refunds || []).map(x => x.join('|'))));
    const stmts = recs.map((r, i) => i).filter(i => refundSheetOf(recs[i]));
    const used = new Map();
    const stored = (from, x) => {
        for (const j of stmts) {
            if (j < from) continue;
            const sh = refundSheetOf(recs[j]);
            const u = used.get(sh) || new Set(); used.set(sh, u);
            const idx = sh.rows.findIndex((row, i) => !u.has(i) && row['학년'] == x.e.g && row['반'] == x.e.b && row['번호'] == x.e.n &&
                row['이름'] === x.e.name && row['강좌명'] === x.e.course && row['환불사유'] === window.refTyName(x.r) &&
                (row['수강료환불액'] || 0) === (x.r.rt || 0) && (row['교재비환불액'] || 0) === (x.r.rb || 0));
            if (idx >= 0) { u.add(idx); return splitFromRow(sh.rows[idx]); }
        }
        return null;
    };
    const cur = window.issueSnapshot(q);
    items.forEach(x => {
        x.ikey = window.issueRefundKey(x.stuUid, x.e.course, x.rIdx, x.r);
        const firstStmt = stmts.findIndex(i => sets[i].has(x.ikey));
        x.round = (firstStmt >= 0 ? firstStmt : stmts.length) + 1;
        x.inStatement = firstStmt >= 0;
        x.issuedAtText = x.inStatement ? issTime(recs[stmts[firstStmt]].at[0]) : '';   // 그 환불 이력서를 처음 낸 시각
        x.firstAny = sets.findIndex(s => s.has(x.ikey));      // 처음 반영된 발행(서식 무관), 없으면 -1
    });
    items.forEach(x => {
        if (window.refundModeLabel(x.e) !== '상계') return;
        if (x.inStatement) { const s = stored(x.firstAny, x); if (s) { x.split = s; x.how = '발행본'; } return; }
        // 환불 이력서에 아직 안 실린 환불: 처음 반영되기 직전 발행 → 처음 반영된 발행(없으면 지금) 사이의 그 강좌 변화
        const bi = x.firstAny >= 0 ? x.firstAny - 1 : recs.length - 1;
        if (bi < 0) return;                                  // 첫 발행: 지금 계산 그대로(한 번에 낸 서류라 어긋날 게 없다)
        const before = recs[bi].snap, after = x.firstAny >= 0 ? recs[x.firstAny].snap : cur;
        const mine = r => r[0] === x.stuUid && r[1] === x.e.course;
        const added = (after.refunds || []).filter(r => mine(r) && !sets[bi].has(r.join('|'))).length;
        const b = before.rows.find(mine), a = after.rows.find(mine);
        if (!b || added !== 1) { x.how = '확인 필요'; return; }
        const d = i => (b[i] || 0) - ((a && a[i]) || 0);
        const s = { cho3T: d(5), cho3B: d(6), cho3M: d(7), freeT: d(8), freeB: d(9), freeM: d(10), selfT: d(11), selfB: d(12), selfM: d(13) };
        const ok = [['T', 'rt'], ['B', 'rb'], ['M', 'rm']].every(([k, rk]) => s['cho3' + k] + s['free' + k] + s['self' + k] === (x.r[rk] || 0))
            && Object.values(s).every(v => v >= 0);
        if (ok) { x.split = s; x.how = '처리 순서'; } else x.how = '확인 필요';
    });
    return stmts.map(i => `${issTime(recs[i].at[0])} 발행`).concat(items.some(x => !x.inStatement) ? ['이번 발행'] : []);
};

// 지금 장부로 세 서류의 모델을 만든다(파일·기록 없음). 내역이 없는 서류는 null.
window.issueDocsNow = function(q) {
    const ref = window.refundSheets(q);
    return { EDU: window.eduModel(q), INVOICE: window.invoiceModel(q), REFUND: ref ? { sheets: ref } : null };
};

// 발행 묶음을 만든다: 파일 목록([doc, file, sheets])과 정정 여부. 기록·다운로드는 하지 않는다.
window.buildIssueSet = function(q, tag = '') {
    const docs = window.issueDocsNow(q);
    const cur = window.issueSnapshot(q);
    const base = window.latestSubmittedIssue(q);
    const diff = base ? window.issueSnapshotDiff(base.snap, cur) : null;
    const corr = diff && !diff.same
        ? window.buildCorrectionModel(base, q, docs.INVOICE ? docs.INVOICE.sheets[0].rows : [])
        : null;
    const files = [];
    if (docs.EDU) files.push({ doc: 'EDU', file: window.issueFileName('EDU', q, '', tag), sheets: docs.EDU.sheets });
    if (docs.INVOICE) files.push({ doc: 'INVOICE', file: window.issueFileName('INVOICE', q, '', tag), sheets: docs.INVOICE.sheets });
    if (docs.REFUND || corr) {
        const kind = docs.REFUND && corr ? 'both' : corr ? 'corr' : 'refund';
        files.push({ doc: 'REFUND', file: window.issueFileName('REFUND', q, kind, tag),
            sheets: [...(docs.REFUND ? docs.REFUND.sheets : []), ...(corr ? corr.sheets : [])],
            nBase: docs.REFUND ? docs.REFUND.sheets.length : 0 });
    }
    return { q, docs, cur, base, diff, corr, files };
};

// 발행 기록. 같은 숫자(스냅샷 + 세 서류)로 바로 앞에 발행한 기록이 있으면 시각만 더한다.
window.recordIssueSet = function(set, { manual = false } = {}) {
    window.issueLog = window.issueLog || [];
    const { q, cur, base, corr, files } = set;
    // 비교는 시트 이름과 행만 — 안내문(발행 회차 설명 등)은 발행할 때마다 문구가 달라질 수 있다
    const plain = files.map(f => [f.doc, (f.doc === 'REFUND' ? f.sheets.slice(0, f.nBase) : f.sheets).map(s => [s.name, s.rows])]);
    const hash = JSON.stringify([cur.rows, cur.refunds, plain]);
    const now = new Date().toISOString();
    const last = window.latestSubmittedIssue(q);
    const lastAny = window.issueLog.filter(r => r.q === q).pop();   // 기준에서 뺀 기록이 그 뒤에 있으면 합치지 않는다
    if (!corr && last && last === lastAny && last.form === 'SET' && last.hash === hash) {
        last.at.push(now);
        if (typeof window.save === 'function') window.save();
        return last;
    }
    const docs = {};
    files.forEach(f => { docs[f.doc] = { file: f.file, sheets: JSON.parse(JSON.stringify(f.sheets)), nBase: f.nBase }; });
    const rec = {
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        form: 'SET', q, filter: 'ALL', at: [now], status: '제출', manual: !!manual,
        kind: corr ? '정정' : '원본', baseId: base ? base.id : null,
        ver: window.APP_VERSION || '', hash, snap: cur, docs,
    };
    window.issueLog.push(rec);
    if (typeof window.logActivity === 'function') window.logActivity(`서류 발행: ${q}분기${corr ? ' (정정 서류 포함)' : ''}${manual ? ' — 기존에 낸 서류 등록' : ''}`);
    if (typeof window.save === 'function') window.save();
    return rec;
};

// ── [서류 발행] 버튼 ────────────────────────────────────────────────────────
window.issueDocuments = async function() {
    const q = window.gQ;
    if (typeof window.buildEduTabs === 'function') window.buildEduTabs();
    let set = window.buildIssueSet(q);
    if (!set.files.length) return window.showAlert(`${q}분기에 발행할 서류가 없습니다(수납 대상·청구 내역·환불이 모두 없음).`);
    let mode = 'submit';
    if (set.corr) {
        const when = issTime(set.base.at[set.base.at.length - 1]);
        const ans = await window.showChoice(
            `${q}분기 서류를 마지막으로 발행한 ${when} 이후 금액이 바뀌었습니다.\n· ${diffText(set.diff)}\n\n` +
            `[제출용으로 발행]\n세 서류와 함께, 바뀐 부분을 정리한 정정 서류(환불 이력서 파일 뒤쪽 시트)를 받고 이번 발행을 기록합니다. 다음 비교는 이번 발행이 기준이 됩니다.\n\n` +
            `[확인만 할게요]\n지금 숫자로 파일만 받아 봅니다. 기록하지 않으니 기준은 그대로입니다.`,
            { ok: '제출용으로 발행', alt: '확인만 할게요' });
        if (!ans) return;
        mode = ans === 'ok' ? 'submit' : 'check';
    }
    if (mode === 'check') {
        set = window.buildIssueSet(q, '_확인용');
        set.files.forEach(f => f.sheets.forEach(sh => { sh.title = `(확인용 — 제출 기록 없음) ${sh.title || ''}`; }));
    } else {
        window.recordIssueSet(set);
    }
    window.renderIssueStatus(); window.renderIssueLog(); if (typeof window.renderPreviewRef === "function") window.renderPreviewRef();   // 환불 이력서 화면의 발행 여부
    if (window.__issueNoFile) return set;
    for (const f of set.files) await window.XL.download({ sheets: f.sheets }, f.file);
    if (mode === 'submit') {
        // 💡 발행 기록이 담긴 백업을 바로 남긴다(백업 폴더를 정해 두었을 때, app-backup.js)
        if (typeof window.autoBackup === 'function') await window.autoBackup('서류발행');
        window.suggestQuarterLock(q);
    }
    return set;
};

// 💡 [2026-12-01] 발행한 뒤 금액이 바뀐 분기들(모든 분기). 4분기를 작업하다 3분기 학생을 환불하면
//    3분기를 따로 열어 보기 전까지 정정 서류를 내야 한다는 걸 모를 수 있어서 둔다.
window.pendingIssueQuarters = function() {
    const out = [];
    for (let q = 1; q <= 4; q++) {
        const rec = window.latestSubmittedIssue(q); if (!rec) continue;
        const d = window.issueSnapshotDiff(rec.snap, window.issueSnapshot(q));
        if (!d.same) out.push({ q, rec, d });
    }
    return out;
};
const otherQuartersHtml = q => window.pendingIssueQuarters().filter(p => p.q !== q).map(p =>
    `<div class="small text-danger mt-1"><i class="bi bi-exclamation-circle"></i> ${p.q}분기도 마지막 발행(${issTime(p.rec.at[p.rec.at.length - 1])}) 뒤 ${diffText(p.d)} — <button class="btn btn-sm btn-outline-danger py-0" onclick="setQTab(${p.q})">${p.q}분기로 바꾸기</button> 뒤 [서류 발행]</div>`).join('');

// ── 화면: 발행 상태 줄 ──────────────────────────────────────────────────────
window.renderIssueStatus = function() {
    const box = window.$ && window.$('issStatus'); if (!box) return;
    const q = window.gQ;
    const others = otherQuartersHtml(q);
    const rec = window.latestSubmittedIssue(q);
    if (!rec) {
        box.innerHTML = `<span class="small text-muted"><i class="bi bi-clock-history"></i> ${q}분기 발행 기록 없음 — [서류 발행]을 누르면 첫 발행으로 기록됩니다.</span>` + others;
        return;
    }
    const d = window.issueSnapshotDiff(rec.snap, window.issueSnapshot(q));
    const when = issTime(rec.at[rec.at.length - 1]);
    box.innerHTML = d.same
        ? `<span class="small text-success"><i class="bi bi-check-circle"></i> ${q}분기 마지막 발행 ${when} 이후 바뀐 금액이 없습니다.</span>`
        : `<span class="small text-danger fw-bold"><i class="bi bi-exclamation-triangle"></i> ${q}분기 마지막 발행 ${when} 이후 ${diffText(d)} — 이미 낸 서류와 다릅니다. [서류 발행]을 누르면 정정 서류가 함께 만들어집니다.</span>`;
    box.innerHTML += others;
};

// ── 화면: [발행 이력] 탭 ────────────────────────────────────────────────────
window.renderIssueLog = function() {
    const body = window.$ && window.$('prev_iss'); if (!body) return;
    const log = (window.issueLog || []).slice().reverse();
    if (!log.length) { body.innerHTML = `<tr><td colspan="6" class="py-5 text-muted bg-light">아직 발행 기록이 없습니다. [서류 발행]을 누르면 여기에 쌓입니다.</td></tr>`; return; }
    const now = {};
    body.innerHTML = log.map(r => {
        now[r.q] = now[r.q] || window.issueSnapshot(r.q);
        const d = window.issueSnapshotDiff(r.snap, now[r.q]);
        // 가장 최근 기준 발행이 지금과 다르면 아직 안 낸 변경이 있다는 뜻 — 다음 발행 때 정정 서류가 나간다
        const isBase = window.latestSubmittedIssue(r.q) === r;
        const diff = d.same ? '<span class="text-success">없음</span>'
            : `<span class="text-danger fw-bold">학생 ${d.students}명 / 강좌 ${d.changed.length}건</span>${isBase ? '<div class="small text-danger">다음 발행 때 정정 서류가 나갑니다</div>' : ''}`;
        const kindBadge = r.kind === '정정' ? ' <span class="badge bg-danger-subtle text-danger border border-danger">정정 포함</span>' : '';
        const manual = r.manual ? ' <span class="badge bg-light text-secondary border" title="[기존에 낸 서류 등록]으로 만든 기록(파일은 만들지 않음)">등록</span>' : '';
        const what = r.form === 'SET'
            ? `제출 서류${kindBadge}${manual}`
            : `${window.ISSUE_FORMS[r.form] || r.form}${issFilterLabel(r.form, r.filter) ? ` <span class="small text-muted">(${issFilterLabel(r.form, r.filter)})</span>` : ''}${r.kind === '정정' ? ' <span class="badge bg-danger-subtle text-danger border border-danger">정정</span>' : ''}${manual} <span class="small text-muted">(이전 방식)</span>`;
        const btn = (doc, label, title) => `<button class="btn btn-sm btn-outline-primary py-0" onclick="window.runExport(this, () => window.redownloadIssue('${r.id}'${doc ? `, '${doc}'` : ''}))" title="${title}">${label}</button>`;
        const files = r.form === 'SET'
            ? ISSUE_DOCS.filter(([k]) => r.docs && r.docs[k]).map(([k, label]) => btn(k,
                k === 'REFUND' && r.kind === '정정' ? (r.docs.REFUND.nBase ? '환불·정정' : '정정 서류') : label,
                `${window.escHtml(r.docs[k].file)} — 그때 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)`)).join(' ')
            : btn(null, '다시 받기', '그때 서식에 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)');
        const st = r.status === '미제출'
            ? `<span class="badge bg-light text-secondary border">빠짐</span> <button class="btn btn-sm btn-link py-0" onclick="window.toggleIssueStatus('${r.id}')">기준으로 되돌리기</button>`
            : `<button class="btn btn-sm btn-link text-secondary py-0" onclick="window.toggleIssueStatus('${r.id}')" title="결재에 쓰지 않은 발행이면 비교 기준에서 뺍니다(기록은 남음)">기준에서 빼기</button>`;
        return `<tr${r.status === '미제출' ? ' class="text-muted"' : ''}><td>${r.q}분기</td><td class="text-start">${what}</td>` +
            `<td>${issTime(r.at[0])}${r.at.length > 1 ? `<div class="small text-muted" title="숫자가 같아 새 기록 없이 시각만 더했습니다">같은 숫자로 ${r.at.length - 1}번 더 받음 (마지막 ${issTime(r.at[r.at.length - 1]).slice(5)})</div>` : ''}</td>` +
            `<td>${diff}</td><td class="text-nowrap text-start">${r.manual && r.form === 'SET' ? '<span class="small text-muted">파일 없음(등록)</span> ' : ''}${files}</td><td class="text-nowrap">${st}</td></tr>`;
    }).join('');
};

window.toggleIssueStatus = function(id) {
    const r = (window.issueLog || []).find(x => x.id === id); if (!r) return;
    r.status = r.status === '미제출' ? '제출' : '미제출';
    if (typeof window.save === 'function') window.save();
    window.renderIssueLog(); if (typeof window.renderPreviewRef === "function") window.renderPreviewRef();
    window.renderIssueStatus();
};

// 그때 파일 다시 받기 — 저장된 숫자 그대로 만든다(서식 코드가 바뀌어도 그때 숫자가 나온다). 새 기록은 만들지 않는다.
window.redownloadIssue = async function(id, doc) {
    const r = (window.issueLog || []).find(x => x.id === id); if (!r) return;
    const stamp = issTime(r.at[0]).replace(/[-: ]/g, '').slice(2, 12);
    if (r.form === 'SET') {
        const d = r.docs && r.docs[doc]; if (!d) return;
        return window.XL.download({ sheets: d.sheets }, d.file.replace(/\.xlsx$/, `_발행${stamp}.xlsx`));
    }
    const base = (r.file || `${r.q}분기_${window.ISSUE_FORMS[r.form]}.xlsx`).replace(/\.xlsx$/, '');
    const name = `${base}_발행${stamp}.xlsx`;
    const sh0 = (r.sheets || [])[0];
    if (sh0 && !sh0.columns && sh0.rows && sh0.rows[0] && '* 학과' in sh0.rows[0]) {   // 예전 수납요구서(꾸미지 않은 표)
        const wb = XLSX.utils.book_new();
        r.sheets.forEach(sh => {
            const ws = XLSX.utils.json_to_sheet(sh.rows);
            ws['!cols'] = [{ wch: 16 }, { wch: 7 }, { wch: 6 }, { wch: 7 }, { wch: 10 }, { wch: 12 }];
            XLSX.utils.book_append_sheet(wb, ws, sh.name);
        });
        XLSX.writeFile(wb, name);
        return;
    }
    return window.XL.download({ sheets: r.sheets }, name);
};

// 이 기능 이전에 이미 낸 분기(1~3분기 등): 사용자가 "지금 화면 숫자 = 그때 낸 숫자"라고 확인할 때만 기록한다.
// 파일은 만들지 않고, 세 서류의 지금 숫자를 '등록' 기록으로 남긴다. 정정 서류는 만들지 않는다.
window.recordCurrentAsIssued = async function() {
    const q = window.gQ;
    const ok = await window.showConfirm(
        `${q}분기의 지금 숫자를 '이미 낸 서류'로 등록합니다.\n\n` +
        `· 대상: 수납요구서, 교육비 청구서, 환불 이력서\n` +
        `· 파일은 만들지 않고 기록만 남깁니다. 다음 [서류 발행] 때 이 숫자와 비교해 정정 서류를 만듭니다.\n\n` +
        `⚠ 이 분기 서류를 낸 뒤에 조정·환불·요금 수정을 한 적이 있다면 지금 숫자는 그때 낸 숫자와 다릅니다. 그런 경우에는 등록하지 마세요.\n\n등록할까요?`);
    if (!ok) return;
    if (typeof window.buildEduTabs === 'function') window.buildEduTabs();
    const set = window.buildIssueSet(q);
    if (!set.files.length && !set.corr) return window.showAlert(`${q}분기에 등록할 서류가 없습니다.`);
    // 정정 서류는 "발행 → 발행" 사이에만 만든다. 등록은 그때 낸 숫자를 적어 두는 것뿐이다.
    set.corr = null;
    set.files = set.files.map(f => f.doc === 'REFUND' ? { ...f, sheets: f.sheets.slice(0, f.nBase), file: window.issueFileName('REFUND', q) } : f)
        .filter(f => f.sheets.length);
    const before = (window.issueLog || []).length;
    window.recordIssueSet(set, { manual: true });
    window.renderIssueLog(); window.renderIssueStatus(); if (typeof window.renderPreviewRef === "function") window.renderPreviewRef();
    window.showAlert(window.issueLog.length > before
        ? `✅ ${q}분기 서류를 '이미 낸 서류'로 등록했습니다.`
        : `${q}분기는 이미 같은 숫자로 기록돼 있어 시각만 더했습니다.`);
};

// ==========================================================================
// 정정 서류 — "기준 기록 → 이번 발행" (설계_발행이력.md 3-3, 설계메모 결정 2·3)
//   · 시트: 정정대조표 / 과오납반환·추가징수 / 새 환불·취소 / 수납요구서정정 / 교육비청구서정정
//   ⚠ 금액을 계산하지 않는다. 기록된 스냅샷과 지금 스냅샷(엔진 결과)의 뺄셈만 한다.
// ==========================================================================
const SNAP_I = { bill: [2, 3, 4], cho3: [5, 6, 7], free: [8, 9, 10], self: [11, 12, 13] };
const snapSum = (r, k) => r ? SNAP_I[k].reduce((a, i) => a + (r[i] || 0), 0) : 0;

window.buildCorrectionModel = function(rec, q, curInvoiceRows = null) {
    const cur = window.issueSnapshot(q);
    const d = window.issueSnapshotDiff(rec.snap, cur);
    const nameOf = id => (cur.names[id] || (rec.snap.names || {})[id] || [id, '']);
    const baseWhen = issTime(rec.at[rec.at.length - 1]);
    const sub = `${q}분기 · 당초 = ${baseWhen} 발행(${issDesc(rec)}) · 정정 = 이번 발행 · 단위: 원`;

    // 1) 정정대조표 — 학생·강좌별 당초 → 정정
    const trio = (k, label, tone) => [
        { key: `${k}_b`, group: label, label: '당초', type: 'num', tone, width: 11 },
        { key: `${k}_a`, group: label, label: '정정', type: 'num', tone, width: 11 },
        { key: `${k}_d`, group: label, label: '증감', type: 'num', tone, width: 10 },
    ];
    const cmpRows = d.changed.slice()
        .sort((x, y) => String(nameOf(x.id)[0]).localeCompare(String(nameOf(y.id)[0])) || x.c.localeCompare(y.c))
        .map(ch => {
            const row = { '학적': nameOf(ch.id)[0], '이름': nameOf(ch.id)[1], '강좌명': ch.c };
            ['bill', 'cho3', 'free', 'self'].forEach(k => {
                const b = snapSum(ch.before, k), a = snapSum(ch.after, k);
                row[`${k}_b`] = b; row[`${k}_a`] = a; row[`${k}_d`] = a - b;
            });
            return row;
        });

    // 2) 과오납 반환·추가 징수 — 학생별 자부담 증감
    const byStu = {};
    d.changed.forEach(ch => {
        const s = byStu[ch.id] = byStu[ch.id] || { dp: nameOf(ch.id)[0], nm: nameOf(ch.id)[1], courses: [], b: 0, a: 0 };
        s.courses.push(ch.c); s.b += snapSum(ch.before, 'self'); s.a += snapSum(ch.after, 'self');
    });
    const payRows = Object.values(byStu).filter(s => s.a !== s.b)
        .sort((x, y) => String(x.dp).localeCompare(String(y.dp)))
        .map(s => ({
            '학적': s.dp, '이름': s.nm, '관련 강좌': s.courses.join(', '),
            '자부담_당초': s.b, '자부담_정정': s.a,
            '반환': s.a < s.b ? s.b - s.a : 0, '추가징수': s.a > s.b ? s.a - s.b : 0,
        }));

    // 3) 새 환불·취소 — 당초 발행 이후 생기거나 지워진 환불 건
    const refRow = (r, kind) => ({
        '구분': kind, '학적': nameOf(r[0])[0], '이름': nameOf(r[0])[1], '강좌명': r[1],
        '사유': window.refTyName ? window.refTyName({ ty: r[3], sessIdx: r[4], ah: r[5] }) : r[3],
        '수강료': r[7], '교재비': r[8], '재료비': r[9], '합계': r[7] + r[8] + r[9],
    });
    const newRows = d.refundsAdded.map(r => refRow(r, '새 환불')).concat(d.refundsRemoved.map(r => refRow(r, '지워진 환불')));

    const T = { key: '학적', label: '학적', type: 'text', width: 9 };
    const N = { key: '이름', label: '이름', type: 'text', width: 10 };
    const sheets = [
        { name: '정정대조표', title: '방과후학교 정정 대조표', sub,
          columns: [T, N, { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
              ...trio('bill', '청구액', 'base'), ...trio('cho3', '초3 지원금', 'cho3'), ...trio('free', '자유수강권', 'free'), ...trio('self', '자부담', 'self')],
          rows: cmpRows, total: { label: '합계' }, freezeCols: 3,
          emptyText: '당초 발행 이후 금액이 바뀐 학생·강좌가 없습니다.',
          notes: ['· 증감 = 정정 − 당초. 청구액이 줄어든 것은 환불·감액 조정, 지원금·자부담 사이 이동은 지원금 배분이 바뀐 결과입니다.',
                  '· 어느 줄이든 청구액 = 초3 + 자유 + 자부담입니다.'] },
        { name: '과오납반환·추가징수', title: '수익자부담금 과오납 반환·추가 징수 명세', sub,
          columns: [T, N, { key: '관련 강좌', label: '관련 강좌', type: 'text', align: 'left', width: 26 },
              { key: '자부담_당초', label: '당초', group: '자부담', type: 'num', tone: 'self', width: 11 },
              { key: '자부담_정정', label: '정정', group: '자부담', type: 'num', tone: 'self', width: 11 },
              { key: '반환', label: '반환(학부모에게)', type: 'num', width: 13 },
              { key: '추가징수', label: '추가 징수', type: 'num', width: 11 }],
          rows: payRows, total: { label: '합계' }, freezeCols: 2, portrait: true,
          emptyText: '자부담이 바뀐 학생이 없습니다.',
          notes: ['· 반환은 이미 받은 수익자부담금 중 돌려줄 금액, 추가 징수는 더 받아야 할 금액입니다(K-에듀파인 과오납 반환·추가 수납).'] },
        { name: '새 환불·취소', title: '당초 발행 이후의 환불 변동', sub,
          columns: [{ key: '구분', label: '구분', type: 'text', width: 10 }, T, N,
              { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
              { key: '사유', label: '사유', type: 'text', align: 'left', width: 20 },
              { key: '수강료', label: '수강료', group: '환불액', type: 'num', width: 11 },
              { key: '교재비', label: '교재비', group: '환불액', type: 'num', width: 11 },
              { key: '재료비', label: '재료비', group: '환불액', type: 'num', width: 10 },
              { key: '합계', label: '합계', group: '환불액', type: 'num', width: 11 }],
          rows: newRows, total: { label: '합계' }, freezeCols: 3,
          emptyText: '당초 발행 이후 새로 생기거나 지워진 환불이 없습니다.',
          notes: ['· 학부모에게 실제로 돌려줄 돈은 [과오납반환·추가징수] 시트를 기준으로 하세요. 환불 한 건이 어느 예산에서 나갔는지는 이 파일 앞쪽의 환불 이력서 시트에 있습니다.'] },
        ...window.extraCorrectionSheets(rec, q, sub, curInvoiceRows),
    ];
    return { sheets, diff: d };
};

const deptOf = c => String(c).replace(/\s*\([A-Za-z가-힣0-9]+\)$/, '').trim();

// 수납요구서정정 시트 행: 부서·항목별 당초 → 정정(바뀐 것만)
window.eduCorrectionRows = function(baseSnap, curSnap) {
    const is3D = window.SysSet && window.SysSet.accType === 'SEPARATED';
    const items = [['수강료', 11], ['교재비', 12]].concat(is3D ? [['재료비', 13]] : []);
    const acc = {};
    const add = (snap, side) => snap.rows.forEach(r => items.forEach(([it, i]) => {
        const k = `${deptOf(r[1])}|${it}`;
        const a = acc[k] = acc[k] || { dept: deptOf(r[1]), item: it, b: 0, a: 0, stu: {} };
        a[side] += r[i] || 0;
        const s = a.stu[r[0]] = a.stu[r[0]] || { b: 0, a: 0 };
        s[side] += r[i] || 0;
    }));
    add(baseSnap, 'b'); add(curSnap, 'a');
    const order = Object.fromEntries(items.map(([it], i) => [it, i]));
    return Object.values(acc).filter(x => x.a !== x.b)
        .sort((x, y) => x.dept.localeCompare(y.dept) || order[x.item] - order[y.item])
        .map(x => ({ '부서(학과)': x.dept, '항목': x.item, '당초 요구액': x.b, '정정 요구액': x.a, '증감': x.a - x.b,
            '대상 인원': Object.values(x.stu).filter(s => s.a !== s.b).length }));
};

// 교육비청구서정정 시트 행: 부서별, 기준 청구서 행 → 지금 청구서 행
const INV_PARTS = [['원가', '원가_수강료(계)'], ['초3공제', '초3공제_수강료(계)'], ['자유공제', '자유공제_수강료(계)'], ['자부담', '자부담_최종청구(계)']];
window.invoiceCorrectionRows = function(baseRows, curRows) {
    const mb = new Map((baseRows || []).map(r => [r['부서명'], r])), ma = new Map((curRows || []).map(r => [r['부서명'], r]));
    const out = [];
    [...new Set([...mb.keys(), ...ma.keys()])].sort().forEach(dept => {
        const b = mb.get(dept) || {}, a = ma.get(dept) || {};
        const row = { '부서명': dept, '인원_b': b['청구인원'] || 0, '인원_a': a['청구인원'] || 0 };
        let changed = row['인원_b'] !== row['인원_a'];
        INV_PARTS.forEach(([p, sumKey]) => {
            row[`${p}_b`] = b[sumKey] || 0; row[`${p}_a`] = a[sumKey] || 0; row[`${p}_d`] = row[`${p}_a`] - row[`${p}_b`];
            row[`${p}_i`] = (a[`${p}_강사료`] || 0) - (b[`${p}_강사료`] || 0);
            row[`${p}_m`] = (a[`${p}_수용비`] || 0) - (b[`${p}_수용비`] || 0);
            if (row[`${p}_d`] || row[`${p}_i`] || row[`${p}_m`]) changed = true;
        });
        if (changed) out.push(row);
    });
    return out;
};

// 서식별 정정 요약.
//   · 수납요구서정정 — 수납요구서는 학생별 자부담(수강료·교재비, 3D면 재료비)을 부서별로 모은 것이라
//     스냅샷에서 정확히 다시 만들 수 있다. 늘 넣는다.
//   · 교육비청구서정정 — 강사료·수용비는 그때의 강좌요금표 비율로 나뉘므로 스냅샷으로는 정확히 못 만든다.
//     그래서 기준 기록에 그때 찍힌 분기 합산 청구서가 있을 때만 넣고, 지금 쪽은 이번 청구서를 그대로 쓴다.
window.extraCorrectionSheets = function(rec, q, sub, curInvoiceRows) {
    const cur = window.issueSnapshot(q);
    const out = [{
        name: '수납요구서정정', title: 'K-에듀파인 수납요구서 정정 요약', sub, portrait: true,
        columns: [
            { key: '부서(학과)', label: '부서(학과)', type: 'text', align: 'left', width: 18 },
            { key: '항목', label: '항목', type: 'text', width: 8 },
            { key: '당초 요구액', label: '당초 요구액', type: 'num', tone: 'self', width: 13 },
            { key: '정정 요구액', label: '정정 요구액', type: 'num', tone: 'self', width: 13 },
            { key: '증감', label: '증감', type: 'num', tone: 'self', width: 12 },
            { key: '대상 인원', label: '대상 인원', type: 'int', width: 9 },
        ],
        rows: window.eduCorrectionRows(rec.snap, cur), total: { label: '합계' }, freezeCols: 2,
        emptyText: '수납 요구액이 바뀐 부서·항목이 없습니다.',
        notes: ['· 수납요구서는 자부담(수익자부담) 기준이므로, 증감 합계는 [과오납반환·추가징수]의 추가 징수 − 반환과 같습니다(재료비는 재료비 분리 회계일 때만).'],
    }];
    const baseRows = baseInvoiceRows(rec);
    if (baseRows && curInvoiceRows) {
        const grp = (p, label, tone) => [
            { key: `${p}_b`, group: label, label: '당초(계)', type: 'num', tone, width: 11 },
            { key: `${p}_a`, group: label, label: '정정(계)', type: 'num', tone, width: 11 },
            { key: `${p}_d`, group: label, label: '증감(계)', type: 'num', tone, width: 10 },
            { key: `${p}_i`, group: label, label: '강사료 증감', type: 'num', tone, width: 10 },
            { key: `${p}_m`, group: label, label: '수용비 증감', type: 'num', tone, width: 10 },
        ];
        out.push({
            name: '교육비청구서정정', title: '교육비 청구서(업체) 정정 요약 — 분기 합산', sub,
            columns: [
                { key: '부서명', label: '부서명', type: 'text', align: 'left', width: 16 },
                { key: '인원_b', group: '청구인원', label: '당초', type: 'num', width: 7 },
                { key: '인원_a', group: '청구인원', label: '정정', type: 'num', width: 7 },
                ...grp('원가', '수강료 원가', 'base'), ...grp('초3공제', '초3 공제', 'cho3'), ...grp('자유공제', '자유 공제', 'free'), ...grp('자부담', '자부담(수납액)', 'self'),
            ],
            rows: window.invoiceCorrectionRows(baseRows, curInvoiceRows), total: { label: '합계' }, freezeCols: 1,
            emptyText: '청구액이 바뀐 부서가 없습니다.',
            notes: ['· 당초 = 그때 발행한 교육비 청구서(분기 합산)에 찍힌 숫자, 정정 = 이번 청구서. 강사료·수용비 몫은 강좌요금표 비율로 나뉩니다.'],
        });
    }
    return out;
};
