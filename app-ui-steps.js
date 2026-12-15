/* ==========================================================================
   파일닉네임: app-ui-steps.js
   기능설명: Step 1(부서/강좌), Step 2(수강생), Step 3(자유수강권) UI 렌더링 및 이벤트
   ========================================================================== */
'use strict';

window.renderM = function() {
    // 3D 모드일 때만 단일 등록 폼에 '기초 재료비' 칸을 오픈함
    if(window.$('c_m_wrap')) window.$('c_m_wrap').style.display = (window.SysSet.accType === 'SEPARATED') ? 'block' : 'none';

    if(!window.$('tbMaster')) return;
    const keys = Object.keys(window.M).sort();   // 강좌 요금표(renderC)와 같은 가나다순 — 두 표의 같은 부서가 같은 자리에 온다 (2026-12-14)
    if(!keys.length) return window.$('tbMaster').innerHTML = '<tbody><tr><td class="text-muted py-3">등록 부서 없음</td></tr></tbody>';

    const is3D = window.SysSet.accType === 'SEPARATED';
    const thM = is3D ? '<th class="table-info text-success">기초 재료비</th>' : '';
    
    // 💡 헤더에 '운영' 열 추가
    let h = `<thead class="table-light"><tr>
        <th>운영${window.tt('체크를 끄면 이 부서(강좌)를 이번 분기에 폐강 처리합니다. 이미 등록된 수강생이 있으면 경고 후, 확인 시 2스텝의 미배정(누락) 명단으로 자동 이동됩니다.')}</th><th>부서명</th><th>강좌수${window.tt('2 이상 입력하면 "부서명(A)", "부서명(B)"처럼 반별로 개별 강좌가 자동 복제되어 강좌 요금표에 올라갑니다.')}</th><th>월 강사료</th><th>월 수용비</th><th>기초 교재비</th>${thM}
        <th>주간단위${window.tt('이 강좌가 원래 1달(4주)에 몇 시간 진행되는 걸 기준으로 강사료가 책정됐는지를 나타냅니다. 예: 1=월 4시간 기준.')}</th><th>차수별시수${window.tt('이번 분기에 각 차수(1차,2차,3차...)가 실제로 몇 시간씩 진행됐는지를 콤마로 구분해 입력합니다. 예: 4,4,4 (공휴일로 한 차수만 줄었다면 4,3,4 처럼 그 칸만 고치면 됩니다).')}</th><th>삭제</th>
    </tr></thead><tbody>`;
    
    keys.forEach(dept => {
        const d = window.M[dept][window.gQ] || {cnt:1,inst_m:0,mgmt_m:0,b:0,m:0,unit:1,mh:'4,4,4'};
        const safe = window.escAttr(dept);
        
        // 💡 부서의 활성화 여부 판별 및 시각적 처리
        const isAct = d.isActive !== false;
        const trClass = isAct ? '' : 'bg-light opacity-50';
        
        const tdM = is3D ? `<td><input class="fmt-num mx-auto fw-bold text-success" style="width:70px" value="${window.fmt(d.m||0)}" onblur="window.updateM('${safe}','m',this)" ${isAct?'':'disabled'}></td>` : '';
        
        h += `<tr class="${trClass}">
            <td><input type="checkbox" class="form-check-input" ${isAct ? 'checked' : ''} onclick="window.toggleDeptActive('${window.escAttr(safe)}', window.gQ, this.checked)"></td>
            <td class="fw-bold align-middle text-primary">${dept} ${window.openStageBadge(window.M[dept], window.gQ)}</td>
            <td><input class="form-control form-control-sm text-center mx-auto" style="width:50px" value="${d.cnt}" data-field="cnt" onblur="window.updateM('${safe}','cnt',this)" ${isAct?'':'disabled'}></td>
            <td><input class="fmt-num mx-auto" style="width:70px" data-ratio-inst value="${window.fmt(d.inst_m)}" oninput="window.updateMgmtRatioPreview(this)" onblur="window.updateM('${safe}','inst_m',this)" ${isAct?'':'disabled'}></td>
            <td><input class="fmt-num mx-auto" style="width:70px" data-ratio-mgmt value="${window.fmt(d.mgmt_m)}" oninput="window.updateMgmtRatioPreview(this)" onblur="window.updateM('${safe}','mgmt_m',this)" ${isAct?'':'disabled'}><div class="mgmt-ratio-preview" style="font-size:0.65rem; white-space:nowrap;">${window.mgmtRatioPreviewText(d.inst_m, d.mgmt_m)}</div></td>
            <td><input class="fmt-num mx-auto" style="width:70px" value="${window.fmt(d.b)}" onblur="window.updateM('${safe}','b',this)" ${isAct?'':'disabled'}></td>
            ${tdM}
            <td><input class="form-control form-control-sm text-center mx-auto" style="width:50px" value="${d.unit}" onblur="window.updateM('${safe}','unit',this)" ${isAct?'':'disabled'}></td>
            <td><input class="form-control form-control-sm text-center mx-auto mh-input" style="width:60px" value="${d.mh}" oninput="window.updateMhPreview(this)" onblur="window.updateM('${safe}','mh',this)" ${isAct?'':'disabled'}><div class="mh-preview text-muted" style="font-size:0.65rem; white-space:nowrap;">${window.mhPreviewText(d.mh)}</div></td>
            <td><button class="btn btn-sm btn-outline-danger py-0" onclick="window.delDept('${window.escAttr(safe)}')"><i class="bi bi-trash"></i></button></td>
        </tr>`;
    });
    window.$('tbMaster').innerHTML = h + '</tbody>';
};

// 💡 1스텝: 부서 운영(활성화/비활성화) 토글 및 누락명단 연동
window.toggleDeptActive = async function(dept, q, isChecked) {
    if (window.isQuarterLocked(q)) {
        window.showAlert('🔒 마감된 분기이므로 운영 여부를 변경할 수 없습니다.');
        window.renderM();
        return;
    }

    let affectedEnrolls = [];
    if (!isChecked) {
        affectedEnrolls = window.E.filter(e => e.q === q && (e.course === dept || e.course.startsWith(dept + '(')));
        if (affectedEnrolls.length > 0) {
            const msg = `🚨 [경고] 해당 부서에 등록된 수강생이 ${affectedEnrolls.length}명 있습니다.\n\n미운영(폐강) 처리 시 이 학생들은 모두 2스텝의 '미배정(누락)' 명단으로 강제 이동되며, 2스텝에서 재배정해야 합니다.\n\n정말 미운영 처리하시겠습니까?`;
            if (!(await window.showConfirm(msg))) {
                window.renderM(); return;
            }
        }
    }

    window.commitState(() => {
        if (!isChecked && affectedEnrolls.length > 0) {
            affectedEnrolls.forEach(e => {
                e.oldCourse = e.course; e.oldQ = e.q;
                e.course = '미배정(누락)'; e.mm = '부서 미운영(폐강)으로 인한 재배정 요망';
            });
        }
        if (window.M[dept]) {
            // 💡 이 분기에 아직 마스터 레코드가 없으면(예: 샌드박스의 빈 3·4분기) 렌더링 기본값 그대로 만들어서 반영한다.
            if (!window.M[dept][q]) window.M[dept][q] = {cnt:1,inst_m:0,mgmt_m:0,b:0,m:0,unit:1,mh:'4,4,4'};
            window.M[dept][q].isActive = isChecked;
        }
        Object.keys(window.C).forEach(cName => {
            if (cName === dept || cName.startsWith(dept + '(')) {
                if (window.C[cName] && window.C[cName][q]) { window.C[cName][q].isActive = isChecked; }
            }
        });
        if(window.$('e_c')) window.$('e_c').innerHTML = '<option value="">강좌선택</option>' + Object.keys(window.C).filter(c => window.C[c][window.gQ] && window.C[c][window.gQ].isActive !== false).sort().map(nm => `<option value="${nm}">${window.escHtml(nm)}</option>`).join('');
    }, null, `부서 [${dept}] 운영상태 변경`);
    // 🗑️ 중복 호출 제거됨 (window.renderM, window.renderC, window.renderE, window.autoRunSet 등)
};

window.renderC = function() {
    if(!window.$('tbCourse')) return;
    // 💡 부서 자체가 미운영인 강좌는 목록에서 아예 숨긴다(부서 마스터에서 이미 회색으로 보이므로
    //    강좌 요금표까지 중복 노출할 필요가 없음). 반대로 부서는 운영 중인데 그 강좌 하나만
    //    개별 폐강한 경우는 계속 회색으로 목록에 남겨서 언제든 다시 켤 수 있게 한다.
    const keys = Object.keys(window.C).filter(nm => {
        if (!window.C[nm][window.gQ]) return false;
        const deptNm = nm.replace(/\([A-Z]\)$/, '');
        return window.M[deptNm]?.[window.gQ]?.isActive !== false;
    }).sort();
    if (!keys.length) return window.$('tbCourse').innerHTML = '<tbody><tr><td class="text-muted py-3">산출 강좌 없음</td></tr></tbody>';

    // 💡 [3D 확장] 회계 유형에 따라 재료비 헤더 동적 생성
    const is3D = window.SysSet.accType === 'SEPARATED';
	const thM = is3D ? '<th class="table-info text-success">기초 재료비</th>' : '';
	let h = `<thead class="table-light"><tr>
		<th>운영${window.tt('체크를 끄면 이 강좌를 이번 분기에 폐강 처리합니다. 이미 등록된 수강생이 있으면 경고 후, 확인 시 2스텝의 미배정(누락) 명단으로 자동 이동됩니다.')}</th><th>생성 강좌명</th><th class="table-warning">총 수강료(분기)</th>
		<th class="table-warning text-primary">강사료${window.tt('강사료 = 버림(부서마스터 월강사료 ÷ (주간단위×4) × 이번 분기 차수별시수 합계, 10원 단위). 이 값을 직접 수정하면 그 시점의 (금액, 총시수)가 기준점으로 저장되어, 이후 차수별시수·주간단위가 바뀌어도 마스터 값이 아니라 이 기준점에서부터 비례 재계산됩니다. \'초기화\' 버튼을 누르면 기준점이 지워지고 마스터 기준 자동계산으로 돌아갑니다.')}</th><th class="table-warning text-danger">수용비${window.tt('수용비 = 올림(부서마스터 월수용비 ÷ (주간단위×4) × 이번 분기 차수별시수 합계, 10원 단위). 강사료와 동일하게 직접 수정하면 그 시점 값이 기준점이 되어 이후 비례 재계산됩니다. 아래 작은 글씨는 강사료 대비 비율과 5% 한도액 참고 표시이며, 초과해도 저장을 막지는 않습니다.')}</th>
		<th class="table-info">기초 교재비</th>${thM}
		<th>주간단위</th><th>차수별시수</th><th>초기화</th>
	</tr></thead><tbody>`;
    keys.forEach(nm => {
        const d = window.C[nm][window.gQ];
        const safe = window.escAttr(nm);
        const badge = d._isAuto === false ? '<span class="badge bg-danger ms-1" style="font-size:0.65rem;" title="수동 변경됨">수동</span>' : '';
        const isAct = d.isActive !== false;
        const trClass = isAct ? '' : 'bg-light opacity-50';
        
        // 💡 [3D 확장] 회계 유형에 따라 재료비 입력칸 동적 생성
        const tdM = is3D ? `<td><input class="fmt-num mx-auto fw-bold text-success" style="width:70px" value="${window.fmt(d.m||0)}" onblur="window.updateC('${safe}','m',this)" ${isAct?'':'disabled'}></td>` : '';

        h += `<tr class="${trClass}">
            <td><input type="checkbox" class="form-check-input" ${isAct ? 'checked' : ''} onclick="window.toggleCourseActive('${window.escAttr(safe)}', window.gQ, this.checked)"></td>
            <td class="course-link text-start" onclick="window.openCourseSummary('${window.escAttr(safe)}', window.gQ)">${window.escHtml(nm)} ${badge} ${window.openStageBadge(window.C[nm], window.gQ)}</td>
            <td class="fw-bold bg-light">${window.fmt(d.t)}</td>
            <td><input class="fmt-num mx-auto text-primary fw-bold" style="width:70px" data-ratio-inst value="${window.fmt(d.instTot)}" oninput="window.updateMgmtRatioPreview(this)" onblur="window.updateC('${safe}','instTot',this)" ${isAct?'':'disabled'}></td>
            <td><input class="fmt-num mx-auto text-danger fw-bold" style="width:70px" data-ratio-mgmt value="${window.fmt(d.mgmtTot)}" oninput="window.updateMgmtRatioPreview(this)" onblur="window.updateC('${safe}','mgmtTot',this)" ${isAct?'':'disabled'}><div class="mgmt-ratio-preview" style="font-size:0.65rem; white-space:nowrap;">${window.mgmtRatioPreviewText(d.instTot, d.mgmtTot)}</div></td>
            <td><input class="fmt-num mx-auto fw-bold" style="width:70px" value="${window.fmt(d.b)}" onblur="window.updateC('${safe}','b',this)" ${isAct?'':'disabled'}></td>
            ${tdM}
            <td><input class="form-control form-control-sm text-center mx-auto fw-bold text-success" style="width:50px" value="${d.unit||1}" onblur="window.updateC('${safe}','unit',this)" ${isAct?'':'disabled'}></td>
            <td><input class="form-control form-control-sm text-center mx-auto fw-bold mh-input" style="width:60px" value="${d.mh}" oninput="window.updateMhPreview(this)" onblur="window.updateC('${safe}','mh',this)" ${isAct?'':'disabled'}><div class="mh-preview text-muted" style="font-size:0.65rem; white-space:nowrap;">${window.mhPreviewText(d.mh)}</div></td>
            <td><button class="btn btn-sm btn-outline-secondary py-0" onclick="window.resetC('${window.escAttr(safe)}', window.gQ)" title="마스터 기준으로 복구" ${isAct?'':'disabled'}><i class="bi bi-arrow-clockwise"></i></button></td>
        </tr>`;
    });
    window.$('tbCourse').innerHTML = h + '</tbody>';
};

// 💡 현재 마감된 분기·차수를 "1분기: 1,2,3차 / 2분기: 1차" 형태로 요약.
//    마감은 부서 단위가 아니라 분기+차수 단위로 시스템 전체에 걸리므로, 특정 부서를 짚기보다
//    "지금 뭐가 마감돼 있는지"를 그대로 보여주는 편이 사용자가 4스텝에서 무엇을 풀어야 할지 파악하기 쉽다.
function closedSessSummaryText() {
    const byQuarter = {};
    Object.keys(window.SysSet.closedSess || {}).forEach(key => {
        const [q, si] = key.split('_').map(Number);
        (byQuarter[q] = byQuarter[q] || []).push(si + 1);
    });
    return Object.keys(byQuarter).sort((a,b)=>a-b).map(q => `${q}분기: ${byQuarter[q].sort((a,b)=>a-b).join(',')}차`).join(' / ');
}

// 💡 부서명 + 강좌수로 "부서명(A)", "부서명(B)"... 형태의 강좌명 목록을 만든다 (regenerateC와 동일 규칙 공유)
function deptCourseNames(dept, cnt) {
    const names = [];
    for (let i = 0; i < cnt; i++) names.push(cnt > 1 ? `${dept}(${String.fromCharCode(65+i)})` : dept);
    return names;
}
window.deptCourseNames = deptCourseNames;

// 작업 기록에 보이는 칸 이름(코드 이름 instTot 등을 화면에 내보내지 않는다)
const FIELD_NAME = { cnt: '강좌수', inst_m: '월 강사료', mgmt_m: '월 수용비', b: '기초 교재비', m: '기초 재료비', unit: '주간단위', mh: '차수별시수', instTot: '강사료', mgmtTot: '수용비' };
window.updateM = async function(dept, k, el) {
    if(!window.M[dept]) return;
    // 💡 이 분기(예: 샌드박스에서 비워둔 3·4분기)에 아직 마스터 레코드가 없으면,
    //    renderM()이 화면에 보여준 기본값 그대로 실제 레코드를 만들어준다.
    //    이걸 안 하면 입력칸은 멀쩡히 보이는데 blur해도 조용히 저장이 안 되는 상태가 된다.
    if(!window.M[dept][window.gQ]) window.M[dept][window.gQ] = {cnt:1,inst_m:0,mgmt_m:0,b:0,m:0,unit:1,mh:'4,4,4'};
    if (window.isQuarterLocked(window.gQ)) {
        window.showAlert('🔒 마감 변경 불가');
        el.value = (k==='mh')?window.M[dept][window.gQ][k]:window.fmt(window.M[dept][window.gQ][k]);
        return;
    }

    // 💡 강좌수 변경: 강좌가 생성/삭제되는 구조 변경이므로 사전 확인 필요
    if (k === 'cnt') {
        const oldCnt = window.M[dept][window.gQ].cnt || 1;
        const newCnt = window.num(el.value) || 1;
        if (newCnt === oldCnt) { el.value = oldCnt; return; }

        const oldNames = deptCourseNames(dept, oldCnt);
        const newNames = deptCourseNames(dept, newCnt);
        const removedNames = oldNames.filter(nm => !newNames.includes(nm));
        const addedNames = newNames.filter(nm => !oldNames.includes(nm));
        // 💡 cnt가 1 ↔ 2 이상 경계를 넘으면 대표 강좌명이 "부서명" ↔ "부서명(A)"로 바뀌어
        //    기존 배정 학생의 e.course가 고아가 될 수 있으므로 같이 이름을 옮겨준다.
        const renamedFrom = oldNames[0], renamedTo = newNames[0];
        const willRename = renamedFrom !== renamedTo;

        const affected = window.E.filter(e => e.q === window.gQ && removedNames.includes(e.course));

        let msg;
        if (newCnt < oldCnt) {
            msg = `강좌수를 ${newCnt}개로 줄이면 ${removedNames.join(', ')} 강좌가 삭제됩니다.`;
            if (affected.length > 0) msg += `\n배정된 학생 ${affected.length}명은 '미배정(누락)' 명단으로 이동됩니다.`;
        } else {
            msg = `강좌수를 ${newCnt}개로 늘리면 ${addedNames.join(', ')} 강좌가 새로 생성됩니다.`;
        }
        if (willRename) msg += `\n${renamedFrom} 강좌명이 ${renamedTo}(으)로 자동 변경됩니다 (배정 학생은 그대로 유지).`;
        msg += '\n계속할까요?';

        if (!(await window.showConfirm(msg))) { el.value = oldCnt; return; }

        window.commitState(() => {
            if (willRename) {
                window.E.forEach(e => { if (e.q === window.gQ && e.course === renamedFrom) e.course = renamedTo; });
            }
            affected.forEach(e => {
                e.oldCourse = e.course; e.oldQ = e.q;
                e.course = '미배정(누락)'; e.mm = '강좌수 감소로 인한 재배정 요망';
            });
            window.M[dept][window.gQ].cnt = newCnt;
            el.value = newCnt;
            window.regenerateC();
        }, null, `부서 [${dept}] 강좌수 변경(${oldCnt}→${newCnt})`);
        return;
    }

    // 💡 차수별시수는 "4,4,4"처럼 콤마로 구분한 숫자 세 개만 받는다(checkMhInput). 고치지 않고 칸만 지나가면 예전 값은 그대로 둔다.
    const mhChk = (k === 'mh' && el.value.trim() !== window.M[dept][window.gQ].mh) ? window.checkMhInput(el.value) : null;
    if (mhChk && mhChk.msg) {
        window.showAlert(mhChk.msg);
        el.value = window.M[dept][window.gQ].mh;
        if (typeof window.updateMhPreview === 'function') window.updateMhPreview(el);
        return;
    }

    const oldVal = window.M[dept][window.gQ][k];
    const newVal = (k === 'mh') ? (mhChk ? mhChk.mh : oldVal) : window.num(el.value);
    if (oldVal === newVal) {
        el.value = (k === 'mh') ? newVal : window.fmt(newVal);
        return;
    }

    // 💡 [행정규정] 수용비는 강사료의 5% 이내여야 함 — 하드 블록 대신 입력칸 아래
    //    비율·한도 실시간 표시(window.mgmtRatioPreviewText)로 안내만 하고 저장은 막지 않는다.
    //    (확인창까지 추가하면 알림이 중복돼 시선이 분산된다는 판단으로 블록은 제거함)

    const apply = () => { window.M[dept][window.gQ][k] = newVal; window.regenerateC(); };
    const commit = () => window.commitState(() => {
        apply();
        if (k !== 'mh') el.value = window.fmt(newVal);
        if (typeof window.notifyAmountChange === 'function') window.notifyAmountChange(dept);
    }, null, `부서 [${dept}] ${FIELD_NAME[k] || k} 수정`);
    // 이미 낸 서류와 금액이 달라지면 한 번 묻는다(app-issue.js issuedImpactOf). 달라지지 않으면 묻지 않고 바로 고친다.
    const ask = typeof window.issuedImpactOf === 'function' ? window.issuedImpactMessage(window.issuedImpactOf(apply), `${dept} ${FIELD_NAME[k] || k}`) : null;
    if (!ask) return commit();
    if (await window.showConfirm(ask)) return commit();
    el.value = (k === 'mh') ? oldVal : window.fmt(oldVal);
    if (k === 'mh' && typeof window.updateMhPreview === 'function') window.updateMhPreview(el);
};

