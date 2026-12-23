/* ==========================================================================
   파일닉네임: app-issue.js
   기능설명: 에듀파인 제출 서류 발행과 발행 이력 (2026-12-01) — 설계: 설계_발행이력.md,
            ../v2027/2027_설계메모.md 결정 1~7·13

   [왜] 이 시스템은 화면 금액을 저장하지 않고 열 때마다 다시 계산한다(헌법 제7조). 그래서 "그때 낸
   서류의 숫자"를 알 방법이 없었다. 상계 학생이 환불을 나눠 할 때 중간에 낸 서류와 나중 환불 이력서가
   어긋난 실제 사례(2026-11-30 백업)가 계기다.

   [무엇을] (2026-12-15 개편 — 두 학교 결재 문서 대조, 설계_발행이력.md §16)
   · 서류를 실제 결재 순서대로 둘로 나눠 낸다.
     [수납요구서 발행] 분기 초 수강 확정 때: 수납요구서 + 수강현황 종합. 그 뒤 추가·취소·낼 돈이 바뀌면
       수강 변동 명단(바뀐 학생만, 이전 → 이후) + 수납요구서(수정) + 수강현황 종합(수정).
     [환불 명단 발행] 환불이 생길 때마다: 아직 안 낸 환불만(회차). 합계·건별·예산별 + 분기 누계(참고),
       이미 낸 환불이 지워지거나 고쳐졌으면 [정정] 시트.
     교육비 청구서는 차수별로 따로 낸다(2026-12-02, [청구서 발행]).
   · (2026-12-01~14) 예전 [서류 발행]은 세 파일과 정정 서류를 한 번에 냈다. 그 기록(part 없는 SET)은
     두 쪽을 모두 낸 것으로 읽고, 그때 파일은 [발행 이력]에서 그대로 다시 받는다.
   · 바뀐 게 있으면 [제출용으로 발행] / [확인만 할게요]를 고른다. 확인만이면 기록하지 않는다.
   · 기록 1건 = 발행 1회. 그 분기 전체 스냅샷과 파일에 찍힌 숫자를 그대로 둔다.
   · 기록은 지우지 않는다. 다만 행정실에 내지 않은 발행은 그 쪽(수납/환불)의 가장 최근 발행일 때 [발행 취소]로 지운다.
   · 예전(서식별 버튼 시절) 기록도 그대로 읽고 비교 기준으로 쓴다.

   [어디에] window.issueLog. 장부와 같은 칸·같은 백업 파일에 들어가지만, 작업 기록(되돌리기) 대상이
   아니다 — 발행은 이미 일어난 사실이라 편집을 되돌려도 "그 서류를 냈다"는 기록은 남아야 한다.
   (app-db.js applyLoadedData·save·sysBackup 참고)

   ⚠ 이 파일은 금액을 계산하지 않는다. 엔진 결과(Hs)와 서식 모델을 옮겨 적고, 기록된 스냅샷과 지금
     스냅샷의 뺄셈만 한다.
   ========================================================================== */
'use strict';

window.ISSUE_FORMS = { EDU: '에듀파인 수납요구서', INVOICE: '교육비 청구서', REFUND: '환불 이력서', SET: '제출 서류' };   // 예전 서류별 기록의 이름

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
    // 💡 [2026-12-01] 변동 사유용: 조정 건과 상계 지정. 이 둘이 없는 예전 기록은 사유를 '기타'로만 댄다.
    const adj = [];
    (window.E || []).filter(e => e.q === q && (e.adjusts || []).length).forEach(e => {
        const id = window.uid(e.g, e.b, e.n, e.name);
        e.adjusts.forEach((a, i) => adj.push([id, e.course, i, String(a.title || ''), a.amtT || 0, a.amtB || 0, a.amtM || 0]));
    });
    adj.sort((a, b) => (a[0] + '|' + a[1] + '|' + a[2]).localeCompare(b[0] + '|' + b[1] + '|' + b[2]));
    const off = Object.keys((window.SysSet && window.SysSet.refundOffset) || {}).filter(k => k.startsWith(`${q}|`)).map(k => k.slice(String(q).length + 1)).sort();
    return { rows, refunds, names, adj, off };
};

// ==========================================================================
// 변동 사유 (2026-12-01): 두 스냅샷 사이에 금액이 바뀐 학생·강좌마다 왜 바뀌었는지.
//   환불(새로·지워짐) / 조정 / 상계 지정·해제 / 지원금 재배분(같은 학생의 다른 강좌 변동 때문) / 기타(요금표·지원 정보·설정 등).
//   바뀐 줄은 빠짐없이 하나 이상의 사유를 받는다(test: 사유 없는 변동 없음).
// ==========================================================================
window.issueChangeReasons = function(a, b) {
    const d = window.issueSnapshotDiff(a, b);
    const known = !!(a.adj && b.adj);                       // 조정·상계까지 비교할 수 있는가(예전 기록은 모름)
    const rk = r => r.join('|');
    const minus = (x, y) => { const s = new Set((y || []).map(rk)); return (x || []).filter(r => !s.has(rk(r))); };
    const refAdd = minus(b.refunds, a.refunds), refDel = minus(a.refunds, b.refunds);
    const adjAdd = known ? minus(b.adj, a.adj) : [], adjDel = known ? minus(a.adj, b.adj) : [];
    const oa = new Set(a.off || []), ob = new Set(b.off || []);
    const offOn = known ? [...ob].filter(x => !oa.has(x)) : [], offOff = known ? [...oa].filter(x => !ob.has(x)) : [];
    const courses = list => new Set(list.map(r => r[0] + '|' + r[1]));
    const refC = courses(refAdd.concat(refDel)), adjC = courses(adjAdd.concat(adjDel));
    const offS = new Set(offOn.concat(offOff));
    const evStu = new Set(refAdd.concat(refDel, adjAdd, adjDel).map(r => r[0]).concat(offOn, offOff));
    // 💡 [2026-12-15] 지원 대상 전환: 그 분기에 자유수강권을 한 푼도 안 쓰던 학생이 쓰게 됐거나(수익자 → 자유) 그 반대.
    //    학교가 반환·과목경정을 따로 처리하는 경우라(두 학교 첨부 §15-5b) 사유에 이름을 붙여 알아보게 한다.
    //    스냅샷의 자유 몫(수강료·교재비·재료비)을 학생별로 더해 0 ↔ 0보다 큼을 본다. 금액은 바꾸지 않고 사유 이름만이다.
    const freeBy = snap => { const m = {}; (snap.rows || []).forEach(r => { m[r[0]] = (m[r[0]] || 0) + (r[8] || 0) + (r[9] || 0) + (r[10] || 0); }); return m; };
    const fa = freeBy(a), fb = freeBy(b);
    const ids = new Set(Object.keys(fa).concat(Object.keys(fb)));
    const freeOn = [...ids].filter(id => fa[id] !== undefined && !fa[id] && fb[id] > 0);
    const freeOff = [...ids].filter(id => fa[id] > 0 && fb[id] !== undefined && !fb[id]);
    const onS = new Set(freeOn), offF = new Set(freeOff);
    const items = d.changed.map(ch => {
        const k = ch.id + '|' + ch.c, kinds = [];
        if (onS.has(ch.id)) kinds.push('자유수강권 대상 추가');
        if (offF.has(ch.id)) kinds.push('자유수강권 대상 해제');
        if (refC.has(k)) kinds.push('환불');
        if (adjC.has(k)) kinds.push('조정');
        if (offS.has(ch.id)) kinds.push('상계');
        if (!kinds.length && evStu.has(ch.id)) kinds.push('지원금 재배분');
        if (!kinds.length) kinds.push('기타');
        return { ...ch, kinds };
    });
    return { d, items, refAdd, refDel, adjAdd, adjDel, offOn, offOff, freeOn, freeOff, known };
};

// 사유를 한 줄로: "환불 1건(영어 개시전 · 최두나) · 조정 2건(…) · 상계 지정 1명 · 기타 금액 변동 1건"
window.issueReasonText = function(rs, names = {}) {
    const nm = id => ((names[id] || [])[1]) || String(id).split('-').pop();
    const first = (list, f) => list.length ? `(${f(list[0])}${list.length > 1 ? ` 외 ${list.length - 1}건` : ''})` : '';
    const parts = [];
    if (rs.refAdd.length) parts.push(`환불 ${rs.refAdd.length}건${first(rs.refAdd, r => `${r[1]} ${window.refTyName ? window.refTyName({ ty: r[3], sessIdx: r[4], ah: r[5] }) : r[3]} · ${nm(r[0])}`)}`);
    if (rs.refDel.length) parts.push(`지워진 환불 ${rs.refDel.length}건${first(rs.refDel, r => `${r[1]} · ${nm(r[0])}`)}`);
    const adjN = rs.adjAdd.length + rs.adjDel.length;
    if (adjN) parts.push(`조정 ${adjN}건${first(rs.adjAdd.concat(rs.adjDel), r => `${r[1]}${r[3] ? ' ' + r[3] : ''} · ${nm(r[0])}`)}`);
    if (rs.offOn.length) parts.push(`상계 지정 ${rs.offOn.length}명`);
    if (rs.offOff.length) parts.push(`상계 해제 ${rs.offOff.length}명`);
    if ((rs.freeOn || []).length) parts.push(`자유수강권 대상 추가 ${rs.freeOn.length}명`);
    if ((rs.freeOff || []).length) parts.push(`자유수강권 대상 해제 ${rs.freeOff.length}명`);
    const etc = rs.items.filter(x => x.kinds.includes('기타')).length;
    if (etc) parts.push(`기타 금액 변동 ${etc}건${rs.known ? '(요금표·지원 정보·설정 등)' : '(조정·요금표·설정 등 — 예전 기록이라 자세히 모름)'}`);
    return parts.join(' · ') || (rs.d.same ? '바뀐 금액 없음' : `금액 변동 ${rs.items.length}건`);
};

