/* ==========================================================================
   파일닉네임: app-db.js
   기능설명: IndexedDB 비동기 영속화 레이어 및 백업/시스템 복구 트랜잭션 관리
   ========================================================================== */
'use strict';

const DB_NAME = 'BghAppDB';
const STORE_NAME = 'bgh_store';

// 1. 데이터베이스 초기 활성화
window.initDB = function() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = e => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        };
        req.onsuccess = e => resolve(e.target.result);
        req.onerror = e => reject(e.target.error);
    });
};

// 2. 비동기 트랜잭션 단위 입출력 제어
window.dbGet = async function(key) {
    const db = await window.initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
};

window.dbSet = async function(key, val) {
    const db = await window.initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).put(val, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
};

window.dbDelete = async function(key) {
    const db = await window.initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
};

// 💡 [2026-11-30] 튜토리얼과 실무 장부의 저장 칸 분리.
//    예전에는 한 칸(window.KEY)에 저장해서 [튜토리얼 체험하기]가 실무 장부를 가상 데이터로 덮어썼고,
//    튜토리얼을 끝내면 그 칸을 비웠다. 그래서 장부가 있는 사용자에게는 튜토리얼을 보여 줄 수 없었다.
//    · 실무 장부   : window.KEY (예전 그대로 — 기존 사용자 장부가 그 자리에 있다)
//    · 튜토리얼    : window.KEY + '_sandbox'
//    · 지금 어느 쪽: window.KEY + '_mode' = 'SANDBOX' 이면 튜토리얼, 없으면 실무
//    어느 칸에 쓸지는 '데이터 자체의 표시(SysSet.isSandbox)'로 정한다(slotKeyFor). 그래서 튜토리얼
//    데이터는 어떤 경로로 저장되든 실무 칸에 들어갈 수 없다 — 되돌리기·복구·초기화가 어떤 순서로
//    섞여도 실무 장부를 지키는 마지막 안전장치다.
window.sandboxKey = () => window.KEY + '_sandbox';
window.modeKey = () => window.KEY + '_mode';
window.slotKeyFor = sysSet => (sysSet && sysSet.isSandbox) ? window.sandboxKey() : window.KEY;
window.backupAtKey = () => window.KEY + '_lastBackup';   // 실무 장부의 마지막 [백업] 시각(홈 알림용)

// 💡 [2026-11-30] 작업 기록: 작업 이름·시각만 최근 50건(장부 사진은 없음 — 되돌리기는 이번 접속 안에서만).
//    홈 '최근 작업'과 작업 이력 창의 '이전 기록'에 쓴다. 장부와 따로 저장해 백업 파일·되돌리기에 섞이지 않는다.
//    튜토리얼 작업은 메모리에만 둔다(실무 기록을 어지럽히지 않게).
window.ACTIVITY_MAX = 50;
window.activityLog = [];          // 실무 장부 기록(저장됨)
window.sandboxActivity = [];      // 튜토리얼 기록(저장 안 함)
window.sessionStartAt = Date.now();
window.activityKey = () => window.KEY + '_activity';
// detail: 바뀐 요금 값 줄들(app-core.js describeFeeChanges). 없으면 남기지 않는다.
window.logActivity = function(text, detail) {
    const entry = { at: Date.now(), text: String(text || '').slice(0, 200) };
    if (Array.isArray(detail) && detail.length) entry.detail = detail.map(x => String(x).slice(0, 200));
    const sandbox = !!(window.SysSet && window.SysSet.isSandbox);
    const list = sandbox ? window.sandboxActivity : window.activityLog;
    list.push(entry);
    while (list.length > window.ACTIVITY_MAX) list.shift();
    if (!sandbox && !window.loadFailed) {
        try { window.dbSet(window.activityKey(), list.slice()).catch(() => {}); } catch (e) { /* 저장소 없음 */ }
    }
};

window.dbClear = async function() {
    const db = await window.initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
};