// 💡 부서 삭제 전 "마감된 청구 이력이 있는지" 판정.
//    window.Hs는 매 재계산마다 window.E로부터 통째로 다시 만들어지는 파생 데이터라
//    "지금 이 순간 Hs에 있는지"로는 판단할 수 없다 (삭제 직후엔 그 파생 결과 자체가 사라짐).
//    실제로 되돌릴 수 없는 건 window.SysSet.closedSess에 박제된 "마감 시점 스냅샷"이므로,
//    그 스냅샷의 학생별 키(`${학생id}_${강좌명}`)에 이 부서의 강좌명이 남아있는지로 판정한다.
function deptHasClosedHistory(dept) {
    return Object.values(window.SysSet.closedSess || {}).some(snapshot =>
        Object.keys(snapshot).some(key => {
            const us = key.lastIndexOf('_');
            if (us === -1) return false;
            const courseName = key.slice(us + 1);
            return courseName === dept || courseName.startsWith(dept + '(');
        })
    );
}

// 💡 1스텝: 부서 완전 삭제 및 강력한 경고 / 수강생 누락 처리 연결
window.delDept = async function(dept) {
    // 💡 실 데이터 테스트로 확인된 사실: 삭제 시 window.E의 e.course가 '미배정(누락)'으로
    //    바뀌면서, closedSess 스냅샷의 조회 키(`${학생id}_${강좌명}`)가 더 이상 매칭되지 않아
    //    "배분만 깨지는" 정도가 아니라 해당 부서 데이터 자체가 청구서에서 통째로 사라진다.
    //    그래서 경고로 안내하는 대신, 마감 이력이 있으면 삭제 자체를 막는다.
    //    deptHasClosedHistory는 "마감 시점에 스냅샷으로 찍힌" 과거 이력만 잡아내므로,
    //    마감 이후에 생긴 부서처럼 스냅샷엔 없지만 지금 당장 마감된 분기에 배정된 학생이
    //    있는 경우까지 같이 잡아야 한다(addDeptMaster/upCourse와 동일한 기준).
    const hasLockedCurrentEnroll = window.E.some(e => (e.course === dept || e.course.startsWith(dept + '(')) && window.isQuarterLocked(e.q));
    if (deptHasClosedHistory(dept) || hasLockedCurrentEnroll) {
        window.showAlert(`🚫 삭제할 수 없습니다\n\n분기(차수)가 마감된 부서는 삭제할 수 없습니다. '삭제'는 시스템에서 해당 부서를 완전히 지우는 행위입니다.\n\n부서 폐강을 원하신다면, 삭제 대신 해당 부서나 강좌의 '운영' 체크박스를 해제해서 사용해 주세요.\n\n부서 폐강이나 삭제를 원하신다면, 먼저 [4스텝 정산 확인 및 환불·조정]의 🔒 청구 잠금에서 관련 분기의 잠금을 풀어 주세요.`);
        return;
    }

    const msg = `🚨 [강력 경고] 부서 완전 삭제\n\n'${dept}' 부서를 삭제하면 1~4분기 전체의 마스터 데이터가 영구히 삭제됩니다!\n\n또한, 기존 이 부서(강좌)에 속해 있던 모든 수강생들은 자동으로 '미배정(누락)' 상태로 전환되므로, 삭제 후 반드시 2스텝 [누락명단 관리]에서 다른 강좌로 안전하게 재배정해 주셔야 합니다.\n\n정말 삭제하시겠습니까?`;

    if(await window.showConfirm(msg)) {
        window.commitState(() => {
            window.E.forEach(e => {
                if (e.course === dept || e.course.startsWith(dept + '(')) {
                    e.oldCourse = e.course; e.oldQ = e.q;
                    e.course = '미배정(누락)'; e.mm = '부서 마스터 완전 삭제로 인한 재배정 요망';
                }
            });
            delete window.M[dept];
            window.regenerateC();
        }, null, `부서 [${dept}] 완전 삭제`);
        // 🗑️ 중복 호출 제거됨
    }
};

window.regenerateC = function() {
    const newC = {};
    Object.keys(window.M).forEach(dept => {
        [1,2,3,4].forEach(q => {
            const md = window.M[dept][q]; if (!md) return;
            const mhArr = (md.mh||'4,4,4').split(',').map(x=>window.num(x)).filter(x=>x>0);
            const tH = mhArr.reduce((a,b)=>a+b, 0);
            const uS = (md.unit||1)*4;
            // 💡 강사료=버림/수용비=올림: 강사에게 계약금 비례분보다 더 나가는 일을 원천 차단하고,
            //    수용비는 부족하지 않도록 여유를 두는 정책 (자세한 근거는 TODO.md 참고).
            const qI = Math.floor(((md.inst_m/uS)*tH)/10)*10;
            const qM = Math.ceil(((md.mgmt_m/uS)*tH)/10)*10;
            
            deptCourseNames(dept, md.cnt).forEach(nm => {
                if (!newC[nm]) newC[nm] = {};
                let oldC = window.C[nm]?.[q] || window.C[dept]?.[q] || window.C[`${dept}(A)`]?.[q];
                let oldActive = oldC && oldC.isActive !== undefined ? oldC.isActive : true;
                
                if (!oldC || oldC._isAuto !== false) {
                    // 💡 [3D 확장] 마스터에서 생성될 때 재료비(m) 값을 계승함
                    newC[nm][q] = { t: qI+qM, b: md.b, m: md.m || 0, mh: md.mh, instTot: qI, mgmtTot: qM, unit: md.unit || 1, _isAuto: true, isActive: oldActive };
                } else {
                    newC[nm][q] = { ...oldC, isActive: oldActive };
                    if (newC[nm][q].unit === undefined) newC[nm][q].unit = md.unit || 1;
                }
            });
        });
    });
    window.C = newC;
    if(window.$('e_c')) window.$('e_c').innerHTML = '<option value="">강좌선택</option>' + Object.keys(window.C).filter(c => window.C[c][window.gQ] && window.C[c][window.gQ].isActive !== false).sort().map(nm => `<option value="${nm}">${window.escHtml(nm)}</option>`).join('');
};

// 💡 부서 마스터 금액/시수 변경이 강좌 요금표·배정 학생 실부담에 조용히 반영되는 것을,
//    변경 직후 토스트로 안내한다 (확인창은 필요 없는 사후 알림).
window.notifyAmountChange = function(dept) {
    const md = window.M[dept]?.[window.gQ]; if (!md) return;
    const names = deptCourseNames(dept, md.cnt);
    const reflected = names.filter(nm => window.C[nm]?.[window.gQ] && window.C[nm][window.gQ]._isAuto !== false);
    const skipped = names.filter(nm => window.C[nm]?.[window.gQ] && window.C[nm][window.gQ]._isAuto === false);
    const studentCnt = window.E.filter(e => e.q === window.gQ && reflected.includes(e.course)).length;

    let msg = `${dept} 강좌 요금 변경`;
    msg += studentCnt > 0 ? ` → 배정 학생 ${studentCnt}명 금액 갱신됨` : ' 반영됨';
    if (skipped.length > 0) msg += ` (${skipped.join(', ')}는 수동수정 상태라 미반영)`;

    window.showToast(msg);
};

window.updateC = function(nm, key, el) {
    if (window.isQuarterLocked(window.gQ)) {
        window.showAlert('🔒 마감된 분기이므로 수정불가');
        el.value = (key==='mh') ? window.C[nm][window.gQ][key] : window.fmt(window.C[nm][window.gQ][key]);
        return;
    }
    // 💡 차수별시수는 "4,4,4"처럼 콤마로 구분한 숫자 세 개만 받는다(checkMhInput). 고치지 않고 칸만 지나가면 예전 값은 그대로 둔다.
    const mhChk = (key === 'mh' && el.value.trim() !== window.C[nm][window.gQ].mh) ? window.checkMhInput(el.value) : null;
    if (mhChk && mhChk.msg) {
        window.showAlert(mhChk.msg);
        el.value = window.C[nm][window.gQ].mh;
        if (typeof window.updateMhPreview === 'function') window.updateMhPreview(el);
        return;
    }

    const rec = window.C[nm][window.gQ];
    const oldVal = rec[key];
    let newVal = (key==='mh') ? (mhChk ? mhChk.mh : oldVal) : window.num(el.value);
    if (oldVal === newVal) {
        el.value = (key==='mh') ? newVal : window.fmt(newVal);
        return;
    }

    // 💡 mh/unit이 바뀌면 강사료/수용비를 미리 계산해서(앵커 우선) rec에 반영한다.
    //    [행정규정] 수용비 ≤ 강사료 × 5%는 하드 블록 없이, 입력칸 아래 비율·한도 실시간
    //    표시(window.mgmtRatioPreviewText)로만 안내한다 — 확인창까지 겹치면 알림이 중복돼
    //    시선이 분산된다는 판단으로 블록은 제거함.
    let nextInstTot = rec.instTot, nextMgmtTot = rec.mgmtTot;
    if (key === 'instTot') nextInstTot = newVal;
    if (key === 'mgmtTot') nextMgmtTot = newVal;

    if (key === 'unit' || key === 'mh') {
        const deptNm = nm.replace(/\([A-Z]\)$/, '');
        const md = window.M[deptNm]?.[window.gQ];
        if (md) {
            const nextMh = (key === 'mh') ? newVal : rec.mh;
            const nextUnit = (key === 'unit') ? newVal : (rec.unit || 1);
            const currentMhArr = (nextMh||'4,4,4').split(',').map(x=>window.num(x)).filter(x=>x>0);
            const tH = currentMhArr.reduce((a,b)=>a+b, 0);
            const uS = nextUnit * 4;

            // 💡 강사료/수용비를 직접 수정한 순간 저장해둔 "기준점(금액, 그때의 총시수)"이 있으면
            //    부서마스터가 아니라 항상 그 기준점에서부터 비례 재계산해서, 수동 조정분(인상분 등)이
            //    사라지거나 반올림이 누적되는 것을 막는다.
            //    강사료=버림/수용비=올림 정책은 앵커 기준 재계산에도 동일하게 적용한다.
            nextInstTot = (rec._instAnchor && rec._instAnchor.th > 0)
                ? Math.floor((rec._instAnchor.amt * (tH / rec._instAnchor.th)) / 10) * 10
                : Math.floor(((md.inst_m/uS)*tH)/10)*10;
            nextMgmtTot = (rec._mgmtAnchor && rec._mgmtAnchor.th > 0)
                ? Math.ceil((rec._mgmtAnchor.amt * (tH / rec._mgmtAnchor.th)) / 10) * 10
                : Math.ceil(((md.mgmt_m/uS)*tH)/10)*10;
        }
    }

    // 💡 [2026-12-14] apply는 강좌 기록을 그때그때 다시 읽는다 — 이미 낸 서류와 달라지는지 장부 복사본에 미리 고쳐 보기 때문(issuedImpactOf).
    const apply = () => {
        const rec = window.C[nm][window.gQ];
        rec[key] = newVal;

        const currentMhArrForAnchor = (rec.mh||'4,4,4').split(',').map(x=>window.num(x)).filter(x=>x>0);
        const tHForAnchor = currentMhArrForAnchor.reduce((a,b)=>a+b, 0);
        // 💡 강사료/수용비를 직접 수정한 순간 "기준점(금액, 그때의 총시수)"을 저장.
        //    이후 차수별시수가 몇 번을 조정되든 항상 이 기준점에서부터 비례 재계산해서
        //    수동 조정분(인상분 등)이 사라지거나 반올림이 누적되는 것을 막는다.
        if (key === 'instTot') rec._instAnchor = { amt: newVal, th: tHForAnchor };
        if (key === 'mgmtTot') rec._mgmtAnchor = { amt: newVal, th: tHForAnchor };

        if (key === 'unit' || key === 'mh') {
            rec.instTot = nextInstTot;
            rec.mgmtTot = nextMgmtTot;
        }
        if (key === 'instTot' || key === 'mgmtTot' || key === 'unit' || key === 'mh') {
            rec.t = rec.instTot + rec.mgmtTot;
        }
        rec._isAuto = false;
    };
    const commit = () => window.commitState(() => {
        apply();
        if (key !== 'mh') el.value = window.fmt(newVal);
        if (typeof window.notifyCourseAmountChange === 'function') window.notifyCourseAmountChange(nm);
    }, null, `강좌 [${nm}] ${FIELD_NAME[key] || key} 수정`);
    // 이미 낸 서류와 금액이 달라지면 한 번 묻는다. 달라지지 않으면(대부분) 지금처럼 바로 고친다.
    const ask = typeof window.issuedImpactOf === 'function' ? window.issuedImpactMessage(window.issuedImpactOf(apply), `${nm} ${FIELD_NAME[key] || key}`) : null;
    if (!ask) return commit();
    return window.showConfirm(ask).then(yes => {
        if (yes) return commit();
        el.value = (key === 'mh') ? oldVal : window.fmt(oldVal);
        if (key === 'mh' && typeof window.updateMhPreview === 'function') window.updateMhPreview(el);
    });
};

// 💡 강좌 요금표에서 직접 값을 고쳤을 때도, 부서 마스터 변경과 동일하게
//    배정 학생 실부담이 조용히 재계산되는 것을 토스트로 안내한다.
window.notifyCourseAmountChange = function(nm) {
    const studentCnt = window.E.filter(e => e.q === window.gQ && e.course === nm).length;
    let msg = `${nm} 강좌 요금 변경`;
    msg += studentCnt > 0 ? ` → 배정 학생 ${studentCnt}명 금액 갱신됨` : ' 반영됨';
    window.showToast(msg);
};

window.resetC = function(nm, q) {
    if (window.isQuarterLocked(q)) return window.showAlert('🔒 마감된 분기이므로 초기화불가');
    window.commitState(() => {
        if (window.C[nm] && window.C[nm][q]) window.C[nm][q]._isAuto = true;
        window.regenerateC();
        if (typeof window.notifyCourseAmountChange === 'function') window.notifyCourseAmountChange(nm);
    }, null, `강좌 [${nm}] 요금 초기화(마스터 기준 복구)`);
};

// 💡 1스텝: 개별 강좌 운영 토글 및 누락명단 연동
window.toggleCourseActive = async function(cName, q, isChecked) {
    if (window.isQuarterLocked(q)) {
        window.showAlert('🔒 마감된 분기이므로 운영 여부를 변경할 수 없습니다.');
        window.renderC();
        return;
    }

    let affectedEnrolls = [];
    if (!isChecked) {
        affectedEnrolls = window.E.filter(e => e.q === q && e.course === cName);
        if (affectedEnrolls.length > 0) {
            const msg = `🚨 [경고] 해당 강좌에 등록된 수강생이 ${affectedEnrolls.length}명 있습니다.\n\n미운영(폐강) 처리 시 이 학생들은 모두 2스텝의 '미배정(누락)' 명단으로 강제 이동되며, 2스텝에서 재배정해야 합니다.\n\n정말 미운영 처리하시겠습니까?`;
            if (!(await window.showConfirm(msg))) {
                window.renderC(); return;
            }
        }
    }

    window.commitState(() => {
        if (!isChecked && affectedEnrolls.length > 0) {
            affectedEnrolls.forEach(e => {
                e.oldCourse = e.course; e.oldQ = e.q;
                e.course = '미배정(누락)'; e.mm = '강좌 미운영(폐강)으로 인한 재배정 요망';
            });
        }
        if (window.C[cName] && window.C[cName][q]) { window.C[cName][q].isActive = isChecked; }
        if(window.$('e_c')) window.$('e_c').innerHTML = '<option value="">강좌선택</option>' + Object.keys(window.C).filter(c => window.C[c][window.gQ] && window.C[c][window.gQ].isActive !== false).sort().map(nm => `<option value="${nm}">${window.escHtml(nm)}</option>`).join('');
    }, null, `강좌 [${cName}] 운영상태 변경`);
    // 🗑️ 중복 호출 제거됨
};

/* ==========================================================================
   💡 1스텝: 수동 단일 등록 기능 (3D 재료비 파싱 추가)
   ========================================================================== */
