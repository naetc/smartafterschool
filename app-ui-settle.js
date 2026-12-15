/* ==========================================================================
   파일닉네임: app-ui-settle.js
   기능설명: Step 4 정산 마감, 예외처리(환불/조정), 모달(학생콘솔, 강좌명세서) UI
   ========================================================================== */
'use strict';

window.isFullyLocked = function(q, cName) {
    if (!window.C || !window.C[cName] || !window.C[cName][q]) return false;
    const maxSess = window.mhArrOf(window.C[cName][q].mh).length;   // 휴강 차수를 포함한 원래 순번(잠금 열쇠와 같은 순번)
    if (maxSess === 0) return false;
    return !!(window.SysSet.closedSess && window.SysSet.closedSess[`${q}_${maxSess - 1}`]);
};

// 💡 [2026-12-09] 잠긴(청구한) 강좌를 고칠 때 푸는 범위(헌법 제5조 5항·제6조).
//    조정·일괄 조정·조정 초기화·개별공제·조정 기록 삭제는 **첫 차수부터** 푼다. 조정은 정산의 정정이라 청구 뒤 조정은
//    그 분기 정산을 처음부터 다시 하는 것이다(사용자 결정). 푼 차수 중 조정이 닿지 않는 차수는 다시 계산해도 그대로다.
//    ⚠ 2026-12-02~09에는 '마지막 차수'만 풀었다. 교재비·재료비는 첫 차수에, 마지막 차수보다 큰 감액은 앞 차수까지,
//      개별공제는 첫 차수의 교재비 지원까지 바꾸는데 그 차수가 잠긴 채 재생돼, 분기 청구액은 줄었는데 차수별 청구서와
//      정정분에는 빠지지 않았다(과다 청구). 어느 차수가 바뀌는지 미리 짐작하지 않는다 — 짐작이 엔진과 어긋나면 조용히 틀린다.
window.unlockForEdit = function(q, cName, what) { return window.askUnlock(q, 0, what); };

// 💡 [2026-12-15] 조정은 2스텝, 환불은 4스텝(사용자 결정, 헌법 제6조).
//    조정 = 수납요구서를 내기 전에 강좌값·학생별 요금을 정하는 일, 환불 = 낸 뒤 돌려주는 일이다.
//    학생 창·강좌 창은 어느 화면에서 열든 같은 창이라, 지금 열린 스텝으로 무엇을 보여 줄지 정한다
//    (2스텝 → 조정, 4스텝 → 환불, 그 밖(1·3·5·6스텝) → 보기만. 사용자 결정 2026-12-15).
const stepOn = n => { const el = document.getElementById('step' + n); return !!(el && el.classList && typeof el.classList.contains === 'function' && el.classList.contains('active')); };
window.consoleWork = () => (stepOn(2) ? 'ADJ' : stepOn(4) ? 'REF' : 'VIEW');
window.CONSOLE_WORK_NAME = { ADJ: '요금 조정', REF: '환불', VIEW: '정산 내역 보기' };
// 그 학생·강좌가 이미 낸 수납요구서에 실렸으면 그 발행 기록을 돌려준다. 낸 뒤에 추가된 학생은 아직 안 실렸으므로
// 조정할 수 있다(다음 [수납요구서 발행]의 수강 변동 명단에 그 요금으로 나간다). 스냅샷이 없는 예전 기록은 분기 전체를 실린 것으로 본다.
window.adjustIssuedRec = function(e) {
    if (!e || typeof window.latestIssueFor !== 'function') return null;
    const r = window.latestIssueFor(e.q, 'ENR');
    if (!r) return null;
    if (!r.snap || !Array.isArray(r.snap.rows)) return r;
    const id = window.uid(e.g, e.b, e.n, e.name);
    return r.snap.rows.some(row => Array.isArray(row) && row[0] === id && row[1] === e.course) ? r : null;
};
const issuedDay = r => { const a = [].concat(r.at || [])[0]; return a ? String(a).slice(5, 10).replace('-', '.') : ''; };
window.adjustBlockedText = function(e, r) {
    return `${e.q}분기 수납요구서를 이미 냈습니다${issuedDay(r) ? `(${issuedDay(r)} 발행)` : ''}. 조정은 수납요구서를 내기 전에 요금을 정하는 기능이라, 이미 실린 학생은 조정할 수 없습니다.\n\n` +
        `· 학부모에게 돌려줄 돈이면 → 4스텝에서 [환불]로 처리하세요.\n` +
        `· 수납요구서를 잘못 냈다면 → 5스텝 [발행 이력]에서 그 발행을 [발행 취소]한 뒤 조정하세요.`;
};
// 창 안의 [N스텝으로 가기]: 열린 창을 닫고 그 스텝으로 가서, 보던 학생·강좌 창을 그 스텝의 일로 다시 연다.
window.goStepFromModal = function(n) {
    const shown = id => { const el = document.getElementById(id); return !!(el && el.classList && typeof el.classList.contains === 'function' && el.classList.contains('show')); };
    const reopen = shown('mdlStuConsole') && window.cUid ? () => window.openStuConsole(window.cUid)
        : shown('mdlCourseSummary') && window.curCrsName ? (() => { const c = window.curCrsName, q = window.curCrsQ; return () => window.openCourseSummary(c, q); })() : null;
    const openEl = shown('mdlStuConsole') ? document.getElementById('mdlStuConsole') : shown('mdlCourseSummary') ? document.getElementById('mdlCourseSummary') : null;
    if (openEl && reopen) openEl.addEventListener('hidden.bs.modal', () => { if (typeof window.goStep === 'function') window.goStep(n); setTimeout(reopen, 0); }, { once: true });
    [window.mdlConsole, window.mdlCrsSummary].forEach(m => { if (m && typeof m.hide === 'function') m.hide(); });
    if (!(openEl && reopen) && typeof window.goStep === 'function') window.goStep(n);
};
const goBtn = n => `<button class="btn btn-sm btn-outline-secondary py-0 ms-1 text-nowrap" onclick="window.goStepFromModal(${n})">${n}스텝으로 가기</button>`;
window.WORK_HINT = {
    ADJ: `환불은 <b>4스텝(정산 확인 및 환불)</b>에서 합니다.${goBtn(4)}`,
    REF: `요금 조정은 <b>2스텝(수강생 관리 및 요금 조정)</b>에서, 수납요구서를 내기 전에 합니다.${goBtn(2)}`,
    VIEW: `여기서는 보기만 합니다. 요금 조정은 2스텝, 환불은 4스텝에서 합니다.${goBtn(2)}${goBtn(4)}`,
};
// 조정 작업 앞에서 부른다. 막을 등록이 있으면 알리고 false.
window.guardAdjust = async function(enrollments) {
    const hit = enrollments.map(e => ({ e, r: window.adjustIssuedRec(e) })).find(x => x.r);
    if (!hit) return true;
    await window.showAlert(`🔒 ${window.adjustBlockedText(hit.e, hit.r)}`);
    return false;
};
// 환불을 넣거나 지울 때 풀 가장 앞 차수: 개시전(전액)은 첫 차수, 포기·일할은 그 차수. 단, **더 앞 차수의 청구액이 바뀌면 그 차수부터.**
//   edits: [{ e, refunds }] — 고칠 등록과 '고친 뒤'의 환불 목록(일괄 환불은 여러 명).
//   💡 [2026-12-10] 예전에는 작업 종류만 보고 정해서, 앞 차수 금액이 바뀌어도 그 차수가 잠긴 채 옛 금액을 재생했다.
//     · 교재비·재료비 반환: 첫 차수에 청구한 금액이라, 3차수 포기에 교재비 반환을 함께 넣으면 청구서에서 빠지고
//       지원금으로 낸 교재비는 자부담이 음수가 됐다(분기 0원인데 잠긴 1차수가 지원 20,000원을 재생 → 자부담 −20,000원).
//     · 감액 조정이 있는 강좌: 환불로 마지막 차수가 0원이 되면 감액이 앞 차수로 옮겨 가는데 빠지지 않았다(퍼즈 A16 seed 146).
//   어느 차수가 바뀌는지는 짐작하지 않고 엔진(recalcEnrollment)으로 고치기 전·후의 차수별 청구액을 구해 비교한다.
function sessCharges(e, refunds) {
    const r = window.recalcEnrollment(JSON.parse(JSON.stringify({ ...e, refunds })));   // 사본 — 원본 환불 금액을 건드리지 않는다
    const mh = String((window.C[e.course] && window.C[e.course][e.q] && window.C[e.course][e.q].mh) || '4,4,4').split(',').map(Number);
    const first = mh.findIndex(h => h > 0);                                             // 교재비·재료비를 청구하는 차수(엔진과 같은 순번)
    return r.sessionT.map((t, i) => [t, i === first ? r.cB : 0, i === first ? r.cM : 0].join());
}
window.refundUnlockFrom = function(q, cName, ty, sIdx, edits = []) {
    let from = ty === 'BEFORE' ? 0 : sIdx;
    edits.forEach(({ e, refunds }) => {
        const before = sessCharges(e, e.refunds || []), after = sessCharges(e, refunds);
        const i = before.findIndex((x, k) => x !== after[k]);
        if (i >= 0 && i < from) from = i;
    });
    return from;
};

window.setFilt = function(f) { 
    window.s4_filt = f; 
    if(window.$('fBtnA')) window.$('fBtnA').className = f === 'A' ? 'btn btn-sm btn-dark fw-bold' : 'btn btn-sm btn-outline-dark'; 
    if(window.$('fBtnF')) window.$('fBtnF').className = f === 'F' ? 'btn btn-sm btn-success fw-bold' : 'btn btn-sm btn-outline-success'; 
    if(window.$('fBtnC')) window.$('fBtnC').className = f === 'C' ? 'btn btn-sm btn-primary fw-bold' : 'btn btn-sm btn-outline-primary'; 
    window.renderSetTabs(); 
};

window.handleGlobalSearch = function() {
    const val = window.$('s4_search').value.trim();
    if (val && window.curS4Tab !== 'STU') {
        const btn = document.querySelector('#s4SubTabs button[data-bs-target="#tStuDtl"]');
        if (btn) btn.click();
    }
    window.renderSetTabs();
};

// 💡 지원금 한도 초과 경고 배너. 엔진의 getBudgetOverruns()가 찾아낸 학생을 화면 맨 위에 띄운다.
//    금액은 절대 건드리지 않는다 — 마감·동결된 확정 금액을 시스템이 말없이 고치면 이미 결재가
//    올라간 분기의 숫자가 바뀌기 때문에, 자를지 말지는 사람이 판단하도록 알리기만 한다.
window.renderBudgetOverrunAlert = function() {
    const box = window.$('budgetOverrunAlert');
    if (!box) return;
    const list = (typeof window.getBudgetOverruns === 'function') ? window.getBudgetOverruns() : [];
    if (list.length === 0) { box.innerHTML = ''; return; }

    // 💡 초과가 수십~수백 명이면(한도 설정을 잘못 바꾼 경우 등) 배너가 화면을 다 덮어버려서
    //    정작 정산표를 못 본다. 금액이 큰 순으로 몇 건만 보여주고 나머지는 숫자로만 알린다.
    const SHOW_MAX = 8;
    const shown = list.slice(0, SHOW_MAX);
    const rows = shown.map(o => {
        const causes = [];
        if (o.lockedQs.length) causes.push(`${o.lockedQs.join('·')}분기 마감`);
        if (o.frozenCourses.length) causes.push(`환불 동결(${o.frozenCourses.slice(0, 2).join(', ')}${o.frozenCourses.length > 2 ? ' 외 ' + (o.frozenCourses.length - 2) + '건' : ''})`);
        return `<li class="mb-1">
            <strong>${window.escHtml(o.dp)} ${window.escHtml(o.nm)}</strong>${window.homonymBadge(o.nm)}
            · ${window.escHtml(o.kind)}
            <span class="text-danger fw-bold">${window.fmt(o.over)}원 초과</span>
            <span class="text-muted small">(사용 ${window.fmt(o.used)} / 한도 ${window.fmt(o.cap)})</span>
            ${causes.length ? `<span class="text-muted small">— 원인 추정: ${window.escHtml(causes.join(', '))}</span>` : ''}
        </li>`;
    }).join('');

    box.innerHTML = `
        <div class="alert alert-danger border-2 py-2 px-3 mb-2 shadow-sm">
            <div class="fw-bold mb-1">
                <i class="bi bi-exclamation-triangle-fill"></i>
                지원금 한도를 넘긴 학생이 ${list.length}명 있습니다 — 이대로 제출하면 과다 청구가 됩니다
            </div>
            <ul class="mb-1 ps-3 small">${rows}</ul>
            ${list.length > SHOW_MAX ? `<div class="small fw-bold mb-1">… 초과액이 큰 ${SHOW_MAX}명만 표시했습니다 (나머지 ${list.length - SHOW_MAX}명)</div>` : ''}
            <div class="small text-muted">
                마감했거나 환불로 확정된 금액은 나중에 데이터가 바뀌어도 그대로 유지됩니다.
                그래서 확정 이후에 요금표·조정이 바뀌면 합계가 한도를 넘을 수 있습니다.
                해당 분기의 마감을 해제하고 다시 계산하거나, 조정으로 초과분을 덜어내 주세요.
            </div>
        </div>`;
};

