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
window.recordIssue = function({ form, q, filter = 'ALL', file, model, kind = '원본', baseId = null, formSheets = null }) {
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
            kind, baseId,                       // '원본' | '정정'(baseId = 비교 기준이었던 기록)
            // 정정 기록은 sheets에 정정 서식이 들어가므로, 그 순간의 '그 서식 숫자'를 따로 둔다(다음 정정의 당초).
            formSheets: kind === '정정' ? (formSheets ? JSON.parse(JSON.stringify(formSheets)) : null) : undefined,
            ver: window.APP_VERSION || '', hash, snap, sheets,
        };
        window.issueLog.push(rec);
        if (typeof window.logActivity === 'function') {
            window.logActivity(`발행 기록: ${q}분기 ${window.ISSUE_FORMS[form]}${issFilterLabel(form, filter) ? ' (' + issFilterLabel(form, filter) + ')' : ''}${kind === '정정' ? ' 정정' : ''}`);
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
            : `<span class="small text-danger fw-bold"><i class="bi bi-exclamation-triangle"></i> 마지막 발행 ${when} 이후 바뀐 학생 ${d.students}명 (강좌 ${d.changed.length}건${d.refundsAdded.length ? `, 새 환불 ${d.refundsAdded.length}건` : ''}${d.refundsRemoved.length ? `, 지워진 환불 ${d.refundsRemoved.length}건` : ''}) — 이미 낸 서류와 다릅니다.</span>` +
              ` <button class="btn btn-sm btn-danger py-0 ms-2" onclick="window.runExport(this, () => window.exCorrection('${f}'))" title="지난 발행 → 지금의 차이를 정정대조표·과오납 반환/추가 징수·새 환불 시트로 만듭니다. 만든 정정 서식이 다음 비교의 기준이 됩니다."><i class="bi bi-file-earmark-diff"></i> 정정 서식 생성</button>`;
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
        const kindBadge = r.kind === '정정' ? ' <span class="badge bg-danger-subtle text-danger border border-danger">정정</span>' : '';
        return `<tr><td>${r.q}분기</td><td class="text-start">${window.ISSUE_FORMS[r.form] || r.form}${fl ? ` <span class="small text-muted">(${fl})</span>` : ''}${kindBadge}</td>` +
            `<td>${issTime(r.at[0])}</td><td>${r.at.length > 1 ? `${r.at.length - 1}회 (마지막 ${issTime(r.at[r.at.length - 1])})` : '-'}</td>` +
            `<td>${st}</td><td>${diff}</td><td class="text-start small">${window.escHtml(r.file || '')}</td>` +
            `<td class="text-nowrap"><button class="btn btn-sm btn-outline-primary py-0" onclick="window.redownloadIssue('${r.id}')" title="그때 서식에 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)">다시 받기</button> ` +
            (d.same ? '' : `<button class="btn btn-sm btn-outline-danger py-0" onclick="window.exCompareIssue('${r.id}')" title="이 기록 → 지금의 차이를 참고용 정정 서식으로 받습니다(기록은 만들지 않음)">이 기록과 비교</button> `) +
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
    if (r.form === 'EDU' && r.kind !== '정정') {   // 수납요구서 원본은 에듀파인 양식(SheetJS) 그대로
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

// ==========================================================================
// 2단계: 정정 서식 — "지난 발행 → 지금" (설계_발행이력.md 3-3, 설계메모 결정 2·3)
//   · 기준은 그 서식·분기의 가장 최근 '제출' 기록이다.
//   · 정정 서식을 만드는 것도 발행이다. 그 순간의 스냅샷이 새 기록(구분 '정정')이 되어 다음 비교의 기준이 된다.
//   · 시트: 정정대조표 / 과오납반환·추가징수 / 새 환불·취소
//   ⚠ 금액을 계산하지 않는다. 기록된 스냅샷과 지금 스냅샷(엔진 결과)의 뺄셈만 한다.
// ==========================================================================
const SNAP_I = { bill: [2, 3, 4], cho3: [5, 6, 7], free: [8, 9, 10], self: [11, 12, 13] };
const snapSum = (r, k) => r ? SNAP_I[k].reduce((a, i) => a + (r[i] || 0), 0) : 0;

window.buildCorrectionModel = function(rec, q, curInvoiceSheets = null) {
    const cur = window.issueSnapshot(q);
    const d = window.issueSnapshotDiff(rec.snap, cur);
    const nameOf = id => (cur.names[id] || (rec.snap.names || {})[id] || [id, '']);
    const baseWhen = issTime(rec.at[rec.at.length - 1]);
    const fl = issFilterLabel(rec.form, rec.filter);
    const sub = `${q}분기 · 당초 = ${baseWhen} 발행(${window.ISSUE_FORMS[rec.form]}${fl ? ' ' + fl : ''}) · 정정 = 지금 계산 · 단위: 원`;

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
          notes: ['· 학부모에게 실제로 돌려줄 돈은 [과오납반환·추가징수] 시트를 기준으로 하세요. 환불 한 건이 어느 예산에서 나갔는지는 환불 이력서에 있습니다.'] },
    ];
    // 3단계: 서식별 정정 요약(수납요구서정정, 기준이 청구서면 교육비청구서정정)
    if (typeof window.extraCorrectionSheets === 'function') sheets.push(...window.extraCorrectionSheets(rec, q, sub, curInvoiceSheets));
    return { sheets, diff: d };
};

