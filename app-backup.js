/* ==========================================================================
   파일닉네임: app-backup.js
   기능설명: 백업 폴더와 자동 백업 (2026-12-01)

   [왜] 장부는 브라우저 안에만 저장된다(헌법 제7조). [백업]을 받아도 브라우저의 "다운로드" 폴더에 쌓여
   찾기 어렵고, 사람이 잊으면 백업이 없다. 사용자 요청: "내 문서에 방과후스마트정산시스템 폴더를 만들고
   그곳에 자동 백업".

   [어떻게] 크롬·엣지의 폴더 접근 기능(File System Access API)을 쓴다.
   · 웹페이지는 컴퓨터 폴더를 마음대로 못 쓴다. 사용자가 [백업 폴더 지정]으로 한 번 고르면, 그 폴더 안에
     '방과후스마트정산시스템' 폴더를 만들고(고른 폴더 이름이 이미 그것이면 그대로) 그곳을 쓴다.
   · 고른 폴더는 브라우저 저장소에 기억한다(장부와 다른 칸 — 장부 백업 파일에는 들어가지 않는다).
   · 브라우저를 새로 열면 쓰기 허락을 다시 물을 수 있다. 허락은 사람이 버튼을 누른 순간에만 물을 수 있어서,
     자동 백업은 이미 허락된 경우에만 하고, 아니면 [홈]에 [자동 백업 켜기] 버튼을 보여 준다.
   · 지원하지 않는 브라우저(파이어폭스 등)는 예전처럼 다운로드 폴더로 받는다.

   [언제 자동으로]
   · 서류 발행(수납요구서·환불 명단 제출용) 직후 — 발행 기록이 담긴 백업이 남는다.
   · 그날 처음 장부를 열었을 때 — 하루 한 번, 전날까지의 작업이 담긴다.
   · 백업 파일로 복구하기 직전 — 덮어쓰기 전의 장부를 남긴다.
   자동 백업 파일은 지우지 않는다(정리는 사람이 폴더에서 한다).
   ========================================================================== */
'use strict';

window.BACKUP_FOLDER_NAME = '방과후스마트정산시스템';
window.backupDirKey = () => window.KEY + '_backupDir';
window.backupDailyKey = () => window.KEY + '_backupDaily';
window.backupDirParentKey = () => window.KEY + '_backupDirParent';
window.backupDir = null;          // FileSystemDirectoryHandle(백업을 쓰는 폴더)
window.backupDirReady = false;    // 이번 접속에서 쓰기 허락을 받았는가
// 💡 [2026-12-02] 브라우저는 보안상 폴더의 '이름'만 알려 주고 전체 경로(C:\Users\…)는 알려 주지 않는다.
//    그래서 [백업 폴더 지정]으로 고른 순간 그 폴더(백업 폴더의 위 폴더) 이름을 함께 기억해 두고,
//    홈에 "Documents › 방과후스마트정산시스템"처럼 보여 준다. 기능 전에 지정한 PC는 위 이름을 모른다(null).
window.backupDirParent = null;
// 폴더 안 가장 최근 백업 파일 { name, at(ms), count } — 홈에 "마지막 백업"으로 보여 준다(허락이 있을 때만 읽는다)
window.backupLatest = null;
window.supportsBackupFolder = () => typeof window.showDirectoryPicker === 'function';

const bkTwo = n => String(n).padStart(2, '0');
const bkStamp = (d = new Date()) => `${d.getFullYear()}-${bkTwo(d.getMonth() + 1)}-${bkTwo(d.getDate())}_${bkTwo(d.getHours())}${bkTwo(d.getMinutes())}`;
const bkToday = () => bkStamp().slice(0, 10);

// 백업 파일 내용 — [백업]과 자동 백업이 같은 것을 쓴다(복구는 app-db.js applyLoadedData가 읽는다)
window.backupPayload = () => JSON.stringify({ C: window.C, M: window.M, F: window.F, E: window.E, SysSet: window.SysSet,
    lastComputed: window.lastComputed || null, issueLog: (window.issueLogForStore ? window.issueLogForStore() : window.issueLog) || [] });   // 발행 기록은 저장용으로 줄여서(app-issue.js)