window.addDeptMaster = async function() {
    const dept = window.val('c_dept');
    if (!dept) { window.showAlert('⚠ 부서명을 입력해 주세요.'); if (window.$('c_dept')) window.$('c_dept').focus(); return; }
    // 💡 [2026-12-09] 다른 입력 경로(부서 마스터·강좌 요금표 수정, 엑셀 업로드)처럼 차수별시수를 검사한다(예전에는 여기만 안 했다).
    //    휴강(0시수) 차수는 받고, 모든 차수가 0이거나 형식이 틀리거나 세 개가 아니면 막는다(checkMhInput).
    const mhChk = window.checkMhInput(window.val('c_mh') || '4,4,4');
    if (mhChk.msg) { window.showAlert(mhChk.msg); if (window.$('c_mh')) window.$('c_mh').focus(); return; }
    // 💡 [2026-11-30] 빈 장부의 첫 부서 = 회계 유형이 굳는 순간. 한 번 확인한다(app-core.js confirmAccTypeBeforeFirstDept).
    if (!(await window.confirmAccTypeBeforeFirstDept())) return;

    // 💡 이 폼은 부서의 4개 분기를 한 번에 통째로 덮어쓴다. 신규 부서명이면 무해하지만,
    //    이미 마감된 분기에 배정된 학생이 있는 "기존" 부서명을 실수로 다시 입력하면
    //    마감 시점에 고정된 금액까지 경고 없이 새 값으로 뒤집혀버린다. 그래서 그 경우만 막는다
    //    (부서 엑셀 일괄 업로드를 막는 것과 같은 이유 — [app-ui-steps.js] upCourse 참고).
    if (window.E.some(e => e.course.startsWith(dept) && window.isQuarterLocked(e.q))) {
        window.showAlert(`🔒 '${dept}' 부서는 이미 마감된 분기에 배정된 학생이 있어, 이 폼으로 다시 등록(전체 분기 일괄 반영)할 수 없습니다.\n\n요금을 바꾸시려면 해당 분기 탭의 강좌 요금표에서 값을 직접 수정해 주세요(마감되지 않은 분기만 수정 가능).`);
        return;
    }

    const isNewDept = !window.M[dept];

    // 💡 이미 있는 부서명을 잘못 눌러 재입력하면(오타로 새 부서인 줄 알고 등록 등)
    //    확인 없이 4개 분기 값이 통째로 덮어써진다. 신규 등록이 아닐 때만 한 번 더 확인받는다.
    if (!isNewDept) {
        const ok = await window.showConfirm(`⚠ '${dept}' 부서는 이미 등록되어 있습니다.\n\n계속하면 기존 부서의 강사료·수용비 등 4개 분기 값이 지금 입력한 값으로 전부 덮어써집니다.\n\n계속하시겠습니까?`);
        if (!ok) return;
    }

    const is3D = window.SysSet.accType === 'SEPARATED'; // 회계 유형 감지

    const base = {
        cnt: window.num(window.$('c_cnt').value)||1,
        inst_m: window.num(window.val('c_inst_m')),
        mgmt_m: window.num(window.val('c_mgmt_m')),
        b: window.num(window.val('c_b')),
        m: is3D ? window.num(window.val('c_m')) : 0, // 💡 3D일 때만 재료비 값 인식
        unit: window.num(window.$('c_unit').value)||1,
        mh: mhChk.mh
    };

    const autoDeactivatedQ = [];
    window.commitState(() => {
        window.M[dept] = { 1:{...base}, 2:{...base}, 3:{...base}, 4:{...base} };
        window.regenerateC();
        // 💡 신규 부서를 마감된 분기가 있는 상태에서 만들면, 그 분기엔 애초에 학생을 배정할
        //    방법이 없는데도(엔로도 잠금) "운영중"으로 켜진 채 [운영] 체크가 마감 때문에
        //    해제도 안 되는 함정이 생긴다. 신규 부서일 때만, 이미 마감된 분기는 만들 때부터
        //    미운영으로 시작해서 이 함정을 원천 차단한다.
        //    부서 마스터(M)와 강좌 요금표(C) 둘 다 각자 별도의 isActive를 갖고 있어서
        //    (부서를 끄면 renderM/toggleDeptActive가 소속 강좌까지 같이 끄는 캐스케이드 구조),
        //    새로 만드는 시점엔 둘 다 직접 맞춰줘야 한다.
        if (isNewDept) {
            [1,2,3,4].forEach(q => {
                if (!window.isQuarterLocked(q)) return;
                autoDeactivatedQ.push(q);
                if (window.M[dept][q]) window.M[dept][q].isActive = false;
                deptCourseNames(dept, base.cnt).forEach(nm => {
                    if (window.C[nm] && window.C[nm][q]) window.C[nm][q].isActive = false;
                });
            });
        }
    }, null, `부서/강좌 [${dept}] 신규 등록`);

    // 💡 입력 성공 후 폼 초기화 대상에 c_m 추가
    ['c_dept','c_inst_m','c_mgmt_m','c_b','c_m','c_mh'].forEach(id => { if(window.$(id)) window.$(id).value=''; });
    let msg = '✅ 부서/강좌 등록이 완료되었습니다.';
    if (autoDeactivatedQ.length) msg += `\n\n🔒 이미 마감된 ${autoDeactivatedQ.join(',')}분기는 학생을 배정할 수 없어 자동으로 미운영 처리했습니다.`;
    window.showAlert(msg);
};

/* ==========================================================================
   💡 1스텝: 엑셀 대량 업로드 파서 (재료비 열 동적 인식)
   ========================================================================== */
window.upCourse = async function() {
    const file = window.$('fileCourse').files[0]; if (!file) return;
    // 💡 [2026-11-30] 빈 장부에 부서를 처음 올리는 순간 회계 유형이 굳는다. 한 번 확인한다.
    if (!(await window.confirmAccTypeBeforeFirstDept())) { window.$('fileCourse').value = ''; return; }
    const is3D = window.SysSet.accType === 'SEPARATED';
    
    try {
        const buf = await window.readFileAsArrayBuffer(file); const rows = window.parseXlsx(buf);
        if (!rows.length) { window.showAlert('❌ 엑셀에서 읽을 데이터가 없습니다. 양식의 제목 행을 지우지 않았는지, 내용이 두 번째 행부터 채워져 있는지 확인해 주세요.'); return; }

        // 💡 "차수별시수" 형식이 잘못된 부서가 있으면, 어느 부서의 어떤 값이 문제인지 구체적으로 안내
        const badMh = [];
        rows.forEach(r => {
            const dept = String(r['부서명']||r['강좌명']||'').trim(); if (!dept) return;
            const mh = String(r['차수별시수']||r['시수']||'4,4,4').trim();
            if (window.checkMhInput(mh).msg) badMh.push(`· ${dept} (입력값: "${mh}")`);
        });
        if (badMh.length) {
            window.showAlert(`❌ "차수별시수" 형식이 올바르지 않은 부서가 있습니다. 한 분기는 3차수(3개월)이니 숫자 세 개를 콤마로 나눠 적어 주세요 (예: 4,4,4). 휴강한 차수는 0으로 적고(예: 4,0,4), 모든 차수를 0으로 둘 수는 없습니다.\n\n${badMh.join('\n')}`);
            return;
        }

        // 💡 부서 엑셀 일괄 업로드는 "시스템 도입 초기, 부서 구성을 처음 세팅하는" 용도로 한정한다.
        //    운영이 시작돼 마감된 분기가 하나라도 생기면, 이후의 부서 추가/삭제/폐강은
        //    개별 등록·삭제·미운영 체크로 처리하도록 유도하고 일괄 업로드 자체를 막는다 —
        //    업로드 파일에 없는(=덮어쓰기 시 삭제 후보인) 부서까지 포함해서, 마감 이력이 있는
        //    부서만 몰래 보존하는 예외 없이 통째로 막는다.
        if (Object.keys(window.SysSet.closedSess || {}).length > 0) {
            return window.showAlert(`🔒 이미 마감된 분기가 있어 부서 일괄 업로드를 사용할 수 없습니다.\n${closedSessSummaryText()}\n\n부서 일괄 업로드는 시스템 도입 초기, 운영을 시작하기 전 부서를 세팅할 때만 쓰는 기능입니다.\n\n운영 중 부서를 추가·삭제하거나 폐강하시려면, 1스텝의 [개별 등록] · [삭제] · 강좌 [운영] 체크 해제 기능을 이용해 주세요.`);
        }

        window.pendingCourseData = [];
        rows.forEach(r => {
            const dept = String(r['부서명']||r['강좌명']||'').trim(); if (!dept) return;

            const cnt = window.num(r['강좌수'])||1;
            const inst_m = window.num(r['월 강사료']||r['강사료']);
            const mgmt_m = window.num(r['월 수용비']||r['수용비']);
            const b = window.num(r['분기 기초 교재비']||r['교재비']||0);

            // 💡 3D 모드일 경우에만 엑셀에서 재료비 파싱
            const m = is3D ? window.num(r['분기 기초 재료비']||r['재료비']||0) : 0;

            const unit = window.num(r['주간단위'])||1;
            const mh = window.checkMhInput(String(r['차수별시수']||r['시수']||'4,4,4')).mh;

            window.pendingCourseData.push({ dept, vals: {cnt,inst_m,mgmt_m,b,m,unit,mh} });
        });
        if (!window.pendingCourseData.length) { window.$('fileCourse').value=''; return window.showAlert('업로드할 유효한 부서가 없습니다. ("부서명" 또는 "강좌명" 열을 확인해 주세요)'); }

        // 💡 [2026-12-07] 예전에는 늘 [추가/갱신]·[덮어쓰기]를 물었다. 두 방식의 차이는 '파일에 없는 기존 부서를 지우느냐'뿐이라
        //    빈 장부에서는 어느 쪽을 눌러도 같았다. 이제 무엇이 바뀌는지 미리 셈해서, 기존 부서의 값이 바뀌거나
        //    파일에 없는 기존 부서가 있을 때만 그 내용을 보여 주며 묻는다. 새 부서만 들어가면 바로 반영한다(되돌리기 가능).
        const plan = window.planCourseUpload(window.pendingCourseData);
        if (!window.mdlCourseUpload || (!plan.changed.length && !plan.missing.length)) return window.execCourseUpload('APPEND');
        window.renderCourseUploadAsk(plan);
        window.mdlCourseUpload.show();
    } catch(err) {
        window.showAlert(`❌ 엑셀 업로드 중 오류가 발생했습니다.\n\n${err?.message || err}\n\n파일이 손상되지 않았는지, 다운로드한 양식을 그대로 사용했는지 확인해 주세요.`);
        window.$('fileCourse').value='';
    }
};

// 부서 업로드가 장부에 무엇을 바꾸는지 미리 센다(저장하지 않는다).
//   added   = 새로 생기는 부서, changed = 값이 바뀌는 기존 부서와 바뀌는 항목,
//   missing = 파일에 없는 기존 부서와 그 수강 건수([지우고 반영]을 고르면 수강생이 미배정으로 간다)
const COURSE_UPLOAD_FIELDS = { cnt: '강좌수', inst_m: '월 강사료', mgmt_m: '월 수용비', b: '교재비', m: '재료비', unit: '주간단위', mh: '차수별시수' };
const courseFieldVal = (k, v) => (k === 'mh' ? String(v || '4,4,4').replace(/\s/g, '') : window.num(v));
window.planCourseUpload = function(pending) {
    const M = window.M || {};
    const inFile = new Set(pending.map(d => d.dept));
    const added = new Set(), changed = new Map();
    pending.forEach(({ dept, vals }) => {
        if (!M[dept]) { added.add(dept); return; }
        const fields = Object.keys(COURSE_UPLOAD_FIELDS).filter(k => [1, 2, 3, 4].some(q => courseFieldVal(k, M[dept][q]?.[k]) !== courseFieldVal(k, vals[k])));
        if (fields.length) changed.set(dept, fields.map(k => COURSE_UPLOAD_FIELDS[k])); else changed.delete(dept);
    });
    const missing = Object.keys(M).filter(d => !inFile.has(d))
        .map(dept => ({ dept, students: (window.E || []).filter(e => e.course === dept || e.course.startsWith(dept + '(')).length }));
    return { added: [...added], changed: [...changed].map(([dept, fields]) => ({ dept, fields })), missing };
};

window.renderCourseUploadAsk = function(plan) {
    const esc = window.escHtml, n = new Set((window.pendingCourseData || []).map(d => d.dept)).size;
    let h = `<p class="fw-bold mb-2">파일의 부서 ${n}개를 반영합니다.</p><ul class="small mb-3 ps-3">`;
    if (plan.added.length) h += `<li class="mb-1">새로 추가: <strong>${plan.added.length}개</strong></li>`;
    if (plan.changed.length) h += `<li class="mb-1">값이 바뀌는 부서 <strong>${plan.changed.length}개</strong>: ${plan.changed.map(c => `${esc(c.dept)}(${c.fields.join('·')})`).join(', ')}
        <div class="text-muted">1~4분기 모두 파일 값으로 바뀝니다. 분기마다 값이 달랐다면 반영한 뒤 강좌 요금표에서 그 분기만 다시 고쳐 주세요.</div></li>`;
    h += '</ul>';
    if (plan.missing.length) {
        h += `<div class="alert alert-warning small py-2"><strong>파일에 없는 기존 부서 ${plan.missing.length}개:</strong> ${plan.missing.map(m => `${esc(m.dept)}${m.students ? `(수강 ${m.students}건)` : ''}`).join(', ')}
            <div class="mt-1">지우면 그 부서의 수강생은 2스텝 '미배정(누락)'으로 옮겨져 다시 배정해야 합니다.</div></div>
            <div class="d-grid gap-2"><button class="btn btn-primary fw-bold" onclick="execCourseUpload('APPEND')">그대로 남기고 반영</button>
            <button class="btn btn-outline-danger" onclick="execCourseUpload('OVERWRITE')">파일에 없는 부서는 지우고 반영</button>`;
    } else {
        h += `<div class="d-grid gap-2"><button class="btn btn-primary fw-bold" onclick="execCourseUpload('APPEND')">반영</button>`;
    }
    h += `<button class="btn btn-link btn-sm text-secondary" onclick="cancelCourseUpload()">취소</button></div>`;
    if (window.$('mdlCourseUploadBody')) window.$('mdlCourseUploadBody').innerHTML = h;
};
window.cancelCourseUpload = function() {
    if (window.mdlCourseUpload) window.mdlCourseUpload.hide();
    window.$('fileCourse').value = ''; window.pendingCourseData = [];
};

window.execCourseUpload = function(mode) {
    if (window.mdlCourseUpload) window.mdlCourseUpload.hide();
    const pending = window.pendingCourseData || [];
    const uploadedDepts = pending.map(d => d.dept);
    const removedDepts = [];

    // 💡 마감된 분기가 있으면 upCourse()에서 이미 통째로 막고 여기까지 오지 않으므로,
    //    이 시점엔 시스템에 마감 이력이 전혀 없다고 보고 삭제 대상 부서를 예외 없이 그대로 삭제한다.
    window.commitState(() => {
        if (mode === 'OVERWRITE') {
            Object.keys(window.M).forEach(dept => {
                if (uploadedDepts.includes(dept)) return;
                window.E.forEach(e => {
                    if (e.course === dept || e.course.startsWith(dept + '(')) {
                        e.oldCourse = e.course; e.oldQ = e.q;
                        e.course = '미배정(누락)'; e.mm = '부서 엑셀 덮어쓰기로 인한 재배정 요망';
                    }
                });
                delete window.M[dept];
                removedDepts.push(dept);
            });
        }
        pending.forEach(({dept, vals}) => {
            window.M[dept] = { 1:{...vals}, 2:{...vals}, 3:{...vals}, 4:{...vals} };
        });
        window.regenerateC();
    }, null, `부서 엑셀 업로드(${pending.length}건${mode === 'OVERWRITE' ? ', 파일에 없는 부서 지움' : ''})`);

    window.$('fileCourse').value = '';
    window.pendingCourseData = [];

    let msg = `✅ 부서 ${pending.length}개를 반영했습니다.`;
    if (removedDepts.length) msg += `\n\n🗑️ 엑셀에 없어 삭제된 부서 ${removedDepts.length}개: ${removedDepts.join(', ')}\n(해당 부서 수강생은 '미배정(누락)'으로 이동했습니다 — 2스텝에서 재배정해 주세요)`;
    window.showAlert(msg);
};

window.upFree = async function() {
    const file = window.$('fileFree').files[0]; if (!file) return;
    try {
        const buf = await window.readFileAsArrayBuffer(file); const rows = window.parseXlsx(buf);
        let added = 0;
        window.commitState(() => {
            rows.forEach(r => {
                const nm = String(r['이름']||r['성명']||'').trim(); if (!nm) return;
                const g=window.num(r['학년']), b=window.num(r['반']), n=window.num(r['번호']), k=window.uid(g,b,n,nm);
                const sQ=window.num(r['시작분기'])||1, sS=Math.max(0, (window.num(r['시작차수'])||1)-1);
                if (!window.F.some(x => window.uid(x.g,x.b,x.n,x.name)===k)) {
                    window.F.push({g,b,n,name:nm, startQ:sQ, startSess:sS, courses:{}});
                    added++;
                }
            });
        }, null, '자유수강권 대상자 엑셀 업로드');
        window.showAlert(`✅ 업로드 완료 (신규: ${added}건)`);
    } catch(err) {
        window.showAlert(`❌ 엑셀 업로드 중 오류가 발생했습니다.\n\n${err?.message || err}\n\n"이름"(또는 "성명") 열이 있는지, 파일이 손상되지 않았는지 확인해 주세요.`);
    } finally { window.$('fileFree').value = ''; }
};

window.addFree = function() {
    const nm = window.val('f_nm');
    if (!nm) { window.showAlert('⚠ 이름을 입력해 주세요.'); if (window.$('f_nm')) window.$('f_nm').focus(); return; }
    const g = window.num(window.val('f_g')), b = window.num(window.val('f_b')), n = window.num(window.val('f_n'));
    const k = window.uid(g, b, n, nm);
    // 💡 이미 등록된 학생을 모르고 다시 등록하면 window.F에 중복 항목이 생겨,
    //    엔진이 항상 첫 번째 항목만 읽는 바람에 나중 항목(지원시점 설정 등)이 조용히 무시된다.
    if (window.F.some(x => window.uid(x.g, x.b, x.n, x.name) === k)) {
        window.showAlert(`⚠ "${window.dsp(g, b, n)} ${nm}" 학생은 이미 자유수강권 대상자 명단에 등록되어 있습니다.\n중복 등록하면 지원시점 설정이 무시될 수 있으니, 기존 항목의 "지원 시점 수동 조작" 버튼을 이용해 주세요.`);
        return;
    }
    window.commitState(() => {
        window.F.push({g, b, n, name:nm, startQ:window.num(window.val('f_sq')), startSess:window.num(window.val('f_ss'))-1, courses:{} });
    }, null, `자유수강권 대상자 [${nm}] 등록`);
    ['f_n','f_nm'].forEach(id => { if(window.$(id)) window.$(id).value = ''; });
    if(window.$('f_n')) window.$('f_n').focus();
};

window.delF = function(i) { const nm = window.F[i]?.name || ''; window.commitState(() => { window.F.splice(i,1); }, null, `자유수강권 대상자 [${nm}] 삭제`); };

// 💡 addFree()에 중복 검사가 없던 예전 버전에서 이미 생성된 중복 항목을 정리하는 도구.
//    엔진은 항상 첫 항목만 읽으므로, 나중 항목에 걸어둔 지원시점/전입조정 설정이 조용히 무시되고 있었을 수 있다.
window.checkDuplicateFree = async function() {
    const groups = {};
    window.F.forEach((f, i) => {
        const k = window.uid(f.g, f.b, f.n, f.name);
        (groups[k] = groups[k] || []).push(i);
    });
    const dupGroups = Object.values(groups).filter(idxs => idxs.length > 1);

    if (dupGroups.length === 0) {
        window.showToast('중복 등록된 자유수강권 대상자가 없습니다.');
        return;
    }

    const detail = dupGroups.map(idxs => {
        const f0 = window.F[idxs[0]];
        return `- ${f0.name}(${window.dsp(f0.g, f0.b, f0.n)}) : ${idxs.length}건 중복`;
    }).join('\n');
    const msg = `자유수강권 명단에서 중복 등록된 학생 ${dupGroups.length}명을 찾았습니다.\n\n${detail}\n\n각 학생의 여러 등록 항목을 하나로 합칩니다(지원시점·전입 조정 잔액 등 실제로 설정된 값은 보존됩니다). 계속할까요?`;
    if (!(await window.showConfirm(msg))) return;

    window.commitState(() => {
        const toRemove = [];
        dupGroups.forEach(idxs => {
            const keep = window.F[idxs[0]];
            idxs.slice(1).forEach(i => {
                const dup = window.F[i];
                if (dup.courses) Object.assign(keep.courses, dup.courses);
                if (dup.transFreeAmt !== undefined) keep.transFreeAmt = dup.transFreeAmt;
                toRemove.push(i);
            });
        });
        toRemove.sort((a, b) => b - a).forEach(i => window.F.splice(i, 1));
    }, null, `자유수강권 중복 등록 ${dupGroups.length}건 정리`);

    window.showAlert(`✅ 중복 등록 ${dupGroups.length}건을 정리했습니다.`);
};

