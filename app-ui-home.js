/* ==========================================================================
   파일닉네임: app-ui-home.js
   기능설명: [홈] 탭 (2026-11-30). 앱을 열면 늘 여기서 시작한다.
     · 빈 장부면 [시작하기] — 회계 유형 확인(환경설정) → 1스텝, 또는 튜토리얼
       (예전 첫 실행 웰컴 창을 대신한다. 회계 유형은 환경설정으로 옮겼다)
     · 튜토리얼 중이면 안내 띠 + [튜토리얼 마치기]
     · 장부 현황(위쪽에서 고른 분기), 마지막 백업 알림, 새 소식(updates.js), 도움말
   ⚠ 금액이 바뀐 업데이트 알림은 여기로 옮기지 않았다 — 지금처럼 팝업으로 띄워 [확인했습니다]를
     눌러야 닫힌다(app-utils.js checkCalcResultChanged). 홈을 안 보고 지나가도 놓치면 안 되기 때문이다.
   ========================================================================== */
'use strict';

const HOME_DAY = 24 * 60 * 60 * 1000;
const HOME_BACKUP_WARN_DAYS = 7;   // 마지막 백업이 이보다 오래되면 경고 색

window.homeShowAllNews = false;
window.homeUpdatedFrom = null;      // 버전이 바뀐 날(금액 변동 없음): 새 소식 카드 위에 "v… → v… 업데이트" 표시

// 홈의 장부 현황 숫자(테스트가 직접 부른다). q = 위쪽에서 고른 분기.
window.homeStats = function(q) {
    const E = (window.E || []).filter(e => e.q === q);
    const Hq = (window.Hs || []).filter(h => h.q === q);
    const sum = ks => Hq.reduce((a, h) => a + ks.reduce((s, k) => s + (h[k] || 0), 0), 0);
    const closed = Object.keys((window.SysSet || {}).closedSess || {}).filter(k => k.startsWith(q + '_')).map(k => +k.split('_')[1] + 1).sort((a, b) => a - b);
    return {
        courses: Object.keys(window.C || {}).filter(c => window.isCourseOpen(c, q)).length,
        students: new Set(E.map(e => window.uid(e.g, e.b, e.n, e.name))).size,
        enrolls: E.length,
        free: (window.F || []).length,
        cho3: sum(['tc', 'bc', 'mc']), freeAmt: sum(['tf', 'bf', 'mf']), self: sum(['finT', 'finB', 'finM']),
        closed,
    };
};
window.isLedgerEmpty = () => !Object.keys(window.M || {}).length && !Object.keys(window.C || {}).length && !(window.E || []).length && !(window.F || []).length;

window.goStep = function(n) {
    const btn = document.querySelector(`#myTab button[data-bs-target="#step${n}"]`);
    if (btn) btn.click();
};

// [튜토리얼 체험하기]: 실무 장부는 튜토리얼 칸과 따로 저장되므로(app-db.js slotKeyFor) 그대로 남는다.
window.startTutorial = async function() {
    const hasReal = !window.isLedgerEmpty();
    if (!(await window.showConfirm(hasReal
        ? '튜토리얼(가상 데이터)로 전환합니다.\n\n지금 실무 장부는 따로 그대로 보관되고, 튜토리얼을 마치면 다시 열립니다.'
        : '가상 데이터로 1~6스텝을 연습하는 튜토리얼을 시작합니다.\n튜토리얼을 마치면 이 화면으로 돌아옵니다.'))) return;
    window.tempAccType = (window.SysSet && window.SysSet.accType) || 'INTEGRATED';
    await window.startGateway('SANDBOX');
};

