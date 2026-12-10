// A16 한 seed 추적: 테스트 본문을 그대로 쓰고, 고치기 직전·직후 상태를 붙잡는다(합성 데이터)
const root = require('path').resolve(process.argv[2]), seed = +process.argv[3], bk = process.argv[4] || 'NONE';   // 교재비 반환: NONE(기본)·FULL·MANUAL
const fz = require(root + '/test/fuzz-engine.js');
const src = require('fs').readFileSync(root + '/test/fuzz-engine.js', 'utf8');
let body = src.slice(src.indexOf('async function checkUnlockRangeInvariants'), src.indexOf('// ── 불변식(어떤 입력에도'));
body = body.replace("a.commitState(() => edit(a)); b.commitState(() => edit(b));",
  "const pre = { e: JSON.parse(JSON.stringify(a.E[i])), hs: a.Hs.map(h => ({ c: h.c, id: h.id, q: h.q, sd: JSON.parse(JSON.stringify(h.sessDetails)) })), locks: JSON.parse(JSON.stringify(b.SysSet.closedSess)) };\n    a.commitState(() => edit(a)); b.commitState(() => edit(b));")
  .replace("const va = view(a), vb = view(b);", "return { a, b, i, q, kind, sIdx, ah, amt, ov, pre };");
const run = new Function('makeGen', 'buildScenario', 'PRIORITY_2D', 'PRIORITY_3D', 'screenRefund', 'refundBlocked', body + '; return checkUnlockRangeInvariants;');
function makeGen(a){let t=a>>>0;const r=()=>{t+=0x6D2B79F5;let x=t;x=Math.imul(x^(x>>>15),x|1);x^=x+Math.imul(x^(x>>>7),x|61);return((x^(x>>>14))>>>0)/4294967296;};const int=(lo,hi)=>lo+Math.floor(r()*(hi-lo+1));return{int,pick:arr=>arr[int(0,arr.length-1)],chance:p=>r()<p};}
const f = v => (v || 0).toLocaleString();
(async () => {
  const { a, b, i, q, kind, sIdx, ah, amt, ov, pre } = await run(makeGen, fz.buildScenario, fz.PRIORITY_2D, fz.PRIORITY_3D, fz.screenRefund, fz.refundBlocked)(seed, bk);
  const e = a.E[i], id = a.uid(e.g, e.b, e.n, e.name);
  const c = a.C[e.course][q], m = (a.M[e.course.replace(/\([A-Z]\)$/, '')] || {})[q] || {};
  const unit = c.unit || m.unit || 1, unitFee = Math.ceil(((m.inst_m || 0) + (m.mgmt_m || 0)) / (unit * 4) / 10) * 10;
  console.log(`[seed ${seed}] ${q}분기 ${e.name} ${e.course} — 작업 ${kind}${kind.startsWith('adj') ? ' ' + amt : ''}${['BEFORE','STUDENT','DISEASE'].includes(kind) ? ` ${sIdx + 1}차수 ${ah}시수` : ''}${kind === 'override' ? ' ' + ov : ''}`);
  console.log(`  요금표: 수강료 ${f(c.t)} 교재비 ${f(c.b)} 시수 ${c.mh} 주간단위 ${unit} | 마스터 월강사료 ${f(m.inst_m)} 수용비 ${f(m.mgmt_m)} (마스터 시간당 단가 ${f(unitFee)} — 참고용, 2026-12-09부터 일할 계산에 안 씀)`);
  console.log(`  학생: 학년 ${e.g} 초3대상 ${a.Ld[id]?.isC} 자유대상 ${a.Ld[id]?.isF} 한도 초3 ${f(a.Ld[id]?.cTotal)} 자유 ${f(a.Ld[id]?.fTotal)} | 상계 ${a.isRefundOffset(q, id)} | 공제순서 초3 ${a.SysSet.cho3Priority} 자유 ${a.SysSet.freePriority} ${a.SysSet.deductMode}`);
  console.log(`  이 강좌 기존 환불: ${pre.e.refunds.map(r => `${r.ty}@${r.sessIdx + 1}차 ${r.ah}시수`).join(', ') || '없음'} | 조정: ${pre.e.adjusts.map(x => `${x.title} T${x.amtT}/B${x.amtB}`).join(', ') || '없음'} | 개별공제 ${pre.e.overrideCho3 || '-'}/${pre.e.overrideFree || '-'} | 이월격리 ${!!pre.e.frozenSplit}`);
  // 청구액(엔진 recalcEnrollment): 고치기 전 / 고친 뒤 — 잠금과 무관한 값
  const before = (() => { const x = JSON.parse(JSON.stringify(pre.e)); return a.recalcEnrollment(x).sessionT; })();
  const after = a.recalcEnrollment(a.E[i]).sessionT;
  console.log(`  차수별 수강료 청구액: 고치기 전 ${before.map(f).join(' / ')} → 고친 뒤 ${after.map(f).join(' / ')}`);
  console.log(`  b 장부: 남은 잠금 ${Object.keys(b.SysSet.closedSess).filter(k => k.startsWith(q + '_')).join(',') || '없음'}`);
  // 같은 학생·분기의 모든 강좌: 차수별 [청구 / 초3 / 자유 / 자부담] — 고치기 전(a) / 잠금없이 고친 뒤(a) / 풀고 고친 뒤(b)
  const cell = d => d ? `${f(d.tT + d.tB + (d.tM || 0))}=${f(d.tc + d.bc + (d.mc || 0))}+${f(d.tf + d.bf + (d.mf || 0))}+${f(d.finT + d.finB + (d.finM || 0))}` : '-';
  a.Hs.filter(h => h.id === id && h.q === q).forEach(h => {
    const hb = b.Hs.find(x => x.id === id && x.q === q && x.c === h.c), hp = pre.hs.find(x => x.id === id && x.q === q && x.c === h.c);
    const ks = Object.keys(h.sessDetails);
    console.log(`  ${h.c}${h.c === e.course ? ' (고친 강좌)' : ''} — 칸: 청구=초3+자유+자부담`);
    ks.forEach(k => {
      const x = cell(hp && hp.sd[k]), y = cell(h.sessDetails[k]), z = cell(hb && hb.sessDetails[k]);
      console.log(`     ${+k + 1}차수  고치기 전 ${x}  | 잠금 없이 고친 뒤 ${y}  | 풀고 고친 뒤 ${z}${y !== z ? '   ← 다름' : ''}${pre.locks[`${q}_${k}`] && b.SysSet.closedSess[`${q}_${k}`] ? ' (b에서 잠긴 채)' : ''}`);
    });
  });
})();