// 💡 "지원 시점 수동 조작" 모달이 강좌 한 줄에 미리 선택해 둘 기본값.
//    모달을 그릴 때(changeFreeStart)와 "이 강좌 값이 기본값에서 바뀌었나"를 판정할 때(saveFreeStart)가
//    반드시 같은 기준을 써야 한다. 예전엔 같은 식을 양쪽에 복사해 뒀다가 실제로 갈라졌으므로,
//    이제 두 곳 모두 이 함수 하나만 부른다.
//
//    규칙(2026-09-21 확정):
//      · 이 강좌를 학생 지원시작 분기보다 늦게 듣기 시작했다면 → 그 강좌 첫 수강분기의 "1차수 1시수부터".
//        강좌가 열리기도 전에 지원이 시작될 수는 없으니 분기를 뒤로 미는데, 이때 차수까지 밀면
//        아무도 입력한 적 없는 시점(예: 3분기 3차수)이 만들어져 엔진 계산과 어긋난다.
//        엔진은 override가 없는 강좌를 학생 시작시점(startQ/startSess)으로 보는데, 그 값은 이 강좌
//        기준으로는 언제나 "개설 전"이라 결국 전액 대상이다. 그래서 1차수로 리셋해야 둘이 일치한다.
//      · 그 외에는 등록 화면에서 지정한 학생 시작 분기·차수를 그대로 쓴다.
window.freeCourseDefaultTiming = function(f, course, stuEnrolls) {
    const qs = stuEnrolls.filter(e => e.course === course).map(e => e.q);
    const startQ = f.startQ || 1;
    const firstQ = qs.length ? Math.min(...qs) : startQ;
    return (firstQ > startQ)
        ? { q: firstQ, s: 0, h: 1 }
        : { q: startQ, s: f.startSess || 0, h: 1 };
};

window.changeFreeStart = function(i) {
    const f = window.F[i]; window.curEditFreeIdx = i;
    if(window.$('fs_stuName')) window.$('fs_stuName').textContent = f.name + " 지원시점 설정";
    if(window.$('fs_reason')) window.$('fs_reason').value = f.reason || '';
    if(window.$('fs_eq')) window.$('fs_eq').value = String(f.endQ || f.startQ || 1);
    if(window.$('fs_es')) window.$('fs_es').value = String(f.endSess ?? f.startSess ?? 0);
    if(window.$('fs_eh')) window.$('fs_eh').value = (f.endHour != null) ? String(f.endHour) : '';
    window.toggleFsReason();
    f.courses = f.courses || {};
    const stuId = window.uid(f.g, f.b, f.n, f.name);
    const stuEnrolls = window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === stuId);
    const uniqueCourses = [...new Set(stuEnrolls.map(e => e.course))];
    let html = '';
    if (uniqueCourses.length === 0) {
        html = `<div class="text-muted small text-center py-4"><i class="bi bi-exclamation-circle fs-3 text-warning d-block mb-2 text-warning"></i>해당 학생이 현재 분기에 수강 중인 강좌 정보가 없습니다.<br>이전 단계인 <b>Step 2 (수강생 관리)</b>에서 명단이 먼저 올바르게 등록되었는지 확인해 주세요.</div>`;
    } else {
        uniqueCourses.forEach((cName) => {
            const qs = [...new Set(stuEnrolls.filter(e => e.course === cName).map(e => e.q))].sort((a,b)=>a-b);
            const cData = f.courses[cName] || window.freeCourseDefaultTiming(f, cName, stuEnrolls);
            html += `<div class="row g-2 align-items-center mb-2 pb-2 border-bottom fs-row" data-course="${cName.replace(/"/g, '&quot;')}"><div class="col-12 fw-bold text-primary small text-start">${cName} <span class="badge bg-secondary fw-normal" style="font-size:0.7em;" title="이 강좌를 실제로 수강한 분기">${qs.map(q=>q+'분기').join(',')} 수강</span></div><div class="col-4"><select class="form-select form-select-sm fs-q" onchange="window.updateFsRow(this)"><option value="1" ${cData.q==1?'selected':''}>1분기</option><option value="2" ${cData.q==2?'selected':''}>2분기</option><option value="3" ${cData.q==3?'selected':''}>3분기</option><option value="4" ${cData.q==4?'selected':''}>4분기</option></select></div><div class="col-4"><select class="form-select form-select-sm fs-s" data-selected="${cData.s}" onchange="window.updateFsRow(this)"></select></div><div class="col-4"><select class="form-select form-select-sm fs-h border-primary fw-bold" data-selected="${cData.h}"></select></div></div>`;
        });
    }
    if(window.$('fs_courseList')) window.$('fs_courseList').innerHTML = html;
    document.querySelectorAll('.fs-row').forEach(row => { window.updateFsRow(row.querySelector('.fs-q')); });
    if(window.mdlFreeStart) window.mdlFreeStart.show();
};

// 💡 구분(사유)이 '육아기근로시간단축'일 때만 지원 종료 시점 선택지를 보여준다.
window.toggleFsReason = function() {
    const isChildcare = window.$('fs_reason')?.value === 'CHILDCARE_REDUCED';
    if(window.$('fs_endWrap')) window.$('fs_endWrap').classList.toggle('d-none', !isChildcare);
};

// 💡 강좌마다 차수 개수(mh)가 다를 수 있어, "몇 차수부터" 선택지를 그 강좌·분기의 실제 차수 개수만큼 동적으로 만들어준다.
// (예전엔 1~3차수로 고정돼 있어 4차수 이상인 강좌는 선택 자체가 불가능했음)
window.updateFsSessOptions = function(el) {
    const row = el.closest('.fs-row'); const course = row.getAttribute('data-course');
    const q = window.num(row.querySelector('.fs-q').value);
    const sSelect = row.querySelector('.fs-s');
    const curS = sSelect.options.length ? window.num(sSelect.value) : (window.num(sSelect.getAttribute('data-selected')) || 0);
    const base = window.C[course]?.[q] || {mh: '4,4,4'};
    // 💡 [2026-12-09] 엔진의 지원시점(f.courses[강좌].s)은 휴강(0시수) 차수를 포함한 원래 순번이다. 예전엔 휴강을 빼고 세어
    //    "4,0,3"의 실제 3차수가 '2차수'(값 1)로 나왔고, 엔진은 값 1을 휴강 차수로 읽어 3차수를 처음부터 지원했다.
    //    휴강 차수는 지원을 시작할 수업이 없어 고르지 못하게 둔다.
    const mhArr = window.mhArrOf(base.mh);
    const maxSess = mhArr.length || 3;
    // 저장된 시작 차수가 휴강이면 그 뒤 첫 수업 차수를 고른다(휴강 차수부터 지원 = 다음 수업부터 지원과 같다)
    const want = Math.min(curS, maxSess - 1);
    const live = [...Array(maxSess).keys()].filter(i => mhArr[i] !== 0);
    const pick = live.find(i => i >= want) ?? live[live.length - 1];
    let options = '';
    for (let i = 0; i < maxSess; i++) {
        options += mhArr[i] === 0
            ? `<option value="${i}" disabled>${i + 1}차수 (휴강)</option>`
            : `<option value="${i}" ${i === pick ? 'selected' : ''}>${i + 1}차수</option>`;
    }
    sSelect.innerHTML = options;
};

window.updateFsRow = function(el) {
    window.updateFsSessOptions(el);
    window.updateFsHours(el);
};

window.updateFsHours = function(el) {
    const row = el.closest('.fs-row'); const course = row.getAttribute('data-course');
    const q = window.num(row.querySelector('.fs-q').value); const s = window.num(row.querySelector('.fs-s').value);
    const hSelect = row.querySelector('.fs-h'); const selectedH = window.num(hSelect.getAttribute('data-selected')) || 1;
    const base = window.C[course]?.[q] || {mh: '4,4,4'};
    const mhArr = window.mhArrOf(base.mh);   // 차수 선택지와 같은 원래 순번(휴강 포함)
    const maxH = mhArr[s] || 4;
    let options = '';
    for(let i=1; i<=maxH; i++) {
        options += `<option value="${i}" ${i===Math.min(selectedH, maxH) ? 'selected':''}>${i}시수부터~</option>`;
    }
    hSelect.innerHTML = options;
    hSelect.onchange = function() { this.setAttribute('data-selected', this.value); };
};

window.saveFreeStart = function() {
    if (window.curEditFreeIdx < 0) return;
    const nm = window.F[window.curEditFreeIdx]?.name || '';
    window.commitState(() => {
        const f = window.F[window.curEditFreeIdx]; f.courses = {};
        const reasonVal = window.$('fs_reason')?.value || '';
        if (reasonVal === 'CHILDCARE_REDUCED') {
            f.reason = 'CHILDCARE_REDUCED';
            f.endQ = window.num(window.$('fs_eq')?.value);
            f.endSess = window.num(window.$('fs_es')?.value);
            const ehVal = window.$('fs_eh')?.value || '';
            if (ehVal !== '') f.endHour = window.num(ehVal); else delete f.endHour;
        } else {
            delete f.reason; delete f.endQ; delete f.endSess; delete f.endHour;
        }
        const stuId = window.uid(f.g, f.b, f.n, f.name);
        const stuEnrolls = window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === stuId);
        document.querySelectorAll('.fs-row').forEach(row => {
            const course = row.getAttribute('data-course'); const q = window.num(row.querySelector('.fs-q').value);
            const s = window.num(row.querySelector('.fs-s').value); const h = window.num(row.querySelector('.fs-h').value);
            // 💡 기본값과 실제로 다르게 바뀐 강좌만 override로 기록한다. 모달을 그릴 때와 똑같은
            //    freeCourseDefaultTiming()으로 판정해야 한다 — 기준이 갈리면 모달만 열고 아무것도
            //    안 건드려도 "바뀐 것"으로 오인해 저장해버리고, 그 강좌 교재비가 의도치 않게
            //    항상 자부담으로 강제된다.
            const def = window.freeCourseDefaultTiming(f, course, stuEnrolls);
            if (q !== def.q || s !== def.s || h !== def.h) {
                f.courses[course] = { q, s, h };
            }
        });
    }, null, `자유수강권 [${nm}] 지원 시점 설정`);
    if(window.mdlFreeStart) window.mdlFreeStart.hide();
};

window.resetFreeStart = function() {
    if (window.curEditFreeIdx < 0) return;
    const nm = window.F[window.curEditFreeIdx]?.name || '';
    window.commitState(() => { window.F[window.curEditFreeIdx].courses = {}; }, null, `자유수강권 [${nm}] 지원 시점 초기화`);
    if(window.mdlFreeStart) window.mdlFreeStart.hide();
};

window.importFromPrevQuarter = function() {
    const targetQ = window.gQ; const prevQ = targetQ - 1;
    if (prevQ < 1) return window.showAlert('1분기는 이전 분기가 없으므로 가져올 수 없습니다.');
    const prevEnrolls = window.E.filter(e => e.q === prevQ);
    if (prevEnrolls.length === 0) return window.showAlert(`${prevQ}분기에 가져올 수강생 명단이 없습니다.`);
    const activeCoursesTargetQ = Object.keys(window.C).filter(c => window.C[c][targetQ] && window.C[c][targetQ].isActive !== false);
    if (activeCoursesTargetQ.length === 0) return window.showAlert(`🚨 ${targetQ}분기에 등록된(활성화된) 강좌가 없습니다. 1스텝에서 세팅해 주세요.`);
    const activeCoursesPrevQ = Object.keys(window.C).filter(c => window.C[c][prevQ] && window.C[c][prevQ].isActive !== false);

    const enrollsToImport = [];
    prevEnrolls.forEach(e => {
        const baseName = e.course.replace(/\([A-Za-z가-힣0-9]+\)$/, '').trim();
        const alreadyInTargetQ = window.E.some(x => x.q === targetQ && window.uid(x.g, x.b, x.n, x.name) === window.uid(e.g, e.b, e.n, e.name) && x.course.replace(/\([A-Za-z가-힣0-9]+\)$/, '').trim() === baseName);
        if (!alreadyInTargetQ) enrollsToImport.push(e);
    });
    if (enrollsToImport.length === 0) return window.showAlert(`🚨 ${prevQ}분기 수강생이 이미 현재 분기에 모두 존재합니다.\n명단을 다시 가져오시려면 현재 분기 명단을 [전체 비우기] 하신 후 시도해 주세요.`);

    let directCnt = 0, missingCnt = 0;
    window.commitState(() => {
        enrollsToImport.forEach(e => {
            const baseName = e.course.replace(/\([A-Za-z가-힣0-9]+\)$/, '').trim();
            const prevOptions = activeCoursesPrevQ.filter(c => c.replace(/\([A-Za-z가-힣0-9]+\)$/, '').trim() === baseName);
            const targetOptions = activeCoursesTargetQ.filter(c => c.replace(/\([A-Za-z가-힣0-9]+\)$/, '').trim() === baseName);
            let targetCourse = '미배정(누락)';
            if (activeCoursesTargetQ.includes(e.course) && prevOptions.length === targetOptions.length) { targetCourse = e.course; directCnt++; }
            else { missingCnt++; }
            if (targetCourse === '미배정(누락)') {
                window.E.push({ ...e, q: targetQ, course: targetCourse, oldQ: prevQ, oldCourse: e.course, cT: null, cB: null, rT: 0, rB: 0, mm: '부서 매칭 실패 (재배정 필요)', tMemo: '', bMemo: '', refunds: [], adjusts: [], auditLog: '엔진자동' });
            } else {
                window.E.push({ ...e, q: targetQ, course: targetCourse, cT: null, cB: null, rT: 0, rB: 0, mm: '이전 분기에서 가져옴', tMemo: '', bMemo: '', refunds: [], adjusts: [], auditLog: '엔진자동' });
            }
        });
    }, null, `${prevQ}분기 명단을 ${targetQ}분기로 가져오기(${enrollsToImport.length}명)`);
    window.showAlert(`✅ 명단 불러오기 완료!\n\n(자동 배정: ${directCnt}명, 매칭 실패: ${missingCnt}명)\n※ 실패 학생은 [누락명단 관리]에서 배정해 주세요.`);
};

// 💡 [2026-11-27] 수강생 명단 양식의 선택 열: 연락처·귀가방법. 학생 정보일 뿐 금액 계산과는 무관하다.
//    머리글 이름을 몇 가지 허용하고, 빈 칸이면 아무것도 바꾸지 않는다(기존 값을 지우지 않음).
window.readContactCols = function(r) {
    const phone = window.normPhone(r['연락처'] || r['전화번호'] || r['휴대폰'] || r['휴대전화'] || '');   // 엑셀이 지운 앞자리 0 복구
    const goHome = String(r['귀가방법'] || r['귀가'] || r['하원'] || '').trim();
    return { phone, goHome };
};
// 등록 하나에 값 채우기. 바뀐 게 있으면 true.
window.applyContactCols = function(e, r) {
    let changed = false;
    if (r.phone && e.phone !== r.phone) { e.phone = r.phone; changed = true; }
    if (r.goHome && e.goHome !== r.goHome) { e.goHome = r.goHome; changed = true; }
    return changed;
};

// ==========================================================================
// 💡 [2026-11-27] 명단 확인·수정 모달
//   업로드 직후 자동으로 열려 결과(신규·연락처 갱신·변경 없음·건너뛴 줄과 이유)를 보여 주고,
//   2스텝의 [명단 확인·연락처 수정] 버튼으로도 연다(그때는 지금 분기).
//   고칠 수 있는 칸은 금액과 무관한 연락처(학생 단위)·귀가방법(강좌별, 2026-12-01 사용자 결정)뿐이다(2026-11-27).
//   비고(적요 e.mm)는 정산 관련 내용으로 제한해 2스텝 명단에서만 다룬다 — 이 모달과 업로드 양식에서는 뺐다.
//   맨 위 강좌 목록을 누르면 그 강좌 수강생만 보인다(강좌별 확인).
//   학년·반·번호·이름은 학생을 구분하는 열쇠라 여기서 바꾸지 않는다 — 자유·초3 매칭과 환불·조정 이력이 끊길 수 있다.
//   마감된 분기에서도 고칠 수 있다(금액과 무관).
// ==========================================================================
// 저장 본체(화면과 분리 — 테스트가 직접 부른다).
//   stuEdits: [{ uid, phone?, goHome?, goHomeByCourse? }]  — 값이 있는 키만 바꾼다. 빈 문자열이면 그 칸을 지운다.
//             연락처(phone)는 학생 단위: 그 분기 그 학생의 모든 수강 등록에 같이 적용한다.
//             귀가방법은 강좌 단위(2026-12-01): goHomeByCourse = { 강좌명: 값 } 이면 그 강좌 등록에만.
//             (goHome 하나만 주면 예전처럼 모든 강좌에 — 화면은 더 이상 이렇게 보내지 않는다)
window.applyRosterEdits = function(q, stuEdits) {
    const setOrDel = (e, k, v) => { if (v) e[k] = v; else delete e[k]; };
    let nStu = 0;
    window.commitState(() => {
        (stuEdits || []).forEach(c => {
            let hit = false;
            window.E.forEach(e => {
                if (e.q !== q || window.uid(e.g, e.b, e.n, e.name) !== c.uid) return;
                if ('phone' in c) setOrDel(e, 'phone', window.normPhone(c.phone));
                if ('goHome' in c) setOrDel(e, 'goHome', String(c.goHome || '').trim());
                if (c.goHomeByCourse && e.course in c.goHomeByCourse) setOrDel(e, 'goHome', String(c.goHomeByCourse[e.course] || '').trim());
                hit = true;
            });
            if (hit) nStu++;
        });
    }, null, `명단 확인·수정(${q}분기): 연락처·귀가방법 ${(stuEdits || []).length}명`);
    return { nStu };
};

// 강좌별 확인용 목록: 강좌마다 수강 학생 수와, 이번 분기 연락처·귀가방법이 둘 다 없는 학생 수
window.rosterCourseStats = function(q) {
    const m = new Map();
    window.E.filter(e => e.q === q).forEach(e => {
        if (!m.has(e.course)) m.set(e.course, new Set());
        m.get(e.course).add(window.uid(e.g, e.b, e.n, e.name));
    });
    // 💡 [2026-12-01] '빠진 학생'은 그 강좌의 귀가방법(이번 분기 그 강좌 등록에 저장된 값)이 없는 학생.
    //    귀가방법은 강좌마다 다를 수 있어 다른 강좌 값으로 채워진 것으로 보지 않는다.
    const has = new Set(window.E.filter(e => e.q === q && e.goHome).map(e => `${e.course}|${window.uid(e.g, e.b, e.n, e.name)}`));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
        .map(([course, ids]) => ({ course, n: ids.size, missing: [...ids].filter(id => !has.has(`${course}|${id}`)).length }));
};

// 이번 분기(q)에는 없고 다른 분기 등록에만 있는 연락처·귀가방법. 칸마다 가장 최근 분기 값과 그 분기.
//   스마트 출석부·수강현황 종합은 이번 분기 값이 없으면 이 값을 쓴다(studentContact) — 확인창이 그걸 알려 주고 옮겨 담게 한다.
window.otherQuarterContact = function(g, b, n, name, q) {
    const nm = String(name || '').replace(/\s+/g, '');
    const mine = (window.E || []).filter(e => e.q !== q && e.g == g && e.b == b && e.n == n && String(e.name || '').replace(/\s+/g, '') === nm)
        .sort((x, y) => y.q - x.q);
    const pick = k => { const e = mine.find(x => x[k]); return e ? { v: k === 'phone' ? window.normPhone(e[k]) : String(e[k]), q: e.q } : null; };
    return { phone: pick('phone'), goHome: pick('goHome') };
};

window.rcState = null;
window.openRosterCheck = function(q, report = null) {
    window.rcState = { q, report, course: null, courses: [] };
    if (!window.rcModal && window.$('mdlRosterCheck') && typeof bootstrap !== 'undefined') {
        window.rcModal = new bootstrap.Modal(window.$('mdlRosterCheck'));
        // 저장하지 않은 수정이 있으면 닫기 전에 묻는다
        window.$('mdlRosterCheck').addEventListener('hide.bs.modal', ev => {
            if (window.rcForceClose || !window.rosterCheckDirty()) { window.rcForceClose = false; return; }
            ev.preventDefault();
            window.showConfirm('저장하지 않은 수정이 있습니다. 저장하지 않고 닫을까요?').then(ok => { if (ok) { window.rcForceClose = true; window.rcModal.hide(); } });
        });
    }
    window.renderRosterCheck();
    if (window.rcModal) window.rcModal.show();
};

