/* ==========================================================================
   백업 폴더·자동 백업, 복구 때 발행 기록 지키기, 모든 분기 미발행 변경 (2026-12-01)

   지켜야 할 성질
     K1 백업 폴더가 있고 허락돼 있으면 [백업]은 그 폴더에 쓰고, 내용은 복구가 읽는 백업과 같다.
        폴더가 없거나 허락이 없으면 예전처럼 다운로드로 받는다.
     K2 [수납요구서 발행]·[환불 명단 발행](제출용)은 직후 자동 백업을 남긴다. [확인만]·튜토리얼은 남기지 않는다.
     K3 그날 처음 열 때 자동 백업은 하루 한 번뿐이다.
     K4 더 오래된 백업으로 복구할 때 [발행 기록 유지]면 지금 장부에만 있던 발행 기록이 남고,
        그다음 [환불 명단 발행]은 되돌린 만큼(지워진 환불)을 정정으로 낸다(이중 정정·누락 없음). [백업 파일 그대로]면 버린다.
     K5 발행 뒤 수강 변동·새 환불이 생긴 분기는 지금 고른 분기가 아니어도 모두 알린다.
     K7 (2026-12-02) 홈에 "고른 폴더 › 백업 폴더"와 마지막 백업 파일·개수를 보여 준다. 브라우저는 전체 경로를
        알려 주지 않으므로 고른 순간 위 폴더 이름을 기억한다. 그 전에 지정한 PC는 이름만 보이고 다시 고르는 법을 안내.
   ⚠ 브라우저 폴더 기능(showDirectoryPicker)만 가짜로 만들고, 나머지는 앱 함수를 그대로 부른다.
   ========================================================================== */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEngine, loadEngine } = require('./harness');

const FILES = ['app-db.js', 'app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-backup.js'];
const FEE = { t: 300000, b: 50000, m: 0, mh: '4,4,4', instTot: 285000, mgmtTot: 15000 };

let fakeClock = 1000;
function fakeDir(name = '방과후스마트정산시스템', perm = 'granted') {
    const files = {}, mtime = {};
    const dir = {
        name, files, mtime, perm,
        // 폴더 안 파일 목록(크롬의 for await (const e of dir.values()))
        values: async function* () { for (const n of Object.keys(files)) yield { kind: 'file', name: n, getFile: async () => ({ lastModified: mtime[n] }) }; },
        put(n, text, at) { files[n] = text; mtime[n] = at; },
        queryPermission: async () => dir.perm,
        requestPermission: async () => dir.perm,
        getDirectoryHandle: async (n) => fakeDir(n, dir.perm),
        getFileHandle: async (n, opt) => { if (!(opt && opt.create) && !(n in files)) { const e = new Error('NotFound'); e.name = 'NotFoundError'; throw e; } return { createWritable: async () => ({ write: async t => { files[n] = t; mtime[n] = ++fakeClock; }, close: async () => {} }) }; },
    };
    return dir;
}
function world() {
    const w = freshEngine({ freeAnnual: 200000 }, FILES);
    const store = new Map();
    w.dbGet = async k => store.get(k); w.dbSet = async (k, v) => { store.set(k, v); }; w.dbDelete = async k => { store.delete(k); };
    w.store = store;
    w.save = () => {}; w.logActivity = () => {}; w.showAlert = () => {}; w.toasts = []; w.showToast = m => w.toasts.push(m);
    w.downloads = []; w.XL.download = (m, n) => { w.downloads.push(n); return Promise.resolve(); };
    w.document.querySelectorAll = () => [];
    w.val = () => '';
    w.answer = 'ok'; w.showChoice = async () => w.answer; w.showConfirm = async () => true;
    w.suggestQuarterLock = () => {};
    w.showDirectoryPicker = async () => fakeDir('문서');   // 크롬·엣지처럼 폴더 기능이 있는 브라우저
    // 다운로드(<a download>) 붙잡기
    w.clicked = [];
    w.document.createElement = () => ({ click() { w.clicked.push(this.download); } });
    w.URL = { createObjectURL: () => 'blob:x' };
    w.Blob = function (parts) { this.text = parts.join(''); };
    w.C = { '과학실험(A)': { 3: { ...FEE }, 4: { ...FEE } }, '영어(A)': { 3: { ...FEE }, 4: { ...FEE } } };
    w.F = [{ g: 5, b: 1, n: 1, name: '학생', startQ: 1, startSess: 0, courses: {} }];
    w.E = [3, 4].flatMap(q => ['과학실험(A)', '영어(A)'].map((c, i) => ({ g: 5, b: 1, n: 1, name: '학생', q, course: c, refunds: [], adjusts: [], seq: i })));
    w.gQ = 4; w.commitState(() => {});
    return w;
}
const refund = (w, q, course) => w.commitState(() => {
    const e = w.E.find(x => x.q === q && x.course === course);
    w.captureEnrollmentBaseline(e);
    e.refunds.push({ sessIdx: 0, ty: 'BEFORE', ah: 0, bkRefTy: 'FULL', bkRefAmt: 0, bkRefAmtM: 0, rt: 0, rb: 0, rm: 0 });
    w.updateFrozenSplit(e);
});
const backupNames = dir => Object.keys(dir.files);