window.renderHome = function() {
    const $ = window.$;
    if (!$('homePane')) return;
    const esc = window.escHtml;
    const sandbox = !!(window.SysSet && window.SysSet.isSandbox);
    const empty = window.isLedgerEmpty();
    const q = window.gQ || 1;

    // ── 튜토리얼 중 안내
    $('homeSandbox').innerHTML = sandbox
        ? `<div class="alert alert-warning d-flex flex-wrap align-items-center gap-2 py-2 mb-3"><i class="bi bi-mortarboard-fill fs-5"></i>
            <div class="flex-grow-1"><strong>튜토리얼(가상 데이터) 중입니다.</strong> 실무 장부는 따로 그대로 보관돼 있습니다. 여기서 무엇을 해도 실무 장부는 바뀌지 않습니다.</div>
            <button class="btn btn-sm btn-dark fw-bold" onclick="exitSandboxAndReset()"><i class="bi bi-box-arrow-left"></i> 튜토리얼 마치고 실무 장부로</button></div>`
        : '';

    // ── 빈 장부: 시작하기 (예전 웰컴 창)
    $('homeStart').innerHTML = (!sandbox && empty)
        ? `<div class="card border-primary mb-3"><div class="card-header bg-primary text-white fw-bold"><i class="bi bi-rocket-takeoff-fill"></i> 우리 학교 장부 시작하기</div>
            <div class="card-body">
              <div class="mb-2"><span class="badge bg-primary me-1">1</span> 회계 유형: <strong>${esc(window.accTypeLabel(window.SysSet.accType))}</strong>
                <button class="btn btn-sm btn-outline-secondary py-0 ms-1" onclick="openSettings()"><i class="bi bi-gear-fill"></i> 환경설정에서 바꾸기</button>
                <div class="small text-danger ms-4 mt-1">부서를 등록하기 전에 정해 주세요. 부서를 등록한 뒤에는 바꿀 수 없습니다.</div></div>
              <div class="mb-3"><span class="badge bg-primary me-1">2</span> 1스텝에서 부서를 등록하면 장부가 시작됩니다.
                <button class="btn btn-sm btn-primary py-0 ms-1 fw-bold" onclick="goStep(1)">1스텝으로 가기 <i class="bi bi-arrow-right"></i></button></div>
              <div class="small text-muted border-top pt-2">처음이라면 <button class="btn btn-sm btn-outline-primary py-0" onclick="startTutorial()"><i class="bi bi-play-circle"></i> 튜토리얼로 먼저 체험하기</button> — 가상 데이터로 연습하고, 마치면 이 화면으로 돌아옵니다.
              · 다른 PC에서 쓰던 장부가 있으면 오른쪽 위 <strong>[복구]</strong>로 백업 파일을 불러오세요.</div>
            </div></div>`
        : '';

    // ── 장부 현황
    if (empty && !sandbox) {
        $('homeStatus').innerHTML = '<div class="text-muted small py-3 text-center">아직 장부가 비어 있습니다.</div>';
    } else {
        const s = window.homeStats(q);
        const tile = (label, v, cls = '') => `<div class="col-6 col-md-3"><div class="border rounded p-2 h-100 bg-light"><div class="small text-muted">${label}</div><div class="fs-5 fw-bold ${cls}">${v}</div></div></div>`;
        $('homeStatus').innerHTML = `<div class="row g-2 mb-2">`
            + tile('운영 강좌', s.courses + '개') + tile('수강생', s.students + '명') + tile('수강 건수', s.enrolls + '건') + tile('자유수강권 대상(연간)', s.free + '명')
            + tile('초3 지원', window.fmt(s.cho3) + '원', 'text-primary') + tile('자유수강권 지원', window.fmt(s.freeAmt) + '원', 'text-success') + tile('자부담(수납액)', window.fmt(s.self) + '원', 'text-danger')
            + tile('청구해서 잠긴 차수', s.closed.length ? s.closed.join('·') + '차' : '없음')
            + `</div><div class="small text-muted">금액은 4스텝 정산 결과 그대로입니다. 분기는 위쪽 분기 선택을 따릅니다.</div>`;
    }
    if ($('homeStatusQ')) $('homeStatusQ').textContent = `${q}분기`;
    // 💡 [2026-12-01] 서류를 낸 뒤 금액이 바뀐 분기 — 정정 서류를 내야 한다(app-issue.js)
    if (!sandbox && !empty && typeof window.pendingIssueQuarters === 'function') {
        const pend = window.pendingIssueQuarters();
        if (pend.length) $('homeStatus').innerHTML += `<div class="alert alert-danger py-2 mt-2 mb-0 small"><i class="bi bi-exclamation-triangle-fill"></i>
            <strong>이미 낸 서류와 달라진 분기가 있습니다:</strong> ${pend.map(p => `${p.q}분기(학생 ${p.d.students}명)`).join(', ')}
            — 그 분기를 고르고 5스텝 [서류 발행]을 누르면 정정 서류가 함께 나갑니다.
            <button class="btn btn-sm btn-danger py-0 ms-1" onclick="goStep(5)">5스텝으로</button></div>`;
    }
    // 💡 [2026-12-02] 청구한 뒤 금액이 바뀐 차수 — 다음 청구서에 '이전 차수 정정분'으로 실린다(app-issue.js)
    if (!sandbox && !empty && typeof window.pendingInvoiceCorrections === 'function') {
        const pc = window.pendingInvoiceCorrections(4);
        if (pc.length) $('homeStatus').innerHTML += `<div class="alert alert-warning py-2 mt-2 mb-0 small"><i class="bi bi-receipt"></i>
            <strong>청구한 뒤 금액이 바뀐 차수가 있습니다:</strong> ${[...new Set(pc.map(c => `${c.q}분기 ${c.s}차수`))].join(', ')}
            — 다음 [청구서 발행] 때 "이전 차수 정정분"으로 함께 실립니다.</div>`;
    }

    // ── 백업 알림 (튜토리얼 중에는 필요 없다)
    if (sandbox) {
        $('homeBackup').innerHTML = '<div class="small text-muted">튜토리얼(가상 데이터) 중에는 백업할 필요가 없습니다.</div>';
    } else if (empty) {
        $('homeBackup').innerHTML = '<div class="small text-muted">장부를 만들면 여기서 마지막 백업 날짜를 알려 드립니다.</div>';
    } else {
        const t = window.lastBackupAt;
        const days = t ? Math.floor((Date.now() - t) / HOME_DAY) : null;
        const warn = !t || days >= HOME_BACKUP_WARN_DAYS || window.dirtySinceBackup;
        const when = t ? `${new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} (${days === 0 ? '오늘' : days + '일 전'})` : '기록 없음';
        $('homeBackup').innerHTML = `<div class="d-flex flex-wrap align-items-center gap-2">
            <div class="flex-grow-1"><div>마지막 백업: <strong class="${warn ? 'text-danger' : 'text-success'}">${when}</strong></div>
              <div class="small text-muted">${!t ? '이 PC에서 [백업]을 받은 기록이 없습니다(이 기능이 생기기 전 백업은 기록되지 않았습니다).'
                : window.dirtySinceBackup ? '마지막 백업 이후 바뀐 내용이 있습니다.'
                : days >= HOME_BACKUP_WARN_DAYS ? `백업한 지 ${days}일 지났습니다.` : '최근에 백업했습니다.'}
                장부는 이 브라우저에만 저장되니, 캐시를 지우거나 PC를 바꾸기 전에 꼭 백업하세요.</div></div>
            <button class="btn btn-sm ${warn ? 'btn-danger' : 'btn-outline-dark'} fw-bold" onclick="homeBackupNow()"><i class="bi bi-download"></i> 지금 백업</button></div>`
            + (typeof window.backupFolderStatusHtml === 'function' ? window.backupFolderStatusHtml() : '');
    }

    // ── 최근 작업(작업 기록 — 이름·시각만)
    window.renderHomeActivity();

    // ── 새 소식
    window.renderHomeNews();
};

