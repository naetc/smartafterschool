/* ==========================================================================
   파일닉네임: app-engine.js
   기능설명: [PRO] 코어 규칙(학기당 25만, 100% 이월, 발생주의 순차 차감) 완벽 적용 엔진
   ========================================================================== */
'use strict';

window.getSessSplit = function(tAmt, sIdx, mhArr) {
    if (tAmt === 0) return 0; const isMinus = tAmt < 0; const absAmt = Math.abs(tAmt);
    const totalHours = mhArr.reduce((a, b) => a + b, 0);
    if (totalHours === 0) return 0;
    // 💡 [버그 픽스] mhArr[j]/totalHours를 먼저 나눠 분수를 만든 뒤 absAmt를 곱하면, 그 분수가
    // 이진수로 딱 떨어지지 않을 때(예: 3/11) 부동소수점 오차로 인해 수학적으로는 10원 단위로
    // 정확히 떨어져야 할 값이 근소하게(예: 28500 → 28499.999999999996) 못 미치게 계산되고,
    // 그 상태로 Math.trunc를 하면 실제로는 없는 10원 단위 절사가 생겨버린다(그 10원은 마지막
    // 차수가 고스란히 떠안게 됨). absAmt와 mhArr[j]는 항상 정수이므로, 나눗셈보다 곱셈을
    // 먼저 해서(정수*정수는 항상 오차 없이 정확) 오차 없는 값을 얻은 뒤 마지막에 한 번만
    // 나누면 이 부동소수점 오차를 원천적으로 피할 수 있다.
    if (sIdx === mhArr.length - 1) {
        let pSum = 0;
        for(let j=0; j<sIdx; j++) pSum += Math.trunc((absAmt * mhArr[j] / totalHours)/10)*10;
        const res = absAmt - pSum; return isMinus ? -res : res;
    } else {
        const res = Math.trunc((absAmt * mhArr[sIdx] / totalHours)/10)*10;
        return isMinus ? -res : res;
    }
};

// 💡 자유수강권 강좌별 "지원시점"(F[].courses[강좌명] = {q,s,h}) 반영.
//    override.q보다 이른 분기는 전부 비대상, 이후 분기는 전부 대상, 같은 분기면
//    override.s 이전 차수는 비대상·override.s는 override.h시수째부터 비례 대상.
//    override.endQ/endS(있으면)는 대칭적인 종료 경계 — 육아기근로단축처럼 지원기간이
//    정해진 경우에 사용. 없으면 기존과 동일하게 시작 이후 무기한 대상(하위호환).
window.getFreeSessionEligible = function(sAmt, sIdx, override, curQ, sessHours) {
    if (!override) return sAmt;
    if (override.q > curQ) return 0;
    if (override.q === curQ && sIdx < override.s) return 0;
    if (override.endQ != null) {
        if (override.endQ < curQ) return 0;
        if (override.endQ === curQ && sIdx > override.endS) return 0;
    }
    if (!sessHours) return sAmt;
    let startHour = 1, endHour = sessHours;
    if (override.q === curQ && sIdx === override.s) startHour = Math.min(Math.max(override.h || 1, 1), sessHours);
    if (override.endQ === curQ && sIdx === override.endS) endHour = Math.min(Math.max(override.endH || sessHours, 1), sessHours);
    if (startHour > endHour) return 0;
    // 💡 [버그 픽스] getSessSplit과 동일한 이유로, (endHour-startHour+1)/sessHours를 먼저 나눠
    // 분수를 만든 뒤 곱하지 않고, 정수(sAmt × 대상 시수)를 먼저 곱한 뒤 마지막에 한 번만
    // 나눈다. Math.round라 Math.trunc보다는 오차에 덜 민감하지만, 결과가 10원 단위 경계에
    // 걸리는 조합에서는 이 순서 차이만으로 다른 값이 나올 수 있다.
    return Math.round(sAmt * (endHour - startHour + 1) / sessHours / 10) * 10;
};

// 이 학생(자유수강권 등록 f)이 이 강좌에서 자유수강권을 쓸 수 있는 기간. null이면 제한 없음.
// 강좌별 지원시점(f.courses)이 없으면 학생 단위 지원시점을 따르고, 육아기 근로시간 단축은 종료 시점까지 붙인다.
window.freeOverrideOf = function(f, course) {
    if (!f) return null;
    const child = f.reason === 'CHILDCARE_REDUCED';
    const q = f.startQ || 1, s = f.startSess || 0;
    // 육아기 단축은 시작이 1분기 1차수여도 종료 시점을 붙여야 하므로 반드시 만든다
    const ov = (f.courses && f.courses[course]) || (q > 1 || s > 0 || child ? { q, s, h: 1 } : null);
    return ov && child ? { ...ov, endQ: f.endQ, endS: f.endSess, endH: f.endHour } : ov;
};

// ==========================================================================
// 💡 지원금을 쓰는 순서 (2026-12-10) — 헌법 제3조의2. **순서를 정하는 곳은 여기 하나뿐이다.**
//    'c' = 초3지원금, 'f' = 자유수강권. 초3 → 자유가 원칙이고, 육아기 근로시간 단축 초3 학생만 뒤집힌다.
//    세 곳이 이 값을 쓴다: ① 분기 지원금 정하기(runBoth) ② 차수에 나누기 ③ 환불할 때 빼기(이 순서의 반대).
//    [왜 모았나] 세 곳에 따로 적혀 있어 서로 달라졌다. ②는 2026-07-27부터 모든 학생에게 자유수강권을 먼저 채워
//    제3조의2를 어겼고(초3·자유를 함께 쓰는 학생의 환불 이력서와 장부가 어긋남, 퍼즈 A16 seed 793),
//    ③은 지원기간을 보지 않았다(seed 617). ⚠ 다른 곳에서 순서를 따로 정하지 말 것.
// ==========================================================================
window.fundingOrder = function(f, isCho3) {
    return f && isCho3 && f.reason === 'CHILDCARE_REDUCED' ? ['f', 'c'] : ['c', 'f'];
};

// 차수별 수강료 청구액 중 자유수강권을 쓸 수 있는 금액의 합(지원기간 안 차수). 0시수(휴강) 차수도 건너뛰지 않는다.
window.freeEligibleT = function(sessionT, ov, course, q) {
    const mh = (window.C[course]?.[q]?.mh || '4,4,4').split(',').map(Number);
    return mh.reduce((sum, h, sIdx) => sum + window.getFreeSessionEligible(sessionT[sIdx] || 0, sIdx, ov, q, h), 0);
};

// 💡 3D 마스터플랜: 환불/조정 시 재료비(M) 3차원 반영 완료
window.recalcEnrollment = function(e) {
    const base = window.C[e.course]?.[e.q] || {t:0, b:0, m:0, mh:'4,4,4'};
    const mhArr = base.mh.split(',').map(Number);
    let cT = base.t; let cB = base.b; let cM = base.m || 0;

    // 💡 차수별 수강료 청구액(교육비 청구서용) 추적. 원래는 "환불 후 총액을 원래 시수
    // 비율(mhArr)로 통째로 재분배"했는데, 그러면 결석/포기가 실제로 발생하지 않은 다른
    // 차수까지 덩달아 깎이는 버그가 있었다(예: 3차수에 포기해도 이미 정상 수강한 1·2차수
    // 청구액까지 줄어듦). 이제는 원래(환불 전) 차수별 분배값에서 시작해서, 환불이 생길
    // 때마다 "그 환불이 실제로 영향을 주는 차수"에서만 정확히 깎는다.
    let sessionT = mhArr.map((_, i) => window.getSessSplit(base.t, i, mhArr));
    const allSessIdx = sessionT.map((_, i) => i);
    // 💡 [버그 픽스] order는 "이 환불이 우선적으로 영향을 주는 차수"일 뿐, 거기서 반드시 다
    // 빠진다는 보장이 없다. 앞선 환불이 그 차수들을 이미 0원으로 만들어 놨으면 남은 금액이
    // 어느 차수에서도 안 빠지고 증발해서, 분기 청구액은 0원인데 차수별 청구액 합계는 남아
    // 있는 상태가 된다(교육비 청구서에 이미 포기한 강좌 금액이 그대로 찍힘).
    // order를 다 훑고도 남으면 나머지 차수에서 마저 뺀다 — 이미 0인 차수는 어차피 0원만
    // 가져가므로 order가 정상 동작한 경우의 결과는 전혀 바뀌지 않는다.
    const drainSessions = (order, amount) => {
        let rem = amount;
        for (const idx of [...order, ...allSessIdx]) {
            if (rem <= 0) break;
            const take = Math.min(sessionT[idx], rem);
            sessionT[idx] -= take;
            rem -= take;
        }
    };

    (e.refunds || []).forEach(r => {
        let rT = 0, rB = 0, rM = 0;
        
        // 1. 수강료 환불 계산 (교재/재료비 로직 분리)
        if (r.ty === 'BEFORE') { 
            rT = base.t; // 개시 전 전액 환불
        } else {
            const bT = window.getSessSplit(base.t, r.sessIdx, mhArr); // 해당 차수의 수강료

            if (r.ty === 'DISEASE') {
                // 💡 [2026-12-09] 일할계산: 그 차수 안분 수강료(bT — 포기 환불과 같은 값) × 빠진 시수 ÷ 그 차수 시수,
                //    10원 단위 올림(환불은 수익자 우선). 그 차수에 남은 금액을 넘지 않는다(아래 상한). 헌법 제6조 10항.
                //    예전에는 부서 마스터의 시간당 단가(10원 올림)를 다시 읽어 시수를 곱했다. 차수 금액은 분기 수강료를
                //    버림으로 나눈 값이라 출발점이 달라, 차수 전체를 일할로 환불하면 10~20원대가 넘쳐 1차수에서 빠졌고
                //    요금표를 직접 고친 강좌는 더 크게 어긋났다. 정수끼리 곱하고 나눠 부동소수점 오차 없이 올린다.
                const h = mhArr[r.sessIdx] || 0;
                rT = h > 0 ? Math.ceil((bT * r.ah) / (h * 10)) * 10 : 0;
            } else if (r.ty === 'STUDENT') {
                // 포기(구간합산): 현재 차수 진행률 올림 계산 + 미진행 남은 차수 100% 합산
                if (r.ah === 0) {
                    rT = bT;
                } else {
                    const ratio = r.ah / (mhArr[r.sessIdx] || 4);
                    if (ratio <= 1/3) rT = Math.ceil(bT * (2/3) / 10) * 10;
                    else if (ratio <= 1/2) rT = Math.ceil(bT * (1/2) / 10) * 10;
                    else rT = 0;
                }
                // 💡 [2026-12-02] 그 차수 몫은 그 차수에 남은 금액까지, 뒤 차수는 원래 요금이 아니라
                //    **아직 남은 금액**을 더한다. 앞선 환불이 이미 0원으로 만든 차수를 또 환불하지 않는다.
                //    앞선 환불이 없으면 남은 금액 = 원래 요금이라 예전과 같다.
                rT = Math.min(rT, sessionT[r.sessIdx] || 0);
                for (let j = r.sessIdx + 1; j < mhArr.length; j++) {
                    rT += sessionT[j] || 0;
                }
            }
        }
        
        // 2. 교재/재료비 환불 계산 (옵션에 따라 독립적으로 완벽 통제)
        if (r.bkRefTy === 'FULL') { 
            rB = cB; 
            rM = cM; 
        } 
        else if (r.bkRefTy === 'MANUAL') { 
            rB = window.num(r.bkRefAmt); 
            rM = window.num(r.bkRefAmtM || 0); 
        } 
        else {
            // 💡 '반환안함' 등 그 외의 모든 경우 강제 0원 처리
            rB = 0; 
            rM = 0; 
        }

        // 💡 [2026-12-02] 포기·일할 환불은 이미 환불한 시수를 다시 환불하지 않는다.
        //    - 포기: 그 차수와 뒤 차수에 남은 금액까지만(위 구간합산). 앞 차수는 이미 들은 수업이라 깎지 않는다.
        //    - 포기한 뒤(같은 차수 포함)의 일할: 그 차수에 남은 금액까지만(다른 차수에서 보충하지 않는다).
        //    예전에는 이미 포기한 강좌에 포기를 또 넣으면 뒤 차수를 원래 요금으로 한 번 더 환불하고,
        //    넘치는 몫을 앞 차수에서 깎았다. 앞 차수가 잠겨 있으면 잠긴 금액은 그대로인데 분기 청구액만
        //    줄어 자부담이 음수가 됐다(1차수 2시수 수강 후 포기 → 1차수 마감 → 2차수 포기 추가 → 청구 0원).
        //    한 번만 포기한 강좌·포기 전의 일할은 이 상한에 걸리지 않으므로 금액이 그대로다.
        //    💡 [2026-12-09] 일할은 포기 여부와 상관없이 늘 그 차수에 남은 금액까지(헌법 제6조 10항). 10원 올림을 하므로
        //    같은 차수에 일할을 나눠 넣으면(1시수 + 3시수) 합이 차수 금액을 넘을 수 있다 — 넘친 몫을 다른 차수에서 빼지 않는다.
        if (r.ty === 'DISEASE') rT = Math.min(rT, sessionT[r.sessIdx] || 0);

        r.rt = Math.min(cT, Math.max(0, rT));
        r.rb = Math.min(cB, Math.max(0, rB));
        r.rm = Math.min(cM, Math.max(0, rM));
        cT -= r.rt; cB -= r.rb; cM -= r.rm;

        // 💡 이 환불이 실제로 영향을 주는 차수(들)에서만 정확히 차감(클램프된 r.rt 기준).
        if (r.ty === 'BEFORE') {
            drainSessions(sessionT.map((_, i) => i), r.rt); // 개시 전 전액 환불 → 앞 차수부터 순서대로 소진
        } else if (r.ty === 'DISEASE') {
            // 결석이 발생한 그 차수에서 차감(위 상한 때문에 2026-12-09부터는 그 차수를 넘지 않는다 — 다른 차수 보충은 안전장치로만 남김)
            drainSessions([r.sessIdx, ...sessionT.map((_, i) => i).filter(i => i !== r.sessIdx)], r.rt);
        } else if (r.ty === 'STUDENT') {
            // 미진행(포기 이후) 차수부터 먼저 0원으로 소진하고, 남으면 포기한 그 차수에서 차감
            const futureOrder = [];
            for (let j = r.sessIdx + 1; j < mhArr.length; j++) futureOrder.push(j);
            drainSessions([...futureOrder, r.sessIdx], r.rt);
        }
    });

    (e.adjusts || []).forEach(a => {
        if (!a.title.includes('[예외설정]')) {
            const amtT = window.num(a.amtT);
            cT += amtT; cB += window.num(a.amtB); cM += window.num(a.amtM || 0);
            // 조정(adjust)은 특정 차수에 묶인 개념이 아니므로, 단순화를 위해 마지막 차수에 반영한다.
            // 💡 [버그 픽스] 예전에는 마지막 차수 하나에만 얹고 Math.max(0, ...)으로 잘랐다.
            // 감액 조정이 마지막 차수 금액보다 크면(예: 마지막 차수 10,920원에 -15,000원 조정)
            // 초과분 4,080원이 그대로 증발해서, 분기 청구액은 25,000원인데 차수별 합계는
            // 29,080원이 되어 교육비 청구서가 과다 청구됐다. 감액은 뒤 차수부터 거슬러 올라가며
            // 실제로 있는 만큼 빼고, 증액은 기존대로 마지막 차수에 얹는다.
            if (amtT > 0 && sessionT.length) sessionT[sessionT.length - 1] += amtT;
            else if (amtT < 0 && sessionT.length) drainSessions(allSessIdx.slice().reverse(), -amtT);
        }
    });

    return { t: base.t, b: base.b, m: base.m || 0, cT: Math.max(0, cT), cB: Math.max(0, cB), cM: Math.max(0, cM), sessionT };
};