// 서식 탭의 [정정 서식 생성] — 가장 최근 '제출' 기록 대비. 만든 정정 서식도 발행으로 기록한다.
window.exCorrection = function(form) {
    const q = window.gQ;
    const filter = form === 'INVOICE' ? String(window.val('p_sInvoice') || 'ALL') : 'ALL';
    const rec = window.latestSubmittedIssue(form, q, filter);
    if (!rec) return window.showAlert('이 서식은 아직 발행 기록이 없습니다. 먼저 [엑셀 파일 생성]으로 원본을 내 주세요.');
    const nowForm = window.currentFormModel(form, q, filter);   // 지금 그 서식의 숫자(정정 기록에 함께 둔다)
    const { sheets, diff } = window.buildCorrectionModel(rec, q, form === 'INVOICE' ? nowForm : null);
    if (diff.same) return window.showAlert('마지막 발행 이후 바뀐 금액이 없어 정정할 것이 없습니다.');
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const file = `${q}분기_${window.ISSUE_FORMS[form].replace(/\s/g, '')}_정정_${p(d.getMonth() + 1)}${p(d.getDate())}.xlsx`;
    window.recordIssue({ form, q, filter, file, model: { sheets }, kind: '정정', baseId: rec.id, formSheets: nowForm });
    if (window.__issueNoFile) return;
    return window.XL.download({ sheets }, file);
};

// [발행 이력]의 [이 기록과 비교] — 고른 기록 대비 정정 서식을 참고용으로 받는다(기록은 만들지 않는다).
window.exCompareIssue = async function(id) {
    const rec = (window.issueLog || []).find(x => x.id === id); if (!rec) return;
    const { sheets, diff } = window.buildCorrectionModel(rec, rec.q, rec.form === 'INVOICE' ? window.currentFormModel('INVOICE', rec.q, rec.filter) : null);
    if (diff.same) return window.showAlert('이 기록과 지금 사이에 바뀐 금액이 없습니다.');
    sheets.forEach(sh => { sh.title = `(참고용) ${sh.title}`; });
    return window.XL.download({ sheets }, `${rec.q}분기_${window.ISSUE_FORMS[rec.form].replace(/\s/g, '')}_비교_참고용.xlsx`);
};

// ==========================================================================
// 3단계: 서식별 정정 요약 (설계_발행이력.md 3-3)
//   · 수납요구서정정 — 부서·항목별 자부담 요구액 당초 → 정정. 수납요구서는 학생별 자부담(수강료·교재비,
//     3D면 재료비)을 부서별로 모은 것이라 스냅샷에서 정확히 다시 만들 수 있다.
//   · 교육비청구서정정 — 부서별 원가·초3·자유·자부담 × 계·강사료·수용비. 강사료·수용비는 그때의
//     강좌요금표 비율로 나뉘므로 스냅샷으로는 정확히 못 만든다. 그래서 기준 기록이 청구서일 때만
//     (그때 찍힌 청구서 숫자가 있을 때만) 넣고, 지금 쪽은 지금 청구서를 그대로 만들어 비교한다.
// ==========================================================================