window.renderSetTabs = function() {
    window.renderBudgetOverrunAlert();
    const is3D = window.SysSet.accType === 'SEPARATED';
    const qVal = window.gQ;
    const searchEl = window.$('s4_search');
    const searchKeyword = searchEl ? searchEl.value.trim().toLowerCase() : ''; 
    const sessNode = document.querySelector('input[name="s4_sessFilt"]:checked');
    const globalSessFilt = sessNode ? sessNode.value : 'ALL';

    // 💡 [버그 픽스] 뱃지 로직의 엄격한 판별 (0원과 undefined 구분)
function getTargetBadges(isC, isF, stuUid) {
    let b = '';
    const fInfo = window.F.find(f => window.uid(f.g, f.b, f.n, f.name) === stuUid);
    const eInfo = window.E.find(e => window.uid(e.g, e.b, e.n, e.name) === stuUid);
    
    // 초3 뱃지: transCho3Amt가 실제로 입력되었는지(null이 아닌지) 확인
    if (isC) {
        const isTransC = eInfo && eInfo.transCho3Amt != null; 
        b += `<span class="badge ${isTransC ? 'text-danger fw-bold' : 'badge-cho3'}" 
              style="${isTransC ? 'border: 2px solid red;' : ''}">
              ${isTransC ? '초3(전입)' : '초3'}</span>`;
    }
    
    // 자유 뱃지: transFreeAmt가 실제로 입력되었는지 확인. 육아기근로시간단축 구분은 [육아]로 별도 표시.
    if (isF) {
        const isTransF = fInfo && fInfo.transFreeAmt != null;
        const isChildcare = fInfo && fInfo.reason === 'CHILDCARE_REDUCED';
        const label = isChildcare ? '육아' : '자유';
        b += `<span class="badge ${isTransF ? 'text-danger fw-bold' : (isChildcare ? 'badge-childcare' : 'badge-free')} ms-1"
              style="${isTransF ? 'border: 2px solid red;' : ''}">
              ${isTransF ? `${label}(전입)` : label}</span>`;
    }

    if (!b) b = `<span class="badge bg-light text-secondary border">일반</span>`; 
    return b;
}
    function getDedBadge(e) { return (e.overrideCho3 || e.overrideFree) ? `<span class="badge bg-primary text-white" data-bs-toggle="tooltip" data-bs-placement="top" title="이 학생만 예외적으로 공제 우선순위(수강료/교재비 순서)가 전체 기본값과 다르게 지정되어 있습니다.">🔵 개별공제</span>` : ''; }

    const rawHList = window.Hs.filter(h => (h.q===qVal) && (window.s4_filt==='A' || (window.s4_filt==='F'&&h.isF) || (window.s4_filt==='C'&&h.isC)));
    
    const hList = rawHList.map(hItem => {
        if (globalSessFilt !== 'ALL') {
            const sIdx = Number(globalSessFilt);
            const sd = hItem.sessDetails && hItem.sessDetails[sIdx];
            if (sd) return { ...hItem, sT: sd.tT, sB: sd.tB, sM: sd.tM||0, tc: sd.tc, bc: sd.bc, mc: sd.mc||0, tf: sd.tf, bf: sd.bf, mf: sd.mf||0, finT: sd.finT, finB: sd.finB, finM: sd.finM||0 };
            else return { ...hItem, sT: 0, sB: 0, sM: 0, tc: 0, bc: 0, mc: 0, tf: 0, bf: 0, mf: 0, finT: 0, finB: 0, finM: 0 };
        }
        return hItem;
    });
    
    ['chkFiltAdj', 'chkFiltRef', 'chkFiltDed', 'chkFiltC_Adj', 'chkFiltC_Ref', 'chkFiltC_Ded'].forEach(id => {
        if(window.$(id)) {
            if(id.includes('Adj')) window.$(id).checked = !!window.s4_chkAdj;
            if(id.includes('Ref')) window.$(id).checked = !!window.s4_chkRef;
            if(id.includes('Ded')) window.$(id).checked = !!window.s4_chkDed;
        }
    });

    const hasExFilt = window.s4_chkAdj || window.s4_chkRef || window.s4_chkDed;
    function checkExFilt(h) {
        if (!hasExFilt) return true; 
        const hasAdj = h.e.adjusts && h.e.adjusts.some(a => !a.title.includes('[예외설정]'));
        const hasRef = h.e.refunds && h.e.refunds.length > 0;
        const hasDed = h.e.overrideCho3 || h.e.overrideFree;
        return (window.s4_chkAdj && hasAdj) || (window.s4_chkRef && hasRef) || (window.s4_chkDed && hasDed);
    }
    
    const chkWrap = window.$('closeSessChecks');
    if(chkWrap) {
        chkWrap.style.setProperty('display', 'flex', 'important'); 
        // 💡 [2026-12-02] 마감 체크박스를 없앴다(헌법 제5조 6항 — 발행 = 마감). 잠금은 5스텝 [청구서 발행]이 걸고,
        //    여기서는 상태만 보여 준다. 잠긴 차수를 누르면 그 차수부터 풀지 묻는다(askUnlock).
        let chks = `<span class="small fw-bold text-dark d-flex align-items-center">🔒 청구 잠금:${window.tt('5스텝에서 N차수 교육비 청구서를 발행하면 1~N차수가 잠깁니다. 잠긴 차수의 금액은 이후 조정·환불·요금 수정에도 바뀌지 않습니다. 잠긴 차수를 누르거나 그 차수를 고치려 하면 풀지 묻습니다(그 차수부터 뒤 차수까지 함께 풀림). 푼 차수는 다음 청구서를 발행할 때 다시 잠깁니다.')}</span>`;
        // 💡 [2026-12-09] 차수는 휴강(0시수)을 포함한 원래 순번으로 센다(잠금 열쇠·청구서와 같은 순번). 어느 강좌도 수업이 없는 차수는 '휴강'.
        let maxSess = 1; const hrs = [];
        Object.keys(window.C).forEach(c => { if (!window.C[c]?.[qVal]) return; const a = window.mhArrOf(window.C[c][qVal].mh); a.forEach((h, k) => { hrs[k] = Math.max(hrs[k] || 0, h); }); if (a.length > maxSess) maxSess = a.length; });
        const restTag = i => (hrs[i] === 0 ? '(휴강)' : '');
        // 💡 [2026-12-09] 청구했다가 푼 차수를 '청구 안 한 차수'와 구분한다(예전에는 둘 다 "아직 청구하지 않은 차수"로 안내).
        //    다시 잠그는 버튼은 두지 않는다 — 발행 = 마감이라 다음 청구서를 낼 때 다시 잠긴다(헌법 제5조 5항).
        const billedNos = typeof window.billedSessions === 'function' ? window.billedSessions(qVal) : [];
        for (let i = 0; i < maxSess; i++) {
            const key = `${qVal}_${i}`; const locked = !!window.SysSet.closedSess[key];
            const isHardLocked = locked && window.SysSet.closedSess[key]._isHardLocked;
            chks += locked
                ? `<button class="btn btn-sm py-0 px-1 ms-2 ${isHardLocked ? 'btn-outline-danger' : 'btn-outline-warning text-dark'} fw-bold" title="잠김 — 누르면 ${i+1}차수부터 풀지 묻습니다" onclick="window.unlockFromStep4(${qVal}, ${i})">${isHardLocked ? '🛠️' : '🔒'} ${i+1}차${restTag(i)}</button>`
                : billedNos.includes(i + 1)
                ? `<span class="small ms-2 fw-bold text-warning-emphasis text-nowrap" title="청구한 차수인데 잠금을 풀었습니다. 바뀐 금액은 다음 청구서에 '이전 차수 정정분'으로 실리고, 그때 다시 잠깁니다.">🔓 ${i+1}차${restTag(i)} 풀림</span>`
                : `<span class="small text-muted ms-2 text-nowrap" title="아직 청구하지 않은 차수(잠기지 않음)">${i+1}차${restTag(i)}</span>`;
        }
        chkWrap.innerHTML = chks;
    }
    
    if (hList.length === 0) {
        let emptyHtml = `<tr><td colspan="20" class="py-5 text-muted bg-light"><i class="bi bi-folder-x fs-2 d-block mb-2 text-danger"></i>데이터가 없습니다.</td></tr>`;
        if(window.$('tbStat')) window.$('tbStat').innerHTML = emptyHtml; 
        if(window.$('tbStuDtl')) window.$('tbStuDtl').innerHTML = emptyHtml; 
        if(window.$('tbCrseDtl')) window.$('tbCrseDtl').innerHTML = emptyHtml; 
        return;
    }

    let sH = ''; const st = {}; 
    hList.forEach(h => { 
        if (!st[h.c]) st[h.c] = {cnt:0,sT:0,sB:0,sM:0,tc:0,bc:0,mc:0,tf:0,bf:0,mf:0,fT:0,fB:0,fM:0}; 
        const s = st[h.c]; s.cnt++; s.sT+=h.sT; s.sB+=h.sB; s.sM+=(h.sM||0); s.tc+=h.tc; s.bc+=h.bc; s.mc+=(h.mc||0); s.tf+=h.tf; s.bf+=h.bf; s.mf+=(h.mf||0); s.fT+=h.finT; s.fB+=h.finB; s.fM+=(h.finM||0); 
    });
    Object.keys(st).sort().forEach(c => { 
        const s = st[c]; 
        const tdM_T = is3D ? `<td class="table-warning text-success">${window.fmt(s.sM)}</td>` : '';
        const tdM_C = is3D ? `<td class="bg-cho3 text-success">${window.fmt(s.mc)}</td>` : '';
        const tdM_F = is3D ? `<td class="bg-free text-success">${window.fmt(s.mf)}</td>` : '';
        const tdM_R = is3D ? `<td class="table-danger text-success fw-bold">${window.fmt(s.fM)}</td>` : '';
        sH += `<tr><td class="course-link" onclick="window.openCourseSummary('${window.escAttr(c)}', ${qVal})">${window.escHtml(c)}</td><td class="table-warning fw-bold">${s.cnt}</td><td class="table-warning">${window.fmt(s.sT)}</td><td class="table-warning">${window.fmt(s.sB)}</td>${tdM_T}<td class="bg-cho3 text-primary">${window.fmt(s.tc)}</td><td class="bg-cho3">${window.fmt(s.bc)}</td>${tdM_C}<td class="bg-free text-success">${window.fmt(s.tf)}</td><td class="bg-free">${window.fmt(s.bf)}</td>${tdM_F}<td class="table-danger fw-bold text-danger">${window.fmt(s.fT)}</td><td class="table-danger text-danger fw-bold">${window.fmt(s.fB)}</td>${tdM_R}</tr>`; 
    });
    
    const sumTot = (key) => hList.reduce((sum, h) => sum + (h[key]||0), 0);
    const sumHtmlM_T = is3D ? `<td class="text-warning">${window.fmt(sumTot('sM'))}</td>` : '';
    const sumHtmlM_C = is3D ? `<td class="text-primary">${window.fmt(sumTot('mc'))}</td>` : '';
    const sumHtmlM_F = is3D ? `<td class="text-success">${window.fmt(sumTot('mf'))}</td>` : '';
    const sumHtmlM_R = is3D ? `<td class="text-danger">${window.fmt(sumTot('finM'))}</td>` : '';
    sH += `<tr class="total-row fw-bold sticky-bottom-row"><td colspan="2" class="text-warning">총 합계</td><td class="text-warning">${window.fmt(sumTot('sT'))}</td><td class="text-warning">${window.fmt(sumTot('sB'))}</td>${sumHtmlM_T}<td class="text-primary">${window.fmt(sumTot('tc'))}</td><td class="text-primary">${window.fmt(sumTot('bc'))}</td>${sumHtmlM_C}<td class="text-success">${window.fmt(sumTot('tf'))}</td><td class="text-success">${window.fmt(sumTot('bf'))}</td>${sumHtmlM_F}<td class="text-danger">${window.fmt(sumTot('finT'))}</td><td class="text-danger">${window.fmt(sumTot('finB'))}</td>${sumHtmlM_R}</tr>`;
    if(window.$('tbStat')) window.$('tbStat').innerHTML = sH;

    const stuList = hList.filter(h => (searchKeyword === '' || h.nm.toLowerCase().includes(searchKeyword) || h.dp.includes(searchKeyword)) && checkExFilt(h));
    let stuH = '';
    if (stuList.length === 0) {
        stuH = `<tr><td colspan="20" class="py-5 text-muted bg-light">조건에 맞는 데이터가 없습니다.</td></tr>`;
    } else {
        const lMap = {}; stuList.forEach(h => { if (!lMap[h.id]) lMap[h.id] = {L: window.Ld[h.id], items:[]}; lMap[h.id].items.push(h); });
        let lArr = Object.values(lMap);
        lArr.sort((a,b) => { 
            let res = 0; 
            if (window.sortState.col === 'DP') { let aP = a.L.dp.split('-').map(Number); let bP = b.L.dp.split('-').map(Number); res = (aP[0]-bP[0]) || (aP[1]-bP[1]) || (aP[2]-bP[2]); } 
            else if (window.sortState.col === 'NM') res = a.L.nm.localeCompare(b.L.nm); 
            else if (window.sortState.col === 'C') res = (a.L.qBal[qVal]?.cB||0) - (b.L.qBal[qVal]?.cB||0); 
            else if (window.sortState.col === 'F') res = (a.L.qBal[qVal]?.fB||0) - (b.L.qBal[qVal]?.fB||0); 
            return window.sortState.asc ? res : -res; 
        });
        
        ['DP','NM','C','F'].forEach(c => { const el = window.$('sort_'+c); if(el) { el.innerHTML = window.sortState.asc ? '<i class="bi bi-caret-up-fill text-primary"></i>' : '<i class="bi bi-caret-down-fill text-primary"></i>'; } });

        lArr.forEach(grp => { 
            let targetBadge = getTargetBadges(grp.L.isC, grp.L.isF, grp.L.id);
            let snapBalC = 0; let snapBalF = 0; let carryBadgeC = ''; let carryBadgeF = '';
            if (globalSessFilt !== 'ALL') {
                const sd = grp.items[0].sessDetails[Number(globalSessFilt)];
                if (sd) { snapBalC = sd.remCho3 || 0; snapBalF = sd.remFree || 0; }
            } else {
                snapBalC = grp.L.qBal[qVal] ? grp.L.qBal[qVal].cB : 0; snapBalF = grp.L.qBal[qVal] ? grp.L.qBal[qVal].fB : 0;
                // 💡 환불로 아낀 금액은 이번 분기 잔액에는 안 뜨고 다음 분기 시작 잔액으로 이월된다.
                //    잔액만 보면 "0인데 자부담이 왜 있지?" 헷갈릴 수 있어 작은 뱃지로 안내.
                //    ⚠ 4분기는 이월할 곳이 없어 소멸한다(core-rules.md 제6조 4항).
                const carry = (typeof window.getCarryForwardAmount === 'function') ? window.getCarryForwardAmount(grp.L, qVal) : { cho3: 0, free: 0 };
                const lastQ = qVal >= 4;
                const mkBadge = (amt) => amt > 0
                    ? (lastQ
                        ? `<br><span class="badge bg-danger-subtle text-danger border border-danger" style="font-size:0.62rem;" title="4분기는 이월할 다음 분기가 없어 이 금액은 사용되지 않고 소멸합니다.">+${window.fmt(amt)} 소멸</span>`
                        : `<br><span class="badge bg-light text-secondary border" style="font-size:0.62rem;" title="환불로 아낀 금액은 이번 분기 잔액에는 반영되지 않고, 다음 분기 시작 잔액에 더해집니다.">+${window.fmt(amt)} 이월</span>`)
                    : '';
                carryBadgeC = mkBadge(carry.cho3); carryBadgeF = mkBadge(carry.free);
            }
			// 💡 [수정1] 엔진의 차감 연산 순서(e.seq)에 맞춰 4스텝 화면의 강좌 순서도 정렬!
            grp.items.sort((a,b) => (a.e.seq||0) - (b.e.seq||0) || a.c.localeCompare(b.c));
            grp.items.forEach((h, idx) => { 
                let auditBadge = window.getExceptionBadges(h.e);
                const tdM_T = is3D ? `<td class="table-warning text-success">${window.fmt(h.sM)}</td>` : '';
                const tdM_C = is3D ? `<td class="bg-cho3 text-success">${window.fmt(h.mc)}</td>` : '';
                const tdM_F = is3D ? `<td class="bg-free text-success">${window.fmt(h.mf)}</td>` : '';
                const tdM_R = is3D ? `<td class="table-danger text-success fw-bold">${window.fmt(h.finM)}</td>` : '';
				// 💡 추가된 전입 뱃지
                const transBadges = window.getTransferBadges(grp.L.id);
                const nameLink = `<span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(grp.L.id)}')">${window.escHtml(grp.L.nm)}</span> ${transBadges}`;

                stuH += `<tr>`; 
                if (idx === 0) stuH += `<td rowspan="${grp.items.length}" data-t="s" data-col="dp">${grp.L.dp}</td><td rowspan="${grp.items.length}" data-col="nm" class="fw-bold"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(grp.L.id)}')">${window.escHtml(grp.L.nm)}</span>${window.homonymBadge(grp.L.nm)}${window.isRefundOffset(h.q, grp.L.id) ? ` <span class="badge bg-info text-dark" style="font-size:0.62rem;" title="이 분기 환불 지원금을 상계로 처리합니다(학생 콘솔에서 지정).">상계</span>` : ''}</td><td rowspan="${grp.items.length}">${targetBadge}</td><td rowspan="${grp.items.length}" class="text-primary fw-bold">${window.fmt(snapBalC)}${carryBadgeC}</td><td rowspan="${grp.items.length}" class="text-success fw-bold">${window.fmt(snapBalF)}${carryBadgeF}</td>`;
                stuH += `<td>${h.q}분기</td><td class="course-link text-start" onclick="window.openCourseSummary('${window.escAttr(h.c)}', ${h.q})">${window.escHtml(h.c)}</td><td class="table-warning">${window.fmt(h.sT)}</td><td class="table-warning">${window.fmt(h.sB)}</td>${tdM_T}<td class="bg-cho3 text-primary">${window.fmt(h.tc)}</td><td class="bg-cho3 text-primary">${window.fmt(h.bc)}</td>${tdM_C}<td class="bg-free text-success">${window.fmt(h.tf)}</td><td class="bg-free text-success">${window.fmt(h.bf)}</td>${tdM_F}<td class="table-danger text-danger fw-bold">${window.fmt(h.finT)}</td><td class="table-danger text-danger fw-bold">${window.fmt(h.finB)}</td>${tdM_R}<td class="align-middle text-start col-reason">${getDedBadge(h.e)} ${auditBadge}</td></tr>`; 
            }); 
        });
        
        const sumTotStu = (key) => stuList.reduce((sum, h) => sum + (h[key]||0), 0);
        const stHtmlM_T = is3D ? `<td class="text-warning">${window.fmt(sumTotStu('sM'))}</td>` : '';
        const stHtmlM_C = is3D ? `<td class="text-primary">${window.fmt(sumTotStu('mc'))}</td>` : '';
        const stHtmlM_F = is3D ? `<td class="text-success">${window.fmt(sumTotStu('mf'))}</td>` : '';
        const stHtmlM_R = is3D ? `<td class="text-danger">${window.fmt(sumTotStu('finM'))}</td>` : '';

        stuH += `<tr class="total-row fw-bold sticky-bottom-row"><td colspan="7" class="text-end pe-3 text-warning">검색된 학생 총 합계</td><td class="text-warning">${window.fmt(sumTotStu('sT'))}</td><td class="text-warning">${window.fmt(sumTotStu('sB'))}</td>${stHtmlM_T}<td class="text-primary">${window.fmt(sumTotStu('tc'))}</td><td class="text-primary">${window.fmt(sumTotStu('bc'))}</td>${stHtmlM_C}<td class="text-success">${window.fmt(sumTotStu('tf'))}</td><td class="text-success">${window.fmt(sumTotStu('bf'))}</td>${stHtmlM_F}<td class="text-danger">${window.fmt(sumTotStu('finT'))}</td><td class="text-danger">${window.fmt(sumTotStu('finB'))}</td>${stHtmlM_R}<td></td></tr>`;
    }
    if(window.$('tbStuDtl')) window.$('tbStuDtl').innerHTML = stuH;

    if(window.$('cFilterBtnGroup')) { 
        let cKeys = Object.keys(window.C).filter(c => { const isAct = window.C[c] && window.C[c][qVal] && window.C[c][qVal].isActive !== false; const hasData = hList.some(h => h.c === c); return isAct || hasData; }).sort();
        if (hList.some(h => h.c === '미배정(누락)') && !cKeys.includes('미배정(누락)')) { cKeys.push('미배정(누락)'); }
        let bh = `<button class="btn btn-sm ${window.s4_cFilter==='ALL'?'btn-primary fw-bold':'btn-outline-secondary'}" onclick="window.s4_cFilter='ALL';window.renderSetTabs();">전체강좌</button>`; 
        cKeys.forEach(c => { const btnClass = window.s4_cFilter === c ? 'btn-primary fw-bold' : (c === '미배정(누락)' ? 'btn-outline-danger fw-bold' : 'btn-outline-secondary'); bh += `<button class="btn btn-sm ${btnClass} ms-1" onclick="window.s4_cFilter='${window.escAttr(c)}';window.renderSetTabs();">${window.escHtml(c)}</button>`; }); 
        window.$('cFilterBtnGroup').innerHTML = bh; 
    }
    if(window.$('sessFilterBtnGroup')) window.$('sessFilterBtnGroup').innerHTML = '';

    let cList = hList;
    if (window.s4_cFilter !== 'ALL') cList = cList.filter(h => h.c === window.s4_cFilter);
    cList = cList.filter(h => checkExFilt(h));
    cList.sort((a,b) => (a.e.g-b.e.g) || (a.e.b-b.e.b) || (a.e.n-b.e.n) || a.c.localeCompare(b.c));

    let crsH = '';
    if (cList.length === 0) {
        crsH = `<tr><td colspan="20" class="py-5 text-muted bg-light">조건에 맞는 데이터가 없습니다.</td></tr>`;
    } else {
        cList.forEach(h => { 
            let targetBadge = getTargetBadges(h.isC, h.isF, h.id); 
            let auditBadge = window.getExceptionBadges(h.e);
            const termStr = globalSessFilt !== 'ALL' ? `${Number(globalSessFilt)+1}차수` : `${h.q}분기`;
            
            const tdM_T = is3D ? `<td class="table-warning text-success">${window.fmt(h.sM)}</td>` : '';
            const tdM_C = is3D ? `<td class="bg-cho3 text-success">${window.fmt(h.mc)}</td>` : '';
            const tdM_F = is3D ? `<td class="bg-free text-success">${window.fmt(h.mf)}</td>` : '';
            const tdM_R = is3D ? `<td class="table-danger text-success fw-bold">${window.fmt(h.finM)}</td>` : '';
			// 💡 추가된 전입 뱃지
            const transBadges = window.getTransferBadges(h.id);
            const nameLink = `<span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(h.id)}')">${window.escHtml(h.nm)}</span> ${transBadges}`;

            crsH += `<tr><td>${termStr}</td><td data-t="s" data-col="dp">${h.dp}</td><td class="fw-bold"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(h.id)}')">${window.escHtml(h.nm)}</span>${window.homonymBadge(h.nm)}</td><td>${targetBadge}</td><td class="course-link" onclick="window.openCourseSummary('${window.escAttr(h.c)}', ${h.q})">${window.escHtml(h.c)}</td><td class="table-warning">${window.fmt(h.sT)}</td><td class="table-warning">${window.fmt(h.sB)}</td>${tdM_T}<td class="bg-cho3 text-primary">${window.fmt(h.tc)}</td><td class="bg-cho3 text-primary">${window.fmt(h.bc)}</td>${tdM_C}<td class="bg-free text-success">${window.fmt(h.tf)}</td><td class="bg-free text-success">${window.fmt(h.bf)}</td>${tdM_F}<td class="table-danger text-danger fw-bold">${window.fmt(h.finT)}</td><td class="table-danger text-danger fw-bold">${window.fmt(h.finB)}</td>${tdM_R}<td class="align-middle text-start col-reason">${getDedBadge(h.e)} ${auditBadge}</td></tr>`; 
        });

        const sumTotCrs = (key) => cList.reduce((sum, h) => sum + (h[key]||0), 0);
        const crHtmlM_T = is3D ? `<td class="text-warning">${window.fmt(sumTotCrs('sM'))}</td>` : '';
        const crHtmlM_C = is3D ? `<td class="text-primary">${window.fmt(sumTotCrs('mc'))}</td>` : '';
        const crHtmlM_F = is3D ? `<td class="text-success">${window.fmt(sumTotCrs('mf'))}</td>` : '';
        const crHtmlM_R = is3D ? `<td class="text-danger">${window.fmt(sumTotCrs('finM'))}</td>` : '';

        crsH += `<tr class="total-row fw-bold sticky-bottom-row"><td colspan="5" class="text-end pe-3 text-warning">총 합계</td><td class="text-warning">${window.fmt(sumTotCrs('sT'))}</td><td class="text-warning">${window.fmt(sumTotCrs('sB'))}</td>${crHtmlM_T}<td class="text-primary">${window.fmt(sumTotCrs('tc'))}</td><td class="text-primary">${window.fmt(sumTotCrs('bc'))}</td>${crHtmlM_C}<td class="text-success">${window.fmt(sumTotCrs('tf'))}</td><td class="text-success">${window.fmt(sumTotCrs('bf'))}</td>${crHtmlM_F}<td class="text-danger">${window.fmt(sumTotCrs('finT'))}</td><td class="text-danger">${window.fmt(sumTotCrs('finB'))}</td>${crHtmlM_R}<td></td></tr>`;
    }
    if(window.$('tbCrseDtl')) window.$('tbCrseDtl').innerHTML = crsH;
};

window.unlockFromStep4 = async function(q, i) {
    if (await window.askUnlock(q, i, '4스텝에서 잠금 풀기')) window.showToast && window.showToast(`${q}분기 ${i + 1}차수부터 잠금을 풀었습니다.`);
};

// 💡 [2026-12-02] 예전 4스텝 마감 체크박스의 동작. 화면에서는 더 이상 부르지 않지만(잠금은 청구서 발행이 건다)
//    예전 장부의 강제 마감 해제 절차·되돌리기 경계 테스트가 이 함수를 그대로 쓴다.
window.toggleSessCheck = async function(targetQ, sessIdx, isChecked) {
    const key = `${targetQ}_${sessIdx}`;
    if (!isChecked) {
        let maxSess = 0; Object.keys(window.C).forEach(c => { if (!window.C[c]?.[targetQ]) return; const m = window.mhArrOf(window.C[c][targetQ].mh).length; if (m > maxSess) maxSess = m; });
        for (let i = sessIdx + 1; i < maxSess; i++) { if (window.SysSet.closedSess[`${targetQ}_${i}`]) { window.showAlert(`🚨 역순 해제 오류: 이후 차수(${i+1}차) 마감이 아직 닫혀 있어 ${sessIdx+1}차수를 해제할 수 없습니다.\n가장 최근 차수부터 역순으로 마감을 해제해 주세요.`); window.$('chkClose_'+sessIdx).checked = true; return; } }
        const isHardLocked = window.SysSet.closedSess[key] && window.SysSet.closedSess[key]._isHardLocked;
        if (isHardLocked) {
            const ans = await window.showPrompt(`🚨 경고: 강제 교정 데이터 초기화 위험\n\n이 차수는 '엑셀 강제 업로드'를 통해 수동으로 고정된 데이터입니다.\n마감을 해제하면 보정된 금액 정보가 모두 [영구 삭제]되며, 시스템 공식으로 전면 재계산됩니다.\n\n정말 해제하시려면 '재계산'이라고 입력하세요.`);
            if (ans !== '재계산') { window.$('chkClose_'+sessIdx).checked = true; return; }
        } else { if (!(await window.showConfirm(`해당 분기 ${sessIdx+1}차 마감을 해제하시겠습니까?`))) { window.$('chkClose_'+sessIdx).checked = true; return; } }

        window.commitState(() => { delete window.SysSet.closedSess[key]; }, null, `${targetQ}분기 ${sessIdx+1}차 마감 해제`); window.showAlert('마감이 해제되었습니다.');
    } else {
        for (let i = 0; i < sessIdx; i++) { if (!window.SysSet.closedSess[`${targetQ}_${i}`]) { window.showAlert(`🚨 마감 순서 오류: 이전 차수(${i+1}차)가 아직 마감되지 않았습니다.\n순차적으로 마감해 주세요.`); window.$('chkClose_'+sessIdx).checked = false; return; } }
        if (await window.showConfirm(`해당 분기 ${sessIdx+1}차수를 마감하시겠습니까?\n\n이 시점의 청구액이 안전하게 고정됩니다. 이후 발생하는 환불액은 과거 장부를 건드리지 않고 별도로 모아서 확인할 수 있습니다.`)) {
            window.commitState(() => {
                const snapshot = { _isHardLocked: false }; const ls = window.Hs.filter(h => h.q === targetQ);
                ls.forEach(h => { 
                    const mhArr = window.mhArrOf(window.C[h.c]?.[targetQ]?.mh); if (sessIdx >= mhArr.length || !h.sessDetails[sessIdx]) return;
                    snapshot[`${h.id}_${h.c}`] = { selfAmt: h.sessDetails[sessIdx].finT, selfBk: h.sessDetails[sessIdx].finB, selfMt: h.sessDetails[sessIdx].finM||0, cho3Amt: h.sessDetails[sessIdx].tc, cho3Bk: h.sessDetails[sessIdx].bc, cho3Mt: h.sessDetails[sessIdx].mc||0, freeAmt: h.sessDetails[sessIdx].tf, freeBk: h.sessDetails[sessIdx].bf, freeMt: h.sessDetails[sessIdx].mf||0 }; 
                });
                window.SysSet.closedSess[key] = snapshot;
            }, null, `${targetQ}분기 ${sessIdx+1}차 마감 처리`);
            window.showAlert('마감되었습니다.');
        } else window.$('chkClose_'+sessIdx).checked = false;
    }
};