// 💡 환불 강좌 격리(baseline/frozenSplit): 한 강좌에 환불이 생겨도 같은 학생의 다른 강좌
// 배분(초3/자유/자부담)은 전혀 건드리지 않기 위한 스냅샷 장치. "마감"(SysSet.closedSess)과는
// 완전히 별개 — 마감은 차수(세션) 전체를 동결하지만, 이건 강좌(enrollment) 자신에게만
// 저장되는 분기-총액 단위 스냅샷이다.

// 환불로 타겟이 줄어들 때 baseline의 어느 버킷부터 뺄지 정한다. core-rules.md 제3조의2가
// 정한 "초3→자유" 충전 순서의 정확한 역순 — 즉 항상 자부담부터 줄고, 그다음이 나중에 채워진
// 지원금(보통 자유수강권, 육아기근로단축 학생은 초3)부터, 맨 마지막에 먼저 채워진 지원금이 줄어든다.
// 쓰는 순서(fundingOrder)를 뒤집어 만든다 — 여기서 순서를 따로 정하지 않는다.
window.getRefundPeelOrder = function(e) {
    const id = window.uid(e.g, e.b, e.n, e.name);
    const fInfo = window.F.find(x => window.uid(x.g, x.b, x.n, x.name) === id);
    const back = window.fundingOrder(fInfo, window.isCho3Grade(e.g)).slice().reverse();
    return { T: ['finT', ...back.map(k => 't' + k)], B: ['finB', ...back.map(k => 'b' + k)], M: ['finM', ...back.map(k => 'm' + k)] };
};

// 💡 [2026-12-10] 환불 뒤 남은 차수 금액으로 자유수강권을 쓸 수 있는 한도. 지원기간 설정이 없으면 Infinity(제한 없음).
window.freeRoomAfterRefund = function(e, sessionT) {
    const id = window.uid(e.g, e.b, e.n, e.name);
    const ov = window.freeOverrideOf(window.F.find(x => window.uid(x.g, x.b, x.n, x.name) === id), e.course);
    return ov ? window.freeEligibleT(sessionT, ov, e.course, e.q) : Infinity;
};

// split(baseline 사본)에서 환불액 dT/dB/dM을 벗겨낸다. updateFrozenSplit과 환불 이력서(peelBaselineUpTo)가 함께 쓴다.
// 💡 [2026-12-10 결함 수정, 헌법 제6조 1의2] 남은 수강료에 자유수강권을 쓸 수 있는 차수가 모자라면(freeRoom), 그만큼은
//    자유수강권에서 **먼저** 뺀다. 예전에는 순서(자부담 → 나중에 쓴 지원금 → 먼저 쓴 지원금)만 보고 환불한 차수를 실제로
//    낸 돈이 무엇인지 보지 않아, 3차수부터 지원받는 학생이 3차수를 포기하면 자유수강권이 쓸 곳 없이 남았다 —
//    육아기 단축 초3 학생은 2차수가 자부담이 되고(퍼즈 A16 seed 617·1181), 일반 학생은 환불 이력서에 자부담 환불로 나왔다.
// 💡 [2026-12-10, 헌법 제5조·제6조 1의2] floor: 잠긴(청구한) 차수가 쓴 몫. 확정된 회계이므로 환불이 건드리지 않고, 열린 차수의
//    돈에서 뺀다. 예전에는 청구한 차수가 쓴 돈까지 빼려고 해서, 이력서가 장부와 어긋나고 잠긴 몫만큼 예산을 한 번 더 잡아
//    같은 학생 다른 강좌의 자부담이 늘기도 했다. 열린 차수 몫만으로 모자라면(잠근 뒤 요금표를 낮춘 장부 등) 나머지를 마저 뺀다.
window.peelRefund = function(split, order, dT, dB, dM, freeRoom, floor) {
    const peel = (keys, amount, keepLocked = true) => {
        let rem = amount;
        for (const k of keys) {
            if (rem <= 0) break;
            const take = Math.min(Math.max(0, split[k] - (keepLocked ? floor[k] : 0)), rem);
            split[k] -= take;
            rem -= take;
        }
        return amount - rem;
    };
    dT -= peel(['tf'], Math.min(dT, Math.max(0, split.tf - freeRoom)));
    [['T', dT], ['B', dB], ['M', dM]].forEach(([item, amount]) => peel(order[item], amount - peel(order[item], amount), false));
};

// 💡 baseline이 대표해야 하는 "청구액"의 지문. 환불만 뺀 상태(=조정·요금표는 반영된 상태)의
//    분기 청구액이다. 이 값이 그대로면 baseline을 다시 계산할 필요가 없으므로, 비싼 재포착
//    (recaptureBaseline)을 건너뛰는 판단에 쓴다.
window.baselineChargeKey = function(e) {
    const saved = e.refunds;
    e.refunds = [];
    const r = window.recalcEnrollment(e);
    e.refunds = saved;
    window.recalcEnrollment(e); // 위 호출이 덮어쓴 r.rt/r.rb/r.rm을 원래 환불 기준으로 되돌린다
    return `${r.cT}/${r.cB}/${r.cM}`;
};

// 이 강좌가 생애 처음 환불을 받기 직전, 라이브 엔진이 계산해둔 분할값을 스냅샷으로 저장한다.
// e.baseline이 이미 있으면 절대 덮어쓰지 않는다. 반드시 e.refunds.push(...) 하기 전에 호출한다.
window.captureEnrollmentBaseline = function(e) {
    if (e.baseline) return;
    let h = window.Hs && window.Hs.find(x => x.e === e && x.q === e.q);
    if (!h && typeof window.autoRunSet === 'function') {
        window.autoRunSet(true);
        h = window.Hs.find(x => x.e === e && x.q === e.q);
    }
    if (!h) return; // 방어: 아직 엔진 결과가 없는 비정상 상태면 조용히 skip
    e.baseline = {
        ver: window.BASELINE_VER,
        chg: window.baselineChargeKey(e),
        tc: h.tc, bc: h.bc, mc: h.mc || 0,
        tf: h.tf, bf: h.bf, mf: h.mf || 0,
        finT: h.finT, finB: h.finB, finM: h.finM || 0
    };
};

// ==========================================================================
// 💡 baseline 재포착 (2026-09-17)
//
// [baseline의 정의가 바뀌었다]
//   예전: "이 강좌가 처음 환불을 받기 직전, 화면에 떠 있던 값" — 찍힌 '시점'에 의존했다.
//   지금: "이 강좌에 환불이 없었다면 워터폴에서 받았을 3분할" — 현재 '상태'로만 결정된다.
//
// [왜 바꿨나]
//   환불은 정산 제출 '후'의 사건이라 격리해야 하지만, 조정은 정산 자체의 정정이라 지원금
//   연산에 반영돼야 한다(core-rules.md 제6조). 그런데 baseline이 시점에 의존하면, 조정을
//   환불보다 늦게 넣었을 때 "조정으로 줄어든 금액"까지 baseline에 남아 있게 되고, 그 차액이
//   '환불로 아낀 돈'으로 잘못 분류되어 다음 분기로 이월돼 버린다.
//   실측 결과, 같은 시나리오를 (조정→환불) 순서와 (환불→조정) 순서로 각각 돌렸을 때
//   최종 3분할이 2,000건 중 72%에서 달랐다(자부담 최대 31,000원 차이). 이 함수를 넣은 뒤
//   그 차이가 0%가 됐다 — 즉 "언제 조정했든 같은 값"이 보장된다.
//
// [어떻게]
//   이 강좌의 refunds만 잠시 비운 '반사실(counterfactual) 세계'에서 엔진을 돌리고, 그
//   결과를 baseline으로 삼는다. refunds를 없애는 것이 정의 그 자체이므로 환불을 추가/삭제
//   해도 결과가 같다(멱등). 조정·요금표가 바뀔 때만 값이 움직인다.
//
// ⚠ 비용: 반사실 세계를 위해 autoRunSet을 한 번 더 돌린다. 청구액이 그대로면 chg 지문으로
//   즉시 빠져나가므로 평상시 편집에는 추가 비용이 사실상 없다. 일괄 조정처럼 여러 건이
//   한꺼번에 바뀔 때만 비용이 붙는다(실 데이터 22건 기준 약 230ms).
// ==========================================================================
// 💡 [2026-11-25 결함 수정] baseline은 "이 강좌에 환불이 없었다면 받았을 3분할"이라, 이 강좌
//    자신뿐 아니라 **같은 학생의 다른 강좌·설정**에도 달려 있다(예산을 같이 쓰므로). 예전에는
//    '이 강좌 자신의 청구액(chg)'만 보고 재계산을 건너뛰어서, 환불 뒤에 같은 학생의 다른 강좌를
//    조정·요금표 수정·개별공제 변경하면 baseline이 낡은 채로 남았다 — 조정을 환불 전에 했을 때와
//    결과가 달랐다(제6조 5항 위반, 퍼즈 A9b가 1,000건 중 156건 검출). 실서비스 백업 7개에서는
//    낡은 baseline이 0건이었다.
//    그래서 이 학생의 계산에 들어가는 원자료 전부를 지문으로 만들어, 그게 같을 때만 건너뛴다.
//    지문은 메모리(WeakMap)에만 둔다 — 장부 데이터에 넣으면 기존 장부가 '바뀐 것'으로 보인다.
//    (장부를 새로 불러오면 E 객체가 새로 만들어지므로 처음 한 번은 모두 다시 계산한다.)
window.__baselineSig = new WeakMap();
// group: 함께 다시 계산하는 같은 분기 환불 강좌들(recaptureBaseline 참고). 그들의 환불은 가상
//        세계에서 지우므로 지문에서 빼고, 대신 '누가 그룹인지'를 넣는다.
//        다른 분기의 baseline은 넣는다 — 그 분기의 이월(선점)이 이 분기 예산을 바꾸기 때문이다.
window.studentBaselineSig = function(e, group = [e]) {
    const id = window.uid(e.g, e.b, e.n, e.name);
    const mine = window.E.filter(x => window.uid(x.g, x.b, x.n, x.name) === id);
    const inGroup = new Set(group);
    const strip = x => {
        const o = {};
        Object.keys(x).forEach(k => { if (k !== 'baseline' && k !== 'frozenSplit' && !(inGroup.has(x) && k === 'refunds')) o[k] = x[k]; });
        o.__grp = inGroup.has(x);
        o.__bl = (!inGroup.has(x) && x.baseline) ? [x.baseline.tc, x.baseline.bc, x.baseline.mc, x.baseline.tf, x.baseline.bf, x.baseline.mf, x.baseline.finT, x.baseline.finB, x.baseline.finM] : null;
        return o;
    };
    const S = window.SysSet || {};
    const sys = {};
    Object.keys(S).forEach(k => { if (k !== 'closedSess' && k !== 'refundOffset') sys[k] = S[k]; });
    const locks = {};
    Object.keys(S.closedSess || {}).forEach(sk => {
        mine.forEach(x => { const v = S.closedSess[sk][`${id}_${x.course}`]; if (v) locks[`${sk}|${x.course}`] = v; });
    });
    const offs = Object.keys(S.refundOffset || {}).filter(k => k.endsWith(`|${id}`));
    const fees = mine.map(x => [x.course, x.q, window.C[x.course] && window.C[x.course][x.q]]);
    const f = (window.F || []).find(x => window.uid(x.g, x.b, x.n, x.name) === id) || null;
    return JSON.stringify([mine.map(strip), fees, f, sys, locks, offs]);
};

