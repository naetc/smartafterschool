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
// 💡 [2026-12-09] 작업 현황 = 사용자가 한 일 체크리스트(사용자 결정, 2026-12-09).
//    예전(12-07)에는 강좌별 인원·자유/초3 수처럼 각 탭의 내용을 홈에 다시 보여 줬다. 원래 목적은 "무엇을 했고 안 했는가"라서,
//    스텝마다 '업무 행위'(acts)를 두고 시스템이 장부만 보고 판단할 수 있는 것만 상태를 붙인다.
//    · done 완료 / warn 확인필요(다음 할 일까지) / todo 아직 / info 상태 없이 데이터만
//    · 판단할 수 없는 것(아직 입력 안 한 환불이 있는지, 이월을 '고른' 것인지, 6스텝 출력)은 넣지 않는다 —
//      영영 안 지워지는 경고는 사람이 읽지 않게 만든다(헌법 제7조 거짓 경보 금지).
//    · 연락처·귀가방법은 선택 항목이라 상태 없이 채워진 수만 알린다(일부러 비운 건지 실수인지 시스템은 모른다 — 사용자 결정).
//    · 강좌를 일부러 0원으로 두는 일은 없다 — 수강료 0원 강좌는 확인필요(사용자 확인, 2026-12-09).
//    · 동명이인(이름 같고 학적 다름)은 다른 학생이라는 걸 알아보게 뱃지로 보여 준다(사용자 요청, 2026-12-09).
//    step: { step, title, state, badge, acts: [{ key, label, state, text, items: [{ name, tags: [{ t, tone: ok|warn|muted|hint }] }] }] }
//    금액을 계산하지 않고 엔진·발행 기록을 읽기만 한다.
const UNASSIGNED = '미배정(누락)';
const tag = (t, tone = 'muted', title = '') => ({ t, tone, title });
// 동명이인 뱃지는 화면 어디서나 한 글자 [동] — 마우스를 올리면 뜻이 보인다(app-core.js homonymBadge와 같은 모양)
const homonymTag = () => tag('동', 'hint', '동명이인 — 이름이 같고 학적이 다른 학생');
const act = (key, label, state, text, items = []) => ({ key, label, state, text, items });
const stepState = acts => acts.some(a => a.state === 'warn') ? 'warn' : acts.some(a => a.state === 'todo') ? 'todo' : 'done';
const BADGE = { todo: '미등록', warn: '확인필요', done: '완료' };
window.homeStepStatus = function(q) {
    const C = window.C || {}, E = (window.E || []).filter(e => e.q === q), F = window.F || [];
    const uidOf = e => window.uid(e.g, e.b, e.n, e.name);
    const dsp = e => window.dsp(e.g, e.b, e.n);
    const set = Object.keys(C).filter(c => C[c] && C[c][q]).sort();        // 이 분기 요금표에 있는 강좌(폐강 포함)
    const open = set.filter(c => window.isCourseOpen(c, q));
    const real = E.filter(e => e.course !== UNASSIGNED);
    const out = [];
    // 동명이인 뱃지: 화면 어디서나 이름 옆에 붙는 것과 같은 기준(app-core.js homonymSeats — 장부 전체에서 이름 같고 학적 다름)
    const homo = window.homonymSeats();
    const hTag = nm => homo.has(String(nm || '').replace(/\s+/g, '')) ? [homonymTag()] : [];
    const push = (step, title, acts, extra = {}) => { const state = extra.state || stepState(acts); out.push({ step, title, state, badge: extra.badge || BADGE[state], acts }); };

    // 이 분기 수강생 중 동명이인: 이름 → 서로 다른 학적들
    const seatsByName = new Map();
    real.forEach(e => { const m = seatsByName.get(e.name) || new Map(); m.set(uidOf(e), e); seatsByName.set(e.name, m); });
    const homonyms = [...seatsByName].filter(([, m]) => m.size > 1).sort(([a], [b]) => a.localeCompare(b));

    // 1. 부서/강좌
    const zeroFee = open.filter(c => !(+C[c][q].t > 0));
    // 신규 개설·폐강은 분기 순서로 가린다(app-core.js openStage) — 학기 도중 연 강좌의 앞 분기는 폐강이 아니라 개설 전이라 세지 않는다
    const nNew = open.filter(c => window.openStage(C[c], q) === 'new').length;
    const nClosed = set.filter(c => window.openStage(C[c], q) === 'closed').length;
    const openNote = [nNew && `신규 개설 ${nNew}개`, nClosed && `폐강 ${nClosed}개`].filter(Boolean).join(' · ');
    push(1, '부서·강좌', [
        act('open', '강좌 개설', open.length ? 'done' : 'todo',
            open.length ? `${open.length}개${openNote ? ` (${openNote})` : ''}` : '이 분기에 개설한 강좌가 없습니다'),
    ].concat(open.length ? [
        act('fee', '수강료 입력', zeroFee.length ? 'warn' : 'done',
            zeroFee.length ? `수강료 0원 강좌 ${zeroFee.length}개 — 1스텝에서 강사료·수용비 입력` : '모든 강좌 입력됨',
            zeroFee.map(c => ({ name: c, tags: [tag('0원', 'warn')] }))),
    ] : []));

    // 2. 수강생
    const students = new Set(real.map(uidOf));
    const cnt = c => new Set(real.filter(e => e.course === c).map(uidOf)).size;
    const empty = open.filter(c => !cnt(c));
    const unassigned = [...new Map(E.filter(e => e.course === UNASSIGNED).map(e => [uidOf(e), e])).values()];
    const acts2 = [act('roster', '수강 명단 등록', real.length ? 'done' : 'todo',
        real.length ? `수강생 ${students.size}명 · 수강 ${real.length}건` : '등록된 수강생이 없습니다')];
    if (real.length || unassigned.length) {
        acts2.push(act('assign', '강좌 배정', unassigned.length ? 'warn' : 'done',
            unassigned.length ? `미배정 ${unassigned.length}명 — 2스텝 [누락명단 관리]에서 강좌 배정` : '모두 배정됨',
            unassigned.map(e => ({ name: `${dsp(e)} ${e.name}`, tags: hTag(e.name).concat([tag('미배정', 'warn')]) }))));
        if (empty.length) acts2.push(act('empty', '수강생 없는 강좌', 'warn', `${empty.length}개 — 운영하지 않으면 1스텝에서 폐강`,
            empty.map(c => ({ name: c, tags: [tag('0명', 'warn')] }))));
    }
    if (real.length) {
        // 선택 항목 — 상태 없이 채워진 수만(다른 분기에 적은 값도 출력에 쓰이므로 같은 함수로 센다)
        const contact = typeof window.studentContact === 'function' ? window.studentContact : () => ({});
        const goHome = typeof window.enrollGoHome === 'function' ? window.enrollGoHome : e => e.goHome;
        const stuList = [...new Map(real.map(e => [uidOf(e), e])).values()];
        const nPh = stuList.filter(e => contact(e.g, e.b, e.n, e.name, q).phone).length;
        const nGh = real.filter(e => goHome(e)).length;
        acts2.push(act('contact', '연락처·귀가방법', 'info', `연락처 ${nPh}/${stuList.length}명 · 귀가방법 ${nGh}/${real.length}건 (선택 항목)`));
    }
    if (homonyms.length) {
        acts2.push(act('homonym', '동명이인', 'info', `${homonyms.length}쌍 — 이름이 같고 학적이 다른 서로 다른 학생입니다`,
            homonyms.map(([nm, m]) => ({ name: nm, tags: [homonymTag()].concat([...m.values()].map(e => tag(dsp(e)))) }))));
    }
    // 💡 [2026-12-15] 요금 조정은 2스텝 일이다(수납요구서를 내기 전에 정한다). 예전 개별공제 표시줄([예외설정])은 세지 않는다.
    const nAdj2 = E.reduce((a, e) => a + (e.adjusts || []).filter(x => !String(x.title || '').includes('[예외설정]')).length, 0);
    if (real.length) acts2.push(act('adj', '요금 조정', 'info', `조정 ${nAdj2}건 — 요금이 다른 학생은 수납요구서를 내기 전에 이름·강좌명을 눌러 정합니다`));
    push(2, '수강생·요금 조정', acts2);

    // 3. 자유수강권·초3
    //    ⚠ [2026-12-07] '이 분기 수강 기록이 없는 대상'은 경고하지 않는다 — 자유수강권 대상이 매 분기 수강하는 건 아니다(실제 장부에서 거짓 경보).
    //      확인할 것은 명단끼리 어긋난 경우뿐이다: 이름이 같은데 학적이 다르거나, 학적이 같은데 이름이 다른 학생(지원금이 조용히 안 붙는다).
    //    이름만 같은 경우: 학년·반·번호 중 한 칸만 다르면 잘못 적었을 가능성이 커 확인필요(뱃지 '동명이인이면 정상'),
    //    두 칸 이상 다르면 동명이인으로 보고 상태 없이 뱃지로만 알린다.
    //    ⚠ [2026-12-09] 실제 장부에서 이름만 같은 4건이 모두 학년까지 다른 동명이인이었다 — 전부 확인필요로 띄우면 영영 안 지워지는 경고가 된다.
    const fq = F.filter(f => (f.startQ || 1) <= q && (f.endQ == null || f.endQ >= q));
    const fIds = new Set(fq.map(uidOf));
    const fNo = fq.filter(f => !students.has(uidOf(f)));
    const seatDiff = (a, b) => (+a.g !== +b.g) + (+a.b !== +b.b) + (+a.n !== +b.n);
    const mismatch = [], fHomonym = [];
    fNo.forEach(f => {
        const byName = [...new Map(real.filter(e => e.name === f.name && !fIds.has(uidOf(e))).map(e => [uidOf(e), e])).values()];
        const bySeat = real.find(e => seatDiff(e, f) === 0 && e.name !== f.name && !fIds.has(uidOf(e)));
        const near = byName.filter(e => seatDiff(e, f) === 1);
        const who = `${window.dsp(f.g, f.b, f.n)} ${f.name}`;
        if (near.length) mismatch.push({ name: who, tags: [tag(`수강 명단은 ${near.map(dsp).join(', ')}`, 'warn'), tag('동명이인이면 정상', 'hint')] });
        else if (bySeat) mismatch.push({ name: who, tags: hTag(f.name).concat([tag(`수강 명단은 '${bySeat.name}'`, 'warn')]) });
        else if (byName.length) fHomonym.push({ name: who, tags: [homonymTag(), tag(`수강 명단은 ${byName.map(dsp).join(', ')}`)] });
    });
    const dupF = [...F.reduce((m, f) => m.set(uidOf(f), [...(m.get(uidOf(f)) || []), f]), new Map()).values()].filter(a => a.length > 1);
    const cho3 = new Set(real.filter(e => window.isCho3Grade(e.g)).map(uidOf));
    const acts3 = [act('free', '자유수강권 명단 등록', F.length ? 'done' : 'info',
        F.length ? `${fq.length}명이 이번 분기 지원 대상 (이 중 수강 ${fq.length - fNo.length}명)` : '0명 — 대상 학생이 없으면 그대로 두면 됩니다')];
    if (real.length && fq.length) acts3.push(act('match', '명단 맞추기', mismatch.length ? 'warn' : 'done',
        mismatch.length ? `자유수강권 명단과 학적·이름이 다른 학생 ${mismatch.length}명 — 지원금이 붙지 않으니 3스텝에서 고치기` : '수강 명단과 어긋난 학생 없음',
        mismatch));
    if (fHomonym.length) acts3.push(act('fhomonym', '이름만 같은 학생', 'info',
        `${fHomonym.length}명 — 학적이 많이 달라 다른 학생(동명이인)으로 봤습니다. 같은 학생이면 3스텝에서 학적 고치기`, fHomonym));
    if (dupF.length) acts3.push(act('dup', '중복 등록', 'warn', `같은 학생이 두 번 등록됨 ${dupF.length}명 — 3스텝 [중복 등록 검사]로 합치기`,
        dupF.map(a => ({ name: `${window.dsp(a[0].g, a[0].b, a[0].n)} ${a[0].name}`, tags: hTag(a[0].name).concat([tag(`${a.length}건`, 'warn')]) }))));
    if (real.length) acts3.push(act('cho3', '초3 지원', 'info', `${cho3.size}명 (학년으로 자동 지정)`));
    push(3, '지원 대상', acts3, real.length ? {} : { state: 'todo', badge: '미등록' });

    // 4. 정산·환불 — 환불은 분기 내내 생기고, 아직 입력 안 한 게 있는지는 시스템이 모른다 → 숫자만
    const nRef = E.reduce((a, e) => a + (e.refunds || []).length, 0);
    const over = (typeof window.getBudgetOverruns === 'function' ? window.getBudgetOverruns() : []).filter(o => (o.quarters || []).includes(q));
    const overBy = new Map(); over.forEach(o => overBy.set(o.nm, (overBy.get(o.nm) || 0) + (o.over || 0)));
    const acts4 = [];
    if (real.length) acts4.push(act('budget', '지원금 한도', overBy.size ? 'warn' : 'done',
        overBy.size ? `한도를 넘긴 학생 ${overBy.size}명 — 이대로 내면 과다 청구` : '한도를 넘긴 학생 없음',
        [...overBy].map(([nm, amt]) => ({ name: nm, tags: hTag(nm).concat([tag(`한도 초과${amt ? ' ' + window.fmt(amt) + '원' : ''}`, 'warn')]) }))));
    acts4.push(act('exc', '환불', 'info', `환불 ${nRef}건`));
    push(4, '정산·환불', acts4, overBy.size ? {} : { state: 'info', badge: '이상없음' });

    // 5. 서류 발행 — 수납요구서(수강 확정·변동) · 환불 명단(회차) · 차수별 청구서 (2026-12-15 두 쪽으로)
    const sess = typeof window.invoiceSessionNos === 'function' ? window.invoiceSessionNos(q) : [];
    const billed = typeof window.billedSessions === 'function' ? window.billedSessions(q) : [];
    const has = typeof window.latestIssueFor === 'function';
    const rec = has ? window.latestIssueFor(q, 'ENR') : null;
    const pend = typeof window.issuePendingOf === 'function' ? window.issuePendingOf(q) : null;
    const enrPend = !!(pend && pend.enrItems.length);
    const rf = typeof window.refundPending === 'function' ? window.refundPending(q) : null;
    const rfPend = !!(rf && (rf.fresh.length || rf.removed.length));
    const done = sess.filter(s => billed.includes(s)), left = sess.filter(s => !billed.includes(s));
    const acts5 = [];
    if ((window.Hs || []).some(h => h.q === q)) acts5.push(act('docs', '수납요구서', enrPend ? 'warn' : rec ? 'done' : 'todo',
        enrPend ? `낸 뒤 수강 변동 ${window.enrollChangeText(pend.enrItems)} — [수납요구서 발행]으로 수강 변동 명단 내기` : rec ? '발행' : '미발행'));
    if (rf && (rf.ls.length || rf.removed.length)) acts5.push(act('refund', '환불 명단', rfPend ? 'todo' : 'done',
        rfPend ? `안 낸 환불 ${rf.fresh.length}건${rf.removed.length ? ` · 지워지거나 고친 환불 ${rf.removed.length}건` : ''} — [환불 명단 발행]` : `환불 ${rf.ls.length}건 모두 냄`));
    acts5.push(sess.length
        ? act('invoice', '청구서 발행', left.length ? 'todo' : 'done',
            [done.length ? `${done.join('·')}차수 발행` : '', left.length ? `${left.join('·')}차수 미발행` : ''].filter(Boolean).join(' · '))
        : act('invoice', '청구서 발행', 'todo', '청구할 차수가 없습니다'));
    // 💡 [2026-12-21] 청구한 뒤 바뀐 금액(정정분) — 5스텝 현황판과 같은 기준(app-issue.js invoiceCorrGuide)
    const corr = typeof window.invoiceCorrGuide === 'function' ? window.invoiceCorrGuide(window.invoiceIssuePlan(q)) : null;
    if (corr) acts5.push(act('invcorr', '청구서 정정분', corr.now ? 'warn' : 'info',
        `${corr.where}에서 청구한 뒤 바뀐 금액 — ${corr.text}`));
    const nB = done.length;
    push(5, '서류 발행', acts5, {
        badge: enrPend ? '변동있음' : rfPend ? '환불대기' : (corr && corr.now) ? '정정분 있음' : (sess.length && !left.length && rec) ? '발행' : (!nB && !rec) ? '미발행' : '일부발행' });
    return out;
};