// 3. 어플리케이션 데이터 마이그레이션 및 파싱 로드
window.loadData = async function() {
    try {
        let raw = null;
        let migrated = false;
        // 튜토리얼 중이었으면 튜토리얼 칸을 연다. 튜토리얼 칸이 없으면(지워졌거나 고장) 실무로 돌아간다.
        if ((await window.dbGet(window.modeKey())) === 'SANDBOX') {
            raw = await window.dbGet(window.sandboxKey());
            if (!raw) await window.dbDelete(window.modeKey());
        }
        if (!raw) raw = await window.dbGet(window.KEY);
        if (!raw) {
            const localRaw = localStorage.getItem(window.KEY);
            if (localRaw) { raw = localRaw; migrated = true; } else return false;
        }

        const d = typeof raw === 'string' ? JSON.parse(raw) : raw;
        // 💡 [2026-11-30] 칸 분리 전 튜토리얼 중이던 사용자: 실무 칸에 튜토리얼 데이터가 들어 있다.
        //    튜토리얼 칸으로 옮기고 실무 칸은 비운다(원래 실무 장부는 튜토리얼에 들어갈 때 이미 지워졌다).
        if (d && d.SysSet && d.SysSet.isSandbox && (await window.dbGet(window.modeKey())) !== 'SANDBOX') {
            await window.dbSet(window.sandboxKey(), typeof raw === 'string' ? raw : JSON.stringify(raw));
            await window.dbSet(window.modeKey(), 'SANDBOX');
            await window.dbDelete(window.KEY);
            localStorage.removeItem(window.KEY);
            migrated = false;
        }
        if (window.applyLoadedData(d)) migrated = true;
        window.lastSaved = d.lastSaved || null;
        window.lastComputed = d.lastComputed || null;
        // ⚠ 부팅 중 setQTab → commitState가 window.lastComputed를 곧바로 덮어쓰므로,
        //   "불러온 시점의 지문"을 따로 붙잡아 둔다. 변경 감지는 이 값과 대조한다.
        window.loadedComputed = window.lastComputed;

        if (migrated) { await window.save(); localStorage.removeItem(window.KEY); }
        // [홈] 마지막 백업 알림(2026-11-30). 장부와 따로 둔다 — 장부(SysSet)에 넣으면 백업 파일·되돌리기에 섞인다.
        try { window.lastBackupAt = (await window.dbGet(window.backupAtKey())) || null; } catch (e) { window.lastBackupAt = null; }
        try { const a = await window.dbGet(window.activityKey()); window.activityLog = Array.isArray(a) ? a : []; } catch (e) { window.activityLog = []; }
        window.sessionStartAt = Date.now();
        return true;
    } catch(e) {
        console.error('영속 파일 데이터 직렬화 로딩 오류:', e);
        // 💡 [2026-11-30] '장부 없음'(false)과 구분한다. 부팅은 이때 아무것도 저장하지 않는다(app-core.js).
        return 'ERROR';
    }
};

// 💡 장부(C/M/F/E/SysSet)를 메모리에 올리는 유일한 경로. 부팅(loadData)과 백업 복구가 함께 쓴다.
//    ⚠ 두 경로가 각자 필드를 골라 복사하던 시절, 복구 쪽 목록에 전입 한도(transFreeAmt·
//      transCho3Amt)가 빠져 있어 복구하면 전입생이 연간 한도 전액을 다시 받았다(2026-09-23).
//      필드를 나열해 복사하지 말고 기존 속성을 전부 흡수(...x)한 뒤 형만 맞출 것.
//    반환값: 옛 형식을 바꿨으면 true(저장이 필요함).
window.applyLoadedData = function(d) {
    let migrated = false;
    // 💡 [2026-12-01] 발행 이력(app-issue.js). 장부와 같은 파일·같은 칸에 두되, 작업 기록(되돌리기) 대상은 아니다.
    window.issueLog = Array.isArray(d.issueLog) ? d.issueLog : [];
    if (typeof window.migrateIssueLog === 'function') window.migrateIssueLog();   // 예전 형식 발행 기록을 형식 2로(app-issue.js)
    window.C = d.C || {};
    window.M = d.M || {};
    window.SysSet = d.SysSet || {};

    if (window.SysSet.deductPriority) {
        let oldVal = Array.isArray(window.SysSet.deductPriority) ? window.SysSet.deductPriority.join(',') : window.SysSet.deductPriority;
        window.SysSet.cho3Priority = oldVal;
        window.SysSet.freePriority = oldVal;
        delete window.SysSet.deductPriority;
        migrated = true;
    } else {
        window.SysSet.cho3Priority = window.SysSet.cho3Priority || 'T,B';
        window.SysSet.freePriority = window.SysSet.freePriority || 'T,B';
    }
    window.SysSet.closedSess = window.SysSet.closedSess || {};
    // 💡 지원금 금액 설정(연도별 정책 변경 대응) 마이그레이션: 기존 저장분에 없으면 기본값으로 채운다.
    window.SysSet.cho3Annual = window.SysSet.cho3Annual ?? window.BUDGET.CHO3_ANNUAL;
    window.SysSet.cho3H1Cap = window.SysSet.cho3H1Cap ?? window.BUDGET.CHO3_H1_CAP;
    window.SysSet.freeAnnual = window.SysSet.freeAnnual ?? window.BUDGET.FREE_ANNUAL;
    window.SysSet.cho3Grades = (Array.isArray(window.SysSet.cho3Grades) && window.SysSet.cho3Grades.length) ? window.SysSet.cho3Grades : [3];

    window.F = (d.F || []).map(x => ({
        ...x, // 💡 핵심: 기존 DB에 기록된 모든 속성(현재/미래 변수)을 100% 무조건 흡수
        g: +(x.g||0), b: +(x.b||0), n: +(x.n||0),
        name: String(x.name||''), startQ: +(x.startQ||1),
        startSess: +(x.startSess||0), courses: x.courses || {}
    }));

    window.E = (d.E || []).map(x => ({
        ...x, // 💡 핵심: 기존 DB에 기록된 모든 속성을 100% 흡수 (transCho3Amt, cM 등 증발 원천 차단)
        q: +(x.q||1), g: +(x.g||0), b: +(x.b||0), n: +(x.n||0), name: String(x.name||''),
        course: String(x.course||''), oldQ: x.oldQ || null, oldCourse: x.oldCourse || null,
        cT: (x.cT != null) ? +x.cT : null, cB: (x.cB != null) ? +x.cB : null,
        rT: +(x.rT||0), rB: +(x.rB||0), mm: String(x.mm||''), tMemo: String(x.tMemo||''),
        bMemo: String(x.bMemo||''), refunds: x.refunds || [], adjusts: x.adjusts || [],
        auditLog: String(x.auditLog||'엔진자동'), overrideCho3: x.overrideCho3 || null,
        overrideFree: x.overrideFree || null, seq: x.seq || 0
    }));

    Object.keys(window.M).forEach(dept => {
        if (window.M[dept].cnt !== undefined) {
            const old = window.M[dept];
            window.M[dept] = {1:{...old}, 2:{...old}, 3:{...old}, 4:{...old}};
        }
    });
    return migrated;
};