// 💡 [2026-11-25] 같은 학생·같은 분기에 환불 강좌가 둘 이상이면 **함께** 다시 계산한다.
//    "이 강좌만 환불이 없는 세계"로 하나씩 구하면, 상대 강좌가 자기 baseline만큼 예산을 선점한 채로
//    계산돼서 서로가 서로의 재료가 된다. 그러면 답이 둘 이상 생기고(예: 95,000/0 과 45,000/50,000),
//    어느 쪽이 남느냐가 편집 이력에 따라 갈렸다(퍼즈 A12c). 그래서 그 분기의 환불을 **모두** 없앤
//    세계를 한 번 돌려 각 강좌의 몫을 읽는다 — 답이 하나뿐이고, 첫 환불 때 찍은 값(환불이 하나도
//    없던 시점의 화면값)과 같은 정의다. 다른 분기의 환불은 그대로 둔다(이월로 이 분기 예산에 영향).
window.recaptureBaseline = function(e) {
    if (!e.baseline) return;
    const stuId = window.uid(e.g, e.b, e.n, e.name);
    const group = window.E.filter(x => x.baseline && x.q === e.q && window.uid(x.g, x.b, x.n, x.name) === stuId);
    const keys = group.map(x => window.baselineChargeKey(x));
    const sig = window.studentBaselineSig(e, group);
    // 청구액도, 이 학생의 계산 재료도 그대로면 baseline도 그대로다
    if (group.every((x, i) => x.baseline.chg === keys[i]) && window.__baselineSig.get(e) === sig) return;
    group.forEach(x => window.__baselineSig.set(x, sig));

    const saved = group.map(x => ({ refunds: x.refunds, frozenSplit: x.frozenSplit, baseline: x.baseline }));

    // 이 분기에 이 학생의 환불이 하나도 없는 세계로 만들어 한 번 돌린다.
    // 이 학생 한 명만 돌리면 충분하다(예산은 학생 단위로 완결돼 있다).
    // 💡 [2026-12-02] 가상 세계에서는 이 학생의 **이 분기 잠금 자료도 뺀다.** 잠금 자료는 환불이
    //    반영된 뒤의 금액이라, 그대로 두면 "환불이 없었다면"이 아니라 "잠긴 차수는 환불 후 금액"인
    //    섞인 세계가 된다. 그러면 차수를 하나 더 잠글 때마다 baseline이 줄어들고, 줄어든 만큼 격리가
    //    풀려 아낀 지원금이 같은 분기 열린 차수로 새어 나갔다(청구서 발행 = 잠금이 금액을 바꿈).
    //    빼는 것은 **이 학생의 이 분기 잠금 전부**(환불하지 않은 강좌 포함)다. 다른 강좌의 잠금을 남겨 두면
    //    그 강좌가 환불 후 세계의 금액으로 묶여서, 잠그기 전 가상 세계(그 강좌도 자유롭게 움직임)와 답이
    //    달라졌다(퍼즈 A14 seed 4378: 다른 강좌 1차수 교재비 초3 5,000원이 묶여 baseline이 5,000원 바뀜).
    //    잠금이 baseline을 바꾸면 안 된다(헌법 제5조 6항). 다른 분기의 잠금은 실제로 지나간 일이라 그대로
    //    둔다(이 분기 예산의 출발점).
    //    ⚠ closedSess에서 자료만 지우면 엔진은 그 차수를 "잠겼는데 이 강좌 자료 없음 = 0원"으로 친다.
    //      그래서 자료는 두고, 가상 실행 동안만 window.__cfOpenLocks가 가리키는 학생·분기를 '열린 차수'로 계산하게 한다.
    //    💡 [2026-12-09] 가상 세계는 이 분기 뒤를 보지 않는다(autoRunSet의 L.fixed) — 헌법 제5조 7항.
    window.__cfOpenLocks = { id: stuId, q: e.q };
    group.forEach(x => { x.refunds = []; delete x.frozenSplit; delete x.baseline; });
    window.E.forEach(x => { if (window.uid(x.g, x.b, x.n, x.name) === stuId) window.recalcEnrollment(x); });
    let hs;
    try {
        window.autoRunSet(true, stuId);
        hs = group.map(x => window.Hs.find(h => h.e === x && h.q === x.q));
    } finally {
        window.__cfOpenLocks = null;
    }

    // 원상 복구 후 새 baseline 반영.
    // ⚠ 키를 넣는 순서가 중요하다. 위에서 delete로 지웠기 때문에 다시 넣으면 객체의 키 순서가
    //   바뀌는데, commitState는 snapshotState()의 JSON 문자열을 비교해 "데이터가 실제로
    //   바뀌었는지"를 판단한다. 값이 같은데 키 순서만 달라져도 변경으로 오인해서, 아무것도
    //   안 고쳤는데 되돌리기 슬롯이 덮어씌워지고 "저장 안 된 변경" 경고가 뜬다.
    //   원래 순서(baseline → frozenSplit)를 그대로 지킨다.
    group.forEach((x, i) => {
        const h = hs[i];
        x.refunds = saved[i].refunds;
        x.baseline = h ? {
            ver: window.BASELINE_VER,
            chg: keys[i],
            tc: h.tc, bc: h.bc, mc: h.mc || 0,
            tf: h.tf, bf: h.bf, mf: h.mf || 0,
            finT: h.finT, finB: h.finB, finM: h.finM || 0
        } : saved[i].baseline;
        x.frozenSplit = saved[i].frozenSplit;   // baseline 다음에 넣어야 원래 키 순서가 유지된다
    });
    // 위에서 refunds를 잠시 비우며 r.rt/rb/rm이 덮어써졌으므로 이 학생 것만 되돌려 놓는다.
    window.E.forEach(x => { if (window.uid(x.g, x.b, x.n, x.name) === stuId) window.recalcEnrollment(x); });
};

// e.baseline + 현재 e.refunds 전체를 바탕으로 e.frozenSplit을 처음부터 다시 계산한다(증분 아님).
// 환불을 추가/삭제할 때마다 이 함수를 다시 호출하면 되고, 별도의 "잠금 해제" 절차는 없다.
// e.refunds가 완전히 비면(순 환불액이 0원이면) baseline/frozenSplit을 둘 다 지워서 그 강좌를
// 완전히 라이브 계산(폭포수 원칙)으로 되돌린다 — 환불이 없는 강좌를 계속 동결해두면, 그 강좌에
// 배정 안 된 지원금이 안 쓰인 채로 남고 자부담만 불필요하게 커지는 실질적 손해가 생기기 때문.
window.updateFrozenSplit = function(e) {
    if (!e.baseline) return;
    if (!e.refunds || e.refunds.length === 0) {
        delete e.baseline;
        delete e.frozenSplit;
        return;
    }
    // 💡 [2026-12-09] 환불로 줄어든 몫 = 환불만 뺀 청구액(조정은 반영) − 지금 청구액. baseline이 대표하는 청구액
    //    (baselineChargeKey)과 같은 기준이다. 예전에는 요금표 원본 수강료에서 뺐는데, 지금 청구액에는 조정이 들어 있어
    //    감액 조정은 조정액까지 환불로 세어(확정 지원금이 너무 작아져 같은 분기 다른 강좌 지원금을 끌어감),
    //    증액 조정은 환불을 덜 세었다(확정 지원금이 청구액보다 큼). 설계_엔진정비.md 결함 B.
    const saved = e.refunds;
    e.refunds = [];
    const pre = window.recalcEnrollment(e);
    e.refunds = saved;
    const cur = window.recalcEnrollment(e); // 이 강좌 자신의 refunds/adjusts만으로 순수 계산(타 강좌 무관) — r.rt/rb/rm도 되살린다
    const dT = Math.max(0, pre.cT - cur.cT);
    const dB = Math.max(0, pre.cB - cur.cB);
    const dM = Math.max(0, pre.cM - cur.cM);

    const order = window.getRefundPeelOrder(e);
    const bl = e.baseline;
    const result = {
        tc: bl.tc, bc: bl.bc, mc: bl.mc,
        tf: bl.tf, bf: bl.bf, mf: bl.mf,
        finT: bl.finT, finB: bl.finB, finM: bl.finM
    };
    window.peelRefund(result, order, dT, dB, dM, window.freeRoomAfterRefund(e, cur.sessionT), window.lockedSplit(e));

    e.frozenSplit = result;
};

// 💡 [2026-12-09] 그 분기 차수 수 = 그 학생 그 분기 강좌들의 시수 칸 수 중 가장 큰 값(autoRunSet 분기 루프의 maxSess와 같은 식)
window.quarterMaxSess = function(es, q) {
    let n = 0;
    es.forEach(e => { const k = (window.C[e.course]?.[q]?.mh || '4,4,4').split(',').length; if (k > n) n = k; });
    return n || 1;
};
// 💡 [2026-12-09] 한 등록(e)이 그 분기 잠긴 차수에서 재생하는 지원금 { c: 초3, f: 자유 } — 잠금 자료 그대로.
//    확정 몫은 잠긴 차수뿐이다(헌법 제5조 7항). maxSess는 autoRunSet 분기 루프와 같은 차수 수(quarterMaxSess).
// 💡 [2026-12-10] 이 강좌의 그 분기 잠긴(청구한) 차수가 쓴 몫, 항목·출처별 합.
window.lockedSplit = function(e, maxSess = Infinity) {
    const id = window.uid(e.g, e.b, e.n, e.name), closed = window.SysSet.closedSess || {};
    const sum = { tc: 0, bc: 0, mc: 0, tf: 0, bf: 0, mf: 0, finT: 0, finB: 0, finM: 0 };
    Object.keys(closed).forEach(k => {
        const [q, s] = k.split('_').map(Number);
        const d = q === e.q && s < maxSess && closed[k] && closed[k][`${id}_${e.course}`];
        if (!d) return;
        sum.tc += d.cho3Amt || 0; sum.bc += d.cho3Bk || 0; sum.mc += d.cho3Mt || 0;
        sum.tf += d.freeAmt || 0; sum.bf += d.freeBk || 0; sum.mf += d.freeMt || 0;
        sum.finT += d.selfAmt || 0; sum.finB += d.selfBk || 0; sum.finM += d.selfMt || 0;
    });
    return sum;
};
window.lockedUse = function(e, maxSess) {
    const u = window.lockedSplit(e, maxSess);
    return { c: u.tc + u.bc + u.mc, f: u.tf + u.bf + u.mf };
};

