/* ==========================================================================
   파일닉네임: app-issue.js
   기능설명: 발행 이력 (2026-12-01) — 설계: 설계_발행이력.md, ../v2027/2027_설계메모.md 결정 1~7·13

   [왜] 이 시스템은 화면 금액을 저장하지 않고 열 때마다 다시 계산한다(헌법 제7조). 그래서 "그때 낸
   서류의 숫자"를 알 방법이 없었다. 상계 학생이 환불을 나눠 할 때 중간에 낸 서류와 나중 환불 이력서가
   어긋난 실제 사례(2026-11-30 백업)가 계기다.

   [무엇을]
   · 수납요구서·교육비 청구서·환불 이력서의 [엑셀 파일 생성]을 누르는 순간이 곧 발행이다(결정 3).
     그때의 ① 그 분기 전체 스냅샷(학생·강좌별 청구액과 초3·자유·자부담) ② 서식에 찍힌 숫자 그대로
     (엑셀로 만든 행)를 기록한다(결정 4, 설계메모 4절 제안).
   · 숫자가 직전 기록과 같으면 새 기록 없이 발행 시각만 더한다(확인용으로 여러 번 받는 경우).
   · 기록은 지우지 않는다. 결재에 안 쓴 것은 사람이 "미제출"로 표시한다(결정 4).

   [어디에] window.issueLog. 장부와 같은 칸·같은 백업 파일에 들어가지만, 작업 기록(되돌리기) 대상이
   아니다 — 발행은 이미 일어난 사실이라 편집을 되돌려도 "그 서류를 냈다"는 기록은 남아야 한다.
   (app-db.js applyLoadedData·save·sysBackup 참고)

   ⚠ 이 파일은 금액을 계산하지 않는다. 엔진 결과(Hs)와 서식 모델을 옮겨 적을 뿐이다.
   ========================================================================== */
'use strict';

window.ISSUE_FORMS = { EDU: '에듀파인 수납요구서', INVOICE: '교육비 청구서', REFUND: '환불 이력서' };