test('[K1] 백업 폴더가 있으면 그 폴더에, 없거나 허락이 없으면 다운로드로', async () => {
    const w = world();
    await w.sysBackup();
    assert.equal(w.clicked.length, 1, '폴더가 없는데 다운로드하지 않았다');
    const dir = fakeDir(); w.backupDir = dir;
    await w.sysBackup();
    assert.equal(backupNames(dir).length, 1);
    assert.equal(w.clicked.length, 1, '폴더에 썼는데 다운로드도 했다');
    const saved = JSON.parse(dir.files[backupNames(dir)[0]]);
    assert.deepEqual(Object.keys(saved).sort(), ['C', 'E', 'F', 'M', 'SysSet', 'issueLog', 'lastComputed']);
    assert.equal(saved.E.length, w.E.length);
    dir.perm = 'denied'; w.backupDirReady = false;
    await w.sysBackup();
    assert.equal(w.clicked.length, 2, '허락이 없는데 다운로드로 받지 않았다');
});

test('[K2] 서류 발행(제출용) 직후 자동 백업, 확인만·튜토리얼은 안 함', async () => {
    const w = world();
    const dir = fakeDir(); w.backupDir = dir; w.backupDirReady = true;
    await w.issueEnroll();
    const names = backupNames(dir);
    assert.equal(names.length, 1); assert.match(names[0], /_자동_서류발행\.json$/);
    assert.equal(JSON.parse(dir.files[names[0]]).issueLog.length, 1, '발행 기록이 담기지 않았다');
    refund(w, 4, '과학실험(A)');
    w.answer = 'alt'; await w.issueEnroll();
    assert.equal(backupNames(dir).length, 1, '확인만인데 자동 백업했다');
    w.SysSet.isSandbox = true; w.answer = 'ok'; await w.issueRefund();
    assert.equal(backupNames(dir).length, 1, '튜토리얼인데 자동 백업했다');
    w.SysSet.isSandbox = false; refund(w, 4, '영어(A)'); await w.issueRefund();
    assert.equal(backupNames(dir).length, 2, '환불 명단 발행 뒤 자동 백업하지 않았다');
});

test('[K3] 그날 처음 열 때 자동 백업은 하루 한 번', async () => {
    const w = world();
    const dir = fakeDir();
    await w.dbSet(w.backupDirKey(), dir);
    await w.autoBackupOnOpen();
    await w.autoBackupOnOpen();
    assert.equal(backupNames(dir).filter(n => /자동_매일/.test(n)).length, 1);
    // 허락이 풀린 채로 열면 백업하지 않고, [자동 백업 켜기]를 누르면 그때 한다(다음 날로 가정)
    const w2 = world(); const dir2 = fakeDir('방과후스마트정산시스템', 'prompt');
    await w2.dbSet(w2.backupDirKey(), dir2);
    await w2.autoBackupOnOpen();
    assert.equal(backupNames(dir2).length, 0);
    assert.match(w2.backupFolderStatusHtml(), /자동 백업 켜기/);
    dir2.perm = 'granted';
    await w2.enableBackupFolderNow();
    assert.equal(backupNames(dir2).length, 1);
});