// 💡 onlyId: 특정 학생 한 명만 계산하고 싶을 때 그 학생의 uid를 넘긴다.
//    지원금 예산은 학생 단위로 완결돼 있어(core-rules.md 제1조) 학생끼리 서로 영향을 주지
//    않으므로, 한 명만 돌려도 그 학생의 값은 전체를 돌린 것과 똑같이 나온다.
//    baseline 재포착(recaptureBaseline)은 "이 강좌에 환불이 없었다면?"을 알아보려고 엔진을
//    한 번 더 돌리는데, 그때마다 전교생을 계산하면 실 데이터(135명) 기준 22명 일괄 조정에
//    236ms가 들었다. 정작 필요한 건 그 학생 한 명뿐이라 onlyId로 범위를 좁힌다.
//    ⚠ 범위를 좁혀 돌리면 window.Ld/Hs에 그 학생만 남는다. 화면에 쓰기 전에 반드시
//      전체 autoRunSet을 다시 돌려야 한다(recomputeAll이 마지막에 그렇게 하고 있다).
window.autoRunSet = function(skipRender = false, onlyId = null) {
    if (!window.SysSet) window.SysSet = {};
    window.Hs = []; window.Ld = {};

    window.E.forEach(e => {
        const id = window.uid(e.g, e.b, e.n, e.name);
        if (onlyId && id !== onlyId) return;
        if (!window.Ld[id]) window.Ld[id] = { id, dp: window.dsp(e.g, e.b, e.n), nm: e.name, isC: false, isF: false, items: [], qBal: {}, cB: 0, fB: 0 };
        
        const res = window.recalcEnrollment(e);
        window.Ld[id].items.push({ 
            e, bs: res, cT: res.cT, cB: res.cB, cM: res.cM,
            q_tc: 0, q_bc: 0, q_mc: 0, q_tf: 0, q_bf: 0, q_mf: 0,
            finT: 0, finB: 0, finM: 0, sessDetails: {} 
        });
    });

    Object.keys(window.Ld).forEach(id => {
        const L = window.Ld[id];
        
        // 🎟️ 자유수강권
        const fInfo = window.F.find(x => window.uid(x.g, x.b, x.n, x.name) === id);
        L.isF = !!fInfo;
        L.fTotal = L.isF ? ((fInfo.transFreeAmt !== undefined) ? fInfo.transFreeAmt : window.SysSet.freeAnnual) : 0;
        L.spentF = 0;
        L.fInfo = fInfo; // 💡 지원시점·지원기간(freeOverrideOf)에 쓴다
        // 💡 자유수강권 구분(사유). '육아기근로시간단축'은 지원기간(종료시점)과 초3/자유 차감순서 역전이 적용됨.
        L.reason = fInfo ? fInfo.reason : undefined;

        // 🧒 초3 지원금
        L.isC = L.items.some(it => window.isCho3Grade(it.e.g));
        const cTrans = L.items.find(it => it.e.transCho3Amt !== undefined)?.e.transCho3Amt;
        L.cTotal = L.isC ? ((cTrans !== undefined) ? cTrans : window.SysSet.cho3Annual) : 0;
        L.spentC = 0;
    });

    // 💡 [2026-12-09] 분기마다 잠긴 몫(헌법 제5조 7항 — 확정은 잠긴 차수뿐). 분기 루프는 1분기부터 순서대로 나누면서
    //    잠긴 몫을 그 분기 차례에야 빼므로, 뒤 분기가 잠긴 채 앞 분기를 다시 계산하면(2분기를 잠근 채 1분기만 풀어 고침)
    //    앞 분기가 뒤 분기 잠긴 몫까지 가져가 학생 한도를 넘었다(과다 청구). 그래서 분기마다 새로 나눠 주는 지원금
    //    (열린 차수 + 이월 격리 강좌가 다시 받는 몫)은 '한도 − 쓴 돈 − 이 분기와 뒤 분기의 잠긴 몫'을 넘지 않는다(아래 '확정 몫 지키기').
    //    ⚠ 같은 날 처음 구현은 이월 격리 금액(frozenSplit)도 확정 몫으로 셌다. 이월 금액은 배분 결과로 다시 계산되는 값이라
    //      baseline 가상 계산과 서로 물려 순환했고, '절감액' 보정과 되풀이로 풀다 수렴하지 못했다(퍼즈 A15 seed 312).
    //    baseline 가상 계산(recaptureBaseline) 중인 학생은 그 분기까지만 본다 — 그 분기 잠금은 열린 차수로, 뒤 분기는 보지 않는다.
    //    뒤 분기 잠긴 금액에는 이 분기 환불로 아껴 이월된 몫을 쓴 것이 들어 있을 수 있어서다(퍼즈 A14 seed 21).
    Object.keys(window.Ld).forEach(id => {
        const L = window.Ld[id];
        const cf = window.__cfOpenLocks && window.__cfOpenLocks.id === L.id ? window.__cfOpenLocks.q : 0;
        L.fixed = {};
        for (let q = 1; q <= 4; q++) {
            if (cf && q >= cf) { L.fixed[q] = { c: 0, f: 0 }; continue; }
            const items = L.items.filter(it => it.e.q === q);
            const maxSess = window.quarterMaxSess(items.map(it => it.e), q);
            L.fixed[q] = items.reduce((a, it) => { const u = window.lockedUse(it.e, maxSess); return { c: a.c + u.c, f: a.f + u.f }; }, { c: 0, f: 0 });
        }
    });

    for (let curQ = 1; curQ <= 4; curQ++) {
       Object.keys(window.Ld).forEach(id => {
            const L = window.Ld[id];

            // 💡 [핵심 버그 픽스] 초3 상반기 캡(Cap) 역산 공식 적용
            // 이전 학교 기사용액 = 50만 원 - 현재 입력된 연간 한도
            let prevUsedCho3 = window.SysSet.cho3Annual - L.cTotal;
            // 1,2분기 한도 = Math.max(0, 상반기 한도 - 기사용액)
            let curCho3Cap = (curQ <= 2) ? Math.max(0, window.SysSet.cho3H1Cap - prevUsedCho3) : L.cTotal;
            
            L.cB = Math.max(0, curCho3Cap - L.spentC);
            L.fB = Math.max(0, L.fTotal - L.spentF);

            let qItems = L.items.filter(it => it.e.q === curQ);
            if (qItems.length === 0) { L.qBal[curQ] = { cB: L.cB, fB: L.fB }; return; }

            // (이하 시수 추출 등 로직 유지)
            let maxSess = 0;
            qItems.forEach(it => {
                // 💡 [버그 픽스] 예전에는 여기서 .filter(x => x > 0)으로 0시수 차수를 빼고 길이를
                // 셌다. 그런데 아래 안분 루프는 0을 포함한 원래 배열(mhArr)의 인덱스를 쓰기 때문에,
                // '4,0,4'처럼 중간이 휴강인 강좌는 maxSess가 2로 잡혀 3차수가 통째로 누락됐다.
                // 그 결과 분기 지원금 공제액까지 절반으로 줄고 나머지가 자부담이 되어버린다.
                // (0시수는 휴강 차수다 — 2026-12-09부터 화면에서 입력할 수 있다.)
                const mhArr = (window.C[it.e.course]?.[curQ]?.mh || '4,4,4').split(',').map(Number);
                if (mhArr.length > maxSess) maxSess = mhArr.length;
            });
            if (maxSess === 0) maxSess = 1;

            qItems.forEach(it => {
                it.rem_tT = it.cT; it.rem_tB = it.cB; it.rem_tM = it.cM;
                it.u_tc = 0; it.u_bc = 0; it.u_mc = 0;
                it.u_tf = 0; it.u_bf = 0; it.u_mf = 0;
                it.locked_tT = 0; it.locked_tB = 0; it.locked_tM = 0;
                it.q_tc = 0; it.q_bc = 0; it.q_mc = 0;
                it.q_tf = 0; it.q_bf = 0; it.q_mf = 0;

                // 💡 자유수강권 지원시점(override): 수강료는 지원 시작 시점 이전 구간만큼 자유수강권
                //    차감 대상에서 제외한다. 교재비/재료비는 그 분기 첫 유효차수 1시수째(=교재비가
                //    부과되는 시점)에 부과되므로, 지원 시작 시점이 그 시점과 같거나 더 이르면 함께
                //    공제 대상이 되고, 그보다 늦으면(도중 개시) 이미 지난 부과이므로 자부담으로 남는다.
                //    강좌별 override(f.courses)가 없으면, 등록 화면에서 지정한 학생 단위 기본 지원시점(f.startQ/startSess)을 따른다.
                it.freeOverride = window.freeOverrideOf(L.fInfo, it.e.course);
                if (it.freeOverride) {
                    const ov = it.freeOverride;
                    const ovMhArr = (window.C[it.e.course]?.[curQ]?.mh || '4,4,4').split(',').map(Number);
                    const firstActive = ovMhArr.findIndex(h => h > 0);
                    const startsAtOrBeforeBM = (ov.q < curQ)
                        || (ov.q === curQ && (ov.s < firstActive || (ov.s === firstActive && (ov.h || 1) <= 1)));
                    const endsAtOrAfterBM = (ov.endQ == null)
                        || (ov.endQ > curQ)
                        || (ov.endQ === curQ && ov.endS >= firstActive);
                    it.freeBlockBM = !(startsAtOrBeforeBM && endsAtOrAfterBM);
                    // 💡 [2026-12-10] 분기 상한 = 차수별 실제 청구액(sessionT) 중 지원기간에 드는 몫의 합 — 아래 차수 안분(sessFreeElig)과
                    //    같은 금액·같은 식이다. 예전에는 환불·조정 뒤 남은 총액을 시수 비율로 다시 나눠, 지원기간이 분기 중간에
                    //    걸치면 상한이 어긋났다(2차수까지 지원되는 학생이 2차수에 포기·상계 → 남은 금액이 모두 지원 대상인데
                    //    11,670원이 자부담, 퍼즈 A16 seed 534). 0시수(휴강) 차수도 건너뛰지 않는다 — 조정이 마지막 차수에 붙어
                    //    휴강 차수에도 청구액이 있을 수 있다(퍼즈 seed 957).
                    it.freeCeilT = window.freeEligibleT(it.bs.sessionT, ov, it.e.course, curQ);
                } else {
                    it.freeBlockBM = false;
                    it.freeCeilT = it.cT;
                }
            });

            // 💡 [2026-12-02] 이월로 격리된 환불 강좌(frozenSplit, 상계 지정 아님)는 잠긴 차수가 있어도
            //    아래 1-2 블록이 격리를 맡는다. 예전에는 잠긴 차수가 하나라도 있으면 격리를 통째로
            //    건너뛰고 잠긴 금액만 예산에서 뺐다. 그러면 환불로 아낀 지원금이 같은 분기 예산에
            //    다시 풀려, 아직 열린 차수(이 강좌·같은 학생 다른 강좌)의 자부담을 덮어 버렸다 —
            //    이월로 지정했는데 상계처럼 계산된 것이다. 차수를 일부만 잠그는 순간 금액이 바뀌었다
            //    (실제 장부 2개에서 3분기 1~2차수만 잠그면 학생 3명, 4~7줄). 청구서 발행이 1~N차수를
            //    자동으로 잠그면서 드러났다. 그래서 이런 강좌는 여기서 잠긴 몫을 적어 두기만 하고,
            //    예산·타겟 처리는 1-2 블록에서 "격리 + 잠긴 몫 빼기"로 한 번에 한다.
            const offsetThisQ = window.isRefundOffset(curQ, L.id);
            const isCarryFrozen = it => !offsetThisQ && !!(it.e.frozenSplit && it.e.baseline);
            const cfOpen = () => !!(window.__cfOpenLocks && window.__cfOpenLocks.id === L.id && window.__cfOpenLocks.q === curQ);
            qItems.forEach(it => { it.lk = { tc: 0, bc: 0, mc: 0, tf: 0, bf: 0, mf: 0, finT: 0, finB: 0, finM: 0, any: false }; });

            // 1. 기(旣) 마감된 차수(Lock)의 금액을 예산과 타겟에서 선공제
            for (let sIdx = 0; sIdx < maxSess; sIdx++) {
                const sessKey = `${curQ}_${sIdx}`;
                if (window.SysSet.closedSess && window.SysSet.closedSess[sessKey]) {
                    qItems.forEach(it => {
                        // baseline 가상 계산(recaptureBaseline) 중인 학생·분기는 잠금을 무시하고 열린 차수로 계산한다
                        const lockData = cfOpen(it) ? null : window.SysSet.closedSess[sessKey][`${L.id}_${it.e.course}`];
                        // 💡 [2026-12-02] 자유수강권 분기 상한(freeCeilT, 지원기간이 분기 중간에 걸칠 때)에서도 잠긴 차수가
                        //    이미 받은 자유수강권을 뺀다. 안 빼면 남은 차수가 상한을 통째로 다시 써서, 잠그는 순간 자유수강권이
                        //    늘었다(퍼즈 A14 seed 18: 66,670 → 70,000). 상한이 남은 차수 몫만 남아야 잠그기 전과 같다.
                        if (lockData) it.freeCeilT = Math.max(0, it.freeCeilT - lockData.freeAmt);
                        if (lockData && isCarryFrozen(it)) {
                            const k = it.lk;
                            k.any = true;
                            k.tc += lockData.cho3Amt; k.bc += lockData.cho3Bk; k.mc += (lockData.cho3Mt || 0);
                            k.tf += lockData.freeAmt; k.bf += lockData.freeBk; k.mf += (lockData.freeMt || 0);
                            k.finT += lockData.selfAmt; k.finB += lockData.selfBk; k.finM += (lockData.selfMt || 0);
                        } else if (lockData) {
                            // 예산(큰 주머니)에서 이미 쓴 돈 빼기
                            L.cB -= (lockData.cho3Amt + lockData.cho3Bk + (lockData.cho3Mt||0));
                            L.fB -= (lockData.freeAmt + lockData.freeBk + (lockData.freeMt||0));
                            
                            // 타겟(작은 주머니)에서 이미 채운 돈 빼기 위해 잠금 합계 누적
                            it.locked_tT += lockData.cho3Amt + lockData.freeAmt + lockData.selfAmt;
                            it.locked_tB += lockData.cho3Bk + lockData.freeBk + lockData.selfBk;
                            it.locked_tM += (lockData.cho3Mt||0) + (lockData.freeMt||0) + (lockData.selfMt||0);
                        }
                    });
                }
            }

            // 1-2. 환불로 frozenSplit이 생긴 등록(분기-총액 단위)의 금액을 예산과 타겟에서 선공제.
            //      위 closedSess 선공제와 같은 패턴이나, 세션이 아니라 강좌 자신(e)에 저장된
            //      값을 쓴다. ⚠ 이미 위에서 closedSess로 선공제된 항목은 절대 다시 빼지 않는다
            //      (이중 차감 방지). 이월 격리 강좌는 위 1번 블록이 잠긴 몫을 it.lk에 적어만 두고
            //      예산·타겟에서 빼지 않으므로, 여기서 한 번만 뺀다(2026-12-02 전에는 잠긴 차수가
            //      하나라도 있으면 frozenSplit을 건너뛰었다 — 그게 결함이었다).
            //      ⚠ [핵심] 예산(L.cB/L.fB)에서는 frozenSplit(환불 후, 줄어든 값)이 아니라
            //      baseline(환불 전, 원래 소비하던 값)을 선공제한다. 그래야 이 강좌가 환불로
            //      덜 쓰게 된 만큼의 "여유분"이 같은 학생의 다른(아직 라이브인) 강좌로 흘러가지
            //      않고, 그대로 예산에 남아 다음 분기로 이월된다 — 이게 "환불 대상 강좌만
            //      건드리고 다른 강좌는 절대 안 건드린다"는 요구사항의 핵심이다. 실제로 직접
            //      실행해본 결과, frozenSplit으로 선공제하면 그 여유분을 살아있는 다른 강좌들이
            //      즉시 흡수해버려서(정상적인 폭포수 동작), 이 강좌 하나만 격리한 효과가 사라지고
            //      다른 강좌들의 화면 값이 그대로 바뀌는 걸 확인했다.
            //
            //      💡 타겟(locked_t*)에는 frozenSplit 전액이 아니라 자부담 몫(finT/finB/finM)만
            //      넣는다. 그래야 "이 강좌가 이미 확정한 금액"만큼만 워터폴에서 빠지고,
            //      조정으로 늘어난 금액은 정상적으로 워터폴에 재진입해 지원금을 받는다
            //      (core-rules.md 제6조: 조정은 정산의 정정이므로 지원금에서 처리한다).
            //      지원금 몫은 u_tc/u_tf에 그대로 선주입해두므로, 청구액이 안 바뀐 강좌는
            //      차감식 `rem_t* - u_*c - u_*f`가 정확히 0이 되어 예전과 동일하게 동작한다.
            //      전액을 넣던 예전 방식에서는 조정 증액분이 baseline을 넘는 순간부터
            //      지원금 잔액이 남아 있어도 전부 자부담으로 떨어졌다.
            //
            //      💡 [2026-11-25, 제6조 3의2] 상계로 지정된 학생·분기는 이 블록을 통째로 건너뛴다.
            //      환불 강좌도 다른 강좌와 똑같이 아래 워터폴로 다시 계산되어, 아낀 지원금이 같은
            //      분기의 남은 자부담(다른 강좌·환불 강좌에 남은 교재비 등)을 먼저 덮는다.
            //      baseline/frozenSplit은 지우지 않는다 — 지정을 풀면 바로 이월로 돌아가고,
            //      환불 이력서의 3분할(computeRefundBudgetSplit)도 계속 이 값으로 낸다.
            //
            //      💡 [2026-12-02] 잠긴 차수가 있는 이월 강좌도 여기서 격리한다(위 1번 블록 주석 참고).
            //      예산에서는 여전히 baseline 전체를 빼고(잠긴 차수에 이미 쓴 몫도 baseline 안에 있다),
            //      열린 차수에는 frozenSplit에서 잠긴 차수 몫(it.lk)을 뺀 나머지만 넘긴다.
            //      잠긴 차수는 아래 안분 루프가 잠금 자료를 그대로 재생하고, 열린 차수는 남은 몫을
            //      앞 차수부터 채운다 — 잠그기 전 계산도 같은 순서로 채웠으므로 금액이 그대로다.
            //      잠긴 몫이 frozenSplit보다 큰 칸(잠근 뒤 규칙이 바뀐 장부 등)은 0으로 막는다.
            //      그 칸의 차액은 열린 차수 청구액 한도(s_tT) 안에서만 쓰이므로 자부담이 음수가 되지 않는다.
            //      잠긴 차수가 없으면 it.lk가 모두 0이라 예전 계산과 똑같다.
            //      ⚠ 예산에서는 baseline에 더해, 잠긴 몫이 frozenSplit을 넘는 칸의 초과분을 함께 뺀다.
            //      잠그기 전에는 frozenSplit을 넘는 지원금(조정 증액 등으로 워터폴에 재진입해 받은 몫)이
            //      워터폴에서 baseline과 별도로 예산을 썼다. 잠그면 그 몫이 잠긴 차수 안으로 들어가므로
            //      여기서 따로 빼야 예산 사용이 잠그기 전과 같다. 안 빼면 그만큼 다른 강좌가 지원금을 더 받았다
            //      (퍼즈 A14 seed 86: 교재비 감액조정+환불 강좌의 1차수를 잠그자 다른 강좌 초3 2,000원 증가).
            //      같은 식이 "잠근 뒤 baseline이 줄어 잠긴 몫이 baseline보다 큰" 경우도 덮는다
            //      (퍼즈 seed 2732: 4분기 초3 11,250원 감소 — 예전에는 max(baseline, 잠긴 몫)으로 막았다).
            qItems.forEach(it => {
                const fs = it.e.frozenSplit;
                const bl = it.e.baseline;
                if (isCarryFrozen(it) && it.locked_tT === 0 && it.locked_tB === 0 && it.locked_tM === 0) {
                    const k = it.lk;
                    const open = (a, b) => Math.max(0, (a || 0) - b);
                    L.cB -= bl.tc + bl.bc + (bl.mc || 0) + open(k.tc, fs.tc || 0) + open(k.bc, fs.bc || 0) + open(k.mc, fs.mc || 0);
                    L.fB -= bl.tf + bl.bf + (bl.mf || 0) + open(k.tf, fs.tf || 0) + open(k.bf, fs.bf || 0) + open(k.mf, fs.mf || 0);
                    // 타겟에서 빼는 것: 잠긴 차수 전체 + 열린 차수의 자부담 몫
                    it.locked_tT += k.tc + k.tf + k.finT + open(fs.finT, k.finT);
                    it.locked_tB += k.bc + k.bf + k.finB + open(fs.finB, k.finB);
                    it.locked_tM += k.mc + k.mf + k.finM + open(fs.finM, k.finM);
                    // 💡 [2026-12-09] 열린 차수가 다시 받을 이월 몫은 바로 넣지 않고 '상한'으로만 둔다. 아래 '확정 몫 지키기'에서
                    //    일반 폭포수와 같은 규칙으로 나눠 받는다(헌법 제5조 7항). 한도가 충분하면 이 상한 그대로 받는다.
                    it.fzCap = { tc: open(fs.tc, k.tc), bc: open(fs.bc, k.bc), mc: open(fs.mc, k.mc),
                                 tf: open(fs.tf, k.tf), bf: open(fs.bf, k.bf), mf: open(fs.mf, k.mf) };
                }
            });

            // 마감액을 제외한 '순수하게 연산해야 할 분기 잔여 타겟' 확정
            qItems.forEach(it => {
                it.rem_tT = Math.max(0, it.rem_tT - it.locked_tT);
                it.rem_tB = Math.max(0, it.rem_tB - it.locked_tB);
                it.rem_tM = Math.max(0, it.rem_tM - it.locked_tM);
            });

            // 공제할 금액이 남아있는 강좌만 추려서 정렬
            let unlockedCourses = qItems.filter(it => it.rem_tT > 0 || it.rem_tB > 0 || it.rem_tM > 0);
            let sorted = [...unlockedCourses].sort((a,b) => (a.e.seq||0) - (b.e.seq||0) || a.e.course.localeCompare(b.e.course));

            // 💡 [버그 픽스] 아래 두 차감 함수의 차감액 d는 반드시 Math.max(0, ...)으로 감싼다.
            //    d의 원래 식은 "min(예산잔액, rem_t? - u_?c - u_?f)"인데, rem_t?에는 이미
            //    locked_t?(= 동결 강좌의 u_?c/u_?f를 포함한 값)가 빠져 있다. 그래서 동결된 강좌가
            //    항목 하나 때문에 워터폴에 다시 들어오면 u_?를 두 번 빼는 셈이 되어 d가 음수가 됐다.
            //    그러면 `sc.u_tc += d`가 이미 배정된 지원금을 도로 벗겨내고, `L.cB -= d`가 예산
            //    잔액을 오히려 늘려서 그 돈이 다른 강좌로 새어 나갔다.
            //    실제 재현: 환불이 있는 강좌의 교재비를 10,000 → 14,000원으로 정정했더니 그 강좌의
            //    초3 공제 70,000원이 4,000원으로 줄고(=자부담 66,000원 증가), 예산 잔액은 거꾸로
            //    66,000원 늘어났다.
            //    "차감 단계는 절대 예산에 돈을 돌려주지 않는다"는 건 무조건 지켜야 할 성질이므로,
            //    원인을 어디서 고치든 이 클램프 자체는 안전장치로 남겨둔다.
            // ---------------------------------------------------------
            // 📜 [헌법 제1, 3조 적용] 초3 지원금 차감 연산
            // ---------------------------------------------------------
            // 💡 [2026-12-09] list: 나눠 줄 강좌들. fz: 이월 격리 강좌의 다시 받을 몫을 나누는 중이면 true —
            //    항목마다 상한(it.fzCap = frozenSplit에서 잠긴 몫을 뺀 나머지)을 넘지 않는다(헌법 제5조 7항). false면 예전 그대로다.
            const fzLim = (sc, k, fz) => (fz ? Math.max(0, sc.fzCap[k] - sc['u_' + k]) : Infinity);
            const runCho3Deduction = (list, fz) => {
                if (!(L.isC && list.length > 0 && L.cB > 0)) return;
                const take = (sc, type) => {
                    if (type === 'T') { let d = Math.max(0, Math.min(L.cB, sc.rem_tT - sc.u_tc - sc.u_tf, fzLim(sc, 'tc', fz))); sc.u_tc += d; L.cB -= d; }
                    if (type === 'B') { let d = Math.max(0, Math.min(L.cB, sc.rem_tB - sc.u_bc - sc.u_bf, fzLim(sc, 'bc', fz))); sc.u_bc += d; L.cB -= d; }
                    if (type === 'M') { let d = Math.max(0, Math.min(L.cB, sc.rem_tM - sc.u_mc - sc.u_mf, fzLim(sc, 'mc', fz))); sc.u_mc += d; L.cB -= d; }
                };
                if (window.SysSet.deductMode === 'COURSE_FIRST') {
                    list.forEach(sc => (sc.e.overrideCho3 || window.SysSet.cho3Priority || 'T,B').split(',').forEach(type => take(sc, type)));
                } else {
                    // 항목 우선(ITEM_FIRST): 각자의 N순위 주머니를 내밀어 동시에 차감
                    for (let step = 0; step < 3; step++) {
                        list.forEach(sc => {
                            const rule = (sc.e.overrideCho3 || window.SysSet.cho3Priority || 'T,B').split(',');
                            if (step < rule.length) take(sc, rule[step]);
                        });
                    }
                }
            };

            // ---------------------------------------------------------
            // 📜 [헌법 제1, 3조 적용] 자유수강권 차감 연산
            // ---------------------------------------------------------
            const runFreeDeduction = (list, fz) => {
                if (!(L.isF && list.length > 0 && L.fB > 0)) return;
                const take = (sc, type) => {
                    // 이월 몫(fz)에는 자유수강권 분기 상한(freeCeilT)을 걸지 않는다 — 상한(fzCap = frozenSplit)이 이미 지원기간을 반영한
                    // 값이다. 예전에도 이월 몫은 이 상한을 거치지 않았다(퍼즈 A16 seed 240).
                    if (type === 'T') { let d = Math.max(0, Math.min(L.fB, sc.rem_tT - sc.u_tc - sc.u_tf, fz ? Infinity : sc.freeCeilT - sc.u_tf, fzLim(sc, 'tf', fz))); sc.u_tf += d; L.fB -= d; }
                    if (type === 'B') { let d = sc.freeBlockBM ? 0 : Math.max(0, Math.min(L.fB, sc.rem_tB - sc.u_bc - sc.u_bf, fzLim(sc, 'bf', fz))); sc.u_bf += d; L.fB -= d; }
                    if (type === 'M') { let d = sc.freeBlockBM ? 0 : Math.max(0, Math.min(L.fB, sc.rem_tM - sc.u_mc - sc.u_mf, fzLim(sc, 'mf', fz))); sc.u_mf += d; L.fB -= d; }
                };
                if (window.SysSet.deductMode === 'COURSE_FIRST') {
                    list.forEach(sc => (sc.e.overrideFree || window.SysSet.freePriority || 'T,B').split(',').forEach(type => take(sc, type)));
                } else {
                    // 항목 우선(ITEM_FIRST): 각자의 N순위 주머니를 내밀어 동시에 차감
                    for (let step = 0; step < 3; step++) {
                        list.forEach(sc => {
                            const rule = (sc.e.overrideFree || window.SysSet.freePriority || 'T,B').split(',');
                            if (step < rule.length) take(sc, rule[step]);
                        });
                    }
                }
            };

            // 💡 육아기근로시간단축 대상 초3 학생은 예외적으로 자유수강권을 초3이용권보다 먼저 소진한다.
            const order = window.fundingOrder(L.fInfo, L.isC);
            const runBoth = (list, fz) => order.forEach(k => (k === 'c' ? runCho3Deduction : runFreeDeduction)(list, fz));

            // 💡 [2026-12-09] 확정 몫 지키기(헌법 제5조 7항): 이 분기에 새로 나눠 주는 지원금은 '한도 − 쓴 돈 − 이 분기와 뒤 분기의
            //    잠긴 몫'(guard)까지만. 초3 1·2분기는 상반기 한도와 연간 한도를 둘 다 본다.
            //    ① 먼저 이월 격리 강좌가 다시 받을 몫을 guard 안에서 일반 폭포수 규칙으로 나눈다(상한 = fzCap). guard가 충분하면
            //       상한 그대로 받아 예전(frozenSplit을 그대로 넣던 때)과 같고, 모자라면 공제 순서의 반대(나중에 채우는 항목)부터
            //       덜 받아 자부담이 된다. 이 몫의 예산은 격리 예산(L.cB — baseline을 이미 뺀 값)이 아니라 guard다.
            //    ② 그다음 열린 차수를 '격리 예산'과 'guard에서 ①이 쓰고 남은 몫' 중 작은 것 안에서 나눈다. 남겨 둔 몫은 나누기가
            //       끝나면 돌려놓는다 — 차수별 잔액 표시(remCho3/remFree)와 분기 잔액은 예전 그대로다.
            const fixedFrom = (to, k) => { let s = 0; for (let x = curQ; x <= to; x++) s += L.fixed[x][k]; return s; };
            let guardC = L.cTotal - L.spentC - fixedFrom(4, 'c');
            if (curQ <= 2) guardC = Math.min(guardC, curCho3Cap - L.spentC - fixedFrom(2, 'c'));
            let guardF = L.fTotal - L.spentF - fixedFrom(4, 'f');
            const frozenList = sorted.filter(it => it.fzCap);
            if (frozenList.length) {
                const isoC = L.cB, isoF = L.fB;
                L.cB = Math.max(0, guardC); L.fB = Math.max(0, guardF);
                runBoth(frozenList, true);
                guardC = L.cB; guardF = L.fB;            // ①이 쓰고 남은 guard
                L.cB = isoC; L.fB = isoF;
            }
            const holdC = Math.max(0, L.cB - Math.max(0, guardC));
            const holdF = Math.max(0, L.fB - Math.max(0, guardF));
            L.cB -= holdC; L.fB -= holdF;
            runBoth(sorted, false);
            L.cB += holdC; L.fB += holdF;

            // ---------------------------------------------------------
            // 📜 [헌법 제2조 적용] 연산 완료된 총액을 차수(Session)별로 안분
            // ---------------------------------------------------------
            for (let sIdx = 0; sIdx < maxSess; sIdx++) {
                const sessKey = `${curQ}_${sIdx}`;
                const isLocked = window.SysSet.closedSess && window.SysSet.closedSess[sessKey];

                qItems.forEach(it => {
                    if (isLocked && !cfOpen(it)) {
                        // 마감된 차수는 기존 데이터를 그대로 화면에 복원
                        const lockData = window.SysSet.closedSess[sessKey][`${L.id}_${it.e.course}`];
                        if (lockData) {
                            it.sessDetails[sIdx] = {
                                tT: lockData.cho3Amt + lockData.freeAmt + lockData.selfAmt, 
                                tB: lockData.cho3Bk + lockData.freeBk + lockData.selfBk, 
                                tM: (lockData.cho3Mt||0) + (lockData.freeMt||0) + (lockData.selfMt||0),
                                tc: lockData.cho3Amt, bc: lockData.cho3Bk, mc: (lockData.cho3Mt||0), 
                                tf: lockData.freeAmt, bf: lockData.freeBk, mf: (lockData.freeMt||0),
                                finT: lockData.selfAmt, finB: lockData.selfBk, finM: (lockData.selfMt||0), 
                                remCho3: Math.max(0, L.cB), remFree: Math.max(0, L.fB)
                            };
                            // 결과 누적
                            it.q_tc += lockData.cho3Amt; it.q_bc += lockData.cho3Bk; it.q_mc += (lockData.cho3Mt||0);
                            it.q_tf += lockData.freeAmt; it.q_bf += lockData.freeBk; it.q_mf += (lockData.freeMt||0);
                        } else {
                            it.sessDetails[sIdx] = { tT:0, tB:0, tM:0, tc:0, bc:0, mc:0, tf:0, bf:0, mf:0, finT:0, finB:0, finM:0, remCho3: Math.max(0, L.cB), remFree: Math.max(0, L.fB) };
                        }
                    } else {
                        // 열려있는 차수는 분기 공제액(u_tc 등)을 가져와서 채워 넣음
                        const mhArr = (window.C[it.e.course]?.[curQ]?.mh || '4,4,4').split(',').map(Number);
                        if (sIdx >= mhArr.length) return; // 범위를 넘으면 무시

                        // 💡 차수별 청구액은 recalcEnrollment가 환불별로 정확히 추적해둔 sessionT를
                        //    그대로 쓴다(총액을 원래 시수 비율로 재분배하면, 결석/포기하지 않은
                        //    다른 차수까지 덩달아 깎이는 버그가 있었음 — 교육비 청구서 오류 신고로 발견).
                        let s_tT = (it.bs.sessionT && it.bs.sessionT[sIdx] !== undefined) ? it.bs.sessionT[sIdx] : window.getSessSplit(it.cT, sIdx, mhArr);
                        const firstActive = mhArr.findIndex(h => h > 0);
                        let s_tB = (sIdx === firstActive) ? it.cB : 0;
                        let s_tM = (sIdx === firstActive) ? (it.cM || 0) : 0;

                        // 엔진이 확정한 분기 차감액(u_tc/u_tf 등)에서 현재 차수의 몫만큼만 덜어옴.
                        // 💡 쓰는 순서는 fundingOrder(헌법 제3조의2)를 그대로 따른다. 자유수강권은 그 차수에서 지원기간에
                        //    드는 금액(sessFreeElig)까지만 넣는다. 지원이 분기 중간에 시작되는 학생은 초3을 앞 차수부터 채워도
                        //    지원기간인 뒤 차수에 자유수강권 자리가 남고, 지원이 중간에 끝나는 경우(육아기 단축)는 순서가
                        //    자유 먼저라 자리를 잃지 않는다. 어느 쪽이든 분기에서 정한 자유수강권이 갈 곳을 잃지 않는다.
                        const sessFreeElig = window.getFreeSessionEligible(s_tT, sIdx, it.freeOverride, curQ, mhArr[sIdx]);
                        const s_use = {};
                        order.forEach(k => {
                            const room = { t: s_tT, b: s_tB, m: s_tM };
                            ['t', 'b', 'm'].forEach(p => {
                                const key = p + k, other = p + (k === 'c' ? 'f' : 'c');
                                let d = Math.min(room[p] - (s_use[other] || 0), it['u_' + key]);
                                if (k === 'f') d = p === 't' ? Math.min(d, sessFreeElig) : (it.freeBlockBM ? 0 : d);
                                s_use[key] = d; it['u_' + key] -= d;
                            });
                        });
                        const { tc: s_tc, bc: s_bc, mc: s_mc, tf: s_tf, bf: s_bf, mf: s_mf } = s_use;

                        it.sessDetails[sIdx] = {
                            tT: s_tT, tB: s_tB, tM: s_tM,
                            tc: s_tc, bc: s_bc, mc: s_mc,
                            tf: s_tf, bf: s_bf, mf: s_mf,
                            finT: s_tT - s_tc - s_tf, finB: s_tB - s_bc - s_bf, finM: s_tM - s_mc - s_mf,
                            remCho3: Math.max(0, L.cB), remFree: Math.max(0, L.fB)
                        };

                        // 화면 출력용 최종 누적치 갱신
                        it.q_tc += s_tc; it.q_bc += s_bc; it.q_mc += s_mc;
                        it.q_tf += s_tf; it.q_bf += s_bf; it.q_mf += s_mf;
                    }
                });
            }

            // 분기 연산이 끝난 후, 이번 분기에 실제로 차감된(쓰인) 총액을 누적 지출액(spent)에 더해줌
            let spentC_thisQ = 0; let spentF_thisQ = 0;
            qItems.forEach(it => {
                spentC_thisQ += (it.q_tc + it.q_bc + it.q_mc);
                spentF_thisQ += (it.q_tf + it.q_bf + it.q_mf);
            });
            L.spentC += spentC_thisQ;
            L.spentF += spentF_thisQ;

            L.qBal[curQ] = { cB: L.cB, fB: L.fB };
			
            qItems.forEach(it => {
                it.finT = it.cT - it.q_tc - it.q_tf;
                it.finB = it.cB - it.q_bc - it.q_bf;
                it.finM = it.cM - it.q_mc - it.q_mf;

                let fBadge = '';
                if (L.isF && L.reason === 'CHILDCARE_REDUCED') fBadge = `<span class="badge badge-childcare">육아</span>`;
                else if (L.isF) fBadge = `<span class="badge badge-free">자유</span>`;
                else if (L.isC) fBadge = `<span class="badge badge-cho3">초3</span>`;
                else fBadge = `<span class="badge bg-light text-secondary border">일반</span>`;

                window.Hs.push({
                    q: curQ, id: L.id, dp: L.dp, nm: L.nm, c: it.e.course, e: it.e,
                    origT: it.bs.t, origB: it.bs.b, origM: it.bs.m, sT: it.cT, sB: it.cB, sM: it.cM,
                    tc: it.q_tc, bc: it.q_bc, mc: it.q_mc, tf: it.q_tf, bf: it.q_bf, mf: it.q_mf,
                    finT: it.finT, finB: it.finB, finM: it.finM, isC: L.isC, isF: L.isF,
                    fBadge, sessDetails: it.sessDetails
                });
            });
        });
    }

    if (!skipRender && window.renderSetTabs) window.renderSetTabs();
};