const issFilterLabel = (form, filter) => (form === 'INVOICE' ? (filter === 'ALL' ? '분기 전체' : `${filter}차수만`) : '');
const issTime = iso => {
    const d = new Date(iso);
    if (isNaN(d)) return String(iso || '');
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// 그 분기 전체 스냅샷: 학생·강좌별 청구액과 3분할(항목별), 그리고 환불 건 목록.
// 세 서식이 같은 돈을 세 방향에서 보므로, 어느 서식을 내든 이것으로 '지난 발행 → 지금'을 비교한다.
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

const issSame = (form, q, filter) => r => r.form === form && r.q === q && r.filter === filter;

// 가장 최근 '제출' 기록 — "지난 발행 이후 바뀐 것"의 기준(미제출 기록은 기준에서 빠진다)
window.latestSubmittedIssue = function(form, q, filter) {
    const log = window.issueLog || [];
    for (let i = log.length - 1; i >= 0; i--) if (issSame(form, q, filter)(log[i]) && log[i].status !== '미제출') return log[i];
    return null;
};

// 발행 기록. export 함수(exEdu·exInvoice·exRef)가 파일을 만들기 직전에 부른다.
window.recordIssue = function({ form, q, filter = 'ALL', file, model }) {
    if (!window.ISSUE_FORMS[form]) return null;
    window.issueLog = window.issueLog || [];
    const snap = window.issueSnapshot(q);
    const sheets = JSON.parse(JSON.stringify((model && model.sheets) || []));
    const hash = JSON.stringify([snap.rows, snap.refunds, sheets]);
    const now = new Date().toISOString();
    let last = null;
    for (let i = window.issueLog.length - 1; i >= 0; i--) if (issSame(form, q, filter)(window.issueLog[i])) { last = window.issueLog[i]; break; }

    let rec;
    if (last && last.hash === hash) {
        last.at.push(now);                       // 같은 숫자 — 발행 시각만 더한다
        rec = last;
    } else {
        rec = {
            id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            form, q, filter: String(filter), file: file || '',
            at: [now], status: '제출', manual: !!window.__issueManual,
            ver: window.APP_VERSION || '', hash, snap, sheets,
        };
        window.issueLog.push(rec);
        if (typeof window.logActivity === 'function') {
            window.logActivity(`발행 기록: ${q}분기 ${window.ISSUE_FORMS[form]}${issFilterLabel(form, filter) ? ' (' + issFilterLabel(form, filter) + ')' : ''}`);
        }
    }
    if (typeof window.save === 'function') window.save();
    if (typeof window.renderIssueStatus === 'function') window.renderIssueStatus(form);
    return rec;
};

// ── 화면: 서식 탭의 발행 상태 줄 ────────────────────────────────────────────
window.renderIssueStatus = function(form) {
    const forms = form ? [form] : Object.keys(window.ISSUE_FORMS);
    forms.forEach(f => {
        const box = window.$ && window.$(`issStatus_${f}`); if (!box) return;
        const q = window.gQ;
        const filter = f === 'INVOICE' ? String(window.val('p_sInvoice') || 'ALL') : 'ALL';
        const rec = window.latestSubmittedIssue(f, q, filter);
        if (!rec) {
            box.innerHTML = `<span class="small text-muted"><i class="bi bi-clock-history"></i> ${q}분기 ${issFilterLabel(f, filter) ? issFilterLabel(f, filter) + ' ' : ''}발행 기록 없음 — [엑셀 파일 생성]을 누르면 첫 발행으로 기록됩니다.</span>`;
            return;
        }
        const d = window.issueSnapshotDiff(rec.snap, window.issueSnapshot(q));
        const when = issTime(rec.at[rec.at.length - 1]);
        box.innerHTML = d.same
            ? `<span class="small text-success"><i class="bi bi-check-circle"></i> 마지막 발행 ${when} 이후 바뀐 금액이 없습니다.</span>`
            : `<span class="small text-danger fw-bold"><i class="bi bi-exclamation-triangle"></i> 마지막 발행 ${when} 이후 바뀐 학생 ${d.students}명 (강좌 ${d.changed.length}건${d.refundsAdded.length ? `, 새 환불 ${d.refundsAdded.length}건` : ''}${d.refundsRemoved.length ? `, 지워진 환불 ${d.refundsRemoved.length}건` : ''}) — 이미 낸 서류와 다릅니다.</span>`;
    });
};

// ── 화면: [발행 이력] 탭 ────────────────────────────────────────────────────
window.renderIssueLog = function() {
    const body = window.$ && window.$('prev_iss'); if (!body) return;
    const log = (window.issueLog || []).slice().reverse();
    if (!log.length) { body.innerHTML = `<tr><td colspan="8" class="py-5 text-muted bg-light">아직 발행 기록이 없습니다. 5스텝 서식에서 [엑셀 파일 생성]을 누르면 여기에 쌓입니다.</td></tr>`; return; }
    const now = {};
    body.innerHTML = log.map(r => {
        now[r.q] = now[r.q] || window.issueSnapshot(r.q);
        const d = window.issueSnapshotDiff(r.snap, now[r.q]);
        const diff = d.same ? '<span class="text-success">같음</span>' : `<span class="text-danger fw-bold">학생 ${d.students}명 / 강좌 ${d.changed.length}건</span>`;
        const st = r.status === '미제출'
            ? '<span class="badge bg-light text-secondary border">미제출</span>'
            : `<span class="badge bg-primary">제출</span>${r.manual ? ' <span class="badge bg-light text-secondary border" title="[지금 숫자를 이미 낸 것으로 기록]으로 만든 기록">수동</span>' : ''}`;
        const fl = issFilterLabel(r.form, r.filter);
        return `<tr><td>${r.q}분기</td><td class="text-start">${window.ISSUE_FORMS[r.form] || r.form}${fl ? ` <span class="small text-muted">(${fl})</span>` : ''}</td>` +
            `<td>${issTime(r.at[0])}</td><td>${r.at.length > 1 ? `${r.at.length - 1}회 (마지막 ${issTime(r.at[r.at.length - 1])})` : '-'}</td>` +
            `<td>${st}</td><td>${diff}</td><td class="text-start small">${window.escHtml(r.file || '')}</td>` +
            `<td class="text-nowrap"><button class="btn btn-sm btn-outline-primary py-0" onclick="window.redownloadIssue('${r.id}')" title="그때 서식에 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)">다시 받기</button> ` +
            `<button class="btn btn-sm btn-outline-secondary py-0" onclick="window.toggleIssueStatus('${r.id}')">${r.status === '미제출' ? '제출로 표시' : '미제출로 표시'}</button></td></tr>`;
    }).join('');
};

window.toggleIssueStatus = function(id) {
    const r = (window.issueLog || []).find(x => x.id === id); if (!r) return;
    r.status = r.status === '미제출' ? '제출' : '미제출';
    if (typeof window.save === 'function') window.save();
    window.renderIssueLog();
    window.renderIssueStatus();
};

// 그때 서식 다시 받기 — 저장된 숫자 그대로 만든다(서식 코드가 바뀌어도 그때 숫자가 나온다). 새 기록은 만들지 않는다.
window.redownloadIssue = async function(id) {
    const r = (window.issueLog || []).find(x => x.id === id); if (!r) return;
    const base = (r.file || `${r.q}분기_${window.ISSUE_FORMS[r.form]}.xlsx`).replace(/\.xlsx$/, '');
    const name = `${base}_발행${issTime(r.at[0]).replace(/[-: ]/g, '').slice(2, 12)}.xlsx`;
    if (r.form === 'EDU') {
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

// 이 기능 이전에 이미 낸 분기: 사용자가 "지금 화면 숫자 = 그때 낸 숫자"라고 확인할 때만 기록한다.
// 파일은 만들지 않고(export 함수의 __issueNoFile), 세 서식의 지금 숫자를 '수동' 기록으로 남긴다.
window.recordCurrentAsIssued = async function() {
    const q = window.gQ;
    const ok = await window.showConfirm(
        `${q}분기의 지금 숫자를 '이미 낸 서류'로 기록합니다.\n\n` +
        `· 대상: 에듀파인 수납요구서, 교육비 청구서(분기 전체), 환불 이력서\n` +
        `· 파일은 만들지 않고 기록만 남깁니다.\n\n` +
        `⚠ 이 분기 서류를 낸 뒤에 조정·환불·요금 수정을 한 적이 있다면 지금 숫자는 그때 낸 숫자와 다릅니다. 그런 경우에는 기록하지 마세요.\n\n기록할까요?`);
    if (!ok) return;
    const saved = { alert: window.showAlert, val: window.val };
    const made = [];
    window.__issueNoFile = true; window.__issueManual = true;
    window.showAlert = () => {};
    try {
        if (typeof window.buildEduTabs === 'function') window.buildEduTabs();
        const before = (window.issueLog || []).length;
        window.exEdu(); if ((window.issueLog || []).length > before) made.push('수납요구서');
        window.val = id => (id === 'p_sInvoice' ? 'ALL' : saved.val(id));
        const b2 = window.issueLog.length; window.exInvoice(); if (window.issueLog.length > b2) made.push('교육비 청구서');
        window.val = saved.val;
        const b3 = window.issueLog.length; window.exRef(); if (window.issueLog.length > b3) made.push('환불 이력서');
    } finally {
        window.__issueNoFile = false; window.__issueManual = false;
        window.showAlert = saved.alert; window.val = saved.val;
    }
    window.renderIssueLog(); window.renderIssueStatus();
    window.showAlert(made.length
        ? `✅ ${q}분기 ${made.join(', ')}를 '이미 낸 서류'로 기록했습니다.\n(이미 같은 숫자로 기록돼 있던 서식은 새로 만들지 않았습니다.)`
        : `${q}분기에 새로 기록할 서식이 없습니다(내역이 없거나 이미 같은 숫자로 기록돼 있습니다).`);
};