window.renderRosterCheck = function() {
    const st = window.rcState; if (!st) return;
    const q = st.q, esc = window.escHtml;
    if (window.$('rcTitle')) window.$('rcTitle').textContent = `${q}분기 수강생 명단 확인·수정`;

    // ── 업로드 결과
    const rp = st.report;
    let rh = '';
    if (rp) {
        const modeNm = { CONTACT_ONLY: '연락처·귀가방법만 갱신(마감 분기)', NONE: '등록된 줄 없음' }[rp.mode] || '';
        const chip = (lbl, n, cls) => `<span class="badge ${cls} me-1">${lbl} ${n}건</span>`;
        rh += `<div class="alert ${rp.skipped.length ? 'alert-warning' : 'alert-success'} py-2 mb-2 small"><strong>업로드 결과</strong>${modeNm ? ` <span class="text-muted">(${modeNm})</span>` : ''} · `
            + chip('신규 등록', rp.added, 'bg-primary') + chip('연락처·귀가 갱신', rp.updated, 'bg-success') + chip('이미 등록(변경 없음)', rp.same, 'bg-secondary')
            + (rp.removed ? chip('파일에 없어 뺌', rp.removed, 'bg-dark') : '') + chip('건너뜀', rp.skipped.length, rp.skipped.length ? 'bg-danger' : 'bg-light text-secondary border');
        if (rp.skipped.length) {
            rh += `<div class="mt-2">아래 줄은 명단에 들어가지 않았습니다. 파일을 고쳐 다시 올리거나, 왼쪽 [개별 학생 등록]으로 추가하세요.</div>
                <div class="table-responsive mt-1" style="max-height:180px; overflow-y:auto;"><table class="table table-sm table-bordered bg-white mb-0 text-center align-middle" style="white-space:nowrap;">
                <thead class="table-light"><tr><th>시트</th><th>줄</th><th>이름</th><th>강좌명</th><th class="text-start">이유</th></tr></thead><tbody>`
                + rp.skipped.map(s => `<tr><td>${esc(s.sheet)}</td><td>${s.row}</td><td>${esc(s.name) || '-'}</td><td>${esc(s.course) || '-'}</td><td class="text-start" style="white-space:normal; min-width:220px;"><span class="text-danger">${esc(s.reason)}</span>${s.hint ? ` <span class="text-primary fw-bold">— ${esc(s.hint)}</span>` : ''}</td></tr>`).join('')
                + '</tbody></table></div>';
        }
        rh += '</div>';
    }
    if (window.$('rcReport')) window.$('rcReport').innerHTML = rh;

    // ── 학생 단위 명단
    const byStu = new Map();
    st.rowCourses = {};
    window.E.filter(e => e.q === q).forEach(e => {
        const id = window.uid(e.g, e.b, e.n, e.name);
        if (!byStu.has(id)) byStu.set(id, { id, g: e.g, b: e.b, n: e.n, name: e.name, list: [] });
        byStu.get(id).list.push(e);
    });
    const stus = [...byStu.values()].sort((a, b) => a.g - b.g || a.b - b.b || a.n - b.n || String(a.name).localeCompare(String(b.name)));
    const sameQ = (s, k) => { const e = s.list.find(x => x[k]); return e ? String(e[k]) : ''; };
    let nHas = 0, nOth = 0;
    const body = stus.map(s => {
        const ph = window.normPhone(sameQ(s, 'phone'));   // 예전에 0이 지워진 채 저장된 값도 바르게 보인다
        const gh = s.list.some(e => e.goHome);
        const other = window.otherQuarterContact(s.g, s.b, s.n, s.name, q);
        if (ph || gh) nHas++;
        // 이번 분기 칸이 비어 있고 다른 분기 값이 있으면, 칸 아래에 '3분기 값 사용 중: …' + [이번 분기로 가져오기]
        //   (예전에는 칸 안에 흐린 글씨로만 보여서 값이 들어 있는 것처럼 헷갈렸다 — 2026-11-27 사용자 지적)
        const oth = (cur, o) => {
            if (cur || !o) return '';
            nOth++;
            return `<div class="rc-oth small text-muted text-start mt-1" style="white-space:normal; line-height:1.3;" data-v="${esc(o.v)}">${o.q}분기 값 사용 중: <span class="text-dark">${esc(o.v)}</span> <button type="button" class="btn btn-link btn-sm p-0 align-baseline text-decoration-none" onclick="window.rcTake(this)">이번 분기로 가져오기</button></div>`;
        };
        // 💡 [2026-12-01] 귀가방법은 강좌마다 입력칸 하나(강좌별 저장). 다른 분기 안내는 같은 강좌 값만.
        // 💡 [2026-12-09] 강좌마다 칸 하나: 위에 강좌명, 아래에 귀가방법(사용자 요청). 예전에는 '수강 강좌' 열과
        //    귀가방법 칸 앞에 강좌명이 두 번 나왔고, 칸 앞 강좌명은 폭이 좁아 잘렸다.
        const ghCells = s => {
            const list = s.list.slice().sort((a, b) => a.course.localeCompare(b.course));
            const cells = list.map(e => {
                const v = String(e.goHome || '');
                const o = window.otherQuarterGoHome(e);
                return `<div class="rc-ghrow" data-course="${esc(e.course)}" style="width:160px;">`
                    + `<span class="badge rc-cb ${e.course === '미배정(누락)' ? 'bg-warning text-dark' : 'bg-light text-dark border'} d-block text-start text-truncate mb-1" title="${esc(e.course)}" data-course="${esc(e.course)}">${esc(e.course)}</span>`
                    + `<input class="form-control form-control-sm rc-gh" data-orig="${esc(v)}" value="${esc(v)}" oninput="window.markRosterDirty(); window.rcGhFillToggle(this)">${oth(v, o)}</div>`;
            }).join('');
            // 💡 [2026-12-09] 채울 값과 빈 칸이 둘 다 있을 때만 보인다(예전에는 강좌가 둘 이상이면 다 채워져 있어도 떴다 — 사용자 지적).
            //    입력하는 동안에도 rcGhFillToggle이 다시 판단한다.
            const filled = list.filter(e => String(e.goHome || '').trim()).length;
            const canFill = filled > 0 && filled < list.length;
            return `<div class="d-flex flex-wrap gap-2">${cells}</div>` + (list.length > 1 ? `<button type="button" class="btn btn-link btn-sm p-0 mt-1 text-decoration-none rc-ghfill${canFill ? '' : ' d-none'}" onclick="window.rcFillGoHome(this)" title="이 학생의 첫 번째로 채워진 귀가방법을 빈 강좌 칸에 넣습니다(저장은 [저장]으로)">빈 강좌 칸 같은 값으로 채우기</button>` : '');
        };
        const cs = s.list.map(e => e.course).sort((a, b) => a.localeCompare(b));
        st.rowCourses[s.id] = cs;      // 강좌별 보기용. 속성에 넣지 않고 메모리에 둔다(강좌명이 그대로 비교되게)
        return `<tr data-uid="${esc(s.id)}" data-search="${esc(`${s.g}-${s.b}-${s.n} ${s.name} ${cs.join(' ')}`)}" data-has="${ph || gh ? 1 : 0}">`
            + `<td class="text-nowrap">${window.dsp(s.g, s.b, s.n)}</td><td class="fw-bold text-nowrap">${esc(s.name)}${window.homonymBadge(s.name)}</td>`
            + `<td><input class="form-control form-control-sm rc-ph" style="min-width:130px;" data-orig="${esc(ph)}" value="${esc(ph)}" oninput="window.markRosterDirty()">${oth(ph, other.phone)}</td>`
            + `<td class="text-start">${ghCells(s)}</td></tr>`;
    }).join('');
    if (window.$('rcBody')) window.$('rcBody').innerHTML = body || `<tr><td colspan="4" class="py-5 text-muted">${q}분기에 등록된 수강생이 없습니다.</td></tr>`;
    if (window.$('rcSummary')) window.$('rcSummary').textContent = `학생 ${stus.length}명 · 수강 ${stus.reduce((a, s) => a + s.list.length, 0)}건 · 연락처·귀가방법 있는 학생 ${nHas}명`;
    // ── 강좌별 확인: 강좌 목록(누르면 그 강좌 수강생만). 저장 뒤 다시 그릴 때도 고른 강좌는 유지한다.
    st.courses = window.rosterCourseStats(q);
    if (st.course && !st.courses.some(c => c.course === st.course)) st.course = null;
    if (window.$('rcCourses')) {
        const btn = (i, label, n, miss) => `<button type="button" class="btn btn-sm py-0 px-2 rc-chip" data-i="${i}" onclick="window.pickRosterCourse(${i})">${label} <span class="opacity-75">${n}</span>${miss ? ` <span class="badge bg-danger ms-1" title="연락처·귀가방법 없는 학생">${miss}</span>` : ''}</button>`;
        window.$('rcCourses').innerHTML = (stus.length ? btn(-1, '전체', stus.length + '명', stus.length - nHas) : '')
            + st.courses.map((c, i) => btn(i, esc(c.course), c.n, c.missing)).join('');
    }
    if (window.$('rcSearch')) window.$('rcSearch').value = '';
    if (window.$('rcOnlyMissing')) window.$('rcOnlyMissing').checked = false;
    if (window.$('rcTakeAllBtn')) window.$('rcTakeAllBtn').classList.toggle('d-none', nOth === 0);
    window.filterRosterCheck();
    window.markRosterDirty();
};

// [이번 분기로 가져오기]: 칸에 채우기만 한다. 저장은 [저장]으로 한꺼번에(다른 줄에서 고치던 내용이 날아가지 않게).
window.rcTake = function(btn) {
    const box = btn.closest('.rc-oth'), inp = box && box.parentElement.querySelector('input');
    if (!inp || inp.value.trim()) return;
    inp.value = box.dataset.v;
    window.markRosterDirty();
};
// 위쪽 [다른 분기 값 모두 가져오기]: 지금 보이는 줄(강좌·검색 거름 반영)의 빈 칸을 모두 채운다.
window.rcTakeAll = function() {
    document.querySelectorAll('#rcBody tr[data-uid]').forEach(tr => {
        if (tr.style.display === 'none') return;
        tr.querySelectorAll('.rc-oth button').forEach(b => window.rcTake(b));
    });
};

// [빈 강좌 칸 같은 값으로 채우기]: 그 학생 줄에서 처음 채워진 귀가방법을 빈 칸에 넣는다(사람이 누를 때만)
window.rcFillGoHome = function(btn) {
    const td = btn.closest('td'); if (!td) return;
    const ins = [...td.querySelectorAll('.rc-gh')];
    const v = (ins.find(i => i.value.trim()) || {}).value;
    if (!v) return;
    ins.forEach(i => { if (!i.value.trim()) i.value = v.trim(); });
    window.markRosterDirty();
    window.rcGhFillToggle(btn);
};
// [빈 강좌 칸 같은 값으로 채우기]는 그 학생 칸 중 채워진 것과 빈 것이 둘 다 있을 때만 보인다
window.rcGhFillToggle = function(el) {
    const td = el && el.closest && el.closest('td'), btn = td && td.querySelector('.rc-ghfill');
    if (!btn) return;
    const vs = [...td.querySelectorAll('.rc-gh')].map(i => !!i.value.trim());
    btn.classList.toggle('d-none', !(vs.includes(true) && vs.includes(false)));
};

window.pickRosterCourse = function(i) {
    const st = window.rcState; if (!st) return;
    st.course = i >= 0 && st.courses[i] ? st.courses[i].course : null;
    window.filterRosterCheck();
};

// 강좌·검색·'연락처 없는 학생만'은 다시 그리지 않고 줄을 숨긴다(입력 중인 수정이 날아가지 않게)
window.filterRosterCheck = function() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    const course = window.rcState?.course || null;
    const kw = String(window.$('rcSearch')?.value || '').trim();
    const only = !!window.$('rcOnlyMissing')?.checked;
    let shown = 0;
    document.querySelectorAll('#rcBody tr[data-uid]').forEach(tr => {
        const ok = (!course || (window.rcState.rowCourses[tr.dataset.uid] || []).includes(course)) && (!kw || tr.dataset.search.includes(kw)) && (!only || tr.dataset.has === '0');
        tr.style.display = ok ? '' : 'none';
        if (ok) shown++;
        tr.querySelectorAll('.rc-ghrow').forEach(d => { d.style.display = !course || d.dataset.course === course ? '' : 'none'; });
        tr.querySelectorAll('.rc-ghfill').forEach(b => { b.style.display = course ? 'none' : ''; });
    });
    const ci = course ? (window.rcState.courses || []).findIndex(c => c.course === course) : -1;
    document.querySelectorAll('#rcCourses .rc-chip').forEach(b => {
        const on = Number(b.dataset.i) === ci;
        b.className = `btn btn-sm py-0 px-2 rc-chip ${on ? 'btn-success' : 'btn-outline-secondary'}`;
    });
    document.querySelectorAll('#rcBody .rc-cb').forEach(b => {
        const on = course && b.dataset.course === course;
        b.classList.toggle('bg-success', !!on); b.classList.toggle('text-white', !!on);
        if (b.dataset.course !== '미배정(누락)') { b.classList.toggle('bg-light', !on); b.classList.toggle('text-dark', !on); }
    });
    if (window.$('rcCourseNote')) window.$('rcCourseNote').textContent = course ? `'${course}' 수강생 ${shown}명을 보고 있습니다. 귀가방법은 이 강좌에만 저장되고, 연락처는 그 학생의 이번 분기 다른 강좌에도 함께 저장됩니다.` : '';
};

window.collectRosterEdits = function() {
    const stuEdits = [];
    document.querySelectorAll('#rcBody tr[data-uid]').forEach(tr => {
        const ph = tr.querySelector('.rc-ph');
        const c = { uid: tr.dataset.uid };
        if (ph && ph.value.trim() !== ph.dataset.orig) c.phone = ph.value.trim();
        tr.querySelectorAll('.rc-ghrow').forEach(d => {
            const gh = d.querySelector('.rc-gh');
            if (gh && gh.value.trim() !== gh.dataset.orig) (c.goHomeByCourse = c.goHomeByCourse || {})[d.dataset.course] = gh.value.trim();
        });
        if ('phone' in c || c.goHomeByCourse) stuEdits.push(c);
    });
    return { stuEdits };
};
window.rosterCheckDirty = function() { return window.collectRosterEdits().stuEdits.length > 0; };
window.markRosterDirty = function() {
    const n = window.collectRosterEdits().stuEdits.length;
    // 칸에 값이 들어가면 '○분기 값 사용 중' 줄은 숨긴다(이번 분기 값이 우선이므로 더는 사실이 아니다)
    if (typeof document !== 'undefined' && document.querySelectorAll) {
        let left = 0;
        document.querySelectorAll('#rcBody .rc-oth').forEach(box => {
            const inp = box.parentElement.querySelector('input');
            const empty = !(inp && inp.value.trim());
            box.style.display = empty ? '' : 'none';
            if (empty) left++;
        });
        const all = window.$('rcTakeAllBtn');
        if (all) { all.disabled = left === 0; all.innerHTML = `<i class="bi bi-box-arrow-in-down"></i> 다른 분기 값 모두 가져오기${left ? ` (${left}칸)` : ''}`; }
    }
    const btn = window.$('rcSaveBtn');
    if (btn) { btn.disabled = n === 0; btn.innerHTML = `<i class="bi bi-save"></i> 저장${n ? ` (${n}건)` : ''}`; }
};

window.saveRosterCheck = function() {
    const st = window.rcState; if (!st) return;
    const { stuEdits } = window.collectRosterEdits();
    if (!stuEdits.length) return;
    const r = window.applyRosterEdits(st.q, stuEdits);
    st.report = null;                      // 저장한 뒤에는 업로드 결과 대신 현재 명단만
    window.renderRosterCheck();
    if (window.showToast) window.showToast(`✅ 저장했습니다 (연락처·귀가방법 ${r.nStu}명)`);
    else window.showAlert(`✅ 저장했습니다 (연락처·귀가방법 ${r.nStu}명)`);
};

window.upEnroll = async function() {
    const fs = Array.from(window.$('fileEnroll').files); if (!fs.length) return; const q = window.gQ;   // 💡 [2026-12-14] 위쪽 분기(예전엔 따로 고르는 [적용분기])
    const locked = window.isQuarterLocked(q);
    window.pendingEnrollData = [];
    // 💡 [2026-11-27] 예전에는 강좌명이 안 맞거나 이름이 빈 줄을 말없이 버렸다. 이제 이유와 함께 모아 결과 모달에 보여 준다.
    //    row = 엑셀 줄 번호(1행이 머리글이라 데이터 첫 줄이 2). [작성안내] 시트처럼 '이름' 열이 아예 없는 시트는 명단이 아니므로 세지 않는다.
    //    [2026-11-27] 비고 열은 읽지 않는다. 비고(적요)는 정산 관련 내용으로 제한해 2스텝에서만 적는다(옛 양식에 비고가 있어도 무시).
    const skippedRows = [];
    window.pendingUploadSkipped = skippedRows;
    try {
        for (const f of fs) {
            const buf = await window.readFileAsArrayBuffer(f); const wb = XLSX.read(new Uint8Array(buf), {type:'array'});
            wb.SheetNames.forEach(sn => {
                const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], {defval:''}); if (rows.length === 0) return;
                const isUnified = rows[0].hasOwnProperty('강좌명');
                const isRoster = rows.some(r => r.hasOwnProperty('이름') || r.hasOwnProperty('성명'));
                if (!isRoster) return;
                rows.forEach((r, i) => {
                    const nm = String(r['이름']||r['성명']||'').trim();
                    const c = isUnified ? String(r['강좌명']||'').trim() : sn.trim();
                    const at = { sheet: sn, row: i + 2, name: nm, course: c };
                    if (!nm) { skippedRows.push({ ...at, reason: '이름이 비어 있음' }); return; }
                    if (!window.C[c]) {
                        const sug = c ? window.suggestCourses(c, q) : [];
                        skippedRows.push({ ...at, reason: isUnified ? (c ? '강좌명이 1스텝에 없음' : '강좌명이 비어 있음') : '시트 이름(강좌명)이 1스텝에 없음', hint: sug.length ? `혹시: ${sug.join(', ')}` : '' });
                        return;
                    }
                    // 💡 [2026-11-27] 그 분기에 운영하지 않는 강좌(1스텝에 그 분기 설정이 없거나 폐강)는 건너뛴다.
                    //    예전에는 통과해서 원가·지원·자부담이 모두 0원인 줄이 조용히 생겼다(요금 정보가 없으므로).
                    if (!window.isCourseOpen(c, q)) {
                        const qs = [1, 2, 3, 4].filter(x => window.isCourseOpen(c, x));
                        skippedRows.push({ ...at, reason: `강좌가 ${q}분기에 운영되지 않음`, hint: qs.length ? `1스텝 운영 분기: ${qs.join('·')}분기` : '1스텝에서 모든 분기 폐강' });
                        return;
                    }
                    const g=window.num(r['학년']), b=window.num(r['반']), n=window.num(r['번호']); window.pendingEnrollData.push({ q, g, b, n, name: nm, course: c, ...window.readContactCols(r) });
                });
            });
        }
    } catch (err) {
        window.$('fileEnroll').value = '';
        return window.showAlert(`❌ 엑셀 업로드 중 오류가 발생했습니다.\n\n${err?.message || err}\n\n파일이 손상되지 않았는지 확인해 주세요.`);
    }
    if(window.pendingEnrollData.length === 0) {
        window.$('fileEnroll').value = '';
        if (skippedRows.length && window.openRosterCheck && window.$('mdlRosterCheck')) return window.openRosterCheck(q, { mode: 'NONE', added: 0, updated: 0, same: 0, skipped: skippedRows });
        return window.showAlert('업로드할 유효한 명단이 없습니다. (강좌명이 1스텝에 등록된 강좌명과 정확히 일치하는지, 통합/강좌별 양식을 확인하세요)');
    }
    // 💡 [2026-11-27] 마감된 분기는 명단(금액)을 바꿀 수 없지만, 연락처·귀가방법은 금액과 무관하므로 그 두 칸만 채울 수 있다.
    if (locked) {
        const hasContact = window.pendingEnrollData.some(r => r.phone || r.goHome);
        if (!hasContact) { window.$('fileEnroll').value = ''; window.pendingEnrollData = []; return window.showAlert('🔒 해당 분기에 이미 마감된 차수가 있습니다.\n명단을 변경하거나 추가하려면 먼저 4스텝 위쪽의 잠긴 1차(🔒)를 눌러 이 분기 잠금을 모두 풀어 주세요(풀어서 바뀐 강사비는 다음 청구서에 정정분으로 실립니다).'); }
        if (!(await window.showConfirm(`🔒 ${q}분기는 마감된 차수가 있어 명단을 추가·변경할 수 없습니다.\n\n파일에 있는 연락처·귀가방법만 이미 등록된 학생에게 채워 넣을까요?\n(금액·환불·조정은 바뀌지 않습니다)`))) { window.$('fileEnroll').value = ''; window.pendingEnrollData = []; return; }
        return window.execEnrollUpload('CONTACT_ONLY');
    }
    // 💡 [2026-12-07] 예전에는 늘 [추가(병합)]·[덮어쓰기]를 물었다. 이제 '파일에 없는 기존 수강생'이 있을 때만,
    //    그 학생들을 보여 주며 뺄지 묻는다. 없으면(빈 장부·같은 명단 다시 올리기·새 학생만 추가) 바로 반영한다(되돌리기 가능).
    const plan = window.planEnrollUpload(window.pendingEnrollData);
    if (!window.mdlUpload || !plan.removable.length) return window.execEnrollUpload('APPEND');
    window.renderEnrollUploadAsk(plan);
    window.mdlUpload.show();
};