// 💡 baseline/frozenSplit이 있는 강좌용: baseline에 refunds[0..idx]까지만 순서대로 peel한
// 결과를 돌려준다. updateFrozenSplit과 동일한 peel-off 규칙을 그대로 재사용 — 두 스냅샷의
// 차이를 보면 "그 구간의 환불들이 어디서 나왔는지"를 바로 알 수 있다(아래에서 활용).
window.peelBaselineUpTo = function(e, refunds) {
    const order = window.getRefundPeelOrder(e);
    const bl = e.baseline;
    const result = { tc: bl.tc, bc: bl.bc, mc: bl.mc, tf: bl.tf, bf: bl.bf, mf: bl.mf, finT: bl.finT, finB: bl.finB, finM: bl.finM };
    // 환불을 하나씩 더하며, 그때까지의 환불만 있을 때 자유수강권을 쓸 수 있는 한도를 구한다. recalcEnrollment가
    // r.rt/rb/rm을 고쳐 쓰므로 환불액을 먼저 적어 두고, 끝나면 전체 환불 기준으로 되돌린다.
    const amts = refunds.map(r => [r.rt || 0, r.rb || 0, r.rm || 0]);
    const saved = e.refunds;
    const rooms = refunds.map((_, i) => {
        e.refunds = refunds.slice(0, i + 1);
        return window.freeRoomAfterRefund(e, window.recalcEnrollment(e).sessionT);
    });
    e.refunds = saved;
    window.recalcEnrollment(e);
    const locked = window.lockedSplit(e);
    amts.forEach(([t, b, m], i) => window.peelRefund(result, order, t, b, m, rooms[i], locked));
    return result;
};