// 작업 현황 화면: 스텝마다 카드 한 장(가로로 나란히) — 머리에 스텝·상태, 아래에 업무 행위 목록. 카드를 누르면 그 스텝으로 간다.
//   확인할 것(warn)과 동명이인처럼 알아봐야 할 것만 이름을 펼친다(3건까지, 나머지는 그 스텝에서).
const HOME_ITEMS_MAX = 3;
window.homeStepGridHtml = function(steps) {
    const esc = window.escHtml;
    const badgeCls = { done: 'bg-success', warn: 'bg-warning text-dark', todo: 'bg-secondary', info: 'bg-light text-secondary border' };
    const icon = { done: 'bi-check-circle-fill text-success', warn: 'bi-exclamation-circle-fill text-danger', todo: 'bi-circle text-secondary', info: 'bi-dot text-muted' };
    const tagHtml = t => t.tone === 'hint'
        ? `<span class="badge rounded-pill home-hint"${t.title ? ` title="${esc(t.title)}"` : ''}>${esc(t.t)}</span>`
        : `<span class="${{ ok: 'text-success fw-bold', warn: 'text-danger fw-bold', muted: 'text-muted' }[t.tone]}">${esc(t.t)}</span>`;
    const items = (a, n) => {
        if (!a.items.length || a.state === 'done') return '';
        const more = a.items.length - HOME_ITEMS_MAX;
        return `<div class="home-act-items">${a.items.slice(0, HOME_ITEMS_MAX).map(it =>
            `<div><span class="me-2">${esc(it.name)}</span>${it.tags.map(tagHtml).join(' ')}</div>`).join('')}`
            + (more > 0 ? `<div class="text-muted">외 ${more}건 — ${n}스텝에서 보기</div>` : '') + '</div>';
    };
    // 💡 [2026-12-09] 스텝 카드를 가로로 나란히(사용자 요청). 좁은 화면에서는 3장·1장씩 줄바꿈.
    return '<div class="row row-cols-1 row-cols-md-3 row-cols-xl-5 g-2 home-check">' + steps.map(s => `<div class="col">
      <div class="card h-100 home-card home-h-${s.state}" role="button" tabindex="0" onclick="goStep(${s.step})" onkeydown="if(event.key==='Enter')goStep(${s.step})" title="${s.step}스텝으로 가기">
        <div class="home-card-head"><span class="badge bg-primary me-1">${s.step}</span><strong>${esc(s.title)}</strong><span class="badge ${badgeCls[s.state]} ms-auto">${esc(s.badge)}</span></div>
        <div class="home-card-acts">${s.acts.map(a => `<div class="home-act home-act-${a.state}"><div class="home-act-label"><i class="bi ${icon[a.state]}"></i> ${esc(a.label)}</div>
            <div class="home-act-text">${esc(a.text)}</div>${items(a, s.step)}</div>`).join('')}</div>
      </div></div>`).join('') + '</div>';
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
    window.track('tutorial_start');
    await window.startGateway('SANDBOX');
};