// ==========================================================================
// 발행 기록 저장 형식 2 (2026-12-01) — 발행 1건이 백업 파일 전체만큼 커서 줄인다.
//   · hash: 비교용 전체 글자 대신 16자리 지문(같은 내용이면 같은 지문)
//   · 시트 행: 칸 이름은 한 번만(keys), 줄은 값만(vals). 풀면 원래 모양 그대로(칸 순서 포함).
//   · 직전 발행(같은 분기)과 똑같은 시트는 { ref: [기록 id, 서류, 순번] }로만 적는다. 기록은 지우지 않으므로 끊기지 않는다.
//   ⚠ 읽을 때는 반드시 issueDocSheets(rec, doc)로 푼 시트를 쓴다.
// ==========================================================================
window.ISSUE_FMT = 2;
const issDigest = s => {
    let h1 = 0x811c9dc5, h2 = 0x9747b28c ^ s.length;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 16777619);
        h2 = Math.imul(h2 ^ c, 2246822519); h2 ^= h2 >>> 13;
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
};
window.issDigest = issDigest;
const MISSING = '\u001f';   // 그 줄에 없던 칸(값 null과 구분)
// 시트의 속성 순서를 그대로 둔다(rows 자리에 keys·vals) — 풀었을 때 원래 시트와 글자까지 같게
const packSheet = sh => {
    const out = {};
    Object.keys(sh).forEach(k => {
        if (k !== 'rows') { out[k] = sh[k]; return; }
        const rows = sh.rows || [], keys = [];
        rows.forEach(r => Object.keys(r).forEach(c => { if (!keys.includes(c)) keys.push(c); }));
        out.keys = keys;
        out.vals = rows.map(r => keys.map(c => (c in r ? (r[c] === undefined ? null : r[c]) : MISSING)));
    });
    return out;
};
const unpackSheet = p => {
    const out = {};
    Object.keys(p).forEach(k => {
        if (k === 'vals') return;
        if (k !== 'keys') { out[k] = p[k]; return; }
        out.rows = (p.vals || []).map(v => { const o = {}; p.keys.forEach((c, i) => { if (v[i] !== MISSING) o[c] = v[i]; }); return o; });
    });
    return out;
};
const findRec = id => (window.issueLog || []).find(r => r.id === id);
// 열 정의(머리글·색·너비)는 시트마다 반복돼 크다. 기록마다 서로 다른 것만 rec.cols에 한 번 담고, 시트에는 번호만 둔다.
// 직전 발행과 열 정의 목록이 같으면 rec.cols = { ref: 그 기록 id }.
//   표의 칸 하나는 열 정의 배열이거나, 앞 기록 표의 칸을 가리키는 { ref: [기록 id, 번호] }(같은 열 정의를 다시 적지 않는다).
const colsOf = (rec, depth = 0) => {
    const c = rec && rec.cols;
    if (!Array.isArray(c) || depth > 50) return [];
    return c.map(x => (Array.isArray(x) ? x : (colsOf(findRec(x.ref[0]), depth + 1)[x.ref[1]] || [])));
};
// 실제 열 정의를 가진 기록·번호(참조를 따라가 끝까지)
const colsHome = (rec, i, depth = 0) => {
    const x = rec && rec.cols && rec.cols[i];
    if (!x || depth > 50) return null;
    return Array.isArray(x) ? [rec.id, i] : colsHome(findRec(x.ref[0]), x.ref[1], depth + 1);
};
// 참조를 따라가 실제로 저장된 압축 시트와 그 시트를 가진 기록을 찾는다
const storedSheet = (rec, doc, i, depth = 0) => {
    const p = rec && rec.docs && rec.docs[doc] && rec.docs[doc].sheets[i];
    if (!p || depth > 50) return null;
    return p.ref ? storedSheet(findRec(p.ref[0]), p.ref[1], p.ref[2], depth + 1) : { p, owner: rec };
};
// 열 번호·줄 참조를 실제 값으로 되돌린 압축 시트(비교·풀기 공용)
//   · columns가 번호면 그 기록의 열 정의 표에서
//   · base가 있으면 vals의 숫자 칸은 "기준 시트의 그 번호 줄과 같음"(직전 발행과 같은 줄은 번호만 적는다)
const fullPacked = (st, depth = 0) => {
    if (!st || depth > 50) return null;
    const p = st.p;
    if (typeof p.columns !== 'number' && !p.base) return p;
    let baseVals = null;
    if (p.base) { const b = fullPacked(storedSheet(findRec(p.base[0]), p.base[1], p.base[2]), depth + 1); baseVals = b ? b.vals : []; }
    const out = {};
    Object.keys(p).forEach(k => {
        if (k === 'base') return;
        out[k] = k === 'columns' && typeof p.columns === 'number' ? colsOf(st.owner)[p.columns]
            : k === 'vals' && baseVals ? p.vals.map(v => (typeof v === 'number' ? baseVals[v] : v))
            : p[k];
    });
    return out;
};
const unpackCache = new Map();
window.issueDocSheets = function(rec, doc) {
    const d = rec && rec.docs && rec.docs[doc]; if (!d) return null;
    if (rec.fmt !== 2) return d.sheets;                       // 형식 1(이전): 그대로
    const key = rec.id + '|' + doc;
    if (!unpackCache.has(key)) unpackCache.set(key, d.sheets.map((p, i) => { const s = fullPacked(storedSheet(rec, doc, i)); return s ? unpackSheet(s) : null; }));
    return unpackCache.get(key);
};
// 직전 발행과 같은 시트는 참조로, 나머지는 압축해 담고 열 정의는 표로 모은다
const packDocs = (rec, prev) => {
    const cols = [], colIdx = new Map();
    Object.entries(rec.docs).forEach(([doc, d]) => {
        d.sheets = d.sheets.map((sh, i) => {
            const p = packSheet(sh), js = JSON.stringify(p);
            if (prev && prev.fmt === 2 && prev.docs && prev.docs[doc]) {
                const j = prev.docs[doc].sheets.findIndex((_, k) => { const s = fullPacked(storedSheet(prev, doc, k)); return s && JSON.stringify(s) === js; });
                if (j >= 0) { const s = prev.docs[doc].sheets[j]; return { ref: s.ref ? s.ref : [prev.id, doc, j] }; }
                // 같은 이름·같은 칸의 시트가 있으면, 그 시트와 같은 줄은 줄 번호만 적는다
                const k = prev.docs[doc].sheets.findIndex((_, x) => { const s = fullPacked(storedSheet(prev, doc, x)); return s && s.name === p.name && JSON.stringify(s.keys) === JSON.stringify(p.keys); });
                if (k >= 0) {
                    const bv = fullPacked(storedSheet(prev, doc, k)).vals, at = new Map();
                    bv.forEach((v, x) => { const vj = JSON.stringify(v); if (!at.has(vj)) at.set(vj, x); });
                    let hits = 0;
                    const vals = p.vals.map(v => { const x = at.get(JSON.stringify(v)); if (x === undefined) return v; hits++; return x; });
                    if (hits) {
                        const st = storedSheet(prev, doc, k);
                        const loc = prev.docs[doc].sheets[k].ref || [prev.id, doc, k];
                        const q2 = {}; Object.keys(p).forEach(key => { q2[key] = key === 'vals' ? vals : p[key]; if (key === 'vals') q2.base = st ? loc : null; });
                        Object.keys(q2).forEach(key => { p[key] = q2[key]; });
                        Object.keys(p).forEach(key => { if (!(key in q2)) delete p[key]; });
                    }
                }
            }
            if (Array.isArray(p.columns)) {
                const cj = JSON.stringify(p.columns);
                if (!colIdx.has(cj)) { colIdx.set(cj, cols.length); cols.push(p.columns); }
                p.columns = colIdx.get(cj);
            }
            return p;
        });
    });
    if (cols.length) {
        const prevCols = prev ? colsOf(prev).map(c => JSON.stringify(c)) : [];
        rec.cols = cols.map(c => {
            const j = prevCols.indexOf(JSON.stringify(c));
            return j >= 0 ? { ref: colsHome(prev, j) } : c;
        });
    }
    rec.fmt = 2;
};
// ── 스냅샷은 저장할 때만 줄인다 ─────────────────────────────────────────────
//   계산(차이·정정·사유)이 rec.snap을 바로 쓰므로 메모리에서는 늘 온전한 스냅샷을 둔다.
//   저장·백업할 때(issueLogForStore) 같은 분기 직전 기록과 같은 줄은 그 줄 번호로, 이름은 바뀐 것만 적고,
//   불러올 때(migrateIssueLog → expandStoredSnaps) 되돌린다.
window.issueLogForStore = function() {
    const last = {};
    return (window.issueLog || []).map(r => {
        if (!r.snap) return r;
        const prev = last[r.q]; last[r.q] = r;
        if (!prev || r.form !== 'SET' || r.fmt !== 2 || r.snap.sbase) return r;
        const at = new Map(prev.snap.rows.map((row, i) => [JSON.stringify(row), i]));
        const rows = r.snap.rows.map(row => { const i = at.get(JSON.stringify(row)); return i === undefined ? row : i; });
        const pn = prev.snap.names || {}, cn = r.snap.names || {};
        const names = {}; Object.keys(cn).forEach(id => { if (JSON.stringify(pn[id]) !== JSON.stringify(cn[id])) names[id] = cn[id]; });
        const nameDel = Object.keys(pn).filter(id => !(id in cn));
        const snap = {}; Object.keys(r.snap).forEach(k => { snap[k] = k === 'rows' ? rows : k === 'names' ? names : r.snap[k]; });
        snap.sbase = prev.id; if (nameDel.length) snap.nameDel = nameDel;
        return { ...r, snap };
    });
};
const expandStoredSnaps = log => {
    let n = 0;
    const byId = new Map();
    log.forEach(r => {
        const s = r.snap;
        if (s && s.sbase) {
            const b = byId.get(s.sbase);
            if (b) {
                const names = { ...(b.names || {}) };
                (s.nameDel || []).forEach(id => { delete names[id]; });
                Object.assign(names, s.names || {});
                const full = {};
                Object.keys(s).forEach(k => { if (k === 'sbase' || k === 'nameDel') return; full[k] = k === 'rows' ? s.rows.map(x => (typeof x === 'number' ? b.rows[x] : x)) : k === 'names' ? names : s[k]; });
                r.snap = full; n++;
            }
        }
        if (r.snap) byId.set(r.id, r.snap);
    });
    return n;
};