// 💡 환불이력서용: 환불 건 하나가 초3/자유/자부담 중 어디서 나온 금액인지 3분할 계산.
//
// [frozenSplit이 있는 강좌] baseline에서 이 환불 "직전까지"와 "이 환불까지" 각각 peel한
// 두 스냅샷의 차이가 곧 이 환불 하나의 출처다. 다른 강좌를 전혀 계산할 필요가 없다.
//
// [frozenSplit이 없는(아직 라이브인) 강좌] 예전 방식 그대로 유지: 이벤트 소싱이 아니라
// "현재 상태 전체"를 매번 다시 계산하는 구조라 환불 건 자체엔 출처가 저장돼 있지 않으므로,
// "이 환불이 없었다면?"을 가정해 해당 등록만 그 환불을 뺀 채로 한 번 더 계산하고(다른
// 학생·다른 환불은 그대로 둠) 실제 결과와의 차이를 출처로 삼는다.
// ⚠ [주의] 이 방식은 targetE에 frozenSplit이 있으면 절대 쓰면 안 된다 — 환불을 잠깐 빼도
// frozenSplit이 그대로 남아있어 "환불 없음"이 반영되지 않고, 엔진이 stale한 frozenSplit
// 기준으로 어중간하게(타겟의 일부만 라이브 워터폴에 재진입) 계산해버려 말이 안 되는 값이
// 나온다(실측으로 확인됨) — 그래서 위에서 frozenSplit 여부로 분기한다.
window.computeRefundBudgetSplit = function(targetE, targetR) {
    const rIdx = (targetE.refunds || []).indexOf(targetR);
    if (rIdx < 0) return null;

    if (targetE.baseline && targetE.frozenSplit) {
        const before = window.peelBaselineUpTo(targetE, targetE.refunds.slice(0, rIdx));
        const after = window.peelBaselineUpTo(targetE, targetE.refunds.slice(0, rIdx + 1));
        return {
            cho3T: before.tc - after.tc, cho3B: before.bc - after.bc, cho3M: before.mc - after.mc,
            freeT: before.tf - after.tf, freeB: before.bf - after.bf, freeM: before.mf - after.mf,
            selfT: before.finT - after.finT, selfB: before.finB - after.finB, selfM: before.finM - after.finM
        };
    }

    const actualH = window.Hs.find(h => h.e === targetE && h.q === targetE.q);
    if (!actualH) return null;

    const savedLd = window.Ld, savedHs = window.Hs;
    const removed = targetE.refunds.splice(rIdx, 1)[0];
    let counterH;
    try {
        window.autoRunSet(true);
        counterH = window.Hs.find(h => h.e === targetE && h.q === targetE.q);
    } finally {
        targetE.refunds.splice(rIdx, 0, removed);
        window.Ld = savedLd; window.Hs = savedHs; // 실제 상태 복원 (재계산 없이 그대로 되돌림)
        // ⚠ 위 autoRunSet은 recalcEnrollment를 거치며 각 환불 객체의 r.rt/r.rb/r.rm을 덮어쓴다.
        //   환불을 도로 끼워 넣기만 하면, 남은 환불들의 금액이 "이 환불이 없던 세계"의 값인 채로
        //   남는다(누적 상한이 달라지기 때문). 그 상태에서 사용자가 [백업]을 누르면 틀린 금액이
        //   JSON에 박제되므로, 복원된 refunds 기준으로 반드시 다시 계산해준다.
        //   (Ld/Hs는 위에서 참조로 되돌렸으므로 recalcEnrollment만으로 충분하다.)
        window.E.forEach(x => window.recalcEnrollment(x));
    }
    if (!counterH) return null;

    return {
        cho3T: (counterH.tc || 0) - (actualH.tc || 0), cho3B: (counterH.bc || 0) - (actualH.bc || 0), cho3M: (counterH.mc || 0) - (actualH.mc || 0),
        freeT: (counterH.tf || 0) - (actualH.tf || 0), freeB: (counterH.bf || 0) - (actualH.bf || 0), freeM: (counterH.mf || 0) - (actualH.mf || 0),
        selfT: (counterH.finT || 0) - (actualH.finT || 0), selfB: (counterH.finB || 0) - (actualH.finB || 0), selfM: (counterH.finM || 0) - (actualH.finM || 0)
    };
};