// 명단 업로드가 장부에 무엇을 바꾸는지 미리 센다(저장하지 않는다). 범위는 그 분기 + 파일에 들어 있는 강좌.
//   removable = 파일에 없는 기존 수강 중 뺄 수 있는 것, kept = 환불·조정 기록이 있어 빼지 않고 남기는 것
const enrollKey = r => `${r.q}_${r.course}_${window.uid(r.g, r.b, r.n, r.name)}`;
const enrollHasHistory = e => (e.adjusts && e.adjusts.length > 0) || (e.refunds && e.refunds.length > 0) || window.isQuarterLocked(e.q);
window.planEnrollUpload = function(pending) {
    const q = pending.length ? pending[0].q : window.gQ;
    const existing = new Set(window.E.map(enrollKey));
    const inFile = new Set(pending.map(enrollKey));
    const courses = new Set(pending.map(r => r.course));
    const missing = window.E.filter(e => e.q === q && courses.has(e.course) && !inFile.has(enrollKey(e)));
    return {
        q, added: [...inFile].filter(id => !existing.has(id)).length,
        removable: missing.filter(e => !enrollHasHistory(e)), kept: missing.filter(enrollHasHistory),
    };
};

window.renderEnrollUploadAsk = function(plan) {
    const esc = window.escHtml, MAX = 30;
    const who = list => list.slice(0, MAX).map(e => `${esc(e.name)}(${esc(e.course)})`).join(', ') + (list.length > MAX ? ` 외 ${list.length - MAX}건` : '');
    let h = `<p class="fw-bold mb-2">${plan.q}분기 명단을 반영합니다.</p>
        <ul class="small mb-3 ps-3"><li>새로 등록: <strong>${plan.added}건</strong></li></ul>
        <div class="alert alert-warning small py-2"><strong>파일에 없는 기존 수강 ${plan.removable.length}건</strong> <span class="text-muted">(파일에 들어 있는 강좌 기준)</span>: ${who(plan.removable)}
            <div class="mt-1">수강을 그만둔 학생이면 빼고, 파일에서 빠뜨린 것이면 남기세요.</div>
            ${plan.kept.length ? `<div class="mt-1 text-muted">※ 환불·조정 기록이 있는 ${plan.kept.length}건(${who(plan.kept)})은 어느 쪽을 골라도 남습니다.</div>` : ''}</div>
        <div class="d-grid gap-2"><button class="btn btn-primary fw-bold" onclick="execEnrollUpload('APPEND')">그대로 남기고 반영</button>
            <button class="btn btn-outline-danger" onclick="execEnrollUpload('DROP_MISSING')">파일에 없는 ${plan.removable.length}건은 빼고 반영</button>
            <button class="btn btn-link btn-sm text-secondary" onclick="cancelEnrollUpload()">취소</button></div>`;
    if (window.$('mdlEnrollUploadBody')) window.$('mdlEnrollUploadBody').innerHTML = h;
};
window.cancelEnrollUpload = function() {
    if (window.mdlUpload) window.mdlUpload.hide();
    window.$('fileEnroll').value = ''; window.pendingEnrollData = []; window.pendingUploadSkipped = [];
};

window.execEnrollUpload = function(mode) {
    if(window.mdlUpload) window.mdlUpload.hide();
    const q = window.pendingEnrollData.length > 0 ? window.pendingEnrollData[0].q : window.gQ; let added = 0, updated = 0, skipped = 0, same = 0, removed = 0;
    const skippedRows = window.pendingUploadSkipped || [];
    window.commitState(() => {
        // 💡 [2026-12-07] 파일에 없는 기존 수강만 뺀다(환불·조정 기록이 있으면 남긴다). 파일에 있는 기존 수강은 [추가]와 똑같이 그대로 둔다.
        //    (예전 [덮어쓰기]는 그 강좌 수강을 모두 지웠다가 파일로 다시 만들어, 파일에 있는 학생의 비고·개별공제까지 지워졌다.)
        if (mode === 'DROP_MISSING') {
            const drop = new Set(window.planEnrollUpload(window.pendingEnrollData).removable);
            window.E = window.E.filter(e => !drop.has(e));
            removed = drop.size;
        }
        // 💡 [2026-11-27] 이미 있는 등록은 건너뛰되, 파일에 연락처·귀가방법이 채워져 있으면 그 두 칸만 갱신한다(금액과 무관).
        const byId = new Map(window.E.map(e => [`${e.q}_${e.course}_${window.uid(e.g,e.b,e.n,e.name)}`, e]));
        window.pendingEnrollData.forEach(r => {
            const id = `${r.q}_${r.course}_${window.uid(r.g,r.b,r.n,r.name)}`;
            const cur = byId.get(id);
            if (cur) { if (window.applyContactCols(cur, r)) updated++; else same++; return; }
            if (mode === 'CONTACT_ONLY') { skipped++; skippedRows.push({ sheet: '', row: '', name: r.name, course: r.course, reason: '마감 분기라 새로 추가하지 않음' }); return; }
            const e = { q: r.q, g: r.g, b: r.b, n: r.n, name: r.name, course: r.course, cT: null, cB: null, rT: 0, rB: 0, mm: '', tMemo:'', bMemo:'', refunds: [], adjusts: [], auditLog: '엔진자동' };
            window.applyContactCols(e, r);
            window.E.push(e); byId.set(id, e); added++;
        });
    }, null, mode === 'CONTACT_ONLY' ? `수강생 연락처·귀가방법 업로드(${q}분기)` : `수강생 엑셀 업로드(${q}분기${removed ? `, 파일에 없는 ${removed}건 뺌` : ''})`);
    window.$('fileEnroll').value = ''; window.pendingEnrollData = []; window.pendingUploadSkipped = [];
    // 💡 [2026-11-27] 결과는 명단 확인·수정 모달로 보여 준다(무엇이 들어가고 무엇이 빠졌는지 + 바로 연락처·귀가방법 수정).
    if (window.openRosterCheck && window.$('mdlRosterCheck')) return window.openRosterCheck(q, { mode, added, updated, same, removed, skipped: skippedRows });
    if (mode === 'CONTACT_ONLY') return window.showAlert(`✅ 연락처·귀가방법 갱신: ${updated}건${skipped ? `\n(명단에 없는 ${skipped}건은 마감 분기라 추가하지 않았습니다)` : ''}`);
    window.showAlert(`✅ 명단 반영 완료 (신규 등록: ${added}건)${removed ? `\n파일에 없어 뺀 수강: ${removed}건` : ''}${updated ? `\n연락처·귀가방법 갱신: ${updated}건` : ''}`);
};

window.addEnroll = function() {
    if (!window.val('e_c')) { window.showAlert('⚠ 강좌를 선택해 주세요.'); if (window.$('e_c')) window.$('e_c').focus(); return; }
    if (!window.val('e_nm')) { window.showAlert('⚠ 이름을 입력해 주세요.'); if (window.$('e_nm')) window.$('e_nm').focus(); return; }
    const q = window.gQ; if (window.isQuarterLocked(q)) return window.showAlert('🔒 마감 분기입니다.');   // 위쪽 분기(2026-12-14, 예전엔 따로 고름)
    // 💡 [2026-11-27] 그 분기에 운영하지 않는 강좌면 막는다(요금 정보가 없어 0원 줄이 조용히 생긴다).
    //    2026-12-14부터 등록 분기는 위쪽 분기라 강좌 목록과 어긋날 일은 없지만, 폐강 등으로 남은 칸을 막는 안전장치로 둔다.
    if (!window.isCourseOpen(window.val('e_c'), q)) return window.showAlert(`⚠ '${window.val('e_c')}' 강좌는 ${q}분기에 운영되지 않습니다.\n1스텝에서 ${q}분기 운영 여부를 확인하거나 위쪽에서 분기를 바꿔 주세요.`);
    const nm = window.val('e_nm');
    // 💡 [2026-12-14] 연락처·귀가방법(선택). 금액과 무관한 학생 정보 — 엑셀 업로드·명단 확인 창과 같은 규칙:
    //    연락처는 학생 단위(그 분기 그 학생의 다른 강좌 등록에도), 귀가방법은 이 강좌 등록에만.
    //    연락처를 비워 두면 그 분기에 이미 적어 둔 그 학생의 연락처를 이어받는다.
    const phone = window.normPhone(window.val('e_phone') || ''), goHome = String(window.val('e_home') || '').trim();
    const ne = { q, g: window.num(window.val('e_g')), b: window.num(window.val('e_b')), n: window.num(window.val('e_n')), name: nm, course: window.val('e_c'), cT: null, cB: null, rT: 0, rB: 0, mm: '', tMemo:'', bMemo:'', refunds: [], adjusts: [], auditLog: '엔진자동' };
    const id = window.uid(ne.g, ne.b, ne.n, ne.name);
    const same = window.E.filter(e => e.q === q && window.uid(e.g, e.b, e.n, e.name) === id);
    window.commitState(() => {
        const ph = phone || (same.find(e => e.phone) || {}).phone;
        if (ph) ne.phone = ph;
        if (goHome) ne.goHome = goHome;
        if (phone) same.forEach(e => { e.phone = phone; });
        window.E.push(ne);
    }, null, `수강생 [${nm}] 개별 등록`);
    window.$('e_nm').value = ''; if (window.$('e_phone')) window.$('e_phone').value = ''; if (window.$('e_home')) window.$('e_home').value = '';
    window.$('e_n').focus();
};

window.delE = async function(i) {
    if(window.isQuarterLocked(window.E[i].q)) return window.showAlert('🔒 마감 변경 불가');
    const nm = window.E[i]?.name || '';
    if(await window.showConfirm('삭제하시겠습니까?')) { window.commitState(() => { window.E.splice(i,1); }, null, `수강생 [${nm}] 삭제`); }
};

window.clearCurrentQuarterEnrolls = async function() {
    const q = window.gQ; if (window.isQuarterLocked(q)) return window.showAlert(`🔒 ${q}분기에 마감된 차수가 있어 명단을 일괄 삭제할 수 없습니다.\n먼저 4스텝 위쪽의 잠긴 1차(🔒)를 눌러 잠금을 풀어 주세요.`);
    const currentEnrolls = window.E.filter(e => e.q === q); if (currentEnrolls.length === 0) return window.showAlert(`${q}분기에 삭제할 명단이 없습니다.`);
    const hasHistory = currentEnrolls.some(e => (e.adjusts && e.adjusts.length > 0) || (e.refunds && e.refunds.length > 0));
    let msg = `정말 ${q}분기의 수강생 명단(${currentEnrolls.length}건)을 전부 삭제하시겠습니까?`;
    if (hasHistory) { msg = `🚨 경고: 현재 ${q}분기 명단에 [조정]이나 [환불] 이력이 있는 학생이 포함되어 있습니다!\n일괄 삭제 시 이 소중한 회계 기록들도 모두 함께 영구 삭제됩니다.\n\n정말 ${q}분기 명단을 모조리 지우시겠습니까?`; }
    if (await window.showConfirm(msg)) {
        if (hasHistory && (await window.showPrompt('데이터를 강제로 지우시려면 "삭제"라고 입력해 주세요.')) !== '삭제') return window.showAlert('삭제가 취소되었습니다.');
        window.commitState(() => { window.E = window.E.filter(e => e.q !== q); }, null, `${q}분기 명단 전체 삭제(${currentEnrolls.length}건)`); window.showAlert(`✅ ${q}분기 명단이 깔끔하게 비워졌습니다.`);
    }
};

window.toggleQ = function(q) { window.f_eq = (window.f_eq === String(q)) ? 'ALL' : String(q); window.renderE(); };
window.toggleC = function(c) { window.f_ec = (window.f_ec === c) ? 'ALL' : c; window.renderE(); };

window.renderEFilters = function() {
    const el = window.$('tbMatrix'); if (!el) return;
    let cKeys = Object.keys(window.C).filter(c => {
        const isAct = window.C[c] && window.C[c][window.gQ] && window.C[c][window.gQ].isActive !== false;
        const hasStu = window.E.some(e => e.q === window.gQ && e.course === c);
        return isAct || hasStu;
    }).sort();
    const hasMissing = window.E.some(e => e.q === window.gQ && e.course === '미배정(누락)');
    if (hasMissing && !cKeys.includes('미배정(누락)')) cKeys.push('미배정(누락)');
    if (!cKeys.length) return el.innerHTML = "<tr><td class='text-muted py-2'>강좌 없음</td></tr>";
    
    const stat = {}; cKeys.forEach(c => stat[c] = {1:0,2:0,3:0,4:0,tot:0});
    const qTot = {1:0,2:0,3:0,4:0,tot:0};
    window.E.forEach(e => { if (stat[e.course]) { stat[e.course][e.q]++; stat[e.course].tot++; qTot[e.q]++; qTot.tot++; } });
    
    let h = `<thead class="table-light"><tr><th><button class="btn btn-sm btn-dark w-100" onclick="window.f_eq='ALL';window.f_ec='ALL';window.renderE();">전체</button></th>`;
    cKeys.forEach(c => {
        const btnClass = window.f_ec === c ? 'btn-primary fw-bold' : (c === '미배정(누락)' ? 'btn-outline-danger fw-bold' : 'btn-outline-primary');
        h += `<th><button class="btn btn-sm w-100 ${btnClass}" onclick="window.toggleC('${window.escAttr(c)}')">${window.escHtml(c)}</button></th>`;
    });
    h += `<th class="bg-secondary text-white">계</th></tr></thead><tbody>`;
    [1,2,3,4].forEach(q => {
        h += `<tr><td><button class="btn btn-sm w-100 ${window.f_eq===String(q)?'btn-primary fw-bold':'btn-outline-primary'}" onclick="window.setQTab(${q});">${q}분기</button></td>`;
        cKeys.forEach(c => {
            const cellClass = (window.f_eq===String(q)&&(window.f_ec==='ALL'||window.f_ec===c)) ? 'bg-primary bg-opacity-10 fw-bold' : '';
            const textClass = (c === '미배정(누락)' && stat[c][q] > 0) ? 'text-danger fw-bold' : '';
            h += `<td class="${cellClass} ${textClass}">${stat[c][q]||'-'}</td>`;
        });
        h += `<td class="fw-bold bg-light">${qTot[q]}</td></tr>`;
    });
    window.$('tbMatrix').innerHTML = h + `</tbody>`;
};

window.selectTransferStu = function(stuUid) {
    window.$('transMultiSelectArea').classList.add('d-none'); 
    const target = window.E.find(e => window.uid(e.g, e.b, e.n, e.name) === stuUid);
    if (!target) return;
    
    const isCho3 = window.isCho3Grade(target.g);
    const fInfo = window.F.find(f => window.uid(f.g, f.b, f.n, f.name) === stuUid);
    const isFree = !!fInfo;
    
    if(!isCho3 && !isFree) {
        window.$('transResultArea').innerHTML = `<div class="alert alert-danger py-2 small mb-0 fw-bold">❌ 이 학생은 초3 지원금 대상자도, 자유수강권 대상자도 아닙니다.</div>`;
        return;
    }

    // 💡 꼬리표 존재 여부 명확히 판별
    const hasTransFree = fInfo && fInfo.transFreeAmt !== undefined;
    const hasTransCho3 = isCho3 && target.transCho3Amt !== undefined;

    const curF_Amt = hasTransFree ? fInfo.transFreeAmt : window.SysSet.freeAnnual;
    const curC_Amt = hasTransCho3 ? target.transCho3Amt : window.SysSet.cho3Annual;

    let html = `<div class="card border-dark shadow-sm mb-2"><div class="card-header bg-dark text-white py-2 fw-bold"><i class="bi bi-person-check-fill"></i> ${window.escHtml(target.name)}${window.homonymBadge(target.name)} (${window.dsp(target.g, target.b, target.n)})</div><div class="card-body p-3">`;
    
    // 🎟️ 자유수강 폼 (명시적 스위치 토글 적용)
    if(isFree) {
        html += `
        <div class="mb-3 p-2 bg-success bg-opacity-10 border border-success rounded">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="badge bg-success fs-6">🎟️ 자유수강권 (대상)</span>
                <div class="form-check form-switch mb-0">
                    <input class="form-check-input bg-success border-success" type="checkbox" id="chkUseTransFree" ${hasTransFree ? 'checked' : ''} onchange="window.$('transFreeInput').disabled = !this.checked">
                    <label class="form-check-label small fw-bold text-success" for="chkUseTransFree">전입(조정) 적용</label>
                </div>
            </div>
            <div class="d-flex align-items-center gap-2">
                <span class="text-dark small fw-bold">▶ 연간 한도 조정 입력 (기본 60만 원):</span>
                <div class="input-group input-group-sm" style="width:140px;">
                    <input type="number" id="transFreeInput" class="form-control text-end fw-bold text-success" value="${curF_Amt}" ${hasTransFree ? '' : 'disabled'}>
                    <span class="input-group-text">원</span>
                </div>
            </div>
        </div>`;
    } else {
        html += `<div class="mb-3 p-2 bg-light border rounded opacity-50"><span class="badge bg-secondary mb-1">🎟️ 자유수강권 (대상아님)</span><input type="number" id="transFreeInput" class="form-control form-control-sm w-25" disabled value="0"></div>`;
    }

    // 🧒 초3지원 폼 (명시적 스위치 토글 적용)
    if(isCho3) {
        html += `
        <div class="mb-3 p-2 bg-primary bg-opacity-10 border border-primary rounded">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="badge bg-primary fs-6">🧒 초3 지원금 (대상)</span>
                <div class="form-check form-switch mb-0">
                    <input class="form-check-input bg-primary border-primary" type="checkbox" id="chkUseTransCho3" ${hasTransCho3 ? 'checked' : ''} onchange="window.$('transCho3Input').disabled = !this.checked">
                    <label class="form-check-label small fw-bold text-primary" for="chkUseTransCho3">전입(조정) 적용</label>
                </div>
            </div>
            <div class="d-flex align-items-center gap-2">
                <span class="text-dark small fw-bold">▶ 연간 한도 조정 입력 (기본 50만 원):</span>
                <div class="input-group input-group-sm" style="width:140px;">
                    <input type="number" id="transCho3Input" class="form-control text-end fw-bold text-primary" value="${curC_Amt}" ${hasTransCho3 ? '' : 'disabled'}>
                    <span class="input-group-text">원</span>
                </div>
            </div>
        </div>`;
    } else {
        html += `<div class="mb-3 p-2 bg-light border rounded opacity-50"><span class="badge bg-secondary mb-1">🧒 초3 지원금 (대상아님)</span><input type="number" id="transCho3Input" class="form-control form-control-sm w-25" disabled value="0"></div>`;
    }

    html += `<div class="text-end border-top pt-3"><button class="btn btn-danger fw-bold px-4 shadow" onclick="window.saveTransferAmt('${window.escAttr(stuUid)}')"><i class="bi bi-save"></i> 지원금 설정 저장 및 적용</button></div></div></div>`;
    
    window.$('transResultArea').innerHTML = html;
};