// 장부를 불러올 때 예전 형식의 기록을 형식 2로 바꾼다(내용은 그대로 — test: 바꾸기 전후 다시 받기가 같다)
window.migrateIssueLog = function() {
    const log = window.issueLog || [];
    let changed = expandStoredSnaps(log);
    log.forEach((rec, idx) => {
        if (typeof rec.hash === 'string' && rec.hash.length > 32) { rec.hash = issDigest(rec.hash); changed++; }
        if (rec.form !== 'SET' || rec.fmt === 2 || !rec.docs) return;
        let prev = null;
        for (let j = idx - 1; j >= 0; j--) if (log[j].q === rec.q && log[j].form === 'SET' && log[j].fmt === 2) { prev = log[j]; break; }
        packDocs(rec, prev);
        changed++;
    });
    if (changed) unpackCache.clear();
    return changed;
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
// 💡 [2026-12-02] 청구서 발행 기록(form 'INV')은 차수별 청구 장부라 여기서 빼고 따로 본다(invoiceLedger).
window.latestSubmittedIssue = function(q) {
    const log = window.issueLog || [];
    for (let i = log.length - 1; i >= 0; i--) if (log[i].q === q && log[i].status !== '미제출' && log[i].form !== 'INV') return log[i];
    return null;
};

// 예전 서류별 기록(form EDU·INVOICE·REFUND)에 찍힌 시트(정정 기록이면 정정 전 원본 시트)
const formSheetsOf = rec => rec.formSheets || (rec.kind !== '정정' ? rec.sheets : null);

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
    // 💡 [2026-12-15] 환불 명단(part 'RFD')은 맨 앞이 [합계]라 '전체(…)' 시트를 이름으로 찾는다. 예전 기록은 맨 앞이 전체.
    if (rec.form === 'SET') {
        if (!(rec.docs && rec.docs.REFUND && rec.docs.REFUND.nBase)) return null;
        const sh = window.issueDocSheets(rec, 'REFUND').slice(0, rec.docs.REFUND.nBase);
        return sh.find(s => s && String(s.name).startsWith('전체(')) || null;
    }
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
    // 회차 = 환불 이력서 파일(환불 줄이든 정정 서류만이든)이 나간 발행의 순번. 예전 방식의 수납요구서·청구서만 받은 기록은 세지 않는다.
    const stmts = recs.map((r, i) => i).filter(i => recs[i].form === 'SET' ? !!(recs[i].docs && recs[i].docs.REFUND) : recs[i].form === 'REFUND');
    const used = new Map();
    const stored = (from, x) => {
        for (const j of stmts) {
            if (j < from) continue;
            const sh = refundSheetOf(recs[j]); if (!sh) continue;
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
        // 💡 [2026-12-02] '처음 실린 발행'이 아니라 '지금까지 끊기지 않고 실려 온 구간의 시작'을 본다.
        //    환불을 지웠다가(되돌리기·삭제) 같은 내용으로 다시 넣으면, 그 사이 발행에서 '지워진 환불'로 정정됐으므로
        //    다시 넣은 환불은 아직 안 낸 새 환불이다(예전엔 첫 발행 기록을 찾아 '1회 발행'으로 잘못 표시).
        let runStart = -1;
        if (recs.length && sets[recs.length - 1].has(x.ikey)) {
            runStart = recs.length - 1;
            while (runStart > 0 && sets[runStart - 1].has(x.ikey)) runStart--;
        }
        const firstStmt = runStart < 0 ? -1 : stmts.findIndex(i => i >= runStart);
        x.round = (firstStmt >= 0 ? firstStmt : stmts.length) + 1;
        x.inStatement = firstStmt >= 0;
        x.issuedAtText = x.inStatement ? issTime(recs[stmts[firstStmt]].at[0]) : '';   // 그 환불 이력서를 처음 낸 시각
        x.firstAny = runStart;                                 // 지금 구간이 처음 반영된 발행(서식 무관), 없으면 -1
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

// ==========================================================================
// 서류를 업무 순서대로 나눈다 (2026-12-15, 설계_발행이력.md §16 — 사용자 결정 "추천대로 시작")
//   [왜] 실제 결재는 분기 초에 수납요구서(+수강신청 결과)를 한 번, 환불은 생길 때마다 그 회차분만 낸다
//   (두 학교 결재 문서 대조, §15-5b). [서류 발행] 하나가 둘을 묶어 내서 순서가 실무와 달랐다.
//   [무엇을] 발행 기록(form 'SET')에 part를 단다.
//     · 'ENR' = [수납요구서 발행]: 처음엔 수납요구서 + 수강현황 종합. 그 뒤 수강 변동이 있으면
//       수강 변동 명단 + 수납요구서(수정) + 수강현황 종합(수정).
//     · 'RFD' = [환불 명단 발행]: 아직 안 낸 환불(이번 회차분)만. 합계 · 전체 · 예산별 3장 + 분기 누계(참고),
//       이미 낸 환불이 지워졌으면 정정 시트.
//     · part가 없는 예전 기록은 두 쪽을 모두 낸 것으로 읽는다. 예전 서류별 기록(EDU·INVOICE = 수납 쪽, REFUND = 환불 쪽)도 읽는다.
//   ⚠ 금액을 계산하지 않는다. 엔진 결과와 서식 모델을 옮기고, 스냅샷끼리 빼기만 한다.
// ==========================================================================
const recParts = r => r.form === 'INV' ? [] : r.form === 'SET' ? (r.part ? [r.part] : ['ENR', 'RFD']) : r.form === 'REFUND' ? ['RFD'] : ['ENR'];
window.issueCovers = (r, part) => recParts(r).includes(part);
// 그 분기에서 part 쪽 서류의 가장 최근 발행(기준에서 뺀 예전 기록은 제외)
window.latestIssueFor = function(q, part) {
    const log = window.issueLog || [];
    for (let i = log.length - 1; i >= 0; i--) if (log[i].q === q && log[i].status !== '미제출' && window.issueCovers(log[i], part)) return log[i];
    return null;
};
const PART_NAME = { ENR: '수납요구서', RFD: '환불 명단' };

// ── 수강 변동: 지난 수납요구서 발행 → 지금 ───────────────────────────────────
//   환불만으로 바뀐 줄은 빼고 센다(환불은 환불 명단으로 돌려준다 — 실무에서 환불 때 수납요구서는 다시 내지 않는다).
//   단 개시 전 취소(BEFORE)는 학부모가 아직 안 냈을 수 있어 여기에도 '취소(개시 전)'으로 잡는다(사용자 결정 2026-12-15, §16-7 1).
//   상계로 같은 학생의 다른 강좌 낼 돈이 바뀐 줄('지원금 재배분')은 수강 변동이다.
window.enrollChanges = function(baseSnap, cur) {
    const rs = window.issueChangeReasons(baseSnap, cur);
    const before0 = new Set(rs.refAdd.filter(r => r[3] === 'BEFORE').map(r => r[0] + '|' + r[1]));
    const refundOnly = x => x.kinds.length === 1 && x.kinds[0] === '환불';
    const items = rs.items.filter(x => !refundOnly(x) || before0.has(x.key)).map(x => ({
        ...x, kind: !x.before ? '추가' : !x.after ? '취소' : before0.has(x.key) ? '취소(개시 전)' : '금액 변경',
    }));
    const skipped = rs.items.filter(x => refundOnly(x) && !before0.has(x.key));
    return { rs, items, skipped };
};
window.enrollChangeText = function(items) {
    if (!items.length) return '바뀐 학생 없음';
    const by = {}; items.forEach(x => { by[x.kind] = (by[x.kind] || 0) + 1; });
    const stu = new Set(items.map(x => x.id)).size;
    return `학생 ${stu}명(${['추가', '취소', '취소(개시 전)', '금액 변경'].filter(k => by[k]).map(k => `${k} ${by[k]}건`).join(' · ')})`;
};

// 수강 변동 명단 파일(시트 2장): 학생·강좌별 낼 돈 이전 → 이후, 학과·항목별 요약
window.enrollChangeModel = function(base, q, items) {
    const cur = window.issueSnapshot(q);
    const is3D = window.SysSet && window.SysSet.accType === 'SEPARATED';
    const nameOf = id => (cur.names[id] || (base.snap.names || {})[id] || [id, '']);
    const sub = `${q}분기 · 지난 수납요구서 = ${issTime(base.at[base.at.length - 1])} 발행 · 단위: 원`;
    const its = [['수강료', 0], ['교재비', 1]].concat(is3D ? [['재료비', 2]] : []);
    const v = (r, k, j) => (r ? r[SNAP_I[k][j]] || 0 : 0);
    const rows = items.slice()
        .sort((x, y) => String(nameOf(x.id)[0]).localeCompare(String(nameOf(y.id)[0])) || x.c.localeCompare(y.c))
        .map(x => {
            const row = { '구분': x.kind, '학적': nameOf(x.id)[0], '이름': nameOf(x.id)[1], '강좌명': x.c };
            const src = x.after || x.before;
            its.forEach(([il, j]) => { row[`원가_${il}`] = v(src, 'bill', j); });
            row['지원'] = ['cho3', 'free'].reduce((s, k) => s + its.reduce((t, [, j]) => t + v(x.after, k, j), 0), 0);
            its.forEach(([il, j]) => { row[`이전_${il}`] = v(x.before, 'self', j); row[`이후_${il}`] = v(x.after, 'self', j); });
            row['이전_계'] = its.reduce((s, [il]) => s + row[`이전_${il}`], 0);
            row['이후_계'] = its.reduce((s, [il]) => s + row[`이후_${il}`], 0);
            row['차액'] = row['이후_계'] - row['이전_계'];
            row['사유'] = x.kind === '취소(개시 전)' ? '개시 전 취소' : x.kinds.join('·');
            return row;
        });
    // 학과·항목별 요약(이 명단에 실린 줄만)
    const acc = {};
    items.forEach(x => its.forEach(([il, j]) => {
        const k = `${deptOf(x.c)}|${il}`;
        const a = acc[k] = acc[k] || { dept: deptOf(x.c), item: il, j, b: 0, a: 0, n: 0 };
        const b0 = v(x.before, 'self', j), a0 = v(x.after, 'self', j);
        a.b += b0; a.a += a0; if (a0 !== b0) a.n++;
    }));
    const sumRows = Object.values(acc).filter(x => x.a !== x.b)
        .sort((x, y) => x.dept.localeCompare(y.dept) || x.j - y.j)
        .map(x => ({ '학과': x.dept, '항목': x.item, '이전 요구액': x.b, '이후 요구액': x.a, '증감': x.a - x.b, '인원': x.n }));
    const T = { key: '학적', label: '학적', type: 'text', width: 9 };
    const N = { key: '이름', label: '이름', type: 'text', width: 10 };
    const money = (p, g, tone) => its.map(([il]) => ({ key: `${p}_${il}`, group: g, label: il, type: 'num', tone, width: 10 }));
    return { sheets: [
        { name: '수강 변동', title: `방과후학교 ${q}분기 수강 변동 명단`, sub,
          columns: [{ key: '구분', label: '구분', type: 'text', width: 11 }, T, N,
              { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
              ...money('원가', '수강료(원가)', 'base'),
              { key: '지원', label: '초3·자유', group: '지원', type: 'num', tone: 'free', width: 10 },
              ...money('이전', '낼 돈(이전)', 'self'), { key: '이전_계', label: '계', group: '낼 돈(이전)', type: 'num', tone: 'self', width: 10 },
              ...money('이후', '낼 돈(이후)', 'self'), { key: '이후_계', label: '계', group: '낼 돈(이후)', type: 'num', tone: 'self', width: 10 },
              { key: '차액', label: '차액', type: 'num', width: 10 },
              { key: '사유', label: '사유', type: 'text', align: 'left', width: 16 }],
          rows, total: { label: '합계' }, freezeCols: 4,
          emptyText: '지난 수납요구서 뒤로 바뀐 학생이 없습니다.',
          notes: ['· 지난 수납요구서를 낸 뒤 추가·취소되거나 낼 돈(자부담)이 바뀐 학생입니다. 행정실은 이 명단으로 수납을 더하거나 줄입니다. 차액 = 이후 − 이전.',
                  '· 수강 중 환불로 줄어든 금액은 [환불 명단]으로 따로 돌려주므로 여기에 넣지 않습니다.',
                  '· 사유 "자유수강권 대상 추가"는 지난 수납요구서 뒤 자유수강권을 쓰게 된 학생입니다(수익자 → 지원 대상). 이미 낸 돈을 돌려주거나 지급한 강사료의 재원을 옮기는(과목경정) 학교는 이 줄을 보고 처리하세요.',
                  '· "취소(개시 전)"은 수업 시작 전 취소입니다. 아직 안 냈으면 수납을 취소하고, 이미 냈으면 환불 명단으로 돌려줍니다(두 서류에 모두 실립니다 — 한쪽만 처리하세요).',
                  '· 함께 받은 수납요구서(수정)·수강현황 종합(수정)은 지금 숫자 전체(환불 뒤 금액)입니다.'] },
        { name: '학과별 요약', title: `방과후학교 ${q}분기 수강 변동 — 학과·항목별`, sub, portrait: true,
          columns: [{ key: '학과', label: '학과(부서)', type: 'text', align: 'left', width: 18 },
              { key: '항목', label: '항목', type: 'text', width: 8 },
              { key: '이전 요구액', label: '이전 요구액', type: 'num', tone: 'self', width: 13 },
              { key: '이후 요구액', label: '이후 요구액', type: 'num', tone: 'self', width: 13 },
              { key: '증감', label: '증감', type: 'num', tone: 'self', width: 12 },
              { key: '인원', label: '인원', type: 'int', width: 8 }],
          rows: sumRows, total: { label: '합계' }, freezeCols: 2,
          emptyText: '수납 요구액이 바뀐 학과·항목이 없습니다.',
          notes: ['· [수강 변동] 시트에 실린 줄만 학과·항목별로 더했습니다. 증감 합계 = [수강 변동]의 차액 합계.'] },
    ] };
};

window.issueFileNameOf = function(kind, q, tag = '') {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const name = { EDU: '에듀파인_수납요구서', ENROLL: '수강현황종합', CHG: '수강변동명단', REFUND: '환불명단' }[kind] || kind;
    return `${q}분기_${name}_${p(d.getMonth() + 1)}${p(d.getDate())}${tag}.xlsx`;
};

// [수납요구서 발행] 묶음: 파일 목록과 기준·변동. 기록·다운로드는 하지 않는다.
window.buildEnrollSet = function(q, tag = '') {
    const cur = window.issueSnapshot(q);
    const base = window.latestIssueFor(q, 'ENR');
    const ch = base ? window.enrollChanges(base.snap, cur) : null;
    const items = ch ? ch.items : [];
    const edu = window.eduModel(q), enr = window.enrollReportModel ? window.enrollReportModel(q) : null;
    const fix = items.length ? '_수정' : '';
    const files = [];
    if (items.length) files.push({ doc: 'CHG', file: window.issueFileNameOf('CHG', q, tag), sheets: window.enrollChangeModel(base, q, items).sheets });
    if (edu) files.push({ doc: 'EDU', file: window.issueFileNameOf('EDU', q, fix + tag), sheets: edu.sheets });
    if (enr) files.push({ doc: 'ENROLL', file: window.issueFileNameOf('ENROLL', q, fix + tag), sheets: enr.sheets });
    return { part: 'ENR', q, cur, base, ch, items, files, corr: items.length > 0 };
};

// [환불 명단 발행] 묶음: 아직 환불 명단으로 안 낸 환불(이번 회차) + 이미 낸 뒤 지워진 환불(정정)
window.buildRefundSet = function(q, tag = '') {
    const cur = window.issueSnapshot(q);
    const base = window.latestIssueFor(q, 'RFD');
    const ls = window.refundItems(q);
    const fresh = ls.filter(x => x.inStatement === false);
    const rk = r => r.join('|');
    const now = new Set(cur.refunds.map(rk));
    // 지워진 환불: 지난 환불 쪽 발행 때 있던(= 그때 다 낸) 환불 중 지금 없는 것. 금액을 고친 환불은 '지워짐 + 새 환불'로 나온다.
    const removed = base ? (base.snap.refunds || []).filter(r => !now.has(rk(r))) : [];
    const files = [];
    const round = fresh.length ? fresh[0].round : (ls.rounds || []).length + 1;
    if (fresh.length || removed.length) {
        const sheets = window.refundRoundSheets(q, round, ls, fresh, removed, cur, base);
        files.push({ doc: 'REFUND', file: window.issueFileNameOf('REFUND', q, `_${round}회${tag}`), sheets: sheets.sheets, nBase: sheets.nBase });
    }
    return { part: 'RFD', q, cur, base, ls, fresh, removed, round, files, corr: removed.length > 0 };
};

// 환불 명단 시트: [합계] + 이번 회차 전체·예산별 3장(= nBase) + [분기 누계] + (지워진 환불이 있으면) [정정]
window.refundRoundSheets = function(q, round, ls, fresh, removed, cur, base) {
    const is3D = window.SysSet && window.SysSet.accType === 'SEPARATED';
    const its = [['수강료', 'T'], ['교재비', 'B']].concat(is3D ? [['재료비', 'M']] : []);
    const sub = `${q}분기 ${round}회 · 이번 회차 환불 ${fresh.length}건 · 단위: 원`;
    const sheets = [];
    // 합계: 예산(수익자부담·초3·자유) × 항목 반환액
    const bk = [['자부담', 'self', '수익자부담'], ['초3', 'cho3', '초3 지원금'], ['자유', 'free', '자유수강권']];
    const sumRows = its.map(([il, k]) => {
        const row = { '구분': `${il} 반환` };
        bk.forEach(([, s, lab]) => { row[lab] = fresh.reduce((t, x) => t + (x.split[s + k] || 0), 0); });
        row['계'] = bk.reduce((t, [, , lab]) => t + row[lab], 0);
        return row;
    });
    const cnt = { '구분': '건수' };
    bk.forEach(([, s, lab]) => { cnt[lab] = fresh.filter(x => its.some(([, k]) => (x.split[s + k] || 0) > 0)).length; });
    cnt['계'] = fresh.length;
    sheets.push({
        name: '합계', title: `방과후학교 ${q}분기 ${round}회 환불 명단 — 합계`, sub, portrait: true,
        columns: [{ key: '구분', label: '구분', type: 'text', width: 12 },
            ...bk.map(([, s, lab]) => ({ key: lab, label: lab, type: 'num', tone: s === 'self' ? 'base' : s, width: 13 })),
            { key: '계', label: '계', type: 'num', width: 13 }],
        rows: sumRows, total: { label: '합계' }, freezeCols: 1,
        notes: [`· 건수: 수익자부담 ${cnt['수익자부담']}건 · 초3 ${cnt['초3 지원금']}건 · 자유 ${cnt['자유수강권']}건 (한 건이 여러 예산에 걸칠 수 있어 계와 다를 수 있습니다) · 전체 ${fresh.length}건`,
                '· 이번 회차(지난 환불 명단 이후)에 생긴 환불만 더했습니다. 건별 내역은 옆 시트, 분기 전체는 [누계] 시트에 있습니다.',
                ...(removed.length ? ['· 이미 낸 환불 중 지워지거나 고친 것은 [정정] 시트에 있습니다. 이 합계에는 들어 있지 않습니다.'] : [])],
    });
    const fl = fresh.slice(); fl.rounds = ls.rounds;
    const roundSheets = fresh.length ? window.refundSheetsOf(q, fl, `${q}분기 ${round}회`, sub) : [];
    roundSheets.forEach(s => sheets.push(s));
    const nBase = sheets.length;
    const all = window.refundSheetsOf(q, ls, `${q}분기`, `${q}분기 · 환불 ${ls.length}건 전체(누계) · 단위: 원`)[0];
    sheets.push({ ...all, name: `누계(${q}분기)`, title: '방과후학교 환불 이력서 — 분기 누계(참고)' });
    if (removed.length) {
        const nameOf = id => (cur.names[id] || (base.snap.names || {})[id] || [id, '']);
        sheets.push({
            name: '정정', title: `방과후학교 ${q}분기 환불 정정 — 이미 낸 환불 중 지워지거나 고친 것`,
            sub: `${q}분기 · 지난 환불 명단 = ${issTime(base.at[base.at.length - 1])} 발행 · 단위: 원`,
            columns: [{ key: '학적', label: '학적', type: 'text', width: 9 }, { key: '이름', label: '이름', type: 'text', width: 10 },
                { key: '강좌명', label: '강좌명', type: 'text', align: 'left', width: 18 },
                { key: '사유', label: '그때 낸 환불', type: 'text', align: 'left', width: 20 },
                ...its.map(([il], i) => ({ key: il, label: il, group: '그때 낸 환불액', type: 'num', width: 11 })),
                { key: '합계', label: '합계', group: '그때 낸 환불액', type: 'num', width: 11 }],
            rows: removed.map(r => {
                const o = { '학적': nameOf(r[0])[0], '이름': nameOf(r[0])[1], '강좌명': r[1],
                    '사유': window.refTyName ? window.refTyName({ ty: r[3], sessIdx: r[4], ah: r[5] }) : r[3] };
                its.forEach(([il], i) => { o[il] = r[7 + i] || 0; });
                o['합계'] = its.reduce((t, [il]) => t + o[il], 0);
                return o;
            }),
            total: { label: '합계' }, freezeCols: 3,
            notes: ['· 지난 환불 명단에 실었지만 지금 장부에서 지워졌거나 금액을 고친 환불입니다. 고친 환불은 바뀐 내용으로 이번 회차에 다시 실렸습니다.',
                    '· 이미 돌려준 돈이면 행정실과 처리 방법(반환 취소·추가 징수)을 정하세요.'],
        });
    }
    return { sheets, nBase };
};

// 발행 묶음의 지문: 스냅샷 + 시트 이름·행(안내문은 발행할 때마다 문구가 달라질 수 있어 뺀다)
window.issueSetHash = function(set) {
    const plain = set.files.map(f => [f.doc, (f.doc === 'REFUND' ? f.sheets.slice(0, f.nBase) : f.sheets).map(s => [s.name, s.rows])]);
    return issDigest(JSON.stringify([set.part || '', set.cur.rows, set.cur.refunds, plain]));
};

// 발행 기록. 같은 쪽의 바로 앞 기록이 같은 숫자면(파일 없이 등록한 기록을 파일로 받을 때 등) 새 기록 없이 시각만 더한다.
window.recordIssueSet = function(set, { manual = false } = {}) {
    window.issueLog = window.issueLog || [];
    const { q, cur, base, corr, files, part } = set;
    const hash = window.issueSetHash(set);
    const now = new Date().toISOString();
    const last = part ? window.latestIssueFor(q, part) : window.latestSubmittedIssue(q);
    const lastAny = window.issueLog.filter(r => r.q === q && r.form !== 'INV').pop();
    if (!corr && last && last === lastAny && last.form === 'SET' && last.part === part && last.hash === hash) {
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
    if (part) rec.part = part;
    if (part === 'RFD') { rec.round = set.round; rec.nFresh = set.fresh.length; rec.nRemoved = set.removed.length; }
    if (part === 'ENR' && set.items) rec.nChanged = set.items.length;
    // 형식 2로 담는다: 같은 분기 직전 발행과 같은 시트는 참조로
    const prev = window.issueLog.filter(r => r.q === q && r.form === 'SET' && r.fmt === 2).pop() || null;
    packDocs(rec, prev);
    window.issueLog.push(rec);
    // 💡 [2026-12-02] 발행은 새 시점이다. 그 전에 되돌린 작업을 발행 뒤에 [다시 적용]하면 낸 숫자가 말없이 바뀌므로 목록을 비운다.
    if (Array.isArray(window.undoHistory) && window.undoPos < window.undoHistory.length) {
        window.undoHistory.length = window.undoPos; window.undoTip = null;
        if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
    }
    const what = part === 'RFD' ? `환불 명단 ${set.round}회${set.removed.length ? ' (정정 포함)' : ''}` : part === 'ENR' ? `수납요구서${corr ? ' 수정(수강 변동 명단 포함)' : ''}` : '서류';
    if (typeof window.logActivity === 'function') window.logActivity(`${what} 발행: ${q}분기${manual ? ' — 기존에 낸 서류 등록' : ''}`);
    if (typeof window.save === 'function') window.save();
    return rec;
};

// ==========================================================================
// 교육비 청구서 = 차수별 청구 (2026-12-02, 헌법 제5조 6항 — 설계_발행이력.md §14)
//   [왜] 교육비 청구서만 차수마다 행정실에 낸다(사용자). 낸 뒤 그 차수 금액이 바뀌면 낸 청구서를 다시 내지 않고,
//   다음 청구서에서 '이전 차수 정정분'으로 더하거나 뺀다(사용자 결정 2026-12-02 — "나 방법으로 가자").
//   [무엇을] · [N차수 청구서 발행] 1회 = 기록 1건(form 'INV'): 이번에 청구한 차수의 부서별 금액(bill), 함께 실은
//              정정분(corr), 그때 받은 파일. 발행하면 그 분기 1~N차수를 잠근다(발행 = 마감).
//            · 파일은 지금처럼 분기 합산 + 1·2·3차수를 모두 담되, 이번 청구 차수를 맨 앞에 두고 탭마다 상태
//              (이번 청구 / 청구함 / 예정 / 참고용)를 제목에 적는다(사용자 결정 — "분기별 차수별 탭으로 한번에").
//            · 청구한 금액 = 예전 방식 발행(분기 청구서 파일 안의 차수별 청구서) + INV 기록의 bill + corr.
//            · 정정분 = 지금 청구서 금액 − 청구한 금액(청구한 차수만, 이번 청구서의 분기까지).
//            · 모든 차수를 청구한 분기의 정정분은 다음 분기 첫 청구서에 싣는다. 다음 분기가 없으면(4분기)
//              정정분만 담은 '정정 청구서'를 따로 낸다.
//   ⚠ 금액을 계산하지 않는다. 청구서 행(invoiceDeptRows)을 옮기고 빼기만 한다.
// ==========================================================================
const INV_KEYS = ['청구인원', '원가_수강료(계)', '원가_강사료', '원가_수용비', '초3공제_수강료(계)', '초3공제_강사료', '초3공제_수용비',
    '자유공제_수강료(계)', '자유공제_강사료', '자유공제_수용비', '자부담_최종청구(계)', '자부담_강사료', '자부담_수용비'];
window.INV_KEYS = INV_KEYS;
const invZero = () => INV_KEYS.map(() => 0);
const rowsToMap = rows => { const m = {}; (rows || []).forEach(r => { m[r['부서명']] = INV_KEYS.map(k => r[k] || 0); }); return m; };
const addMap = (into, m, sign = 1) => {
    Object.entries(m || {}).forEach(([d, v]) => { const t = (into[d] = into[d] || invZero()); v.forEach((x, i) => { t[i] += sign * (x || 0); }); });
    return into;
};
const sessKey = (q, s) => `${q}|${s}`;
const fmtW = n => (window.fmt ? window.fmt(n) : String(n));
const signW = n => `${n > 0 ? '+' : ''}${fmtW(n)}`;

// 청구 장부: billed = { 'q|s': { 부서: [INV_KEYS 값] } }(청구한 차수는 내역이 없어도 열쇠가 있다), when = { 'q|s': 처음 청구 시각 }
// 💡 [2026-12-22] 예전 방식(v261201a~e) 기록의 청구 부분. 그때는 분기 [서류 발행] 한 번이 수납요구서·환불 이력서와 함께
//    1·2·3차수 교육비 청구서를 모두 냈다. 그 기록 하나에서 차수별 청구 금액을 꺼낸다: { 'q|s': { 부서: [INV_KEYS 값] } }.
//    ⚠ 2027학년도 장부에는 이런 기록이 없다 — 새 학년도 첫 분기를 시작할 때 이 함수와 부르는 곳(청구 장부·발행 이력)을
//       함께 정리한다(사용자 결정 2026-12-22, 저장된 기록을 바꾸지 않고 화면에서만 지금 구조로 풀어 보여 주기로 함).
const legacyInvSess = r => {
    const out = {};
    (window.issueDocSheets(r, 'INVOICE') || []).forEach(sh => {
        const m = sh && /^청구서\((\d+)차수\)$/.exec(sh.name);
        if (m) out[sessKey(r.q, +m[1])] = rowsToMap(sh.rows);
    });
    return out;
};
const isLegacyInv = r => r && r.form === 'SET' && !r.part && r.docs && r.docs.INVOICE;
window.invoiceLedger = function() {
    // fixed: 차수마다 마지막으로 정정분을 낸 시각. 💡 [2026-12-23] 정정분을 낸 뒤의 차수 시트가 '청구함 · 처음 청구 시각 · 금액 그대로'로
    //   나와, 정정이 반영된 숫자를 처음 청구한 금액으로 읽게 했다 → 시트 제목에 정정 반영 시각을 함께 적는 데 쓴다.
    const billed = {}, when = {}, fixed = {};
    const log = (window.issueLog || []).filter(r => r.status !== '미제출');
    for (let q = 1; q <= 4; q++) {
        // 예전 방식: 가장 최근 발행이 청구한 금액(뒤 발행은 앞 발행을 통째로 바꿔 냈다). 청구 시각은 그 차수를 처음 청구한 발행.
        //   (지금 구조로 보면 처음 발행 = 차수 청구, 뒤 발행 = 정정분 — 더하면 가장 최근 발행과 같다)
        const recs = log.filter(r => r.q === q && isLegacyInv(r));
        if (!recs.length) continue;
        let prev = {};
        recs.forEach(r => {
            const cur = legacyInvSess(r);
            Object.keys(cur).forEach(k => {
                if (!when[k]) when[k] = issTime(r.at[0]);
                else if (JSON.stringify(cur[k]) !== JSON.stringify(prev[k])) fixed[k] = issTime(r.at[0]);
            });
            prev = cur;
        });
        Object.assign(billed, prev);
    }
    log.filter(r => r.form === 'INV').forEach(r => {
        Object.entries(r.bill || {}).forEach(([k, m]) => { billed[k] = addMap(billed[k] || {}, m); if (!when[k]) when[k] = issTime(r.at[0]); });
        Object.entries(r.corr || {}).forEach(([k, m]) => {
            billed[k] = addMap(billed[k] || {}, m);
            if (Object.values(m).some(d => d.some(x => x))) fixed[k] = issTime(r.at[0]);
        });
    });
    return { billed, when, fixed };
};
window.billedSessions = function(q, billed = window.invoiceLedger().billed) {
    return Object.keys(billed).filter(k => k.startsWith(q + '|')).map(k => +k.split('|')[1]).sort((a, b) => a - b);
};
// 다음에 청구할 차수(1부터). 다 청구했으면 0.
window.nextInvoiceSess = function(q, billed = window.invoiceLedger().billed) {
    const done = window.billedSessions(q, billed);
    const next = (done.length ? done[done.length - 1] : 0) + 1;
    return window.invoiceSessionNos(q).includes(next) ? next : 0;
};
// 이전 차수 정정분: 청구한 차수 중 지금 청구서 금액이 청구한 금액과 다른 부서(upToQ 분기까지)
window.pendingInvoiceCorrections = function(upToQ = 4, billed = window.invoiceLedger().billed) {
    const out = [];
    Object.keys(billed).map(k => k.split('|').map(Number)).filter(([q]) => q <= upToQ)
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([q, s]) => {
            const b = billed[sessKey(q, s)] || {}, a = rowsToMap(window.invoiceDeptRows(q, s));
            [...new Set([...Object.keys(b), ...Object.keys(a)])].sort().forEach(dept => {
                const bv = b[dept] || invZero(), av = a[dept] || invZero();
                const delta = av.map((x, i) => x - bv[i]);
                if (delta.some(x => x !== 0)) out.push({ q, s, dept, before: bv, after: av, delta });
            });
        });
    return out;
};
// 💡 [2026-12-17] 정정분이 "무엇이 얼마나" 바뀐 것인지 화면 말로 적는다. 예전에는 '원가 0원'만 적어서, 지원금 조정처럼
//    원가는 그대로이고 누가 내는지만 바뀐 정정분이 "안 바뀐 것"처럼 읽혔다(사용자 지적).
//    · 원가가 바뀌면 그 금액, 그대로면 "수강료 원가는 그대로"라고 적고, 괄호에 초3 지원금·자유수강권·자부담 증감을 붙인다.
//    · 부서마다 늘고 준 금액이 합쳐서 0원이면 그렇다고 말하고, 부서별 증감을 어디서 보는지 알린다.
const CORR_PAYERS = [['초3공제_수강료(계)', '초3 지원금'], ['자유공제_수강료(계)', '자유수강권'], ['자부담_최종청구(계)', '자부담']];
const CORR_SUMS = ['원가_수강료(계)', ...CORR_PAYERS.map(p => p[0])];
window.invoiceCorrWhat = function(cs) {
    const sum = k => cs.reduce((a, c) => a + (c.delta[vIdx(k)] || 0), 0);
    const cost = sum('원가_수강료(계)'), ppl = sum('청구인원');
    const pay = CORR_PAYERS.filter(([k]) => sum(k)).map(([k, l]) => `${l} ${signW(sum(k))}원`);
    const pplTxt = ppl ? `청구인원 ${ppl > 0 ? '+' : ''}${ppl}명, ` : '';
    if (cost || pay.length) {
        const head = cost ? `수강료 원가 ${signW(cost)}원` : '수강료 원가는 그대로';
        // 원가 증감이 자부담 한 곳에서만 났으면(같은 금액) 괄호는 군말이다
        const onlySelf = cost && pay.length === 1 && sum('자부담_최종청구(계)') === cost;
        return pplTxt + head + (pay.length && !onlySelf ? `(${pay.join(' · ')})` : '');
    }
    const moved = cs.some(c => CORR_SUMS.some(k => c.delta[vIdx(k)]));
    if (moved) return `${pplTxt}부서끼리 늘고 준 금액이 같아 합계는 0원 — 부서별 증감은 청구서 파일의 '이전 차수 정정분' 시트에 나옵니다`;
    return ppl ? `청구인원 ${ppl > 0 ? '+' : ''}${ppl}명(금액은 그대로)` : '강사료·수용비 나눔만 바뀜(합계 금액은 그대로)';
};
// 💡 [2026-12-17 사용자 요청] "부서 2곳"이 아니라 바뀐 부서를 바로, 부서마다 무엇이 바뀌었는지 한 줄씩 적는다.
//    줄 = 차수·부서 하나(pendingInvoiceCorrections의 한 건). 차수가 하나뿐이면 부르는 쪽 머리말이 말하므로 줄에선 뺀다.
//    많으면 앞의 max줄만 두고 나머지는 청구서 파일의 시트를 가리킨다(파일에는 다 나온다).
window.invoiceCorrLines = function(cs, { always = false, max = 6 } = {}) {
    const many = always || new Set(cs.map(c => `${c.q}|${c.s}`)).size > 1;
    const lines = cs.slice(0, cs.length > max ? max - 1 : max)
        .map(c => `${many ? `${c.q}분기 ${c.s}차수 ` : ''}${c.dept}: ${window.invoiceCorrWhat([c])}`);
    if (cs.length > lines.length) lines.push(`외 ${cs.length - lines.length}건 — 청구서 파일의 '이전 차수 정정분' 시트에 모두 나옵니다`);
    return lines;
};
// 차수 이름: "4분기 1차수", 여러 차수면 "4분기 1·2차수", 여러 분기면 "3분기 2차수·4분기 1차수"
const corrWhere = cs => {
    const byQ = new Map();
    cs.forEach(c => { if (!byQ.has(c.q)) byQ.set(c.q, new Set()); byQ.get(c.q).add(c.s); });
    return [...byQ].sort((a, b) => a[0] - b[0]).map(([q, ss]) => `${q}분기 ${[...ss].sort((a, b) => a - b).join('·')}차수`).join('·');
};
window.invoiceCorrWhere = corrWhere;

// 💡 [2026-12-17] 잠금을 풀기 전에, 풀기만 해도 청구한 금액과 달라지는 부서를 미리 구한다(가상 실행 — 저장 안 함).
//   [왜] 잠긴 차수는 잠글 때의 금액을 그대로 재생한다. 그동안 계산 방식이 업데이트됐거나(예: 2026-12-10 초3→자유 순서를
//        규칙대로 고침, 커밋 61a90a4) 잠긴 차수에 반영되지 않는 변경(지원금액 변경 등)이 있었으면, 풀자마자 그 차수가
//        지금 방식으로 다시 계산되어 정정분이 생긴다. 예전에는 말없이 생겨서, 풀고 나서 한 일(빈 강좌 폐강)이
//        원인처럼 보였다(사용자 사례: 4분기 1차수 영어·컴퓨터, 12-10 잠금 풀기).
//   [어떻게] 조정·환불 미리보기와 같다: 잠금을 잠깐 빼고 계산 → 정정분 비교 → 잠금·동결 상태를 되돌리고 다시 계산.
//   돌려주는 값: pendingInvoiceCorrections 모양, delta = (풀었을 때 정정분) − (지금 정정분). 청구한 차수만 본다.
window.previewUnlockChanges = function(q, from) {
    const closed = window.SysSet && window.SysSet.closedSess;
    if (!closed) return [];
    const keys = Object.keys(closed).filter(k => k.startsWith(q + '_') && Number(k.split('_')[1]) >= from);
    if (!keys.length) return [];
    const billed = window.invoiceLedger().billed;
    if (!Object.keys(billed).length) return [];
    const before = window.pendingInvoiceCorrections(4, billed);
    const frozen = window.snapshotFrozenState();
    let after = before;
    try {
        window.SysSet.closedSess = Object.fromEntries(Object.entries(closed).filter(([k]) => !keys.includes(k)));
        window.recomputeAll();
        after = window.pendingInvoiceCorrections(4, billed);
    } finally {
        window.SysSet.closedSess = closed;
        window.restoreFrozenState(frozen);
        window.recomputeAll();
    }
    const key = c => `${c.q}|${c.s}|${c.dept}`;
    const left = new Map(before.map(c => [key(c), c]));
    const out = [];
    after.forEach(a => {
        const b = left.get(key(a)); left.delete(key(a));
        const delta = a.delta.map((x, i) => x - (b ? b.delta[i] : 0));
        if (delta.some(x => x !== 0)) out.push({ q: a.q, s: a.s, dept: a.dept, delta });
    });
    left.forEach(b => out.push({ q: b.q, s: b.s, dept: b.dept, delta: b.delta.map(x => -x) }));
    return out.sort((a, b) => a.q - b.q || a.s - b.s || a.dept.localeCompare(b.dept));
};
const laterQuarterHasSess = q => { for (let x = q + 1; x <= 4; x++) if (window.invoiceSessionNos(x).length) return true; return false; };

// [이전 차수 정정분] 시트
const INV_GROUPS = [['원가', '원가_수강료(계)', '수강료 원가', 'base'], ['초3공제', '초3공제_수강료(계)', '초3 공제', 'cho3'],
    ['자유공제', '자유공제_수강료(계)', '자유 공제', 'free'], ['자부담', '자부담_최종청구(계)', '자부담(수납액)', 'self']];
const vIdx = k => INV_KEYS.indexOf(k);
window.invoiceCorrSheet = function(corr, sub) {
    const rows = corr.map(c => {
        const row = { '분기': `${c.q}분기`, '차수': `${c.s}차수`, '부서명': c.dept, '인원_b': c.before[0], '인원_a': c.after[0] };
        INV_GROUPS.forEach(([p, sumKey]) => {
            row[`${p}_b`] = c.before[vIdx(sumKey)]; row[`${p}_a`] = c.after[vIdx(sumKey)]; row[`${p}_d`] = c.delta[vIdx(sumKey)];
            row[`${p}_i`] = c.delta[vIdx(`${p}_강사료`)]; row[`${p}_m`] = c.delta[vIdx(`${p}_수용비`)];
        });
        return row;
    });
    const grp = (p, label, tone) => [
        { key: `${p}_b`, group: label, label: '당초(계)', type: 'num', tone, width: 11 },
        { key: `${p}_a`, group: label, label: '정정(계)', type: 'num', tone, width: 11 },
        { key: `${p}_d`, group: label, label: '증감(계)', type: 'num', tone, width: 10 },
        { key: `${p}_i`, group: label, label: '강사료 증감', type: 'num', tone, width: 10 },
        { key: `${p}_m`, group: label, label: '수용비 증감', type: 'num', tone, width: 10 },
    ];
    return {
        name: '이전 차수 정정분', title: '교육비 청구서 — 이전 차수 정정분', sub,
        columns: [
            { key: '분기', label: '분기', type: 'text', width: 7 },
            { key: '차수', label: '차수', type: 'text', width: 7 },
            { key: '부서명', label: '부서명', type: 'text', align: 'left', width: 16 },
            { key: '인원_b', group: '청구인원', label: '당초', type: 'num', width: 7 },
            { key: '인원_a', group: '청구인원', label: '정정', type: 'num', width: 7 },
            ...INV_GROUPS.flatMap(([p, , label, tone]) => grp(p, label, tone)),
        ],
        rows, total: { label: '합계' }, freezeCols: 3,
        emptyText: '청구한 뒤 금액이 바뀐 차수가 없습니다.',
        notes: [
            '· 당초 = 그 차수에 이미 청구한 금액(전에 정정분을 실었으면 그것까지 더한 금액), 정정 = 지금 금액. 증감만큼 이번 지급액에 더하거나 뺍니다.',
            '· 청구한 뒤 잠금을 풀고 환불·조정 등을 하면 생깁니다. 이미 낸 청구서는 다시 내지 않습니다.',
        ],
    };
};
// [지급액 요약] 시트: 부서마다 이번 청구 + 이전 차수 정정분 = 이번 지급액
window.invoicePaySheet = function(billRows, corr, label, sub) {
    const cur = rowsToMap(billRows), cm = {};
    corr.forEach(c => addMap(cm, { [c.dept]: c.delta }));
    const depts = [...new Set([...Object.keys(cur), ...Object.keys(cm)])].sort();
    const mk = (dept, kind, v) => { const r = { '부서명': dept, '구분': kind }; INV_KEYS.forEach((k, i) => { if (i) r[k] = v[i]; }); return r; };
    const rows = [], tc = invZero(), tk = invZero(), tp = invZero();
    depts.forEach(d => {
        const c = cur[d] || invZero(), k = cm[d] || invZero(), p = c.map((x, i) => x + k[i]);
        rows.push(mk(d, label, c));
        if (cm[d]) rows.push(mk(d, '이전 차수 정정분', k));
        rows.push(mk(d, '이번 지급액', p));
        c.forEach((x, i) => { tc[i] += x; tk[i] += k[i]; tp[i] += p[i]; });
    });
    rows.push(mk('합계', label, tc), mk('합계', '이전 차수 정정분', tk), mk('합계', '이번 지급액', tp));
    const trio = (prefix, sumKey, group, tone) => [
        { key: sumKey, group, label: '계', type: 'num', tone, width: 12 },
        { key: `${prefix}_강사료`, group, label: '강사료', type: 'num', tone, width: 11 },
        { key: `${prefix}_수용비`, group, label: '수용비', type: 'num', tone, width: 10 },
    ];
    return {
        name: '지급액 요약', title: '교육비 청구서 — 이번 지급액 요약', sub,
        columns: [
            { key: '부서명', label: '부서명', type: 'text', align: 'left', width: 16 },
            { key: '구분', label: '구분', type: 'text', align: 'left', width: 16 },
            ...INV_GROUPS.flatMap(([p, sumKey, glabel, tone]) => trio(p, sumKey, glabel, tone)),
        ],
        rows, total: null, freezeCols: 2,
        notes: ['· 부서마다 이번 지급액 = 이번 청구 + 이전 차수 정정분. 맨 아래 세 줄이 전체 합계입니다.'],
    };
};

// 청구서 파일: 이번 청구 차수 → (정정분 → 지급액 요약) → 나머지 차수 → 분기 합산(참고용). 탭 제목에 상태를 적는다.
//   billed·when은 이번 발행 전의 청구 장부. 내역이 하나도 없으면 null.
window.invoiceIssueModel = function(q, N, corr, billed, when = {}) {
    const sheets = [];
    const tag = (pair, text) => { pair.forEach(sh => { sh.title = `${sh.title} 【${text}】`; }); return pair; };
    const { fixed } = window.invoiceLedger();   // 차수마다 마지막으로 정정분을 낸 시각(발행 전 장부 기준)
    const sub0 = `${q}분기 · ${N ? `${N}차수 청구` : '정정 청구(청구할 차수 없음)'} · 단위: 원`;
    const all = window.invoiceSheets(q, 'ALL');
    if (N) {
        // 💡 [2026-12-11 사용자 결정] 모두 휴강(또는 전액 환불)해 0원인 차수도 건너뛰지 않고 '청구 내역 없음'으로 낸다.
        //    예전엔 이 시트가 빠져, 이미 낸 다른 차수 청구서가 파일 맨 앞에 나왔다.
        const b = window.invoiceSheets(q, N) || (all || corr.length ? [window.invoiceEmptySheet(q, N)] : null);
        if (b) sheets.push(...tag(b, '이번 청구'));
    }
    if (corr.length) {
        sheets.push(window.invoiceCorrSheet(corr, sub0));
        sheets.push(window.invoicePaySheet(N ? window.invoiceDeptRows(q, N) : [], corr, N ? `${N}차수 청구` : '이번 청구 없음', sub0));
    }
    const nos = window.invoiceSessionNos(q);
    nos.filter(s => s !== N).forEach(s => {
        const b = window.invoiceSheets(q, s); if (!b) return;
        const k = sessKey(q, s);
        // 💡 [2026-12-22 사용자 지적] 시트 숫자는 지금 금액이다. 청구한 뒤 바뀐 차수에 '청구함 · 처음 청구 시각'만 적으면
        //    그때 낸 금액으로 읽힌다 → 바뀐 차수는 "정정 반영 금액"이라고 적고, 바뀐 만큼이 어느 시트에 있는지 알린다.
        const changed = billed[k] && corr.some(c => c.q === q && c.s === s);
        // 💡 [2026-12-23 사용자 지적] 정정분을 이미 낸 차수도 숫자는 처음 청구한 금액이 아니다 → '금액 그대로' 대신 정정 반영 시각을 적는다
        const wasFixed = billed[k] && !changed && fixed[k];
        const at = when[k] ? ` · ${when[k]}` : '';
        sheets.push(...tag(b, !billed[k] ? '예정 — 아직 청구하지 않음, 바뀔 수 있음'
            : changed ? `정정 반영 금액 · 처음 청구 ${when[k] || ''}`.trim()
            : wasFixed ? `청구함${when[k] ? ` · 처음 청구 ${when[k]}` : ''} · ${fixed[k]} 정정 반영`
            : `청구함${at} · 금액 그대로`));
        if (changed && b[0] && Array.isArray(b[0].notes))
            b[0].notes = [`· 이 시트는 정정분을 반영한 지금 금액입니다. 처음 청구한 금액과 달라진 만큼은 '이전 차수 정정분' 시트에 있습니다.`, ...b[0].notes];
        if (wasFixed && b[0] && Array.isArray(b[0].notes))
            b[0].notes = [`· 이 시트는 ${fixed[k]}에 낸 정정분까지 반영한 금액입니다. 처음 청구한 금액과 달라진 만큼은 그때 낸 청구서의 '이전 차수 정정분' 시트에 있습니다.`, ...b[0].notes];
    });
    if (all) {
        const done = nos.filter(s => s === N || billed[sessKey(q, s)]);
        const cost = s => window.invoiceDeptRows(q, s).reduce((a, r) => a + (r['원가_수강료(계)'] || 0), 0);
        const doneCost = done.reduce((a, s) => a + cost(s), 0), allCost = all[0].rows.reduce((a, r) => a + (r['원가_수강료(계)'] || 0), 0);
        all[0].notes = all[0].notes.concat([`· 참고용: 이 분기에서 청구한 차수(${done.length ? done.map(s => s + '차수').join('·') : '없음'})의 지금 원가 합계 ${fmtW(doneCost)}원` +
            (allCost !== doneCost ? `, 아직 청구하지 않은 차수 ${fmtW(allCost - doneCost)}원.` : ' — 분기 합산과 같습니다.')]);
        sheets.push(...tag(all, '분기 합산 · 참고용'));
        sheets.push(...window.invoiceStudentSessSheets(q));
    }
    return sheets.length ? { sheets } : null;
};
window.invoiceIssueFileName = function(q, N, tag = '') {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${q}분기_교육비청구서_${N ? `${N}차수` : '정정'}_${p(d.getMonth() + 1)}${p(d.getDate())}${tag}.xlsx`;
};

// 지금 청구 상태(화면·버튼용)
window.invoiceIssuePlan = function(q) {
    const { billed, when } = window.invoiceLedger();
    const N = window.nextInvoiceSess(q, billed);
    const corr = window.pendingInvoiceCorrections(q, billed);
    const corrAll = window.pendingInvoiceCorrections(4, billed);
    const canCorrOnly = !N && corr.length > 0 && !laterQuarterHasSess(q);
    return { q, N, corr, corrAll, billed, when, canCorrOnly, nos: window.invoiceSessionNos(q) };
};

// 💡 [2026-12-21] 청구한 뒤 바뀐 금액(정정분)을 어디서 내는지 — [홈] 5스텝 카드와 5스텝 현황판이 이 하나를 같이 쓴다.
//    예전에는 현황판만 '정정분 발행 필요'라고 하고 홈 카드는 정정분을 몰라 다 낸 것처럼 보였다(사용자 지적).
//    now: 이 분기에서 지금 누를 버튼이 있다. false면 이 분기는 다 청구해서 뒤 분기 청구서에 실린다(누를 것이 없으니 경고하지 않는다).
//    정정분이 없으면 null.
window.invoiceCorrGuide = function(p) {
    if (!p.corr.length) return null;
    const where = corrWhere(p.corr);
    if (p.N) return { now: true, where, text: `[${p.N}차수 청구서 발행]에 함께 실립니다` };
    if (p.canCorrOnly) return { now: true, where, text: '[정정 청구서 발행]으로 냅니다' };
    for (let x = p.q + 1; x <= 4; x++) {
        const l = window.invoiceIssuePlan(x);
        if (l.N) return { now: false, where, text: `${x}분기 ${l.N}차수 청구서에 실립니다` };
        if (l.canCorrOnly) return { now: false, where, text: `${x}분기에서 [정정 청구서 발행]으로 냅니다` };
    }
    return { now: false, where, text: '다음 분기 청구서에 실립니다' };
};

// 청구 기록을 남기고, 청구한 차수를 잠근다(이번 분기까지, 분기마다 청구한 마지막 차수까지).
window.recordInvoiceIssue = function(q, N, corr, model, file, { manual = false } = {}) {
    window.issueLog = window.issueLog || [];
    const bill = {};
    if (N) bill[sessKey(q, N)] = rowsToMap(window.invoiceDeptRows(q, N));
    const c = {};
    corr.forEach(x => { const k = sessKey(x.q, x.s); c[k] = addMap(c[k] || {}, { [x.dept]: x.delta }); });
    const rec = {
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        form: 'INV', q, sess: N || 0, at: [new Date().toISOString()], status: '제출', manual: !!manual,
        ver: window.APP_VERSION || '', bill, corr: c,
        docs: model ? { INVOICE: { file, sheets: JSON.parse(JSON.stringify(model.sheets)) } } : {},
    };
    rec.hash = issDigest(JSON.stringify([bill, c]));
    const prev = window.issueLog.filter(r => r.q === q && r.form === 'INV' && r.fmt === 2 && r.docs && r.docs.INVOICE).pop() || null;
    packDocs(rec, prev);
    window.issueLog.push(rec);
    if (Array.isArray(window.undoHistory) && window.undoPos < window.undoHistory.length) {
        window.undoHistory.length = window.undoPos; window.undoTip = null;
        if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
    }
    // 발행 = 마감: 분기마다 청구한 마지막 차수까지 잠근다(풀었던 차수도 다시 잠긴다)
    const billedNow = window.invoiceLedger().billed;
    rec.locked = [];
    for (let x = 1; x <= q; x++) {
        const ss = window.billedSessions(x, billedNow);
        if (ss.length) rec.locked.push(...window.lockSessionsUpTo(x, ss[ss.length - 1], `${x}분기 1~${ss[ss.length - 1]}차수 잠금(청구서 발행)`));
    }
    if (typeof window.logActivity === 'function') window.logActivity(`청구서 발행: ${q}분기 ${N ? `${N}차수` : '정정'}${corr.length ? ` (이전 차수 정정분 ${corr.length}건)` : ''}${manual ? ' — 기존에 낸 청구서 등록' : ''}`);
    if (typeof window.save === 'function') window.save();
    return rec;
};

// ── [N차수 청구서 발행] 버튼 ───────────────────────────────────────────────
window.issueInvoice = async function() {
    const q = window.gQ;
    const plan = window.invoiceIssuePlan(q);
    const { N, corr, billed, when } = plan;
    if (!N && !plan.canCorrOnly) {
        const last = (window.issueLog || []).filter(r => r.q === q && r.form === 'INV' && r.docs && r.docs.INVOICE).pop();
        return window.showAlert(!plan.nos.length ? `${q}분기에 청구할 내역이 없습니다.`
            : corr.length ? `${q}분기는 모든 차수를 청구했습니다.\n\n청구한 뒤 ${corrWhere(corr)}에서 바뀐 금액은 다음 분기 첫 청구서에 "이전 차수 정정분"으로 실립니다.\n\n${window.invoiceCorrLines(corr).map(l => `· ${l}`).join('\n')}`
            : `${q}분기는 모든 차수를 청구했고, 청구한 뒤 바뀐 금액도 없습니다.${last ? '\n\n그때 받은 파일은 [발행 이력]에서 다시 받을 수 있습니다.' : ''}`);
    }
    const model = window.invoiceIssueModel(q, N, corr, billed, when);
    if (!model) return window.showAlert(`${q}분기에 청구할 내역이 없습니다.`);
    // 잠길 차수(분기마다 청구한 마지막 차수까지, 아직 안 잠긴 것)
    const closed = (window.SysSet && window.SysSet.closedSess) || {};
    const lockText = [];
    for (let x = 1; x <= q; x++) {
        const ss = window.billedSessions(x, billed).concat(x === q && N ? [N] : []);
        if (!ss.length) continue;
        const top = Math.max(...ss), todo = [];
        for (let s = 1; s <= top; s++) if (!closed[`${x}_${s - 1}`]) todo.push(s);
        if (todo.length) lockText.push(`${x}분기 ${todo.join('·')}차수`);
    }
    const what = N ? `${q}분기 ${N}차수 교육비 청구서` : `${q}분기 정정 청구서(이전 차수 정정분만)`;
    const ans = await window.showChoice(
        `${what}를 발행합니다.\n` +
        (N && !window.invoiceDeptRows(q, N).length ? `· ${N}차수는 청구할 내역이 없어 "청구 내역 없음"으로 나갑니다. 휴강이나 환불 때문이 아니라면 1스텝의 차수별시수를 확인해 주세요.\n` : '') +
        (corr.length ? `· ${corrWhere(corr)}에서 바뀐 금액을 "이전 차수 정정분"으로 함께 싣습니다.\n${window.invoiceCorrLines(corr).map(l => `   - ${l}\n`).join('')}` : '') +
        (lockText.length ? `· 발행하면 ${lockText.join(', ')}가 잠깁니다. 잠긴 차수를 고치려 하면 풀지 묻습니다.\n` : '') +
        `\n[청구서 발행]\n파일을 받고 발행을 기록합니다.\n\n[확인만 할게요]\n지금 숫자로 파일만 받아 봅니다. 기록하지 않고 잠그지도 않습니다.`,
        { ok: '청구서 발행', alt: '확인만 할게요' });
    if (!ans) return null;
    window.track('issue_doc', { doc: 'invoice', how: ans === 'ok' ? 'submit' : 'check', quarter: String(q), correction: corr.length ? 'yes' : 'no' });
    let file = window.invoiceIssueFileName(q, N);
    let rec = null;
    if (ans === 'ok') {
        rec = window.recordInvoiceIssue(q, N, corr, model, file);
    } else {
        file = window.invoiceIssueFileName(q, N, '_확인용');
        model.sheets.forEach(sh => { sh.title = `(확인용 — 제출 기록 없음) ${sh.title || ''}`; });
    }
    window.renderIssueStatus(); window.renderIssueLog();
    if (window.__issueNoFile) return rec;
    await window.XL.download(model, file);
    if (rec && typeof window.autoBackup === 'function') await window.autoBackup('청구서발행');
    return rec;
};

// 이 기능 전에 이미 낸 청구서: 아직 청구 기록이 없는 차수를 지금 숫자로 '청구함' 등록(파일 없음)하고 잠근다.
window.recordInvoiceAsIssued = function(q) {
    let n = 0, N;
    while ((N = window.nextInvoiceSess(q, window.invoiceLedger().billed))) { window.recordInvoiceIssue(q, N, [], null, '', { manual: true }); n++; }
    return n;
};

// ── [서류 발행] 버튼 ────────────────────────────────────────────────────────
// [수납요구서 발행] (2026-12-15) — 분기 초에 한 번, 그 뒤 수강 변동이 생기면 다시.
window.issueEnroll = async function() {
    const q = window.gQ;
    if (typeof window.buildEduTabs === 'function') window.buildEduTabs();
    let set = window.buildEnrollSet(q);
    if (!set.files.length) return window.showAlert(`${q}분기에 수강 내역이 없어 낼 수납요구서가 없습니다.`);
    const b0 = set.base;
    // 지난 수납요구서 뒤로 바뀐 학생이 없으면 다시 내지 않는다(파일 없이 '등록'만 한 기록이면 파일을 받아야 하니 발행).
    if (b0 && !b0.manual && !set.items.length) {
        const skip = set.ch.skipped.length ? `\n(환불로만 바뀐 금액 ${set.ch.skipped.length}건은 수납요구서가 아니라 [환불 명단 발행]으로 냅니다.)` : '';
        const has = ['EDU', 'ENROLL'].filter(k => b0.docs && b0.docs[k]);
        const msg = `${q}분기 수납요구서는 ${issTime(b0.at[0])}에 이미 발행했고, 그 뒤로 추가·취소되거나 낼 돈이 바뀐 학생이 없습니다.${skip}

다시 발행할 필요가 없습니다.`;
        if (!has.length) { window.showAlert(msg); return null; }
        const ans = await window.showChoice(msg + ' 그때 낸 파일이 필요하면 [그때 파일 다시 받기]를 누르세요(기록은 남지 않습니다).', { ok: '그때 파일 다시 받기', cancel: '닫기' });
        if (ans === 'ok' && !window.__issueNoFile) for (const k of has) await window.redownloadIssue(b0.id, k);
        return null;
    }
    let mode = 'submit';
    if (set.items.length) {
        const ans = await window.showChoice(
            `${q}분기 수납요구서를 낸 ${issTime(b0.at[b0.at.length - 1])} 뒤로 바뀐 것: ${window.enrollChangeText(set.items)}\n\n` +
            `[제출용으로 발행]\n① 수강 변동 명단(바뀐 학생만, 낼 돈 이전 → 이후) ② 수납요구서(수정) ③ 수강현황 종합(수정)을 받고 이번 발행을 기록합니다. 다음 비교는 이번 발행이 기준이 됩니다.\n행정실에는 학교 방식대로 고르세요(추가·취소 보고: ①③, 수납 전 정정: ②③).\n\n` +
            `[확인만 할게요]\n지금 숫자로 파일만 받아 봅니다. 기록하지 않으니 기준은 그대로입니다.`,
            { ok: '제출용으로 발행', alt: '확인만 할게요' });
        if (!ans) return;
        mode = ans === 'ok' ? 'submit' : 'check';
    }
    return finishIssue(set, mode, () => window.buildEnrollSet(q, '_확인용'));
};

// [환불 명단 발행] (2026-12-15) — 아직 안 낸 환불이 있을 때마다. 이번 회차분만 낸다.
window.issueRefund = async function() {
    const q = window.gQ;
    let set = window.buildRefundSet(q);
    if (!set.files.length) {
        const n = set.ls.length;
        return window.showAlert(n ? `${q}분기 환불 ${n}건은 모두 환불 명단으로 냈습니다. 새로 낼 환불이 없습니다.` : `${q}분기에 환불이 없습니다.`);
    }
    let mode = 'submit';
    if (set.removed.length) {
        const ans = await window.showChoice(
            `${q}분기 환불 명단 ${set.round}회를 발행합니다.\n· 새 환불 ${set.fresh.length}건\n· 이미 낸 환불 중 지워지거나 고친 것 ${set.removed.length}건 → [정정] 시트\n\n` +
            `[제출용으로 발행]\n파일을 받고 이번 발행을 기록합니다.\n\n[확인만 할게요]\n파일만 받아 봅니다. 기록하지 않습니다.`,
            { ok: '제출용으로 발행', alt: '확인만 할게요' });
        if (!ans) return;
        mode = ans === 'ok' ? 'submit' : 'check';
    }
    return finishIssue(set, mode, () => window.buildRefundSet(q, '_확인용'));
};

const finishIssue = async (set, mode, rebuildForCheck) => {
    window.track('issue_doc', { doc: set.part === 'RFD' ? 'refund' : 'enroll', how: mode, quarter: String(set.q), correction: set.corr ? 'yes' : 'no' });
    if (mode === 'check') {
        set = rebuildForCheck();
        set.files.forEach(f => f.sheets.forEach(sh => { sh.title = `(확인용 — 제출 기록 없음) ${sh.title || ''}`; }));
    } else {
        window.recordIssueSet(set);
    }
    window.renderIssueStatus(); window.renderIssueLog(); if (typeof window.renderPreviewRef === 'function') window.renderPreviewRef();
    if (window.__issueNoFile) return set;
    for (const f of set.files) await window.XL.download({ sheets: f.sheets }, f.file);
    // 💡 발행 기록이 담긴 백업을 바로 남긴다(백업 폴더를 정해 두었을 때, app-backup.js)
    if (mode === 'submit' && typeof window.autoBackup === 'function') await window.autoBackup('서류발행');
    return set;
};

// 💡 [2026-12-14] 1스텝 요금을 고치기 전에: 이미 낸 서류와 금액이 '새로' 달라지는 학생이 있는지 미리 본다.
//    [왜] 청구서를 낸 분기는 차수가 잠겨 1스텝을 못 고치지만, 수납요구서 등만 낸 분기는 잠기지 않아
//    요금을 고치면 학생 금액이 조용히 바뀌었다. 1분기 요금이 2·3분기 초3 지원금을 바꾸기도 해서 모든 분기를 본다.
//    [어떻게] 장부를 복사해 그 복사본에 고쳐 보고 계산한 뒤 원래 장부로 되돌린다. 저장·기록은 하지 않는다.
//    이미 달라져 있던 학생은 세지 않는다(이번 수정 때문에 달라지는 학생만).
//    apply는 window.C·M 등을 그때그때 다시 읽어야 한다(복사본에 고치도록).
window.issuedImpactOf = function(apply) {
    // 💡 [2026-12-15] 요금·지원 정보를 고치면 바뀌는 건 수납 쪽(수납요구서)이다 — 그 기준과 비교한다.
    const qs = [1, 2, 3, 4].filter(q => window.latestIssueFor(q, 'ENR'));
    if (!qs.length) return [];
    const diffIds = q => new Set(window.enrollChanges(window.latestIssueFor(q, 'ENR').snap, window.issueSnapshot(q)).items.map(c => c.id));
    const before = qs.map(diffIds);
    const orig = { C: window.C, M: window.M, F: window.F, E: window.E, SysSet: window.SysSet };
    const copy = JSON.parse(JSON.stringify(orig));
    try {
        Object.assign(window, copy);
        apply();
        window.recomputeAll();
        return qs.map((q, i) => ({ q, n: [...diffIds(q)].filter(id => !before[i].has(id)).length })).filter(x => x.n > 0);
    } finally {
        Object.assign(window, orig);
        window.recomputeAll();
    }
};
// 위 결과로 묻는 말. 달라지는 학생이 없으면 null(묻지 않는다).
window.issuedImpactMessage = function(impact, what) {
    if (!impact || !impact.length) return null;
    return `⚠ 이미 낸 수납요구서와 금액이 달라집니다\n\n${what}을(를) 고치면\n` +
        impact.map(x => `· ${x.q}분기: 학생 ${x.n}명`).join('\n') +
        `\n의 낼 돈이 행정실에 낸 수납요구서와 달라져, 5스텝에서 [수납요구서 발행]으로 수강 변동 명단을 내야 합니다.\n\n고칠까요?`;
};

// 환불 쪽: 아직 환불 명단으로 안 낸 환불(fresh)과, 낸 뒤 지워지거나 고친 환불(removed)
window.refundPending = function(q, cur = window.issueSnapshot(q)) {
    const base = window.latestIssueFor(q, 'RFD');
    const ls = window.refundItems(q);
    const fresh = ls.filter(x => x.inStatement === false);
    const rk = r => r.join('|');
    const now = new Set(cur.refunds.map(rk));
    // 지난 환불 쪽 발행 때 있던(= 그때 다 낸) 환불 중 지금 없는 것. 금액을 고친 환불은 '지워짐 + 새 환불'로 나온다.
    const removed = base ? (base.snap.refunds || []).filter(r => !now.has(rk(r))) : [];
    return { base, ls, fresh, removed, round: fresh.length ? fresh[0].round : (ls.rounds || []).length + 1 };
};

// 💡 [2026-12-01, 2026-12-15 두 쪽으로] 서류를 낸 분기에서 아직 내지 않은 것(모든 분기).
//    4분기를 작업하다 3분기 학생을 환불하면 3분기를 따로 열어 보기 전까지 모를 수 있어서 둔다.
//    · 수납 쪽: 지난 수납요구서 뒤 수강 변동(환불만으로 바뀐 줄 제외) → [수납요구서 발행]
//    · 환불 쪽: 아직 안 낸 환불·지워진 환불 → [환불 명단 발행]. 그 분기에 낸 서류가 하나라도 있을 때만 센다.
window.issuePendingOf = function(q) {
    const rec = window.latestSubmittedIssue(q); if (!rec) return null;
    const cur = window.issueSnapshot(q);
    const enrBase = window.latestIssueFor(q, 'ENR');
    const enr = enrBase ? window.enrollChanges(enrBase.snap, cur) : null;
    const enrItems = enr ? enr.items : [];
    const rf = window.refundPending(q, cur);
    if (!enrItems.length && !rf.fresh.length && !rf.removed.length) return null;
    const parts = [];
    if (enrItems.length) parts.push(`수강 변동 ${window.enrollChangeText(enrItems)} → [수납요구서 발행]`);
    if (rf.fresh.length || rf.removed.length) parts.push(`안 낸 환불 ${rf.fresh.length}건${rf.removed.length ? ` · 낸 뒤 지워지거나 고친 환불 ${rf.removed.length}건` : ''} → [환불 명단 발행]`);
    const students = new Set(enrItems.map(x => x.id).concat(rf.fresh.map(x => x.stuUid), rf.removed.map(r => r[0]))).size;
    return { q, rec, cur, enrBase, enrItems, rf, d: { students }, text: parts.join(' · ') };
};
window.pendingIssueQuarters = function() {
    const out = [];
    for (let q = 1; q <= 4; q++) { const p = window.issuePendingOf(q); if (p) out.push(p); }
    return out;
};
const issEsc = s => (window.escHtml ? window.escHtml(s) : String(s));
// 💡 [2026-12-15] 다른 분기의 안 낸 것 — 표 아래 줄로 보인다(지금 고른 분기가 아니어도 알린다).
const otherQuartersRows = q => window.pendingIssueQuarters().filter(p => p.q !== q).map(p =>
    `<tr class="table-warning"><td colspan="5" class="text-start small text-danger"><i class="bi bi-exclamation-circle"></i> ${p.q}분기에 아직 안 낸 것: ${issEsc(p.text)} <button class="btn btn-sm btn-outline-danger py-0 ms-1" onclick="setQTab(${p.q})">${p.q}분기로 바꾸기</button></td></tr>`).join('');

// ── 화면: 발행 현황 표(수납요구서 · 환불 명단 · 청구서) ─────────────────────────
//   [2026-12-15 사용자 요청] 문장 세 줄을 서류마다 한 줄인 표로: 서류 | 언제 내나 | 마지막 발행 | 지금 상태 | 할 일.
//   상태 배지(같은 말로 통일): 미발행(회색) · 발행 필요(빨강) · 발행한 상태(초록: 첫 발행 / 정정 발행 N회 / N회 발행 / N차수까지 발행) · 해당 없음(옅은 회색).
//   [2026-12-15 사용자] '다 냄'은 '발행'으로, 청구 차수 배지는 청구 완료 → 청구 준비 → 예정 순서로 읽히게.
const ST = {
    todo: t => `<span class="badge bg-danger">${t}</span>`,
    done: t => `<span class="badge bg-success">${t}</span>`,
    wait: t => `<span class="badge bg-secondary">${t}</span>`,
    none: t => `<span class="badge bg-light text-secondary border">${t}</span>`,
};
const issBtnName = n => `<strong>[${n}]</strong>`;
window.renderIssueStatus = function() {
    const box = window.$ && window.$('issStatus'); if (!box) return;
    const q = window.gQ;
    const cur = window.issueSnapshot(q);
    const row = (icon, name, when, last, state, detail, todo, hot) =>
        `<tr class="${hot ? 'table-danger' : ''}"><td class="text-start fw-bold text-nowrap"><i class="bi ${icon}"></i> ${name}</td><td class="small text-muted text-nowrap">${when}</td>`
        + `<td class="small text-nowrap">${last}</td><td class="text-start small">${state} ${detail}</td><td class="text-start small">${todo}</td></tr>`;
    let h = '';
    // ① 수납요구서
    const eb = window.latestIssueFor(q, 'ENR');
    if (!eb) h += row('bi-bank', '수납요구서', '분기 초 · 수강 확정 뒤', '-', ST.wait('미발행'), '', `수강이 확정되면 ${issBtnName('수납요구서 발행')}`, false);
    else {
        const items = window.enrollChanges(eb.snap, cur).items;
        const when = issTime(eb.at[eb.at.length - 1]);
        const nCorr = (window.issueLog || []).filter(r => r.q === q && r.status !== '미제출' && r.kind === '정정' && window.issueCovers(r, 'ENR')).length;
        const issued = nCorr ? `정정 발행 ${nCorr}회` : '첫 발행';
        h += items.length
            ? row('bi-bank', '수납요구서', '분기 초 · 수강 확정 뒤', when, `${ST.done(issued)} ${ST.todo('정정 발행 필요')}`, `그 뒤 수강 변동 ${issEsc(window.enrollChangeText(items))}`, `${issBtnName('수납요구서 발행')} → 수강 변동 명단`, true)
            : row('bi-bank', '수납요구서', '분기 초 · 수강 확정 뒤', when, ST.done(issued), '그 뒤 바뀐 학생 없음', '-', false);
    }
    // ② 환불 명단
    const rf = window.refundPending(q, cur);
    const rb = window.latestIssueFor(q, 'RFD');
    const doneN = (rf.ls.rounds || []).filter(t => t !== '이번 발행').length;
    const rLast = rb ? `${doneN ? `${doneN}회 · ` : ''}${issTime(rb.at[rb.at.length - 1])}` : '-';
    if (!rf.ls.length && !rf.removed.length) h += row('bi-arrow-return-left', '환불 명단', '환불이 생길 때마다', rLast, ST.none('환불 없음'), '', '-', false);
    else if (rf.fresh.length || rf.removed.length) h += row('bi-arrow-return-left', '환불 명단', '환불이 생길 때마다', rLast, `${doneN ? ST.done(`${doneN}회 발행`) + ' ' : ''}${ST.todo(`${rf.round}회 발행 필요`)}`,
        `아직 발행 안 한 환불 ${rf.fresh.length}건${rf.removed.length ? ` · 발행 뒤 지우거나 고친 환불 ${rf.removed.length}건` : ''}`, `${issBtnName('환불 명단 발행')} → ${rf.round}회`, true);
    else h += row('bi-arrow-return-left', '환불 명단', '환불이 생길 때마다', rLast, ST.done(`${doneN}회 발행`), `환불 ${rf.ls.length}건 모두 발행`, '-', false);
    // ③ 교육비 청구서
    const inv = invoiceStatusParts(q);
    if (inv) h += row('bi-receipt', '교육비 청구서', '차수마다', inv.last, inv.state, inv.detail, inv.todo, inv.hot);
    box.innerHTML = `<table class="table table-sm table-bordered align-middle bg-white mb-0 iss-status-tbl"><thead class="table-light"><tr>`
        + `<th class="text-center text-nowrap">${q}분기 서류</th><th class="text-center text-nowrap">언제 내나</th><th class="text-center text-nowrap">마지막 발행</th><th class="text-center text-nowrap">지금 상태</th><th class="text-center text-nowrap">할 일</th></tr></thead>`
        + `<tbody>${h}${otherQuartersRows(q)}</tbody></table>`;
};

// 청구서 줄의 칸들과 [청구서 발행] 버튼 글자. 차수 칩(청구 완료 · 청구 준비 · 예정)은 '지금 상태' 칸에 둔다.
const invoiceStatusParts = q => {
    const p = window.invoiceIssuePlan(q);
    const btn = window.$ && window.$('btnIssueInvoice');
    if (btn && btn.dataset.busy !== '1') btn.innerHTML = `<i class="bi bi-receipt"></i> ${p.N ? `${p.N}차수 청구서 발행` : p.canCorrOnly ? '정정 청구서 발행' : '청구서 발행'}`;
    if (!p.nos.length) return null;
    const chips = p.nos.map(s => {
        const k = sessKey(q, s);
        return p.billed[k] ? `<span class="badge bg-success bg-opacity-75" title="${issEsc(p.when[k] || '')} 청구">${s}차수 청구 완료</span>`
            : s === p.N ? `<span class="badge bg-primary">${s}차수 청구 준비</span>` : `<span class="badge bg-light text-secondary border">${s}차수 예정</span>`;
    }).join(' ');
    const billedNos = p.nos.filter(s => p.billed[sessKey(q, s)]);
    const lastS = billedNos[billedNos.length - 1];
    const last = lastS ? `${lastS}차수 · ${issEsc(p.when[sessKey(q, lastS)] || '')}` : '-';
    const others = p.corrAll.filter(c => c.q > q);
    // 💡 [2026-12-14] 어느 차수에서 바뀐 금액인지 먼저 말한다("4분기 1차수에서 바뀐 금액"). '이전 차수 정정분'은 청구서 파일의 시트 이름이라 괄호로 함께 둔다.
    // 💡 [2026-12-17] 그 아래에 바뀐 부서와 부서마다 바뀐 내용을 한 줄씩(invoiceCorrLines).
    const guide = window.invoiceCorrGuide(p);
    const corrTxt = guide ? `<div class="text-danger fw-bold mt-1">${guide.where}에서 바뀐 금액(이전 차수 정정분) — ${guide.text}</div>`
        + `<ul class="text-danger small mb-0 ps-3">${window.invoiceCorrLines(p.corr).map(l => `<li>${issEsc(l)}</li>`).join('')}</ul>` : '';
    const otherTxt = others.length ? `<div class="text-danger mt-1">${[...new Set(others.map(c => c.q))].join('·')}분기에도 정정분이 있습니다</div>` : '';
    const todo = p.N ? `${issBtnName(`${p.N}차수 청구서 발행`)}${p.corr.length ? ' (정정분 포함)' : ''}` : p.canCorrOnly ? issBtnName('정정 청구서 발행') : '-';
    const allDone = !p.N && !p.corr.length && billedNos.length === p.nos.length;
    return { last, state: [lastS ? ST.done(allDone ? '전 차수 발행' : `${lastS}차수까지 발행`) : ST.wait('미발행'), guide ? (guide.now ? ST.todo('정정분 발행 필요') : ST.wait('뒤 분기에 정정 예정')) : ''].filter(Boolean).join(' '), detail: `<div class="mt-1">${chips}</div>${corrTxt}${otherTxt}`, todo, hot: !!(guide && guide.now) };
};

// ── 화면: [발행 이력] 탭 ────────────────────────────────────────────────────
window.renderIssueLog = function() {
    const body = window.$ && window.$('prev_iss'); if (!body) return;
    const log = (window.issueLog || []).slice().reverse();
    // 💡 [2026-12-01] 맨 위: 아직 발행하지 않은 변경(모든 분기). 기록 줄은 '구분'과 '변동 사유'(직전 발행 대비 이 발행에 담긴 변경).
    const pend = window.pendingIssueQuarters();
    const pendRows = pend.map(p => `<tr class="table-warning"><td>${p.q}분기</td><td><span class="badge bg-warning text-dark">미발행 변경</span></td><td>-</td>`
        + `<td class="text-start" style="white-space:normal; min-width:260px;">${issEsc(p.text)}</td>`
        + `<td colspan="2" class="text-start small">${p.q === window.gQ ? '위쪽 버튼으로 냅니다' : `<button class="btn btn-sm btn-outline-danger py-0" onclick="setQTab(${p.q})">${p.q}분기로 바꾸기</button>`}</td></tr>`).join('');
    const pc = window.pendingInvoiceCorrections(4);
    const pcRow = pc.length ? `<tr class="table-warning"><td>${[...new Set(pc.map(c => c.q))].join('·')}분기</td><td><span class="badge bg-warning text-dark">청구 정정분 대기</span></td><td>-</td>`
        + `<td class="text-start" style="white-space:normal; min-width:260px;">${corrText(pc)}</td><td colspan="2" class="text-start small">다음 [청구서 발행] 때 "이전 차수 정정분"으로 실립니다</td></tr>` : '';
    if (!log.length) { body.innerHTML = `<tr><td colspan="6" class="py-5 text-muted bg-light">아직 발행 기록이 없습니다. [수납요구서 발행]·[환불 명단 발행]·[청구서 발행]을 누르면 여기에 쌓입니다.</td></tr>`; return; }
    body.innerHTML = pendRows + pcRow + log.map(r => {
        const base = r.baseId ? findRec(r.baseId) : null;
        let what, reason;
        if (r.form === 'INV') {
            what = r.manual ? '<span class="badge bg-light text-secondary border" title="파일 없이 기록만 남긴 것">기존 청구 등록</span>'
                : r.sess ? `<span class="badge bg-info text-dark">${r.sess}차수 청구서</span>` : '<span class="badge bg-danger">정정 청구서</span>';
            const cs = [];
            Object.entries(r.corr || {}).forEach(([k, m]) => { const [cq, cs2] = k.split('|'); Object.entries(m).forEach(([dept, v]) => cs.push({ q: +cq, s: +cs2, dept, delta: v })); });
            reason = cs.length ? '이전 차수 정정분<br>' + corrText(cs) : r.manual ? '<span class="text-muted">이미 낸 청구서의 숫자를 청구한 금액으로 등록</span>' : '<span class="text-muted">-</span>';
        } else if (r.form === 'SET' && r.part === 'ENR') {
            what = r.manual ? '<span class="badge bg-light text-secondary border" title="파일 없이 기록만 남긴 것">기존 수납요구서 등록</span>'
                : !base ? '<span class="badge bg-primary">수납요구서</span>'
                : r.kind === '정정' ? '<span class="badge bg-danger">수납요구서 수정 · 수강 변동</span>'
                : '<span class="badge bg-secondary" title="바뀐 학생 없이 다시 낸 것(파일 없이 등록한 기록을 파일로 받은 경우 등)">수납요구서 재발행</span>';
            reason = r.manual ? '<span class="text-muted">이미 낸 서류의 숫자를 기준으로 등록</span>'
                : !base ? '<span class="text-muted">-</span>'
                : issEsc(window.enrollChangeText(window.enrollChanges(base.snap, r.snap).items));
        } else if (r.form === 'SET' && r.part === 'RFD') {
            what = `<span class="badge bg-warning text-dark">환불 명단 ${r.round || ''}회</span>${r.nRemoved ? ' <span class="badge bg-danger">정정 포함</span>' : ''}`;
            reason = issEsc(`새 환불 ${r.nFresh || 0}건${r.nRemoved ? ` · 낸 뒤 지워지거나 고친 환불 ${r.nRemoved}건` : ''}`);
        } else if (r.form === 'SET') {
            what = r.manual ? '<span class="badge bg-light text-secondary border" title="파일 없이 기록만 남긴 것">기존 서류 등록</span>'
                : !base ? '<span class="badge bg-primary">첫 발행</span>'
                : r.kind === '정정' ? '<span class="badge bg-danger">정정 발행</span>'
                : '<span class="badge bg-secondary" title="금액은 같고 서식만 바뀌어 다시 낸 것">재발행(서식 갱신)</span>';
            reason = r.manual ? '<span class="text-muted">이미 낸 서류의 숫자를 기준으로 등록</span>'
                : !base ? '<span class="text-muted">-</span>'
                : issEsc(window.issueReasonText(window.issueChangeReasons(base.snap, r.snap), r.snap.names));
        } else {
            what = `<span class="small">이전 방식 · ${window.ISSUE_FORMS[r.form] || r.form}${issFilterLabel(r.form, r.filter) ? ` (${issFilterLabel(r.form, r.filter)})` : ''}${r.kind === '정정' ? ' 정정' : ''}</span>`;
            reason = base && base.snap ? issEsc(window.issueReasonText(window.issueChangeReasons(base.snap, r.snap), r.snap.names)) : '<span class="text-muted">-</span>';
        }
        const btn = (doc, label, title) => `<button class="btn btn-sm btn-outline-primary py-0" onclick="window.runExport(this, () => window.redownloadIssue('${r.id}'${doc ? `, '${doc}'` : ''}))" title="${title}">${label}</button>`;
        const split = isLegacyInv(r);
        const files = r.form === 'INV'
            ? (r.docs && r.docs.INVOICE ? btn('INVOICE', '교육비 청구서', `${window.escHtml(r.docs.INVOICE.file)} — 그때 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)`) : '')
            : r.form === 'SET'
            ? SET_DOCS.filter(([k]) => r.docs && r.docs[k] && !(split && k === 'INVOICE')).map(([k, label]) => btn(k,
                k === 'REFUND' ? (r.part === 'RFD' ? '환불 명단' : r.kind === '정정' ? (r.docs.REFUND.nBase ? '환불·정정' : '정정 서류') : label) : label,
                `${window.escHtml(r.docs[k].file)} — 그때 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)`)).join(' ')
            : btn(null, '다시 받기', '그때 서식에 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)');
        // 💡 [2026-12-02] 발행 = 행정실에 내서 결재를 받은 것(사용자 정의). 내지 않은 발행은 남길 이유가 없어
        //    [기준에서 빼기] 대신 그 분기의 가장 최근 발행만 [발행 취소](삭제)할 수 있다. 더 오래된 발행은 이미
        //    다음 정정의 기준으로 쓰였으므로(= 냈다) 취소할 수 없고, 뒤 기록이 참조하므로 지울 수도 없다.
        const st = r.status === '미제출'
            ? '<span class="badge bg-light text-secondary border" title="예전 [기준에서 빼기]로 표시한 기록">제출 안 함(이전)</span>'
            : window.canCancelIssue(r) ? `<button class="btn btn-sm btn-link text-danger py-0" onclick="window.cancelIssue('${r.id}')" title="행정실에 내지 않은 발행이면 취소합니다(기록 삭제). 가장 최근 발행만 취소할 수 있습니다.">발행 취소</button>` : '';
        const trCls = r.status === '미제출' ? ' class="text-muted"' : '';
        const span = split ? ' rowspan="2"' : '';
        const main = `<tr${trCls}><td${span}>${r.q}분기</td><td>${what}</td>` +
            `<td${span}>${issTime(r.at[0])}</td>` +
            `<td class="text-start" style="white-space:normal; min-width:260px;">${reason}</td><td class="text-nowrap text-start">${r.manual && (r.form === 'SET' || r.form === 'INV') ? '<span class="small text-muted">파일 없음(등록)</span> ' : ''}${files}</td><td class="text-nowrap"${span}>${st}</td></tr>`;
        if (!split) return main;
        // 💡 [2026-12-22] 예전 방식 기록은 지금 구조(수납요구서 · 차수 청구서)로 두 줄로 풀어 보여 준다(저장된 기록은 그대로).
        //    분기·시각·취소 칸을 함께 묶어 한 번의 발행이었음을 보인다. 2027학년도에 legacyInvSess와 함께 정리.
        const inv = legacyInvRow(r);
        return main + `<tr${trCls}><td>${inv.what}</td>` +
            `<td class="text-start" style="white-space:normal; min-width:260px;">${inv.reason}</td><td class="text-nowrap text-start">${btn('INVOICE', '교육비 청구서', `${window.escHtml(r.docs.INVOICE.file)} — 그때 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)`)}</td></tr>`;
    }).join('');
};
// 예전 방식 기록의 청구서 줄: 그 분기에서 처음 낸 것이면 "N차수 청구서", 뒤에 다시 낸 것이면 앞 발행과의 차이를 정정분으로.
const legacyInvRow = r => {
    const cur = legacyInvSess(r);
    const nos = Object.keys(cur).map(k => +k.split('|')[1]).sort((a, b) => a - b).join('·');
    const log = window.issueLog || [];
    const prev = r.status === '미제출' ? null
        : log.slice(0, log.indexOf(r)).filter(x => x.q === r.q && x.status !== '미제출' && isLegacyInv(x)).pop();
    const head = '<span class="text-muted">예전 [서류 발행]에 함께 들어 있던 교육비 청구서 — 차수를 한꺼번에 청구</span>';
    if (!prev) return { what: `<span class="badge bg-info text-dark">${nos}차수 청구서</span>`, reason: head };
    const before = legacyInvSess(prev), cs = [];
    [...new Set([...Object.keys(before), ...Object.keys(cur)])].sort().forEach(k => {
        const [q, s] = k.split('|').map(Number), b = before[k] || {}, a = cur[k] || {};
        [...new Set([...Object.keys(b), ...Object.keys(a)])].sort().forEach(dept => {
            const delta = (a[dept] || invZero()).map((x, i) => x - (b[dept] || invZero())[i]);
            if (delta.some(x => x)) cs.push({ q, s, dept, delta });
        });
    });
    return {
        what: `<span class="badge bg-danger">${nos}차수 정정분</span>`,
        reason: cs.length ? `${issTime(prev.at[0])}에 청구한 금액에서 바뀐 것<br>${corrText(cs)}` : `<span class="text-muted">${issTime(prev.at[0])}에 청구한 금액 그대로 다시 냄</span>`,
    };
};
const SET_DOCS = [['CHG', '수강 변동 명단'], ['EDU', '수납요구서'], ['ENROLL', '수강현황 종합'], ['INVOICE', '교육비 청구서'], ['REFUND', '환불 이력서']];
// 줄마다 "4분기 1차수 영어: 수강료 원가는 그대로(초3 지원금 +38,000원 · 자유수강권 -38,000원)" (화면에 넣을 HTML)
const corrText = cs => window.invoiceCorrLines(cs, { always: true }).map(issEsc).join('<br>');

// 그 분기의 가장 최근 기록(상태와 무관)일 때만 취소할 수 있다.
// 💡 [2026-12-15] 수납요구서 쪽·환불 쪽은 따로 센다: 그 쪽의 가장 최근 기록이면 취소할 수 있다(예전 기록은 두 쪽 모두 가장 최근이어야).
// 💡 [2026-12-02] 청구서 기록(INV)은 분기와 상관없이 가장 최근 청구서만 — 다음 청구서의 정정분이 앞 청구서를 기준으로 셈했기 때문.
window.canCancelIssue = function(r) {
    const log = window.issueLog || [];
    if (!r) return false;
    if (r.form === 'INV') return log.filter(x => x.form === 'INV').pop() === r;
    return recParts(r).every(p => log.filter(x => x.q === r.q && window.issueCovers(x, p)).pop() === r);
};
// 💡 [2026-12-14] 잠긴 차수(q분기 ss차수, 1부터)를 청구한 청구서 기록들(발행 순서대로). 잠금 해제 창이 "결재받았나요?"를 물을 때 쓴다.
window.invoiceRecsFor = function(q, ss) {
    const keys = new Set(ss.map(s => sessKey(q, s)));
    return (window.issueLog || []).filter(r => r.form === 'INV' && r.status !== '미제출' &&
        [...Object.keys(r.bill || {}), ...Object.keys(r.corr || {})].some(k => keys.has(k)));
};
// 이 청구서들을 모두 취소할 수 없게 막는, 그 뒤에 나간 다른 청구서(취소는 가장 최근 것부터만 된다). 없으면 null.
window.invoiceCancelBlocker = function(recs) {
    const inv = (window.issueLog || []).filter(x => x.form === 'INV');
    const after = inv.slice(Math.min(...recs.map(r => inv.indexOf(r))));
    return after.find(x => !recs.includes(x)) || null;
};
window.issTimeText = at => issTime(at);
// 발행 취소 본체(확인 없이). 화면의 [발행 취소]와 잠금 해제 창의 [아직 안 냈어요]가 함께 쓴다.
window.cancelIssueNow = function(r) {
    const isInv = r.form === 'INV';
    const lockKeys = isInv ? (r.locked || []).filter(k => window.SysSet && window.SysSet.closedSess && window.SysSet.closedSess[k]) : [];
    window.issueLog = (window.issueLog || []).filter(x => x !== r);
    window.track('issue_cancel', { doc: isInv ? 'invoice' : r.part === 'RFD' ? 'refund' : r.part === 'ENR' ? 'enroll' : 'other', quarter: String(r.q) });
    unpackCache.clear();
    if (lockKeys.length) window.commitState(() => { lockKeys.forEach(k => { delete window.SysSet.closedSess[k]; }); }, null, `청구서 발행 취소로 잠금 풀기(${r.q}분기)`);
    if (typeof window.logActivity === 'function') window.logActivity(`발행 취소: ${r.q}분기 ${issTime(r.at[0])} 발행`);
    if (typeof window.save === 'function') window.save();
    if (typeof window.renderIssueLog === 'function') window.renderIssueLog();
    if (typeof window.renderIssueStatus === 'function') window.renderIssueStatus();
    if (typeof window.renderPreviewRef === 'function') window.renderPreviewRef();
    if (typeof window.showToast === 'function') window.showToast(`${r.q}분기 ${issTime(r.at[0])} 발행을 취소했습니다.`);
};
window.cancelIssue = async function(id) {
    const log = window.issueLog || [];
    const r = log.find(x => x.id === id);
    if (!r || !window.canCancelIssue(r)) return window.showAlert('가장 최근 발행만 취소할 수 있습니다.');
    const isInv = r.form === 'INV';
    const lockKeys = isInv ? (r.locked || []).filter(k => window.SysSet && window.SysSet.closedSess && window.SysSet.closedSess[k]) : [];
    const ok = await window.showConfirm(
        `${r.q}분기 ${issTime(r.at[0])} ${isInv ? (r.sess ? `${r.sess}차수 청구서` : '정정 청구서') : r.part === 'RFD' ? `환불 명단 ${r.round || ''}회` : r.part === 'ENR' ? '수납요구서' : '서류'} 발행을 취소합니다.\n\n` +
        `· 행정실에 내지 않은(결재받지 않은) 서류일 때만 취소하세요. 그때 받은 파일은 쓰지 마세요.\n` +
        (isInv
            ? `· 발행 기록이 지워지고, 이 청구서에 실린 차수·정정분은 다시 "청구 안 함"으로 돌아갑니다.\n` +
              (lockKeys.length ? `· 이 발행이 건 잠금(${lockKeys.map(k => `${k.split('_')[0]}분기 ${+k.split('_')[1] + 1}차수`).join(', ')})도 풉니다.\n` : '')
            : r.part === 'RFD' ? `· 발행 기록이 지워지고, 이 명단에 실린 환불은 다시 "안 낸 환불"로 돌아갑니다. 다음 [환불 명단 발행]에 다시 실립니다.\n`
            : `· 발행 기록이 지워지고, 그 앞 발행이 다시 비교 기준이 됩니다. 다음 [수납요구서 발행]은 그 앞 발행과 비교합니다.\n` +
              (isLegacyInv(r) ? `· 이 발행에 함께 들어 있던 교육비 청구서(${Object.keys(legacyInvSess(r)).map(k => k.split('|')[1]).join('·')}차수)도 함께 취소됩니다.\n` : '')) +
        `\n취소할까요?`);
    if (!ok) return;
    window.cancelIssueNow(r);
};

// 💡 [2026-12-02] 되돌리기와 발행: 되돌리려는 작업 중 이미 발행한 서류에 들어간 것이 있으면 알린다(막지는 않는다 —
//    되돌린 만큼이 다음 발행 때 수강 변동 명단·환불 정정으로 나간다). since = 되돌릴 작업 중 가장 이른 작업 시각.
window.undoIssueWarning = function(since) {
    const hit = {};
    (window.issueLog || []).forEach(r => { if (r.status !== '미제출' && Date.parse(r.at[0]) > since) hit[r.q] = r.at[0]; });
    const qs = Object.keys(hit).sort();
    return qs.length ? `\n\n⚠ 이 중에는 이미 발행한 서류에 들어간 작업이 있습니다(${qs.map(q => `${q}분기 ${issTime(hit[q])} 발행`).join(', ')}).\n되돌리면 그 서류와 장부가 달라집니다. 5스텝에서 달라진 만큼을 [수납요구서 발행]·[환불 명단 발행]으로 내세요.` : '';
};

// 그때 파일 다시 받기 — 저장된 숫자 그대로 만든다(서식 코드가 바뀌어도 그때 숫자가 나온다). 새 기록은 만들지 않는다.
window.redownloadIssue = async function(id, doc) {
    const r = (window.issueLog || []).find(x => x.id === id); if (!r) return;
    const stamp = issTime(r.at[0]).replace(/[-: ]/g, '').slice(2, 12);
    if (r.form === 'SET' || r.form === 'INV') {
        const d = r.docs && r.docs[doc]; if (!d) return;
        return window.XL.download({ sheets: window.issueDocSheets(r, doc) }, d.file.replace(/\.xlsx$/, `_발행${stamp}.xlsx`));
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
// 파일은 만들지 않고, 수납요구서·환불 명단·청구서의 지금 숫자를 '등록' 기록으로 남긴다.
window.recordCurrentAsIssued = async function() {
    const q = window.gQ;
    const ok = await window.showConfirm(
        `${q}분기의 지금 숫자를 '이미 낸 서류'로 등록합니다.\n\n` +
        `· 대상: 수납요구서, 지금까지의 환불(환불 명단), 그리고 교육비 청구서(아직 청구 기록이 없는 차수 전부)\n` +
        `· 파일은 만들지 않고 기록만 남깁니다. 이후 바뀐 것만 [수납요구서 발행]·[환불 명단 발행]으로 냅니다.\n` +
        `· 청구서로 등록한 차수는 잠깁니다(발행 = 마감).\n\n` +
        `⚠ 이 분기 서류를 낸 뒤에 조정·환불·요금 수정을 한 적이 있다면 지금 숫자는 그때 낸 숫자와 다릅니다. 그런 경우에는 등록하지 마세요.\n\n등록할까요?`);
    if (!ok) return;
    window.track('issue_register_past', { quarter: String(q) });
    if (typeof window.buildEduTabs === 'function') window.buildEduTabs();
    const before = (window.issueLog || []).length;
    // 등록은 그때 낸 숫자를 적어 두는 것뿐이라 수강 변동 명단·환불 정정은 만들지 않는다.
    const enr = window.buildEnrollSet(q);
    if (enr.files.length) {
        enr.items = []; enr.corr = false;
        enr.files = enr.files.filter(f => f.doc !== 'CHG').map(f => ({ ...f, file: window.issueFileNameOf(f.doc, q) }));
        window.recordIssueSet(enr, { manual: true });
    }
    const rfd = window.buildRefundSet(q);
    if (rfd.fresh.length) {
        rfd.removed = []; rfd.corr = false;
        const sh = window.refundRoundSheets(q, rfd.round, rfd.ls, rfd.fresh, [], rfd.cur, rfd.base);
        rfd.files = [{ doc: 'REFUND', file: window.issueFileNameOf('REFUND', q, `_${rfd.round}회`), sheets: sh.sheets, nBase: sh.nBase }];
        window.recordIssueSet(rfd, { manual: true });
    }
    const nInv = window.recordInvoiceAsIssued(q);
    if (!enr.files.length && !rfd.fresh.length && !nInv) return window.showAlert(`${q}분기에 등록할 서류가 없습니다.`);
    window.renderIssueLog(); window.renderIssueStatus(); if (typeof window.renderPreviewRef === "function") window.renderPreviewRef();
    window.showAlert(window.issueLog.length > before
        ? `✅ ${q}분기 서류를 '이미 낸 서류'로 등록했습니다.${nInv ? ` (교육비 청구서 ${nInv}개 차수 포함 — 잠겼습니다)` : ''}`
        : `${q}분기는 이미 같은 숫자로 기록돼 있어 시각만 더했습니다.`);
};

// ==========================================================================
// 스냅샷 줄의 칸 번호 (issueSnapshot): [id, 강좌, 청구 T·B·M, 초3 T·B·M, 자유 T·B·M, 자부담 T·B·M]
// 💡 [2026-12-15] 예전 정정 서류(정정대조표·과오납반환·추가징수·수납요구서정정·교육비청구서정정)는 없앴다.
//    수납 쪽 변동은 [수납요구서 발행]의 수강 변동 명단, 환불은 [환불 명단 발행], 강사비는 청구서의 이전 차수 정정분으로 낸다.
//    그때 낸 정정 서류 파일은 발행 기록에 그대로 있어 [발행 이력]에서 다시 받을 수 있다.
// ==========================================================================
const SNAP_I = { bill: [2, 3, 4], cho3: [5, 6, 7], free: [8, 9, 10], self: [11, 12, 13] };
const deptOf = c => String(c).replace(/\s*\([A-Za-z가-힣0-9]+\)$/, '').trim();