// ==========================================================================
// 💡 환불 지원금 처리 방식: 학생·분기별 상계 지정 (2026-11-25, core-rules.md 제6조 3의2)
//    SysSet.refundOffset = { "<분기>|<학생 uid>": { at } }. 없으면 이월(기본).
//    ⚠ 키에 학생 uid(학년·반·번호·이름)가 들어가므로 학생 정보를 고치면 지정이 풀린다
//      (마감 기록 closedSess와 같은 한계). 화면 배지로 지정 여부를 늘 드러낸다.
// ==========================================================================
window.refundOffsetKey = function(q, stuId) { return `${q}|${stuId}`; };
window.isRefundOffset = function(q, stuId) {
    const m = window.SysSet && window.SysSet.refundOffset;
    return !!(m && m[window.refundOffsetKey(q, stuId)]);
};

// 지정을 바꾸면 어느 강좌가 얼마나 바뀌는지 가상 실행으로 미리 구한다(저장 안 함).
// 환불 강좌 자신을 포함해 바뀐 모든 등록을 돌려준다 — 이 학생의 다른 분기까지(이월 잔액이 달라지므로).
// 조정 미리보기(confirmAdjustSideEffects)와 같은 방식: 바꿔서 계산 → 비교 → 되돌리고 다시 계산.
window.previewRefundOffset = function(q, stuId, on) {
    const before = window.captureSplitSnapshot();
    const frozenSnap = window.snapshotFrozenState();
    const map = window.SysSet.refundOffset = window.SysSet.refundOffset || {};
    const key = window.refundOffsetKey(q, stuId);
    const had = map[key];
    let changed = [];
    try {
        if (on) map[key] = { at: 'preview' }; else delete map[key];
        window.recomputeAll();
        changed = window.diffSplitSnapshot(before, []);
    } finally {
        if (had) map[key] = had; else delete map[key];
        window.restoreFrozenState(frozenSnap);
        window.recomputeAll();
    }
    return changed.sort((a, b) => a.q - b.q || a.c.localeCompare(b.c));
};

// 💡 [2026-11-25] 환불을 '승인하기 전에' 처리 방식(이월/상계)을 고르게 하려고, 아직 넣지 않은
//    환불을 넣었다고 가정해 가상으로 계산한다(저장 안 함). 학생 콘솔·일괄 환불 미리보기가 쓴다.
//    items: [{ e, refund }]   mode: 'carry'(이월) | 'offset'(상계) | 'keep'(지금 지정 그대로)
//    돌려주는 값:
//      changed — 지금과 비교해 금액이 바뀌는 모든 등록(diffSplitSnapshot 형식, 환불 강좌 포함)
//      stuQ    — 환불 대상 학생별·분기별 자부담 합 { key:'분기|uid', id, nm, dp, q, before, after }
//    ⚠ 되돌리기: 환불을 빼고, 지정 목록을 원래 객체로 돌리고, 동결 스냅샷을 되돌린 뒤 다시 계산한다
//      (조정 미리보기와 같은 방식 — 퍼즈 A10이 가상 실행이 흔적을 남기지 않는지 본다).
window.previewRefundOutcome = function(items, mode) {
    const before = window.captureSplitSnapshot();
    const frozenSnap = window.snapshotFrozenState();
    const savedMap = window.SysSet.refundOffset;
    const map = Object.assign({}, savedMap || {});
    const ids = new Set(items.map(it => window.uid(it.e.g, it.e.b, it.e.n, it.e.name)));
    let changed = [], stuQ = [];
    try {
        items.forEach(it => {
            window.captureEnrollmentBaseline(it.e);
            it.e.refunds.push({ ...it.refund });
            window.updateFrozenSplit(it.e);
        });
        if (mode !== 'keep') {
            items.forEach(it => {
                const key = window.refundOffsetKey(it.e.q, window.uid(it.e.g, it.e.b, it.e.n, it.e.name));
                if (mode === 'offset') map[key] = { at: 'preview' }; else delete map[key];
            });
        }
        window.SysSet.refundOffset = map;
        window.recomputeAll();
        changed = window.diffSplitSnapshot(before, []);
        const acc = {};
        before.forEach((b, e) => {
            if (!ids.has(b.id)) return;
            const k = `${b.q}|${b.id}`;
            acc[k] = acc[k] || { key: k, id: b.id, nm: b.nm, dp: b.dp, q: b.q, before: 0, after: 0 };
            acc[k].before += b.finT + b.finB + b.finM;
        });
        (window.Hs || []).forEach(h => {
            if (!ids.has(h.id)) return;
            const k = `${h.q}|${h.id}`;
            acc[k] = acc[k] || { key: k, id: h.id, nm: h.nm, dp: h.dp, q: h.q, before: 0, after: 0 };
            acc[k].after += h.finT + h.finB + (h.finM || 0);
        });
        stuQ = Object.values(acc).sort((a, b) => a.q - b.q || a.dp.localeCompare(b.dp));
    } finally {
        items.slice().reverse().forEach(it => it.e.refunds.pop());
        if (savedMap === undefined) delete window.SysSet.refundOffset; else window.SysSet.refundOffset = savedMap;
        window.restoreFrozenState(frozenSnap);
        window.recomputeAll();
    }
    return { changed, stuQ };
};

// 💡 이월 안내 뱃지용: 이 학생의 이 분기에서, frozenSplit이 baseline보다 적게 쓴(=환불로
// 아낀) 금액의 합계. 지원금 잔액엔 즉시 안 뜨고 다음 분기 시작 잔액에 반영되므로("다음 분기로
// 이월"), 화면에서 "잔액 0인데 왜 자부담이 있지?" 당황하지 않도록 별도로 안내해준다.
window.getCarryForwardAmount = function(L, q) {
    let cho3 = 0, free = 0;
    // 상계 지정 학생·분기는 환불분을 따로 떼어 두지 않으므로 '환불로 이월'이라 부를 금액이 없다.
    // (그 분기에 다 쓰지 못한 지원금은 평소처럼 잔액으로 다음 분기에 넘어간다)
    if (window.isRefundOffset(q, L.id)) return { cho3, free };
    (L.items || []).forEach(it => {
        if (it.e.q !== q || !it.e.baseline || !it.e.frozenSplit) return;
        const bl = it.e.baseline, fs = it.e.frozenSplit;
        cho3 += (bl.tc + bl.bc + (bl.mc || 0)) - (fs.tc + fs.bc + (fs.mc || 0));
        free += (bl.tf + bl.bf + (bl.mf || 0)) - (fs.tf + fs.bf + (fs.mf || 0));
    });
    return { cho3, free };
};
// ==========================================================================
// 💡 지원금 한도 초과 감지 (2026-09-17 추가)
//
// [왜 필요한가]
// 마감(SysSet.closedSess)된 차수와 환불로 동결(frozenSplit)된 강좌의 금액은 "이미 확정된
// 회계"라서 엔진이 무조건 그대로 재생한다. 그런데 마감·동결 이후에 강좌 요금표를 고치거나
// 조정을 넣으면, 그 확정 금액이 학생의 연간 한도를 넘겨버릴 수 있다.
//
// 이때 "한도에 맞춰 잘라내기"와 "확정 금액 그대로 두기"는 서로 맞바꿀 수 없는 선택이다.
// 잘라내면 이미 마감한 분기의 숫자가 나중에 소리 없이 바뀌고, 그대로 두면 교육청에 과다
// 청구가 된다. 어느 쪽도 시스템이 혼자 정할 문제가 아니라서, 엔진은 금액을 건드리지 않고
// "넘었다"는 사실만 알려준다. 자르는 판단은 사람이 한다.
//
// autoRunSet이 끝난 뒤(= window.Hs / window.Ld가 채워진 상태) 호출해야 한다.
// ==========================================================================
window.getBudgetOverruns = function() {
    const out = [];
    if (!window.Ld || !window.Hs) return out;

    Object.values(window.Ld).forEach(L => {
        const rows = window.Hs.filter(h => h.id === L.id);
        if (rows.length === 0) return;

        const usedC = rows.reduce((a, h) => a + h.tc + h.bc + (h.mc || 0), 0);
        const usedF = rows.reduce((a, h) => a + h.tf + h.bf + (h.mf || 0), 0);

        // 이 학생이 어느 분기에서 넘겼는지 짚어줘야 사용자가 바로 찾아갈 수 있다.
        const quarters = [...new Set(rows.filter(h => h.tc || h.bc || h.mc || h.tf || h.bf || h.mf).map(h => h.q))].sort();
        // 원인 후보: 마감된 차수가 있는 분기 / 동결된(환불) 강좌
        const lockedQs = quarters.filter(q => window.isQuarterLocked && window.isQuarterLocked(q));
        const frozenCourses = rows.filter(h => h.e && h.e.frozenSplit && !window.isRefundOffset(h.q, L.id)).map(h => `${h.q}분기 ${h.c}`);

        const push = (kind, used, cap) => out.push({
            id: L.id, dp: L.dp, nm: L.nm, kind, used, cap, over: used - cap,
            quarters, lockedQs, frozenCourses,
        });

        if (L.isC && usedC > L.cTotal) push('초3지원금(연간)', usedC, L.cTotal);
        if (L.isF && usedF > L.fTotal) push('자유수강권(연간)', usedF, L.fTotal);

        // 초3 상반기(1~2분기) 한도. 전학생 이관액이 있으면 그만큼 상반기 한도도 줄어든다.
        if (L.isC) {
            const usedH1 = rows.filter(h => h.q <= 2).reduce((a, h) => a + h.tc + h.bc + (h.mc || 0), 0);
            const prevUsed = (window.SysSet.cho3Annual ?? window.BUDGET.CHO3_ANNUAL) - L.cTotal;
            const capH1 = Math.max(0, (window.SysSet.cho3H1Cap ?? window.BUDGET.CHO3_H1_CAP) - prevUsed);
            if (usedH1 > capH1) push('초3지원금(상반기)', usedH1, capH1);
        }
    });

    return out.sort((a, b) => b.over - a.over);
};