window.save = async function() {
    // 💡 [2026-11-30] 부팅 때 장부를 읽지 못했으면 저장하지 않는다 — 지금 메모리는 빈 장부라, 저장하면
    //    읽지 못했을 뿐 남아 있는 실무 장부를 덮어쓴다. [복구]만 이 상태를 푼다.
    if (window.loadFailed) { window.markSaveState(false, '장부 불러오기 실패 — [복구]로 백업 파일을 불러와 주세요'); return; }
    try {
        const now = Date.now();
        // 💡 lastComputed: "사용자가 마지막으로 본 계산 결과"의 지문. 다음에 앱을 열 때
        //    이것과 대조해서, 엔진이 바뀌어 금액이 달라졌는지 알려준다(app-engine.js 참고).
        const raw = JSON.stringify({ C:window.C, M:window.M, F:window.F, E:window.E, SysSet:window.SysSet,
            lastComputed: window.lastComputed || null, lastSaved: now, issueLog: (window.issueLogForStore ? window.issueLogForStore() : window.issueLog) || [] });
        await window.dbSet(window.slotKeyFor(window.SysSet), raw);   // 튜토리얼 데이터는 튜토리얼 칸에만
        // ⚠️ 순서 주의: markSaveState(true)로 실패 플래그를 먼저 해제해야 한다.
        //    반대로 하면 updateStorageUsage가 saveFailed 가드에 걸려 그냥 빠져나가고,
        //    저장이 복구됐는데도 빨간 경고 문구가 화면에 그대로 남는다.
        window.markSaveState(true);
        window.updateStorageUsage(raw, now);
    } catch(e) {
        // ⚠️ 저장 실패를 console에만 남기면, 사용자는 '저장된 줄 알고' 작업을 계속하다가
        //    그날 입력한 데이터를 통째로 잃는다. 정산 시스템에서 가장 위험한 실패 모드이므로
        //    반드시 화면에 띄운다. (시크릿 모드, 디스크 용량 부족, 브라우저 저장소 정책 변경 등
        //    실제로 일어나는 상황이다.)
        console.error('브라우저 내부 DB 엔진 데이터 바인딩 실패:', e);
        window.markSaveState(false, e);
    }
};

// 4. 로컬 스토리지 점유율 및 디스크 캐시 시간 표시부
window.updateStorageUsage = function(rawString = '', timestamp = null) {
    const el = window.$('storageUsage'); if (!el) return;
    // 저장 실패 경고가 떠 있는 동안에는 정상 문구로 덮어쓰지 않는다(경고가 사라지면 안 됨).
    if (window.saveFailed) return;
    const timeToDisplay = timestamp || window.lastSaved;
    const timeStr = timeToDisplay ? new Date(timeToDisplay).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '기록 없음';
    const kb = ((rawString.length * 2) / 1024).toFixed(1);
    el.innerHTML = `💾 브라우저에 저장됨: ${timeStr}, <span class="text-success">${kb}KB</span>`;
};