// 쓰기 허락 확인. interactive면(사람이 버튼을 누른 흐름) 허락을 묻는다.
window.ensureBackupPermission = async function(interactive) {
    const h = window.backupDir; if (!h) return false;
    try {
        const opt = { mode: 'readwrite' };
        let p = await h.queryPermission(opt);
        if (p !== 'granted' && interactive) p = await h.requestPermission(opt);
        window.backupDirReady = p === 'granted';
    } catch (e) { window.backupDirReady = false; }
    return window.backupDirReady;
};

// 부팅 때 기억해 둔 폴더를 꺼낸다(허락은 묻지 않는다)
window.loadBackupFolder = async function() {
    if (!window.supportsBackupFolder()) return null;
    try { window.backupDir = (await window.dbGet(window.backupDirKey())) || null; } catch (e) { window.backupDir = null; }
    try { window.backupDirParent = window.backupDir ? ((await window.dbGet(window.backupDirParentKey())) || null) : null; } catch (e) { window.backupDirParent = null; }
    if (window.backupDir) await window.ensureBackupPermission(false);
    await window.refreshBackupLatest();
    return window.backupDir;
};

// 폴더에서 가장 최근 백업 파일(이름이 '방과후정산_백업_'으로 시작하는 .json)을 찾는다. 못 읽으면 null.
window.refreshBackupLatest = async function() {
    const h = window.backupDir;
    if (!h || !window.backupDirReady || typeof h.values !== 'function') { window.backupLatest = null; return null; }
    try {
        let best = null, count = 0;
        for await (const entry of h.values()) {
            if (entry.kind !== 'file' || !/^방과후정산_백업_.*\.json$/.test(entry.name)) continue;
            count++;
            const file = await entry.getFile();
            if (!best || file.lastModified > best.at) best = { name: entry.name, at: file.lastModified };
        }
        window.backupLatest = best ? { ...best, count } : { name: null, at: null, count: 0 };
    } catch (e) { window.backupLatest = null; }
    return window.backupLatest;
};

// 폴더 표시 이름: 위 폴더를 알면 "위 › 백업 폴더", 모르면 백업 폴더 이름만
window.backupFolderLabel = function() {
    if (!window.backupDir) return '';
    const p = window.backupDirParent;
    return (p && p !== window.backupDir.name) ? `${p} › ${window.backupDir.name}` : window.backupDir.name;
};

// [백업 폴더 지정]
window.pickBackupFolder = async function() {
    if (!window.supportsBackupFolder()) return window.showAlert('이 브라우저는 폴더 지정을 지원하지 않습니다.\n크롬이나 엣지에서 사용해 주세요. 지금은 [백업]이 다운로드 폴더로 저장됩니다.');
    let picked;
    try { picked = await window.showDirectoryPicker({ id: 'afterschool-backup', mode: 'readwrite', startIn: 'documents' }); }
    catch (e) { return; }   // 사용자가 취소
    let dir = picked;
    try { if (picked.name !== window.BACKUP_FOLDER_NAME) dir = await picked.getDirectoryHandle(window.BACKUP_FOLDER_NAME, { create: true }); }
    catch (e) { return window.showAlert('❌ 그 폴더 안에 백업 폴더를 만들지 못했습니다. 다른 폴더를 골라 주세요.\n' + ((e && e.message) || e)); }
    window.backupDir = dir;
    await window.ensureBackupPermission(true);
    window.backupDirParent = picked.name !== dir.name ? picked.name : null;
    try { await window.dbSet(window.backupDirKey(), dir); await window.dbSet(window.backupDirParentKey(), window.backupDirParent); } catch (e) { /* 기억은 못 해도 이번 접속은 쓸 수 있다 */ }
    await window.refreshBackupLatest();
    if (typeof window.logActivity === 'function') window.logActivity(`백업 폴더 지정: ${picked.name === dir.name ? '' : picked.name + '\\'}${dir.name}`);
    if (typeof window.renderHome === 'function') window.renderHome();
    const now = await window.showConfirm(`✅ 백업 폴더를 정했습니다: ${picked.name === dir.name ? '' : picked.name + ' › '}${dir.name}\n\n` +
        `이제 [백업]은 이 폴더에 저장되고, 아래 때에는 자동으로 백업합니다.\n· 서류를 발행한 직후\n· 그날 처음 장부를 열었을 때\n· 백업 파일로 복구하기 직전\n\n지금 한 번 백업할까요?`);
    if (now) await window.sysBackup();
};