// 💡 [2026-11-30] '교정본 다운로드'·'강제 마감 업로드'(학기 중간 도입용)는 없앴다.
//    이유(사용자 결정): 금액을 바꾸는 일은 공식 예외 절차 — 조정·환불(core-rules.md 제6조) — 를 거쳐야 한다.
//    강제 마감은 그 절차 밖에서 엑셀 숫자를 확정 금액(closedSess)에 직접 써넣었다. 사유가 남지 않고,
//    조정·환불을 가정한 경로 동등성(퍼즈 A9)의 보호도 받지 못한다. 금액을 직접 써넣는 우회 경로를 다시 만들지 말 것.
//    (덧붙여: 쓰는 학교가 없었고, 분기 금액을 1차에 몰아넣었으며, 마감 순서 검사도 건너뛰었다.)
//    이미 강제 마감(🛠️)된 장부는 그대로 열리고 해제 절차("재계산" 입력)도 남아 있다(toggleSessCheck) — test/hard-lock.test.js.
//    중간 도입 학교는 이전 분기를 정상 등록 → 실제 정산과 다른 학생만 [조정] → 일반 마감으로 맞춘다.

// 안내 카드를 누르면 표에서 눌러야 할 칸을 잠깐 반짝인다. kind: 'stu'(이름) | 'crs'(강좌명) | 'both'
//   scope: 표가 있는 곳(4스텝은 지금 보이는 탭, 2스텝은 수강 신청 명단)
window.flashGuideCells = function(kind, scope = '#step4 .tab-pane.active') {
    const fns = kind === 'both' ? ['openStuConsole', 'openCourseSummary'] : [kind === 'crs' ? 'openCourseSummary' : 'openStuConsole'];
    document.querySelectorAll(fns.map(fn => `${scope} tbody [onclick*="${fn}"]`).join(',')).forEach(el => {
        const td = el.closest('td') || el;
        td.classList.remove('s4-flash'); void td.offsetWidth;   // 다시 눌러도 처음부터 반짝이게
        td.classList.add('s4-flash');
        td.addEventListener('animationend', () => td.classList.remove('s4-flash'), { once: true });
    });
};

// 💡 [통일 2026-09-28] 학생 통합 콘솔(mdlStuConsole)과 강좌 정산 명세(mdlCourseSummary)는
// 서로가 서로를 열 수 있다(콘솔의 강좌명 클릭 → 명세, 명세의 학생명 클릭 → 콘솔). 이걸
// "열려있는 채로 위에 얹는" 방식으로 두면, 이미 열려있는 모달을 다시 열려고 할 때
// 부트스트랩이 "이미 열려있음"으로 보고 앞으로 안 끌어와서 — 예를 들어 콘솔(뒤)·명세(앞)
// 상태에서 명세 안 다른 학생명을 클릭하면 콘솔 내용만 뒤에서 조용히 바뀌고 화면은
// 그대로인, 클릭이 씹힌 것처럼 보이는 버그가 생긴다. 그래서 두 모달 사이를 오갈 땐 항상
// "열려있던 쪽을 먼저 닫고, 페이드아웃이 끝난 뒤 새로 연다"로 통일한다.
// ⚠ 처음엔 "닫고 임의로 350ms 있다가 연다"로 짰었는데, 실측해보니 모달이 열릴 때
//   자신의 등장 애니메이션이 채 안 끝난 상태(_isTransitioning)에서 곧바로 hide()를
//   부르면 부트스트랩이 그 호출을 그냥 무시해버린다(콘솔 등장 애니메이션은 400~600ms
//   가량 걸림 — 재현 테스트로 확인). 그러면 hide()가 아무 일도 안 하고, 350ms 뒤엔
//   콘솔이 여전히 열린 채로 새 모달만 그 위에 얹혀서 우리가 막으려던 중첩이 그대로
//   재발한다. 그래서 "몇 ms 기다렸다 연다" 대신, hide()가 실제로 끝났다는 신호인
//   'hidden.bs.modal' 이벤트를 받은 뒤에만 다음 모달을 연다 — 등장 애니메이션이 얼마나
//   걸리든 상관없이 항상 정확하게 닫힌 뒤에만 넘어간다.
window.switchFromStuToCourse = function(cName, q) {
    const el = document.getElementById('mdlStuConsole');
    if (window.mdlConsole && el && el.classList.contains('show')) {
        el.addEventListener('hidden.bs.modal', () => window.openCourseSummary(cName, q), { once: true });
        window.mdlConsole.hide();
    } else {
        window.openCourseSummary(cName, q);
    }
};

window.switchFromCourseToStu = function(stuUid) {
    const el = document.getElementById('mdlCourseSummary');
    if (window.mdlCrsSummary && el && el.classList.contains('show')) {
        el.addEventListener('hidden.bs.modal', () => window.openStuConsole(stuUid), { once: true });
        window.mdlCrsSummary.hide();
    } else {
        window.openStuConsole(stuUid);
    }
};

window.openStuConsole = function(stuUid) {
    window.cUid = stuUid;
	window.cActiveEIdx = -1;
    
    // 💡 [핵심 수정] && item.e.q === window.gQ 조건을 추가하여 '현재 활성화된 분기'만 불러옵니다.
    window.cEnrolls = window.E.map((e, idx) => ({e, idx}))
                              .filter(item => window.uid(item.e.g, item.e.b, item.e.n, item.e.name) === stuUid && item.e.q === window.gQ)
                              .map(item => item.idx);
    // 💡 [2026-11-25] 사용자가 ▲▼로 바꾼 차감 순서(e.seq)대로 보여준다. 예전엔 장부(E)에 들어간
    //    순서 그대로 보여서, 순서를 바꾸고 콘솔을 다시 열면 원래 순서로 돌아간 것처럼 보였다
    //    (순서 자체는 저장돼 있었고 계산·4스텝 화면은 seq를 따르고 있었다). moveCourseSeq와 같은 정렬 규칙.
    window.cEnrolls.sort((a, b) => (window.E[a].seq || 0) - (window.E[b].seq || 0) || window.E[a].course.localeCompare(window.E[b].course));

    if (window.cEnrolls.length === 0) {
        window.showAlert('학생 데이터를 찾을 수 없습니다.');
        return;
    }
    
    // 마지막으로 보던 강좌가 있으면 그 강좌를, 없으면 첫 번째 강좌를 선택(setConsoleActive 주석 참고)
    const lastCourse = (window.consoleLastCourse || {})[`${stuUid}|${window.gQ}`];
    const lastIdx = window.cEnrolls.find(i => window.E[i].course === lastCourse);
    window.cActiveEIdx = lastIdx !== undefined ? lastIdx : window.cEnrolls[0];
    
    const e = window.E[window.cEnrolls[0]];
    window.$('consoleTitle').innerHTML = `${window.escHtml(e.name)}${window.homonymBadge(e.name)} 학생 — ${window.CONSOLE_WORK_NAME[window.consoleWork()]} (${window.dsp(e.g, e.b, e.n)})`;
    // 💡 짧은 뱃지 대신, 전입조정 금액·육아기간·자유시점 등 실제 조정 내용을 그대로 풀어서 보여준다.
    if (window.$('consoleAdjustInfo')) window.$('consoleAdjustInfo').innerHTML = window.getStuAdjustInfoChips(stuUid);
	
      
    // 여기서 강좌 정보와 회계 데이터를 렌더링
    window.renderConsole();
    if(window.mdlConsole) window.mdlConsole.show();
};

window.previewConsoleRef = function() { 
    if(window.cActiveEIdx < 0) return; 
    
    // 1. 현재 화면에 열려있는 학생의 원본 데이터 가져오기
    const e = window.E[window.cActiveEIdx]; 
    const is3D = window.SysSet.accType === 'SEPARATED';
    
    // 2. 화면에 입력된 환불 조건들 읽어오기
    const ty = window.val('c_ref_ty'); 
    const sIdx = window.num(window.$('c_ref_idx')?.value); 
    const ah = window.num(window.val('c_ref_ah')); 
    const bkTy = window.val('c_ref_bk_ty');
    const bkAmt = bkTy === 'MANUAL' ? window.num(window.val('c_ref_bk_amt')) : 0;
    const bkAmtM = (is3D && bkTy === 'MANUAL') ? window.num(window.val('c_ref_bk_amt_m')) : 0;
    
    // 3. 🚨 기존에 있던 UI의 독단적인 계산 로직(let rt = 0...)은 모두 삭제됨!

    // 4. 원본을 건드리지 않기 위해 가짜 학생 데이터(Mock) 만들기
    const mockE = JSON.parse(JSON.stringify(e)); 
    
    // 5. 가짜 학생 데이터에 '방금 화면에 입력한 환불 조건'을 슬쩍 끼워 넣기
    mockE.refunds.push({ 
        sessIdx: sIdx, 
        ty: ty, 
        ah: ah, 
        reqBk: false, 
        bkRefTy: bkTy, 
        bkRefAmt: bkAmt, 
        bkRefAmtM: bkAmtM 
    });

    // 6. 🧠 [핵심] 메인 엔진 호출! (UI는 계산하지 않고 엔진에게 가짜 데이터를 던져 연산시킴)
    window.recalcEnrollment(mockE);

    // 7. 엔진이 계산을 끝내고 가짜 데이터 안에 적어둔 최종 환불액(rt, rb, rm) 꺼내오기
    const expectedRef = mockE.refunds[mockE.refunds.length - 1];
    const rt = expectedRef.rt || 0;
    const rb = expectedRef.rb || 0;
    const rm = expectedRef.rm || 0;
    
    // 8. 엔진이 준 정답을 그대로 화면에 출력하기
    let prevStr = `💡 예상 환불액: 수강료 <span class="text-danger">${window.fmt(rt)}</span>원 / 교재비 <span class="text-danger">${window.fmt(rb)}</span>원`;
    if(is3D) prevStr += ` / 재료비 <span class="text-danger">${window.fmt(rm)}</span>원`;
    if(window.$('c_ref_preview')) window.$('c_ref_preview').innerHTML = prevStr;
    // 환불 조건이 바뀌면 이월/상계 결과 미리보기도 다시 계산한다(잠깐 기다렸다 한 번만).
    if (typeof window.previewConsoleRefMode === 'function') window.previewConsoleRefMode();
};

window.updateConsoleRefHours = function() { 
    const e = window.E[window.cActiveEIdx]; if(!e) return; 
    const base = window.C[e.course]?.[e.q] || {t:0, b:0, mh:'4,4,4'}; 
    const mhArr = window.mhArrOf(base.mh);   // 차수 선택지와 같은 원래 순번(휴강 포함) — 예전엔 휴강을 빼고 세어 뒤 차수의 시수가 밀렸다
    const idxEl = window.$('c_ref_idx'); const ahEl = window.$('c_ref_ah'); if(!idxEl || !ahEl) return;
    const sIdx = window.num(idxEl.value); const maxH = mhArr[sIdx] !== undefined ? mhArr[sIdx] : 4;
    const currentVal = window.num(ahEl.value || 0); let opts = ''; 
    for(let i=0; i<=maxH; i++) { opts += `<option value="${i}" ${i === Math.min(currentVal, maxH) ? 'selected' : ''}>${i}시수</option>`; } 
    ahEl.innerHTML = opts; 
};

