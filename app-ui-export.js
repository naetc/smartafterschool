/* ==========================================================================
   파일닉네임: app-ui-export.js
   기능설명: Step 5 행정 지원 자동 서식 추출 (고지서, 명렬표, 환불신청서 Excel/Print)
   ========================================================================== */
'use strict';

window.eduDataCached = [];

// 💡 [2026-11-25] 제출용 서식(수납요구서·청구서·환불 이력서)을 내려받으면, 그 분기가 아직 다
//    마감되지 않았을 때 마감을 권한다. 마감한 차수는 이후 조정·요금 수정·환불이 들어와도 숫자가
//    움직이지 않는다(헌법 제5조) — 이미 낸 서류를 다시 내야 하는 일을 막는 가장 확실한 방법이다.
//    같은 분기는 이 화면을 연 동안 한 번만 알린다(매번 뜨면 반사적으로 닫게 된다).
window.__lockHintShown = {};
window.isQuarterAllClosed = function(q) {
    const closed = (window.SysSet && window.SysSet.closedSess) || {};
    let maxSess = 0;
    Object.values(window.C || {}).forEach(c => { const mh = c && c[q] && c[q].mh; if (mh) maxSess = Math.max(maxSess, String(mh).split(',').length); });
    if (maxSess === 0) return false;
    for (let s = 0; s < maxSess; s++) if (!closed[`${q}_${s}`]) return false;
    return true;
};
window.suggestQuarterLock = function(q) {
    if (window.__lockHintShown[q] || window.isQuarterAllClosed(q)) return;
    window.__lockHintShown[q] = true;
    if (typeof window.showToast === 'function') {
        window.showToast(`📌 ${q}분기 서류를 제출하셨다면 4스텝에서 이 분기를 마감해 두세요. 마감하면 이후 조정·요금 수정·환불이 제출한 숫자를 바꾸지 않습니다.`);
    }
};

// 💡 파일 생성 버튼 공통 래퍼.
//
//    엑셀 생성은 이 시스템에서 가장 오래 걸리는 작업이다(분기 전체 출석부면 수백 명 ×
//    시트 여러 장). 그런데 그동안 아무 표시도 없어서, 느린 PC에서는 화면이 멈춘 것처럼
//    보였다. 그러면 사용자는 반드시 버튼을 다시 누르고, 같은 무거운 작업이 한 번 더
//    시작되면서 더 느려진다. 그래서 (1) 진행 중임을 버튼에 표시하고 (2) 끝날 때까지
//    버튼을 잠근다.
//
//    ⚠ [핵심] await로 한 번 양보하지 않으면 스피너가 화면에 한 번도 안 그려진다.
//      innerHTML을 바꿔도 브라우저가 실제로 다시 그리는 건 다음 프레임인데, 바로 이어서
//      동기 작업(XLSX 생성)이 시작되면 그 프레임이 영영 안 오기 때문이다. 화면이 멈춘
//      채로 끝나버려서 표시를 넣으나 마나가 된다.
window.runExport = async function(btn, fn) {
    if (!btn) return fn();
    if (btn.dataset.busy === '1') return; // 연타 방지
    const original = btn.innerHTML;
    btn.dataset.busy = '1';
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span> 파일 만드는 중...';

    await new Promise(r => setTimeout(r, 40)); // 위 주석 참고 — 스피너를 실제로 그릴 틈을 준다

    try {
        await fn();
    } catch (err) {
        console.error('파일 생성 실패:', err);
        if (typeof window.showAlert === 'function') {
            window.showAlert('❌ 파일을 만들지 못했습니다.\n\n' + ((err && err.message) ? err.message : String(err)));
        }
    } finally {
        btn.disabled = false;
        btn.innerHTML = original;
        delete btn.dataset.busy;
    }
};

window.initStep5 = function() {
    if (typeof window.autoRunSet === 'function') window.autoRunSet(true);
    window.refreshStep5Views();
};

// 💡 [2026-12-02] 5·6스텝 화면만 다시 그린다(계산은 다시 하지 않음). 5스텝을 보는 중에 학생 콘솔에서
//    환불·조정을 지우거나 넣으면 commitState → renderAll이 콘솔만 다시 그리고 이 화면은 두어서,
//    새로고침해야 환불 이력서가 갱신됐다(사용자 신고: 환불 3건 중 1건 삭제). renderAll이 5·6스텝이
//    열려 있을 때 이걸 부른다.
window.isStep5Open = () => ['step5', 'step6'].some(id => { const el = document.getElementById(id); return !!(el && el.classList && typeof el.classList.contains === 'function' && el.classList.contains('active')); });
window.refreshStep5Views = function() {
    window.renderPreviewInvoice();
    window.renderPreviewRef(); 
    window.renderPreviewRoster(); 
    window.renderPreviewEnroll();
    window.renderPreviewMaterial();
    window.renderPreviewEduOffice();
    window.renderAttContactStatus();
    if (typeof window.buildEduTabs === 'function') window.buildEduTabs();
    // 발행 이력(app-issue.js): 5스텝 위쪽에 "지난 발행 이후 바뀐 것"을 보여 준다.
    if (typeof window.renderIssueStatus === 'function') window.renderIssueStatus();
    if (typeof window.renderIssueLog === 'function') window.renderIssueLog();
};

/* --------------------------------------------------------------------------
   0. 에듀파인 수납요구서 렌더링 (원작자 기능 보존 및 3D 확장)
   -------------------------------------------------------------------------- */
// 💡 [2026-12-01] 수납요구서 데이터: 학생·학과·항목(수강료/교재비/재료비)별 자부담. 화면(buildEduTabs)과
//    파일(eduModel)이 이 하나를 쓴다. 분기를 인자로 받아 화면의 선택 분기와 상관없이 만들 수 있다.
window.eduData = function(q) {
    const is3D = window.SysSet.accType === 'SEPARATED';
    const ls = window.Hs.filter(h => h.q === q && (h.finT > 0 || h.finB > 0 || (is3D && h.finM > 0)));
    const grouped = {};
    ls.forEach(h => {
        const baseC = h.c.replace(/\s*\([A-Za-z가-힣0-9]+\)$/, '').trim();
        if (!grouped[baseC]) grouped[baseC] = [];
        grouped[baseC].push(h);
    });
    const out = [];
    Object.keys(grouped).forEach(bc => {
        const sub = grouped[bc];
        sub.filter(h => h.finT > 0).forEach(h => { out.push({ sheet: bc + ' 수강료', g: h.e.g, b: h.e.b, n: h.e.n, nm: h.nm, amt: h.finT }); });
        sub.filter(h => h.finB > 0).forEach(h => { out.push({ sheet: bc + ' 교재비', g: h.e.g, b: h.e.b, n: h.e.n, nm: h.nm, amt: h.finB }); });
        if (is3D) sub.filter(h => h.finM > 0).forEach(h => { out.push({ sheet: bc + ' 재료비', g: h.e.g, b: h.e.b, n: h.e.n, nm: h.nm, amt: h.finM }); });
    });
    return out;
};

window.buildEduTabs = function() {
    window.eduDataCached = window.eduData(window.gQ);
    const sheetNames = [...new Set(window.eduDataCached.map(d => d.sheet))];

    // 💡 [수정4] btn-primary 클래스를 제거하고 css에 있는 active 클래스만 토글하도록 수정
    let hTabs = sheetNames.map((sn, idx) => `<button class="sheet-pill ${idx===0?'active':''}" onclick="window.renderEduSheet('${window.escAttr(sn)}', this)">${sn}</button>`).join('');

    if(window.$('eduSheetTabs')) window.$('eduSheetTabs').innerHTML = hTabs || '<div class="small text-muted py-3">해당 분기에 수납 대상(자부담)이 없습니다.</div>';
    if(sheetNames.length) window.renderEduSheet(sheetNames[0]); else if(window.$('prev_edu')) window.$('prev_edu').innerHTML = '';
};