// 💡 꼬리표 명시적 통제 및 저장 로직
window.saveTransferAmt = async function(stuUid) {
    const chkFree = window.$('chkUseTransFree');
    const chkCho3 = window.$('chkUseTransCho3');
    const fInput = window.$('transFreeInput');
    const cInput = window.$('transCho3Input');
    const stuName = window.E.find(e => window.uid(e.g, e.b, e.n, e.name) === stuUid)?.name || stuUid;

    // 저장 전에 판정할 새 값을 먼저 정리해둔다(아래 실제 commitState 안의 판정과 동일해야 함).
    let amtFree = undefined;
    if (chkFree && chkFree.checked && fInput && fInput.value !== "") amtFree = window.num(fInput.value);
    let amtCho3 = undefined;
    if (chkCho3 && chkCho3.checked && cInput && cInput.value !== "") amtCho3 = window.num(cInput.value);

    // 💡 저장 전 미리보기(2026-09-22 추가): 이 학생이 이미 마감·동결로 확정한 사용액이
    //    새 한도보다 크면, 저장하는 순간 한도 초과로 잡힌다(core-rules.md 제5조 — 확정된
    //    회계는 소급해서 안 고침). 마감·동결분이 없으면 자부담으로 자연스럽게 흡수되므로
    //    이 검사에 아무것도 안 걸린다.
    const overPreview = (typeof window.previewTransferOverrun === 'function')
        ? window.previewTransferOverrun(stuUid, amtCho3, amtFree) : [];
    if (overPreview.length > 0) {
        const lines = overPreview.map(o => `· ${o.kind}: 이미 확정 ${window.fmt(o.used)}원 > 새 한도 ${window.fmt(o.cap)}원 → ${window.fmt(o.over)}원 초과`).join('\n');
        const proceed = await window.showConfirm(`🚨 [${stuName}] 학생은 이미 마감·동결로 확정된 금액이 있습니다.\n${lines}\n\n확정된 금액은 소급해서 줄어들지 않으므로, 이대로 저장하면 한도 초과 상태가 됩니다(4스텝 상단 배너에 경고로 표시됩니다).\n\n그래도 저장하시겠습니까?`);
        if (!proceed) return;
    }

    window.commitState(() => {
        // 1. 자유수강권 명시적 제어
        const fInfo = window.F.find(f => window.uid(f.g, f.b, f.n, f.name) === stuUid);
        if (fInfo) {
            if (amtFree !== undefined) {
                fInfo.transFreeAmt = amtFree;
            } else {
                delete fInfo.transFreeAmt; // 스위치가 꺼져있으면 꼬리표 영구 삭제
            }
        }

        // 2. 초3 지원금 명시적 제어
        window.E.forEach(e => {
            if (window.uid(e.g, e.b, e.n, e.name) === stuUid) {
                if (amtCho3 !== undefined) {
                    e.transCho3Amt = amtCho3;
                } else {
                    delete e.transCho3Amt; // 스위치가 꺼져있으면 모든 분기의 꼬리표 일괄 삭제
                }
            }
        });
    }, null, `전입생 [${stuName}] 지원금 한도 설정`);

    // (※ window.commitState 내부에서 window.save()가 자동으로 호출되어 DB에 즉시 영구 기록됩니다.)

    window.showAlert('✅ 전입생 한도 금액이 명시적으로 저장되었습니다.\n변경된 설정에 따라 장부가 즉시 재계산됩니다.');
    window.$('transResultArea').innerHTML = ''; window.$('transSearchInput').value = '';
    window.renderTransferList();
};



// 💡 공용: 자유수강권 학생의 "지원 시점"이 전체 강좌 공통인지, 강좌별로 다른지 계산.
//    renderF()의 명단 표시와 학생 통합 콘솔의 상세 정보 뱃지가 함께 사용한다.
window.getFreeStartInfo = function(f, stuId) {
    const myEnrolls = window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === stuId);
    const myCourseNames = [...new Set(myEnrolls.map(e => e.course))];
    let isMixed = false; let commonQ = f.startQ || 1; let commonS = f.startSess || 0; let commonH = 1;

    if (myCourseNames.length > 0) {
        const firstData = f.courses && f.courses[myCourseNames[0]] ? f.courses[myCourseNames[0]] : { q: f.startQ || 1, s: f.startSess || 0, h: 1 };
        commonQ = firstData.q; commonS = firstData.s; commonH = firstData.h || 1;
        for (let j = 1; j < myCourseNames.length; j++) {
            const cData = f.courses && f.courses[myCourseNames[j]] ? f.courses[myCourseNames[j]] : { q: f.startQ || 1, s: f.startSess || 0, h: 1 };
            if (cData.q !== commonQ || cData.s !== commonS || (cData.h || 1) !== commonH) { isMixed = true; break; }
        }
    } else if (Object.keys(f.courses || {}).length > 0) { isMixed = true; }

    const hasSusi = (commonQ > 1 || commonS > 0 || commonH > 1 || isMixed);
    return { isMixed, commonQ, commonS, commonH, hasSusi };
};

/* ==========================================================================
   💡 글로벌 전입생 뱃지 생성기
   ========================================================================== */
window.getTransferBadges = function(stuUid) {
    let badges = '';
    // 💡 표기 형식은 Step4 대상 뱃지(getTargetBadges)와 통일: "라벨(전입)", 육아기근로시간단축 구분은 [육아(전입)]로 표시.
    const fInfo = window.F.find(f => window.uid(f.g, f.b, f.n, f.name) === stuUid);
    if (fInfo && fInfo.transFreeAmt !== undefined) {
        const isChildcare = fInfo.reason === 'CHILDCARE_REDUCED';
        const label = isChildcare ? '육아' : '자유';
        badges += `<span class="badge text-danger fw-bold ms-1" style="font-size:0.7rem; border: 2px solid red;" title="${isChildcare ? '육아기 근로시간 단축' : '자유수강권'} 전입조정">${label}(전입)</span>`;
    }
    const eInfo = window.E.find(e => window.uid(e.g, e.b, e.n, e.name) === stuUid);
    if (eInfo && eInfo.transCho3Amt !== undefined) {
        badges += `<span class="badge text-danger fw-bold ms-1" style="font-size:0.7rem; border: 2px solid red;" title="초3지원금 전입조정">초3(전입)</span>`;
    }
    return badges;
};

// 💡 학생 통합 콘솔 전용: 표 안에 다 들어가지 않는 조정 내용(금액·기간)을 그대로 풀어서 보여준다.
//    Step2/Step4 표의 짧은 뱃지(getTransferBadges)와 달리, 여기는 공간 제약이 없는 콘솔 헤더이므로
//    "전입조정(300,000원)"처럼 실제 값을 노출해 담당자가 뱃지만 보고도 무엇이 조정됐는지 알 수 있게 한다.
window.getStuAdjustInfoChips = function(stuUid) {
    const fInfo = window.F.find(f => window.uid(f.g, f.b, f.n, f.name) === stuUid);
    const eInfo = window.E.find(e => window.uid(e.g, e.b, e.n, e.name) === stuUid);
    const qLbl = (q, s) => `${q}분기 ${(s || 0) + 1}차수`;
    let chips = '';

    if (eInfo && eInfo.transCho3Amt !== undefined) {
        chips += `<span class="badge badge-cho3" style="font-size:0.75rem;">초3 전입조정(${window.fmt(eInfo.transCho3Amt)}원)</span>`;
    }

    if (fInfo) {
        if (fInfo.transFreeAmt !== undefined) {
            chips += `<span class="badge badge-free" style="font-size:0.75rem;">자유 전입조정(${window.fmt(fInfo.transFreeAmt)}원)</span>`;
        }

        if (fInfo.reason === 'CHILDCARE_REDUCED') {
            const startTxt = qLbl(fInfo.startQ || 1, fInfo.startSess || 0);
            const endHTxt = (fInfo.endHour != null) ? ` ${fInfo.endHour}시수까지` : '';
            const endTxt = (fInfo.endQ != null) ? `${qLbl(fInfo.endQ, fInfo.endSess)}${endHTxt}` : '미지정';
            chips += `<span class="badge badge-childcare" style="font-size:0.75rem;">육아기간(${startTxt} ~ ${endTxt})</span>`;
        } else {
            const { isMixed, commonQ, commonS, commonH, hasSusi } = window.getFreeStartInfo(fInfo, stuUid);
            if (isMixed) {
                chips += `<span class="badge badge-free" style="font-size:0.75rem;">자유시점(강좌별 개별지정)</span>`;
            } else if (hasSusi) {
                const hStr = commonH > 1 ? ` ${commonH}시수부터` : '';
                chips += `<span class="badge badge-free" style="font-size:0.75rem;">자유시점(${qLbl(commonQ, commonS)}${hStr}~)</span>`;
            }
        }
    }

    return chips;
};

// 💡 2스텝으로 이동하는 헬퍼 함수
window.goToStep2 = function() {
    const btn = document.querySelector('#myTab button[data-bs-target="#step2"]');
    if(btn) btn.click();
};

/* ==========================================================================
   💡 2스텝 명단 렌더링 갱신 (전입 뱃지 표출 추가)
   ========================================================================== */
window.renderE = function() {
    window.renderEFilters(); if(!window.$('tbEnroll')) return;
    if(window.$('btnManageMissing')) {
        const missingCnt = window.E.filter(e => e.q === window.gQ && e.course === '미배정(누락)').length;
        if (missingCnt > 0) { window.$('btnManageMissing').classList.remove('d-none'); window.$('cnt_missing').innerText = missingCnt; }
        else { window.$('btnManageMissing').classList.add('d-none'); if (window.f_ec === '미배정(누락)') { window.f_ec = 'ALL'; window.renderEFilters(); } }
    }
    if(window.$('btnClearAllQ')) { window.f_ec === 'ALL' ? window.$('btnClearAllQ').classList.remove('d-none') : window.$('btnClearAllQ').classList.add('d-none'); }
    if(window.$('grpBatchActions')) { window.f_ec === 'ALL' ? window.$('grpBatchActions').classList.add('d-none') : window.$('grpBatchActions').classList.remove('d-none'); }

    const ls = window.E.map((e,i)=>({...e,_i:i})).filter(e => {
        if(window.f_eq !== 'ALL' && String(e.q) !== window.f_eq) return false;
        if(window.f_ec !== 'ALL' && e.course !== window.f_ec) return false;
        return true;
    }).sort((a,b) => {
        if (window.f_ec === '미배정(누락)') {
            const aOld = a.oldCourse || ''; const bOld = b.oldCourse || '';
            if (aOld !== bOld) return aOld.localeCompare(bOld);
        }
        return a.q - b.q || a.g - b.g || a.b - b.b || a.n - b.n || a.name.localeCompare(b.name);
    });
    
    // 안내 카드는 누를 이름이 있을 때만
    if (window.$('s2CardAdj')) window.$('s2CardAdj').classList.toggle('d-none', !ls.some(e => e.course !== '미배정(누락)'));
    // 💡 [2026-12-15] 조정은 수납요구서를 내기 전에 요금을 정하는 일이다. 낸 분기면 언제 냈는지와, 지금 조정할 수 있는 학생을 알린다.
    if (window.$('s2AdjStatus')) {
        const q = window.gQ, rec = typeof window.latestIssueFor === 'function' ? window.latestIssueFor(q, 'ENR') : null;
        const qs = window.E.filter(e => e.q === q && e.course !== '미배정(누락)');
        const open = rec && typeof window.adjustIssuedRec === 'function' ? qs.filter(e => !window.adjustIssuedRec(e)).length : rec ? 0 : qs.length;
        const day = rec ? String([].concat(rec.at || [])[0] || '').slice(5, 10).replace('-', '.') : '';
        window.$('s2AdjStatus').innerHTML = !rec
            ? `<i class="bi bi-info-circle"></i> 요금 조정은 <strong>${q}분기 수납요구서를 내기 전에</strong> 마칩니다. 낸 뒤에는 실린 학생을 조정할 수 없고, 돌려줄 돈은 4스텝에서 환불합니다.`
            : `<i class="bi bi-lock-fill"></i> <strong>${q}분기 수납요구서를 냈습니다</strong>${day ? `(${day} 발행)` : ''}. 실린 학생은 조정할 수 없습니다 — 돌려줄 돈이면 4스텝 환불, 잘못 냈으면 5스텝 [발행 취소].${open ? ` 낸 뒤 추가된 <strong>${open}건</strong>은 다음 발행 전까지 조정할 수 있습니다.` : ''}`;
    }
    if(window.$('cnt_e')) window.$('cnt_e').textContent = ls.length;
    if (ls.length === 0) {
        let msg = window.E.length === 0 ? `<i class="bi bi-emoji-smile fs-2 d-block mb-2 text-primary"></i>수강생 데이터가 비어 있습니다.<br><button class="btn btn-outline-primary btn-sm mt-3 fw-bold" onclick="document.querySelector('#myTab button[data-bs-target=\\'#step1\\']').click()">👉 1스텝 부서 세팅 먼저 확인하기</button>` : `<i class="bi bi-search fs-2 d-block mb-2 text-secondary"></i>조건에 맞는 수강생이 없습니다.`;
        window.$('tbEnroll').innerHTML = `<tr><td colspan="8" class="py-5 text-muted bg-light">${msg}</td></tr>`; return;
    }
    
    let h = `<thead class="table-light"><tr>`;
    if (window.f_ec !== 'ALL') h += `<th><input type="checkbox" id="chkAllE" onclick="window.toggleAllE(this)" class="form-check-input"></th>`;
    h += `<th>분기</th><th>학적/이름</th><th>강좌명</th><th>수강료</th><th>교재비</th><th>상세 증빙 적요</th><th>관리</th></tr></thead><tbody>`;

    // 💡 [버그 픽스] e.cT/e.cB는 등록 시점에 항상 null로 채워지는 자리표시자일 뿐, 실제 금액은
    // autoRunSet()이 계산해 window.Hs에 채워 넣는다(학생 팝업/강좌 팝업도 이걸 읽는다). 그런데
    // 이 표는 그걸 참조하지 않고 e.cT/e.cB를 그대로 찍고 있어서 늘 0으로 보였다. window.Hs를
    // 강좌·분기가 같은 등록(e)에 대응시켜 실제 계산값을 찾아 쓰도록 수정.
    // ls는 window.E를 {...e, _i:i}로 얕은 복사해서 만든 배열이라 참조가 원본과 다르므로,
    // Map 조회는 반드시 원본 window.E[e._i]로 해야 한다.
    const hByE = new Map(window.Hs.map(h => [h.e, h]));
    ls.forEach(e => {
        const hItem = hByE.get(window.E[e._i]);
        const locked = window.isQuarterLocked(e.q), rowCls = locked ? 'locked-row' : (e.course === '미배정(누락)' ? 'bg-danger bg-opacity-10' : '');
        const info = (e.adjusts?.length>0 ? `<span class="badge bg-warning text-dark me-1">조정</span>` : '') + (e.refunds?.length>0 ? `<span class="badge bg-danger">환불</span>` : '');
        let chkHtml = ''; if (window.f_ec !== 'ALL') chkHtml = `<td><input type="checkbox" class="form-check-input row-chk" value="${e._i}" ${locked?'disabled':''}></td>`;
        const isMissing = e.course === '미배정(누락)' && e.oldCourse;
        const qBadge = isMissing ? `<span class="badge bg-danger">${e.oldQ}분기(누락)</span>` : `<span class="badge bg-secondary">${e.q}분기</span>`;
        const cDisplay = isMissing ? `<span class="text-danger fw-bold"><i class="bi bi-arrow-right-circle-fill"></i> ${e.oldCourse}</span>` : `<span class="course-link" onclick="event.stopPropagation(); window.openCourseSummary('${window.escAttr(e.course)}', ${e.q})">${window.escHtml(e.course)}</span>`;
        
        // 💡 2스텝 글로벌 뱃지 적용
        const stuUid = window.uid(e.g, e.b, e.n, e.name);
        const transBadges = window.getTransferBadges(stuUid);
        const nameDisplay = isMissing ? `<span class="text-dark">${window.dsp(e.g,e.b,e.n)} ${window.escHtml(e.name)}</span>${window.homonymBadge(e.name)}` : `<span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(stuUid)}')">${window.dsp(e.g,e.b,e.n)} ${window.escHtml(e.name)}</span>${window.homonymBadge(e.name)} ${transBadges}`;

        h += `<tr class="${rowCls}">${chkHtml}<td>${qBadge}</td><td class="fw-bold">${nameDisplay}</td><td class="text-start">${cDisplay}</td><td class="text-primary fw-bold">${window.fmt(hItem ? hItem.sT : (e.cT||0))}</td><td class="text-success fw-bold">${window.fmt(hItem ? hItem.sB : (e.cB||0))}</td><td class="text-start" style="font-size:0.8rem;">${info} ${e.mm||''}</td><td><div class="btn-group"><button class="btn btn-sm btn-outline-primary py-0 fw-bold" onclick="window.openMoveModal([${e._i}])" ${locked?'disabled':''}>이동</button><button class="btn btn-sm btn-outline-danger py-0" onclick="window.delE(${e._i})" ${locked?'disabled':''}>삭제</button></div></td></tr>`;
    });
    window.$('tbEnroll').innerHTML = h + '</tbody>';
};

/* ==========================================================================
   💡 Step 3: 지원금(자유/초3) 통합 뷰 및 전입생 관리 콘솔 로직
   ========================================================================== */

window.routeToFilter = function(type) {
    // 💡 뱃지("자유수강: N명")를 눌렀으면 그 N명이 그대로 보여야 한다. 다른 스위치를 켜진 채로
    //    두면 교집합만 남아, 뱃지 숫자와 실제 목록 건수가 조용히 어긋난다.
    if (window.$('chkOnlyCustomFree')) window.$('chkOnlyCustomFree').checked = false;
    ['selFreeBal', 'selCho3Bal'].forEach(id => { if (window.$(id)) window.$(id).value = 'ALL'; });
    if (window.$('chkTransFree')) window.$('chkTransFree').checked = (type === 'FREE');
    if (window.$('chkTransCho3')) window.$('chkTransCho3').checked = (type !== 'FREE');
    window.$(type === 'FREE' ? 'free-tab' : 'cho3-tab').click();
    window.renderF();
};