window.renderConsole = function() {
    const is3D = window.SysSet.accType === 'SEPARATED'; 
    const L = window.Ld[window.cUid] || { cB:0, fB:0, isC: false, isF: false, qBal: { 0: {cB:0, fB:0} } }; 
    const activeQ = window.gQ; 
    const balC = L.qBal ? (L.qBal[activeQ] ? L.qBal[activeQ].cB : 0) : 0; 
    const balF = L.qBal ? (L.qBal[activeQ] ? L.qBal[activeQ].fB : 0) : 0;
    
    let qTotalSelf = 0; 
    window.Hs.filter(h => h.id === window.cUid && h.q === activeQ).forEach(h => { 
        qTotalSelf += (h.finT + h.finB + (h.finM || 0)); 
    });
    
    // 💡 환불로 아낀 금액은 이번 분기 잔액엔 안 뜨고 다음 분기 시작 잔액에 반영된다("이월").
    //    그냥 0원만 보여주면 "잔액 0인데 왜 자부담이 남아있지?" 당황할 수 있어 별도 안내.
    //    ⚠ 4분기는 이월할 다음 분기가 없어 그대로 소멸한다(core-rules.md 제6조 4항).
    //      그런데도 "다음 분기 이월"이라고 안내하면 거짓말이 되므로 문구를 분리한다.
    const carry = (typeof window.getCarryForwardAmount === 'function') ? window.getCarryForwardAmount(L, activeQ) : { cho3: 0, free: 0 };
    const isLastQ = activeQ >= 4;
    const carryBadge = (amt) => amt > 0
        ? (isLastQ
            ? `<br><span class="badge bg-danger-subtle text-danger border border-danger" style="font-size:0.7rem;" title="4분기는 이월할 다음 분기가 없어 이 금액은 사용되지 않고 소멸합니다. 남은 자부담이 있다면 아래 [환불 지원금 처리]에서 상계를 지정해 주세요(조정으로 깎으면 총 청구액이 줄어 회계가 틀어집니다).">환불로 ${window.fmt(amt)}원 소멸(이월 불가)</span>`
            : `<br><span class="badge bg-light text-secondary border" style="font-size:0.7rem;" title="환불로 아낀 금액은 이번 분기 잔액에는 반영되지 않고, 다음 분기 시작 잔액에 더해집니다.">환불로 ${window.fmt(amt)}원 다음 분기 이월</span>`)
        : '';

    const txtC = L.isC ? `<span class="text-primary">${window.fmt(balC)}원</span>${carryBadge(carry.cho3)}` : `<span class="text-muted fs-6 fw-normal">대상아님</span>`;
    const txtF = L.isF ? `<span class="text-success">${window.fmt(balF)}원</span>${carryBadge(carry.free)}` : `<span class="text-muted fs-6 fw-normal">대상아님</span>`;

    window.$('consoleTop').innerHTML = `<div><span class="small fw-bold text-primary">[${activeQ}분기] 초3 잔액</span><h5 class="fw-bold mb-0">${txtC}</h5></div><div><span class="small fw-bold text-success">[${activeQ}분기] 자유 잔액</span><h5 class="fw-bold mb-0">${txtF}</h5></div><div><span class="small fw-bold text-danger">[${activeQ}분기] 총 자부담금</span><h5 class="text-danger fw-bold mb-0">${window.fmt(qTotalSelf)}원</h5></div>`;
    
    let tT=0, tB=0, tM=0, tcT=0, tcB=0, tcM=0, tfT=0, tfB=0, tfM=0, finT=0, finB=0, finM=0;
    
    let tHeadHtml = `<table class="table table-sm table-bordered text-center align-middle mb-0" style="font-size:0.9rem;">
        <thead class="table-light"><tr>
        <th rowspan="2" class="align-middle" style="min-width: 130px;">강좌명(차감순)</th>
        <th colspan="${is3D?3:2}">적용 요금</th>
        <th colspan="${is3D?3:2}" class="bg-cho3 text-primary">초3 공제</th>
        <th colspan="${is3D?3:2}" class="bg-free text-success">자유 공제</th>
        <th colspan="${is3D?3:2}" class="text-danger fw-bold">최종(자부담)</th>
    </tr><tr>
        <th>수강</th><th>교재</th>${is3D?'<th>재료</th>':''}
        <th class="bg-cho3 text-primary">수강</th><th class="bg-cho3 text-primary">교재</th>${is3D?'<th class="bg-cho3 text-primary">재료</th>':''}
        <th class="bg-free text-success">수강</th><th class="bg-free text-success">교재</th>${is3D?'<th class="bg-free text-success">재료</th>':''}
        <th class="text-danger">수강</th><th class="text-danger">교재</th>${is3D?'<th class="text-danger">재료</th>':''}
    </tr></thead><tbody>`;
    
    let tBodyHtml = tHeadHtml;

    // 💡 1. 잃어버렸던 강좌 목록 렌더링 루프 복구
    window.cEnrolls.forEach(i => {
        const e = window.E[i]; const isActive = (i === window.cActiveEIdx);
        const hItem = window.Hs.find(h => h.e === e) || { sT:e.cT, sB:e.cB, sM:e.cM||0, tc:0, bc:0, mc:0, tf:0, bf:0, mf:0, finT:e.cT, finB:e.cB, finM:e.cM||0 };
        
        tT += hItem.sT; tB += hItem.sB; tM += (hItem.sM||0);
        tcT += hItem.tc; tcB += hItem.bc; tcM += (hItem.mc||0);
        tfT += hItem.tf; tfB += hItem.bf; tfM += (hItem.mf||0);
        finT += hItem.finT; finB += hItem.finB; finM += (hItem.finM||0);

        let trClass = isActive ? 'table-primary border-primary fw-bold' : '';
        
        tBodyHtml += `<tr class="${trClass}" style="cursor:pointer;" onclick="window.setConsoleActive(${i})">
            <td class="text-start ps-1 text-nowrap">
                <div class="d-inline-flex flex-column align-items-center me-1 no-print" style="vertical-align: middle; width: 20px;">
                    <i class="bi bi-caret-up-fill text-secondary clickable seq-arrow" onclick="event.stopPropagation(); window.moveCourseSeq(${i}, -1)" title="순서 올리기 (우선 차감)"></i>
                    <i class="bi bi-caret-down-fill text-secondary clickable seq-arrow" onclick="event.stopPropagation(); window.moveCourseSeq(${i}, 1)" title="순서 내리기"></i>
                </div>
                <span class="course-link" onclick="event.stopPropagation(); window.switchFromStuToCourse('${window.escAttr(e.course)}', ${e.q})">${window.escHtml(e.course)}</span>${(e.overrideCho3 || e.overrideFree) ? ` <span class="badge bg-primary" style="font-size:0.65em;" title="이 강좌에 개별공제(예외) 설정이 저장돼 있습니다">개별공제</span>` : ''}
                ${isActive ? '<i class="bi bi-arrow-right-circle-fill text-primary float-end mt-1 ms-1"></i>' : ''}
            </td>
            <td>${window.fmt(hItem.sT)}${window.buildAmountBadges(e, 'T')}</td><td>${window.fmt(hItem.sB)}${window.buildAmountBadges(e, 'B')}</td>${is3D?`<td class="text-success">${window.fmt(hItem.sM||0)}${window.buildAmountBadges(e, 'M')}</td>`:''}
            <td class="bg-cho3 fw-bold">${window.fmt(hItem.tc)}</td><td class="bg-cho3 fw-bold">${window.fmt(hItem.bc)}</td>${is3D?`<td class="bg-cho3 fw-bold">${window.fmt(hItem.mc||0)}</td>`:''}
            <td class="bg-free fw-bold">${window.fmt(hItem.tf)}</td><td class="bg-free fw-bold">${window.fmt(hItem.bf)}</td>${is3D?`<td class="bg-free fw-bold">${window.fmt(hItem.mf||0)}</td>`:''}
            <td class="text-danger fw-bold">${window.fmt(hItem.finT)}</td><td class="text-danger fw-bold">${window.fmt(hItem.finB)}</td>${is3D?`<td class="text-danger fw-bold">${window.fmt(hItem.finM||0)}</td>`:''}
        </tr>`; 
    }); 
    
    tBodyHtml += `<tr class="total-row fw-bold">
        <td class="text-warning text-end pe-2">총계</td>
        <td class="text-warning">${window.fmt(tT)}</td><td class="text-warning">${window.fmt(tB)}</td>${is3D?`<td class="text-warning">${window.fmt(tM)}</td>`:''}
        <td class="text-primary">${window.fmt(tcT)}</td><td class="text-primary">${window.fmt(tcB)}</td>${is3D?`<td class="text-primary">${window.fmt(tcM)}</td>`:''}
        <td class="text-success">${window.fmt(tfT)}</td><td class="text-success">${window.fmt(tfB)}</td>${is3D?`<td class="text-success">${window.fmt(tfM)}</td>`:''}
        <td class="text-danger fs-6">${window.fmt(finT)}</td><td class="text-danger fs-6">${window.fmt(finB)}</td>${is3D?`<td class="text-danger fs-6">${window.fmt(finM)}</td>`:''}
    </tr></tbody></table>`;
    window.$('consoleTableContainer').innerHTML = tBodyHtml;

    // 💡 2. 환불/조정 이력 렌더링 루프 (마감 체크 로직 결합)
    const thM_Hist = is3D ? `<th>재료비 변화</th>` : '';
    let timelineHtml = `<table class="table table-sm table-hover table-bordered text-center align-middle mb-0" style="font-size:0.85rem;"><thead class="table-light"><tr><th>강좌명</th><th>유형</th><th>사유</th><th>수강료 변화</th><th>교재비 변화</th>${thM_Hist}<th class="no-print">삭제</th></tr></thead><tbody>`;
    let histCnt = 0;
    
    const fmtRef = (val) => val === 0 ? '0' : `-${window.fmt(val)}`;

    // 💡 [2026-12-15] 지운다 = 그 작업을 하는 것. 조정 기록은 2스텝, 환불 기록은 4스텝에서만 지운다(다른 쪽은 보기만).
    const work = window.consoleWork();
    const delBtn = (kind, i, idx, label) => work === (kind === 'adj' ? 'ADJ' : 'REF')
        ? `<button class="btn btn-sm btn-outline-danger py-0 px-1" onclick="window.cActiveEIdx=${i}; window.delConsoleHist('${kind}', ${idx});" title="${label || '삭제'}">${label ? label : '<i class="bi bi-x"></i>'}</button>`
        : `<span class="text-muted small" title="${kind === 'adj' ? '조정 기록은 2스텝(수강생 관리 및 요금 조정)에서 지웁니다' : '환불 기록은 4스텝(정산 확인 및 환불)에서 지웁니다'}">${kind === 'adj' ? '2스텝' : '4스텝'}</span>`;
    window.cEnrolls.forEach(i => {
        const e = window.E[i]; 

        e.adjusts.forEach((a, idx) => { 
            histCnt++; 
            let typeBadge = `<span class="badge bg-warning text-dark border border-warning">조정</span>`;
            let displayTitle = a.title;
            if (a.title.includes('[예외설정]')) { typeBadge = `<span class="badge bg-primary text-white border border-primary">개별공제</span>`; displayTitle = a.title.replace('[예외설정]', '').trim(); }
            const tdM = is3D ? `<td>${window.fmt(a.amtM||0)}</td>` : '';
            const isRule = a.title.includes('[예외설정]');
            timelineHtml += `<tr><td class="text-start ps-2">${window.escHtml(e.course)}</td><td>${typeBadge}</td><td class="text-start">${displayTitle}${isRule ? '<div class="small text-muted">예전 기능으로 걸어 둔 설정입니다. 새로 걸 수는 없고, 해제하면 학교 기본 순서로 계산합니다.</div>' : ''}</td><td>${window.fmt(a.amtT)}</td><td>${window.fmt(a.amtB)}</td>${tdM}<td class="no-print">${delBtn('adj', i, idx, isRule ? '해제' : '')}</td></tr>`; 
        });
        e.refunds.forEach((r, idx) => { 
            histCnt++; 
            const tdM = is3D ? `<td class="text-danger">${fmtRef(r.rm||0)}</td>` : '';
            timelineHtml += `<tr><td class="text-start ps-2">${window.escHtml(e.course)}</td><td><span class="badge bg-danger text-white">환불</span></td><td class="text-start">${window.refTyName(r)}</td><td class="text-danger">${fmtRef(r.rt)}</td><td class="text-danger">${fmtRef(r.rb)}</td>${tdM}<td class="no-print">${delBtn('ref', i, idx)}</td></tr>`;
        });
    });
    if(!histCnt) timelineHtml += `<tr><td colspan="${is3D?7:6}" class="text-muted py-3">금액 변동 이력이 없습니다.</td></tr>`;
    timelineHtml += `</tbody></table>`;
    window.$('consoleTimelineContainer').innerHTML = timelineHtml;

    // 💡 3. 하단 제어 패널 렌더링
    const e = window.E[window.cActiveEIdx], q = e.q, base = window.C[e.course]?.[q] || {t:0,b:0,m:0,mh:'4,4,4'}; 
    const fullyLockedPanel = window.isFullyLocked(q, e.course);
    const partiallyLockedPanel = window.isQuarterLocked(q) && !fullyLockedPanel;
    const disPanel = '';   // 잠겨 있어도 입력할 수 있다 — 반영할 때 풀지 묻는다

    let lockBadge = '';
    if (fullyLockedPanel) lockBadge = '<span class="badge bg-danger" title="모든 차수를 청구해 잠겼습니다. 고치려 하면 풀지 묻습니다."><i class="bi bi-lock-fill"></i> 전체 잠김(청구함)</span>';
    else if (partiallyLockedPanel) lockBadge = '<span class="badge bg-warning text-dark border border-warning" title="청구한 차수는 잠겨 있고, 고치면 남은 차수에 반영됩니다."><i class="bi bi-unlock-fill"></i> 일부 차수 잠김</span>';

    let hAction = `<h6 class="fw-bold text-dark border-bottom pb-2 d-flex justify-content-between align-items-center"><span><i class="bi bi-crosshair text-primary"></i> 선택한 강좌: <span class="text-primary">${window.escHtml(e.course)}</span></span>${lockBadge}</h6>`;
    
    const adjM_Input = is3D ? `<input type="number" id="c_adj_m" class="form-control form-control-sm text-end border-success text-success fw-bold" placeholder="재료비 증감" ${disPanel}>` : '';
    const adjCard = `<div class="card mb-2 border-warning no-print"><div class="card-header bg-warning bg-opacity-10 py-1 fw-bold small text-dark">✍️ 강좌 요금 조정</div><div class="card-body p-2"><input type="text" id="c_adj_title" class="form-control form-control-sm mb-1" placeholder="조정 사유 (예: 교재 있음)" ${disPanel}><div class="d-flex gap-1 mb-2"><input type="number" id="c_adj_t" class="form-control form-control-sm text-end" placeholder="수강료 증감" ${disPanel}><input type="number" id="c_adj_b" class="form-control form-control-sm text-end" placeholder="교재비 증감" ${disPanel}>${adjM_Input}</div><button class="btn btn-warning btn-sm w-100 fw-bold shadow-sm" onclick="window.addConsoleAdj()" ${disPanel}>조정액 반영</button></div></div>`;
    

    // 💡 [2026-12-15] 2스텝에서 열면 조정, 그 밖에서 열면 환불(consoleWork). 개별공제는 새로 걸지 않는다 —
    //    이월/상계가 생기기 전, 학기 중간에 시작하는 학교를 위해 만든 기능이라(사용자 결정 A안) 예전에 걸어 둔 것만
    //    계산에 남기고, 위 이력에서 [해제]할 수 있다(헌법 제3조).

    const goCard = () => `<div class="alert alert-light border small py-2 px-2 mb-2 no-print" style="word-break:keep-all;">${window.WORK_HINT[work]}</div>`;
    if (work === 'VIEW') {
        hAction += goCard();
    } else if (work === 'ADJ') {
        const issuedRec = window.adjustIssuedRec(e);
        hAction += issuedRec
            ? `<div class="card mb-2 border-secondary no-print"><div class="card-header bg-light py-1 fw-bold small text-dark"><i class="bi bi-lock-fill"></i> 요금 조정 — 수납요구서를 낸 뒤라 할 수 없음</div><div class="card-body p-2 small" style="word-break:keep-all;">${window.escHtml(window.adjustBlockedText(e, issuedRec)).replace(/\n/g, '<br>')}</div></div>`
            : adjCard;
        hAction += goCard();
    } else {
        // 💡 [2026-12-09] 휴강(0시수) 차수는 환불할 수업이 없어 고르지 못하게 둔다(번호는 그대로 — 잠금·청구서와 같은 순번)
        const options = window.mhArrOf(base.mh).map((h,idx)=> {
            const isSessLocked = window.SysSet.closedSess && window.SysSet.closedSess[`${q}_${idx}`];
            if (h === 0) return `<option value="${idx}" disabled>${idx+1}차수 (휴강)</option>`;
            return `<option value="${idx}">${idx+1}차수 환불 ${isSessLocked ? '(🔒잠김 — 승인하면 풀지 묻습니다)' : ''}</option>`;
        }).join('');
        
        // 💡 [2026-11-25] 환불 승인 전에 돌아온 지원금 처리 방식을 고른다(학생·분기 단위, 제6조 3의2).
        //    기본 선택값은 이 학생의 이번 분기 지정 상태. 아래 미리보기가 두 방식의 결과를 나란히 보여 준다.
        const offNow = window.isRefundOffset(q, window.cUid);
        const refModeHtml = `<div class="border-top pt-1 mt-1 mb-2"><label class="small text-muted mb-1">돌아온 지원금 처리 <span class="text-secondary">(이 학생의 ${q}분기 환불 전체에 적용)</span></label>
            <div class="d-flex flex-wrap gap-2 small">
                <label class="d-flex align-items-center gap-1"><input type="radio" class="form-check-input mt-0" name="c_ref_mode" value="carry" ${offNow ? '' : 'checked'} onchange="window.previewConsoleRefMode()" ${disPanel}> 다음 분기로 이월</label>
                <label class="d-flex align-items-center gap-1"><input type="radio" class="form-check-input mt-0" name="c_ref_mode" value="offset" ${offNow ? 'checked' : ''} onchange="window.previewConsoleRefMode()" ${disPanel}> 이번 분기에 상계${q >= 4 ? ' <span class="text-danger">(4분기는 이월하면 소멸)</span>' : ''}</label>
            </div>
            <div id="c_ref_mode_preview" class="small text-muted mt-1"></div></div>`;
        const refM_Input = is3D ? `<input type="number" id="c_ref_bk_amt_m" class="form-control form-control-sm d-none border-success text-success fw-bold" placeholder="재료비 환불" oninput="window.previewConsoleRef()" ${disPanel}>` : '';
        hAction += `<div class="card mb-2 border-danger no-print"><div class="card-header bg-danger bg-opacity-10 py-1 fw-bold small text-dark">💸 환불 처리</div><div class="card-body p-2"><select id="c_ref_ty" class="form-select form-select-sm mb-1" onchange="window.toggleRefInputs(); window.previewConsoleRef();" ${disPanel}><option value="BEFORE">개시전(전액환불)</option><option value="DISEASE">일할계산</option><option value="STUDENT">포기(구간합산)</option></select><div class="d-flex gap-1 mb-1"><select id="c_ref_idx" class="form-select form-select-sm w-50" onchange="window.updateConsoleRefHours(); window.previewConsoleRef();" ${disPanel}>${options}</select><select id="c_ref_ah" class="form-select form-select-sm w-50" onchange="window.previewConsoleRef()" ${disPanel}></select></div><div class="border-top pt-1 mt-1 mb-2"><label class="small text-muted mb-1">교재/재료비 반환 옵션</label><select id="c_ref_bk_ty" class="form-select form-select-sm mb-1" onchange="window.toggleRefInputs(); window.previewConsoleRef();" ${disPanel}><option value="NONE">반환 안함</option><option value="FULL">분기 전액 반환</option><option value="MANUAL">수동 금액 입력</option></select><div class="d-flex gap-1"><input type="number" id="c_ref_bk_amt" class="form-control form-control-sm d-none" placeholder="교재비 환불" oninput="window.previewConsoleRef()" ${disPanel}>${refM_Input}</div></div><div id="c_ref_preview" class="text-center small fw-bold text-danger mb-1 bg-light rounded py-1">예상: 수강료 0 / 교재비 0</div>${refModeHtml}<button class="btn btn-danger btn-sm w-100 fw-bold shadow-sm" onclick="window.addConsoleRef()" ${disPanel}>환불 승인</button></div></div>`;

        // 💡 [2026-11-25, 제6조 3의2] 환불 지원금 처리 방식 — 강좌가 아니라 '이 학생의 이번 분기' 단위.
        //    이 분기에 환불이 한 건이라도 있을 때만 보인다.
        const hasRefundThisQ = window.cEnrolls.some(i => (window.E[i].refunds || []).length > 0);
        if (hasRefundThisQ) {
            const isOff = window.isRefundOffset(q, window.cUid);
            const q4Hint = (q >= 4 && !isOff) ? `<div class="small text-danger mb-1">4분기는 이월할 다음 분기가 없어, 이월로 두면 환불로 돌아온 지원금이 소멸합니다.</div>` : '';
            hAction += `<div class="card mb-2 border-info no-print"><div class="card-header bg-info bg-opacity-10 py-1 fw-bold small text-dark">💱 환불 지원금 처리 — ${q}분기 이 학생 전체</div><div class="card-body p-2">
                <div class="small mb-1">현재: ${isOff ? '<span class="badge bg-info text-dark">상계</span> 이번 분기의 남은 자부담에 먼저 씀' : '<span class="badge bg-secondary">이월</span> 다음 분기 잔액으로 넘김(기본)'}</div>
                ${q4Hint}
                <div class="small text-muted mb-2">상계: 돌아온 지원금을 이 학생의 ${q}분기 남은 자부담(다른 강좌, 환불 강좌에 남은 교재비 등)에 바로 씁니다. 바꾸기 전에 바뀌는 금액을 먼저 보여 드립니다.</div>
                <button class="btn btn-outline-info btn-sm w-100 fw-bold text-dark" onclick="window.toggleRefundOffset()">${isOff ? '이월로 되돌리기' : '이번 분기에 상계하기'}</button>
            </div></div>`;
        }

        hAction += goCard();
    }

    window.$('consoleActionPanel').innerHTML = hAction;

    window.toggleRefInputs = function() { 
        const ty = window.$('c_ref_ty')?.value; 
        const bkTy = window.$('c_ref_bk_ty')?.value; 
        if(ty === 'BEFORE') { 
            if(window.$('c_ref_idx')) window.$('c_ref_idx').disabled = true; 
            if(window.$('c_ref_ah')) window.$('c_ref_ah').disabled = true; 
        } else { 
            if(window.$('c_ref_idx')) window.$('c_ref_idx').disabled = fullyLockedPanel; 
            if(window.$('c_ref_ah')) window.$('c_ref_ah').disabled = fullyLockedPanel; 
        } 
        
        if (window.$('c_ref_bk_amt')) { 
            if (bkTy === 'MANUAL') {
                window.$('c_ref_bk_amt').classList.remove('d-none'); 
                if (window.$('c_ref_bk_amt_m')) window.$('c_ref_bk_amt_m').classList.remove('d-none'); 
            } else {
                window.$('c_ref_bk_amt').classList.add('d-none'); 
                if (window.$('c_ref_bk_amt_m')) window.$('c_ref_bk_amt_m').classList.add('d-none'); 
            }
        } 
        window.updateConsoleRefHours(); 
    };
    if (work === 'REF') setTimeout(() => { window.updateConsoleRefHours(); window.toggleRefInputs(); window.previewConsoleRef(); }, 0);
};
// 💡 [2026-11-25] 학생마다 마지막으로 보던 강좌를 기억한다(이 창을 쓰는 동안만, 저장 안 함).
//    개별공제는 '강좌별' 설정인데, 콘솔을 다시 열면 늘 첫 강좌가 선택돼서 다른 강좌에 저장한
//    예외 설정이 기본값으로 돌아간 것처럼 보였다. E가 다시 만들어져도(불러오기·되돌리기) 맞도록
//    인덱스가 아니라 강좌명으로 기억한다.
window.consoleLastCourse = window.consoleLastCourse || {};
window.setConsoleActive = function(i) {
    window.cActiveEIdx = i;
    const e = window.E[i];
    if (e && window.cUid) window.consoleLastCourse[`${window.cUid}|${e.q}`] = e.course;
    window.renderConsole();
};

// 💡 조정을 넣기 전, 그 강좌에 이미 마감된 차수가 있으면 짚어준다(core-rules.md 제5조).
//    전체 마감은 아예 막지만(isFullyLocked), 일부 차수만 마감된 경우는 조정 자체가 가능하다.
//    다만 마감된 차수의 확정 금액은 이 조정으로 바뀌지 않으므로, 그 사실을 모르고 넣으면
//    "조정했는데 왜 금액이 그대로지?" 하고 같은 조정을 반복하게 된다.
async function confirmPartialLockedAdjust(enrollments) {
    const locked = [];
    enrollments.forEach(e => {
        if (window.isQuarterLocked(e.q) && !window.isFullyLocked(e.q, e.course)) locked.push(`${e.q}분기 ${e.course}`);
    });
    if (locked.length === 0) return true;
    const list = [...new Set(locked)].slice(0, 5).join(', ');
    return window.showConfirm(
        `🔒 청구해서 잠긴 차수가 있는 강좌가 포함돼 있습니다.\n(${list}${locked.length > 5 ? ' 외' : ''})\n\n` +
        `잠긴 차수의 금액은 이 조정으로 바뀌지 않고, 아직 청구하지 않은 차수에만 반영됩니다.\n` +
        `잠긴 차수까지 고치려면 4스텝 위쪽의 잠긴 차수(🔒)를 눌러 먼저 푸세요.\n\n계속하시겠습니까?`);
}

// 💡 조정은 지원금 연산에 반영되므로(제6조 2항), 예산이 소진된 학생이면 같은 학생의
//    **다른 강좌**가 받던 지원금을 끌어와 쓸 수 있다. 금액은 맞지만 그 강좌는 이미
//    행정실에 제출한 건일 수 있다.
//
//    ⚠ 이걸 조정을 적용한 '뒤'에 알려주면 통보에 그친다. 되돌리기는 1단계뿐이고, 사용자는
//      이미 벌어진 일을 수습해야 하는 처지가 된다. 그래서 적용 '전'에 가상 실행(dry run)으로
//      결과를 미리 계산해 보여주고, 진행할지 말지를 사용자가 고르게 한다.
//
//    [가상 실행이 안전한 이유] 조정을 실제로 넣어 recomputeAll()로 계산해본 뒤 도로 빼고
//    다시 recomputeAll()을 부른다. Hs/Ld/frozenSplit/baseline은 전부 C·M·F·E·SysSet에서
//    유도되는 값이라, 데이터를 원래대로 되돌리면 화면 값도 정확히 복원된다.
//    저장(save)도 렌더링도 하지 않으므로 사용자는 이 과정을 볼 수 없다.
//    ↩ 복원이 실제로 정확한지는 regression-2026-09-17.test.js가 검증한다.
//
//    돌려주는 값: true면 진행, false면 사용자가 취소한 것.
async function confirmAdjustSideEffects(touched, adjust) {
    if (typeof window.diffSplitSnapshot !== 'function' || typeof window.recomputeAll !== 'function') return true;

    const before = window.captureSplitSnapshot();
    const frozenSnap = window.snapshotFrozenState();
    let changed = [];
    try {
        touched.forEach(e => e.adjusts.push(adjust));
        window.recomputeAll();
        changed = window.diffSplitSnapshot(before, touched);
    } finally {
        // 가상 실행 되돌리기 — 조정을 빼는 것만으로는 부족하다. baseline은 재계산 생략
        // 조건(chg 지문) 때문에 가상 실행 중 갱신된 값이 그대로 남을 수 있어, 동결 스냅샷을
        // 명시적으로 되돌린 뒤 재연산한다.
        touched.forEach(e => e.adjusts.pop());
        window.restoreFrozenState(frozenSnap);
        window.recomputeAll();
    }
    // 💡 [2026-11-25] 이미 환불한 강좌가 얽히면 따로 알린다. 조정은 정산의 정정이라(제6조 5항)
    //    환불 전에 조정했던 것처럼 다시 계산되고, 그러면 이미 낸 환불 서류(환불 이력서의 3분할)와
    //    수납요구서·청구서 숫자가 바뀔 수 있다. 환불 뒤 조정은 대개 실수로 생기므로 사용자는 변화를
    //    예상하고 있지만, 무엇이 얼마나 바뀌는지는 미리 정확히 보여 줘야 한다.
    const touchedRefunded = touched.filter(e => (e.refunds || []).length > 0);
    const changedRefunded = changed.filter(r => r.refunded);
    if (changed.length === 0 && touchedRefunded.length === 0) return true;   // 파급효과 없음 → 묻지 않고 진행

    const fmtRow = r => {
        const parts = [];
        if (r.cho3.before !== r.cho3.after) parts.push(`초3 ${window.fmt(r.cho3.before)}→${window.fmt(r.cho3.after)}`);
        if (r.free.before !== r.free.after) parts.push(`자유 ${window.fmt(r.free.before)}→${window.fmt(r.free.after)}`);
        if (r.self.before !== r.self.after) parts.push(`자부담 ${window.fmt(r.self.before)}→${window.fmt(r.self.after)}`);
        return `· ${r.dp} ${r.nm} / ${r.q}분기 ${r.c}${r.refunded ? ' [환불 처리된 강좌]' : ''}\n   ${parts.join(' · ')}`;
    };

    let msg = '';
    if (touchedRefunded.length || changedRefunded.length) {
        const names = [...new Set(touchedRefunded.map(e => `${e.q}분기 ${e.course}`).concat(changedRefunded.map(r => `${r.q}분기 ${r.c}`)))];
        msg += `⚠ 이미 환불 처리된 강좌가 이 조정의 영향을 받습니다: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ' 외' : ''}\n\n` +
               `조정은 정산의 정정이라, 조정을 환불 전에 했던 것처럼 다시 계산됩니다. ` +
               `그래서 환불 이력서의 그 환불 3분할(초3·자유·자부담)도 바뀔 수 있습니다.\n\n`;
    }
    if (changed.length) {
        msg += `이 조정으로 직접 고치지 않은 강좌의 금액도 바뀝니다 (${changed.length}건).\n` +
               `${changed.slice(0, 6).map(fmtRow).join('\n')}${changed.length > 6 ? `\n· … 외 ${changed.length - 6}건` : ''}\n\n` +
               `같은 학생의 지원금 예산을 함께 쓰기 때문이며, 금액 자체는 정상입니다(조정을 제때 했어도 같은 결과).\n\n`;
    }
    msg += `※ 교육비 청구서는 청구한 차수가 잠겨 있어 바뀌지 않습니다(풀었다면 다음 청구서에 정정분으로 실립니다).\n\n적용하시겠습니까?`;
    return window.showConfirm(msg);
}