window.forgetBackupFolder = async function() {
    if (!(await window.showConfirm('백업 폴더 지정을 해제할까요?\n폴더와 그 안의 백업 파일은 지워지지 않습니다. 이후 [백업]은 다운로드 폴더로 받고, 자동 백업은 멈춥니다.'))) return;
    window.backupDir = null; window.backupDirReady = false; window.backupDirParent = null; window.backupLatest = null;
    try { await window.dbDelete(window.backupDirKey()); await window.dbDelete(window.backupDirParentKey()); } catch (e) { /* 없음 */ }
    if (typeof window.renderHome === 'function') window.renderHome();
};

// 폴더에 백업 파일 하나를 쓴다. 성공하면 파일 이름, 못 쓰면 null.
window.writeBackupToFolder = async function(tag = '') {
    if (!window.backupDir || !window.backupDirReady) return null;
    // 같은 분에 두 번 백업해도 앞 파일을 덮어쓰지 않게, 이미 있는 이름이면 뒤에 번호를 붙인다
    const base = `방과후정산_백업_${bkStamp()}${tag ? '_' + tag : ''}`;
    let name = base + '.json';
    try {
        for (let i = 2; i < 100; i++) {
            try { await window.backupDir.getFileHandle(name); } catch (e) { break; }   // 없으면 이 이름을 쓴다
            name = `${base}(${i}).json`;
        }
        const fh = await window.backupDir.getFileHandle(name, { create: true });
        const ws = await fh.createWritable();
        await ws.write(window.backupPayload());
        await ws.close();
        // 홈의 "마지막 백업"을 새로 쓴 파일로 바꾼다(폴더를 다시 읽어 개수도 맞춘다)
        await window.refreshBackupLatest();
        if (typeof window.renderHome === 'function') try { window.renderHome(); } catch (e) { /* 홈이 없는 화면 */ }
        return name;
    } catch (e) {
        console.error('백업 폴더에 쓰지 못함:', e);
        window.backupDirReady = false;
        return null;
    }
};

const markBackedUp = (what) => {
    window.dirtySinceBackup = false;
    window.lastBackupAt = Date.now();
    try { window.dbSet(window.backupAtKey(), window.lastBackupAt).catch(() => {}); } catch (e) { /* 저장소 없음 */ }
    if (typeof window.logActivity === 'function') window.logActivity(what);
};

// 자동 백업: 실무 장부이고, 폴더가 있고, 이미 허락된 경우에만 조용히 한다.
window.autoBackup = async function(reason) {
    if (window.SysSet && window.SysSet.isSandbox) return null;
    if (typeof window.isLedgerEmpty === 'function' && window.isLedgerEmpty()) return null;
    if (!window.backupDir) return null;
    if (!window.backupDirReady && !(await window.ensureBackupPermission(false))) return null;
    const name = await window.writeBackupToFolder(`자동_${reason}`);
    if (name) {
        markBackedUp(`자동 백업(${reason}): ${name}`);
        if (typeof window.showToast === 'function') window.showToast(`💾 자동 백업했습니다 (${reason}) — ${window.BACKUP_FOLDER_NAME} 폴더`);
    }
    return name;
};

// 그날 처음 장부를 열었을 때 한 번(부팅이 끝난 뒤 app-core.js가 부른다)
window.autoBackupOnOpen = async function() {
    await window.loadBackupFolder();
    if (!window.backupDir || (window.SysSet && window.SysSet.isSandbox)) { if (typeof window.renderHome === 'function') window.renderHome(); return; }
    let last = null; try { last = await window.dbGet(window.backupDailyKey()); } catch (e) { /* 없음 */ }
    if (last !== bkToday() && window.backupDirReady) {
        const name = await window.autoBackup('매일');
        if (name) try { await window.dbSet(window.backupDailyKey(), bkToday()); } catch (e) { /* 없음 */ }
    }
    if (typeof window.renderHome === 'function') window.renderHome();
};