// ==========================================================================
// 💡 전입생 한도 조정 "저장 전" 미리보기 (2026-09-22 추가)
//
// [왜 필요한가] 3스텝 전입생 콘솔에서 transCho3Amt/transFreeAmt(개인별 연간 한도)를
// 낮추는 순간, 그 학생이 이미 마감(closedSess)했거나 환불로 동결(frozenSplit)된 몫은
// 제5조에 따라 소급해서 줄어들지 않고 그대로 재생된다. 그래서 이미 확정된 사용액이
// 새 한도보다 크면 저장하는 순간 getBudgetOverruns()에 한도 초과로 잡힌다.
//
// 마감·동결분이 하나도 없는 학생은 이 함수를 부를 필요조차 없다 — 살아있는 등록은
// 새 한도로 즉시 재계산되어 남는 만큼 자부담으로 흡수될 뿐, 지원금 자체가 한도를
// 넘을 방법이 없다(워터폴 구조상 원천적으로 불가능).
//
// [가상 실행] 딱 이 학생의 값만 바꿔 재계산 → getBudgetOverruns()에서 이 학생만 추림
// → 원래 값으로 되돌리고 다시 재계산. commitState를 거치지 않으므로 DB에는 전혀
// 흔적이 남지 않는다. 한도(cTotal/fTotal) 변경은 baseline 재포착 조건(청구액 지문)에
// 영향을 주지 않으므로, 조정 미리보기와 달리 snapshotFrozenState는 필요 없다.
//
// newCho3Amt/newFreeAmt가 undefined면 "꼬리표 삭제"(연간 한도를 기본값으로 되돌림)로
// 취급한다 — saveTransferAmt의 판정과 동일하게 맞춘 것.
// ==========================================================================
window.previewTransferOverrun = function(stuUid, newCho3Amt, newFreeAmt) {
    const cho3Enrolls = window.E.filter(e => window.uid(e.g, e.b, e.n, e.name) === stuUid);
    const freeInfo = window.F.find(f => window.uid(f.g, f.b, f.n, f.name) === stuUid);

    const savedCho3 = cho3Enrolls.map(e => e.transCho3Amt);
    const savedFree = freeInfo ? freeInfo.transFreeAmt : undefined;

    cho3Enrolls.forEach(e => { if (newCho3Amt !== undefined) e.transCho3Amt = newCho3Amt; else delete e.transCho3Amt; });
    if (freeInfo) { if (newFreeAmt !== undefined) freeInfo.transFreeAmt = newFreeAmt; else delete freeInfo.transFreeAmt; }

    window.autoRunSet(true);
    const over = (typeof window.getBudgetOverruns === 'function' ? window.getBudgetOverruns() : []).filter(o => o.id === stuUid);

    // 원상 복구 — 검사만 하고 실제 저장은 호출한 쪽(saveTransferAmt)이 사람의 확인을 받은 뒤 따로 한다.
    cho3Enrolls.forEach((e, i) => { if (savedCho3[i] !== undefined) e.transCho3Amt = savedCho3[i]; else delete e.transCho3Amt; });
    if (freeInfo) { if (savedFree !== undefined) freeInfo.transFreeAmt = savedFree; else delete freeInfo.transFreeAmt; }
    window.autoRunSet(true);

    return over;
};

// ==========================================================================
// 💡 파급효과(side effect) 감지 (2026-09-17 추가)
//
// 조정은 지원금 연산에 반영되므로(core-rules.md 제6조 2항), 예산이 이미 소진된 학생에게
// 뒤늦은 조정을 넣으면 **같은 학생의 다른 강좌**가 받던 지원금을 끌어와 쓰게 된다.
// 금액 자체는 맞다 — 예산이 유한하니 누군가는 자부담이 되고, 조정을 제때 했더라도
// 똑같이 났을 결과다. 문제는 그 다른 강좌가 **이미 행정실에 제출한 건일 수 있다**는 것이다.
//
// 그래서 금액을 막지는 않고, "이번 편집으로 당신이 건드리지 않은 강좌도 바뀌었다"는
// 사실을 알려줘서 담당자가 재제출 여부를 판단할 수 있게 한다.
//
// 쓰는 법: 편집 직전에 captureSplitSnapshot()으로 찍어두고, commitState 직후에
//          diffSplitSnapshot(찍은것, [직접 건드린 등록들])으로 비교한다.
// ==========================================================================
window.captureSplitSnapshot = function() {
    const snap = new Map();
    (window.Hs || []).forEach(h => {
        snap.set(h.e, { q: h.q, c: h.c, nm: h.nm, dp: h.dp, id: h.id,
            tc: h.tc, bc: h.bc, mc: h.mc || 0, tf: h.tf, bf: h.bf, mf: h.mf || 0,
            finT: h.finT, finB: h.finB, finM: h.finM || 0 });
    });
    return snap;
};

// before 스냅샷과 현재 상태를 비교해, 직접 건드리지 않았는데 금액이 바뀐 등록만 돌려준다.
window.diffSplitSnapshot = function(before, touchedEnrollments = []) {
    const touched = new Set(touchedEnrollments);
    const out = [];
    (window.Hs || []).forEach(h => {
        if (touched.has(h.e)) return;          // 사용자가 의도적으로 건드린 강좌는 제외
        const b = before.get(h.e);
        if (!b) return;                        // 새로 생긴 등록은 비교 대상 아님
        const cho3Before = b.tc + b.bc + b.mc;
        const cho3After = h.tc + h.bc + (h.mc || 0);
        const freeBefore = b.tf + b.bf + b.mf;
        const freeAfter = h.tf + h.bf + (h.mf || 0);
        const selfBefore = b.finT + b.finB + b.finM;
        const selfAfter = h.finT + h.finB + (h.finM || 0);
        if (cho3Before === cho3After && freeBefore === freeAfter && selfBefore === selfAfter) return;
        out.push({
            q: h.q, c: h.c, nm: h.nm, dp: h.dp,
            refunded: (h.e.refunds || []).length > 0,   // 이미 환불 처리한 강좌(서류가 나갔을 수 있음)
            cho3: { before: cho3Before, after: cho3After },
            free: { before: freeBefore, after: freeAfter },
            self: { before: selfBefore, after: selfAfter },
        });
    });
    return out;
};

// ==========================================================================
// 💡 가상 실행(dry run) 지원: 동결 상태 저장/복원 (2026-09-17)
//
// 4스텝의 "조정 미리보기"는 조정을 실제로 넣어 계산해본 뒤 도로 빼는 방식이다.
// 그런데 recomputeAll()만으로는 e.baseline이 정확히 원래대로 돌아오지 않는다 —
// recaptureBaseline은 청구액 지문(chg)이 같으면 재계산을 건너뛰는데, 그 지문은
// '이 강좌 자신의 청구액'만 담고 있어서 "같은 학생의 다른 강좌가 바뀌어 baseline이
// 달라져야 하는 경우"를 알아채지 못한다. 그래서 가상 실행이 강제로 재계산을 한 번
// 일으키면, 되돌린 뒤에도 그 재계산 결과가 남아버린다.
//
// 지문을 학생 전체로 넓히는 방법도 있지만, 매 편집마다 비용이 커진다. 가상 실행은
// 어차피 "잠깐 해보고 무조건 되돌리는" 용도이므로, 동결 스냅샷을 그대로 붙잡아 뒀다가
// 되돌리는 쪽이 싸고 확실하다.
//
// ⚠ 키 순서까지 원래대로 맞춘다. commitState가 snapshotState()의 JSON 문자열을 비교해
//   "데이터가 실제로 바뀌었는지"를 판단하기 때문에, 값이 같아도 순서가 다르면 변경으로
//   오인해서 되돌리기 슬롯이 덮어씌워지고 "저장 안 된 변경" 경고가 뜬다.
// ==========================================================================
window.snapshotFrozenState = function() {
    return window.E.map(e => ({ e, baseline: e.baseline, frozenSplit: e.frozenSplit }));
};

window.restoreFrozenState = function(snap) {
    snap.forEach(s => {
        delete s.e.baseline;
        delete s.e.frozenSplit;
        if (s.baseline !== undefined) s.e.baseline = s.baseline;
        if (s.frozenSplit !== undefined) s.e.frozenSplit = s.frozenSplit;
    });
};

// ==========================================================================
// 💡 계산 결과 지문(fingerprint)과 변경 감지 (2026-09-17 추가)
//
// [왜 필요한가]
// 이 시스템은 껍데기(HTML/JS)만 웹에 올려두고 장부는 각자 브라우저에 두는 구조다.
// 그래서 사용자가 접속할 때마다 "그 순간 배포돼 있는 엔진"으로 장부를 처음부터 다시
// 계산한다. 화면의 금액은 저장된 값이 아니라 매번 새로 유도되는 값이다.
//
// 문제는 여기서 생긴다. 원자료(C/M/F/E/SysSet)를 하나도 안 건드려도, 엔진이 바뀌면
// 어제 본 금액과 오늘 본 금액이 달라질 수 있다. 그런데 사용자는 그 사실조차 모른다.
// 이미 행정실에 제출한 숫자와 화면 숫자가 어긋나 있어도 알 방법이 없다.
//
// [어떻게]
// 저장할 때마다 "사용자가 방금 본 계산 결과"를 지문으로 함께 저장해두고, 앱을 열 때
// 현재 엔진으로 다시 계산한 결과와 대조한다. 다르면 무엇이 얼마나 달라졌는지 보고한다.
//
// ⚠ 버전 번호만 비교하면 안 된다. 업데이트 대부분은 화면만 바뀌는데 그때마다 경고를
//   띄우면 사람이 경고 자체를 무시하게 된다. 실제 '금액'이 달라졌을 때만 알려야 한다.
// ⚠ 사용자가 직접 데이터를 고치면 저장 시점에 지문도 같이 갱신되므로 경고가 뜨지 않는다.
//   데이터를 안 건드렸는데 금액이 달라진 경우 = 엔진이 바뀐 경우에만 걸린다.
//
// 마감(closedSess)된 차수는 애초에 스냅샷을 재생하므로 엔진이 바뀌어도 금액이 고정이다.
// 즉 "제출했으면 마감한다"가 가장 확실한 예방이고, 이 기능은 그 그물을 빠져나간 것을
// 잡는 안전망이다.
// ==========================================================================

// 현재 화면에 떠 있는 계산 결과를 압축해 기록한다. autoRunSet 직후에 호출해야 한다.
window.captureComputedFingerprint = function() {
    const rows = {};
    (window.Hs || []).forEach(h => {
        rows[`${h.q}|${h.id}|${h.c}`] = [
            h.tc, h.bc, h.mc || 0,
            h.tf, h.bf, h.mf || 0,
            h.finT, h.finB, h.finM || 0,
        ];
    });
    return { ver: window.APP_VERSION || '', at: new Date().toISOString(), rows };
};

// 저장된 지문과 현재 결과를 대조해, 금액이 달라진 행만 돌려준다.
// 등록 자체가 새로 생기거나 사라진 것은 사용자가 한 일이므로 변경으로 보지 않는다
// (그런 편집을 하면 저장 시점에 지문이 갱신된다).
window.diffComputedFingerprint = function(saved, current) {
    const out = [];
    if (!saved || !saved.rows || !current || !current.rows) return out;
    const label = { 0: '초3 수강료', 1: '초3 교재비', 2: '초3 재료비',
                    3: '자유 수강료', 4: '자유 교재비', 5: '자유 재료비',
                    6: '자부담 수강료', 7: '자부담 교재비', 8: '자부담 재료비' };

    Object.keys(current.rows).forEach(key => {
        const a = saved.rows[key];
        const b = current.rows[key];
        if (!a) return;                                   // 새로 생긴 등록 → 비교 대상 아님
        if (a.length === b.length && a.every((v, i) => v === b[i])) return;

        const [q, id, course] = key.split('|');
        const h = (window.Hs || []).find(x => `${x.q}|${x.id}|${x.c}` === key);
        const fields = [];
        b.forEach((v, i) => { if (a[i] !== v) fields.push({ name: label[i], before: a[i], after: v }); });
        out.push({
            key, q: +q, id, course,
            dp: h ? h.dp : id.split('-').slice(0, 3).join('-'),
            nm: h ? h.nm : id.split('-').slice(3).join('-'),
            before: a, after: b, fields,
            cho3Delta: (b[0] + b[1] + b[2]) - (a[0] + a[1] + a[2]),
            freeDelta: (b[3] + b[4] + b[5]) - (a[3] + a[4] + a[5]),
            selfDelta: (b[6] + b[7] + b[8]) - (a[6] + a[7] + a[8]),
        });
    });

    // 금액 변동이 큰 순으로 — 사용자가 먼저 봐야 할 것이 위로 온다.
    return out.sort((x, y) => Math.abs(y.selfDelta) - Math.abs(x.selfDelta) || x.q - y.q);
};