// 복구: app-core.js의 [복구] 리스너를 그대로 실행한다(지금 장부 상태를 미리 넣어 둔다)
async function restoreInto(w0, text) {
    const w = loadEngine(['app-db.js', 'app-utils.js', 'app-ui-export.js', 'app-xlsx.js', 'app-issue.js', 'app-backup.js']);
    let changeFn = null, saved = null;
    const input = { value: 'x', files: [{ name: 'backup.json' }], addEventListener: (t, fn) => { if (t === 'change') changeFn = fn; } };
    w.document.getElementById = id => (id === 'restoreFile' ? input : null);
    w.$ = id => w.document.getElementById(id);
    w.readFileAsText = async () => text;
    w.showConfirm = async () => true; w.showAlert = () => {}; w.logActivity = () => {};
    w.showChoice = async () => w0.answer;
    w.dbSet = async (k, v) => { if (k === w.KEY) saved = v; }; w.dbDelete = async () => {};
    w.issueLog = JSON.parse(JSON.stringify(w0.issueLog));   // 지금 장부의 발행 기록
    w.SysSet = { ...w.SysSet, isSandbox: false };
    global.location = { reload() {} };
    w.__listeners.filter(l => l.type === 'DOMContentLoaded' && String(l.fn).includes('restoreFile')).forEach(l => l.fn());
    await changeFn.call(input);
    return saved;
}

test('[K4] 오래된 백업으로 복구: [발행 기록 유지]면 발행 기록이 남고 다음 발행이 되돌린 만큼을 정정한다', async () => {
    const w = world();
    const oldBackup = w.backupPayload();                    // ① 발행 전 백업
    refund(w, 4, '과학실험(A)');
    await w.issueRefund();                                   // ② 환불 → 환불 명단 발행(기록 1)
    assert.equal(w.issueLog.length, 1);

    w.answer = 'ok';
    const raw = await restoreInto(w, oldBackup);             // ③ ① 백업으로 복구 — 발행 기록 유지
    const kept = JSON.parse(raw).issueLog;
    assert.equal(kept.length, 1, '복구가 발행 기록을 지웠다');

    w.answer = 'alt';
    assert.equal(JSON.parse(await restoreInto(w, oldBackup)).issueLog.length, 0, '[백업 파일 그대로]인데 발행 기록이 남았다');

    // 유지한 장부를 다시 열고 환불 명단을 내면: 기준은 ②, 지금은 환불 없음 → '지워진 환불' 정정
    const d = JSON.parse(raw);
    const w2 = world();
    w2.applyLoadedData(d); w2.issueLog = d.issueLog; w2.commitState(() => {});
    w2.answer = 'ok';
    const dl = []; w2.XL.download = (m, n) => { dl.push({ n, m }); return Promise.resolve(); };
    await w2.issueRefund();
    const ref = dl.find(x => /환불명단/.test(x.n));
    assert.ok(ref, '되돌린 만큼의 정정이 담긴 환불 명단이 없다');
    assert.ok(ref.m.sheets.find(s => s.name === '정정').rows.some(r => r['강좌명'] === '과학실험(A)'));
});

test('[K5] 발행 뒤 금액이 바뀐 분기는 지금 고른 분기가 아니어도 모두 알린다', async () => {
    const w = world();
    w.gQ = 3; await w.issueEnroll();
    w.gQ = 4; await w.issueEnroll();
    assert.equal(w.pendingIssueQuarters().length, 0);
    refund(w, 3, '영어(A)');
    assert.deepEqual(w.pendingIssueQuarters().map(p => p.q).join(), '3');
    // 4분기 화면의 상태 줄에도 3분기가 보인다
    let html = '';
    w.$ = id => (id === 'issStatus' ? { set innerHTML(v) { html = v; }, get innerHTML() { return html; } } : null);
    w.renderIssueStatus();
    assert.match(html, /3분기에 아직 안 낸 것: 수강 변동/);
    assert.match(html, /안 낸 환불 1건/);
});