// 지금 장부로 서식 모델을 만든다 — 파일도 기록도 만들지 않는다(export 함수를 그대로 돌리고 모델만 붙잡는다).
window.currentFormModel = function(form, q, filter = 'ALL') {
    let captured = null;
    const saved = { rec: window.recordIssue, nf: window.__issueNoFile, alert: window.showAlert, gQ: window.gQ, val: window.val };
    window.recordIssue = o => { captured = JSON.parse(JSON.stringify((o.model && o.model.sheets) || [])); return null; };
    window.__issueNoFile = true;
    window.showAlert = () => {};
    window.gQ = q;
    try {
        if (form === 'EDU') { window.buildEduTabs(); window.exEdu(); }
        else if (form === 'INVOICE') { window.val = id => (id === 'p_sInvoice' ? String(filter) : saved.val(id)); window.exInvoice(); }
        else if (form === 'REFUND') window.exRef();
    } finally {
        window.recordIssue = saved.rec; window.__issueNoFile = saved.nf; window.showAlert = saved.alert;
        window.gQ = saved.gQ; window.val = saved.val;
        if (form === 'EDU' && typeof window.buildEduTabs === 'function') window.buildEduTabs();   // 화면 캐시를 원래 분기로
    }
    return captured;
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
const INV_PARTS = [['원가', '원가_수강료(계)', '원가'], ['초3공제', '초3공제_수강료(계)', '초3 공제'], ['자유공제', '자유공제_수강료(계)', '자유 공제'], ['자부담', '자부담_최종청구(계)', '자부담']];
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

// 기준 기록에서 '그때 찍힌 그 서식의 숫자'를 꺼낸다(원본이면 sheets, 정정이면 함께 저장한 formSheets)
const formSheetsOf = rec => rec.formSheets || (rec.kind !== '정정' ? rec.sheets : null);

window.extraCorrectionSheets = function(rec, q, sub, curInvoiceSheets) {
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
    const baseForm = rec.form === 'INVOICE' ? formSheetsOf(rec) : null;
    if (baseForm && curInvoiceSheets) {
        const grp = (p, label, tone) => [
            { key: `${p}_b`, group: label, label: '당초(계)', type: 'num', tone, width: 11 },
            { key: `${p}_a`, group: label, label: '정정(계)', type: 'num', tone, width: 11 },
            { key: `${p}_d`, group: label, label: '증감(계)', type: 'num', tone, width: 10 },
            { key: `${p}_i`, group: label, label: '강사료 증감', type: 'num', tone, width: 10 },
            { key: `${p}_m`, group: label, label: '수용비 증감', type: 'num', tone, width: 10 },
        ];
        out.push({
            name: '교육비청구서정정', title: '교육비 청구서(업체) 정정 요약', sub,
            columns: [
                { key: '부서명', label: '부서명', type: 'text', align: 'left', width: 16 },
                { key: '인원_b', group: '청구인원', label: '당초', type: 'num', width: 7 },
                { key: '인원_a', group: '청구인원', label: '정정', type: 'num', width: 7 },
                ...grp('원가', '수강료 원가', 'base'), ...grp('초3공제', '초3 공제', 'cho3'), ...grp('자유공제', '자유 공제', 'free'), ...grp('자부담', '자부담(수납액)', 'self'),
            ],
            rows: window.invoiceCorrectionRows(baseForm[0].rows, curInvoiceSheets[0].rows), total: { label: '합계' }, freezeCols: 1,
            emptyText: '청구액이 바뀐 부서가 없습니다.',
            notes: ['· 당초 = 그때 발행한 교육비 청구서에 찍힌 숫자, 정정 = 지금 청구서. 강사료·수용비 몫은 강좌요금표 비율로 나뉩니다.'],
        });
    }
    return out;
};