window.addConsoleAdj = async function() {
    const e = window.E[window.cActiveEIdx];
    // 입력값은 잠금을 풀기 전에 읽는다 — 풀면 콘솔이 다시 그려져 칸이 비워진다(2026-12-07)
    const is3D = window.SysSet.accType === 'SEPARATED';
    const t = window.val('c_adj_title');
    const aT = window.num(window.val('c_adj_t'));
    const aB = window.num(window.val('c_adj_b'));
    const aM = is3D ? window.num(window.val('c_adj_m')) : 0;

    if(!t) return window.showAlert('조정 사유 필수');
    if (!(await window.guardAdjust([e]))) return;
    if (!(await window.unlockForEdit(e.q, e.course, `${e.name} ${e.course} 조정`))) return;
    if (!(await confirmPartialLockedAdjust([e]))) return;

    const adj = { title:t, amtT:aT, amtB:aB, amtM:aM };
    if (!(await confirmAdjustSideEffects([e], adj))) return;
    window.commitState(() => { e.adjusts.push(adj); }, null, `[${e.name}] ${e.course} 개별 조정 등록`);
};

// 💡 콘솔 환불 입력칸에서 환불 레코드를 만든다(승인·미리보기 공용).
function readConsoleRefund(e) {
    const si = window.num(window.$('c_ref_idx').value);
    const base = window.C[e.course]?.[e.q] || {t:0, b:0, m:0, mh:'4,4,4'};
    const is3D = window.SysSet.accType === 'SEPARATED';
    const ty = window.val('c_ref_ty');
    const ah = window.num(window.val('c_ref_ah'));
    const bkTy = window.val('c_ref_bk_ty');
    const bkAmt = bkTy === 'MANUAL' ? window.num(window.val('c_ref_bk_amt')) : 0;
    const bkAmtM = (is3D && bkTy === 'MANUAL') ? window.num(window.val('c_ref_bk_amt_m')) : 0;
    const finalRm = (bkTy === 'FULL') ? (base.m || 0) : (bkTy === 'MANUAL' ? bkAmtM : 0);
    let tyNm = '';
    if (ty === 'BEFORE') tyNm = '개시전(전액)';
    else if (ty === 'DISEASE') tyNm = `${si+1}차 일할계산(${ah}시수)`;
    else if (ty === 'STUDENT') tyNm = `${si+1}차 포기(${ah}시수)`;
    return { si, tyNm, refund: { sessIdx:si, ty, ah, reqBk:false, bkRefTy: bkTy, bkRefAmt: bkAmt, bkRefAmtM: bkAmtM, rt:0, rb:0, rm: finalRm, tyNm } };
}
function consoleRefMode() {
    const el = document.querySelector('input[name="c_ref_mode"]:checked');
    return el ? el.value : 'carry';
}

// 💡 [2026-11-25] 환불을 승인하기 '전에' 이월/상계 결과를 나란히 보여 준다(가상 계산, 저장 안 함).
//    입력이 바뀔 때마다 부르면 무거우니 잠깐 기다렸다가 한 번만 계산한다.
let __refModeTimer = null;
window.previewConsoleRefMode = function() {
    clearTimeout(__refModeTimer);
    __refModeTimer = setTimeout(() => {
        const box = window.$('c_ref_mode_preview'); if (!box || window.cActiveEIdx < 0) return;
        const e = window.E[window.cActiveEIdx];
        if (!e || window.isFullyLocked(e.q, e.course)) { box.innerHTML = ''; return; }
        const { si, refund } = readConsoleRefund(e);
        if (refund.ty !== 'BEFORE' && window.SysSet.closedSess && window.SysSet.closedSess[`${e.q}_${si}`]) { box.innerHTML = ''; return; }
        const stuId = window.uid(e.g, e.b, e.n, e.name);
        const line = mode => {
            const out = window.previewRefundOutcome([{ e, refund }], mode);
            const cur = out.stuQ.find(s => s.q === e.q && s.id === stuId) || { before: 0, after: 0 };
            const later = out.stuQ.filter(s => s.id === stuId && s.q !== e.q).reduce((a, s) => a + (s.after - s.before), 0);
            let t = `이번 분기 자부담 ${window.fmt(cur.before)} → <b>${window.fmt(cur.after)}</b>`;
            if (later) t += ` · 다른 분기 자부담 ${later > 0 ? '+' : ''}${window.fmt(later)}`;
            return t;
        };
        const curOn = window.isRefundOffset(e.q, stuId);
        const others = window.cEnrolls.filter(i => i !== window.cActiveEIdx && (window.E[i].refunds || []).length > 0).length;
        const chosen = consoleRefMode();
        const switching = others > 0 && ((chosen === 'offset') !== curOn);
        box.innerHTML = `<div>· 이월이면: ${line('carry')}</div><div>· 상계면: ${line('offset')}</div>` +
            (switching ? `<div class="text-danger">이 학생의 이번 분기 기존 환불 ${others}건도 같은 방식으로 바뀝니다.</div>` : '');
    }, 250);
};

// 💡 [2026-12-02] 이미 포기 환불한 강좌에 같은·뒤 차수 환불을 또 넣는 경우를 거른다.
//    엔진은 이미 환불한 시수를 다시 환불하지 않으므로(recalcEnrollment) 이런 환불의 수강료는 0원이다.
//    - 교재/재료비 반환도 없으면 아무 의미 없는 줄이라 막는다(포기 시점을 바꾸려던 것일 가능성이 크다).
//    - 교재/재료비 반환이 있으면 그것만 반영된다고 알리고 확인을 받는다.
//    반환값: 'block' | 'confirm' | null(문제없음). msg는 사용자에게 보일 문장.
window.refundOverlap = function(e, ty, si, bkTy) {
    const prev = (e.refunds || []).filter(r => r.ty === 'STUDENT');
    if (!prev.length || ty === 'BEFORE') return null;
    const w = Math.min(...prev.map(r => r.sessIdx));
    if (ty === 'DISEASE' && si <= w) return null; // 포기 전·포기한 차수의 결석 일할은 정상
    const head = `이 강좌는 이미 ${w + 1}차에서 포기 환불했습니다. 그 뒤 수업은 이미 환불돼서, 이 환불의 수강료는 0원입니다.`;
    const how = `포기 시점이나 시수를 바꾸려면 처리 이력에서 기존 포기 환불을 삭제하고 다시 넣어 주세요.`;
    if (!bkTy || bkTy === 'NONE') return { kind: 'block', msg: `${head}\n\n${how}` };
    return { kind: 'confirm', msg: `${head}\n교재/재료비 반환만 반영됩니다.\n\n${how}\n\n교재/재료비 반환만 등록할까요?` };
};

window.addConsoleRef = async function() {
    const e = window.E[window.cActiveEIdx];
    const si = window.num(window.$('c_ref_idx').value);
    const overlap = window.refundOverlap(e, window.val('c_ref_ty'), si, window.val('c_ref_bk_ty'));
    if (overlap && overlap.kind === 'block') { window.showAlert(overlap.msg); return; }
    if (overlap && overlap.kind === 'confirm' && !(await window.showConfirm(overlap.msg))) return;
    // ⚠ [2026-12-07] 입력값은 잠금을 풀기 '전에' 읽는다. 잠금을 풀면 콘솔이 다시 그려져 입력칸이
    //    기본값(개시전·이월)으로 돌아가서, 뒤에 읽으면 고른 것과 다른 환불이 저장됐다
    //    (일할 2시수 → 개시전 전액). test/unlock-keeps-input.test.js
    const mode = consoleRefMode();
    const { refund: draft } = readConsoleRefund(e);
    const { refund, tyNm } = readConsoleRefund(e);
    const from = window.refundUnlockFrom(e.q, e.course, refund.ty, si, [{ e, refunds: [...(e.refunds || []), refund] }]);
    if (!(await window.askUnlock(e.q, from, `${e.name} ${e.course} 환불`))) return;

    // 💡 [2026-11-25] 이월/상계를 환불과 함께 정한다. 상계를 고르면(또는 이 학생 분기의 지정을
    //    바꾸면) 환불한 강좌 말고도 바뀌는 강좌를 먼저 보여 주고 확인을 받는다.
    const stuId = window.uid(e.g, e.b, e.n, e.name);
    const wantOn = mode === 'offset';
    const curOn = window.isRefundOffset(e.q, stuId);
    if (wantOn || wantOn !== curOn) {
        const out = window.previewRefundOutcome([{ e, refund: draft }], mode);
        const side = out.changed.filter(r => !(r.c === e.course && r.q === e.q));
        if (side.length || wantOn !== curOn) {
            const lines = side.slice(0, 6).map(r => {
                const parts = [];
                if (r.cho3.before !== r.cho3.after) parts.push(`초3 ${window.fmt(r.cho3.before)}→${window.fmt(r.cho3.after)}`);
                if (r.free.before !== r.free.after) parts.push(`자유 ${window.fmt(r.free.before)}→${window.fmt(r.free.after)}`);
                if (r.self.before !== r.self.after) parts.push(`자부담 ${window.fmt(r.self.before)}→${window.fmt(r.self.after)}`);
                return `· ${r.q}분기 ${r.c}: ${parts.join(' · ')}`;
            });
            const msg = `환불을 승인하면서 돌아온 지원금을 【${wantOn ? '이번 분기에 상계' : '다음 분기로 이월'}】합니다.\n` +
                (wantOn !== curOn && window.cEnrolls.some(i => i !== window.cActiveEIdx && (window.E[i].refunds || []).length > 0)
                    ? `(이 학생의 ${e.q}분기 처리 방식이 ${curOn ? '상계 → 이월' : '이월 → 상계'}로 바뀌며, 이번 분기 기존 환불에도 적용됩니다)\n` : '') +
                (side.length ? `\n환불한 강좌 말고도 아래 금액이 바뀝니다 (${side.length}건).\n${lines.join('\n')}${side.length > 6 ? `\n· … 외 ${side.length - 6}건` : ''}\n\n※ 이미 서류를 낸 강좌라면 과오납 반환이나 추가 징수가 필요할 수 있습니다.\n` : '\n') +
                `\n승인하시겠습니까?`;
            if (!(await window.showConfirm(msg))) return;
        }
    }

    // 환불 등록과 처리 방식 지정을 한 번에 저장한다(되돌리기 한 번에 둘 다 돌아간다).
    window.commitState(() => {
        window.captureEnrollmentBaseline(e); // 반드시 push 이전에(baseline은 "환불 전" 스냅샷이어야 함)
        e.refunds.push(refund);
        window.updateFrozenSplit(e);
        if (wantOn !== curOn) {
            window.SysSet.refundOffset = window.SysSet.refundOffset || {};
            const key = window.refundOffsetKey(e.q, stuId);
            if (wantOn) window.SysSet.refundOffset[key] = { at: new Date().toISOString() };
            else delete window.SysSet.refundOffset[key];
        }
    }, null, `[${e.name}] ${e.course} 환불 등록(${tyNm}, ${wantOn ? '상계' : '이월'})`);
};

// 💡 [2026-11-25, 제6조 3의2] 이 학생·이번 분기의 환불 지원금 처리 방식을 이월 ↔ 상계로 바꾼다.
//    바꾸기 전에 가상 실행으로 바뀌는 금액(다른 분기 포함)을 보여 주고 확인을 받는다.
window.toggleRefundOffset = async function() {
    const q = window.gQ, stuId = window.cUid;
    if (!stuId) return;
    const on = !window.isRefundOffset(q, stuId);
    const changed = window.previewRefundOffset(q, stuId, on);

    let msg;
    if (changed.length === 0) {
        msg = `${on ? '상계로 바꿔도' : '이월로 되돌려도'} 금액이 바뀌는 강좌가 없습니다.\n` +
              `(남은 자부담이 없거나, 해당 차수가 마감돼 있으면 그렇습니다.)\n\n그래도 ${on ? '상계로 지정' : '이월로 되돌리기'}하시겠습니까?`;
    } else {
        const selfDelta = {};
        changed.forEach(r => { selfDelta[r.q] = (selfDelta[r.q] || 0) + (r.self.after - r.self.before); });
        const lines = changed.slice(0, 8).map(r => {
            const parts = [];
            if (r.cho3.before !== r.cho3.after) parts.push(`초3 ${window.fmt(r.cho3.before)}→${window.fmt(r.cho3.after)}`);
            if (r.free.before !== r.free.after) parts.push(`자유 ${window.fmt(r.free.before)}→${window.fmt(r.free.after)}`);
            if (r.self.before !== r.self.after) parts.push(`자부담 ${window.fmt(r.self.before)}→${window.fmt(r.self.after)}`);
            return `· ${r.q}분기 ${r.c}: ${parts.join(' · ')}`;
        });
        const sum = Object.keys(selfDelta).sort().map(k => `${k}분기 ${selfDelta[k] > 0 ? '+' : ''}${window.fmt(selfDelta[k])}원`).join(', ');
        const otherQ = changed.some(r => r.q !== q);
        msg = `${q}분기 환불 지원금을 ${on ? '【상계】로 바꾸면' : '【이월】로 되돌리면'} 아래 금액이 바뀝니다 (${changed.length}건).\n\n` +
              `${lines.join('\n')}${changed.length > 8 ? `\n· … 외 ${changed.length - 8}건` : ''}\n\n` +
              `자부담 변화: ${sum}\n\n` +
              `※ 이미 수납요구서를 낸 강좌라면, 자부담이 줄면 과오납 반환이, 늘면 추가 징수가 필요할 수 있습니다.` +
              (otherQ ? `\n※ ${q}분기에 지원금을 ${on ? '당겨 쓰는' : '덜 쓰는'} 만큼 다음 분기 시작 잔액이 달라져 다른 분기 금액도 바뀝니다.` : '') +
              `\n\n바꾸시겠습니까?`;
    }
    if (!(await window.showConfirm(msg))) return;

    window.commitState(() => {
        window.SysSet.refundOffset = window.SysSet.refundOffset || {};
        const key = window.refundOffsetKey(q, stuId);
        if (on) window.SysSet.refundOffset[key] = { at: new Date().toISOString() };
        else delete window.SysSet.refundOffset[key];
    }, null, `${q}분기 환불 지원금 처리: ${on ? '상계' : '이월'}`);
};

// 💡 [2026-12-15] 개별공제(saveConsoleRule)는 새로 걸지 않는다(사용자 결정 A안). 예전에 걸어 둔 설정은 엔진이 그대로
//    계산하고(헌법 제3조), 학생 창 이력의 [해제](delConsoleHist의 '[예외설정]' 줄)로만 지운다.

// 💡 eIdx를 생략하면(학생콘솔에서 호출) 지금 보고 있는 강좌(cActiveEIdx)를 대상으로 삼고,
// 강좌콘솔의 "강좌 처리 이력"에서는 그 줄이 속한 등록의 window.E 인덱스를 직접 넘겨서 재사용한다.
window.delConsoleHist = async function(ty, idx, eIdx = window.cActiveEIdx) {
    const e = window.E[eIdx];
    if (ty === 'adj' && !(await window.guardAdjust([e]))) return;
    const from = ty === 'ref' ? window.refundUnlockFrom(e.q, e.course, e.refunds[idx].ty, e.refunds[idx].sessIdx || 0, [{ e, refunds: e.refunds.filter((_, i) => i !== idx) }]) : 0;
    if (!(await window.askUnlock(e.q, from, `${e.name} ${e.course} ${ty === 'ref' ? '환불' : '조정'} 이력 삭제`))) return;

    if (ty === 'adj' && e.adjusts[idx].title.includes('[예외설정]')) {
        if (!(await window.showConfirm('이 이력을 삭제하면 설정된 개별 공제 룰이 모두 글로벌 설정(기본값)으로 초기화됩니다.\n진행하시겠습니까?'))) return;
    }

    window.commitState(() => {
        if (ty === 'adj') {
            const adj = e.adjusts[idx];
            if (adj.title.includes('[예외설정]')) {
                e.overrideCho3 = null; e.overrideFree = null;
                e.adjusts = e.adjusts.filter(a => !a.title.includes('[예외설정]'));
            } else { e.adjusts.splice(idx, 1); }
        } else {
            e.refunds.splice(idx, 1);
            window.updateFrozenSplit(e); // baseline은 그대로 두고, 남은 refunds 기준으로 frozenSplit만 재계산(0건이면 완전히 라이브로 복귀)
        }
    }, null, `[${e.name}] ${e.course} ${ty === 'adj' ? '조정' : '환불'} 이력 삭제`);
};

window.moveCourseSeq = function(eIdx, dir) {
    const e = window.E[eIdx]; if (window.isQuarterLocked(e.q)) return window.showAlert('🔒 마감된 분기이므로 순서를 변경할 수 없습니다.');
    window.commitState(() => {
        let siblings = window.E.filter(x => window.uid(x.g, x.b, x.n, x.name) === window.cUid && x.q === e.q);
        siblings.sort((a,b) => (a.seq || 0) - (b.seq || 0) || a.course.localeCompare(b.course));
        siblings.forEach((x, i) => { x.seq = i; });
        const currIdx = siblings.findIndex(x => x === e); const targetIdx = currIdx + dir;
        if (targetIdx >= 0 && targetIdx < siblings.length) {
            let temp = siblings[currIdx].seq; siblings[currIdx].seq = siblings[targetIdx].seq; siblings[targetIdx].seq = temp;
            window.cEnrolls.sort((a, b) => (window.E[a].seq || 0) - (window.E[b].seq || 0) || window.E[a].course.localeCompare(window.E[b].course));
        }
    }, null, `[${e.name}] 강좌 차감 순서 변경`);
};

window.curCrsName = ''; window.curCrsQ = 1; window.curCrsIsExact = false; window.curMoveIdxs = [];