// 4-1. 저장 성공/실패 상태 표시.
//      토스트는 몇 초 뒤 사라지므로 '저장에 실패했다'는 사실은 항상 화면에 떠 있는
//      저장 표시줄(#storageUsage)을 빨갛게 바꿔서 알린다. 토스트는 상태가 바뀌는
//      순간(정상→실패, 실패→정상)에만 한 번 띄운다 — 편집할 때마다 실패가 반복되는
//      상황에서 토스트가 매번 뜨면 사용자가 오히려 무시하게 되기 때문.
window.saveFailed = false;

window.markSaveState = function(ok, err) {
    const wasFailed = window.saveFailed;
    window.saveFailed = !ok;

    if (!ok) {
        const el = window.$('storageUsage');
        if (el) {
            el.innerHTML = '<span class="text-danger fw-bold">⚠️ 저장 실패 — 지금 즉시 [백업]을 눌러 PC에 파일로 보관하세요!</span>';
            el.title = err ? String((err && err.message) || err) : '';
        }
        if (!wasFailed && typeof window.showToast === 'function') {
            window.showToast('⚠️ 브라우저에 저장하지 못했습니다. 작업 내용이 사라질 수 있으니 지금 [백업] 버튼을 눌러 PC에 파일로 보관하세요.');
        }
    } else if (wasFailed && typeof window.showToast === 'function') {
        window.showToast('✅ 저장이 정상으로 돌아왔습니다.');
    }
};

// 5. 수동 외부 행정 감사 파일 백업/복구 시스템 트리거
window.sysBackup = async function() {
    // 튜토리얼 중의 [백업]은 가상 데이터다. 실무 백업으로 착각해 보관하지 않도록 먼저 묻는다.
    if (window.SysSet && window.SysSet.isSandbox
        && !(await window.showConfirm('지금은 튜토리얼(가상 데이터) 중입니다.\n이 백업 파일에는 실무 장부가 아니라 가상 데이터가 담깁니다. 그래도 받을까요?'))) return;
    // 💡 [2026-12-01] 백업 폴더를 정해 두었으면 그 폴더에 쓴다(app-backup.js). 못 쓰면 예전처럼 다운로드로 받는다.
    let savedTo = null;
    if (window.backupDir && typeof window.ensureBackupPermission === 'function' && await window.ensureBackupPermission(true)) {
        savedTo = await window.writeBackupToFolder();
    }
    if (!savedTo) {
        const payload = typeof window.backupPayload === 'function' ? window.backupPayload()
            : JSON.stringify({C:window.C, M:window.M, F:window.F, E:window.E, SysSet:window.SysSet, lastComputed: window.lastComputed || null, issueLog: (window.issueLogForStore ? window.issueLogForStore() : window.issueLog) || []});
        const blob = new Blob([payload], {type:'application/json'});
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `방과후정산_백업_${new Date().toISOString().slice(0,10)}.json`; a.click();
    } else if (typeof window.showToast === 'function') {
        window.showToast(`💾 백업 폴더(${window.backupDir.name})에 저장했습니다: ${savedTo}`);
    }
    if (typeof window.track === 'function') window.track('backup', { to: savedTo ? 'folder' : 'download' });
    // 이 시점의 파일이 최신이므로 종료 경고를 끈다. 이후 편집이 생기면 commitState가 다시 켠다.
    window.dirtySinceBackup = false;
    // [홈] 마지막 백업 알림용 시각(튜토리얼 백업은 기록하지 않는다). 저장 실패는 백업 자체와 무관하니 조용히 넘긴다.
    if (!(window.SysSet && window.SysSet.isSandbox)) {
        window.lastBackupAt = Date.now();
        try { window.dbSet(window.backupAtKey(), window.lastBackupAt).catch(() => {}); } catch (e) { /* 저장소 없음 */ }
        window.logActivity(savedTo ? `백업 폴더에 저장: ${savedTo}` : '백업 파일 받음');
    }
};

// 6. 페이지 이탈 감지 및 휘발방지 얼럿 가드
window.addEventListener('beforeunload', function (e) {
    // 마지막 백업 이후 바뀐 게 없고 저장도 정상이면 굳이 붙잡지 않는다(위 dirtySinceBackup 주석 참고).
    if (!window.dirtySinceBackup && !window.saveFailed) return;
    if (window.leavingForTour && !window.saveFailed) return;   // 시스템 둘러보기로 가는 중 — 장부는 저장돼 있다(app-welcome.js)
    if (window.SysSet && window.SysSet.isSandbox && !window.saveFailed) return;   // 튜토리얼 가상 데이터는 백업할 이유가 없다

    const msg = window.saveFailed
        ? "⚠️ 브라우저에 저장하지 못한 상태입니다. 지금 나가면 작업 내용이 사라집니다. [백업]으로 PC에 파일을 보관하세요."
        : "종료 전 우측 상단의 [백업]을 눌러 데이터를 PC에 보관하셨나요? (캐시 삭제 시 데이터 유실 위험)";
    e.preventDefault(); e.returnValue = msg; return msg;
});