// [홈]의 [자동 백업 켜기]: 브라우저를 새로 열어 허락이 풀렸을 때 한 번 누른다
window.enableBackupFolderNow = async function() {
    if (!(await window.ensureBackupPermission(true))) return window.showAlert('폴더 쓰기를 허락하지 않아 자동 백업을 할 수 없습니다.\n[백업 폴더 지정]으로 폴더를 다시 골라도 됩니다.');
    let last = null; try { last = await window.dbGet(window.backupDailyKey()); } catch (e) { /* 없음 */ }
    await window.refreshBackupLatest();
    if (last !== bkToday()) {
        const name = await window.autoBackup('매일');
        if (name) try { await window.dbSet(window.backupDailyKey(), bkToday()); } catch (e) { /* 없음 */ }
    }
    if (typeof window.renderHome === 'function') window.renderHome();
};

// "오늘 09:30" / "어제 18:02" / "2026-11-28 17:40"
const fmtBackupAt = ms => {
    const d = new Date(ms), t = `${bkTwo(d.getHours())}:${bkTwo(d.getMinutes())}`;
    const day = x => `${x.getFullYear()}-${bkTwo(x.getMonth() + 1)}-${bkTwo(x.getDate())}`;
    return day(d) === day(new Date()) ? `오늘 ${t}` : day(d) === day(new Date(Date.now() - 86400000)) ? `어제 ${t}` : `${day(d)} ${t}`;
};

// [홈] 백업 카드에 붙는 폴더 상태 줄
window.backupFolderStatusHtml = function() {
    if (!window.supportsBackupFolder()) return `<div class="small text-muted mt-2"><i class="bi bi-info-circle"></i> 이 브라우저는 백업 폴더 지정을 지원하지 않아 [백업]이 다운로드 폴더로 저장됩니다(크롬·엣지는 지정 가능).</div>`;
    if (!window.backupDir) return `<div class="small mt-2 p-2 border rounded bg-light"><i class="bi bi-folder-plus text-primary"></i> <strong>백업 폴더를 지정하면 자동 백업</strong>을 합니다(서류 발행 직후, 매일 처음 열 때, 복구 직전).
        <button class="btn btn-sm btn-primary py-0 ms-1" onclick="pickBackupFolder()"><i class="bi bi-folder2-open"></i> 백업 폴더 지정</button>
        <div class="text-muted">예: 문서 폴더를 고르면 그 안에 '${window.BACKUP_FOLDER_NAME}' 폴더를 만들어 저장합니다.</div></div>`;
    const esc = t => (window.escHtml ? window.escHtml(String(t)) : String(t));
    const name = esc(window.backupFolderLabel());
    const noParent = !window.backupDirParent ? `<div class="text-muted">브라우저는 보안상 전체 경로를 알려 주지 않습니다.${window.backupDir.name === window.BACKUP_FOLDER_NAME ? ' [폴더 바꾸기]로 위 폴더(예: 문서)를 다시 고르면 그 이름도 함께 보입니다.' : ''}</div>` : '';
    const L = window.backupLatest;
    const latest = !L ? ''
        : !L.name ? `<div class="text-muted">이 폴더에 아직 백업 파일이 없습니다.</div>`
        : `<div class="text-muted">마지막 백업: ${esc(L.name)} (${esc(fmtBackupAt(L.at))}) · 이 폴더의 백업 파일 ${L.count}개</div>`;
    return window.backupDirReady
        ? `<div class="small mt-2 text-success"><i class="bi bi-folder-check"></i> 백업 폴더: <strong>${name}</strong> — 자동 백업 켜짐(서류 발행 직후 · 매일 처음 열 때 · 복구 직전)
            <button class="btn btn-sm btn-link py-0" onclick="pickBackupFolder()">폴더 바꾸기</button><button class="btn btn-sm btn-link text-secondary py-0" onclick="forgetBackupFolder()">해제</button>${latest}${noParent}</div>`
        : `<div class="small mt-2 text-danger"><i class="bi bi-folder-x"></i> 백업 폴더 <strong>${name}</strong>에 쓰려면 허락이 필요합니다(브라우저를 새로 열면 다시 묻습니다).
            <button class="btn btn-sm btn-danger py-0 ms-1" onclick="enableBackupFolderNow()"><i class="bi bi-unlock"></i> 자동 백업 켜기</button>
            <button class="btn btn-sm btn-link py-0" onclick="pickBackupFolder()">폴더 바꾸기</button></div>`;
};