// 1. 팝업창을 열 때 입력칸 초기화 및 3D(재료비) 모드 동적 표출
window.openCourseSummary = function(cName, q, mode = 'EDIT') {
    if (mode === 'EDIT' && window.consoleWork() === 'VIEW') mode = 'REPORT';   // 1·3·5·6스텝에서 열면 보기만(2026-12-15)
    if(!window.$('crsSummaryTitle') || !window.mdlCrsSummary) return;
    window.curCrsName = cName; window.curCrsQ = q; window.curCrsIsExact = !!window.C[cName];
    window.curCrsMode = mode; window.curCrsSess = 'ALL';
    // 💡 [2026-12-15] 2스텝에서 열면 [일괄 조정]만, 그 밖에서 열면 [일괄 환불]만 보인다(조정 = 수납 전, 환불 = 수납 뒤).
    window.curBulkTab = window.consoleWork();
    const adjTabBtn = document.querySelector('button[data-bs-target="#bulkAdjPane"]');
    const refTabBtn = document.querySelector('button[data-bs-target="#bulkRefPane"]');
    [[adjTabBtn, 'ADJ'], [refTabBtn, 'REF']].forEach(([b, k]) => { if (b && b.parentElement) b.parentElement.style.display = window.curBulkTab === k ? '' : 'none'; });
    const showBtn = window.curBulkTab === 'ADJ' ? adjTabBtn : refTabBtn;
    if (showBtn && typeof bootstrap !== 'undefined') bootstrap.Tab.getOrCreateInstance(showBtn).show();
    if (window.$('bulkWorkHint')) window.$('bulkWorkHint').innerHTML = window.WORK_HINT[window.curBulkTab] || '';

    const fullyLocked = window.isFullyLocked(q, cName);
    const partiallyLocked = window.isQuarterLocked(q) && !fullyLocked;
    let badge = '';
    if (fullyLocked) badge = `<span class="badge bg-danger align-middle ms-2" style="font-size:0.8rem;" title="모든 차수를 청구해 잠겼습니다. 고치려 하면 풀지 묻습니다."><i class="bi bi-lock-fill"></i> 전체 잠김(청구함)</span>`;
    else if (partiallyLocked) badge = `<span class="badge bg-warning text-dark align-middle ms-2" style="font-size:0.8rem;"><i class="bi bi-unlock-fill"></i> 일부 차수 잠김</span>`;

    if (mode === 'REPORT') {
        window.$('crsSummaryTitle').innerHTML = `<i class="bi bi-file-earmark-text-fill"></i> [${q}분기] ${cName} 상세 명세서 (조회전용)` + badge;
        if (window.$('bulkActionWrap')) window.$('bulkActionWrap').style.display = 'none';
    } else {
        window.$('crsSummaryTitle').innerHTML = `<i class="bi bi-collection-play-fill"></i> [${q}분기] ${cName} 정산 명세 및 ${window.curBulkTab === 'ADJ' ? '요금 조정' : '환불'}` + badge;
        
        // 💡 3구역 입력칸 초기화 및 3D 동적 할당
        if(window.$('bulk_memo')) window.$('bulk_memo').value = ''; 
        if(window.$('bulk_adj_t')) window.$('bulk_adj_t').value = ''; 
        if(window.$('bulk_adj_b')) window.$('bulk_adj_b').value = '';
        const is3DPanel = window.SysSet.accType === 'SEPARATED';
        if(window.$('bulk_adj_m')) window.$('bulk_adj_m').value = '';
        if(window.$('bulk_adj_m_wrap')) window.$('bulk_adj_m_wrap').style.display = is3DPanel ? '' : 'none';
        if(window.$('bulk_ref_ty')) window.$('bulk_ref_ty').value = 'BEFORE';
        if(window.$('bulk_ref_bk_ty')) window.$('bulk_ref_bk_ty').value = 'NONE';
        if(window.$('bulk_ref_bk_amt')) window.$('bulk_ref_bk_amt').value = '';
        if(window.$('bulk_ref_bk_amt_m')) window.$('bulk_ref_bk_amt_m').value = '';
        if(window.$('bulk_ref_manual_row')) window.$('bulk_ref_manual_row').classList.add('d-none');
        if(window.$('bulk_ref_bk_amt_m_wrap')) window.$('bulk_ref_bk_amt_m_wrap').classList.add('d-none');

        const wrap = window.$('bulkActionWrap');
        if (wrap) wrap.style.display = 'block';   // 잠겨 있어도 보인다 — 적용할 때 풀지 묻는다(2026-12-02)
    }

    window.renderCourseModalBody([]); window.mdlCrsSummary.show();
};

// 💡 교육비 청구서 전용 상세 보기: 부서 합계가 아니라 "학생별 강사료/수용비 안분 내역"을 보여준다.
//    기존 openCourseSummary(REPORT)는 초3/자유/자부담 축의 학생 정산 내역만 보여줘서,
//    청구서 화면(강사료 vs 수용비를 보여주는 화면)에서 "이 강사료 합계가 왜 이렇게
//    나왔는지" 검증하려는 목적에는 맞지 않았다 — 이 함수는 같은 카테고리(원가/초3/자유/자부담)를
//    청구서와 동일한 축(계/강사료/수용비)으로 학생별로 풀어서 보여준다.
window.openInvoiceDetail = function(cName, q) {
    if(!window.$('crsSummaryTitle') || !window.mdlCrsSummary) return;
    window.curCrsName = cName; window.curCrsQ = q; window.curCrsIsExact = !!window.C[cName];
    window.curCrsMode = 'INVOICE';
    window.curInvView = 'CASE'; window.curInvCase = null; // 열 때마다 케이스별 목록부터
    // 💡 청구서 화면에서 이미 선택돼 있는 차수 필터(전체/1/2/3차수)를 그대로 이어받는다.
    //    안 그러면 방금 화면에서 본 부서 합계와 모달에서 보는 학생별 합계가 서로 안 맞아 보인다.
    const invFilt = window.val('p_sInvoice') || 'ALL';
    window.curCrsSess = invFilt === 'ALL' ? 'ALL' : String(Number(invFilt) - 1);

    if (window.$('bulkActionWrap')) window.$('bulkActionWrap').style.display = 'none';
    window.$('crsSummaryTitle').innerHTML = `<i class="bi bi-receipt"></i> [${q}분기] ${window.escHtml(cName)} 청구서 상세 — 케이스별·학생별 강사료·수용비 내역`;

    window.renderCourseModalBody([]); window.mdlCrsSummary.show();
};

window.renderCourseModalBody = function(savedUids = []) {
    const is3D = window.SysSet.accType === 'SEPARATED';
    const cName = window.curCrsName; 
    const q = window.curCrsQ; 
    const isExact = window.curCrsIsExact; 
    const fullyLocked = window.isFullyLocked(q, cName);
    const mode = window.curCrsMode || 'EDIT';
    const sessFilt = window.curCrsSess || 'ALL'; 

    const list = window.Hs.filter(h => h.q === q && (isExact ? h.c === cName : h.c.replace(/\s*\([A-Za-z가-힣0-9]+\)$/, '').trim() === cName));
    let base = {t:0, b:0, m:0}; 
    if (isExact) { base = window.C[cName]?.[q] || {t:0, b:0, m:0}; } 
    else if (list.length > 0) { base = window.C[list[0].c]?.[q] || {t:0, b:0, m:0}; }
    
    let headerLabel = (mode === 'REPORT' || mode === 'INVOICE') ? '정산인원' : '수강인원';

    let sessBtnHtml = '';
    if (mode === 'REPORT' || mode === 'INVOICE') {
        const mhs = window.mhArrOf(base.mh), maxSess = mhs.length || 3;   // 휴강 포함 원래 순번(차수별 금액과 같은 순번)
        sessBtnHtml = `<div class="btn-group btn-group-sm mt-3 w-100" role="group"><button type="button" class="btn ${sessFilt==='ALL'?'btn-dark':'btn-outline-dark'}" onclick="window.curCrsSess='ALL'; window.renderCourseModalBody();">전체 차수</button>`;
        for (let i=0; i<maxSess; i++) {
            sessBtnHtml += `<button type="button" class="btn ${sessFilt===String(i)?'btn-dark':'btn-outline-dark'}" onclick="window.curCrsSess='${window.escAttr(i)}'; window.renderCourseModalBody();">${i+1}차수만${mhs[i] === 0 ? '(휴강)' : ''}</button>`;
        }
        sessBtnHtml += `</div>`;
    }

    const mBaseHtml = is3D ? `<div><strong>기초 재료비:</strong> ${window.fmt(base.m||0)}원</div>` : '';
    window.$('crsSummaryTop').innerHTML = `<div class="p-2 bg-light border rounded text-center"><div class="d-flex justify-content-around"><div><strong>기초 수강료:</strong> ${window.fmt(base.t)}원</div><div><strong>기초 교재비:</strong> ${window.fmt(base.b)}원</div>${mBaseHtml}<div><strong>${headerLabel}:</strong> <span class="text-primary fw-bold">${list.length}명</span></div></div>${sessBtnHtml}</div>`;
    
    let h = '';
    if(!list.length) { 
        h = `<tr><td colspan="15" class="text-muted py-4">수강생이 없습니다.</td></tr>`; 
        if(window.$('crsSummaryHead')) window.$('crsSummaryHead').innerHTML = `<tr><th>안내</th></tr>`;
    } else {
        list.sort((a,b)=>{ let aP = a.dp.split('-').map(Number); let bP = b.dp.split('-').map(Number); return (aP[0]-bP[0]) || (aP[1]-bP[1]) || (aP[2]-bP[2]); });
        
        if (mode === 'REPORT') {
            const thM_base = is3D ? `<th class="table-warning">재료비</th>` : '';
            const thM_cho3 = is3D ? `<th class="bg-cho3">초3 재료</th>` : '';
            const thM_free = is3D ? `<th class="bg-free">자유 재료</th>` : '';
            const thM_fin = is3D ? `<th class="text-danger">최종 재료</th>` : '';
            if(window.$('crsSummaryHead')) window.$('crsSummaryHead').innerHTML = `<tr><th data-col="dp">학적</th><th>이름</th><th>대상</th><th class="table-warning">수강료</th><th class="table-warning">교재비</th>${thM_base}<th class="bg-cho3">초3 수강</th><th class="bg-cho3">초3 교재</th>${thM_cho3}<th class="bg-free">자유 수강</th><th class="bg-free">자유 교재</th>${thM_free}<th class="text-danger">최종 수강</th><th class="text-danger">최종 교재</th>${thM_fin}<th>산출근거</th></tr>`;
            
            const cSum = {sT:0, sB:0, sM:0, tc:0, bc:0, mc:0, tf:0, bf:0, mf:0, finT:0, finB:0, finM:0};
            list.forEach(hItem => { 
                let d = hItem;
                if (sessFilt !== 'ALL') {
                    const tSess = Number(sessFilt);
                    const sd = hItem.sessDetails[tSess];
                    if (sd) { d = { ...hItem, sT: sd.tT, sB: sd.tB, sM: sd.tM||0, tc: sd.tc, bc: sd.bc, mc: sd.mc||0, tf: sd.tf, bf: sd.bf, mf: sd.mf||0, finT: sd.finT, finB: sd.finB, finM: sd.finM||0 }; }
                    else { d = { ...hItem, sT: 0, sB: 0, sM: 0, tc: 0, bc: 0, mc: 0, tf: 0, bf: 0, mf: 0, finT: 0, finB: 0, finM: 0 }; }
                }

                cSum.sT += d.sT; cSum.sB += d.sB; cSum.sM += (d.sM||0); cSum.tc+=d.tc; cSum.bc+=d.bc; cSum.mc+=(d.mc||0); cSum.tf+=d.tf; cSum.bf+=d.bf; cSum.mf+=(d.mf||0); cSum.finT+=d.finT; cSum.finB+=d.finB; cSum.finM+=(d.finM||0);
                
                let targetBadge = '';
                const isChildcareItem = hItem.isF && window.F.find(f => window.uid(f.g, f.b, f.n, f.name) === hItem.id)?.reason === 'CHILDCARE_REDUCED';
                if (hItem.isC) targetBadge += `<span class="badge badge-cho3">초3</span>`;
                if (hItem.isF) targetBadge += isChildcareItem ? `<span class="badge badge-childcare">육아</span>` : `<span class="badge badge-free">자유</span>`;
                if (!targetBadge) targetBadge = `<span class="badge bg-light text-secondary border">일반</span>`;
                
                let auditBadge = window.getExceptionBadges(hItem.e);
                const classNameTag = !isExact ? `<span class="badge bg-secondary ms-1" style="font-size:0.7em;">${hItem.c.replace(cName,'').replace(/[()]/g,'').trim()}반</span>` : '';
                
                const tdM_base = is3D ? `<td>${window.fmt(d.sM||0)}</td>` : '';
                const tdM_cho3 = is3D ? `<td class="bg-cho3 text-primary">${window.fmt(d.mc||0)}</td>` : '';
                const tdM_free = is3D ? `<td class="bg-free text-success">${window.fmt(d.mf||0)}</td>` : '';
                const tdM_fin = is3D ? `<td class="text-danger fw-bold">${window.fmt(d.finM||0)}</td>` : '';

                h += `<tr><td data-t="s" data-col="dp">${hItem.dp}</td><td class="fw-bold text-start ps-2"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(hItem.id)}')">${window.escHtml(hItem.nm)}</span>${window.homonymBadge(hItem.nm)}${classNameTag}</td><td>${targetBadge}</td><td>${window.fmt(d.sT)}</td><td>${window.fmt(d.sB)}</td>${tdM_base}<td class="bg-cho3 text-primary">${window.fmt(d.tc)}</td><td class="bg-cho3 text-primary">${window.fmt(d.bc)}</td>${tdM_cho3}<td class="bg-free text-success">${window.fmt(d.tf)}</td><td class="bg-free text-success">${window.fmt(d.bf)}</td>${tdM_free}<td class="text-danger fw-bold">${window.fmt(d.finT)}</td><td class="text-danger fw-bold">${window.fmt(d.finB)}</td>${tdM_fin}<td class="text-start" style="font-size:0.8rem;">${auditBadge}</td></tr>`;
            });

            const tdSumM_base = is3D ? `<td class="text-warning">${window.fmt(cSum.sM)}</td>` : '';
            const tdSumM_cho3 = is3D ? `<td class="text-primary">${window.fmt(cSum.mc)}</td>` : '';
            const tdSumM_free = is3D ? `<td class="text-success">${window.fmt(cSum.mf)}</td>` : '';
            const tdSumM_fin = is3D ? `<td class="text-danger">${window.fmt(cSum.finM)}</td>` : '';
            h += `<tr class="total-row fw-bold sticky-bottom-row"><td colspan="3" class="text-end pe-3 text-warning">총 합계</td><td class="text-warning">${window.fmt(cSum.sT)}</td><td class="text-warning">${window.fmt(cSum.sB)}</td>${tdSumM_base}<td class="text-primary">${window.fmt(cSum.tc)}</td><td class="text-primary">${window.fmt(cSum.bc)}</td>${tdSumM_cho3}<td class="text-success">${window.fmt(cSum.tf)}</td><td class="text-success">${window.fmt(cSum.bf)}</td>${tdSumM_free}<td class="text-danger">${window.fmt(cSum.finT)}</td><td class="text-danger">${window.fmt(cSum.finB)}</td>${tdSumM_fin}<td></td></tr>`;

        } else if (mode === 'INVOICE') {
            // 💡 교육비 청구서와 같은 축(원가/초3/자유/자부담 각각을 강사료·수용비로 3분할)으로 보여준다.
            //    청구서는 수강료(T)만 다루므로(교재비 무관) 여기도 동일하다.
            // 💡 [2026-11-26] 기본 화면은 '케이스별'(같은 금액끼리 묶은 줄 — 행정망 품의에 단가 × 인원으로
            //    옮겨 적는 단위)이고, 케이스를 누르면 그 케이스의 학생만 학생별로 본다. 케이스는 청구서 파일의
            //    [케이스별 상세] 시트와 같은 함수(buildInvoiceCases)로 만들어 번호까지 같다.
            const sFiltInv = sessFilt === 'ALL' ? 'ALL' : String(Number(sessFilt) + 1);
            const cases = window.buildInvoiceCases(q, sFiltInv, it => isExact ? it.h.c === cName : it.dept === cName);
            const caseOf = new Map();
            cases.forEach(c => c.items.forEach(it => caseOf.set(it.h, c)));
            if (window.curInvCase && !cases.some(c => c.no === window.curInvCase)) window.curInvCase = null;
            const view = window.curInvView === 'STU' ? 'STU' : 'CASE';
            const pickCase = view === 'STU' ? window.curInvCase : null;

            const vBtn = (v, label) => `<button type="button" class="btn ${view === v ? 'btn-primary' : 'btn-outline-primary'}" onclick="window.curInvView='${v}'; window.curInvCase=null; window.renderCourseModalBody();">${label}</button>`;
            const caseNote = pickCase
                ? `<span class="small fw-bold text-primary">케이스 ${pickCase}의 학생만 보는 중</span> <button type="button" class="btn btn-sm btn-link p-0" onclick="window.curInvView='CASE'; window.curInvCase=null; window.renderCourseModalBody();">← 케이스 목록</button>`
                : `<span class="small text-muted">${view === 'CASE' ? '금액이 같은 학생을 한 줄로 묶었습니다 (줄 금액 = 1인 단가 × 인원). 줄을 누르면 그 학생들이 보입니다.' : ''}</span>`;
            window.$('crsSummaryTop').innerHTML += `<div class="d-flex flex-wrap align-items-center gap-2 mt-2"><div class="btn-group btn-group-sm" role="group">${vBtn('CASE', `<i class="bi bi-collection"></i> 케이스별 (${cases.length}줄)`)}${vBtn('STU', '<i class="bi bi-people"></i> 학생별')}</div>${caseNote}</div>`;

            const thGroups = `<th colspan="3" class="bg-secondary bg-opacity-10">수강료 원가</th>
                <th colspan="3" class="bg-cho3 text-primary">초3 공제</th>
                <th colspan="3" class="bg-free text-success">자유 공제</th>
                <th colspan="3" class="bg-danger bg-opacity-10 text-danger">자부담(수납액)</th>`;
            const thSubs = `<th class="bg-secondary bg-opacity-10">계</th><th class="bg-secondary bg-opacity-10 text-primary">강사료</th><th class="bg-secondary bg-opacity-10 text-danger">수용비</th>
                <th class="bg-cho3 text-primary">계</th><th class="bg-cho3 text-primary">강사료</th><th class="bg-cho3 text-primary">수용비</th>
                <th class="bg-free text-success">계</th><th class="bg-free text-success">강사료</th><th class="bg-free text-success">수용비</th>
                <th class="bg-danger bg-opacity-10 text-danger">계</th><th class="bg-danger bg-opacity-10 text-danger">강사료</th><th class="bg-danger bg-opacity-10 text-danger">수용비</th>`;
            const cSum = { sT:0, sT_i:0, sT_m:0, tc:0, tc_i:0, tc_m:0, tf:0, tf_i:0, tf_m:0, finT:0, finT_i:0, finT_m:0 };
            const sumRow = (lead, colspan) => `<tr class="total-row fw-bold sticky-bottom-row">`
                + `<td colspan="${colspan}" class="text-end pe-3 text-warning">${lead}</td>`
                + `<td class="text-warning">${window.fmt(cSum.sT)}</td><td class="text-warning">${window.fmt(cSum.sT_i)}</td><td class="text-warning">${window.fmt(cSum.sT_m)}</td>`
                + `<td class="text-primary">${window.fmt(cSum.tc)}</td><td class="text-primary">${window.fmt(cSum.tc_i)}</td><td class="text-primary">${window.fmt(cSum.tc_m)}</td>`
                + `<td class="text-success">${window.fmt(cSum.tf)}</td><td class="text-success">${window.fmt(cSum.tf_i)}</td><td class="text-success">${window.fmt(cSum.tf_m)}</td>`
                + `<td class="text-danger">${window.fmt(cSum.finT)}</td><td class="text-danger">${window.fmt(cSum.finT_i)}</td><td class="text-danger">${window.fmt(cSum.finT_m)}</td></tr>`;

            if (view === 'CASE') {
                if(window.$('crsSummaryHead')) window.$('crsSummaryHead').innerHTML = `<tr>
                    <th rowspan="2" class="align-middle">케이스</th>
                    <th rowspan="2" class="align-middle">대상</th>
                    <th rowspan="2" class="align-middle">사유</th>
                    <th rowspan="2" class="align-middle">인원</th>
                    ${thGroups}
                </tr><tr>${thSubs}</tr>`;
                let nSum = 0;
                const unitTag = v => `<div class="text-muted fw-normal xl-skip" style="font-size:0.7rem;">@${window.fmt(v)}</div>`;
                cases.forEach(c => {
                    nSum += c.cnt;
                    window.INV_UNIT_KEYS.forEach(k => { cSum[k] += c.tot[k]; });
                    const t = c.tot, u = c.unit;
                    const reasonCls = c.normal ? 'text-muted' : 'text-dark';
                    h += `<tr style="cursor:pointer;" title="이 케이스의 학생 보기" onclick="window.curInvView='STU'; window.curInvCase=${c.no}; window.renderCourseModalBody();">`
                        + `<td class="fw-bold"><span class="clickable text-primary">${c.no}</span></td><td class="text-start">${window.escHtml(window.fmtCaseCounts(c.targets))}</td>`
                        + `<td class="text-start ${reasonCls}" style="white-space:normal; min-width:180px; font-size:0.8rem;">${window.escHtml(window.fmtCaseCounts(c.reasons))}</td>`
                        + `<td class="fw-bold">${c.cnt}명</td>`
                        + `<td class="fw-bold">${window.fmt(t.sT)}${unitTag(u.sT)}</td><td class="text-primary">${window.fmt(t.sT_i)}</td><td class="text-danger">${window.fmt(t.sT_m)}</td>`
                        + `<td class="bg-cho3 text-primary">${window.fmt(t.tc)}${unitTag(u.tc)}</td><td class="text-primary">${window.fmt(t.tc_i)}</td><td class="text-danger">${window.fmt(t.tc_m)}</td>`
                        + `<td class="bg-free text-success">${window.fmt(t.tf)}${unitTag(u.tf)}</td><td class="text-primary">${window.fmt(t.tf_i)}</td><td class="text-danger">${window.fmt(t.tf_m)}</td>`
                        + `<td class="text-danger fw-bold">${window.fmt(t.finT)}${unitTag(u.finT)}</td><td class="text-primary">${window.fmt(t.finT_i)}</td><td class="text-danger">${window.fmt(t.finT_m)}</td></tr>`;
                });
                if (!cases.length) h += `<tr><td colspan="16" class="text-muted py-4">청구 내역이 없습니다.</td></tr>`;
                else h += sumRow(`총 합계 (${nSum}명)`, 4);
            } else {
                if(window.$('crsSummaryHead')) window.$('crsSummaryHead').innerHTML = `<tr>
                    <th rowspan="2" class="align-middle" data-col="dp">학적</th>
                    <th rowspan="2" class="align-middle">이름</th>
                    <th rowspan="2" class="align-middle">케이스</th>
                    ${thGroups}
                </tr><tr>${thSubs}</tr>`;

                list.forEach(hItem => {
                    if (pickCase && caseOf.get(hItem)?.no !== pickCase) return;
                    let d = hItem;
                    if (sessFilt !== 'ALL') {
                        const tSess = Number(sessFilt);
                        const sd = hItem.sessDetails[tSess];
                        d = sd ? { ...hItem, sT: sd.tT, tc: sd.tc, tf: sd.tf, finT: sd.finT } : { ...hItem, sT: 0, tc: 0, tf: 0, finT: 0 };
                    }
                    if (d.sT === 0 && d.finT === 0 && d.tc === 0 && d.tf === 0) return;

                    const split = window.splitInvoiceRow(d, window.C[hItem.c]?.[q]);
                    cSum.sT += d.sT; cSum.sT_i += split.sT_i; cSum.sT_m += split.sT_m;
                    cSum.tc += d.tc; cSum.tc_i += split.tc_i; cSum.tc_m += split.tc_m;
                    cSum.tf += d.tf; cSum.tf_i += split.tf_i; cSum.tf_m += split.tf_m;
                    cSum.finT += d.finT; cSum.finT_i += split.finT_i; cSum.finT_m += split.finT_m;

                    // 💡 강좌요금표 자체가 5%를 넘겼든(원래부터 위반) 넘기지 않았든(10원 단위 반올림으로
                    //    이 행만 위반) 상관없이, 이 학생 행의 실제 안분 결과가 5%를 넘으면 항상 표시한다.
                    const rowOver = !window.checkMgmtRatio(split.sT_i, split.sT_m);
                    const warnMark = rowOver ? ` <span class="text-danger fw-bold xl-skip" style="font-size:0.7em;" title="이 학생 행의 수용비가 강사료의 5%를 초과합니다.">⚠5%초과</span>` : '';

                    const classNameTag = !isExact ? `<span class="badge bg-secondary ms-1" style="font-size:0.7em;">${window.escHtml(hItem.c.replace(cName,'').replace(/[()]/g,'').trim())}반</span>` : '';
                    const c = caseOf.get(hItem);
                    const caseCell = c ? `<span class="clickable text-primary" title="${window.escAttr(window.invoiceCaseReason(hItem, q))}" onclick="window.curInvView='STU'; window.curInvCase=${c.no}; window.renderCourseModalBody();">${c.no}</span>` : '-';

                    h += `<tr><td data-t="s" data-col="dp">${hItem.dp}</td><td class="fw-bold text-start ps-2"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(hItem.id)}')">${window.escHtml(hItem.nm)}</span>${window.homonymBadge(hItem.nm)}${classNameTag}</td><td>${caseCell}</td>`
                        + `<td>${window.fmt(d.sT)}</td><td class="text-primary">${window.fmt(split.sT_i)}</td><td class="text-danger">${window.fmt(split.sT_m)}${warnMark}</td>`
                        + `<td class="bg-cho3 text-primary">${window.fmt(d.tc)}</td><td class="text-primary">${window.fmt(split.tc_i)}</td><td class="text-danger">${window.fmt(split.tc_m)}</td>`
                        + `<td class="bg-free text-success">${window.fmt(d.tf)}</td><td class="text-primary">${window.fmt(split.tf_i)}</td><td class="text-danger">${window.fmt(split.tf_m)}</td>`
                        + `<td class="text-danger fw-bold">${window.fmt(d.finT)}</td><td class="text-primary">${window.fmt(split.finT_i)}</td><td class="text-danger">${window.fmt(split.finT_m)}</td></tr>`;
                });

                h += sumRow(pickCase ? `케이스 ${pickCase} 합계` : '총 합계', 3);
            }

        } else {
            // 💡 "일괄 환불" 탭에서는 조정 전용 인라인 입력칸(수강±/교재±/사유/관리)을 아예 숨긴다.
            // 환불은 상단 규정 기반 패널로만 입력받게 해서, 표에 떠 있는 자유 입력칸을 보고
            // 규정과 무관한 금액을 즉흥적으로 넣는 실수를 원천적으로 막기 위함.
            const showInline = window.curBulkTab === 'ADJ';
            const thM = is3D ? `<th class="table-warning">재료비</th>` : '';
            const thM_adj = (is3D && showInline) ? `<th class="table-warning" style="width: 80px;">재료(±)</th>` : '';
            const inlineHead = showInline ? `<th class="table-warning" style="width: 80px;">수강(±)</th><th class="table-warning" style="width: 80px;">교재(±)</th>${thM_adj}<th class="table-warning" style="width: 140px;">📝 사유(선택)</th><th class="table-warning" style="width: 60px;">관리</th>` : '';
            if(window.$('crsSummaryHead')) window.$('crsSummaryHead').innerHTML = `<tr><th><input type="checkbox" id="chkAllStu" class="form-check-input" ${showInline && list.length && list.every(h => window.adjustIssuedRec(h.e)) ? '' : 'checked'} onclick="window.toggleAllCourseStu(this)"></th><th data-col="dp">학적</th><th>이름</th><th>대상</th><th>수강료</th><th>교재비</th>${thM}${inlineHead}</tr>`;

            const cSum = {sT:0, sB:0, sM:0};
            list.forEach(hItem => {
                cSum.sT += hItem.sT; cSum.sB += hItem.sB; cSum.sM += (hItem.sM||0);
                const classNameTag = !isExact ? `<span class="badge bg-secondary ms-1" style="font-size:0.7em;">${hItem.c.replace(cName,'').replace(/[()]/g,'').trim()}반</span>` : '';
                const uidStr = hItem.id;
                // 잠겨 있어도 입력할 수 있다 — 반영할 때 풀지 묻는다. 단 [일괄 조정]에서 수납요구서에 이미 실린 학생은
                // 조정할 수 없어 체크·입력칸을 끄고 이유를 적는다(2026-12-15).
                const issuedRow = showInline && window.adjustIssuedRec(hItem.e);
                const dis = issuedRow ? 'disabled' : '';

                const flashClass = savedUids.includes(uidStr) ? 'row-flash-success' : '';
                const badgeT = window.buildAmountBadges(hItem.e, 'T');
                const badgeB = window.buildAmountBadges(hItem.e, 'B');
                const badgeM = is3D ? window.buildAmountBadges(hItem.e, 'M') : '';
                const tdM = is3D ? `<td class="text-success fw-bold bg-light">${window.fmt(hItem.sM||0)}${badgeM}</td>` : '';
                const inlineCells = issuedRow ? `<td colspan="${is3D ? 5 : 4}" class="small text-muted" title="조정은 수납요구서를 내기 전에 요금을 정하는 기능입니다. 돌려줄 돈이면 4스텝 [환불], 잘못 냈으면 5스텝 [발행 취소]."><i class="bi bi-lock-fill"></i> 수납요구서에 실림 — 조정 불가</td>` : showInline ? `<td class="bg-warning bg-opacity-10"><input type="number" id="inl_t_${uidStr}" class="form-control form-control-sm border-warning text-end fw-bold" placeholder="0" ${dis}></td><td class="bg-warning bg-opacity-10"><input type="number" id="inl_b_${uidStr}" class="form-control form-control-sm border-warning text-end fw-bold" placeholder="0" ${dis}></td>${is3D ? `<td class="bg-warning bg-opacity-10"><input type="number" id="inl_m_${uidStr}" class="form-control form-control-sm border-warning text-end fw-bold" placeholder="0" ${dis}></td>` : ''}<td class="bg-warning bg-opacity-10"><input type="text" id="inl_memo_${uidStr}" class="form-control form-control-sm border-warning" placeholder="공통사유 따름" ${dis} onkeydown="if(event.key==='Enter') window.applyInlineAdjustment('${uidStr}')"></td><td class="bg-warning bg-opacity-10"><button class="btn btn-sm btn-dark py-0 px-2" onclick="window.applyInlineAdjustment('${window.escAttr(uidStr)}')" ${dis} title="이 학생만 개별 저장">저장</button></td>` : '';

                h += `<tr class="${flashClass}"><td><input type="checkbox" class="form-check-input crs-stu-chk" value="${uidStr}" ${issuedRow ? '' : 'checked'} ${dis} onchange="if(typeof window.previewBulkRef==='function') window.previewBulkRef();"></td><td data-t="s" data-col="dp">${hItem.dp}</td><td class="fw-bold text-start ps-2"><span class="clickable text-dark" onclick="window.switchFromCourseToStu('${window.escAttr(uidStr)}')">${window.escHtml(hItem.nm)}</span>${window.homonymBadge(hItem.nm)}${classNameTag}</td><td>${hItem.fBadge}</td><td class="text-primary fw-bold bg-light">${window.fmt(hItem.sT)}${badgeT}</td><td class="text-secondary fw-bold bg-light">${window.fmt(hItem.sB)}${badgeB}</td>${tdM}${inlineCells}</tr>`;
            });
            const tdSumM = is3D ? `<td class="text-warning">${window.fmt(cSum.sM)}</td>` : '';
            const tdSpan = showInline ? (is3D ? 4 : 3) : 0;
            h += `<tr class="total-row fw-bold sticky-bottom-row"><td colspan="4" class="text-end pe-3 text-warning">총 합계 (실시간)</td><td class="text-warning">${window.fmt(cSum.sT)}</td><td class="text-warning">${window.fmt(cSum.sB)}</td>${tdSumM}${tdSpan > 0 ? `<td colspan="${tdSpan}"></td>` : ''}</tr>`;
        }
    }
    window.$('crsSummaryBody').innerHTML = h;

    // 💡 일괄 환불 탭의 차수/시수 선택지, 그리고 강좌 처리 이력을 표 갱신 시마다 함께 최신화
    if (mode !== 'REPORT' && mode !== 'INVOICE' && typeof window.buildBulkRefOptions === 'function') window.buildBulkRefOptions();
    if (typeof window.renderCourseHistory === 'function') window.renderCourseHistory();
};

