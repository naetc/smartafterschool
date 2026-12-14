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
   · 기록은 지우지 않는다. 다만 행정실에 내지 않은 발행은 그 분기의 가장 최근 발행일 때 [발행 취소]로 지운다(2026-12-02).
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
    const items = d.changed.map(ch => {
        const k = ch.id + '|' + ch.c, kinds = [];
        if (refC.has(k)) kinds.push('환불');
        if (adjC.has(k)) kinds.push('조정');
        if (offS.has(ch.id)) kinds.push('상계');
        if (!kinds.length && evStu.has(ch.id)) kinds.push('지원금 재배분');
        if (!kinds.length) kinds.push('기타');
        return { ...ch, kinds };
    });
    return { d, items, refAdd, refDel, adjAdd, adjDel, offOn, offOff, known };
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

// 기준 기록에 찍힌 '분기 합산 청구서' 행. 모르면 null(예전 방식의 청구서 외 기록), 그때 청구 내역이 없었으면 [].
const formSheetsOf = rec => rec.formSheets || (rec.kind !== '정정' ? rec.sheets : null);
const baseInvoiceRows = rec => {
    if (rec.form === 'SET') { const s = window.issueDocSheets(rec, 'INVOICE'); return s && s[0] ? s[0].rows : []; }
    if (rec.form === 'INVOICE' && rec.filter === 'ALL') { const f = formSheetsOf(rec); return f ? f[0].rows : null; }
    return null;
};
const issDesc = rec => rec.form === 'SET' ? '제출 서류' : `${window.ISSUE_FORMS[rec.form]}${issFilterLabel(rec.form, rec.filter) ? ' ' + issFilterLabel(rec.form, rec.filter) : ''}`;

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
    if (rec.form === 'SET') return rec.docs && rec.docs.REFUND && rec.docs.REFUND.nBase ? window.issueDocSheets(rec, 'REFUND')[0] : null;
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

// 지금 장부로 분기 서류의 모델을 만든다(파일·기록 없음). 내역이 없는 서류는 null.
// 💡 [2026-12-02] 교육비 청구서는 차수마다 [청구서 발행]으로 따로 낸다(헌법 제5조 6항). 분기 서류는 수납요구서·환불 이력서.
window.issueDocsNow = function(q) {
    const ref = window.refundSheets(q);
    return { EDU: window.eduModel(q), REFUND: ref ? { sheets: ref } : null };
};

// 발행 묶음을 만든다: 파일 목록([doc, file, sheets])과 정정 여부. 기록·다운로드는 하지 않는다.
window.buildIssueSet = function(q, tag = '') {
    const docs = window.issueDocsNow(q);
    const cur = window.issueSnapshot(q);
    const base = window.latestSubmittedIssue(q);
    const diff = base ? window.issueSnapshotDiff(base.snap, cur) : null;
    // 💡 [2026-12-02] 교육비청구서정정 시트는 더 넣지 않는다 — 강사비 변동은 다음 청구서의 '이전 차수 정정분'으로 나간다.
    //    두 서류에 같은 정정이 찍히면 행정실에서 두 번 반영할 수 있다(사용자 결정: 안내 한 줄만 남김).
    const corr = diff && !diff.same ? window.buildCorrectionModel(base, q, null) : null;
    const files = [];
    if (docs.EDU) files.push({ doc: 'EDU', file: window.issueFileName('EDU', q, '', tag), sheets: docs.EDU.sheets });
    if (docs.REFUND || corr) {
        const kind = docs.REFUND && corr ? 'both' : corr ? 'corr' : 'refund';
        files.push({ doc: 'REFUND', file: window.issueFileName('REFUND', q, kind, tag),
            sheets: [...(docs.REFUND ? docs.REFUND.sheets : []), ...(corr ? corr.sheets : [])],
            nBase: docs.REFUND ? docs.REFUND.sheets.length : 0 });
    }
    return { q, docs, cur, base, diff, corr, files };
};

