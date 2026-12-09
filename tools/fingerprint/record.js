// 금액 지문 기록 — 사용: node record.js <코드 폴더> <백업 폴더> <출력 파일> [퍼즈 개수]
// 학생은 학적·이름 해시로만 남긴다(개인정보 없음). 결과는 저장소 밖에만 둔다.
const [rootArg, backupArg, out, nArg] = process.argv.slice(2);
const root = require('path').resolve(rootArg), backupDir = require('path').resolve(backupArg);
const N = Number(nArg) || 2000;
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { freshEngine } = require(path.join(root, 'test/harness'));
const fz = require(path.join(root, 'test/fuzz-engine.js'));
const h8 = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 8);
function makeGen(a){let t=a>>>0;const r=()=>{t+=0x6D2B79F5;let x=t;x=Math.imul(x^(x>>>15),x|1);x^=x+Math.imul(x^(x>>>7),x|61);return((x^(x>>>14))>>>0)/4294967296;};const int=(lo,hi)=>lo+Math.floor(r()*(hi-lo+1));return{int};}

// 한 장부의 계산 결과 → { 줄키: 값 문자열 }
function snap(w) {
    const rows = {};
    w.Hs.forEach(h => {
        const sd = Object.keys(h.sessDetails || {}).sort((a, b) => a - b).map(k => { const d = h.sessDetails[k]; return [k, d.tT, d.tB, d.tM || 0, d.tc, d.bc, d.mc || 0, d.tf, d.bf, d.mf || 0, d.finT, d.finB, d.finM || 0].join(':'); }).join(' ');
        rows[`${h8(h.id)}|${h.q}|${h.c}`] = [h.sT, h.sB, h.sM || 0, h.tc, h.bc, h.mc || 0, h.tf, h.bf, h.mf || 0, h.finT, h.finB, h.finM || 0].join(',') + ' # ' + sd;
    });
    w.E.forEach(e => {
        const k = `${h8(w.uid(e.g, e.b, e.n, e.name))}|${e.q}|${e.course}`;
        if ((e.refunds || []).length) rows[k + '|환불'] = e.refunds.map(r => [r.ty, r.sessIdx, r.ah, r.rt, r.rb, r.rm].join(':')).join(' ');
        const o = x => x ? [x.tc, x.bc, x.mc || 0, x.tf, x.bf, x.mf || 0, x.finT, x.finB, x.finM || 0].join(',') : '-';
        if (e.baseline || e.frozenSplit) rows[k + '|격리'] = `bl ${o(e.baseline)} fs ${o(e.frozenSplit)}`;
    });
    const ov = (w.getBudgetOverruns ? w.getBudgetOverruns() : []).map(x => `${h8(x.id)}|${x.kind}|${x.over}`).sort();
    if (ov.length) rows['한도초과'] = ov.join(' ');
    return rows;
}

const result = {};
// 1) 실제 장부 — 그대로, 그리고 잠금 4가지 방식
const PLANS = { '그대로': [], '1~4분기전부': [[1,9],[2,9],[3,9],[4,9]], '3분기만': [[3,9]], '2분기1~2': [[2,2]], '2·4분기': [[2,9],[4,9]] };
fs.readdirSync(backupDir).filter(f => /^방과후정산_백업_.*\.json$/.test(f)).sort().forEach((f, n) => {
    const d = JSON.parse(fs.readFileSync(path.join(backupDir, f), 'utf8'));
    for (const [pn, plan] of Object.entries(PLANS)) {
        const w = freshEngine(d.SysSet || {}); w.save = () => {};
        ['C', 'M', 'F', 'E'].forEach(k => { if (d[k]) w[k] = JSON.parse(JSON.stringify(d[k])); });
        w.SysSet = Object.assign(w.SysSet, JSON.parse(JSON.stringify(d.SysSet || {})));
        w.recomputeAll();
        plan.forEach(([q, k]) => w.lockSessionsUpTo(q, Math.min(k, w.quarterSessCount(q))));
        w.recomputeAll();
        result[`장부${n + 1}/${pn}`] = snap(w);
    }
});
// 2) 퍼즈 시나리오 — 그대로 / 뒤 분기 잠금 + 앞 분기 수강료 인상(A15 절차, 잠금·풀기는 범위를 고정해 직접)
for (let seed = 1; seed <= N; seed++) {
    let w;
    try { w = fz.buildScenario(seed); } catch (err) { result[`퍼즈${seed}/그대로`] = { 예외: String(err.message) }; continue; }
    w.save = () => {};
    result[`퍼즈${seed}/그대로`] = snap(w);
    try {
        const g = makeGen(seed * 15485863 + 11);
        const qs = [1, 2, 3, 4].filter(q => w.quarterSessCount(q) > 0 && w.E.some(e => e.q === q));
        if (qs.length >= 2) {
            const i = g.int(1, qs.length - 1), q2 = qs[i], q1 = qs[g.int(0, i - 1)];
            w.lockSessionsUpTo(q2, w.quarterSessCount(q2)); w.unlockSessionsFrom(q1, 0);
            const cs = Object.keys(w.C).filter(c => w.C[c][q1] && w.E.some(e => e.q === q1 && e.course === c));
            if (cs.length) { const c = cs[g.int(0, cs.length - 1)], up = g.int(1, 10) * 20000; w.commitState(() => { w.C[c][q1].t += up; }); }
            result[`퍼즈${seed}/잠금뒤수정`] = snap(w);
        }
    } catch (err) { result[`퍼즈${seed}/잠금뒤수정`] = { 예외: String(err.message) }; }
}
fs.writeFileSync(out, JSON.stringify(result));
const nRows = Object.values(result).reduce((a, r) => a + Object.keys(r).length, 0);
console.log(`기록: 장부·시나리오 ${Object.keys(result).length}개, 줄 ${nRows}개 → ${path.basename(out)} (${(fs.statSync(out).size / 1e6).toFixed(1)}MB)`);