// 시각 표시: 오늘이면 '14:32', 아니면 '11월 29일 14:32'
const homeWhen = t => {
    const d = new Date(t), now = new Date();
    const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
    return d.toDateString() === now.toDateString() ? hm : `${d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} ${hm}`;
};

window.renderHomeActivity = function() {
    const el = window.$('homeActivity'); if (!el) return;
    const sandbox = !!(window.SysSet && window.SysSet.isSandbox);
    const list = (sandbox ? window.sandboxActivity : window.activityLog) || [];
    const esc = window.escHtml;
    el.innerHTML = list.length
        ? '<ul class="list-unstyled mb-0 small">' + list.slice(-6).reverse().map(e =>
            `<li class="d-flex gap-2 py-1 border-bottom"><span class="text-muted text-nowrap" style="min-width:110px;">${homeWhen(e.at)}</span><span style="word-break:keep-all;">${esc(e.text)}</span></li>`).join('') + '</ul>'
        : `<div class="small text-muted py-2">${sandbox ? '튜토리얼에서 한 작업이 여기에 보입니다.' : '아직 기록된 작업이 없습니다.'}</div>`;
};

// ── 작업 이력 창: 시점을 골라 되돌리기·다시 적용 (규칙은 app-core.js undoHistory 주석)
window.histModal = null;
window.openHistory = function() {
    if (!window.histModal && window.$('mdlHistory') && typeof bootstrap !== 'undefined') window.histModal = new bootstrap.Modal(window.$('mdlHistory'));
    window.renderHistory();
    if (window.histModal) window.histModal.show();
};