window.renderEduSheet = function(sn, el) { 
    if(el) { 
        // 💡 [수정4] 버튼 묶음에서 active를 지우고 현재 클릭된 버튼에만 active 부여
        Array.from(el.parentNode.children).forEach(b => b.classList.remove('active')); 
        el.classList.add('active'); 
    } 
    const filtered = window.eduDataCached.filter(d => d.sheet === sn); 
    const total = filtered.reduce((s, d) => s + d.amt, 0); 
    let h = `<tr class="total-row fw-bold sticky-total-row"><td colspan="2" class="text-warning text-end">시트 합계</td><td class="text-danger">${window.fmt(total)}원</td><td></td></tr>`; 
    h += filtered.map(d => { 
        const stuUid = window.uid(d.g, d.b, d.n, d.nm).replace(/'/g,"\\'"); 
        return `<tr><td>${window.dsp(d.g, d.b, d.n)}</td><td class="fw-bold"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(stuUid)}')">${window.escHtml(d.nm)}</span>${window.homonymBadge(d.nm)}</td><td class="text-danger fw-bold">${window.fmt(d.amt)}</td><td>${sn}</td></tr>`; 
    }).join(''); 
    if(window.$('prev_edu')) window.$('prev_edu').innerHTML = h; 
};

// 💡 [2026-12-01] 수납요구서 파일: 맨 앞 [총괄](학과·항목별 인원·금액) + 학과·항목마다 한 시트.
//    예전에는 "에듀파인에 그대로 올리는 양식"으로 보고 꾸미지 않았지만, 실제로는 기안문 첨부용이고 정해진
//    업로드 양식이 확인된 적이 없어(사용자 확인 2026-12-01) 다른 서식처럼 제목·합계 행을 갖춘다.
//    행의 키(학과·대상금액 등)는 퍼즈(B4)가 붙잡는 계약이다. 내역이 없으면 null.
window.eduModel = function(q) {
    const data = window.eduData(q);
    if (!data.length) return null;
    const sg = {};
    data.forEach(r => {
        (sg[r.sheet] = sg[r.sheet] || []).push({ '학과': r.sheet.replace(/ 수강료| 교재비| 재료비/g, ''), '학년': r.g, '반': r.b, '번호': r.n, '성명': r.nm, '대상금액': r.amt });
    });
    const sub = `${q}분기 · 자부담(수익자부담) 수납 대상 · 단위: 원`;
    const summary = Object.keys(sg).map(sn => ({
        '학과': sn.replace(/ 수강료| 교재비| 재료비/g, ''), '항목': sn.slice(sn.lastIndexOf(' ') + 1),
        '인원': sg[sn].length, '대상금액': sg[sn].reduce((s, r) => s + r['대상금액'], 0), '시트': sn.substring(0, 31),
    }));
    const sheets = [{
        name: '총괄', title: 'K-에듀파인 수납요구서 — 총괄', sub, portrait: true,
        columns: [
            { key: '학과', label: '학과(부서)', type: 'text', align: 'left', width: 18 },
            { key: '항목', label: '항목', type: 'text', width: 8 },
            { key: '인원', label: '인원', type: 'num', width: 8 },
            { key: '대상금액', label: '수납 요구액', type: 'num', tone: 'self', width: 14 },
            { key: '시트', label: '명단 시트', type: 'text', align: 'left', width: 20 },
        ],
        rows: summary, total: { label: '합계' }, freezeCols: 1,
        notes: ['· 학과·항목별 학생 명단은 옆 시트에 있습니다. 시트마다 합계 = 이 표의 수납 요구액입니다.'],
    }];
    Object.keys(sg).forEach(sn => sheets.push({
        name: sn.substring(0, 31), title: `K-에듀파인 수납요구서 — ${sn}`, sub, portrait: true,
        columns: [
            { key: '학과', label: '학과', type: 'text', align: 'left', width: 16 },
            { key: '학년', label: '학년', type: 'int', width: 6 },
            { key: '반', label: '반', type: 'int', width: 6 },
            { key: '번호', label: '번호', type: 'int', width: 6 },
            { key: '성명', label: '성명', type: 'text', width: 10 },
            { key: '대상금액', label: '대상금액', type: 'num', tone: 'self', width: 13 },
        ],
        rows: sg[sn], total: { label: '합계' }, freezeCols: 0,
    }));
    return { sheets };
};

// [확인용] 수납요구서만 받기 — 발행 기록을 남기지 않는다. 제출은 5스텝 발행 버튼(app-issue.js issueEnroll·issueRefund·issueInvoice)으로 한다.
window.exEdu = function() {
    const q = window.gQ;
    const model = window.eduModel(q);
    if (!model) return window.showAlert('추출할 내역이 없습니다.');
    return window.XL.download(model, window.issueFileName ? window.issueFileName('EDU', q) : `${q}분기_에듀파인_수납요구서.xlsx`);
};

/* --------------------------------------------------------------------------
   1. 교육비 청구서 (Invoice) 추출 로직 (강사비/수용비 3단 세분화 및 부서별 집계)
   -------------------------------------------------------------------------- */
// 💡 청구서(지출) 안분: 학생 한 명의 확정 금액을 '강사료 몫(_i)'과 '수용비 몫(_m)'으로 쪼갠다.
//    강좌요금표의 (분기 강사료 ÷ 분기 수강료) 비율을 그대로 적용한다.
//
//    ⚠ 여기서 쓰는 Math.ceil은 강좌요금표의 강사료=내림/수용비=올림 규칙(app-ui-steps.js의
//      regenerateC/updateC)과는 별개다. 저건 '분기 강사료·수용비 자체'를 정하는 계산이고,
//      이건 '이미 확정된 학생별 청구액'을 둘로 쪼개는 계산이라 성격이 다르다(TODO.md 2번 참고).
//
//    회계 무결성의 핵심은 두 가지다.
//      (1) 강사료 몫만 10원 단위로 올림(Math.ceil)하고 수용비 몫은 '전체 - 강사료 몫'으로
//          유도한다. 양쪽을 각각 반올림하면 합이 원래 금액과 10원 어긋날 수 있다.
//          강사료를 올림(반올림이 아니라)으로 고정하면, sT가 항상 10원 단위인 이 시스템에서
//          floor10(N-x) = N-ceil10(x) 항등식에 의해 "수용비 몫을 버림으로 직접 계산"한 것과
//          완전히 같은 결과가 된다 — 즉 강좌요금표의 수용비/강사료 비율이 이미 5% 행정규정
//          이내라면, 학생별로 쪼갠 뒤에도 원가/초3공제/자유공제 각 열의 수용비 비율이 반올림
//          때문에 그 5%를 넘는 일이 없다는 게 수학적으로 보장된다(반올림이면 이 보장이 깨짐).
//          단, 자부담(finT) 몫은 (2)처럼 세 열을 뺄셈으로 유도하므로 이 보장이 그대로 이어지지는
//          않는다 — 세 열 각각의 올림 여유분(최대 10원 미만씩)이 자부담 쪽에서 겹쳐 더해질 수
//          있어, 자부담이 아주 작게 남는 극히 드문 경우엔 이 열만 5%를 근소하게 넘을 여지가
//          이론상 남는다(합계 무결성을 지키려면 넷 중 하나는 반드시 뺄셈으로 유도해야 하므로
//          완전히 없앨 수는 없는 구조적 트레이드오프).
//      (2) 자부담은 따로 비율계산하지 않고 (원가 - 초3 - 자유) 공식을 그대로 적용한다.
//          그래야 화면의 3분할 합계가 항상 원가와 정확히 맞는다.
//
//    renderPreviewInvoice 안에 묻혀 있던 걸 순수 함수로 뽑아낸 것 — 실제 교육청에 제출되는
//    지출 청구서 금액이라 회귀 테스트로 고정해둘 필요가 있다(test/export.test.js).
window.splitInvoiceRow = function(d, cConf) {
    const conf = cConf || { t: 0, instTot: 0, mgmtTot: 0 };
    const ratio = (conf.t > 0) ? (conf.instTot / conf.t) : 1;

    // 💡 Math.min으로 원금액을 넘지 않게 막는다: d.sT/tc/tf가 10원 단위일 때는 절대 넘지
    //    않지만(증명: 헌법·회귀테스트 참고), 수동 조정(조정 사유 입력창)으로 10원 단위가
    //    아닌 금액이 들어오면 올림이 원금액을 넘어서서 수용비 몫이 음수로 표시될 수 있다.
    const sT_i = Math.min(Math.ceil((d.sT * ratio) / 10) * 10, d.sT);
    const sT_m = d.sT - sT_i;

    let tc_i = Math.min(Math.ceil((d.tc * ratio) / 10) * 10, d.tc);
    let tc_m = d.tc - tc_i;

    let tf_i = Math.min(Math.ceil((d.tf * ratio) / 10) * 10, d.tf);
    let tf_m = d.tf - tf_i;

    // 자부담 = 원가 - 초3 - 자유 (비율 재계산 금지)
    let finT_i = sT_i - tc_i - tf_i;
    let finT_m = sT_m - tc_m - tf_m;

    // 💡 초3과 자유의 올림 여유가 겹치면 자부담의 강사료나 수용비 한쪽이 -10원처럼 음수가 된다
    //    (예: 원가 93,000 = 초3 10,750 + 자유 82,250, 자부담 0 → 자부담 강사료 -10 / 수용비 +10).
    //    청구서에 음수 칸이 찍히지 않게, 모자라는 만큼을 공제 열(자유 → 초3 순) 안에서 강사료와
    //    수용비 사이로 옮긴다. 열마다 강사료 + 수용비 = 계와 자부담 총액은 그대로이고, 음수가 안
    //    생기는 행은 전혀 바뀌지 않는다. 옮긴 공제 열은 위 (1)의 수용비 5% 보장이 몇십 원 안에서
    //    깨질 수 있는데, 음수 칸보다 덜 나쁘다고 보고 택했다(2026-09-23, 퍼즈 불변식 B2가 지킨다).
    //    옮길 몫은 늘 충분하다: 자부담 강사료가 음수면 tc_i + tf_i > sT_i ≥ 0, 수용비도 마찬가지.
    if (finT_i < 0) {
        let need = -finT_i;
        const t1 = Math.min(need, tf_i); tf_i -= t1; tf_m += t1; need -= t1;
        const t2 = Math.min(need, tc_i); tc_i -= t2; tc_m += t2;
    } else if (finT_m < 0) {
        let need = -finT_m;
        const t1 = Math.min(need, tf_m); tf_m -= t1; tf_i += t1; need -= t1;
        const t2 = Math.min(need, tc_m); tc_m -= t2; tc_i += t2;
    }
    finT_i = sT_i - tc_i - tf_i;
    finT_m = sT_m - tc_m - tf_m;

    return { ratio, sT_i, sT_m, tc_i, tc_m, tf_i, tf_m, finT_i, finT_m };
};

// 💡 [2026-11-26] 청구서에 들어가는 학생 행 목록. 화면(renderPreviewInvoice)·파일(exInvoice)·
//    케이스별 상세(buildInvoiceCases)가 이 하나를 써야 셋의 합계가 어긋나지 않는다.
//    sFilt: 'ALL' 또는 1부터 세는 차수 번호. 지출용 청구서이므로 수강료(T)만 다룬다.
window.invoiceDept = c => c.replace(/\s*\([A-Za-z가-힣0-9]+\)$/, '').trim();
window.invoiceItems = function(q, sFilt) {
    const out = [];
    window.Hs.filter(h => h.q === q).forEach(hItem => {
        let d = hItem;
        if (sFilt !== 'ALL') {
            // 💡 [버그 픽스] p_sInvoice는 1차수=1로 표시되는 1-based 값이지만
            // sessDetails는 0부터 시작하므로 -1 보정 필요 (3차수 조회 안되던 원인)
            const sd = hItem.sessDetails[Number(sFilt) - 1];
            if (!sd) return;
            d = { ...hItem, sT: sd.tT, tc: sd.tc, tf: sd.tf, finT: sd.finT };
        }
        if (d.sT === 0 && d.finT === 0) return;
        out.push({ h: hItem, d, dept: window.invoiceDept(d.c), split: window.splitInvoiceRow(d, window.C[d.c]?.[q]) });
    });
    return out;
};

// 💡 [2026-11-26] 청구서 케이스별 상세: 행정망 품의를 "단가 × 인원" 행으로 나눠 올리기 위해,
//    한 부서 안에서 금액이 완전히 같은 학생끼리 한 줄로 묶는다.
//    묶는 기준은 원가·초3·자유·자부담 각각의 계·강사료·수용비 12칸 전부다(사용자 결정 2026-11-26).
//    사유(환불·조정 등)는 묶는 기준이 아니라 그 줄에 섞인 사유를 나열만 한다 — 질병 환불과 포기
//    환불이 우연히 같은 금액이면 한 줄이다. 그래서 케이스 합계 = 부서 합계가 항상 성립한다(퍼즈 B8).
const INV_UNIT_KEYS = ['sT', 'sT_i', 'sT_m', 'tc', 'tc_i', 'tc_m', 'tf', 'tf_i', 'tf_m', 'finT', 'finT_i', 'finT_m'];
window.INV_UNIT_KEYS = INV_UNIT_KEYS;

// 학생 한 명(한 강좌)의 수강료가 '당초'와 달라진 사유. 수강료에 영향이 없는 것(교재비만 환불 등)은 뺀다.
window.invoiceCaseReason = function(h, q) {
    const e = h.e || {};
    const out = [];
    (e.refunds || []).forEach(r => { if ((r.rt || 0) !== 0) out.push(`환불 ${window.refTyName(r)}`); });
    (e.adjusts || []).forEach(a => {
        if (!String(a.title || '').includes('[예외설정]') && (a.amtT || 0) !== 0) out.push(`조정 ${a.title}`);
    });
    if (e.overrideCho3 || e.overrideFree) out.push('개별공제');
    if ((e.refunds || []).length && window.isRefundOffset && window.isRefundOffset(q, h.id)) out.push('상계');
    return out.length ? out.join(' + ') : '정상';
};

// keep(item)으로 대상 학생을 거를 수 있다(상세 모달이 반별·부서별로 볼 때).
window.buildInvoiceCases = function(q, sFilt, keep = null) {
    const childcare = new Set((window.F || []).filter(f => f.reason === 'CHILDCARE_REDUCED').map(f => window.uid(f.g, f.b, f.n, f.name)));
    const byKey = {};
    window.invoiceItems(q, sFilt).forEach(it => {
        if (keep && !keep(it)) return;
        const unit = {};
        INV_UNIT_KEYS.forEach(k => { unit[k] = (k in it.split) ? it.split[k] : it.d[k]; });
        const key = [it.dept, ...INV_UNIT_KEYS.map(k => unit[k])].join('|');
        const c = byKey[key] = byKey[key] || { dept: it.dept, unit, cnt: 0, targets: {}, reasons: {}, items: [] };
        const h = it.h;
        const tg = [h.isC ? '초3' : '', h.isF ? (childcare.has(h.id) ? '육아' : '자유') : ''].filter(Boolean).join('+') || '일반';
        const rs = window.invoiceCaseReason(h, q);
        c.cnt++;
        c.targets[tg] = (c.targets[tg] || 0) + 1;
        c.reasons[rs] = (c.reasons[rs] || 0) + 1;
        c.items.push(it);
    });
    const cases = Object.values(byKey);
    cases.forEach(c => {
        c.tot = {};
        INV_UNIT_KEYS.forEach(k => { c.tot[k] = c.unit[k] * c.cnt; });
        c.normal = Object.keys(c.reasons).length === 1 && c.reasons['정상'] > 0;
    });
    // 부서 → 당초대로 수납한 줄 먼저 → 인원 많은 줄 → 원가 큰 줄. 번호는 부서 안에서 1부터.
    cases.sort((a, b) => a.dept.localeCompare(b.dept) || (b.normal - a.normal) || (b.cnt - a.cnt) || (b.unit.sT - a.unit.sT) || (b.unit.finT - a.unit.finT));
    const seen = {};
    cases.forEach(c => { c.no = seen[c.dept] = (seen[c.dept] || 0) + 1; });
    return cases;
};

// "정상 12 · 환불 2차 포기(3시수) 1" — 한 종류뿐이면 인원 없이 이름만.
window.fmtCaseCounts = function(obj) {
    const ents = Object.entries(obj).sort((a, b) => b[1] - a[1]);
    if (ents.length === 1) return ents[0][0];
    return ents.map(([k, n]) => `${k} ${n}`).join(' · ');
};

window.renderPreviewInvoice = function() {
    const q = window.gQ; // 💡 상단 전역 분기 선택을 따르도록 통일 (죽은 참조 p_qInvoice 제거)
    const sFilt = window.val('p_sInvoice') || 'ALL';
    // 차수 필터가 바뀌면 그 필터의 발행 상태를 다시 보여 준다("분기 전체"와 "N차수만"은 다른 서류)
    if (typeof window.renderIssueStatus === 'function') window.renderIssueStatus();
    
    const cGroup = {};

    // 💡 강사료/수용비 안분 (계산 본체는 window.splitInvoiceRow — 회귀 테스트 대상)
    window.invoiceItems(q, sFilt).forEach(({ d, dept: baseC, split }) => {
        const { sT_i, sT_m, tc_i, tc_m, tf_i, tf_m, finT_i, finT_m } = split;

        if (!cGroup[baseC]) cGroup[baseC] = { 
            c: baseC, cnt: 0, 
            sT: 0, sT_i: 0, sT_m: 0, 
            tc: 0, tc_i: 0, tc_m: 0, 
            tf: 0, tf_i: 0, tf_m: 0, 
            finT: 0, finT_i: 0, finT_m: 0 
        };
        
        const g = cGroup[baseC];
        g.cnt++;
        g.sT += d.sT; g.sT_i += sT_i; g.sT_m += sT_m;
        g.tc += d.tc; g.tc_i += tc_i; g.tc_m += tc_m;
        g.tf += d.tf; g.tf_i += tf_i; g.tf_m += tf_m;
        g.finT += d.finT; g.finT_i += finT_i; g.finT_m += finT_m;
    });

    const data = Object.values(cGroup).sort((a,b) => a.c.localeCompare(b.c));
    
    let h = ''; 
    if (!data.length) {
        h = `<tr><td colspan="14" class="py-5 text-muted bg-light">청구 내역이 없습니다.</td></tr>`; 
    } else { 
        let t_cnt=0, t_sT=0, t_sT_i=0, t_sT_m=0, t_tc=0, t_tc_i=0, t_tc_m=0, t_tf=0, t_tf_i=0, t_tf_m=0, t_finT=0, t_finT_i=0, t_finT_m=0;
        
        // 💡 예전 스크린샷과 동일한 2단 그룹 헤더 구조 완벽 복원 (수/교/재 -> 계/강/수)
        if(window.$('tbInvHead')) {
            window.$('tbInvHead').innerHTML = `<tr>
                <th rowspan="2" class="align-middle" style="min-width: 100px;">부서명</th>
                <th rowspan="2" class="align-middle">청구<br>인원</th>
                <th colspan="3" class="bg-secondary bg-opacity-10">수강료 원가(총액)</th>
                <th colspan="3" class="bg-cho3 text-primary">초3 수강료 공제</th>
                <th colspan="3" class="bg-free text-success">자유 수강료 공제</th>
                <th colspan="3" class="bg-danger bg-opacity-10 text-danger">자부담(수납액)</th>
            </tr>
            <tr>
                <th class="bg-secondary bg-opacity-10">수강료(계)</th>
                <th class="bg-secondary bg-opacity-10 text-primary">강사료</th>
                <th class="bg-secondary bg-opacity-10 text-danger">수용비</th>
                <th class="bg-cho3 text-primary">수강료(계)</th>
                <th class="bg-cho3 text-primary">강사료</th>
                <th class="bg-cho3 text-primary">수용비</th>
                <th class="bg-free text-success">수강료(계)</th>
                <th class="bg-free text-success">강사료</th>
                <th class="bg-free text-success">수용비</th>
                <th class="bg-danger bg-opacity-10 text-danger">최종청구(계)</th>
                <th class="bg-danger bg-opacity-10 text-danger">강사료</th>
                <th class="bg-danger bg-opacity-10 text-danger">수용비</th>
            </tr>`;
        }
        
        data.forEach(g => {
            t_cnt += g.cnt;
            t_sT += g.sT; t_sT_i += g.sT_i; t_sT_m += g.sT_m;
            t_tc += g.tc; t_tc_i += g.tc_i; t_tc_m += g.tc_m;
            t_tf += g.tf; t_tf_i += g.tf_i; t_tf_m += g.tf_m;
            t_finT += g.finT; t_finT_i += g.finT_i; t_finT_m += g.finT_m;

            h += `<tr>
                <td class="text-start fw-bold">
                    <span class="clickable text-primary" style="cursor:pointer; text-decoration:underline;" onclick="window.openInvoiceDetail('${window.escAttr(g.c)}', ${q})">
                        <i class="bi bi-window"></i> ${g.c}
                    </span>
                </td>
                <td>${g.cnt}명</td>
                <td class="bg-light fw-bold">${window.fmt(g.sT)}</td>
                <td class="bg-light text-primary">${window.fmt(g.sT_i)}</td>
                <td class="bg-light text-danger">${window.fmt(g.sT_m)}</td>
                <td class="bg-cho3 fw-bold">${window.fmt(g.tc)}</td>
                <td class="bg-cho3 text-primary">${window.fmt(g.tc_i)}</td>
                <td class="bg-cho3 text-danger">${window.fmt(g.tc_m)}</td>
                <td class="bg-free fw-bold">${window.fmt(g.tf)}</td>
                <td class="bg-free text-primary">${window.fmt(g.tf_i)}</td>
                <td class="bg-free text-danger">${window.fmt(g.tf_m)}</td>
                <td class="bg-danger bg-opacity-10 fw-bold text-danger">${window.fmt(g.finT)}</td>
                <td class="bg-danger bg-opacity-10 text-primary">${window.fmt(g.finT_i)}</td>
                <td class="bg-danger bg-opacity-10 text-danger">${window.fmt(g.finT_m)}</td>
            </tr>`;
        });
        
        h += `<tr class="total-row fw-bold sticky-total-row">
            <td class="text-warning text-end">총 합계</td><td class="text-warning">${t_cnt}명</td>
            <td class="text-warning">${window.fmt(t_sT)}</td>
            <td class="text-warning">${window.fmt(t_sT_i)}</td>
            <td class="text-warning">${window.fmt(t_sT_m)}</td>
            <td class="text-primary">${window.fmt(t_tc)}</td>
            <td class="text-primary">${window.fmt(t_tc_i)}</td>
            <td class="text-primary">${window.fmt(t_tc_m)}</td>
            <td class="text-success">${window.fmt(t_tf)}</td>
            <td class="text-success">${window.fmt(t_tf_i)}</td>
            <td class="text-success">${window.fmt(t_tf_m)}</td>
            <td class="text-danger">${window.fmt(t_finT)}</td>
            <td class="text-danger">${window.fmt(t_finT_i)}</td>
            <td class="text-danger">${window.fmt(t_finT_m)}</td>
        </tr>`;
    } 
    if(window.$('prev_inv')) window.$('prev_inv').innerHTML = h; 
};

// 💡 청구서 파일의 두 번째 시트: 케이스별 상세(buildInvoiceCases). 행정망 품의에 "단가 × 인원"으로
//    옮겨 적는 용도라 1인 단가와 줄 금액을 함께 싣는다. 단가 열은 더하면 의미가 없어 합계에서 뺀다.
//    행의 키 이름은 첫 시트와 같게 두어 퍼즈(B8)가 부서 합계와 바로 대조한다.
window.invoiceCaseSheet = function(q, sFilt, sessLabel) {
    const rows = window.buildInvoiceCases(q, sFilt).map(c => ({
        '부서명': c.dept,
        '케이스': c.no,
        '대상': window.fmtCaseCounts(c.targets),
        '사유': window.fmtCaseCounts(c.reasons),
        '인원': c.cnt,
        '단가_원가': c.unit.sT, '단가_초3': c.unit.tc, '단가_자유': c.unit.tf, '단가_자부담': c.unit.finT,
        '원가_수강료(계)': c.tot.sT, '원가_강사료': c.tot.sT_i, '원가_수용비': c.tot.sT_m,
        '초3공제_수강료(계)': c.tot.tc, '초3공제_강사료': c.tot.tc_i, '초3공제_수용비': c.tot.tc_m,
        '자유공제_수강료(계)': c.tot.tf, '자유공제_강사료': c.tot.tf_i, '자유공제_수용비': c.tot.tf_m,
        '자부담_최종청구(계)': c.tot.finT, '자부담_강사료': c.tot.finT_i, '자부담_수용비': c.tot.finT_m,
    }));
    const trio = (prefix, sumKey, group, tone) => [
        { key: sumKey, group, label: '계', type: 'num', tone, width: 12 },
        { key: `${prefix}_강사료`, group, label: '강사료', type: 'num', tone, width: 11 },
        { key: `${prefix}_수용비`, group, label: '수용비', type: 'num', tone, width: 10 },
    ];
    const unitCol = (key, label, tone) => ({ key, group: '1인 단가', label, type: 'num', tone, width: 10, sum: false });
    return {
        name: '케이스별 상세',
        title: '방과후학교 교육비 청구서 — 케이스별 상세 (품의용)',
        sub: `${q}분기 · ${sessLabel} · 부서 안에서 금액이 같은 학생을 한 줄로 묶음 · 단위: 원`,
        columns: [
            { key: '부서명', label: '부서명', type: 'text', align: 'left', width: 16 },
            { key: '케이스', label: '케이스', type: 'int', width: 7 },
            { key: '대상', label: '대상', type: 'text', align: 'left', width: 12 },
            { key: '사유', label: '사유', type: 'text', align: 'left', width: 30 },
            { key: '인원', label: '인원', type: 'num', width: 7 },
            unitCol('단가_원가', '원가', 'base'), unitCol('단가_초3', '초3', 'cho3'),
            unitCol('단가_자유', '자유', 'free'), unitCol('단가_자부담', '자부담', 'self'),
            ...trio('원가', '원가_수강료(계)', '수강료 원가', 'base'),
            ...trio('초3공제', '초3공제_수강료(계)', '초3 공제', 'cho3'),
            ...trio('자유공제', '자유공제_수강료(계)', '자유 공제', 'free'),
            ...trio('자부담', '자부담_최종청구(계)', '자부담(수납액)', 'self'),
        ],
        rows,
        total: { label: '합계' },
        freezeCols: 2,
        notes: [
            '· 한 줄 = 한 부서 안에서 원가·초3·자유·자부담(각 강사료·수용비)이 모두 같은 학생들입니다. 줄 금액 = 1인 단가 × 인원.',
            '· 사유는 묶는 기준이 아니라 그 줄에 속한 학생들의 사유를 나열한 것입니다(금액이 같으면 사유가 달라도 한 줄).',
            '· 부서별로 더하면 [청구서] 시트의 부서 금액과 같습니다.',
        ],
    };
};

// 💡 [2026-12-01] 청구서 한 벌(청구서 + 케이스별 상세)을 만든다. sFilt: 'ALL' 또는 1부터 세는 차수 번호.
//    내역이 없으면 null. 파일(exInvoice)은 분기 합산 한 벌과 차수마다 한 벌을 한 파일에 담는다.
window.invoiceSheets = function(q, sFilt = 'ALL') {
    const rows = window.invoiceDeptRows(q, sFilt);
    return rows.length ? window.invoiceSheetPair(q, sFilt, rows) : null;
};

// 청구할 내역이 없는 차수의 청구서 한 장(발행 파일에만 쓴다 — app-issue.js의 invoiceIssueModel)
window.invoiceEmptySheet = function(q, sess) {
    const sh = window.invoiceSheetPair(q, sess, [])[0];
    sh.emptyText = '이번 차수 청구 내역 없음 (합계 0원)';
    sh.notes = [`· ${sess}차수에 청구할 금액이 없습니다(휴강 등).`];
    return sh;
};

window.invoiceSheetPair = function(q, sFilt, rows) {
    const trio = (prefix, sumKey, group, tone) => [
        { key: sumKey, group, label: '계', type: 'num', tone, width: 12 },
        { key: `${prefix}_강사료`, group, label: '강사료', type: 'num', tone, width: 11 },
        { key: `${prefix}_수용비`, group, label: '수용비', type: 'num', tone, width: 10 },
    ];
    const isAll = String(sFilt) === 'ALL';
    const sessLabel = isAll ? '분기 전체 합산' : `${sFilt}차수`;
    const cases = window.invoiceCaseSheet(q, sFilt, sessLabel);
    if (!isAll) cases.name = `케이스별 상세(${sFilt}차수)`;
    return [{
        name: isAll ? `청구서(${q}분기)` : `청구서(${sFilt}차수)`,
        title: `방과후학교 교육비 청구서 (업체 대조용)${isAll ? '' : ` — ${sFilt}차수`}`,
        sub: `${q}분기 · ${sessLabel} · 부서별 집계 · 단위: 원`,
        columns: [
            { key: '부서명', label: '부서명', type: 'text', align: 'left', width: 18 },
            { key: '청구인원', label: '청구인원', type: 'num', width: 9 },
            ...trio('원가', '원가_수강료(계)', '수강료 원가', 'base'),
            ...trio('초3공제', '초3공제_수강료(계)', '초3 공제', 'cho3'),
            ...trio('자유공제', '자유공제_수강료(계)', '자유 공제', 'free'),
            ...trio('자부담', '자부담_최종청구(계)', '자부담(수납액)', 'self'),
        ],
        rows,
        total: { label: '합계' },
        notes: [
            '· 자부담(수납액) = 수강료 원가 − 초3 공제 − 자유 공제',
            '· 강사료·수용비는 강좌요금표의 강사료·수용비 비율로 나눈 금액입니다.',
            `· 같은 금액끼리 묶은 내역은 [${cases.name}] 시트, 학생별 내역은 시스템 5스텝 [교육비 청구서] 화면에서 부서명을 눌러 확인할 수 있습니다.`,
            ...(isAll ? [] : ['· 차수별 청구서의 "계"를 모든 차수에 걸쳐 더하면 분기 합산 청구서와 같습니다. 강사료·수용비는 차수마다 10원 단위로 나누므로 차수 합이 분기 합산과 몇십 원 다를 수 있습니다.']),
        ],
    }, cases];
};

// 💡 [2026-12-02] 청구서의 부서별 행(청구서 시트의 rows 그대로). 차수별 청구 기록·이전 차수 정정분이
//    파일과 같은 숫자를 쓰도록 하나로 뽑았다(app-issue.js). 내역이 없으면 [].
window.invoiceDeptRows = function(q, sFilt = 'ALL') {
    const cGroup = {};

    // 💡 예전엔 이 자리에 Math.round 기반 안분을 따로 구현해뒀었는데, 화면 미리보기
    //    (renderPreviewInvoice)와 실제 다운로드 파일의 강사료/수용비 배분이 어긋나는
    //    원인이었다(수동 조정으로 10원 단위가 깨진 건에서 실측 확인). 이제 화면·파일·케이스별
    //    상세가 invoiceItems(→ splitInvoiceRow) 하나를 쓴다.
    window.invoiceItems(q, sFilt).forEach(({ d, dept: baseC, split }) => {
        const { sT_i, sT_m, tc_i, tc_m, tf_i, tf_m, finT_i, finT_m } = split;

        if (!cGroup[baseC]) cGroup[baseC] = {
            c: baseC, cnt: 0,
            sT: 0, sT_i: 0, sT_m: 0, tc: 0, tc_i: 0, tc_m: 0,
            tf: 0, tf_i: 0, tf_m: 0, finT: 0, finT_i: 0, finT_m: 0
        };

        const g = cGroup[baseC];
        g.cnt++;
        g.sT += d.sT; g.sT_i += sT_i; g.sT_m += sT_m;
        g.tc += d.tc; g.tc_i += tc_i; g.tc_m += tc_m;
        g.tf += d.tf; g.tf_i += tf_i; g.tf_m += tf_m;
        g.finT += d.finT; g.finT_i += finT_i; g.finT_m += finT_m;
    });

    const data = Object.values(cGroup).sort((a,b) => a.c.localeCompare(b.c));

    // 💡 행의 키 이름(원가_수강료(계) 등)은 테스트·퍼즈(B1~B3)가 붙잡는 계약이다. 화면에 찍히는
    //    머리글은 아래 columns의 group/label이고, 키와 따로 바꿀 수 있다.
    const rows = data.map(r => {
        return {
            '부서명': r.c,
            '청구인원': r.cnt,
            '원가_수강료(계)': r.sT,
            '원가_강사료': r.sT_i,
            '원가_수용비': r.sT_m,
            '초3공제_수강료(계)': r.tc,
            '초3공제_강사료': r.tc_i,
            '초3공제_수용비': r.tc_m,
            '자유공제_수강료(계)': r.tf,
            '자유공제_강사료': r.tf_i,
            '자유공제_수용비': r.tf_m,
            '자부담_최종청구(계)': r.finT,
            '자부담_강사료': r.finT_i,
            '자부담_수용비': r.finT_m
        };
    });
    return rows;
};

// 그 분기에 있는 차수 번호들(1부터). sessDetails는 차수 번호(0부터)를 키로 쓰는 객체다.
window.invoiceSessionNos = function(q) {
    const n = Math.max(0, ...(window.Hs || []).filter(h => h.q === q).map(h => Math.max(-1, ...Object.keys(h.sessDetails || {}).map(Number)) + 1));
    return Array.from({ length: n }, (_, i) => i + 1);
};

// 💡 [2026-12-15] 청구서에 붙이는 학생별 차수 공제액 시트(자유수강권 · 초3). 품의에 '자유수강권 학생 × 차수 금액'을
//    붙이는 학교(A 학교 청구서의 자유수강권·방과후이용권 시트)를 위해. 금액은 청구서와 같은 수강료 공제액(sessDetails의 tf / tc)
//    이라, 차수 열의 합계 = 그 차수 청구서의 '자유 공제'(또는 '초3 공제') 계. 퍼즈 B11이 본다.
window.invoiceStudentSessSheets = function(q) {
    const nos = window.invoiceSessionNos(q);
    if (!nos.length) return [];
    const mk = (key, flag, label, tone) => {
        const hs = (window.Hs || []).filter(h => h.q === q && h[flag] && nos.some(s => ((h.sessDetails || {})[s - 1] || {})[key]))
            .sort((a, b) => a.e.g - b.e.g || a.e.b - b.e.b || a.e.n - b.e.n || String(a.nm).localeCompare(String(b.nm)) || a.c.localeCompare(b.c));
        return {
            name: `${label} 학생별(차수)`,
            title: `방과후학교 ${q}분기 ${label} 학생별 차수 공제액 (수강료)`,
            sub: `${q}분기 · 학생 ${new Set(hs.map(h => h.id)).size}명 · ${hs.length}건 · 단위: 원`,
            columns: [
                { key: '학년', label: '학년', type: 'int', width: 5 }, { key: '반', label: '반', type: 'int', width: 5 },
                { key: '번호', label: '번호', type: 'int', width: 5 }, { key: '이름', label: '이름', type: 'text', width: 9 },
                { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
                ...nos.map(s => ({ key: `${s}차`, label: `${s}차`, type: 'num', tone, width: 10 })),
                { key: '계', label: '계', type: 'num', tone, width: 11 },
            ],
            rows: hs.map(h => {
                const o = { '학년': h.e.g, '반': h.e.b, '번호': h.e.n, '이름': h.nm, '강좌명': h.c };
                nos.forEach(s => { o[`${s}차`] = ((h.sessDetails || {})[s - 1] || {})[key] || 0; });
                o['계'] = nos.reduce((t, s) => t + o[`${s}차`], 0);
                return o;
            }),
            total: { label: '합계' }, freezeCols: 5, portrait: true, autoFilter: true,
            emptyText: `${q}분기에 ${label}으로 낸 수강료가 없습니다.`,
            notes: [`· 차수마다 ${label}으로 공제한 수강료입니다(교재비 제외). 차수 열의 합계 = 그 차수 청구서의 '${label} 공제' 계.`],
        };
    };
    return [mk('tf', 'isF', '자유수강권', 'free'), mk('tc', 'isC', '초3', 'cho3')];
};

// 💡 [2026-12-01] 교육비 청구서 파일: 분기 합산(청구서 + 케이스별 상세) 다음에 차수마다 같은 두 시트를 붙인다
//    (사용자 결정 — "차수별 청구서도 모두 상세 버전을 추가해"). 예전의 "N차수만" 선택은 화면 조회용으로만 남는다.
//    파일 하나에 다 들어 있으니 무엇을 낼지 고를 필요가 없다. 내역이 없으면 null.
window.invoiceModel = function(q) {
    const all = window.invoiceSheets(q, 'ALL');
    if (!all) return null;
    const sheets = all.slice();
    window.invoiceSessionNos(q).forEach(s => { const b = window.invoiceSheets(q, s); if (b) sheets.push(...b); });
    sheets.push(...window.invoiceStudentSessSheets(q));
    return { sheets };
};

// [확인용] 청구서만 받기 — 발행 기록을 남기지 않는다. 제출은 5스텝 발행 버튼(app-issue.js issueEnroll·issueRefund·issueInvoice)으로 한다.
window.exInvoice = function() {
    const q = window.gQ;
    const model = window.invoiceModel(q);
    if (!model) return window.showAlert('추출할 내역이 없습니다.');
    return window.XL.download(model, window.issueFileName ? window.issueFileName('INVOICE', q) : `방과후_교육비청구서_${q}분기.xlsx`);
};

/* --------------------------------------------------------------------------
   2. 출석부/명렬표 (Roster) 추출 로직
   -------------------------------------------------------------------------- */
// 💡 [버그 픽스] p_tg(대상 필터) / p_so(정렬) 값을 실제로 받아 처리하도록 시그니처 확장
// tg: 'SELF'(자부담) | 'CHO3'(초3공제) | 'FREE'(자유공제) | 'ALL'(원가, 지원전)
// so: 'C'(강좌순) | 'S'(학적순)
window.getRosterModeLabel = function(tg) {
    if (tg === 'SELF') return '자부담';
    if (tg === 'CHO3') return '초3공제';
    if (tg === 'FREE') return '자유공제';
    return '원가';
};

window.getRosterData = function(q, tg = 'ALL', so = 'C') { 
    let ls = window.Hs.filter(h => h.q === q); 

    // 1. 대상 필터: 초3/자유 명단은 해당 대상자만 추려냄
    if (tg === 'CHO3') ls = ls.filter(h => h.isC);
    else if (tg === 'FREE') ls = ls.filter(h => h.isF);

    // 2. 정렬: 강좌순(기본) vs 학적순
    if (so === 'S') {
        ls = ls.sort((a,b) => a.e.g-b.e.g || a.e.b-b.e.b || a.e.n-b.e.n || a.c.localeCompare(b.c));
    } else {
        ls = ls.sort((a,b) => a.c.localeCompare(b.c) || a.e.g-b.e.g || a.e.b-b.e.b || a.e.n-b.e.n);
    }

    // 3. 대상 필터에 맞춰 실제로 표시할 금액 버킷을 선택
    return ls.map(h => {
        let t, b, m;
        if (tg === 'SELF')      { t = h.finT; b = h.finB; m = h.finM || 0; } // 최종 자부담(징수액)
        else if (tg === 'CHO3') { t = h.tc;   b = h.bc;   m = h.mc   || 0; } // 초3 공제액
        else if (tg === 'FREE') { t = h.tf;   b = h.bf;   m = h.mf   || 0; } // 자유수강권 공제액
        else                    { t = h.sT;   b = h.sB;   m = h.sM   || 0; } // ALL: 지원전 원가
        return { g: h.e.g, ban: h.e.b, n: h.e.n, nm: h.nm, c: h.c, t, b, m, tot: t + b + m };
    });
};

window.renderPreviewRoster = function() { 
    const is3D = window.SysSet.accType === 'SEPARATED';
    const q = window.gQ; 
    const tg = window.val('p_tg') || 'ALL';
    const so = window.val('p_so') || 'C';
    const data = window.getRosterData(q, tg, so); 
    const modeLabel = window.getRosterModeLabel(tg);
    let h = ''; 
    if (!data.length) h = `<tr><td colspan="${is3D ? 8 : 7}" class="py-5 text-muted bg-light">명렬표 데이터가 없습니다.</td></tr>`; 
    else { 
        let totT = 0, totB = 0, totM = 0, totAll = 0; 
        const thM = is3D ? `<th>재료비</th>` : '';
        if(window.$('prev_ros')) window.$('prev_ros').parentElement.querySelector('thead').innerHTML = `<tr><th>연번</th><th>학적</th><th>이름</th><th>강좌명</th><th>수강료</th><th>교재비</th>${thM}<th>합계(${modeLabel})</th></tr>`;
        
        data.forEach((r, idx) => { 
            totT += r.t; totB += r.b; totM += r.m; totAll += r.tot; 
            const stuUid = window.uid(r.g, r.ban, r.n, r.nm).replace(/'/g,"\\'"); 
            const tdM = is3D ? `<td>${window.fmt(r.m)}</td>` : '';
            h += `<tr><td>${idx+1}</td><td>${window.dsp(r.g,r.ban,r.n)}</td><td class="fw-bold"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(stuUid)}')">${window.escHtml(r.nm)}</span>${window.homonymBadge(r.nm)}</td><td class="text-start">${window.escHtml(r.c)}</td><td>${window.fmt(r.t)}</td><td>${window.fmt(r.b)}</td>${tdM}<td class="fw-bold text-danger">${window.fmt(r.tot)}</td></tr>`; 
        }); 
        const sumM = is3D ? `<td class="text-warning">${window.fmt(totM)}</td>` : '';
        h += `<tr class="total-row fw-bold sticky-total-row"><td colspan="4" class="text-warning text-end">총계</td><td class="text-warning">${window.fmt(totT)}</td><td class="text-warning">${window.fmt(totB)}</td>${sumM}<td class="text-danger">${window.fmt(totAll)}</td></tr>`; 
    } 
    if(window.$('prev_ros')) window.$('prev_ros').innerHTML = h; 
};

window.exRoster = function() { 
    const is3D = window.SysSet.accType === 'SEPARATED';
    const q = window.gQ; 
    const tg = window.val('p_tg') || 'ALL';
    const so = window.val('p_so') || 'C';
    const data = window.getRosterData(q, tg, so); 
    if (!data.length) return window.showAlert('추출할 명단이 없습니다.'); 
    const modeLabel = window.getRosterModeLabel(tg);
    // 💡 행의 키 이름은 퍼즈(B5)가 붙잡는 계약이다. 화면 머리글은 columns의 label.
    const rows = data.map((r, idx) => {
        let obj = { '연번': idx+1, '학년': r.g, '반': r.ban, '번호': r.n, '이름': r.nm, '강좌명': r.c, '수강료': r.t, '교재비': r.b };
        if (is3D) obj['재료비'] = r.m;
        obj[`합계(${modeLabel})`] = r.tot;
        return obj;
    });
    const tone = tg === 'CHO3' ? 'cho3' : tg === 'FREE' ? 'free' : tg === 'SELF' ? 'self' : 'base';
    const money = ['수강료', '교재비'].concat(is3D ? ['재료비'] : [])
        .map(k => ({ key: k, label: k, group: modeLabel, type: 'num', tone, width: 11 }));
    const model = { sheets: [{
        name: `명렬표(${q}분기)`,
        title: `방과후학교 명렬표 (${modeLabel})`,
        sub: `${q}분기 · ${so === 'S' ? '학적순' : '강좌순'} · ${data.length}건 · 단위: 원`,
        columns: [
            { key: '연번', label: '연번', type: 'int', width: 6 },
            { key: '학년', label: '학년', type: 'int', width: 6 },
            { key: '반', label: '반', type: 'int', width: 5 },
            { key: '번호', label: '번호', type: 'int', width: 6 },
            { key: '이름', label: '이름', type: 'text', width: 10 },
            { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
            ...money,
            { key: `합계(${modeLabel})`, label: '합계', group: modeLabel, type: 'num', tone, width: 12 },
        ],
        rows,
        total: { label: '합계' },
        freezeCols: 5,
        portrait: true,
    }] };
    return window.XL.download(model, `방과후_명렬표_${modeLabel}_${q}분기.xlsx`);
};

/* --------------------------------------------------------------------------
   2-2. 수강현황 종합 파일 (2026-11-27)
   학교에서 손으로 만들던 '방과후프로그램 N분기 수강신청 결과' 엑셀을 대신한다.
   시스템이 가진 데이터로만 만든다 — 강사명처럼 저장하지 않는 칸은 두지 않는다(사용자 결정 2026-11-27).
   개시 전 전액 환불(취소)된 수강도 명단에 남기고 상태 열에 '취소'로 표시한다(사용자 결정 2026-11-27 저녁).
   정산 프로그램이라 환불한 학생 기록도 남아야 하고, 개시전 환불이라도 교재비를 '반환 안함'으로 두면
   교재비(지원금·자부담)가 남는다 — 줄을 빼면 그 돈이 파일에서 사라졌다(오전 판은 그래서 틀렸다).
   손 파일은 지원금을 '=D4*2+15750'처럼 칸마다 손으로 보정했는데, 여기서는 엔진 결과(Hs)를
   그대로 옮기므로 보정이 필요 없다. 시트 6개:
     수강현황(강좌별) · 부서별 현황 · 전체 수강 명단 · 초3 명단 · 자유수강권 명단 · 개인별 현황
   [항등식] 학생 한 줄, 강좌 한 줄, 부서 한 줄 어디서든 항목(수강료·교재비·재료비)마다
       원가 + 환불·조정 = 초3 + 자유 + 자부담(수납액)
   이 식과 '시트끼리 합계가 같다'를 퍼즈 B9가 수천 건 검사한다.
   -------------------------------------------------------------------------- */
// 학생 한 명(한 강좌)의 상태: 개시 전 전액 환불 = '취소(개시 전)', 그 밖의 환불·조정은 사유를 나열한다.
//   교재비만 바뀐 것도 넣는다. 취소인데 교재비 등이 남으면 enrollReportData가 '· 교재비 남음'을 붙인다.
window.enrollStatus = function(h) {
    const e = h.e || {};
    const out = [];
    (e.refunds || []).forEach(r => out.push(r.ty === 'BEFORE' ? '취소(개시 전)' : `환불 ${window.refTyName(r)}`));
    (e.adjusts || []).forEach(a => {
        if (String(a.title || '').includes('[예외설정]')) return;
        if ((a.amtT || 0) || (a.amtB || 0) || (a.amtM || 0)) out.push(`조정 ${a.title}`);
    });
    return out.length ? out.join(' + ') : '정상';
};

// 개시 전 전액 환불 = 수강 취소. 줄은 남기고 인원(신청·취소·수강)과 상태에만 쓴다.
window.isEnrollCancelled = h => ((h.e || {}).refunds || []).some(r => r.ty === 'BEFORE');

window.enrollReportData = function(q) {
    const childcare = new Set((window.F || []).filter(f => f.reason === 'CHILDCARE_REDUCED').map(f => window.uid(f.g, f.b, f.n, f.name)));
    const trio = (t, b, m) => ({ t: t || 0, b: b || 0, m: m || 0 });
    const rows = window.Hs.filter(h => h.q === q).map(h => {
        const o = trio(h.origT, h.origB, h.origM);
        const s = trio(h.sT, h.sB, h.sM);
        const cancelled = window.isEnrollCancelled(h);
        const left = it => (h[{ t: 'sT', b: 'sB', m: 'sM' }[it]] || 0) !== 0;   // 취소 뒤에도 남은 청구액
        const leftNm = [['b', '교재비'], ['m', '재료비']].filter(([it]) => cancelled && left(it)).map(([, nm]) => nm).join('·');
        return {
            cancelled,
            h, id: h.id, g: h.e.g, ban: h.e.b, n: h.e.n, nm: h.nm, c: h.c, dept: window.invoiceDept(h.c),
            tg: [h.isC ? '초3' : '', h.isF ? (childcare.has(h.id) ? '자유(육아)' : '자유') : ''].filter(Boolean).join('+') || '일반',
            st: window.enrollStatus(h) + (leftNm ? ` · ${leftNm} 남음` : ''),
            o, adj: trio(s.t - o.t, s.b - o.b, s.m - o.m),
            c3: trio(h.tc, h.bc, h.mc), fr: trio(h.tf, h.bf, h.mf), self: trio(h.finT, h.finB, h.finM),
        };
    });
    // 재료비는 장부에 재료비가 한 건이라도 있을 때만 열을 만든다(없으면 0만 늘어선 열이 된다)
    const hasM = rows.some(r => ['o', 'adj', 'c3', 'fr', 'self'].some(k => r[k].m !== 0));
    return { rows, hasM };
};

// 화면 미리보기(renderPreviewEnroll)와 파일(exEnrollReport)이 이 모델 하나를 쓴다 — 화면 = 파일.
// 수강 내역이 없으면 null.
window.enrollReportModel = function(q) {
    const { rows, hasM } = window.enrollReportData(q);
    if (!rows.length) return null;
    const items = hasM ? [['t', '수강료'], ['b', '교재비'], ['m', '재료비']] : [['t', '수강료'], ['b', '교재비']];
    // 금액 묶음: 원가 / 환불·조정 / 초3 / 자유 / 지원 계 / 자부담. 키는 '원가_수강료'처럼 — 퍼즈 B9가 붙잡는 계약이다.
    const BUCKETS = [
        ['o', '원가', 'base'], ['adj', '환불·조정', 'base'], ['c3', '초3', 'cho3'], ['fr', '자유', 'free'], ['sup', '지원 계', 'base'], ['self', '자부담', 'self'],
    ];
    const val = (r, bk, it) => bk === 'sup' ? r.c3[it] + r.fr[it] : r[bk][it];
    const moneyCols = (bks, withSelfTot) => {
        const cols = [];
        bks.forEach(([bk, label, tone]) => {
            items.forEach(([it, il]) => cols.push({ key: `${label}_${il}`, label: il, group: bk === 'self' ? '자부담(수납액)' : label, type: 'num', tone, width: 11 }));
            if (bk === 'self' && withSelfTot) cols.push({ key: '자부담_계', label: '계', group: '자부담(수납액)', type: 'num', tone, width: 12 });
        });
        return cols;
    };
    const fillMoney = (obj, list, bks, withSelfTot) => {
        bks.forEach(([bk, label]) => items.forEach(([it, il]) => { obj[`${label}_${il}`] = list.reduce((s, r) => s + val(r, bk, it), 0); }));
        if (withSelfTot) obj['자부담_계'] = items.reduce((s, [, il]) => s + obj[`자부담_${il}`], 0);
        return obj;
    };
    const groupBy = (list, keyFn) => {
        const m = new Map();
        list.forEach(r => { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
        return [...m.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    };
    const headCount = list => {
        const ids = arr => new Set(arr.map(r => r.id)).size;
        return {
            '신청': list.length, '취소': list.filter(r => r.cancelled).length, '수강': list.filter(r => !r.cancelled).length,
            '초3_인원': ids(list.filter(r => r.h.isC)), '자유_인원': ids(list.filter(r => r.h.isF)),
        };
    };
    const countCols = [
        { key: '신청', label: '신청', group: '인원', type: 'num', width: 7 },
        { key: '취소', label: '취소', group: '인원', type: 'num', width: 7 },
        { key: '수강', label: '수강', group: '인원', type: 'num', width: 7 },
        { key: '초3_인원', label: '초3', group: '지원 대상(명)', type: 'num', tone: 'cho3', width: 7 },
        { key: '자유_인원', label: '자유', group: '지원 대상(명)', type: 'num', tone: 'free', width: 7 },
    ];
    const ALL_BKS = BUCKETS;
    const sumNote = `항목마다 원가 + 환불·조정 = 초3 + 자유 + 자부담(수납액). '지원 계' = 초3 + 자유.`;

    // ① 수강현황(강좌별)
    const byCourse = groupBy(rows, r => r.c);
    const courseRows = byCourse.map(([c, list], i) => {
        const cfg = (window.C[c] || {})[q] || {};
        const obj = { '순': i + 1, '부서': list[0].dept, '강좌명': c, '단가_수강료': cfg.t || 0, '단가_교재비': cfg.b || 0, ...headCount(list) };
        if (hasM) obj['단가_재료비'] = cfg.m || 0;
        return fillMoney(obj, list, ALL_BKS, true);
    });
    const unitCols = items.map(([it, il]) => ({ key: `단가_${il}`, label: il, group: '1인 단가', type: 'num', width: 10, sum: false }));
    const sheetCourse = {
        name: '수강현황(강좌별)',
        title: `방과후학교 ${q}분기 수강현황 (강좌별)`,
        sub: `${q}분기 · ${byCourse.length}개 강좌 · 학생 ${new Set(rows.map(r => r.id)).size}명 · 단위: 원`,
        columns: [
            { key: '순', label: '순', type: 'int', width: 5 },
            { key: '부서', label: '부서', type: 'text', width: 12 },
            { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
            ...unitCols, ...countCols, ...moneyCols(ALL_BKS, true),
        ],
        rows: courseRows, total: { label: '합계' }, freezeCols: 3,
        notes: [
            `· 신청 = 이 분기에 등록된 인원(취소 포함), 취소 = 4스텝에서 [개시전(전액환불)]로 처리한 인원, 수강 = 신청 - 취소. 지원 대상은 초3·자유수강권 대상 학생 수(지원금이 0원이 된 학생 포함).`,
            `· 원가 = 1인 단가 × 인원(차수 중간 등록은 그만큼 줄어든 금액). 환불·조정 = 환불로 줄거나 조정으로 늘고 준 금액.`,
            `· ${sumNote}`,
        ],
    };

    // ② 부서별 현황
    const byDept = groupBy(rows, r => r.dept);
    const sheetDept = {
        name: '부서별 현황',
        title: `방과후학교 ${q}분기 수강현황 (부서별)`,
        sub: `${q}분기 · ${byDept.length}개 부서 · 단위: 원`,
        columns: [
            { key: '순', label: '순', type: 'int', width: 5 },
            { key: '부서', label: '부서', type: 'text', align: 'left', width: 14 },
            { key: '반 수', label: '반 수', type: 'int', width: 6 },
            ...countCols, ...moneyCols(ALL_BKS, true),
        ],
        rows: byDept.map(([d, list], i) => fillMoney({ '순': i + 1, '부서': d, '반 수': new Set(list.map(r => r.c)).size, ...headCount(list) }, list, ALL_BKS, true)),
        total: { label: '합계' }, freezeCols: 2,
        notes: [`· [수강현황(강좌별)] 시트를 부서(과학실험(A)·(B) → 과학실험)로 묶은 표입니다. 지원 대상 인원은 부서 안에서 학생을 한 번만 셉니다.`, `· ${sumNote}`],
    };

    // ③ 전체 수강 명단 — 학적순, 필터로 부서·강좌·상태를 골라 볼 수 있다
    const withContact = window.hasAnyContact();
    const stuCols = [
        { key: '학년', label: '학년', type: 'int', width: 6 },
        { key: '반', label: '반', type: 'int', width: 5 },
        { key: '번호', label: '번호', type: 'int', width: 6 },
        { key: '이름', label: '이름', type: 'text', width: 10 },
    ];
    const bySchool = (a, b) => a.g - b.g || a.ban - b.ban || a.n - b.n || String(a.nm).localeCompare(String(b.nm)) || a.c.localeCompare(b.c);
    const sorted = rows.slice().sort(bySchool);
    const stuBase = (r, i) => ({ '연번': i + 1, '학년': r.g, '반': r.ban, '번호': r.n, '이름': r.nm });
    const sheetList = {
        name: '전체 수강 명단',
        title: `방과후학교 ${q}분기 전체 수강 명단 (취소 포함)`,
        sub: `${q}분기 · ${rows.length}건 · 학적순 · 단위: 원`,
        columns: [
            { key: '연번', label: '연번', type: 'int', width: 6 }, ...stuCols,
            ...(withContact ? [{ key: '연락처', label: '연락처', type: 'text', width: 14 }, { key: '귀가방법', label: '귀가방법', type: 'text', width: 12 }] : []),
            { key: '부서', label: '부서', type: 'text', width: 12 },
            { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
            { key: '지원구분', label: '지원구분', type: 'text', width: 10 },
            { key: '상태', label: '상태', type: 'text', align: 'left', width: 22 },
            ...moneyCols(ALL_BKS.filter(b => b[0] !== 'sup'), true),
        ],
        rows: sorted.map((r, i) => {
            const obj = { ...stuBase(r, i), '부서': r.dept, '강좌명': r.c, '지원구분': r.tg, '상태': r.st };
            if (withContact) {
                const ct = window.studentContact(r.g, r.ban, r.n, r.nm, q);
                obj['연락처'] = ct.phone || null; obj['귀가방법'] = window.enrollGoHome(r.h && r.h.e) || null;   // 귀가방법은 강좌별
            }
            return fillMoney(obj, [r], ALL_BKS.filter(b => b[0] !== 'sup'), true);
        }),
        total: { label: '합계' }, freezeCols: 5, autoFilter: true,
        notes: [
            `· 머리행의 거름 단추로 부서·강좌·상태별로 골라 볼 수 있습니다(예: 부서 = 과학실험 → 과학실험 부서 명단). 합계 행은 고른 줄만 더합니다.`,
            `· 상태: 정상 / 취소(개시 전) / 환불(중도) / 조정. 취소는 4스텝에서 [개시전(전액환불)]로 처리한 수강으로, 수강료는 0원이 되고 교재비를 반환하지 않았으면 '교재비 남음'으로 그 금액이 남습니다.`,
            withContact ? `· 연락처·귀가방법은 2스텝 수강생 명단에 함께 올린 값입니다(귀가방법은 강좌마다 따로, 비어 있으면 같은 강좌의 다른 분기 값). 개인정보이니 파일 관리에 주의하세요.`
                : `· 연락처·귀가방법 열은 2스텝 수강생 명단 양식의 두 열(선택)을 채워 올리면 함께 들어갑니다.`,
            `· ${sumNote}`,
        ],
    };

    // ④⑤ 초3 명단 / 자유수강권 명단 — 지원 대상 학생의 강좌별 공제액(0원이 된 강좌 포함)
    const supportSheet = (name, title, filt, bk, label, tone, extra) => {
        const list = sorted.filter(filt);
        return {
            name, title: `방과후학교 ${q}분기 ${title}`,
            sub: `${q}분기 · 학생 ${new Set(list.map(r => r.id)).size}명 · ${list.length}건 · 단위: 원`,
            columns: [
                { key: '연번', label: '연번', type: 'int', width: 6 }, ...stuCols,
                ...(extra ? [{ key: '구분', label: '구분', type: 'text', width: 10 }] : []),
                { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
                { key: '상태', label: '상태', type: 'text', align: 'left', width: 18 },
                ...items.map(([, il]) => ({ key: `${label}_${il}`, label: il, group: `${label} 공제`, type: 'num', tone, width: 11 })),
                { key: `${label}_계`, label: '계', group: `${label} 공제`, type: 'num', tone, width: 12 },
            ],
            rows: list.map((r, i) => {
                const obj = { ...stuBase(r, i), '강좌명': r.c, '상태': r.st };
                if (extra) obj['구분'] = r.tg;
                items.forEach(([it, il]) => { obj[`${label}_${il}`] = r[bk][it]; });
                obj[`${label}_계`] = items.reduce((s, [it]) => s + r[bk][it], 0);
                return obj;
            }),
            emptyText: `${q}분기 ${title.replace(' 명단', '')} 대상 수강 내역이 없습니다.`,
            total: { label: '합계' }, freezeCols: 5, portrait: true,
            notes: [`· 공제액이 0원인 줄은 지원금이 이미 소진됐거나(연간·상반기 한도) 취소·환불로 청구액이 없는 경우입니다.`],
        };
    };
    const sheetCho3 = supportSheet('초3 명단', '초3 방과후 이용권 명단', r => r.h.isC, 'c3', '초3', 'cho3', false);
    const sheetFree = supportSheet('자유수강권 명단', '자유수강권 명단', r => r.h.isF, 'fr', '자유', 'free', true);

    // ⑥ 개인별 현황 — 학생 한 줄, 부서별 자부담(수납액)을 옆으로 펼친다
    const depts = byDept.map(([d]) => d);
    const byStu = new Map();
    sorted.forEach(r => { if (!byStu.has(r.id)) byStu.set(r.id, []); byStu.get(r.id).push(r); });
    const tot3 = (list, bk) => list.reduce((s, r) => s + items.reduce((a, [it]) => a + val(r, bk, it), 0), 0);
    const sheetPerson = {
        name: '개인별 현황',
        title: `방과후학교 ${q}분기 개인별 현황`,
        sub: `${q}분기 · 학생 ${byStu.size}명 · 단위: 원`,
        columns: [
            { key: '연번', label: '연번', type: 'int', width: 6 }, ...stuCols,
            { key: '지원구분', label: '지원구분', type: 'text', width: 10 },
            { key: '강좌 수', label: '강좌 수(취소 제외)', type: 'num', width: 9 },
            ...depts.map(d => ({ key: `부서_${d}`, label: d, group: `부서별 자부담(수강료+교재비${hasM ? '+재료비' : ''})`, type: 'num', tone: 'self', width: 11 })),
            { key: '원가_계', label: '원가', group: '합계', type: 'num', tone: 'base', width: 11 },
            { key: '환불·조정_계', label: '환불·조정', group: '합계', type: 'num', tone: 'base', width: 11 },
            { key: '초3_계', label: '초3', group: '합계', type: 'num', tone: 'cho3', width: 11 },
            { key: '자유_계', label: '자유', group: '합계', type: 'num', tone: 'free', width: 11 },
            { key: '자부담_계', label: '자부담', group: '합계', type: 'num', tone: 'self', width: 12 },
        ],
        rows: [...byStu.values()].map((list, i) => {
            const r0 = list[0];
            const obj = { ...stuBase(r0, i), '지원구분': r0.tg, '강좌 수': list.filter(r => !r.cancelled).length };
            depts.forEach(d => { const L = list.filter(r => r.dept === d); obj[`부서_${d}`] = L.length ? tot3(L, 'self') : null; });
            obj['원가_계'] = tot3(list, 'o'); obj['환불·조정_계'] = tot3(list, 'adj');
            obj['초3_계'] = tot3(list, 'c3'); obj['자유_계'] = tot3(list, 'fr'); obj['자부담_계'] = tot3(list, 'self');
            return obj;
        }),
        total: { label: '합계' }, freezeCols: 5,
        notes: [
            `· 부서 칸이 비어 있으면 그 부서를 듣지 않는 학생, '-'(0원)이면 수강하지만 낼 돈이 없는 학생입니다.`,
            `· 원가 + 환불·조정 = 초3 + 자유 + 자부담.`,
        ],
    };

    return { sheets: [sheetCourse, sheetDept, sheetList, sheetCho3, sheetFree, sheetPerson] };
};

window.exEnrollReport = function() {
    const q = window.gQ;
    const model = window.enrollReportModel(q);
    if (!model) return window.showAlert(`${q}분기 수강 내역이 없습니다.`);
    return window.XL.download(model, `방과후_수강현황종합_${q}분기.xlsx`);
};

// 6스텝 첫 메뉴 [수강현황 종합] 미리보기: 파일의 [수강현황(강좌별)] 시트를 그대로 보여 준다.
//   화면이 좁으므로 수강료·교재비(·재료비)를 묶음마다 한 칸(계)으로 합쳐 보인다. 파일에는 항목별로 나뉜다.
window.renderPreviewEnroll = function() {
    const body = window.$('prev_enr'), head = window.$('tbEnrHead');
    if (!body || !head) return;
    const q = window.gQ;
    if (window.$('enrQLabel')) window.$('enrQLabel').textContent = `${q}분기`;
    const model = window.enrollReportModel(q);
    const BK = [['원가', ''], ['환불·조정', ''], ['초3', 'text-primary'], ['자유', 'text-success'], ['자부담', 'text-danger']];
    head.innerHTML = `<tr><th>순</th><th>부서</th><th>강좌명</th><th>신청</th><th>취소</th><th>수강</th><th class="text-primary">초3 대상</th><th class="text-success">자유 대상</th>${BK.map(([b, c]) => `<th class="${c}">${b === '자부담' ? '자부담(수납액)' : b}</th>`).join('')}</tr>`;
    if (!model) { body.innerHTML = `<tr><td colspan="13" class="py-5 text-muted bg-light">${q}분기 수강 내역이 없습니다.</td></tr>`; return; }
    const sh = model.sheets[0];
    const its = sh.columns.filter(c => c.key.startsWith('원가_')).map(c => c.key.slice(3));
    const tot = (r, b) => its.reduce((s, il) => s + (r[`${b}_${il}`] || 0), 0);
    const T = { a: 0, x: 0, n: 0, c3: 0, fr: 0 }; BK.forEach(([b]) => { T[b] = 0; });
    let h = '';
    sh.rows.forEach(r => {
        T.a += r['신청']; T.x += r['취소']; T.n += r['수강']; T.c3 += r['초3_인원']; T.fr += r['자유_인원'];
        h += `<tr><td>${r['순']}</td><td>${window.escHtml(r['부서'])}</td><td class="text-start">${window.escHtml(r['강좌명'])}</td><td>${r['신청']}</td><td class="${r['취소'] ? 'text-danger' : 'text-muted'}">${r['취소'] || '-'}</td><td class="fw-bold">${r['수강']}</td><td>${r['초3_인원'] || '-'}</td><td>${r['자유_인원'] || '-'}</td>`
            + BK.map(([b, c]) => { const v = tot(r, b); T[b] += v; return `<td class="${c}${b === '자부담' ? ' fw-bold' : ''}">${window.fmt(v)}</td>`; }).join('') + '</tr>';
    });
    h += `<tr class="total-row fw-bold sticky-total-row"><td colspan="3" class="text-warning text-end">합계</td><td class="text-warning">${T.a}</td><td class="text-warning">${T.x}</td><td class="text-warning">${T.n}</td><td class="text-warning">${T.c3}</td><td class="text-warning">${T.fr}</td>`
        + BK.map(([b]) => `<td class="${b === '자부담' ? 'text-danger' : 'text-warning'}">${window.fmt(T[b])}</td>`).join('') + '</tr>';
    body.innerHTML = h;
};

/* --------------------------------------------------------------------------
   3. 환불신청서 (Refund Receipt) 추출 로직
   -------------------------------------------------------------------------- */
// 💡 환불이 초3/자유/자부담 중 어디서 나온 금액인지, computeRefundBudgetSplit(app-engine.js)의
// 가상 재계산 결과를 0으로 안전하게 폴백시켜 { cho3T, cho3B, cho3M, freeT, freeB, freeM, selfT, selfB, selfM } 형태로 반환.
// 💡 [2026-11-25] 환불 지원금 처리 방식 표시(제6조 3의2): 이 등록의 학생·분기가 상계로 지정됐으면 '상계'.
window.refundModeLabel = function(e) { return window.isRefundOffset(e.q, window.uid(e.g, e.b, e.n, e.name)) ? '상계' : '이월'; };

window.getRefundBudgetSplit = function(e, r) {
    return window.computeRefundBudgetSplit(e, r) || { cho3T:0, cho3B:0, cho3M:0, freeT:0, freeB:0, freeM:0, selfT:0, selfB:0, selfM:0 };
};

// 💡 [2026-12-01] 환불 이력서의 건 목록. 건마다 예산별 3분할(split)과 발행 회차(round)를 붙인다.
//    화면(renderPreviewRef)과 파일(refundSheets)이 이 하나를 써야 둘의 숫자가 어긋나지 않는다.
//    상계 학생 건의 3분할은 발행 이력을 보고 '처리한 순서'로 바꾼다(app-issue.js applyIssueOrder, 헌법 제6조 3의3).
window.refundItems = function(q) {
    const ls = [];
    window.E.filter(e => e.q === q && e.refunds && e.refunds.length > 0).forEach(e => {
        const stuUid = window.uid(e.g, e.b, e.n, e.name);
        e.refunds.forEach((r, rIdx) => { ls.push({ e, r, rIdx, stuUid, key: `${stuUid}__${e.course}__${rIdx}` }); });
    });
    ls.sort((a,b) => a.e.course.localeCompare(b.e.course) || a.e.g-b.e.g || a.e.b-b.e.b || a.e.n-b.e.n);
    ls.forEach(x => { x.split = window.getRefundBudgetSplit(x.e, x.r); x.round = 1; x.how = ''; });
    ls.rounds = [];
    if (typeof window.applyIssueOrder === 'function') ls.rounds = window.applyIssueOrder(q, ls) || [];
    return ls;
};
const refundModeText = x => window.refundModeLabel(x.e) + (x.how === '확인 필요' ? '(확인 필요)' : '');

window.renderPreviewRef = function() {
    const is3D = window.SysSet.accType === 'SEPARATED';
    const q = window.gQ; // 💡 상단 전역 분기 선택을 따르도록 통일 (죽은 참조 p_q2 제거)
    const ls = window.refundItems(q);

    let h = '';
    if (!ls.length) h = `<tr><td colspan="${is3D ? 19 : 15}" class="py-5 text-muted bg-light">해당 분기에 환불 내역이 없습니다.</td></tr>`;
    else {
        let totT = 0, totB = 0, totM = 0;
        let totCho3T = 0, totCho3B = 0, totCho3M = 0, totFreeT = 0, totFreeB = 0, totFreeM = 0, totSelfT = 0, totSelfB = 0, totSelfM = 0;
        const thM = is3D ? `<th class="bg-danger bg-opacity-10 text-danger">재료비 환불</th>` : '';
        const thCho3M = is3D ? `<th class="bg-cho3 text-primary">재료비</th>` : '';
        const thFreeM = is3D ? `<th class="bg-free text-success">재료비</th>` : '';
        const thSelfM = is3D ? `<th class="table-secondary">재료비</th>` : '';
        // 💡 건(행) 단위로 선택해 부분 다운로드할 수 있도록, 행마다 체크박스를 붙인다.
        if(window.$('prev_ref')) window.$('prev_ref').parentElement.querySelector('thead').innerHTML = `<tr><th>분기</th><th>학적/이름</th><th>강좌명</th><th>사유/기준</th><th title="환불 지원금 처리 방식(학생 콘솔에서 학생·분기별로 지정)">처리</th><th title="이 환불이 환불 이력서로 발행됐는지. 발행됐으면 몇 번째 발행에 처음 실렸는지, 아직이면 다음 [서류 발행] 때 몇 회로 나가는지 보여 줍니다.">발행</th><th class="bg-danger bg-opacity-10 text-danger">수강료 환불</th><th class="bg-danger bg-opacity-10 text-danger">교재비 환불</th>${thM}<th class="bg-cho3 text-primary">초3 공제분(수강료)</th><th class="bg-cho3 text-primary">초3 공제분(교재비)</th>${thCho3M}<th class="bg-free text-success">자유 공제분(수강료)</th><th class="bg-free text-success">자유 공제분(교재비)</th>${thFreeM}<th class="table-secondary">자부담분(수강료)</th><th class="table-secondary">자부담분(교재비)</th>${thSelfM}<th>합계</th></tr>`;

        ls.forEach(x => {
            totT += x.r.rt||0; totB += x.r.rb||0; totM += x.r.rm||0;
            const split = x.split;
            totCho3T += split.cho3T; totCho3B += split.cho3B; totCho3M += split.cho3M;
            totFreeT += split.freeT; totFreeB += split.freeB; totFreeM += split.freeM;
            totSelfT += split.selfT; totSelfB += split.selfB; totSelfM += split.selfM;
            const stuUid = window.uid(x.e.g, x.e.b, x.e.n, x.e.name).replace(/'/g,"\\'");
            const tdM = is3D ? `<td class="text-danger">${window.fmt(x.r.rm||0)}</td>` : '';
            const tdCho3M = is3D ? `<td class="bg-cho3 text-primary">${window.fmt(split.cho3M)}</td>` : '';
            const tdFreeM = is3D ? `<td class="bg-free text-success">${window.fmt(split.freeM)}</td>` : '';
            const tdSelfM = is3D ? `<td class="table-secondary">${window.fmt(split.selfM)}</td>` : '';
            h += `<tr><td>${x.e.q}분기</td><td class="fw-bold"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(stuUid)}')">${window.dsp(x.e.g,x.e.b,x.e.n)} ${window.escHtml(x.e.name)}</span></td><td class="text-start">${window.escHtml(x.e.course)}</td><td>${window.refTyName(x.r)}</td><td>${window.refundModeLabel(x.e) === '상계' ? `<span class="badge bg-info text-dark">상계</span>${x.how === '확인 필요' ? ' <span class="badge bg-warning text-dark" title="지난 발행 뒤 같은 강좌에 조정 등 다른 변경이 섞여 있어 처리 순서로 나누지 못했습니다. 이 학생의 반환액은 행정실과 학생별로 확인하세요.">확인 필요</span>' : ''}` : '<span class="badge bg-light text-secondary border">이월</span>'}</td><td>${x.inStatement === false
                ? `<span class="badge bg-warning text-dark" title="아직 환불 명단으로 내지 않았습니다. [환불 명단 발행]을 누르면 ${x.round}회로 나갑니다.">미발행</span> <span class="small text-muted">(다음 ${x.round}회)</span>`
                : `<span class="badge bg-success" title="${x.issuedAtText ? x.issuedAtText + ' 발행' : ''}">${x.round}회 발행</span>${x.issuedAtText ? ` <span class="small text-muted">${x.issuedAtText.slice(5)}</span>` : ''}`}</td><td class="text-danger">${window.fmt(x.r.rt||0)}</td><td class="text-danger">${window.fmt(x.r.rb||0)}</td>${tdM}<td class="bg-cho3 text-primary">${window.fmt(split.cho3T)}</td><td class="bg-cho3 text-primary">${window.fmt(split.cho3B)}</td>${tdCho3M}<td class="bg-free text-success">${window.fmt(split.freeT)}</td><td class="bg-free text-success">${window.fmt(split.freeB)}</td>${tdFreeM}<td class="table-secondary">${window.fmt(split.selfT)}</td><td class="table-secondary">${window.fmt(split.selfB)}</td>${tdSelfM}<td class="fw-bold text-danger">${window.fmt((x.r.rt||0)+(x.r.rb||0)+(x.r.rm||0))}</td></tr>`;
        });

        const sumM = is3D ? `<td class="text-danger">${window.fmt(totM)}</td>` : '';
        const sumCho3M = is3D ? `<td class="text-primary">${window.fmt(totCho3M)}</td>` : '';
        const sumFreeM = is3D ? `<td class="text-success">${window.fmt(totFreeM)}</td>` : '';
        const sumSelfM = is3D ? `<td>${window.fmt(totSelfM)}</td>` : '';
        h += `<tr class="total-row fw-bold sticky-total-row"><td colspan="6" class="text-warning text-end">환불 총합계</td><td class="text-danger">${window.fmt(totT)}</td><td class="text-danger">${window.fmt(totB)}</td>${sumM}<td class="text-primary">${window.fmt(totCho3T)}</td><td class="text-primary">${window.fmt(totCho3B)}</td>${sumCho3M}<td class="text-success">${window.fmt(totFreeT)}</td><td class="text-success">${window.fmt(totFreeB)}</td>${sumFreeM}<td>${window.fmt(totSelfT)}</td><td>${window.fmt(totSelfB)}</td>${sumSelfM}<td class="text-danger">${window.fmt(totT+totB+totM)}</td></tr>`;
    }
    if(window.$('prev_ref')) window.$('prev_ref').innerHTML = h;
    // 💡 [2026-12-01] 발행 여부 요약: 환불 이력서로 이미 낸 건과 아직 안 낸 건(사용자 요청)
    const sumBox = window.$('refIssueSummary');
    if (sumBox) {
        const notYet = ls.filter(x => x.inStatement === false).length, done = ls.length - notYet;
        sumBox.innerHTML = !ls.length ? ''
            : notYet === 0
                ? `<span class="small text-success"><i class="bi bi-check-circle"></i> 환불 ${ls.length}건 모두 환불 명단으로 냈습니다.</span>`
                : `<span class="small text-danger fw-bold"><i class="bi bi-exclamation-triangle"></i> 환불 ${ls.length}건 중 <span class="badge bg-warning text-dark">미발행</span> ${notYet}건${done ? ` (발행됨 ${done}건)` : ''} — 위쪽 [환불 명단 발행]을 누르면 ${Math.max(...ls.filter(x => x.inStatement === false).map(x => x.round))}회로 나갑니다.</span>`;
    }
    window.updateRefSelCount();
};

// 💡 헤더 체크박스: 전체 행을 한 번에 선택/해제.
window.toggleAllRefChk = function(el) {
    document.querySelectorAll('.ref-row-chk').forEach(chk => { chk.checked = el.checked; });
    window.updateRefSelCount();
};

// 💡 "선택 N건 / 전체 M건" 카운터를 갱신해, 부분 선택 상태를 다운로드 전에 눈으로 확인할 수 있게 한다.
//    선택 기준은 학생이 아니라 건(행) 단위 — 같은 학생의 다른 환불 건은 서로 독립적으로 선택된다.
// 💡 [2026-12-01] 건 선택 체크박스는 없앴다(exRef 주석). 이 자리에는 상계 학생이 있을 때 주의 문구를 띄운다.
window.updateRefSelCount = function() {
    const label = window.$('refSelCount'); if (!label) return;
    const q = window.gQ;
    const hasOffset = (window.E || []).some(e => e.q === q && (e.refunds || []).length && window.refundModeLabel(e) === '상계');
    label.innerHTML = hasOffset
        ? `<span class="text-danger" title="상계 학생은 환불 한 건이 다른 강좌 금액도 바꿔서, 환불을 나눠 처리했다면 건별 3분할이 중간에 낸 서류와 다를 수 있습니다.">⚠ 상계 학생 포함 — 같은 학생 다른 강좌의 낼 돈 변화는 [수강 변동 명단]에 실립니다</span>`
        : '';
};

// 💡 [2026-12-01] 환불 이력서 시트들(전체 + 예산별 3장). 환불이 없으면 null. [환불 이력서] 탭의 확인용 파일.
//    제출용 [환불 명단 발행]은 이번 회차분만 refundSheetsOf로 만든다(app-issue.js buildRefundSet, 2026-12-15).
window.refundSheets = function(q) {
    const ls = window.refundItems(q);
    if (!ls.length) return null;
    return window.refundSheetsOf(q, ls, `${q}분기`, `${q}분기 · 환불 ${ls.length}건 전체 · 단위: 원`);
};

// 💡 [2026-12-15] 환불 건 목록(ls) → 전체 + 예산별 3시트. 분기 전체(refundSheets·[환불 이력서] 탭)와
//    [환불 명단 발행]의 이번 회차분(app-issue.js buildRefundSet)이 함께 쓴다. ls.rounds가 있으면 회차 설명을 붙인다.
//    suffix: 시트 이름 괄호 안(예: '4분기', '4분기 2회').
window.refundSheetsOf = function(q, ls, suffix, sub) {
    const is3D = window.SysSet.accType === 'SEPARATED';
    const filteredLs = ls;
    const rounds = ls.rounds || [];

    // 환불 건마다 예산별 3분할(refundItems가 한 번 계산)을 전체 시트/예산별 시트에서 재사용
    const items = filteredLs;
    const baseInfo = (x, idx) => ({ '분기': x.e.q, '연번': idx+1, '학년': x.e.g, '반': x.e.b, '번호': x.e.n, '이름': x.e.name, '강좌명': x.e.course, '환불사유': window.refTyName(x.r), '처리': refundModeText(x), '발행회차': `${x.round}회` });

    // 💡 행의 키 이름(초3공제_수강료 등)은 퍼즈(B6)가 붙잡는 계약이다. 화면에 찍히는 머리글은
    //    아래 columns의 group/label이다.
    const items3 = is3D ? [['수강료', 'T'], ['교재비', 'B'], ['재료비', 'M']] : [['수강료', 'T'], ['교재비', 'B']];
    const baseCols = [
        { key: '연번', label: '연번', type: 'int', width: 6 },
        { key: '학년', label: '학년', type: 'int', width: 6 },
        { key: '반', label: '반', type: 'int', width: 5 },
        { key: '번호', label: '번호', type: 'int', width: 6 },
        { key: '이름', label: '이름', type: 'text', width: 10 },
        { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
        { key: '환불사유', label: '환불 사유/기준', type: 'text', align: 'left', width: 22 },
        { key: '처리', label: '처리', type: 'text', width: 9 },
        { key: '발행회차', label: '발행 회차', type: 'text', width: 8 },
    ];
    const moneyCols = (keyOf, group, tone) => items3.map(([k]) => ({ key: keyOf(k), group, label: k, type: 'num', tone, width: 11 }));
    const sheets = [];

    // 1. 전체 환불내역 (예산별 3분할 컬럼 포함)
    const allRows = items.map((x, idx) => {
        const obj = baseInfo(x, idx);
        obj['수강료환불액'] = x.r.rt||0; obj['교재비환불액'] = x.r.rb||0; if (is3D) obj['재료비환불액'] = x.r.rm||0;
        obj['초3공제_수강료'] = x.split.cho3T; obj['초3공제_교재비'] = x.split.cho3B; if (is3D) obj['초3공제_재료비'] = x.split.cho3M;
        obj['자유공제_수강료'] = x.split.freeT; obj['자유공제_교재비'] = x.split.freeB; if (is3D) obj['자유공제_재료비'] = x.split.freeM;
        obj['자부담_수강료'] = x.split.selfT; obj['자부담_교재비'] = x.split.selfB; if (is3D) obj['자부담_재료비'] = x.split.selfM;
        obj['총환불액'] = (x.r.rt||0)+(x.r.rb||0)+(x.r.rm||0);
        return obj;
    });
    sheets.push({
        name: `전체(${suffix})`,
        title: '방과후학교 환불 이력서',
        sub,
        columns: [
            ...baseCols,
            ...moneyCols(k => `${k}환불액`, '환불액', 'self'),
            ...moneyCols(k => `초3공제_${k}`, '초3 공제분', 'cho3'),
            ...moneyCols(k => `자유공제_${k}`, '자유 공제분', 'free'),
            ...moneyCols(k => `자부담_${k}`, '자부담분', 'base'),
            { key: '총환불액', label: '총 환불액', type: 'num', width: 12 },
        ],
        rows: allRows,
        total: { label: '합계' },
        freezeCols: 5, autoFilter: true,
        notes: [
            '· 머리행의 거름 단추로 발행 회차·처리·강좌별로 골라 볼 수 있습니다(예: 발행 회차 = 2회). 합계 행은 고른 줄만 더합니다.',
            '· 환불액 = 초3 공제분 + 자유 공제분 + 자부담분 (항목마다)',
            '· 예산별 내역은 옆 시트(초3지원권 · 자유수강권 · 수익자부담)에 나눠 담았습니다.',
            // 💡 [2026-12-01] 상계 학생은 환불 한 건이 다른 강좌 금액도 바꾸므로, 환불을 나눠 처리하며 중간에
            //    서류를 냈다면 건별 3분할이 그 서류와 어긋날 수 있다(2026-11-30 실제 사례). 돈의 흐름은 정정 서류로.
            ...(rounds.length > 1 ? ['· 발행 회차: ' + rounds.map((t, i) => `${i + 1}회 = ${t}`).join(', ') + '. 같은 학생이 여러 번에 나눠 환불했으면 회차로 구분됩니다.'] : []),
            // 💡 [2026-12-01] 상계 학생은 환불 한 건이 같은 분기의 다른 강좌 금액도 바꾸므로, 3분할을 처리한 순서로 낸다
            //    (헌법 제6조 3의3, 2026-11-30 실제 사례: 나중 환불 강좌가 자부담으로만 찍혀 과다 반환 위험).
            ...(allRows.some(r => String(r['처리']).startsWith('상계'))
                ? ['· "처리"가 상계인 줄은 처리한 순서대로 나눕니다: 이미 발행한 환불은 그때 낸 3분할 그대로, 새 환불은 지난 발행 때 그 강좌가 받던 지원금·자부담 기준입니다(상계로 옮겨 온 지원금은 그 강좌를 환불할 때 지원금으로 돌아갑니다).']
                : []),
            ...(allRows.some(r => r['처리'] === '상계(확인 필요)')
                ? ['· ⚠ "상계(확인 필요)" 줄은 지난 발행 뒤 같은 강좌에 조정 등 다른 변경이 섞여 처리 순서로 나누지 못했습니다. 이 학생의 실제 반환액은 행정실과 학생별로 확인하세요(같은 학생 다른 강좌의 낼 돈 변화는 수강 변동 명단에 실립니다).']
                : []),
        ],
    });

    // 2~4. 예산별 분리 시트: 해당 예산에서 실제로 환불이 나간 건만 모아 별도 탭으로 제공
    const budgetSheets = [
        { name: '초3지원권', key: '초3', tone: 'cho3', title: '초3 지원금 환불 내역', getT: s => s.cho3T, getB: s => s.cho3B, getM: s => s.cho3M },
        { name: '자유수강권', key: '자유', tone: 'free', title: '자유수강권 환불 내역', getT: s => s.freeT, getB: s => s.freeB, getM: s => s.freeM },
        { name: '수익자부담', key: '자부담', tone: 'base', title: '수익자부담금 환불 내역', getT: s => s.selfT, getB: s => s.selfB, getM: s => s.selfM },
    ];
    budgetSheets.forEach(bs => {
        const filtered = items.filter(x => bs.getT(x.split) > 0 || bs.getB(x.split) > 0 || (is3D && bs.getM(x.split) > 0));
        const rows = filtered.map((x, idx) => {
            const obj = baseInfo(x, idx);
            obj[`${bs.key}_수강료`] = bs.getT(x.split);
            obj[`${bs.key}_교재비`] = bs.getB(x.split);
            if (is3D) obj[`${bs.key}_재료비`] = bs.getM(x.split);
            obj[`${bs.key}_합계`] = bs.getT(x.split) + bs.getB(x.split) + (is3D ? bs.getM(x.split) : 0);
            return obj;
        });
        sheets.push({
            name: `${bs.name}(${suffix})`,
            title: `방과후학교 ${bs.title}`,
            sub,
            columns: [
                ...baseCols,
                ...moneyCols(k => `${bs.key}_${k}`, `${bs.key === '자부담' ? '자부담분' : bs.key + ' 공제분'}`, bs.tone),
                { key: `${bs.key}_합계`, label: '합계', group: `${bs.key === '자부담' ? '자부담분' : bs.key + ' 공제분'}`, type: 'num', tone: bs.tone, width: 12 },
            ],
            rows,
            total: { label: '합계' },
            freezeCols: 5, autoFilter: true,
            emptyText: `${bs.name} 예산에서 나간 환불 내역이 없습니다.`,
        });
    });

    return sheets;
};

// [확인용] 환불 이력서만 받기 — 발행 기록을 남기지 않는다. 제출은 5스텝 발행 버튼(app-issue.js issueEnroll·issueRefund·issueInvoice)으로 한다.
window.exRef = function() {
    const q = window.gQ;
    const sheets = window.refundSheets(q);
    if (!sheets) return window.showAlert('추출할 환불 내역이 없습니다.');
    return window.XL.download({ sheets }, window.issueFileName ? window.issueFileName('REFUND', q) : `방과후_환불이력서_${q}분기.xlsx`);
};

// 💡 [2026-11-27] 학생 연락처·귀가방법 조회. 2스텝 수강생 명단과 함께 저장된 값(e.phone / e.goHome)만 쓴다.
//    (예전에는 스마트 출석부에 '연락처 마스터'를 따로 올렸지만 저장되지 않아 새로고침하면 사라져서 없앴다.)
//    칸마다 따로 고른다: preferQ 분기 등록의 값 먼저, 없으면 최근 분기 등록의 값.
window.studentContact = function(g, b, n, name, preferQ) {
    const nm = String(name || '').replace(/\s+/g, '');
    const mine = (window.E || []).filter(e => e.g == g && e.b == b && e.n == n && String(e.name || '').replace(/\s+/g, '') === nm)
        .sort((x, y) => ((y.q === preferQ) - (x.q === preferQ)) || (y.q - x.q));
    const pick = k => { const e = mine.find(x => x[k]); return e ? String(e[k]) : ''; };
    return { phone: window.normPhone(pick('phone')), goHome: pick('goHome') };   // 예전에 앞자리 0이 지워진 채 저장된 값도 바르게
};
window.hasAnyContact = () => (window.E || []).some(e => e.phone || e.goHome);

// 💡 [2026-12-01] 귀가방법은 강좌마다 다를 수 있다(수업 요일·시간이 달라 하원 방법이 다르다 — 사용자 결정).
//    그래서 학생 단위(studentContact)가 아니라 수강 등록(e) 단위로 찾는다.
//    ① 이 분기 이 강좌의 값 → ② 같은 강좌의 다른 분기 값(가까운 이전 분기 먼저) → ③ 빈칸.
//    다른 강좌의 값은 빌려 오지 않는다 — 틀린 귀가방법(다른 차량 등)보다 빈칸이 안전하다.
const ghName = s => String(s || '').replace(/\s+/g, '');
window.otherQuarterGoHome = function(e) {
    if (!e) return null;
    const nm = ghName(e.name);
    const c = (window.E || []).filter(x => x !== e && x.q !== e.q && x.course === e.course && x.goHome && x.g == e.g && x.b == e.b && x.n == e.n && ghName(x.name) === nm)
        .sort((x, y) => ((y.q < e.q) - (x.q < e.q)) || (x.q < e.q ? y.q - x.q : x.q - y.q));
    return c.length ? { v: String(c[0].goHome), q: c[0].q } : null;
};
window.enrollGoHome = function(e) {
    if (!e) return '';
    if (e.goHome) return String(e.goHome);
    const o = window.otherQuarterGoHome(e);
    return o ? o.v : '';
};

// 스마트 출석부 화면의 '연락처·귀가방법' 상태 뱃지: 지금 분기 수강생 중 몇 명이 값을 가졌는지
window.renderAttContactStatus = function() {
    const el = window.$ ? window.$('attContactStatus') : null;
    if (!el) return;
    const q = window.gQ;
    const ids = new Map();
    const enr = (window.E || []).filter(e => e.q === q && e.course !== '미배정(누락)');
    enr.forEach(e => { const id = window.uid(e.g, e.b, e.n, e.name); if (!ids.has(id)) ids.set(id, e); });
    const hasPh = [...ids.values()].filter(e => window.studentContact(e.g, e.b, e.n, e.name, q).phone).length;
    // 귀가방법은 강좌별: 출석부에 빈칸으로 나갈 수강을 강좌마다 센다
    const miss = {};
    enr.forEach(e => { if (!window.enrollGoHome(e)) miss[e.course] = (miss[e.course] || 0) + 1; });
    const nMiss = Object.values(miss).reduce((a, b) => a + b, 0);
    el.textContent = ids.size ? `${q}분기 연락처 ${hasPh}/${ids.size}명 · 귀가방법 빈 수강 ${nMiss}건` : `${q}분기 수강생 없음`;
    el.title = nMiss ? '귀가방법이 없는 수강(출석부에 빈칸): ' + Object.entries(miss).sort((a, b) => a[0].localeCompare(b[0])).map(([c, n]) => `${c} ${n}명`).join(', ') + ' — 2스텝 [명단 확인·연락처 수정]에서 강좌별로 채울 수 있습니다.' : '';
    el.className = 'badge ms-1 ' + (!ids.size ? 'bg-light text-secondary border' : nMiss ? 'bg-warning text-dark' : 'bg-success');
};
let currentTemplateBuffer = null;
let foundCustomTags = [];
let foundSystemTags = [];
let anchorRowIdx = -1;

// 💡 [개선] 인쇄 설정(printerSettings) 및 MS365(OneDrive/SharePoint) 공동편집 확장 메타데이터 등
// ExcelJS가 못 읽는 부수 데이터를 업로드 시 자동 제거한다.
// 실제 서식(태그, 병합, 폰트, 색상 등)은 전혀 건드리지 않고, 문제가 되는 바이너리/확장 블록만 정리한다.
window.sanitizeXlsxBuffer = async function(buffer) {
    if (typeof JSZip === 'undefined') return buffer; // JSZip 미탑재 환경이면 원본 그대로 시도
    try {
        const zip = await JSZip.loadAsync(buffer);
        let touched = false;

        // 1. 인쇄 설정(printerSettings) 바이너리 및 그 참조 제거
        const printerFiles = Object.keys(zip.files).filter(name => /^xl\/printerSettings\//.test(name));
        if (printerFiles.length > 0) {
            touched = true;
            printerFiles.forEach(name => zip.remove(name));

            // 각 시트의 rels에서 printerSettings 관계를 제거하고, 대응하는 워크시트 xml의 r:id 참조도 함께 정리
            const relsFiles = Object.keys(zip.files).filter(name => /^xl\/worksheets\/_rels\/.*\.rels$/.test(name));
            for (const relPath of relsFiles) {
                let xml = await zip.file(relPath).async('string');
                const removedIds = [];
                xml = xml.replace(/<Relationship[^>]*Type="[^"]*\/printerSettings"[^>]*\/>/g, (m) => {
                    const idMatch = m.match(/Id="([^"]+)"/);
                    if (idMatch) removedIds.push(idMatch[1]);
                    return '';
                });
                if (removedIds.length > 0) {
                    zip.file(relPath, xml);
                    const sheetPath = relPath.replace('_rels/', '').replace('.rels', '');
                    const sheetFile = zip.file(sheetPath);
                    if (sheetFile) {
                        let sheetXml = await sheetFile.async('string');
                        removedIds.forEach(id => {
                            sheetXml = sheetXml.replace(new RegExp(`\\s+r:id="${id}"`, 'g'), '');
                        });
                        zip.file(sheetPath, sheetXml);
                    }
                }
            }
        }

        // 2. 💡 [신규] MS365 OneDrive/SharePoint 공동편집 시 자동으로 붙는 확장 메타데이터 제거
        // (mc:AlternateContent 호환성 블록, extLst 확장 정보, xr:revisionPtr 리비전 추적)
        // 태그·병합·서식과는 무관한 부가 정보이며, 구버전 파서가 이 블록에서 실패하는 사례가 많아 제거한다.
        const xmlTargets = Object.keys(zip.files).filter(name =>
            name === 'xl/workbook.xml' ||
            /^xl\/worksheets\/sheet\d+\.xml$/.test(name) ||
            name === 'xl/styles.xml'
        );
        for (const path of xmlTargets) {
            const f = zip.file(path);
            if (!f) continue;
            let xml = await f.async('string');
            const before = xml;
            xml = xml.replace(/<mc:AlternateContent[^>]*>[\s\S]*?<\/mc:AlternateContent>/g, '');
            xml = xml.replace(/<extLst>[\s\S]*?<\/extLst>/g, '');
            xml = xml.replace(/<xr:revisionPtr[^>]*\/>/g, '');
            if (xml !== before) {
                touched = true;
                zip.file(path, xml);
            }
        }

        if (!touched) return buffer; // 정리할 게 없으면 원본 그대로 반환 (불필요한 재압축 방지)
        return await zip.generateAsync({ type: 'arraybuffer' });
    } catch (e) {
        console.warn('양식 파일 정리 중 오류, 원본으로 계속 진행합니다:', e);
        return buffer; // 정리 실패 시에도 기존 동작(원본 그대로 시도)으로 안전하게 폴백
    }
};

window.parseTemplatePreview = async function(input) {
    const file = input.files[0];
    if (!file) return;

    // 💡 [개선] 성공 여부와 무관하게 파일 선택 즉시 대시보드 영역을 고정 노출
    const dashArea = document.getElementById('att-dashboard-area');
    // 양식을 올렸으면 첫 화면의 태그 가이드는 접는다(위 [태그 사용 가이드] 버튼으로 다시 펼침)
    const guide = document.getElementById('attGuideInline');
    if (guide && window.bootstrap) window.bootstrap.Collapse.getOrCreateInstance(guide, { toggle: false }).hide();
    const mapContainer = document.getElementById('mapping-preview-container');
    const customContainer = document.getElementById('custom-fields-container');
    dashArea.classList.remove('d-none');
    mapContainer.innerHTML = `<div class="text-muted small py-3">📄 <b>${window.escHtml(file.name)}</b> 파일을 분석하는 중입니다...</div>`;
    customContainer.innerHTML = '';

    try {
        const rawBuffer = await file.arrayBuffer();
        currentTemplateBuffer = await window.sanitizeXlsxBuffer(rawBuffer);
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(currentTemplateBuffer);
        // 💡 [버그 픽스] getWorksheet(1)은 "첫 번째 시트"가 아니라 "내부 sheetId가 1인 시트"를
        // 찾는다. 시트를 여러 개 만들었다가 일부를 지우고 하나만 남긴 파일은 남은 시트의
        // sheetId가 1이 아닌 경우가 흔해(예: 10개 중 9개 삭제 → sheetId=10만 남음), 그럴 때
        // getWorksheet(1)이 undefined를 반환해 "워크시트를 찾을 수 없습니다" 오류로 이어졌다.
        // 항상 첫 번째 위치의 시트를 원한다면 위치 기반 인덱스인 worksheets[0]을 써야 한다.
        const worksheet = workbook.worksheets[0];
        if (!worksheet) throw new Error('워크시트를 찾을 수 없습니다. (빈 파일이거나 시트가 모두 삭제된 파일일 수 있습니다)');

        foundCustomTags = [];
        foundSystemTags = [];
        anchorRowIdx = -1;

        const customRegex = /\[\[(.*?)\]\]/g;
        const systemRegex = /\[(.*?)\]/g;

        worksheet.eachRow((row, rowIdx) => {
            row.eachCell((cell) => {
                if (typeof cell.value === 'string') {
                    const val = cell.value;
                    
                    let matchC;
                    while ((matchC = customRegex.exec(val)) !== null) {
                        if (!foundCustomTags.includes(matchC[1])) foundCustomTags.push(matchC[1]);
                    }
                    
                    const cleanValForSystem = val.replace(/\[\[.*?\]\]/g, '');
                    
                    let matchS;
                    while ((matchS = systemRegex.exec(cleanValForSystem)) !== null) {
                        if (!foundSystemTags.includes(matchS[1])) foundSystemTags.push(matchS[1]);
                        
                        // 💡 귀가방법 앵커 추가
                        if (['학적', '이름', '연락처', '귀가방법', '학년', '반', '번호'].includes(matchS[1])) {
                            anchorRowIdx = rowIdx;
                        }
                    }
                }
            });
        });

        renderAttendanceDashboard();

        if (foundSystemTags.length === 0 && foundCustomTags.length === 0) {
            mapContainer.innerHTML = `
                <div class="alert alert-warning mb-0">
                    <div class="fw-bold mb-1">🟡 파일은 열렸지만 태그를 하나도 찾지 못했습니다.</div>
                    <div class="small text-muted">
                        · 태그가 <code>[학년]</code>, <code>[이름]</code> 처럼 반각(ASCII) 대괄호로 입력돼 있는지 확인해주세요. (한글 입력기에서 전각 대괄호 「」가 자동 변환되는 경우가 있습니다)<br>
                        · 태그 셀에 글자 색/굵기 등 서식이 부분적으로 섞여 있으면 태그가 인식되지 않을 수 있습니다. 태그 텍스트 전체를 같은 서식으로 통일해보세요.
                    </div>
                </div>`;
        }
    } catch (err) {
        currentTemplateBuffer = null;
        console.error('출석부 양식 인식 오류:', err);
        mapContainer.innerHTML = `
            <div class="alert alert-danger mb-0">
                <div class="fw-bold mb-1">❌ 이 파일을 인식하지 못했습니다.</div>
                <div class="small mb-2">오류 내용: ${err && err.message ? err.message : '알 수 없는 오류'}</div>
                <div class="small text-muted">
                    · PC에 새로 저장한 사본을 만들어 업로드해보세요. (OneDrive/SharePoint와 동기화된 폴더에서 저장된 파일은 공동편집 확장 정보가 자동으로 포함되는데, 시스템이 자동으로 정리하지만 드물게 남는 경우가 있습니다)<br>
                    · 이미지, 매크로(.xlsm), 데이터 유효성 검사, 시트 보호 등 특수 기능이 포함된 파일은 인식이 안 될 수 있습니다. 서식만 남기고 이런 기능을 제거한 뒤 다시 시도해주세요.<br>
                    · 그래도 안 되면 태그만 있는 새 파일에 서식을 하나씩 옮겨가며 원인이 되는 부분을 좁혀보시는 것도 방법입니다.
                </div>
            </div>`;
        customContainer.innerHTML = '<div class="col-12 text-muted small">파일 인식에 실패하여 사용자 정의 태그를 표시할 수 없습니다.</div>';
    }
};

function renderAttendanceDashboard() {
    document.getElementById('att-dashboard-area').classList.remove('d-none');
    
    const customContainer = document.getElementById('custom-fields-container');
    customContainer.innerHTML = '';
    
    if (foundCustomTags.length === 0) {
        customContainer.innerHTML = '<div class="col-12 text-muted small">발견된 [[ ]] 태그가 없습니다.</div>';
    } else {
        foundCustomTags.forEach(tag => {
            const cachedValue = localStorage.getItem('att_custom_' + tag) || '';
            customContainer.innerHTML += `
                <div class="col-md-4">
                    <label class="form-label small fw-bold mb-1 text-primary">[[${tag}]]</label>
                    <input type="text" class="form-control form-control-sm custom-tag-input" data-tag="${tag}" value="${cachedValue}" placeholder="출력 시 반영됩니다">
                </div>
            `;
        });
    }

    const mapContainer = document.getElementById('mapping-preview-container');
    let mapHtml = `<div class="mb-2 text-primary fw-bold">📍 인식된 명단 시작점: ${anchorRowIdx > -1 ? anchorRowIdx + '번째 줄' : '<span class="text-danger">명단 태그([학적], [이름]) 없음</span>'}</div>`;
    mapHtml += `<table class="table table-sm table-bordered mb-0 text-center align-middle"><thead class="table-light"><tr><th>양식 엑셀 태그</th><th>매핑 및 연동 상태</th></tr></thead><tbody>`;
    
    // 💡 귀가방법 추가
    const supportedTags = ['분기', '강좌명', '학적', '이름', '학년', '반', '번호', '연락처', '귀가방법'];

    foundSystemTags.forEach(tag => {
        let status = '';
        if (supportedTags.includes(tag)) {
            if (tag === '연락처' || tag === '귀가방법') {
                status = window.hasAnyContact()
                    ? `<span class="text-success fw-bold">수강생 명단에 저장된 ${tag} 연동 🟢</span>`
                    : '<span class="text-warning text-dark fw-bold">정보 없음 (2스텝 수강생 명단에 미등록 — 빈칸으로 출력) 🟡</span>';
            } else {
                status = '<span class="text-success fw-bold">시스템 연동 준비완료 🟢</span>';
            }
        } else {
            status = '<span class="text-danger fw-bold">지원하지 않는 태그 (출력 불가) 🔴</span>';
        }
        mapHtml += `<tr><td class="fw-bold text-dark">[${tag}]</td><td>${status}</td></tr>`;
    });

    foundCustomTags.forEach(tag => {
        let status = '<span class="text-primary fw-bold">신규태그 연동 준비완료 🔵</span>';
        mapHtml += `<tr><td class="fw-bold text-primary">[[${tag}]]</td><td>${status}</td></tr>`;
    });
    
    if (foundSystemTags.length === 0 && foundCustomTags.length === 0) {
         mapHtml += `<tr><td colspan="2" class="text-muted small py-3">인식된 태그가 없습니다.</td></tr>`;
    }

    mapHtml += `</tbody></table>`;
    mapContainer.innerHTML = mapHtml;
}

window.generateAllAttendanceBooks = async function() {
    if (!currentTemplateBuffer) return window.showAlert('양식 파일을 먼저 업로드해주세요.');

    const customInputs = document.querySelectorAll('.custom-tag-input');
    const customValues = {};
    customInputs.forEach(input => {
        const tag = input.getAttribute('data-tag');
        const val = input.value;
        customValues[tag] = val;
        localStorage.setItem('att_custom_' + tag, val); 
    });

    const activeCourses = [...new Set(window.Hs.filter(h => h.q === window.gQ).map(h => h.c))];
    if (activeCourses.length === 0) return window.showAlert('현재 분기에 수강생이 없습니다.');

    if(!(await window.showConfirm(`총 ${activeCourses.length}개 강좌의 출석부를 1개의 파일로 통합 생성합니다.\n(각 강좌는 별도의 시트로 분리됩니다)`))) return;

    // 💡 [버그 픽스] 이 함수 전체를 try/catch로 감싼다. 예전에는 병합·서식 복사·쓰기 중
    // 어디서든 예외가 나면 아무 안내 없이 "조용히 실패"해서(다운로드도 안 뜨고 에러창도 안 뜸),
    // 사용자 입장에서는 그냥 "출력이 안 되는" 것처럼 보였다. 이제는 실패 시 실제 오류 내용을
    // 알림으로 보여주고 콘솔에도 남겨서 원인을 바로 알 수 있게 한다.
    try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(currentTemplateBuffer);
    
    // 💡 [버그 픽스] parseTemplatePreview와 동일한 이유로 getWorksheet(1) 대신 위치 기반의
    // worksheets[0]을 사용한다 (sheetId가 1이 아닌 채로 하나만 남은 파일 대응).
    const templateSheet = workbook.worksheets[0];
    if (!templateSheet) { window.showAlert('❌ 양식 파일에서 워크시트를 찾을 수 없습니다. 업로드를 다시 시도해주세요.'); return; }
    templateSheet.name = "TEMPLATE_ORIGINAL_TEMP";

    // 💡 [버그 픽스] cell.value / cell.value.result가 예상과 다른 형태(예: null이 들어있는
    // 객체)일 때 .toString() 호출 자체가 예외를 던지지 않도록, 셀 텍스트 추출을 항상 안전하게
    // 처리하는 공용 헬퍼로 뽑아낸다. 어떤 값이 와도 절대 throw하지 않고 빈 문자열로 폴백한다.
    const safeCellText = (cell) => {
        try {
            if (cell.text != null) return String(cell.text);
            const v = cell.value;
            if (v != null && typeof v === 'object' && v.result != null) return String(v.result);
            if (v != null) return String(v);
            return '';
        } catch (e) {
            return '';
        }
    };

    // 💡 [정원 초과 보호] 양식에 확보된 명단 줄 수(정원)를 미리 계산
    let templateCapacity = Infinity;
    if (anchorRowIdx > -1) {
        let capBottomIdx = -1;
        for (let r = anchorRowIdx + 1; r <= templateSheet.rowCount; r++) {
            let hasWord = false;
            templateSheet.getRow(r).eachCell((cell) => {
                const cellText = safeCellText(cell).trim();
                if (cellText !== '' && !/^[\d\s\.,\-]+$/.test(cellText)) hasWord = true;
            });
            if (hasWord) { capBottomIdx = r; break; }
        }
        if (capBottomIdx === -1) capBottomIdx = templateSheet.rowCount + 1;
        templateCapacity = capBottomIdx - anchorRowIdx;
    }

    // 💡 정원을 초과하는 강좌가 있으면 미리 경고만 하고 생성은 계속 진행
    const overflowInfo = activeCourses
        .map(c => ({ c, cnt: window.Hs.filter(h => h.q === window.gQ && h.c === c).length }))
        .filter(x => x.cnt > templateCapacity);

    if (overflowInfo.length > 0) {
        const listStr = overflowInfo.map(x => `- ${x.c} (${x.cnt}명)`).join('\n');
        window.showAlert(`⚠️ 아래 강좌는 양식의 명단 정원(${templateCapacity}명)을 초과합니다:\n${listStr}\n\n정원을 넘는 인원은 해당 강좌 시트에 포함되지 않습니다. 초과 인원은 양식의 명단 줄을 늘리거나 반을 나누어 별도로 생성해 주세요.\n(나머지 강좌 및 정원 이내 인원은 정상적으로 생성됩니다)`);
    }

    // 💡 [버그 픽스] 병합된 범위의 "슬레이브" 칸(좌상단 대표 칸이 아닌 나머지 칸) 주소를
    // 미리 계산해둔다. 슬레이브 칸을 읽으면 ExcelJS는 대표 칸의 값을 그대로 돌려주기 때문에,
    // 아래 복사 루프에서 그 값을 그대로 새 시트에 옮기면 같은 텍스트가 병합 범위 안의 여러 칸에
    // 중복으로 들어간 채로 병합을 시도하게 되고, 이 상태로 mergeCells()를 호출하면 ExcelJS
    // 내부에서 예외가 발생할 수 있다("Cannot read properties of null (reading 'toString')" 등).
    // 그래서 복사 단계에서부터 슬레이브 칸에는 아예 값을 쓰지 않는 방식으로 근본적으로 막는다.
    const colToNum = (s) => { let n = 0; for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64); return n; };
    const mergeSlaveCells = new Set();
    (templateSheet.model.merges || []).forEach(merge => {
        const m = String(merge).match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        if (!m) return;
        const c1 = colToNum(m[1]), r1 = Number(m[2]), c2 = colToNum(m[3]), r2 = Number(m[4]);
        for (let r = r1; r <= r2; r++) {
            for (let c = c1; c <= c2; c++) {
                if (r === r1 && c === c1) continue; // 좌상단(대표) 칸은 슬레이브가 아니므로 제외
                mergeSlaveCells.add(`${r},${c}`);
            }
        }
    });

    for (const courseName of activeCourses) {
        let safeSheetName = courseName.replace(/[\[\]*?:\/\\]/g, '').substring(0, 31);
        let sheetName = safeSheetName;
        let counter = 1;
        while(workbook.getWorksheet(sheetName)) {
            sheetName = `${safeSheetName.substring(0, 28)}_${counter}`;
            counter++;
        }

        const newSheet = workbook.addWorksheet(sheetName);
        newSheet.properties = templateSheet.properties;
        newSheet.pageSetup = templateSheet.pageSetup;

        templateSheet.columns.forEach((col, idx) => {
            newSheet.getColumn(idx + 1).width = col.width;
            newSheet.getColumn(idx + 1).style = col.style;
        });

        templateSheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
            const newRow = newSheet.getRow(rowNumber);
            newRow.height = row.height;
            row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
                const newCell = newRow.getCell(colNumber);
                if (!mergeSlaveCells.has(`${rowNumber},${colNumber}`)) {
                    newCell.value = cell.value;
                }
                newCell.style = cell.style;
            });
        });

        // 💡 병합 범위 하나가 실패해도 전체 생성이 중단되지 않도록 범위별로 개별
        // try/catch를 적용한다(문제가 되는 범위만 건너뛰고 나머지는 계속 진행).
        const merges = templateSheet.model.merges || [];
        merges.forEach(merge => {
            try {
                newSheet.mergeCells(merge);
            } catch (mergeErr) {
                console.warn(`병합 범위 [${merge}] 적용 중 오류가 발생해 이 범위는 건너뜁니다:`, mergeErr);
            }
        });

        // 💡 [버그 픽스] window.Hs는 등록된 순서(엑셀 업로드/개별 등록 순서 등)를 그대로
        // 따르기 때문에, 정렬 없이 그대로 쓰면 출석부 명단이 학번과 무관하게 뒤죽박죽으로
        // 나온다. 학년→반→번호 순으로 정렬해서 항상 학번순으로 명단이 채워지도록 한다.
        // (정원 초과 보호 슬라이스도 정렬 이후에 적용되므로, 초과분은 학번이 가장 뒤인
        // 학생들부터 잘려나가 결과가 일관되게 예측 가능하다.)
        const students = window.Hs.filter(h => h.q === window.gQ && h.c === courseName)
            .sort((a, b) => (a.e.g - b.e.g) || (a.e.b - b.e.b) || (a.e.n - b.e.n))
            .slice(0, templateCapacity);

        newSheet.eachRow((row) => {
            row.eachCell((cell) => {
                if (typeof cell.value === 'string') {
                    let val = cell.value;
                    
                    Object.keys(customValues).forEach(tag => {
                        val = val.split(`[[${tag}]]`).join(customValues[tag]);
                    });
                    val = val.split('[분기]').join(String(window.gQ));
                    val = val.split('[강좌명]').join(courseName);
                    
                    cell.value = val;
                }
            });
        });

        if (anchorRowIdx > -1 && students.length > 0) {
            const anchorRow = newSheet.getRow(anchorRowIdx);
            const colMap = {};
            
            // 💡 귀가방법 태그 스캔 정규식 반영
            anchorRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
                if (typeof cell.value === 'string') {
                    const val = cell.value;
                    if (val.match(/\[(학적|이름|학년|반|번호|연락처|귀가방법)\]/)) { 
                        colMap[colNumber] = val; 
                        cell.value = ''; 
                    }
                }
            });

            let bottomSectionIdx = -1;
            for (let r = anchorRowIdx + 1; r <= newSheet.rowCount; r++) {
                let hasWord = false;
                newSheet.getRow(r).eachCell((cell) => {
                    const cellText = safeCellText(cell).trim();
                    if (cellText !== '' && !/^[\d\s\.,\-]+$/.test(cellText)) {
                        hasWord = true;
                    }
                });
                
                if (hasWord) {
                    bottomSectionIdx = r;
                    break;
                }
            }
            if (bottomSectionIdx === -1) bottomSectionIdx = newSheet.rowCount + 1;

            students.forEach((student, idx) => {
                let currentRow = newSheet.getRow(anchorRowIdx + idx);
                
                // 💡 마스터 → 수강생 명단에 저장된 값 순서로 (window.studentContact)
                const masterInfo = window.studentContact(student.e.g, student.e.b, student.e.n, student.nm, student.e.q);

                Object.keys(colMap).forEach(colNumber => {
                    let textTemplate = colMap[colNumber];
                    
                    let newVal = textTemplate
                        .split('[학적]').join(student.dp)
                        .split('[이름]').join(student.nm)
                        .split('[학년]').join(String(student.e.g || ''))
                        .split('[반]').join(String(student.e.b || ''))
                        .split('[번호]').join(String(student.e.n || ''))
                        .split('[연락처]').join(masterInfo.phone)
                        .split('[귀가방법]').join(window.enrollGoHome(student.e)); // 💡 귀가방법은 그 강좌의 값(강좌별, 2026-12-01)
                        
                    currentRow.getCell(Number(colNumber)).value = newVal;
                });
            });

            const deleteStartRow = anchorRowIdx + students.length;
            const deleteCount = bottomSectionIdx - deleteStartRow;
            
            if (deleteCount > 0) {
                for (let r = deleteStartRow; r < bottomSectionIdx; r++) {
                    newSheet.getRow(r).hidden = true;
                }
            }
        }

        newSheet.eachRow((row) => {
            row.eachCell((cell) => {
                if (typeof cell.value === 'string') {
                    cell.value = cell.value.replace(/\[\[.*?\]\]/g, '').replace(/\[.*?\]/g, '').trim();
                }
            });
        });
    }

    workbook.removeWorksheet(templateSheet.id);

    const outBuffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([outBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    window.saveAs(blob, `[${window.gQ}분기] 방과후_출석부_통합본.xlsx`);
    
    window.showAlert('🎉 모든 강좌가 포함된 통합 출석부 파일 생성이 완료되었습니다!');
    } catch (err) {
        console.error('출석부 생성 오류:', err);
        window.showAlert(`❌ 출석부 생성 중 오류가 발생했습니다.\n\n오류 내용: ${err && err.message ? err.message : '알 수 없는 오류'}\n\n양식 파일의 병합된 셀이나 특수 서식이 원인일 수 있습니다. 문제가 계속되면 태그와 표 구조만 남긴 단순한 양식으로 먼저 시도해 원인 범위를 좁혀보세요.`);
    }
};

/* --------------------------------------------------------------------------
   [2026-12-15] 6스텝 '교육청 제출' — 자유수강권 정산·지원금 신청 / 학생별 지원 내역 관리
   교육청이 학교마다 보내는 서식(두 학교 첨부가 같은 모양)에 옮겨 적을 숫자를 시스템 결과로 채운다.
   서식 원본은 교육청 파일이므로 이 파일은 '옮겨 붙일 값'이다 — 학생별 시트는 교육청 서식과 열 순서를 같게 두어
   줄을 통째로 복사해 붙일 수 있게 했다(연번·학년·반·번호·이름·계층 7칸·총지원대상·사용금액·잔액·분기별 4칸).
   · 계층: 3스텝 명단에서 고른 값(f.layer, 없으면 육아기 사유 학생은 육아기)의 칸에 1. 고르지 않은 학생은 빈칸.
     (처음엔 민감 정보라 시스템에 두지 않기로 했다가, 실무자 의견으로 3스텝에 선택값으로 두게 됐다 — 2026-12-15)
   · 분기 '지원금 신청(최종 사용액)' = 엔진이 그 분기에 그 지원금으로 차감한 최종 금액(환불 반영 뒤, 3스텝 사용액과 같은 식).
     '환불액' = 그 분기 환불 건의 지원금 몫(환불 명단과 같은 getRefundBudgetSplit), '사용액' = 최종 + 환불액.
   · 계산은 하지 않는다. 퍼즈 B10이 '학생별 시트 합 = 엔진 Hs 합'과 '정산 시트 집행액 = 학생별 시트 앞 분기 합'을 본다.
   -------------------------------------------------------------------------- */
window.QTR_MONTHS = { 1: '3~5월', 2: '6~8월', 3: '9~11월', 4: '12~2월' };
window.supportLedgerData = function() {
    const kinds = { f: ['tf', 'bf', 'mf', 'freeT', 'freeB', 'freeM'], c: ['tc', 'bc', 'mc', 'cho3T', 'cho3B', 'cho3M'] };
    const out = {};   // id → { f: {1..4: {fin, ref, notes[]}}, c: {...} }
    const slot = (id, k, q) => { const s = out[id] || (out[id] = { f: {}, c: {} }); return s[k][q] || (s[k][q] = { fin: 0, ref: 0, notes: [] }); };
    (window.Hs || []).forEach(h => {
        ['f', 'c'].forEach(k => {
            const [a, b, m, rA, rB, rM] = kinds[k];
            const fin = (h[a] || 0) + (h[b] || 0) + (h[m] || 0);
            let ref = 0;
            const notes = [];
            (h.e.refunds || []).forEach(r => {
                const sp = window.getRefundBudgetSplit(h.e, r);
                const amt = (sp[rA] || 0) + (sp[rB] || 0) + (sp[rM] || 0);
                if (amt) { ref += amt; notes.push(`환불 ${h.c} ${window.refTyName(r)}`); }
            });
            if (!fin && !ref) return;
            const s = slot(h.id, k, h.q);
            s.fin += fin; s.ref += ref; s.notes.push(...notes);
        });
    });
    return out;
};

window.supportLedgerModel = function() {
    const data = window.supportLedgerData();
    const LAYER = window.FREE_LAYERS;
    const stuCols = [
        { key: '연번', label: '연번', type: 'int', width: 6 },
        { key: '학년', label: '학년', type: 'int', width: 5 }, { key: '반', label: '반', type: 'int', width: 5 },
        { key: '번호', label: '번호', type: 'int', width: 5 }, { key: '이름', label: '이름', type: 'text', width: 9 },
    ];
    const qCols = (tone) => [1, 2, 3, 4].flatMap(q => [
        { key: `${q}_사용액`, label: '사용액', group: `${q}분기(${window.QTR_MONTHS[q]})`, type: 'num', tone, width: 10 },
        { key: `${q}_환불액`, label: '환불액', group: `${q}분기(${window.QTR_MONTHS[q]})`, type: 'num', tone, width: 9 },
        { key: `${q}_최종`, label: '지원금 신청(최종 사용액)', group: `${q}분기(${window.QTR_MONTHS[q]})`, type: 'num', tone, width: 12 },
        { key: `${q}_비고`, label: '비고', group: `${q}분기(${window.QTR_MONTHS[q]})`, type: 'text', align: 'left', width: 18 },
    ]);
    const fillQ = (obj, slots) => {
        let used = 0;
        [1, 2, 3, 4].forEach(q => {
            const s = (slots || {})[q];
            obj[`${q}_사용액`] = s ? s.fin + s.ref : null;
            obj[`${q}_환불액`] = s && s.ref ? s.ref : null;
            obj[`${q}_최종`] = s ? s.fin : null;
            obj[`${q}_비고`] = s && s.notes.length ? s.notes.join(', ') : null;
            if (s) used += s.fin;
        });
        return used;
    };
    const bySchool = (a, b) => a.g - b.g || a.b - b.b || a.n - b.n || String(a.name).localeCompare(String(b.name));

    // 자유수강권: 3스텝 자유수강권 명단(F) 전원. 전입생은 이 학교 한도(조정된 금액)로 잔액을 센다.
    const fRows = (window.F || []).slice().sort(bySchool).map((f, i) => {
        const id = window.uid(f.g, f.b, f.n, f.name);
        const cap = f.transFreeAmt !== undefined ? f.transFreeAmt : window.SysSet.freeAnnual;
        const obj = { '연번': i + 1, '학년': f.g, '반': f.b, '번호': f.n, '이름': f.name };
        const lay = window.freeLayerOf(f);
        LAYER.forEach((l, j) => { obj[`계층${j}`] = l === lay ? 1 : null; });
        obj['총지원대상'] = 1;
        const used = fillQ(obj, (data[id] || {}).f);
        obj['사용금액'] = used; obj['잔액'] = cap - used;
        const notes = [];
        if (f.transFreeAmt !== undefined) notes.push(`전입: 이 학교 한도 ${window.fmt(cap)}원`);
        if (f.reason === 'CHILDCARE_REDUCED') notes.push('육아기 근로시간 단축');
        if (notes.length) obj['1_비고'] = [notes.join(', '), obj['1_비고']].filter(Boolean).join(' / ');
        return obj;
    });
    const sheetFree = {
        name: '자유수강권 학생별',
        title: '자유수강권 학생별 지원 내역',
        sub: `3스텝 자유수강권 명단 ${fRows.length}명 · 연간 지원금 ${window.fmt(window.SysSet.freeAnnual)}원 · 단위: 원`,
        columns: [
            ...stuCols,
            ...LAYER.map((l, j) => ({ key: `계층${j}`, label: l, group: '계층(해당란에 1)', type: 'int', width: 7 })),
            { key: '총지원대상', label: '총 지원대상', type: 'num', width: 7 },
            { key: '사용금액', label: '학생별 사용금액', type: 'num', tone: 'free', width: 11 },
            { key: '잔액', label: '학생별 잔액', type: 'num', tone: 'free', width: 11 },
            ...qCols('free'),
        ],
        rows: fRows, total: { label: '합계' }, freezeCols: 5,
        emptyText: '3스텝 자유수강권 명단이 비어 있습니다.',
        notes: [
            '· 교육청 「학생별 지원 내역 관리」 서식과 열 순서가 같습니다. 학생 줄을 통째로 복사해 교육청 파일에 붙이면 됩니다. 계층은 3스텝 명단에서 고른 값입니다. 고르지 않은 학생은 비어 있으니 3스텝에서 고르거나 이 파일에 채워 주세요.',
            '· 지원금 신청(최종 사용액) = 그 분기에 자유수강권으로 낸 최종 금액(환불 반영 뒤). 환불액 = 그 분기 환불의 자유수강권 몫(환불 명단과 같은 금액). 사용액 = 최종 + 환불액.',
            '· 상계로 처리한 학생은 환불로 돌아온 지원금을 같은 분기 다른 강좌에 썼으므로, 사용액이 처음 낸 금액보다 클 수 있습니다. 최종 사용액은 언제나 정확합니다.',
            '· 잔액 = 연간 지원금(전입생은 이 학교 한도) − 학생별 사용금액. 3스텝 명단의 잔액과 같습니다. 아직 등록하지 않은 분기는 비어 있습니다.',
        ],
    };

    // 초3: 2스텝 명단에서 초3 학년인 학생(3스텝 초3 명단과 같은 대상)
    const cMap = new Map();
    (window.E || []).forEach(e => {
        if (!window.isCho3Grade(e.g)) return;
        const id = window.uid(e.g, e.b, e.n, e.name);
        if (!cMap.has(id)) cMap.set(id, { id, g: e.g, b: e.b, n: e.n, name: e.name, trans: undefined });
        if (e.transCho3Amt !== undefined) cMap.get(id).trans = e.transCho3Amt;
    });
    const cRows = [...cMap.values()].sort(bySchool).map((c, i) => {
        const cap = c.trans !== undefined ? c.trans : window.SysSet.cho3Annual;
        const obj = { '연번': i + 1, '학년': c.g, '반': c.b, '번호': c.n, '이름': c.name };
        const used = fillQ(obj, (data[c.id] || {}).c);
        obj['사용금액'] = used; obj['잔액'] = cap - used;
        if (c.trans !== undefined) obj['1_비고'] = [`전입: 이 학교 한도 ${window.fmt(cap)}원`, obj['1_비고']].filter(Boolean).join(' / ');
        return obj;
    });
    const sheetCho3 = {
        name: '초3 학생별',
        title: '초3 방과후 이용권 학생별 지원 내역',
        sub: `초3 대상 ${cRows.length}명 · 연간 지원금 ${window.fmt(window.SysSet.cho3Annual)}원 · 단위: 원`,
        columns: [
            ...stuCols,
            { key: '사용금액', label: '학생별 사용금액', type: 'num', tone: 'cho3', width: 11 },
            { key: '잔액', label: '학생별 잔액', type: 'num', tone: 'cho3', width: 11 },
            ...qCols('cho3'),
        ],
        rows: cRows, total: { label: '합계' }, freezeCols: 5,
        emptyText: '초3 대상 학생이 없습니다.',
        notes: ['· 자유수강권 시트와 같은 방식입니다. 잔액은 연간 지원금 기준이며, 상반기 한도는 따로 보여 주지 않습니다.'],
    };
    return { sheets: [sheetFree, sheetCho3] };
};

// 정산 및 지원금 신청: q분기 신청 공문 = 1~(q-1)분기 정산 + q분기 소요액. 교부액·계층별 대상자 수는 학교가 적는다.
window.freeSettleData = function(q) {
    const data = window.supportLedgerData();
    let spent = 0, need = 0;
    const users = new Set();
    Object.entries(data).forEach(([id, s]) => {
        let mine = 0;
        for (let k = 1; k < q; k++) mine += (s.f[k] || {}).fin || 0;
        if (mine > 0) users.add(id);
        spent += mine;
        need += (s.f[q] || {}).fin || 0;
    });
    // 계층별 학생 수(서식의 계층 순서). 0명인 계층은 빼고, 미입력이 있으면 맨 뒤에 둔다. 합 = roster.
    const cnt = {}; (window.F || []).forEach(f => { const l = window.freeLayerOf(f) || '계층 미입력'; cnt[l] = (cnt[l] || 0) + 1; });
    const layers = [...window.FREE_LAYERS, '계층 미입력'].filter(l => cnt[l]).map(l => ({ layer: l, n: cnt[l] }));
    return { q, spent, need, users: users.size, roster: (window.F || []).length, layers, needKnown: (window.Hs || []).some(h => h.q === q) };
};

window.freeSettleSheet = function(q) {
    const d = window.freeSettleData(q);
    const span = q > 1 ? `1~${q - 1}분기` : '';
    const months = q > 1 ? `3~${{ 2: 5, 3: 8, 4: 11 }[q]}월` : '';
    return {
        name: '정산·지원금 신청',
        title: q > 1 ? `자유수강권 ${span} 정산(${months}) 및 ${q}분기(${window.QTR_MONTHS[q]}) 지원금 신청` : '자유수강권 1분기 지원금 신청',
        sub: '교육청 「자유수강권 정산 및 지원금 신청」 서식의 학교 줄에 옮겨 적을 값 · 단위: 명, 원',
        columns: [
            { key: '항목', label: '항목', type: 'text', align: 'left', width: 34 },
            { key: '값', label: '값', type: 'num', width: 14 },
            { key: '설명', label: '어디서 나온 값인가', type: 'text', align: 'left', width: 70 },
        ],
        rows: [
            { '항목': '자유수강권 지원대상 학생 수', '값': d.roster, '설명': '3스텝 자유수강권 명단 전체.' },
            ...d.layers.map(x => ({ '항목': `  · ${x.layer}`, '값': x.n, '설명': x.layer === '계층 미입력' ? '3스텝 명단에서 계층을 고르지 않은 학생 — 교육청 서식에 옮기기 전에 채워 주세요.' : '3스텝 명단에서 고른 계층.' })),
            ...(q > 1 ? [
                { '항목': '실제 지원 학생 수', '값': d.users, '설명': `${span}에 자유수강권을 1원이라도 쓴 학생 수(환불 반영 뒤).` },
                { '항목': `${span} 신청(교부)액 (1)`, '값': null, '설명': '교육청에서 받은 금액 — 학교가 적습니다.' },
                { '항목': `${span} 집행액 (2)`, '값': d.spent, '설명': `${span} 자유수강권 최종 사용액 합계 = [자유수강권 학생별] 시트 ${span} '지원금 신청(최종 사용액)'의 합.` },
                { '항목': `${span} 집행잔액 (3) = (1) − (2)`, '값': null, '설명': '교부액을 적으면 교육청 서식이 계산합니다.' },
            ] : []),
            { '항목': `${q}분기 소요액 (4)`, '값': d.needKnown ? d.need : null, '설명': d.needKnown ? `지금 2스텝에 등록된 ${q}분기 수강으로 계산한 자유수강권 사용액. 수강 신청이 바뀌면 달라집니다.` : `${q}분기 수강생이 아직 없어 계산할 수 없습니다. 2스텝에 ${q}분기 명단을 올린 뒤 다시 받으세요.` },
            ...(q > 1 ? [{ '항목': `${q}분기 신청액 (5) = (4) − (3)`, '값': null, '설명': '교육청 서식이 계산합니다.' }] : []),
        ],
        total: null, portrait: true,
        notes: [`· 위쪽에서 고른 분기(${q}분기)를 신청할 분기로 봅니다. 예: 8월에 내는 '1~2분기 정산 및 3분기 신청'은 3분기를 고르고 받으세요.`],
    };
};

window.eduOfficeModel = function(q) {
    const led = window.supportLedgerModel();
    return { sheets: [window.freeSettleSheet(q), ...led.sheets] };
};
window.exEduOffice = function() {
    const q = window.gQ;
    return window.XL.download(window.eduOfficeModel(q), `방과후_교육청제출_자유수강권_${q}분기신청.xlsx`);
};
window.renderPreviewEduOffice = function() {
    const body = window.$('prev_eduoff'); if (!body) return;
    const q = window.gQ, d = window.freeSettleData(q);
    if (window.$('eduQLabel')) window.$('eduQLabel').textContent = q > 1 ? `1~${q - 1}분기 정산 · ${q}분기 신청` : `${q}분기 신청`;
    const row = (k, v, note) => `<tr><td class="text-start fw-bold">${k}</td><td class="text-end">${v}</td><td class="text-start small text-muted">${note}</td></tr>`;
    body.innerHTML = (q > 1 ? row('실제 지원 학생 수', `${d.users}명`, `1~${q - 1}분기에 자유수강권을 쓴 학생`) + row(`1~${q - 1}분기 집행액`, `${window.fmt(d.spent)}원`, '최종 사용액 합계(환불 반영 뒤)') : '')
        + row(`${q}분기 소요액`, d.needKnown ? `${window.fmt(d.need)}원` : '-', d.needKnown ? `지금 등록된 ${q}분기 수강 기준` : `${q}분기 수강생이 아직 없습니다`)
        + row('자유수강권 지원대상(계층별)', `${d.roster}명`, d.layers.map(x => `${x.layer} ${x.n}`).join(' · ') || '-')
        + row('학생별 지원 내역', `자유 ${(window.F || []).length}명`, '교육청 서식과 열 순서가 같은 학생별 시트(초3 시트 포함)');
};

/* --------------------------------------------------------------------------
   [2026-12-15] 6스텝 '교재·재료비 품의' — 업체에 교재·재료비를 줄 때 행정실 품의에 붙이는 표.
   부서마다 1인 교재·재료비, 재원별(초3 이용권 / 자유수강권 / 수익자) 인원과 지급액, 그리고 재원별 학생 명단.
   지급액 = 엔진이 그 학생 교재·재료비를 어느 재원으로 냈는지(bc+mc / bf+mf / finB+finM) 그대로 더한 것 —
   '단가 × 인원'이 아니다(차수 중간 등록·환불·조정이 들어간다). 업체명은 시스템에 없어 빈칸.
   인원은 한 학생을 한 재원에만 센다: 자유수강권 대상 → 자유, 아니고 초3 → 이용권, 나머지 → 수익자.
   개시 전 취소는 인원에서 빼지만, 교재비를 반환하지 않아 남은 돈은 지급액에 들어간다.
   [5스텝이 아닌 까닭] 지급 뒤 교재비가 바뀌는 일이 잦은지 실무 확인 전이다(설계_발행이력.md §17-1). 발행 기록은 남기지 않는다.
   -------------------------------------------------------------------------- */
window.materialPayData = function(q) {
    const rows = (window.Hs || []).filter(h => h.q === q).map(h => {
        const fund = h.isF ? 'f' : h.isC ? 'c' : 's';
        return {
            h, id: h.id, dept: window.invoiceDept(h.c), c: h.c, fund, cancelled: window.isEnrollCancelled(h),
            amt: { c: (h.bc || 0) + (h.mc || 0), f: (h.bf || 0) + (h.mf || 0), s: (h.finB || 0) + (h.finM || 0) },
        };
    }).filter(r => r.amt.c || r.amt.f || r.amt.s || ((window.C[r.c] || {})[q] || {}).b || ((window.C[r.c] || {})[q] || {}).m);
    return rows;
};
window.materialPayModel = function(q) {
    const rows = window.materialPayData(q);
    if (!rows.length) return null;
    const depts = [...new Set(rows.map(r => r.dept))].sort((a, b) => a.localeCompare(b));
    const unitOf = d => {
        const us = [...new Set(rows.filter(r => r.dept === d).map(r => { const cfg = (window.C[r.c] || {})[q] || {}; return (cfg.b || 0) + (cfg.m || 0); }))];
        return us.length === 1 ? us[0] : null;
    };
    const FUND = [['c', '방과후이용권(초3)', 'cho3'], ['f', '자유수강권', 'free'], ['s', '수익자', 'self']];
    const deptRows = depts.map((d, i) => {
        const L = rows.filter(r => r.dept === d);
        const obj = { '연번': i + 1, '부서명': d, '업체명': null, '1인 교재·재료비': unitOf(d) };
        FUND.forEach(([k]) => { obj[`인원_${k}`] = new Set(L.filter(r => r.fund === k && !r.cancelled).map(r => r.id)).size; });
        obj['인원_계'] = new Set(L.filter(r => !r.cancelled).map(r => r.id)).size;
        FUND.forEach(([k]) => { obj[`지급_${k}`] = L.reduce((s, r) => s + r.amt[k], 0); });
        obj['지급_계'] = FUND.reduce((s, [k]) => s + obj[`지급_${k}`], 0);
        return obj;
    });
    const sheetDept = {
        name: '교재·재료비',
        title: `방과후학교 ${q}분기 교재·재료비 품의`,
        sub: `${q}분기 · ${depts.length}개 부서 · 단위: 명, 원`,
        columns: [
            { key: '연번', label: '연번', type: 'int', width: 5 },
            { key: '부서명', label: '부서명', type: 'text', align: 'left', width: 14 },
            { key: '업체명', label: '업체명', type: 'text', width: 14 },
            { key: '1인 교재·재료비', label: '1인 교재·재료비 (분기)', type: 'num', width: 11, sum: false },
            ...FUND.map(([k, l, tone]) => ({ key: `인원_${k}`, label: l, group: '수강 인원', type: 'num', tone, width: 9 })),
            { key: '인원_계', label: '계', group: '수강 인원', type: 'num', width: 7 },
            ...FUND.map(([k, l, tone]) => ({ key: `지급_${k}`, label: l, group: '교재·재료비 지급액', type: 'num', tone, width: 12 })),
            { key: '지급_계', label: '합계', group: '교재·재료비 지급액', type: 'num', width: 12 },
        ],
        rows: deptRows, total: { label: '합계' }, freezeCols: 2,
        notes: [
            '· 지급액은 학생마다 교재·재료비를 어느 재원으로 냈는지 정산 결과를 그대로 더한 금액입니다(차수 중간 등록·환불·조정 반영). 그래서 1인 단가 × 인원과 다를 수 있습니다.',
            '· 인원은 한 학생을 한 재원에만 셉니다: 자유수강권 대상 → 자유수강권, 아니고 초3 → 방과후이용권, 나머지 → 수익자. 개시 전 취소는 인원에서 뺍니다(교재비를 반환하지 않았으면 그 돈은 지급액에 남습니다).',
            '· 1인 교재·재료비가 비어 있으면 그 부서 안의 강좌마다 교재비가 다른 경우입니다. 업체명은 시스템에 없어 비워 두었습니다.',
            '· 재원별 학생 명단은 뒤쪽 시트에 있습니다. 명단 합계 = 이 표의 재원별 지급액.',
        ],
    };
    const bySchool = (a, b) => a.h.e.g - b.h.e.g || a.h.e.b - b.h.e.b || a.h.e.n - b.h.e.n || String(a.h.nm).localeCompare(String(b.h.nm)) || a.c.localeCompare(b.c);
    const listSheet = ([k, l, tone]) => {
        const L = rows.filter(r => r.amt[k]).sort(bySchool);
        return {
            name: { c: '초3 이용권 명단', f: '자유수강권 명단', s: '수익자 명단' }[k],
            title: `${q}분기 ${l} 교재·재료비 명단`,
            sub: `${q}분기 · 학생 ${new Set(L.map(r => r.id)).size}명 · ${L.length}건 · 단위: 원`,
            columns: [
                { key: '연번', label: '연번', type: 'int', width: 5 },
                { key: '학년', label: '학년', type: 'int', width: 5 }, { key: '반', label: '반', type: 'int', width: 5 },
                { key: '번호', label: '번호', type: 'int', width: 5 }, { key: '이름', label: '이름', type: 'text', width: 9 },
                { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
                { key: '교재·재료비', label: '교재·재료비', type: 'num', tone, width: 12 },
            ],
            rows: L.map((r, i) => ({ '연번': i + 1, '학년': r.h.e.g, '반': r.h.e.b, '번호': r.h.e.n, '이름': r.h.nm, '강좌명': r.c, '교재·재료비': r.amt[k] })),
            total: { label: '합계' }, freezeCols: 5, portrait: true, autoFilter: true,
            emptyText: `${q}분기에 ${l}(으)로 낸 교재·재료비가 없습니다.`,
        };
    };
    return { sheets: [sheetDept, ...FUND.map(listSheet)] };
};
window.exMaterialPay = function() {
    const q = window.gQ, model = window.materialPayModel(q);
    if (!model) return window.showAlert(`${q}분기에 교재·재료비가 있는 수강이 없습니다.`);
    return window.XL.download(model, `방과후_교재재료비품의_${q}분기.xlsx`);
};
window.renderPreviewMaterial = function() {
    const body = window.$('prev_mat'); if (!body) return;
    const q = window.gQ, model = window.materialPayModel(q);
    if (window.$('matQLabel')) window.$('matQLabel').textContent = `${q}분기`;
    if (!model) { body.innerHTML = `<tr><td colspan="10" class="py-5 text-muted bg-light">${q}분기에 교재·재료비가 있는 수강이 없습니다.</td></tr>`; return; }
    const rs = model.sheets[0].rows, f = window.fmt;
    const T = k => rs.reduce((s, r) => s + (r[k] || 0), 0);
    body.innerHTML = rs.map(r => `<tr><td class="text-start fw-bold">${window.escHtml(r['부서명'])}</td><td>${r['1인 교재·재료비'] == null ? '<span class="text-muted">강좌별 다름</span>' : f(r['1인 교재·재료비'])}</td><td>${r['인원_c']}</td><td>${r['인원_f']}</td><td>${r['인원_s']}</td><td class="fw-bold">${r['인원_계']}</td><td class="text-primary">${f(r['지급_c'])}</td><td class="text-success">${f(r['지급_f'])}</td><td class="text-danger">${f(r['지급_s'])}</td><td class="fw-bold">${f(r['지급_계'])}</td></tr>`).join('')
        + `<tr class="total-row fw-bold sticky-total-row"><td class="text-warning text-end" colspan="2">합계</td><td class="text-warning">${T('인원_c')}</td><td class="text-warning">${T('인원_f')}</td><td class="text-warning">${T('인원_s')}</td><td class="text-warning">${T('인원_계')}</td><td class="text-primary">${f(T('지급_c'))}</td><td class="text-success">${f(T('지급_f'))}</td><td class="text-danger">${f(T('지급_s'))}</td><td class="text-warning">${f(T('지급_계'))}</td></tr>`;
};