test('[K0] 폴더를 고르면 그 안에 방과후스마트정산시스템 폴더를 만들어 쓴다(이미 그 폴더면 그대로)', async () => {
    const w = world();
    w.showConfirm = async () => false;
    await w.pickBackupFolder();
    assert.equal(w.backupDir.name, '방과후스마트정산시스템');
    assert.equal(await w.dbGet(w.backupDirKey()), w.backupDir, '고른 폴더를 기억하지 않았다');
    const own = fakeDir('방과후스마트정산시스템');
    w.showDirectoryPicker = async () => own;
    await w.pickBackupFolder();
    assert.equal(w.backupDir, own, '이미 그 이름의 폴더인데 안에 또 만들었다');
});

test('[K6] 같은 분에 두 번 백업해도 앞 파일을 덮어쓰지 않는다', async () => {
    const w = world();
    const dir = fakeDir(); w.backupDir = dir; w.backupDirReady = true;
    await w.sysBackup(); await w.sysBackup(); await w.sysBackup();
    assert.equal(backupNames(dir).length, 3, `덮어썼다: ${backupNames(dir).join(', ')}`);
});

test('[K7] 홈에 백업 폴더를 "고른 폴더 › 백업 폴더"로, 마지막 백업 파일과 개수를 보여 준다', async () => {
    const w = world();
    w.showConfirm = async () => false;              // 지정 직후 "지금 백업할까요?"는 아니오
    await w.pickBackupFolder();                     // 문서를 고름 → 문서 안에 방과후스마트정산시스템
    assert.equal(w.backupFolderLabel(), '문서 › 방과후스마트정산시스템');
    assert.match(w.backupFolderStatusHtml(), /문서 › 방과후스마트정산시스템/);
    assert.match(w.backupFolderStatusHtml(), /아직 백업 파일이 없습니다/);
    assert.doesNotMatch(w.backupFolderStatusHtml(), /전체 경로를 알려 주지 않습니다/);
    // 사람이 넣어 둔 예전 백업 + 상관없는 파일, 그리고 지금 [백업]
    w.backupDir.put('방과후정산_백업_2026-11-01.json', '{}', 5);
    w.backupDir.put('메모.txt', 'x', 999999);
    await w.sysBackup();
    const made = Object.keys(w.backupDir.files).find(n => /^방과후정산_백업_\d{4}-\d\d-\d\d_\d{4}\.json$/.test(n));
    assert.ok(made);
    assert.equal(w.backupLatest.name, made, '방금 쓴 파일이 마지막 백업으로 안 보인다');
    assert.equal(w.backupLatest.count, 2, '백업 파일 개수(관계없는 파일 제외)가 틀렸다');
    assert.match(w.backupFolderStatusHtml(), /마지막 백업: .*이 폴더의 백업 파일 2개/);
    // 브라우저를 새로 열어도 위 폴더 이름과 마지막 백업이 그대로 보인다
    const w2 = world();
    await w2.dbSet(w2.backupDirKey(), w.backupDir);
    await w2.dbSet(w2.backupDirParentKey(), await w.dbGet(w.backupDirParentKey()));
    await w2.loadBackupFolder();
    assert.equal(w2.backupFolderLabel(), '문서 › 방과후스마트정산시스템');
    assert.equal(w2.backupLatest.name, made);
    // 이 기능 전에 지정한 PC(위 폴더 이름 없음): 폴더 이름만, 경로를 못 보여 주는 이유와 다시 고르는 방법
    const w3 = world();
    await w3.dbSet(w3.backupDirKey(), fakeDir());
    await w3.loadBackupFolder();
    assert.equal(w3.backupFolderLabel(), '방과후스마트정산시스템');
    assert.match(w3.backupFolderStatusHtml(), /전체 경로를 알려 주지 않습니다.*폴더 바꾸기/);
    // 해제하면 위 폴더 이름도 지운다
    w.showConfirm = async () => true;
    await w.forgetBackupFolder();
    assert.equal(await w.dbGet(w.backupDirParentKey()), undefined);
    assert.equal(w.backupFolderLabel(), '');
});
