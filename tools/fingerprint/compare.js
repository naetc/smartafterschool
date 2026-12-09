// 두 지문 비교 — 사용: node compare.js <이전> <이후> [보여줄 예시 수]
const fs = require('fs');
const [a, b, nEx] = process.argv.slice(2);
const A = JSON.parse(fs.readFileSync(a, 'utf8')), B = JSON.parse(fs.readFileSync(b, 'utf8'));
const show = Number(nEx) || 10;
let changedSets = 0, changedRows = 0; const ex = [], byGroup = {};
for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const ra = A[k] || {}, rb = B[k] || {};
    let any = false;
    for (const r of new Set([...Object.keys(ra), ...Object.keys(rb)])) {
        if (ra[r] === rb[r]) continue;
        any = true; changedRows++;
        const grp = (k.startsWith('장부') ? '실제 장부 ' : '퍼즈 ') + k.split('/')[1] + (r.endsWith('|환불') ? ' · 환불금액' : r.endsWith('|격리') ? ' · 이월격리' : r === '한도초과' ? ' · 한도초과' : ' · 강좌금액');
        byGroup[grp] = (byGroup[grp] || 0) + 1;
        if (ex.length < show) ex.push(`${k}  ${r}\n    이전: ${ra[r] ?? '(없음)'}\n    이후: ${rb[r] ?? '(없음)'}`);
    }
    if (any) changedSets++;
}
console.log(`바뀐 장부·시나리오 ${changedSets}개 / 전체 ${new Set([...Object.keys(A), ...Object.keys(B)]).size}개, 바뀐 줄 ${changedRows}개`);
Object.entries(byGroup).sort().forEach(([g, n]) => console.log(`  ${g}: ${n}줄`));
ex.forEach(x => console.log(x));