// 💡 자유수강권 개별등록 폼의 "몇 차수부터" 기본값 선택지를 현재 등록된 강좌들의
// 실제 최대 차수 개수에 맞춰 동적으로 채워준다 (예전엔 1~3차수로 고정돼 4차수 이상 강좌를 못 골랐음).
window.populateFreeSessDefault = function () {
    const sel = window.$('f_ss'); if (!sel) return;
    let maxSess = 3;
    Object.keys(window.C).forEach(c => {
        Object.keys(window.C[c] || {}).forEach(q => {
            const m = window.mhArrOf(window.C[c][q]?.mh).length;   // 휴강 포함 원래 순번(엔진의 startSess와 같은 순번)
            if (m > maxSess) maxSess = m;
        });
    });
    const curVal = sel.value || '1';
    let options = '';
    for (let i = 1; i <= maxSess; i++) options += `<option value="${i}" ${String(i) === curVal ? 'selected' : ''}>${i}차수부터</option>`;
    sel.innerHTML = options;
};

// 💡 [2026-12-15] 3스텝 명단의 학생별 지원금 사용액·잔액.
//    사용액 = 이 학생의 모든 분기 등록에서 그 지원금으로 차감된 금액(환불 반영 뒤 최종) — 운영 보고서(app-report.js)와
//    한도 초과 검사(getBudgetOverruns)와 같은 식이다. 잔액 = 연간 지원금(전입생은 조정된 한도) − 사용액.
//    4분기 환불로 아낀 금액은 쓸 데가 없어 소멸하지만, 교육청 '학생별 지원 내역'의 잔액처럼 쓰지 않은 돈으로 센다.
window.supportUsage = function() {
    const out = {};
    (window.Hs || []).forEach(h => {
        const u = out[h.id] || (out[h.id] = { c: 0, f: 0 });
        u.c += (h.tc || 0) + (h.bc || 0) + (h.mc || 0);
        u.f += (h.tf || 0) + (h.bf || 0) + (h.mf || 0);
    });
    return out;
};
// 머리글을 눌러 정렬한다. 같은 머리글을 다시 누르면 순서가 뒤집히고, 세 번째에는 처음 순서(학적순)로 돌아간다.
window.S3_SORT = window.S3_SORT || { free: null, cho3: null };
window.sortS3 = function(tbl, key) {
    const cur = window.S3_SORT[tbl];
    window.S3_SORT[tbl] = !cur || cur.key !== key ? { key, dir: 1 } : cur.dir === 1 ? { key, dir: -1 } : null;
    window.renderF();
};
const s3Cmp = {
    hak: (a, b) => a.g - b.g || a.b - b.b || a.n - b.n || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name) || a.g - b.g || a.b - b.b || a.n - b.n,
    cap: (a, b) => a._cap - b._cap, used: (a, b) => a._used - b._used, bal: (a, b) => a._bal - b._bal,
};
const s3Sorted = (tbl, ls) => {
    const st = window.S3_SORT[tbl];
    if (!st) return ls.sort(s3Cmp.hak);
    return ls.sort((a, b) => st.dir * (s3Cmp[st.key](a, b)) || s3Cmp.hak(a, b));
};
const s3Th = (tbl, key, label, cls = '') => {
    const st = window.S3_SORT[tbl], on = st && st.key === key;
    const mark = on ? (st.dir === 1 ? '▲' : '▼') : '<span class="text-muted opacity-50">⇅</span>';
    return `<th class="${cls}" role="button" style="cursor:pointer; white-space:nowrap;" title="눌러서 정렬 (한 번 더 누르면 반대로, 세 번째는 학적순)" onclick="window.sortS3('${tbl}','${key}')">${label} <small>${mark}</small></th>`;
};
// 잔액 거르기: ALL 전체 / LEFT 잔액 남은 학생 / ZERO 다 쓴 학생(0원)
const s3BalOk = (sel, bal) => { const v = window.$(sel)?.value || 'ALL'; return v === 'ALL' || (v === 'LEFT' ? bal > 0 : bal <= 0); };

window.renderF = function() {
    window.populateFreeSessDefault();
    let freeHtml = ''; let cho3Html = '';
    let fTransCnt = 0, cTransCnt = 0;

    // 💡 대상학년 안내 문구는 SysSet.cho3Grades를 따라 매번 다시 그린다 (설정에서 학년을 바꾸면 즉시 반영).
    const gradeLabel = window.cho3GradeLabel();
    if (window.$('lblCho3GradeDesc')) window.$('lblCho3GradeDesc').innerText = gradeLabel;
    if (window.$('lblCho3GradeTitle')) window.$('lblCho3GradeTitle').innerText = gradeLabel;

    const baseFree = window.SysSet.freeAnnual; const baseCho3 = window.SysSet.cho3Annual;
    const chkOnlyCustomFree = window.$('chkOnlyCustomFree')?.checked;
    const chkTransFree = window.$('chkTransFree')?.checked;
    const chkTransCho3 = window.$('chkTransCho3')?.checked;
    const usage = window.supportUsage();

    // 🎟️ 자유수강권 명단
    const lsF = window.F.map((f, i) => {
        const stuId = window.uid(f.g, f.b, f.n, f.name);
        const { isMixed, commonQ, commonS, commonH, hasSusi } = window.getFreeStartInfo(f, stuId);
        const hasTrans = (f.transFreeAmt !== undefined);
        if (hasTrans) fTransCnt++;
        // 💡 "지원 시점 수동 조작" 필터가 잡아야 하는 건 기본값(1분기 1차수)에서 벗어난 학생 전부다.
        //    지원시점이 들어오는 경로가 세 갈래라 셋을 모두 봐야 한다 — 하나만 보면 필터가 조용히 빈 목록이 된다.
        //      ① 등록 화면(개별 등록 / 명단 엑셀의 시작분기·시작차수) → f.startQ / f.startSess  ⇒ hasSusi가 포착
        //      ② "지원 시점 수동 조작" 모달의 강좌별 override → f.courses
        //         (강좌끼리 값이 같으면 isMixed가 false, 학생 기본값과 같으면 hasSusi도 false라 둘 다 놓친다.
        //          그래서 키 개수로 "모달에서 손댄 적이 있는가"를 직접 본다.)
        //      ③ 육아기근로시간단축의 지원 종료 시점 → f.reason / f.endQ
        //    ⚠ 2026-09-21까지 ②의 isMixed만 보고 있었다. 실 운영 데이터는 f.courses가 0명이라
        //      필터를 켜면 언제나 "대상자가 없습니다"가 떴고, ①로 지정된 16명이 통째로 빠져 있었다.
        const isCustomTiming = hasSusi
            || Object.keys(f.courses || {}).length > 0
            || f.reason === 'CHILDCARE_REDUCED';

        const cap = hasTrans ? f.transFreeAmt : baseFree, used = (usage[stuId] || {}).f || 0;
        return {...f, _i: i, _isMixed: isMixed, _isCustomTiming: isCustomTiming, _cQ: commonQ, _cS: commonS, _cH: commonH, _hasSusi: hasSusi, _hasTrans: hasTrans, _stuId: stuId, _cap: cap, _used: used, _bal: cap - used};
    }).filter(f => {
        if (chkOnlyCustomFree && !f._isCustomTiming) return false;
        if (chkTransFree && !f._hasTrans) return false;
        if (!s3BalOk('selFreeBal', f._bal)) return false;
        return true;
    });
    s3Sorted('free', lsF);

    if (lsF.length === 0) {
        freeHtml = `<tr><td colspan="7" class="py-5 text-muted bg-light">조건에 맞는 자유수강권 대상자가 없습니다.</td></tr>`;
    } else {
        freeHtml = `<thead class="table-light"><tr>${s3Th('free','hak','학적')}${s3Th('free','name','이름')}${s3Th('free','cap','연간 지원금')}${s3Th('free','used','사용액')}${s3Th('free','bal','잔액','table-success')}<th class="table-warning">지원 시점 수동 조작</th><th>관리</th></tr></thead><tbody>` + lsF.map(f => {
            let btnClass = "btn-outline-secondary"; let btnText = "1분기(기본) ⚙️";
            if (f._isMixed) { btnClass = "btn-warning text-dark shadow-sm"; btnText = "강좌별 개별지정 ✏️"; }
            else if (f._hasSusi) { btnClass = "btn-primary shadow-sm text-white"; const hStr = f._cH > 1 ? ` ${f._cH}시수` : ''; btnText = `${f._cQ}분기 ${f._cS+1}차수${hStr} 시작 ⚙️`; }
            if (f.reason === 'CHILDCARE_REDUCED' && f.endQ != null) {
                btnClass = "btn-info text-white shadow-sm";
                const endHStr = f.endHour != null ? ` ${f.endHour}시수까지` : '';
                btnText = `${btnText.replace(' ⚙️', '')} ~ ${f.endQ}분기 ${f.endSess+1}차수${endHStr} 종료 ⚙️`;
            }

            let nmBadge = f._hasTrans ? `<span class="badge bg-success ms-1" style="font-size:0.7rem;">전입(자유)</span>` : '';
            if (f.reason === 'CHILDCARE_REDUCED') nmBadge += ` <span class="badge bg-info ms-1" style="font-size:0.7rem;">${window.FREE_REASON_LABELS.CHILDCARE_REDUCED}</span>`;
            const capStr = f._hasTrans ? `<span class="text-danger fw-bold" title="전입 등으로 조정된 한도입니다">${window.fmt(f._cap)}</span>` : `<span class="text-secondary fw-bold">${window.fmt(f._cap)}</span>`;
            const balStr = f._bal <= 0 ? `<span class="text-muted fw-bold">${window.fmt(f._bal)}</span>` : `<span class="text-success fw-bold">${window.fmt(f._bal)}</span>`;

            return `<tr><td>${window.dsp(f.g,f.b,f.n)}</td><td class="fw-bold"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(f._stuId)}')">${window.escHtml(f.name)}</span>${window.homonymBadge(f.name)} ${nmBadge}</td><td>${capStr}</td><td>${window.fmt(f._used)}</td><td class="bg-success bg-opacity-10">${balStr}</td><td class="bg-warning bg-opacity-10"><button class="btn btn-sm ${btnClass} rounded-pill py-0 px-3 fw-bold" onclick="window.changeFreeStart(${f._i})" title="클릭하여 지원 시점 변경" style="font-size:0.8rem;">${btnText}</button></td><td><button class="btn btn-sm btn-outline-danger py-0 bg-white" onclick="window.delF(${f._i})">삭제</button></td></tr>`;
        }).join('') + `</tbody>`;
    }

    // 🧒 초3 지원금 명단
    const uniqueCho3 = {};
    window.E.forEach(e => {
        if (window.isCho3Grade(e.g)) {
            const stuId = window.uid(e.g, e.b, e.n, e.name);
            if (!uniqueCho3[stuId]) uniqueCho3[stuId] = { g: e.g, b: e.b, n: e.n, name: e.name, transCho3Amt: e.transCho3Amt, _stuId: stuId };
            else if (e.transCho3Amt !== undefined) uniqueCho3[stuId].transCho3Amt = e.transCho3Amt;
        }
    });

    const lsC = Object.values(uniqueCho3).map(c => {
        const hasTrans = c.transCho3Amt !== undefined;
        if (hasTrans) cTransCnt++;
        const cap = hasTrans ? c.transCho3Amt : baseCho3, used = (usage[c._stuId] || {}).c || 0;
        return { ...c, _hasTrans: hasTrans, _cap: cap, _used: used, _bal: cap - used };
    }).filter(c => {
        if (chkTransCho3 && !c._hasTrans) return false;
        if (!s3BalOk('selCho3Bal', c._bal)) return false;
        return true;
    });
    s3Sorted('cho3', lsC);

    if (lsC.length === 0) {
        cho3Html = `<tr><td colspan="6" class="py-5 text-muted bg-light">조건에 맞는 초등학교 ${gradeLabel} 대상자가 없습니다.</td></tr>`;
    } else {
        cho3Html = `<thead class="table-light"><tr>${s3Th('cho3','hak','학적')}${s3Th('cho3','name','이름')}${s3Th('cho3','cap','연간 지원금')}${s3Th('cho3','used','사용액')}${s3Th('cho3','bal','잔액','table-primary')}<th class="table-secondary">상태</th></tr></thead><tbody>` + lsC.map(c => {
            const nmBadge = c._hasTrans ? `<span class="badge bg-primary ms-1" style="font-size:0.7rem;">전입(초3)</span>` : '';
            const capStr = c._hasTrans ? `<span class="text-danger fw-bold" title="전입 등으로 조정된 한도입니다">${window.fmt(c._cap)}</span>` : `<span class="text-secondary fw-bold">${window.fmt(c._cap)}</span>`;
            const balStr = c._bal <= 0 ? `<span class="text-muted fw-bold">${window.fmt(c._bal)}</span>` : `<span class="text-primary fw-bold">${window.fmt(c._bal)}</span>`;
            const statusTxt = c._hasTrans ? `<span class="text-danger fw-bold small">조정됨</span>` : `<span class="text-muted small">기본추출</span>`;

            return `<tr><td>${window.dsp(c.g,c.b,c.n)}</td><td class="fw-bold"><span class="clickable text-dark" onclick="window.openStuConsole('${window.escAttr(c._stuId)}')">${window.escHtml(c.name)}</span>${window.homonymBadge(c.name)} ${nmBadge}</td><td>${capStr}</td><td>${window.fmt(c._used)}</td><td class="bg-primary bg-opacity-10">${balStr}</td><td>${statusTxt}</td></tr>`;
        }).join('') + `</tbody>`;
    }

    if(window.$('tbFree')) window.$('tbFree').innerHTML = freeHtml;
    if(window.$('tbCho3')) window.$('tbCho3').innerHTML = cho3Html;
    // 💡 필터가 걸려 있으면 "총 80명"만 띄우지 않고 "80명 중 16"까지 보여준다.
    //    필터를 켰는데 헤더 숫자가 그대로면 담당자는 필터가 안 먹은 걸로 읽는다.
    const cho3Total = Object.keys(uniqueCho3).length;
    if(window.$('cnt_f')) window.$('cnt_f').innerText = (lsF.length === window.F.length) ? window.F.length : `${window.F.length}명 중 ${lsF.length}`;
    if(window.$('cnt_c')) window.$('cnt_c').innerText = (lsC.length === cho3Total) ? cho3Total : `${cho3Total}명 중 ${lsC.length}`;

    if(window.$('glbBadgeFree')) {
        window.$('glbBadgeFree').innerText = `자유수강: ${fTransCnt}명`;
        window.$('glbBadgeFree').className = fTransCnt > 0 ? 'badge bg-success text-white clickable p-2' : 'badge bg-success bg-opacity-10 border border-success text-success clickable p-2';
    }
    if(window.$('glbBadgeCho3')) {
        window.$('glbBadgeCho3').innerText = `초3지원: ${cTransCnt}명`;
        window.$('glbBadgeCho3').className = cTransCnt > 0 ? 'badge bg-primary text-white clickable p-2' : 'badge bg-primary bg-opacity-10 border border-primary text-primary clickable p-2';
    }
};

window.openTransferModal = function() {
    window.$('transSearchInput').value = '';
    window.$('transResultArea').innerHTML = '';
    window.$('transMultiSelectArea').classList.add('d-none');
    window.renderTransferList();
    let modal = bootstrap.Modal.getInstance(window.$('mdlTransferManage')) || new bootstrap.Modal(window.$('mdlTransferManage'));
    modal.show();
};

window.searchTransferStu = function() {
    window.$('transResultArea').innerHTML = '';
    const keyword = window.$('transSearchInput').value.trim().replace(/\s+/g, '');
    if(!keyword) return window.showAlert('검색할 이름이나 학적을 입력하세요.');
    
    const uniqueMap = {};
    window.E.forEach(e => {
        if (e.name === keyword || window.dsp(e.g,e.b,e.n).replace(/-/g,'') === keyword.replace(/-/g,'')) {
            const uid = window.uid(e.g, e.b, e.n, e.name);
            if (!uniqueMap[uid]) uniqueMap[uid] = e;
        }
    });
    
    const matched = Object.values(uniqueMap);
    if(matched.length === 0) return window.showAlert('🚨 수강 명단(2스텝)에 등록되지 않은 학생입니다.\n먼저 수강생으로 등록해 주세요.');
    
    // 👥 동명이인 방어
    if (matched.length > 1) {
        let multiHtml = `<div class="alert alert-warning py-2 mb-0 border-warning"><strong class="text-dark"><i class="bi bi-people-fill"></i> 검색 결과가 ${matched.length}건 존재합니다. 정확한 학생을 선택해주세요.</strong><div class="d-flex flex-wrap gap-2 mt-2">`;
        matched.forEach(t => {
            const stuUid = window.uid(t.g, t.b, t.n, t.name);
            multiHtml += `<button class="btn btn-sm btn-outline-dark fw-bold" onclick="window.selectTransferStu('${window.escAttr(stuUid)}')">${window.dsp(t.g, t.b, t.n)} ${window.escHtml(t.name)}</button>`;
        });
        multiHtml += `</div></div>`;
        window.$('transMultiSelectArea').innerHTML = multiHtml;
        window.$('transMultiSelectArea').classList.remove('d-none');
        return;
    }
    window.selectTransferStu(window.uid(matched[0].g, matched[0].b, matched[0].n, matched[0].name));
};




window.delTransferAmt = async function(stuUid) {
    if(!(await window.showConfirm('이 학생의 전입생 조정 꼬리표를 완전히 지우고, 연간 기본금 전체를 사용하는 일반 상태로 복구하시겠습니까?'))) return;
    const stuName = window.E.find(e => window.uid(e.g, e.b, e.n, e.name) === stuUid)?.name || stuUid;

    window.commitState(() => {
        const fInfo = window.F.find(f => window.uid(f.g, f.b, f.n, f.name) === stuUid);
        if (fInfo) delete fInfo.transFreeAmt;
        window.E.forEach(e => { if (window.uid(e.g, e.b, e.n, e.name) === stuUid) delete e.transCho3Amt; });
    }, null, `전입생 [${stuName}] 조정 꼬리표 삭제`);
    window.renderTransferList();
};

window.renderTransferList = function() {
    let listHtml = ''; const transMap = {};
    
    window.F.forEach(f => {
        if (f.transFreeAmt !== undefined) {
            const id = window.uid(f.g, f.b, f.n, f.name);
            transMap[id] = { hak: window.dsp(f.g, f.b, f.n), name: f.name, fAmt: f.transFreeAmt, cAmt: null, uid: id };
        }
    });
    window.E.forEach(e => {
        if (e.transCho3Amt !== undefined) {
            const id = window.uid(e.g, e.b, e.n, e.name);
            if (!transMap[id]) transMap[id] = { hak: window.dsp(e.g, e.b, e.n), name: e.name, fAmt: null, cAmt: e.transCho3Amt, uid: id };
            else transMap[id].cAmt = e.transCho3Amt;
        }
    });

    const results = Object.values(transMap);
    if (results.length === 0) { listHtml = `<tr><td colspan="5" class="text-muted py-4">조정 이력이 없습니다.</td></tr>`; } 
    else {
        results.forEach(r => {
            const fStr = r.fAmt !== null ? `<strong class="text-success">${window.fmt(r.fAmt)}</strong>` : `<span class="text-muted small">대상아님</span>`;
            const cStr = r.cAmt !== null ? `<strong class="text-primary">${window.fmt(r.cAmt)}</strong>` : `<span class="text-muted small">대상아님</span>`;
            listHtml += `<tr><td>${r.hak}</td><td class="fw-bold text-dark">${window.escHtml(r.name)}${window.homonymBadge(r.name)}</td><td class="bg-success bg-opacity-10">${fStr}</td><td class="bg-primary bg-opacity-10">${cStr}</td><td><button class="btn btn-sm btn-outline-secondary py-0 me-1 bg-white" onclick="window.$('transSearchInput').value='${window.escAttr(r.name)}'; window.searchTransferStu();" title="수정"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-outline-danger py-0 bg-white" onclick="window.delTransferAmt('${window.escAttr(r.uid)}')" title="삭제"><i class="bi bi-trash"></i></button></td></tr>`;
        });
    }
    if(window.$('tbTransferList')) window.$('tbTransferList').innerHTML = listHtml;
};