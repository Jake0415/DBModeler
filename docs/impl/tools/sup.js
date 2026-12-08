// 감독(supervisor) — 조정자가 멈추지 않게 하는 상시 감시. 2026-12-08 사용자 지시("자꾸 멈추는 것의 근본 방지책").
// 사용: node docs/impl/tools/sup.js [최대분=30]   ← 조정자는 턴을 끝낼 때 **항상 하나** 백그라운드로 띄워 둔다.
// 1분마다 Run의 작업자(worker-list)와 각 터미널 화면을 보고, 아래 중 하나라도 생기면 즉시 사건 목록을 출력하고 끝난다
// (백그라운드 끝남 = 조정자가 깨어남). 아무 일 없으면 최대분 뒤 상태 요약을 출력하고 끝난다(심장 박동).
//   E1 작업자 0명      — 돌고 있는 작업자가 하나도 없음 → 다음 작업 배정 · 병합 등 조정자 차례
//   E2 입력 대기       — 화면에 권한 확인 · 선택지 · 질문(예: "Do you want", "1. Yes", "(y/n)", "Allow") → 답하거나 deny
//   E3 멈춤(Claude)    — 화면이 STALL_MIN(기본 20)분 동안 그대로인데 끝 보고 없음
//   E4 리뷰어 끝남/멈춤 — Codex 작업자 화면이 REVIEW_IDLE_MIN(기본 6)분 그대로이고 입력 대기 상태(보고를 썼거나 멈춤)
//   E5 감시 오류       — orca 명령 자체가 3번 연속 실패
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const RUN = process.env.NEODB_RUN || 'run_aa83e9a41350';
const MAXMIN = Number(process.argv[2] || 30);
const STALL_MIN = Number(process.env.STALL_MIN || 20);
const REVIEW_IDLE_MIN = Number(process.env.REVIEW_IDLE_MIN || 6);
const env = { ...process.env, RTK_DISABLED: '1' };
const orca = (args) => execFileSync('orca', args, { env, encoding: 'utf8', shell: true, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] });
const INPUT_RE = /Do you want to|❯ 1\. Yes|1\. Yes, |\(y\/n\)|Allow (once|always)|Press Enter to|권한을 허용|승인하시겠|approve this|Waiting for approval/i;
const CODEX_IDLE_RE = /Ask Codex to do anything/;
const CODEX_BUSY_RE = /Working \(|esc to interrupt/;
const ALIVE = require('path').join(require('os').tmpdir(), 'neodb-sup.alive'); // Stop 훅(stop-guard.sh)이 이 파일의 시각으로 감독이 살아 있는지 본다
const seen = new Map(); // terminal → { hash, since }
let fails = 0;
const t0 = Date.now();
const now = () => new Date().toTimeString().slice(0, 5);

function workers() {
  const j = JSON.parse(orca(['orchestration', 'worker-list', '--run', RUN, '--json']));
  return (j.result.workers || []).filter((w) => w.liveness === 'live');
}
function screen(h) {
  try { return orca(['terminal', 'read', '--terminal', h, '--screen']); } catch { return ''; }
}
function tick() {
  try { fs.writeFileSync(ALIVE, String(Date.now())); } catch {}
  const ev = [];
  let ws;
  try { ws = workers(); fails = 0; } catch (e) { if (++fails >= 3) ev.push(`E5 감시 오류 — worker-list 3번 실패: ${String(e.message).slice(0, 160)}`); return { ev, ws: [] }; }
  if (ws.length === 0) ev.push('E1 작업자 0명 — 다음 작업 배정 · 병합 차례');
  for (const w of ws) {
    const wt = (w.workspace || '').split('/').pop();
    const s = screen(w.terminal);
    const body = s.split('\n').filter((l) => !/^(handle|status|source|cursor|oldest|latest|warning):/.test(l)).join('\n');
    const hash = crypto.createHash('sha1').update(body).digest('hex');
    const prev = seen.get(w.terminal);
    if (!prev || prev.hash !== hash) seen.set(w.terminal, { hash, since: Date.now() });
    const idleMin = (Date.now() - seen.get(w.terminal).since) / 60000;
    const codex = /codex/.test(w.agent || '');
    const tag = `${wt} ${codex ? '리뷰어' : '작업자'} ${w.terminal} task=${w.taskId} dispatch=${w.dispatchId}`;
    if (INPUT_RE.test(body)) ev.push(`E2 입력 대기 — ${tag}`);
    else if (codex && CODEX_IDLE_RE.test(body) && !CODEX_BUSY_RE.test(body) && idleMin >= REVIEW_IDLE_MIN) ev.push(`E4 리뷰어 끝남/멈춤(${idleMin.toFixed(0)}분 그대로) — ${tag} → node docs/impl/tools/rvx.js "$TEMP" <작업> 로 보고 확인`);
    else if (!codex && idleMin >= STALL_MIN) ev.push(`E3 멈춤(${idleMin.toFixed(0)}분 화면 그대로) — ${tag}`);
  }
  return { ev, ws };
}
(function loop() {
  const { ev, ws } = tick();
  const left = MAXMIN - (Date.now() - t0) / 60000;
  if (ev.length || left <= 0) {
    console.log(`[감독 ${now()}] ${ev.length ? '사건 ' + ev.length + '건' : '심장 박동(' + MAXMIN + '분 동안 사건 없음)'}`);
    ev.forEach((e) => console.log('- ' + e));
    console.log(`돌고 있는 작업자 ${ws.length}명: ${ws.map((w) => (w.workspace || '').split('/').pop() + (/codex/.test(w.agent || '') ? '(리뷰)' : '')).join(', ') || '없음'}`);
    console.log('→ 처리한 뒤 감독을 다시 띄운다: node docs/impl/tools/sup.js 30 (백그라운드)');
    return;
  }
  setTimeout(loop, 60000);
})();