// 발행 묶음의 지문: 스냅샷 + 세 서류의 시트 이름·행(안내문은 발행할 때마다 문구가 달라질 수 있어 뺀다)
window.issueSetHash = function(set) {
    const plain = set.files.map(f => [f.doc, (f.doc === 'REFUND' ? f.sheets.slice(0, f.nBase) : f.sheets).map(s => [s.name, s.rows])]);
    return issDigest(JSON.stringify([set.cur.rows, set.cur.refunds, plain]));
};

// 발행 기록. 같은 숫자로 바로 앞에 '등록'(파일 없음)한 기록이 있으면 새 기록 없이 시각만 더한다.
window.recordIssueSet = function(set, { manual = false } = {}) {
    window.issueLog = window.issueLog || [];
    const { q, cur, base, corr, files } = set;
    const hash = window.issueSetHash(set);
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
    // 형식 2로 담는다: 같은 분기 직전 발행과 같은 시트는 참조로
    const prev = window.issueLog.filter(r => r.q === q && r.form === 'SET' && r.fmt === 2).pop() || null;
    packDocs(rec, prev);
    window.issueLog.push(rec);
    // 💡 [2026-12-02] 발행은 새 시점이다. 그 전에 되돌린 작업을 발행 뒤에 [다시 적용]하면 낸 숫자가 말없이 바뀌므로 목록을 비운다.
    if (Array.isArray(window.undoHistory) && window.undoPos < window.undoHistory.length) {
        window.undoHistory.length = window.undoPos; window.undoTip = null;
        if (typeof window.updateUndoButton === 'function') window.updateUndoButton();
    }
    if (typeof window.logActivity === 'function') window.logActivity(`서류 발행: ${q}분기${corr ? ' (정정 서류 포함)' : ''}${manual ? ' — 기존에 낸 서류 등록' : ''}`);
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
window.invoiceLedger = function() {
    const billed = {}, when = {};
    const log = (window.issueLog || []).filter(r => r.status !== '미제출');
    for (let q = 1; q <= 4; q++) {
        // 예전 방식(v261201a~e): 분기 [서류 발행] 파일 하나에 분기 합산과 차수별 청구서를 모두 담아 냈다 → 가장 최근 것이 청구한 금액
        const legacy = log.filter(r => r.q === q && r.form === 'SET' && r.docs && r.docs.INVOICE).pop();
        if (!legacy) continue;
        (window.issueDocSheets(legacy, 'INVOICE') || []).forEach(sh => {
            const m = sh && /^청구서\((\d+)차수\)$/.exec(sh.name);
            if (m) { billed[sessKey(q, +m[1])] = rowsToMap(sh.rows); when[sessKey(q, +m[1])] = issTime(legacy.at[0]); }
        });
    }
    log.filter(r => r.form === 'INV').forEach(r => {
        Object.entries(r.bill || {}).forEach(([k, m]) => { billed[k] = addMap(billed[k] || {}, m); if (!when[k]) when[k] = issTime(r.at[0]); });
        Object.entries(r.corr || {}).forEach(([k, m]) => { billed[k] = addMap(billed[k] || {}, m); });
    });
    return { billed, when };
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
const corrCost = corr => corr.reduce((a, c) => a + c.delta[1], 0);   // 원가(계) 증감 합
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
        sheets.push(...tag(b, billed[k] ? `청구함${when[k] ? ` · ${when[k]}` : ''}` : '예정 — 아직 청구하지 않음, 바뀔 수 있음'));
    });
    if (all) {
        const done = nos.filter(s => s === N || billed[sessKey(q, s)]);
        const cost = s => window.invoiceDeptRows(q, s).reduce((a, r) => a + (r['원가_수강료(계)'] || 0), 0);
        const doneCost = done.reduce((a, s) => a + cost(s), 0), allCost = all[0].rows.reduce((a, r) => a + (r['원가_수강료(계)'] || 0), 0);
        all[0].notes = all[0].notes.concat([`· 참고용: 이 분기에서 청구한 차수(${done.length ? done.map(s => s + '차수').join('·') : '없음'})의 지금 원가 합계 ${fmtW(doneCost)}원` +
            (allCost !== doneCost ? `, 아직 청구하지 않은 차수 ${fmtW(allCost - doneCost)}원.` : ' — 분기 합산과 같습니다.')]);
        sheets.push(...tag(all, '분기 합산 · 참고용'));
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
            : corr.length ? `${q}분기는 모든 차수를 청구했습니다.\n\n청구한 뒤 바뀐 금액(정정분 ${corr.length}건, 원가 ${signW(corrCost(corr))}원)은 다음 분기 첫 청구서에 "이전 차수 정정분"으로 실립니다.`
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
        (corr.length ? `· 이전 차수 정정분 ${corr.length}건(원가 ${signW(corrCost(corr))}원)을 함께 싣습니다.\n` : '') +
        (lockText.length ? `· 발행하면 ${lockText.join(', ')}가 잠깁니다. 잠긴 차수를 고치려 하면 풀지 묻습니다.\n` : '') +
        `\n[청구서 발행]\n파일을 받고 발행을 기록합니다.\n\n[확인만 할게요]\n지금 숫자로 파일만 받아 봅니다. 기록하지 않고 잠그지도 않습니다.`,
        { ok: '청구서 발행', alt: '확인만 할게요' });
    if (!ans) return null;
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
window.issueDocuments = async function() {
    const q = window.gQ;
    if (typeof window.buildEduTabs === 'function') window.buildEduTabs();
    let set = window.buildIssueSet(q);
    if (!set.files.length) return window.showAlert(`${q}분기에 발행할 서류가 없습니다(수납 대상·청구 내역·환불이 모두 없음).`);
    // 💡 [2026-12-01] 지난 발행과 숫자가 같으면 다시 발행하지 않는다(같은 서류를 두 번 낼 일이 없다 — 사용자 결정).
    //    그때 낸 파일이 필요하면 그대로 다시 받게 한다. 파일 없이 '등록'만 한 기록이면 파일을 받아야 하니 발행한다.
    const b0 = set.base;
    if (b0 && b0.form === 'SET' && !b0.manual && set.diff && set.diff.same && sameAsIssued(set, b0)) {
        const ans = await window.showChoice(
            `${q}분기 서류는 ${issTime(b0.at[0])}에 이미 발행했고, 그 뒤로 바뀐 금액이 없습니다.\n\n` +
            `다시 발행할 필요가 없습니다. 그때 낸 파일이 필요하면 [그때 파일 다시 받기]를 누르세요(기록은 남지 않습니다).`,
            { ok: '그때 파일 다시 받기', cancel: '닫기' });
        if (ans === 'ok' && !window.__issueNoFile) for (const k of ['EDU', 'REFUND']) if (b0.docs[k]) await window.redownloadIssue(b0.id, k);
        return null;
    }
    let mode = 'submit';
    if (set.corr) {
        const when = issTime(set.base.at[set.base.at.length - 1]);
        const ans = await window.showChoice(
            `${q}분기 서류를 마지막으로 발행한 ${when} 이후 금액이 바뀌었습니다.\n· ${window.issueReasonText(window.issueChangeReasons(set.base.snap, set.cur), set.cur.names)}\n\n` +
            `[제출용으로 발행]\n수납요구서·환불 이력서와 함께, 바뀐 부분을 정리한 정정 서류(환불 이력서 파일 뒤쪽 시트)를 받고 이번 발행을 기록합니다. 다음 비교는 이번 발행이 기준이 됩니다.\n(강사비 변동은 여기가 아니라 다음 교육비 청구서의 "이전 차수 정정분"으로 나갑니다.)\n\n` +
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
    }
    return set;
};

// 지금 만든 분기 서류가 그때 낸 서류와 같은가(청구서는 빼고 — 예전 기록엔 함께 들어 있다)
const sameAsIssued = (set, b) => {
    const mine = set.files.map(f => [f.doc, (f.doc === 'REFUND' ? f.sheets.slice(0, f.nBase) : f.sheets).map(s => [s.name, s.rows])]);
    const theirs = ['EDU', 'REFUND'].filter(k => b.docs && b.docs[k]).map(k => {
        const sh = window.issueDocSheets(b, k) || [];
        return [k, sh.slice(0, k === 'REFUND' ? b.docs.REFUND.nBase : sh.length).map(s => [s.name, s.rows])];
    }).filter(([k, sh]) => sh.length);
    return JSON.stringify(mine) === JSON.stringify(theirs);
};

// 💡 [2026-12-14] 1스텝 요금을 고치기 전에: 이미 낸 서류와 금액이 '새로' 달라지는 학생이 있는지 미리 본다.
//    [왜] 청구서를 낸 분기는 차수가 잠겨 1스텝을 못 고치지만, 수납요구서 등만 낸 분기는 잠기지 않아
//    요금을 고치면 학생 금액이 조용히 바뀌었다. 1분기 요금이 2·3분기 초3 지원금을 바꾸기도 해서 모든 분기를 본다.
//    [어떻게] 장부를 복사해 그 복사본에 고쳐 보고 계산한 뒤 원래 장부로 되돌린다. 저장·기록은 하지 않는다.
//    이미 달라져 있던 학생은 세지 않는다(이번 수정 때문에 달라지는 학생만).
//    apply는 window.C·M 등을 그때그때 다시 읽어야 한다(복사본에 고치도록).
window.issuedImpactOf = function(apply) {
    const qs = [1, 2, 3, 4].filter(q => window.latestSubmittedIssue(q));
    if (!qs.length) return [];
    const diffIds = q => new Set(window.issueSnapshotDiff(window.latestSubmittedIssue(q).snap, window.issueSnapshot(q)).changed.map(c => c.id));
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
    return `⚠ 이미 낸 서류와 금액이 달라집니다\n\n${what}을(를) 고치면\n` +
        impact.map(x => `· ${x.q}분기: 학생 ${x.n}명`).join('\n') +
        `\n의 금액이 행정실에 낸 서류와 달라져, 5스텝에서 [서류 발행]으로 정정 서류를 내야 합니다.\n\n고칠까요?`;
};

// 💡 [2026-12-01] 발행한 뒤 금액이 바뀐 분기들(모든 분기). 4분기를 작업하다 3분기 학생을 환불하면
//    3분기를 따로 열어 보기 전까지 정정 서류를 내야 한다는 걸 모를 수 있어서 둔다.
window.pendingIssueQuarters = function() {
    const out = [];
    for (let q = 1; q <= 4; q++) {
        const rec = window.latestSubmittedIssue(q); if (!rec) continue;
        const cur = window.issueSnapshot(q);
        const rs = window.issueChangeReasons(rec.snap, cur);
        if (!rs.d.same) out.push({ q, rec, d: rs.d, rs, cur, text: window.issueReasonText(rs, cur.names) });
    }
    return out;
};
const issEsc = s => (window.escHtml ? window.escHtml(s) : String(s));
const otherQuartersHtml = q => window.pendingIssueQuarters().filter(p => p.q !== q).map(p =>
    `<div class="small text-danger mt-1"><i class="bi bi-exclamation-circle"></i> ${p.q}분기도 마지막 발행(${issTime(p.rec.at[p.rec.at.length - 1])}) 뒤 바뀐 것: ${issEsc(p.text)} — <button class="btn btn-sm btn-outline-danger py-0" onclick="setQTab(${p.q})">${p.q}분기로 바꾸기</button> 뒤 [서류 발행]</div>`).join('');

// ── 화면: 발행 상태 줄 ──────────────────────────────────────────────────────
window.renderIssueStatus = function() {
    const box = window.$ && window.$('issStatus'); if (!box) return;
    const q = window.gQ;
    const others = otherQuartersHtml(q) + invoiceStatusHtml(q);
    const rec = window.latestSubmittedIssue(q);
    if (!rec) {
        box.innerHTML = `<span class="small text-muted"><i class="bi bi-clock-history"></i> ${q}분기 발행 기록 없음 — [서류 발행]을 누르면 첫 발행으로 기록됩니다.</span>` + others;
        return;
    }
    const cur = window.issueSnapshot(q);
    const rs = window.issueChangeReasons(rec.snap, cur);
    const when = issTime(rec.at[rec.at.length - 1]);
    box.innerHTML = rs.d.same
        ? `<span class="small text-success"><i class="bi bi-check-circle"></i> ${q}분기 마지막 발행 ${when} 이후 바뀐 금액이 없습니다 — 다시 발행할 필요가 없습니다.</span>`
        : `<span class="small text-danger fw-bold"><i class="bi bi-exclamation-triangle"></i> ${q}분기 마지막 발행 ${when} 이후 바뀐 것: ${issEsc(window.issueReasonText(rs, cur.names))} — [서류 발행]을 누르면 정정 서류가 함께 나갑니다.</span>`;
    box.innerHTML += others;
};

// 청구 상태 줄과 [청구서 발행] 버튼 글자
const invoiceStatusHtml = q => {
    const p = window.invoiceIssuePlan(q);
    const btn = window.$ && window.$('btnIssueInvoice');
    if (btn && btn.dataset.busy !== '1') btn.innerHTML = `<i class="bi bi-receipt"></i> ${p.N ? `${p.N}차수 청구서 발행` : p.canCorrOnly ? '정정 청구서 발행' : '청구서 발행'}`;
    if (!p.nos.length) return '';
    const chips = p.nos.map(s => {
        const k = sessKey(q, s);
        return p.billed[k] ? `<span class="badge bg-success bg-opacity-75" title="${issEsc(p.when[k] || '')} 청구">${s}차수 청구함</span>`
            : s === p.N ? `<span class="badge bg-primary">${s}차수 다음 청구</span>` : `<span class="badge bg-light text-secondary border">${s}차수 예정</span>`;
    }).join(' ');
    const others = p.corrAll.filter(c => c.q > q);
    // 💡 [2026-12-14] 어느 차수에서 바뀐 금액인지 먼저 말한다("4분기 1차에서 바뀐 금액"). '이전 차수 정정분'은 청구서 파일의 시트 이름이라 괄호로 함께 둔다.
    const corrWhere = [...new Set(p.corr.map(c => `${c.q}분기 ${c.s}차`))].join('·');
    const corrTxt = p.corr.length ? ` · <span class="text-danger fw-bold">${corrWhere}에서 바뀐 금액(이전 차수 정정분) ${p.corr.length}건, 원가 ${signW(corrCost(p.corr))}원 — ${p.N ? `${p.N}차수 청구서에 함께 실립니다` : p.canCorrOnly ? '[정정 청구서 발행]으로 냅니다' : '다음 분기 첫 청구서에 실립니다'}</span>` : '';
    const otherTxt = others.length ? ` · <span class="text-danger">${[...new Set(others.map(c => c.q))].join('·')}분기에도 정정분이 있습니다</span>` : '';
    return `<div class="small mt-1"><i class="bi bi-receipt text-primary"></i> ${q}분기 교육비 청구서: ${chips}${corrTxt}${otherTxt}</div>`;
};

// ── 화면: [발행 이력] 탭 ────────────────────────────────────────────────────
window.renderIssueLog = function() {
    const body = window.$ && window.$('prev_iss'); if (!body) return;
    const log = (window.issueLog || []).slice().reverse();
    // 💡 [2026-12-01] 맨 위: 아직 발행하지 않은 변경(모든 분기). 기록 줄은 '구분'과 '변동 사유'(직전 발행 대비 이 발행에 담긴 변경).
    const pend = window.pendingIssueQuarters();
    const pendRows = pend.map(p => `<tr class="table-warning"><td>${p.q}분기</td><td><span class="badge bg-warning text-dark">미발행 변경</span></td><td>-</td>`
        + `<td class="text-start" style="white-space:normal; min-width:260px;">${issEsc(p.text)}</td>`
        + `<td colspan="2" class="text-start small">${p.q === window.gQ ? '위쪽 [서류 발행]을 누르면 정정 서류와 함께 나갑니다' : `<button class="btn btn-sm btn-outline-danger py-0" onclick="setQTab(${p.q})">${p.q}분기로 바꾸기</button> 뒤 [서류 발행]`}</td></tr>`).join('');
    const pc = window.pendingInvoiceCorrections(4);
    const pcRow = pc.length ? `<tr class="table-warning"><td>${[...new Set(pc.map(c => c.q))].join('·')}분기</td><td><span class="badge bg-warning text-dark">청구 정정분 대기</span></td><td>-</td>`
        + `<td class="text-start" style="white-space:normal; min-width:260px;">${issEsc(corrText(pc))}</td><td colspan="2" class="text-start small">다음 [청구서 발행] 때 "이전 차수 정정분"으로 실립니다</td></tr>` : '';
    if (!log.length) { body.innerHTML = `<tr><td colspan="6" class="py-5 text-muted bg-light">아직 발행 기록이 없습니다. [서류 발행]·[청구서 발행]을 누르면 여기에 쌓입니다.</td></tr>`; return; }
    body.innerHTML = pendRows + pcRow + log.map(r => {
        const base = r.baseId ? findRec(r.baseId) : null;
        let what, reason;
        if (r.form === 'INV') {
            what = r.manual ? '<span class="badge bg-light text-secondary border" title="파일 없이 기록만 남긴 것">기존 청구 등록</span>'
                : r.sess ? `<span class="badge bg-info text-dark">${r.sess}차수 청구서</span>` : '<span class="badge bg-danger">정정 청구서</span>';
            const cs = [];
            Object.entries(r.corr || {}).forEach(([k, m]) => { const [cq, cs2] = k.split('|'); Object.entries(m).forEach(([dept, v]) => cs.push({ q: +cq, s: +cs2, dept, delta: v })); });
            reason = cs.length ? issEsc('이전 차수 정정분 ' + corrText(cs)) : r.manual ? '<span class="text-muted">이미 낸 청구서의 숫자를 청구한 금액으로 등록</span>' : '<span class="text-muted">-</span>';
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
        const files = r.form === 'INV'
            ? (r.docs && r.docs.INVOICE ? btn('INVOICE', '교육비 청구서', `${window.escHtml(r.docs.INVOICE.file)} — 그때 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)`) : '')
            : r.form === 'SET'
            ? ISSUE_DOCS.filter(([k]) => r.docs && r.docs[k]).map(([k, label]) => btn(k,
                k === 'REFUND' && r.kind === '정정' ? (r.docs.REFUND.nBase ? '환불·정정' : '정정 서류') : label,
                `${window.escHtml(r.docs[k].file)} — 그때 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)`)).join(' ')
            : btn(null, '다시 받기', '그때 서식에 찍힌 숫자 그대로 다시 받습니다(새 기록을 만들지 않음)');
        // 💡 [2026-12-02] 발행 = 행정실에 내서 결재를 받은 것(사용자 정의). 내지 않은 발행은 남길 이유가 없어
        //    [기준에서 빼기] 대신 그 분기의 가장 최근 발행만 [발행 취소](삭제)할 수 있다. 더 오래된 발행은 이미
        //    다음 정정의 기준으로 쓰였으므로(= 냈다) 취소할 수 없고, 뒤 기록이 참조하므로 지울 수도 없다.
        const st = r.status === '미제출'
            ? '<span class="badge bg-light text-secondary border" title="예전 [기준에서 빼기]로 표시한 기록">제출 안 함(이전)</span>'
            : window.canCancelIssue(r) ? `<button class="btn btn-sm btn-link text-danger py-0" onclick="window.cancelIssue('${r.id}')" title="행정실에 내지 않은 발행이면 취소합니다(기록 삭제). 가장 최근 발행만 취소할 수 있습니다.">발행 취소</button>` : '';
        return `<tr${r.status === '미제출' ? ' class="text-muted"' : ''}><td>${r.q}분기</td><td>${what}</td>` +
            `<td>${issTime(r.at[0])}</td>` +
            `<td class="text-start" style="white-space:normal; min-width:260px;">${reason}</td><td class="text-nowrap text-start">${r.manual && (r.form === 'SET' || r.form === 'INV') ? '<span class="small text-muted">파일 없음(등록)</span> ' : ''}${files}</td><td class="text-nowrap">${st}</td></tr>`;
    }).join('');
};
// "2건(4분기 1차수 과학실험 원가 −100,000 외 1건)"
const corrText = cs => `${cs.length}건(${cs[0].q}분기 ${cs[0].s}차수 ${cs[0].dept} 원가 ${signW(cs[0].delta[1])}원${cs.length > 1 ? ` 외 ${cs.length - 1}건` : ''}) · 합계 원가 ${signW(corrCost(cs))}원`;

// 그 분기의 가장 최근 기록(상태와 무관)일 때만 취소할 수 있다.
// 💡 [2026-12-02] 청구서 기록(INV)은 분기와 상관없이 가장 최근 청구서만 — 다음 청구서의 정정분이 앞 청구서를 기준으로 셈했기 때문.
window.canCancelIssue = function(r) {
    const log = window.issueLog || [];
    if (!r) return false;
    if (r.form === 'INV') return log.filter(x => x.form === 'INV').pop() === r;
    return log.filter(x => x.q === r.q && x.form !== 'INV').pop() === r;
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
        `${r.q}분기 ${issTime(r.at[0])} ${isInv ? (r.sess ? `${r.sess}차수 청구서` : '정정 청구서') : '서류'} 발행을 취소합니다.\n\n` +
        `· 행정실에 내지 않은(결재받지 않은) 서류일 때만 취소하세요. 그때 받은 파일은 쓰지 마세요.\n` +
        (isInv
            ? `· 발행 기록이 지워지고, 이 청구서에 실린 차수·정정분은 다시 "청구 안 함"으로 돌아갑니다.\n` +
              (lockKeys.length ? `· 이 발행이 건 잠금(${lockKeys.map(k => `${k.split('_')[0]}분기 ${+k.split('_')[1] + 1}차수`).join(', ')})도 풉니다.\n` : '')
            : `· 발행 기록이 지워지고, 그 앞 발행이 다시 비교 기준이 됩니다. 다음 [서류 발행]은 그 앞 발행과 비교해 정정 서류를 만듭니다.\n`) +
        `\n취소할까요?`);
    if (!ok) return;
    window.cancelIssueNow(r);
};

// 💡 [2026-12-02] 되돌리기와 발행: 되돌리려는 작업 중 이미 발행한 서류에 들어간 것이 있으면 알린다(막지는 않는다 —
//    되돌린 만큼이 다음 발행 때 정정 서류로 나간다). since = 되돌릴 작업 중 가장 이른 작업 시각.
window.undoIssueWarning = function(since) {
    const hit = {};
    (window.issueLog || []).forEach(r => { if (r.status !== '미제출' && Date.parse(r.at[0]) > since) hit[r.q] = r.at[0]; });
    const qs = Object.keys(hit).sort();
    return qs.length ? `\n\n⚠ 이 중에는 이미 발행한 서류에 들어간 작업이 있습니다(${qs.map(q => `${q}분기 ${issTime(hit[q])} 발행`).join(', ')}).\n되돌리면 그 서류와 장부가 달라지고, 다음 [서류 발행] 때 정정 서류가 나갑니다.` : '';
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
// 파일은 만들지 않고, 세 서류의 지금 숫자를 '등록' 기록으로 남긴다. 정정 서류는 만들지 않는다.
window.recordCurrentAsIssued = async function() {
    const q = window.gQ;
    const ok = await window.showConfirm(
        `${q}분기의 지금 숫자를 '이미 낸 서류'로 등록합니다.\n\n` +
        `· 대상: 수납요구서, 환불 이력서, 그리고 교육비 청구서(아직 청구 기록이 없는 차수 전부)\n` +
        `· 파일은 만들지 않고 기록만 남깁니다. 다음 [서류 발행] 때 이 숫자와 비교해 정정 서류를 만듭니다.\n` +
        `· 청구서로 등록한 차수는 잠깁니다(발행 = 마감).\n\n` +
        `⚠ 이 분기 서류를 낸 뒤에 조정·환불·요금 수정을 한 적이 있다면 지금 숫자는 그때 낸 숫자와 다릅니다. 그런 경우에는 등록하지 마세요.\n\n등록할까요?`);
    if (!ok) return;
    if (typeof window.buildEduTabs === 'function') window.buildEduTabs();
    const set = window.buildIssueSet(q);
    if (!set.files.length && !set.corr && !window.nextInvoiceSess(q)) return window.showAlert(`${q}분기에 등록할 서류가 없습니다.`);
    // 정정 서류는 "발행 → 발행" 사이에만 만든다. 등록은 그때 낸 숫자를 적어 두는 것뿐이다.
    set.corr = null;
    set.files = set.files.map(f => f.doc === 'REFUND' ? { ...f, sheets: f.sheets.slice(0, f.nBase), file: window.issueFileName('REFUND', q) } : f)
        .filter(f => f.sheets.length);
    const before = (window.issueLog || []).length;
    if (set.files.length) window.recordIssueSet(set, { manual: true });
    const nInv = window.recordInvoiceAsIssued(q);
    window.renderIssueLog(); window.renderIssueStatus(); if (typeof window.renderPreviewRef === "function") window.renderPreviewRef();
    window.showAlert(window.issueLog.length > before
        ? `✅ ${q}분기 서류를 '이미 낸 서류'로 등록했습니다.${nInv ? ` (교육비 청구서 ${nInv}개 차수 포함 — 잠겼습니다)` : ''}`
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
    // 💡 [2026-12-01] 줄마다 변동 사유(환불·조정·상계·지원금 재배분·기타) — 행정실이 파일만 보고도 왜 바뀌었는지 알게
    const why = new Map(window.issueChangeReasons(rec.snap, cur).items.map(x => [x.key, x.kinds.join('·')]));
    const cmpRows = d.changed.slice()
        .sort((x, y) => String(nameOf(x.id)[0]).localeCompare(String(nameOf(y.id)[0])) || x.c.localeCompare(y.c))
        .map(ch => {
            const row = { '학적': nameOf(ch.id)[0], '이름': nameOf(ch.id)[1], '강좌명': ch.c, '사유': why.get(ch.key) || '' };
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
              { key: '사유', label: '사유', type: 'text', align: 'left', width: 14 },
              ...trio('bill', '청구액', 'base'), ...trio('cho3', '초3 지원금', 'cho3'), ...trio('free', '자유수강권', 'free'), ...trio('self', '자부담', 'self')],
          rows: cmpRows, total: { label: '합계' }, freezeCols: 3,
          emptyText: '당초 발행 이후 금액이 바뀐 학생·강좌가 없습니다.',
          notes: ['· 증감 = 정정 − 당초. 청구액이 줄어든 것은 환불·감액 조정, 지원금·자부담 사이 이동은 지원금 배분이 바뀐 결과입니다.',
                  '· 사유: 환불 / 조정 / 상계(지정·해제) / 지원금 재배분(같은 학생의 다른 강좌가 바뀌어 지원금이 옮겨 감) / 기타(요금표·지원 정보·설정 변경 등).',
                  '· 어느 줄이든 청구액 = 초3 + 자유 + 자부담입니다.',
                  '· 업체(강사) 쪽 금액 변동은 이 파일에 싣지 않습니다. 이미 청구한 차수의 변동은 다음 교육비 청구서의 [이전 차수 정정분]으로 더하거나 뺍니다.'] },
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