// 3. 일괄 적용 함수 (3개의 칸에서 값을 동시에 읽어옴)
window.applyBulkAdjustment = async function() {
    // ⚠ 입력값·선택 학생은 잠금을 풀기 '전에' 읽는다(2026-12-07). 잠금을 풀면 표가 다시 그려지면서
    //    학생 체크박스가 모두 선택된 상태로 돌아가, 뒤에 읽으면 강좌 전체에 조정이 들어갔다.
    const is3D = window.SysSet.accType === 'SEPARATED';
    
    const aT = window.num(window.val('bulk_adj_t'));
    const aB = window.num(window.val('bulk_adj_b'));
    const aM = is3D ? window.num(window.val('bulk_adj_m')) : 0;
    
    if (aT === 0 && aB === 0 && aM === 0) return window.showAlert('수강료, 교재비, 재료비 중 하나 이상 조정할 금액을 입력해 주세요.');
    
    let typeNmArr = [];
    if(aT !== 0) typeNmArr.push('수강료'); if(aB !== 0) typeNmArr.push('교재비'); if(aM !== 0) typeNmArr.push('재료비');
    const memo = window.val('bulk_memo') || `[${window.curCrsName}] ${typeNmArr.join('/')} 일괄조정`;
    const checkedBoxes = [...document.querySelectorAll('.crs-stu-chk:checked')];
    if (checkedBoxes.length === 0) {
        // 수납요구서에 실려 체크를 끈 학생뿐이면 '선택 없음'이 아니라 그 이유를 알린다(2026-12-15)
        const issued = window.E.find(e => e.q === window.curCrsQ && (window.curCrsIsExact ? e.course === window.curCrsName : e.course.startsWith(window.curCrsName)) && window.adjustIssuedRec(e));
        return window.showAlert(issued ? `🔒 ${window.adjustBlockedText(issued, window.adjustIssuedRec(issued))}` : '선택된 학생이 없습니다.');
    }
    if (!(await window.unlockForEdit(window.curCrsQ, window.curCrsName, `${window.curCrsName} 일괄 조정`))) return;

    // 이번 일괄 조정이 실제로 건드릴 등록들을 먼저 추려둔다(마감 안내·파급효과 판정에 쓴다).
    const touched = [];
    const savedUids = [];
    checkedBoxes.forEach(chk => {
        const eId = chk.value;
        savedUids.push(eId);
        window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === eId && e.q === window.curCrsQ
            && (window.curCrsIsExact ? e.course === window.curCrsName : e.course.startsWith(window.curCrsName)))
            .forEach(e => touched.push(e));
    });
    if (touched.length === 0) return window.showAlert('조정할 등록을 찾지 못했습니다.');
    if (!(await window.guardAdjust(touched))) return;
    if (!(await confirmPartialLockedAdjust(touched))) return;

    const adj = { title: memo, amtT: aT, amtB: aB, amtM: aM };
    if (!(await confirmAdjustSideEffects(touched, adj))) return;
    window.commitState(() => {
        touched.forEach(e => { e.adjusts.push({ ...adj }); });
    }, { savedUids }, `${window.curCrsName} 일괄 조정 적용(${checkedBoxes.length}명)`);

    window.$('bulk_adj_t').value = ''; window.$('bulk_adj_b').value = '';
    if(window.$('bulk_adj_m')) window.$('bulk_adj_m').value = '';
};

window.resetBulkAdjustment = async function() {
    // 선택 학생은 잠금을 풀기 전에 읽는다 — 풀면 체크박스가 모두 선택된 상태로 다시 그려진다(2026-12-07)
    const checkedBoxes = [...document.querySelectorAll('.crs-stu-chk:checked')];
    if (checkedBoxes.length === 0) return window.showAlert('선택된 학생이 없습니다.');
    const resetTargets = window.E.filter(e => checkedBoxes.some(chk => chk.value === window.uid(e.g, e.b, e.n, e.name)) && e.q === window.curCrsQ && (window.curCrsIsExact ? e.course === window.curCrsName : e.course.startsWith(window.curCrsName)));
    if (!(await window.guardAdjust(resetTargets))) return;
    if (!(await window.unlockForEdit(window.curCrsQ, window.curCrsName, `${window.curCrsName} 조정 초기화`))) return;
    if (!(await window.showConfirm(`선택한 학생(${checkedBoxes.length}명)의 이 강좌에 대한 '모든 금액 조정 내역'을 초기화하시겠습니까?`))) return;

    let applyCount = 0; let savedUids = []; 
    window.commitState(() => {
        checkedBoxes.forEach(chk => {
            const eId = chk.value;
            const targetEnrollments = window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === eId && e.q === window.curCrsQ && (window.curCrsIsExact ? e.course === window.curCrsName : e.course.startsWith(window.curCrsName)));
            targetEnrollments.forEach(e => { e.adjusts = (e.adjusts || []).filter(a => a.title.includes('[예외설정]')); applyCount++; });
            savedUids.push(eId);
        });
    }, { savedUids }, `${window.curCrsName} 일괄 조정 초기화(${checkedBoxes.length}명)`);
    if (applyCount > 0) window.$('bulk_amt').value = '';
};

// 3-1. 일괄 환불: 강좌콘솔에서 체크된 학생 전원에게 동일한 환불 조건(유형/차수/시수/교재환불옵션)을 적용.
// 학생콘솔의 개별 환불 폼(c_ref_*)과 완전히 같은 로직을 재사용하되, 대상만 여러 명으로 확장한 것.
window.getCurCrsBase = function() {
    const cName = window.curCrsName, q = window.curCrsQ;
    const fallback = { t: 0, b: 0, m: 0, mh: '4,4,4' };
    if (window.curCrsIsExact) return window.C[cName]?.[q] || fallback;
    const matchName = Object.keys(window.C).find(c => window.C[c]?.[q] && c.startsWith(cName));
    return matchName ? window.C[matchName][q] : fallback;
};

window.buildBulkRefOptions = function() {
    const base = window.getCurCrsBase(); const q = window.curCrsQ;
    const idxEl = window.$('bulk_ref_idx'); if (!idxEl) return;
    idxEl.innerHTML = window.mhArrOf(base.mh).map((h, idx) => {
        const isSessLocked = window.SysSet.closedSess && window.SysSet.closedSess[`${q}_${idx}`];
        if (h === 0) return `<option value="${idx}" disabled>${idx + 1}차수 (휴강)</option>`;   // 환불할 수업이 없는 차수
        return `<option value="${idx}">${idx + 1}차수 환불 ${isSessLocked ? '(🔒잠김 — 적용하면 풀지 묻습니다)' : ''}</option>`;
    }).join('');
    window.updateBulkRefHours();
};

window.updateBulkRefHours = function() {
    const base = window.getCurCrsBase();
    const mhArr = window.mhArrOf(base.mh);   // 차수 선택지와 같은 원래 순번(휴강 포함)
    const idxEl = window.$('bulk_ref_idx'); const ahEl = window.$('bulk_ref_ah'); if (!idxEl || !ahEl) return;
    const sIdx = window.num(idxEl.value), maxH = mhArr[sIdx] !== undefined ? mhArr[sIdx] : 4;
    let opts = ''; for (let i = 0; i <= maxH; i++) opts += `<option value="${i}">${i}시수</option>`;
    ahEl.innerHTML = opts;
};

window.toggleBulkRefInputs = function() {
    const is3D = window.SysSet.accType === 'SEPARATED';
    const ty = window.$('bulk_ref_ty')?.value; const bkTy = window.$('bulk_ref_bk_ty')?.value;
    if (window.$('bulk_ref_idx')) window.$('bulk_ref_idx').disabled = (ty === 'BEFORE');
    if (window.$('bulk_ref_ah')) window.$('bulk_ref_ah').disabled = (ty === 'BEFORE');
    const showManual = bkTy === 'MANUAL';
    if (window.$('bulk_ref_manual_row')) window.$('bulk_ref_manual_row').classList.toggle('d-none', !showManual);
    if (window.$('bulk_ref_bk_amt_m_wrap')) window.$('bulk_ref_bk_amt_m_wrap').classList.toggle('d-none', !(showManual && is3D));
    window.updateBulkRefHours();
    window.previewBulkRef();
};

// 💡 체크된 학생마다 실제로 커밋하지 않고 가짜 등록(mock)에 조건만 끼워 넣어 엔진으로 미리
// 계산해본 뒤 합계만 보여준다(개별 환불 미리보기 previewConsoleRef와 동일한 기법).
window.previewBulkRef = function() {
    const preview = window.$('bulk_ref_preview'); if (!preview) return;
    const checkedBoxes = document.querySelectorAll('.crs-stu-chk:checked');
    if (checkedBoxes.length === 0) { preview.innerHTML = `<i class="bi bi-exclamation-circle text-muted"></i><span class="text-muted">선택된 학생이 없습니다.</span>`; return; }

    const is3D = window.SysSet.accType === 'SEPARATED';
    const ty = window.val('bulk_ref_ty');
    const sIdx = window.num(window.$('bulk_ref_idx')?.value);
    const ah = window.num(window.val('bulk_ref_ah'));
    const bkTy = window.val('bulk_ref_bk_ty');
    const bkAmt = bkTy === 'MANUAL' ? window.num(window.val('bulk_ref_bk_amt')) : 0;
    const bkAmtM = (is3D && bkTy === 'MANUAL') ? window.num(window.val('bulk_ref_bk_amt_m')) : 0;

    let totT = 0, totB = 0, totM = 0, cnt = 0;
    checkedBoxes.forEach(chk => {
        const eId = chk.value;
        window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === eId && e.q === window.curCrsQ && (window.curCrsIsExact ? e.course === window.curCrsName : e.course.startsWith(window.curCrsName)))
            .forEach(e => {
                const mockE = JSON.parse(JSON.stringify(e));
                mockE.refunds.push({ sessIdx: sIdx, ty, ah, reqBk: false, bkRefTy: bkTy, bkRefAmt: bkAmt, bkRefAmtM: bkAmtM });
                window.recalcEnrollment(mockE);
                const r = mockE.refunds[mockE.refunds.length - 1];
                totT += r.rt || 0; totB += r.rb || 0; totM += r.rm || 0; cnt++;
            });
    });

    let msg = `대상 ${cnt}명 예상 환불액: 수강료 ${window.fmt(totT)}원 / 교재비 ${window.fmt(totB)}원`;
    if (is3D) msg += ` / 재료비 ${window.fmt(totM)}원`;
    msg += ` (총 ${window.fmt(totT + totB + totM)}원)`;
    const from = window.refundUnlockFrom(window.curCrsQ, window.curCrsName, ty, sIdx, bulkRefundEdits(bulkRefundItems()));
    if (window.SysSet.closedSess && window.SysSet.closedSess[`${window.curCrsQ}_${from}`]) msg += `<br><span class="text-warning small">⚠ ${from + 1}차수는 청구해서 잠겨 있습니다. 적용하면 ${from + 1}차수부터 풀지 묻습니다.</span>`;
    preview.innerHTML = `<i class="bi bi-lightbulb-fill text-warning"></i><span>${msg}</span>`;
    window.previewBulkRefMode();
};