window.renderHistory = function() {
    const body = window.$('histBody'); if (!body) return;
    const esc = window.escHtml, H = window.undoHistory || [], pos = window.undoPos || 0, barrier = window.undoBarrier();
    const row = (time, text, right, cls = '') => `<div class="d-flex align-items-center gap-2 py-2 border-bottom ${cls}"><span class="small text-muted text-nowrap" style="min-width:110px;">${time}</span><span class="flex-grow-1 small" style="word-break:keep-all;">${text}</span>${right}</div>`;
    let h = '';
    // 되돌린 작업(위쪽, 최신순): 다시 적용 가능
    for (let j = H.length - 1; j >= pos; j--) {
        h += row(homeWhen(H[j].at), `<span class="text-decoration-line-through">${esc(H[j].label)}</span> <span class="badge bg-light text-secondary border">되돌림</span>`,
            `<button class="btn btn-sm btn-outline-success py-0 text-nowrap" onclick="histRedo(${j})"><i class="bi bi-arrow-clockwise"></i> 여기까지 다시 적용</button>`, 'text-muted');
    }
    h += `<div class="py-1 small fw-bold text-primary"><i class="bi bi-record-circle-fill"></i> 지금</div>`;
    // 적용된 작업(최신순)
    for (let i = pos - 1; i >= 0; i--) {
        const e = H[i];
        if (window.canUndoTo(i)) {
            h += row(homeWhen(e.at), esc(e.label), `<button class="btn btn-sm btn-outline-danger py-0 text-nowrap" onclick="histUndo(${i})"><i class="bi bi-arrow-counterclockwise"></i> 이 작업부터 취소</button>`);
        } else if (i === barrier) {
            h += row(homeWhen(e.at), `🔒 ${esc(e.label)}`, '<span class="small text-danger text-nowrap">마감·해제 — 되돌릴 수 없음</span>', 'bg-light');
        } else {
            h += row(homeWhen(e.at), esc(e.label), '<span class="small text-muted text-nowrap">마감 이전 — 되돌릴 수 없음</span>', 'text-muted');
        }
    }
    if (!H.length) h += '<div class="small text-muted py-2">이번 접속에서 한 작업이 아직 없습니다.</div>';
    // 이전 접속 기록(이름·시각만, 되돌릴 수 없음)
    const sandbox = !!(window.SysSet && window.SysSet.isSandbox);
    const older = sandbox ? [] : (window.activityLog || []).filter(e => e.at < (window.sessionStartAt || 0));
    if (older.length) {
        h += `<div class="mt-3 mb-1 small fw-bold text-secondary">이전 접속 기록 <span class="fw-normal">(되돌릴 수 없음)</span></div>`
            + older.slice(-30).reverse().map(e => row(homeWhen(e.at), esc(e.text), '', 'text-muted')).join('');
    }
    body.innerHTML = h;
};

window.histUndo = async function(i) {
    if (!window.canUndoTo(i)) return window.renderHistory();
    const labels = window.undoHistory.slice(i, window.undoPos).map(e => e.label).reverse();
    const warn = typeof window.undoIssueWarning === 'function' ? window.undoIssueWarning(Math.min(...window.undoHistory.slice(i, window.undoPos).map(e => e.at))) : '';
    if (!(await window.showConfirm(`다음 작업 ${labels.length}개를 취소합니다:\n\n${labels.map(l => '· ' + l).join('\n')}\n\n취소한 작업은 새 작업을 하기 전까지 [다시 적용]할 수 있습니다.${warn}`))) return;
    window.undoTo(i);
    if (window.showToast) window.showToast(`작업 ${labels.length}개를 되돌렸어요.`);
    window.renderHistory();
};
window.histRedo = async function(j) {
    if (!window.canRedoTo(j)) return window.renderHistory();
    const labels = window.undoHistory.slice(window.undoPos, j + 1).map(e => e.label);
    if (!(await window.showConfirm(`다음 작업 ${labels.length}개를 다시 적용합니다:\n\n${labels.map(l => '· ' + l).join('\n')}`))) return;
    window.redoTo(j);
    if (window.showToast) window.showToast(`작업 ${labels.length}개를 다시 적용했어요.`);
    window.renderHistory();
};

window.homeBackupNow = async function() { await window.sysBackup(); window.renderHome(); };

window.renderHomeNews = function() {
    const el = window.$('homeNews'); if (!el) return;
    const esc = window.escHtml;
    const all = (window.APP_UPDATES || []).map((item, i) => ({ item, i }))
        .sort((a, b) => (new Date(b.item.date) - new Date(a.item.date)) || (b.i - a.i)).map(({ item }) => item);
    const active = window.getActiveUpdates ? window.getActiveUpdates() : [];
    const list = window.homeShowAllNews ? all : active;
    const head = window.homeUpdatedFrom
        ? `<div class="alert alert-info py-2 small mb-2"><i class="bi bi-bell-fill"></i> 시스템이 업데이트되었습니다 <strong>(v${esc(window.homeUpdatedFrom)} → v${esc(window.APP_VERSION)})</strong>. 내 장부 금액은 바뀌지 않았습니다.</div>`
        : '';
    el.innerHTML = head + (list.length
        ? '<ul class="list-group list-group-flush">' + list.map(it => `<li class="list-group-item px-0 py-2"><div class="small text-muted fw-bold">${esc(it.date)}</div><div class="small" style="word-break:keep-all;">${esc(it.message)}</div></li>`).join('') + '</ul>'
        : '<div class="small text-muted py-2">최근 2주간 새 소식이 없습니다.</div>')
        + `<button class="btn btn-sm btn-link px-0" onclick="homeShowAllNews = !homeShowAllNews; renderHomeNews();">${window.homeShowAllNews ? '<i class="bi bi-chevron-up"></i> 최근 소식만 보기' : `<i class="bi bi-clock-history"></i> 지난 소식 전체보기 (${all.length}건)`}</button>`;
};