// 빈 장부의 [시작하기]에서 회계 유형을 고른다 — 환경설정 0번과 같은 값이다.
window.homePickAccType = function(t) {
    if (window.isAccTypeLocked() || (window.SysSet.accType || 'INTEGRATED') === t) return;
    window.commitState(() => window.applyAccType(t), null, `회계 유형 선택: ${window.accTypeLabel(t)}`);
    if (typeof window.updateSettingsBadge === 'function') window.updateSettingsBadge();
    if (typeof window.renderStaticHeaders === 'function') window.renderStaticHeaders();
    window.renderHome();
};
// 홈의 [백업 파일로 복구] = 오른쪽 위 [복구]
window.homeRestore = function() { const f = window.$('restoreFile'); if (f) f.click(); };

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
              <div class="mb-2"><span class="badge bg-primary me-1">1</span> 교재비와 별도로 <strong>재료비</strong>를 따로 받나요?
                <span class="btn-group ms-1" role="group">${[['INTEGRATED', '아니요'], ['SEPARATED', '네, 따로 받아요']].map(([v, t]) =>
                    `<button class="btn btn-sm py-0 ${(window.SysSet.accType || 'INTEGRATED') === v ? 'btn-primary fw-bold' : 'btn-outline-primary'}" aria-pressed="${(window.SysSet.accType || 'INTEGRATED') === v}" onclick="homePickAccType('${v}')">${t}</button>`).join('')}</span>
                <div class="small text-muted ms-4 mt-1">지금 회계 유형: ${esc(window.accTypeLabel(window.SysSet.accType))} — 부서를 등록한 뒤에는 바꿀 수 없습니다.</div></div>
              <div class="mb-3"><span class="badge bg-primary me-1">2</span> 1스텝에서 부서를 등록하면 장부가 시작됩니다.
                <button class="btn btn-sm btn-primary py-0 ms-1 fw-bold" onclick="goStep(1)">1스텝으로 가기 <i class="bi bi-arrow-right"></i></button></div>
              <div class="small text-muted border-top pt-2">처음이라면 <button class="btn btn-sm btn-outline-primary py-0" onclick="startTutorial()"><i class="bi bi-play-circle"></i> 튜토리얼로 먼저 체험하기</button> — 가상 데이터로 연습하고, 마치면 이 화면으로 돌아옵니다.
              </div>
              <div class="small text-muted mt-2">쓰던 장부가 있다면 <button class="btn btn-sm btn-outline-dark py-0" onclick="homeRestore()"><i class="bi bi-upload"></i> 백업 파일로 복구</button> — PC를 바꾸거나 인터넷 기록을 지우면 장부가 비어 보입니다.</div>
            </div></div>`
        : '';

    // ── 스텝별 작업 현황 (2026-12-07: 예전 '장부 현황' 숫자 칸을 대신한다. 분기 총액은 할 일을 알려 주지 않아 뺐다 — 사용자 결정)
    let sh = '';
    if (!empty || sandbox) {
        sh = window.homeStepGridHtml(window.homeStepStatus(q));
        // 💡 [2026-12-01] 다른 분기에서 서류를 낸 뒤 수강 변동·새 환불이 생긴 것 — 지금 분기는 5스텝 카드가 알려 준다(app-issue.js)
        if (!sandbox && typeof window.pendingIssueQuarters === 'function') {
            const pend = window.pendingIssueQuarters().filter(p => p.q !== q);
            if (pend.length) sh += `<div class="alert alert-danger py-2 mt-2 mb-0 small"><i class="bi bi-exclamation-triangle-fill"></i>
                <strong>다른 분기에도 아직 안 낸 서류가 있습니다:</strong> ${pend.map(p => `${p.q}분기(학생 ${p.d.students}명) <button class="btn btn-sm btn-outline-danger py-0" onclick="setQTab(${p.q})">${p.q}분기 보기</button>`).join(' ')}
                — 그 분기의 5스텝에서 [수납요구서 발행]·[환불 명단 발행]으로 냅니다.</div>`;
        }
        // 💡 [2026-12-02, 2026-12-21] 청구한 뒤 금액이 바뀐 차수 — 이 분기까지의 것은 5스텝 카드가 알려 주므로, 뒤 분기에 있는 것만 알린다.
        if (!sandbox && typeof window.pendingInvoiceCorrections === 'function') {
            const pc = window.pendingInvoiceCorrections(4).filter(c => c.q > q);
            if (pc.length) sh += `<div class="alert alert-warning py-2 mt-2 mb-0 small"><i class="bi bi-receipt"></i>
                <strong>다른 분기에 청구서 정정분이 있습니다:</strong> ${[...new Set(pc.map(c => c.q))].map(x => `${x}분기 ${[...new Set(pc.filter(c => c.q === x).map(c => c.s))].join('·')}차수 <button class="btn btn-sm btn-outline-dark py-0" onclick="setQTab(${x})">${x}분기 보기</button>`).join(' ')}
                — 청구한 뒤 금액이 바뀌었습니다. 어디서 내는지는 그 분기의 5스텝 카드에 나옵니다.</div>`;
        }
    }
    if ($('homeSteps')) $('homeSteps').innerHTML = sh;
    if ($('homeStepsCard')) $('homeStepsCard').style.display = sh ? '' : 'none';
    if ($('homeStatusQ')) $('homeStatusQ').textContent = `${q}분기`;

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

// 바뀐 요금 값(고치기 전 → 고친 뒤)을 작업 이름 아래 작게 보여 준다
const histDetail = d => (Array.isArray(d) && d.length)
    ? `<div class="text-muted mt-1" style="font-size:0.75rem;">${d.map(x => `· ${window.escHtml(x)}`).join('<br>')}</div>` : '';

window.renderHistory = function() {
    const body = window.$('histBody'); if (!body) return;
    const esc = window.escHtml, H = window.undoHistory || [], pos = window.undoPos || 0, barrier = window.undoBarrier();
    const row = (time, text, right, cls = '') => `<div class="d-flex align-items-center gap-2 py-2 border-bottom ${cls}"><span class="small text-muted text-nowrap" style="min-width:110px;">${time}</span><span class="flex-grow-1 small" style="word-break:keep-all;">${text}</span>${right}</div>`;
    let h = '';
    // 되돌린 작업(위쪽, 최신순): 다시 적용 가능
    for (let j = H.length - 1; j >= pos; j--) {
        h += row(homeWhen(H[j].at), `<span class="text-decoration-line-through">${esc(H[j].label)}</span> <span class="badge bg-light text-secondary border">되돌림</span>${histDetail(H[j].detail)}`,
            `<button class="btn btn-sm btn-outline-success py-0 text-nowrap" onclick="histRedo(${j})"><i class="bi bi-arrow-clockwise"></i> 여기까지 다시 적용</button>`, 'text-muted');
    }
    h += `<div class="py-1 small fw-bold text-primary"><i class="bi bi-record-circle-fill"></i> 지금</div>`;
    // 적용된 작업(최신순)
    for (let i = pos - 1; i >= 0; i--) {
        const e = H[i];
        if (window.canUndoTo(i)) {
            h += row(homeWhen(e.at), esc(e.label) + histDetail(e.detail), `<button class="btn btn-sm btn-outline-danger py-0 text-nowrap" onclick="histUndo(${i})"><i class="bi bi-arrow-counterclockwise"></i> 이 작업부터 취소</button>`);
        } else if (i === barrier) {
            h += row(homeWhen(e.at), `🔒 ${esc(e.label)}` + histDetail(e.detail), '<span class="small text-danger text-nowrap">마감·해제 — 되돌릴 수 없음</span>', 'bg-light');
        } else {
            h += row(homeWhen(e.at), esc(e.label) + histDetail(e.detail), '<span class="small text-muted text-nowrap">마감 이전 — 되돌릴 수 없음</span>', 'text-muted');
        }
    }
    if (!H.length) h += '<div class="small text-muted py-2">이번 접속에서 한 작업이 아직 없습니다.</div>';
    // 이전 접속 기록(이름·시각만, 되돌릴 수 없음)
    const sandbox = !!(window.SysSet && window.SysSet.isSandbox);
    const older = sandbox ? [] : (window.activityLog || []).filter(e => e.at < (window.sessionStartAt || 0));
    if (older.length) {
        h += `<div class="mt-3 mb-1 small fw-bold text-secondary">이전 접속 기록 <span class="fw-normal">(되돌릴 수 없음)</span></div>`
            + older.slice(-30).reverse().map(e => row(homeWhen(e.at), esc(e.text) + histDetail(e.detail), '', 'text-muted')).join('');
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