// 💡 [2026-11-25] 일괄 환불의 이월/상계 결과 요약(가상 계산, 저장 안 함). 학생마다 결과가 달라서
//    "상계하면 자부담이 줄어드는 학생 N명, 합계 −X원"처럼 요약해 보여 준다.
function bulkRefundItems() {
    const is3D = window.SysSet.accType === 'SEPARATED';
    const ty = window.val('bulk_ref_ty');
    const sIdx = window.num(window.$('bulk_ref_idx')?.value);
    const ah = window.num(window.val('bulk_ref_ah'));
    const bkTy = window.val('bulk_ref_bk_ty');
    const bkAmt = bkTy === 'MANUAL' ? window.num(window.val('bulk_ref_bk_amt')) : 0;
    const bkAmtM = (is3D && bkTy === 'MANUAL') ? window.num(window.val('bulk_ref_bk_amt_m')) : 0;
    const items = [];
    document.querySelectorAll('.crs-stu-chk:checked').forEach(chk => {
        window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === chk.value && e.q === window.curCrsQ && (window.curCrsIsExact ? e.course === window.curCrsName : e.course.startsWith(window.curCrsName)))
            .forEach(e => items.push({ e, refund: { sessIdx: sIdx, ty, ah, reqBk: false, bkRefTy: bkTy, bkRefAmt: bkAmt, bkRefAmtM: bkAmtM, rt: 0, rb: 0, rm: 0 } }));
    });
    return items;
}
// 일괄 환불이 실제로 넣을 환불(이미 포기한 학생의 겹치는 환불은 뺀다 — applyBulkRefund와 같은 기준)
function bulkRefundEdits(items) {
    return items.filter(({ e, refund: r }) => (window.refundOverlap(e, r.ty, r.sessIdx, r.bkRefTy) || {}).kind !== 'block')
        .map(({ e, refund }) => ({ e, refunds: [...(e.refunds || []), refund] }));
}
function bulkOffsetSummary(items) {
    const keep = window.previewRefundOutcome(items, 'keep');
    const off = window.previewRefundOutcome(items, 'offset');
    const q = window.curCrsQ;
    const keepMap = Object.fromEntries(keep.stuQ.map(s => [s.key, s]));
    let n = 0, sumQ = 0, sumOther = 0;
    const ids = new Set();
    off.stuQ.forEach(s => {
        const k = keepMap[s.key]; if (!k) return;
        const d = s.after - k.after;
        if (s.q === q) { if (d !== 0) { n++; sumQ += d; ids.add(s.id); } } else sumOther += d;
    });
    return { n, sumQ, sumOther };
}
let __bulkModeTimer = null;
window.previewBulkRefMode = function() {
    clearTimeout(__bulkModeTimer);
    __bulkModeTimer = setTimeout(() => {
        const box = window.$('bulk_ref_mode_preview'); if (!box) return;
        const items = bulkRefundItems();
        if (!items.length || window.isFullyLocked(window.curCrsQ, window.curCrsName)) { box.innerHTML = ''; return; }
        const { n, sumQ, sumOther } = bulkOffsetSummary(items);
        const mode = window.val('bulk_ref_mode') || 'carry';
        const lastQ = window.curCrsQ >= 4;
        box.innerHTML = (n
            ? `· 상계하면: 이번 분기 자부담이 바뀌는 학생 <b>${n}명</b>, 합계 <b>${sumQ > 0 ? '+' : ''}${window.fmt(sumQ)}원</b>${sumOther ? ` · 다른 분기 자부담 ${sumOther > 0 ? '+' : ''}${window.fmt(sumOther)}원` : ''}`
            : `· 상계해도 이번 분기 자부담이 바뀌는 학생이 없습니다(남은 자부담이 없거나 마감됨).`) +
            (mode === 'carry' && lastQ ? `<br><span class="text-danger">· 4분기는 이월하면 돌아온 지원금이 소멸합니다.</span>` : '');
    }, 300);
};

window.applyBulkRefund = async function() {
    const checkedBoxes = document.querySelectorAll('.crs-stu-chk:checked');
    if (checkedBoxes.length === 0) return window.showAlert('선택된 학생이 없습니다.');

    const is3D = window.SysSet.accType === 'SEPARATED';
    const ty = window.val('bulk_ref_ty');
    const sIdx = window.num(window.$('bulk_ref_idx')?.value);
    const ah = window.num(window.val('bulk_ref_ah'));
    const bkTy = window.val('bulk_ref_bk_ty');
    const bkAmt = bkTy === 'MANUAL' ? window.num(window.val('bulk_ref_bk_amt')) : 0;
    const bkAmtM = (is3D && bkTy === 'MANUAL') ? window.num(window.val('bulk_ref_bk_amt_m')) : 0;

    const from = window.refundUnlockFrom(window.curCrsQ, window.curCrsName, ty, sIdx, bulkRefundEdits(bulkRefundItems()));
    if (!(await window.askUnlock(window.curCrsQ, from, `${window.curCrsName} 일괄 환불`))) return;

    let tyNm = '';
    if (ty === 'BEFORE') tyNm = '개시전(전액)';
    else if (ty === 'DISEASE') tyNm = `${sIdx + 1}차 일할계산(${ah}시수)`;
    else if (ty === 'STUDENT') tyNm = `${sIdx + 1}차 포기(${ah}시수)`;

    // 적용 직전 확정치: 실제로 push될 대상 목록 + 예상 합계를 한 번 더 계산해 확인창에 그대로 노출
    const targets = [], skipped = [];
    let totT = 0, totB = 0, totM = 0, overlapBk = 0;
    checkedBoxes.forEach(chk => {
        const eId = chk.value;
        window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === eId && e.q === window.curCrsQ && (window.curCrsIsExact ? e.course === window.curCrsName : e.course.startsWith(window.curCrsName)))
            .forEach(e => {
                // 이미 포기 환불한 학생에게 같은·뒤 차수 환불을 또 넣지 않는다(window.refundOverlap 참고)
                const ov = window.refundOverlap(e, ty, sIdx, bkTy);
                if (ov && ov.kind === 'block') { skipped.push(e); return; }
                if (ov) overlapBk++;
                const mockE = JSON.parse(JSON.stringify(e));
                mockE.refunds.push({ sessIdx: sIdx, ty, ah, reqBk: false, bkRefTy: bkTy, bkRefAmt: bkAmt, bkRefAmtM: bkAmtM });
                window.recalcEnrollment(mockE);
                const r = mockE.refunds[mockE.refunds.length - 1];
                totT += r.rt || 0; totB += r.rb || 0; totM += r.rm || 0;
                targets.push(e);
            });
    });
    if (targets.length === 0) return window.showAlert(skipped.length
        ? `선택한 학생 ${skipped.length}명 모두 이 강좌를 이미 포기 환불했습니다. 그 뒤 수업은 이미 환불돼서 넣을 환불이 없습니다.\n\n포기 시점이나 시수를 바꾸려면 학생별 처리 이력에서 기존 포기 환불을 삭제하고 다시 넣어 주세요.`
        : '선택된 학생 중 이 강좌를 수강 중인 학생이 없습니다.');

    // 💡 [2026-11-25] 돌아온 지원금 처리 방식을 환불과 함께 정한다. '이월'은 이미 상계로 지정된
    //    학생을 건드리지 않고, '상계'는 선택한 학생 모두의 이 분기를 상계로 지정한다.
    const mode = window.val('bulk_ref_mode') || 'carry';
    let modeLine = `\n돌아온 지원금: 【${mode === 'offset' ? '이번 분기에 상계' : '다음 분기로 이월'}】`;
    if (mode === 'offset') {
        const items = targets.map(e => ({ e, refund: { sessIdx: sIdx, ty, ah, reqBk: false, bkRefTy: bkTy, bkRefAmt: bkAmt, bkRefAmtM: bkAmtM, rt: 0, rb: 0, rm: 0 } }));
        const { n, sumQ, sumOther } = bulkOffsetSummary(items);
        modeLine += n ? `\n· 상계로 이번 분기 자부담이 바뀌는 학생 ${n}명, 합계 ${sumQ > 0 ? '+' : ''}${window.fmt(sumQ)}원` + (sumOther ? `\n· 다른 분기 자부담 ${sumOther > 0 ? '+' : ''}${window.fmt(sumOther)}원` : '') +
            `\n※ 이미 서류를 낸 강좌라면 과오납 반환이나 추가 징수가 필요할 수 있습니다.` : `\n· 상계해도 이번 분기 자부담이 바뀌는 학생은 없습니다.`;
    } else if (window.curCrsQ >= 4) {
        modeLine += `\n· 4분기는 이월하면 돌아온 지원금이 소멸합니다.`;
    }

    let confirmMsg = `선택한 ${targets.length}명에게 [${tyNm}] 환불을 적용합니다.\n예상 환불액: 수강료 ${window.fmt(totT)}원 / 교재비 ${window.fmt(totB)}원`;
    if (is3D) confirmMsg += ` / 재료비 ${window.fmt(totM)}원`;
    confirmMsg += ` (총 ${window.fmt(totT + totB + totM)}원)\n${modeLine}`;
    if (skipped.length) confirmMsg += `\n\n※ 이미 포기 환불한 ${skipped.length}명은 뺐습니다(그 뒤 수업은 이미 환불됨).`;
    if (overlapBk) confirmMsg += `\n※ 이미 포기 환불한 ${overlapBk}명은 수강료 없이 교재/재료비 반환만 반영됩니다.`;
    confirmMsg += `\n\n진행하시겠습니까?`;
    if (!(await window.showConfirm(confirmMsg))) return;

    let savedUids = [];
    window.commitState(() => {
        targets.forEach(e => {
            window.captureEnrollmentBaseline(e); // 반드시 push 이전에(baseline은 "환불 전" 스냅샷이어야 함)
            e.refunds.push({ sessIdx: sIdx, ty, ah, reqBk: false, bkRefTy: bkTy, bkRefAmt: bkAmt, bkRefAmtM: bkAmtM, rt: 0, rb: 0, rm: 0, tyNm });
            savedUids.push(window.uid(e.g, e.b, e.n, e.name));
            window.updateFrozenSplit(e);
            if (mode === 'offset') {
                window.SysSet.refundOffset = window.SysSet.refundOffset || {};
                window.SysSet.refundOffset[window.refundOffsetKey(e.q, window.uid(e.g, e.b, e.n, e.name))] = { at: new Date().toISOString() };
            }
        });
    }, { savedUids }, `${window.curCrsName} 일괄 환불 적용(${targets.length}명, ${tyNm}, ${mode === 'offset' ? '상계' : '이월'})`);
};

// 3-2. 강좌 처리 이력: 학생콘솔의 "학생 통합 처리 이력"과 동일한 형태로, 이 강좌(분기)에 속한
// 모든 학생의 조정/환불을 한 곳에 모아 보여준다. 삭제는 delConsoleHist를 그대로 재사용(eIdx만 명시).
window.renderCourseHistory = function() {
    const container = window.$('crsHistContainer'); if (!container) return;
    const is3D = window.SysSet.accType === 'SEPARATED';
    const cName = window.curCrsName, q = window.curCrsQ, isExact = window.curCrsIsExact;
    const mode = window.curCrsMode || 'EDIT';
    const targets = window.E.map((e, i) => ({ e, i })).filter(({ e }) => e.q === q && (isExact ? e.course === cName : e.course.startsWith(cName)));
    targets.sort((a, b) => (a.e.g - b.e.g) || (a.e.b - b.e.b) || (a.e.n - b.e.n));

    const thM = is3D ? `<th>재료비 변화</th>` : '';
    const thDel = mode === 'REPORT' ? '' : `<th class="no-print">삭제</th>`;
    let html = `<table class="table table-sm table-hover table-bordered text-center align-middle mb-0" style="font-size:0.85rem;"><thead class="table-light sticky-top"><tr><th>학적/이름</th><th>강좌명</th><th>유형</th><th>사유</th><th>수강료 변화</th><th>교재비 변화</th>${thM}${thDel}</tr></thead><tbody>`;
    let histCnt = 0;
    const fmtRef = (val) => val === 0 ? '0' : `-${window.fmt(val)}`;

    // 조정 기록은 2스텝, 환불 기록은 4스텝에서만 지운다(2026-12-15). 잠겨 있어도 누를 수 있다 — 누르면 풀지 묻는다.
    const work = window.consoleWork();
    const histDel = (kind, idx, i, label) => work === (kind === 'adj' ? 'ADJ' : 'REF')
        ? `<button class="btn btn-sm btn-outline-danger py-0 px-1" onclick="window.delConsoleHist('${kind}', ${idx}, ${i});">${label || '<i class="bi bi-x"></i>'}</button>`
        : `<span class="text-muted small" title="${kind === 'adj' ? '조정 기록은 2스텝(수강생 관리 및 요금 조정)에서 지웁니다' : '환불 기록은 4스텝(정산 확인 및 환불)에서 지웁니다'}">${kind === 'adj' ? '2스텝' : '4스텝'}</span>`;
    targets.forEach(({ e, i }) => {
        const stuUid = window.uid(e.g, e.b, e.n, e.name);
        const nameCell = `<td class="text-start ps-2"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(stuUid)}')">${window.dsp(e.g, e.b, e.n)} ${window.escHtml(e.name)}</span>${window.homonymBadge(e.name)}</td>`;

        (e.adjusts || []).forEach((a, idx) => {
            histCnt++;
            let typeBadge = `<span class="badge bg-warning text-dark border border-warning">조정</span>`;
            let displayTitle = a.title;
            if (a.title.includes('[예외설정]')) { typeBadge = `<span class="badge bg-primary text-white border border-primary">개별공제</span>`; displayTitle = a.title.replace('[예외설정]', '').trim(); }
            const tdM = is3D ? `<td>${window.fmt(a.amtM || 0)}</td>` : '';
            const tdDel = mode === 'REPORT' ? '' : `<td class="no-print">${histDel('adj', idx, i, a.title.includes('[예외설정]') ? '해제' : '')}</td>`;
            html += `<tr>${nameCell}<td class="text-start">${window.escHtml(e.course)}</td><td>${typeBadge}</td><td class="text-start">${displayTitle}</td><td>${window.fmt(a.amtT)}</td><td>${window.fmt(a.amtB)}</td>${tdM}${tdDel}</tr>`;
        });
        (e.refunds || []).forEach((r, idx) => {
            histCnt++;
            const tdM = is3D ? `<td class="text-danger">${fmtRef(r.rm || 0)}</td>` : '';
            const tdDel = mode === 'REPORT' ? '' : `<td class="no-print">${histDel('ref', idx, i)}</td>`;
            html += `<tr>${nameCell}<td class="text-start">${window.escHtml(e.course)}</td><td><span class="badge bg-danger text-white">환불</span></td><td class="text-start">${window.refTyName(r)}</td><td class="text-danger">${fmtRef(r.rt)}</td><td class="text-danger">${fmtRef(r.rb)}</td>${tdM}${tdDel}</tr>`;
        });
    });

    if (!histCnt) html += `<tr><td colspan="${is3D ? 7 : 6}" class="text-muted py-3">금액 변동 이력이 없습니다.</td></tr>`;
    html += `</tbody></table>`;
    container.innerHTML = html;
};

// 4. 개별 라인 적용 함수 (해당 줄의 3개 칸에서 값을 동시에 읽어옴)
window.applyInlineAdjustment = async function(eId) {
    // 입력값은 잠금을 풀기 전에 읽는다 — 풀면 표가 다시 그려져 줄 입력칸이 비워진다(2026-12-07)
    const is3D = window.SysSet.accType === 'SEPARATED';

    const aT = window.num(window.val(`inl_t_${eId}`));
    const aB = window.num(window.val(`inl_b_${eId}`));
    const aM = is3D ? window.num(window.val(`inl_m_${eId}`)) : 0;

    if (aT === 0 && aB === 0 && aM === 0) return window.showAlert('수강료, 교재비, 재료비 중 하나 이상 조정할 금액을 입력해 주세요.');

    let typeNmArr = [];
    if(aT !== 0) typeNmArr.push('수강료'); if(aB !== 0) typeNmArr.push('교재비'); if(aM !== 0) typeNmArr.push('재료비');

    const indMemo = window.val(`inl_memo_${eId}`); const bulkMemo = window.val('bulk_memo');
    const memo = indMemo || bulkMemo || `[${window.curCrsName}] ${typeNmArr.join('/')} 개별조정`;
    if (!(await window.unlockForEdit(window.curCrsQ, window.curCrsName, `${window.curCrsName} 조정`))) return;

    const touched = window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === eId && e.q === window.curCrsQ
        && (window.curCrsIsExact ? e.course === window.curCrsName : e.course.startsWith(window.curCrsName)));
    if (touched.length === 0) return window.showAlert('조정할 등록을 찾지 못했습니다.');
    if (!(await window.guardAdjust(touched))) return;
    if (!(await confirmPartialLockedAdjust(touched))) return;

    const adj = { title: memo, amtT: aT, amtB: aB, amtM: aM };
    if (!(await confirmAdjustSideEffects(touched, adj))) return;
    window.commitState(() => {
        touched.forEach(e => { e.adjusts.push({ ...adj }); });
    }, { savedUids: [eId] }, `${window.curCrsName} 개별 조정 저장`);
};

window.batchDeleteAction = async function() {
    const targets = document.querySelectorAll('.row-chk:checked');
    if (targets.length === 0) return window.showAlert('삭제할 학생을 선택하세요.');
    if (!(await window.showConfirm(`선택한 ${targets.length}명의 학생을 삭제하시겠습니까?`))) return;
    window.commitState(() => {
        const idxs = Array.from(targets).map(c => window.num(c.value)).sort((a,b) => b-a);
        idxs.forEach(i => window.E.splice(i, 1));
    }, null, `수강생 일괄 삭제(${targets.length}명)`);
};

window.openMoveModal = function(idxArr) {
    if (!idxArr || idxArr.length === 0) return;
    const hasLocked = idxArr.some(i => window.isQuarterLocked(window.E[i].q));
    if (hasLocked) return window.showAlert('🔒 마감된 분기의 학생이 포함되어 이동할 수 없습니다.');

    window.curMoveIdxs = idxArr;
    const activeCourses = Object.keys(window.C).filter(c => window.C[c][window.gQ] && window.C[c][window.gQ].isActive !== false).sort();
    if (activeCourses.length === 0) return window.showAlert('이동할 수 있는 강좌가 없습니다.');

    const currentCourse = window.E[idxArr[0]].course;
    
    if (idxArr.length === 1) {
        const e = window.E[idxArr[0]];
        if(window.$('mv_stuName')) window.$('mv_stuName').innerText = `${window.dsp(e.g, e.b, e.n)} ${e.name}`;
    } else {
        if(window.$('mv_stuName')) window.$('mv_stuName').innerText = `선택된 ${idxArr.length}명`;
    }
    
    let opts = `<option value="">-- 변경할 강좌 선택 --</option>`;
    activeCourses.forEach(c => { if (c !== currentCourse) opts += `<option value="${c}">${window.escHtml(c)}</option>`; });
    if(window.$('mv_courseSelect')) window.$('mv_courseSelect').innerHTML = opts;
    
    const modalEl = document.getElementById('mdlMoveCourse');
    if (modalEl) {
        const modalObj = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
        modalObj.show();
    } else { window.showAlert('팝업창을 찾을 수 없습니다.'); }
};

window.batchMoveAction = function() {
    const targets = document.querySelectorAll('.row-chk:checked');
    if (targets.length === 0) return window.showAlert('이동할 학생을 선택하세요.');
    const idxArr = Array.from(targets).map(c => window.num(c.value));
    window.openMoveModal(idxArr);
};

window.execMoveCourse = function() {
    if (!window.curMoveIdxs || window.curMoveIdxs.length === 0) return;
    const targetCourse = window.val('mv_courseSelect');
    if (!targetCourse) return window.showAlert('이동할 강좌를 선택해 주세요.');

    let successCnt = 0;
    window.commitState(() => {
        window.curMoveIdxs.forEach(i => {
            const e = window.E[i];
            const exist = window.E.some(x => x !== e && x.q === e.q && window.uid(x.g, x.b, x.n, x.name) === window.uid(e.g, e.b, e.n, e.name) && x.course === targetCourse);
            if (!exist) {
                e.course = targetCourse;
                delete e.baseline; delete e.frozenSplit; // 강좌가 바뀌면 옛 강좌 기준 스냅샷은 무효 — 라이브 계산으로 복귀
                if (e.oldCourse) {
                    e.mm = `이전 분기에서 가져옴 (원래: ${e.oldCourse})`;
                    delete e.oldQ; delete e.oldCourse;
                } else if (e.mm === '🚨 부서 매칭 실패 (재배정 필요)' || e.mm === '부서 매칭 실패 (재배정 필요)') {
                    e.mm = '이전 분기에서 가져옴';
                }
                successCnt++;
            }
        });
    }, null, `학생 ${window.curMoveIdxs.length}명을 [${targetCourse}](으)로 강좌 이동`);

    const modalEl = document.getElementById('mdlMoveCourse');
    if (modalEl) { const modalObj = bootstrap.Modal.getInstance(modalEl); if (modalObj) modalObj.hide(); }
    window.showAlert(`✅ ${successCnt}명의 학생이 [${targetCourse}](으)로 변경되었습니다.`);
    window.curMoveIdxs = [];
};
