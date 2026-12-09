// 감독(supervisor) — 조정자가 멈추지 않게 하는 상시 감시. 2026-12-08 사용자 지시("자꾸 멈추는 것의 근본 방지책").
// 사용: node docs/impl/tools/sup.js [최대분=30]   ← 조정자는 턴을 끝낼 때 **항상 하나** 백그라운드로 띄워 둔다.
// 1분마다 Run의 작업자(worker-list)와 각 터미널 화면을 보고, 아래 중 하나라도 생기면 즉시 사건 목록을 출력하고 끝난다
// (백그라운드 끝남 = 조정자가 깨어남). 아무 일 없으면 최대분 뒤 상태 요약을 출력하고 끝난다(심장 박동).
//   E1 작업자 0명      — 돌고 있는 작업자가 하나도 없음 → 다음 작업 배정 · 병합 등 조정자 차례 (관문 실행 중 작업자를 일부러 0명으로 둘 때 E1_OFF=1)
//   E2 입력 대기       — 화면에 권한 확인 · 선택지 · 질문(예: "Do you want", "1. Yes", "(y/n)", "Allow") → 답하거나 deny
//   E3 멈춤(Claude)    — 화면이 STALL_MIN(기본 20)분 동안 그대로인데 끝 보고 없음
//   E4 리뷰어 끝남/멈춤 — Codex 작업자 화면이 REVIEW_IDLE_MIN(기본 6)분 그대로이고 입력 대기 상태(보고를 썼거나 멈춤)
//   E5 감시 오류       — orca 명령 자체가 3번 연속 실패
//   E6 작업자 부족     — 작업 중인 worktree가 MIN_WORKERS(기본 4 — 속도 규칙 4) 미만인 채 SHORT_MIN(기본 15)분. 30분에 한 번만. 일부러 줄였으면 MIN_WORKERS=0
//   E7 한도 · 인증     — 화면 끝에 사용량 한도 · 로그인 만료 · 폴더 신뢰 확인이 떠 있음(작업자가 스스로 못 넘어감)
// Run ID: 환경 변수 NEODB_RUN → docs/impl/tools/RUN 파일 → 기본값 순서. Run을 새로 만들면 RUN 파일 한 줄만 바꾼다.
// 시작할 때 $TEMP/neodb-coordinator.json(조정자 터미널)을 쓰고 $TEMP/neodb-sup.unguarded(Stop 훅이 남긴 ‘무방비’ 표시)를 지운다 — 외부 감시(ext-watch.js)가 읽는다.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const RUN = process.env.NEODB_RUN || (() => { try { const r = fs.readFileSync(path.join(__dirname, 'RUN'), 'utf8').trim(); return /^run_[0-9a-z]+$/.test(r) ? r : ''; } catch { return ''; } })() || 'run_aa83e9a41350';
const MAXMIN = Number(process.argv[2] || 30);
const STALL_MIN = Number(process.env.STALL_MIN || 20);
const REVIEW_IDLE_MIN = Number(process.env.REVIEW_IDLE_MIN || 6);
const MIN_WORKERS = process.env.MIN_WORKERS === undefined ? 4 : Number(process.env.MIN_WORKERS) || 0; // MIN_WORKERS=0 이면 E6 끔
const SHORT_MIN = Number(process.env.SHORT_MIN || 15);
const env = { ...process.env, RTK_DISABLED: '1' };
const orca = (args) => execFileSync('orca', args, { env, encoding: 'utf8', shell: true, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] });
const INPUT_RE = /Do you want to|❯ 1\. Yes|1\. Yes, |\(y\/n\)|\[y\/N\]|Allow (once|always)|Press Enter to|권한을 허용|승인하시겠|approve this|Waiting for approval/i;
// 화면 끝 25줄에서만 찾는다(코드 · 시험 출력에 같은 낱말이 나오는 오탐을 줄임)
const LIMIT_RE = /usage limit reached|hit your (session |weekly |usage )?limit|limit will reset|Please run \/login|OAuth token (has )?expired|Invalid API key|Do you trust the files|Yes, I trust this folder|Yes, proceed/i;
const CODEX_IDLE_RE = /Ask Codex to do anything/;
const CODEX_BUSY_RE = /Working \(|esc to interrupt/;
const T = os.tmpdir();
const ALIVE = path.join(T, 'neodb-sup.alive'); // Stop 훅(stop-guard.sh)이 이 파일의 시각으로 감독이 살아 있는지 본다
const E6_MARK = path.join(T, 'neodb-sup.e6'); // E6을 마지막으로 낸 시각 — 감독을 다시 띄워도 30분에 한 번만
if (process.env.ORCA_TERMINAL_HANDLE) try { fs.writeFileSync(path.join(T, 'neodb-coordinator.json'), JSON.stringify({ terminal: process.env.ORCA_TERMINAL_HANDLE || '', run: RUN, at: Date.now() })); } catch {}
try { fs.unlinkSync(path.join(T, 'neodb-sup.unguarded')); } catch {}
let shortSince = 0;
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
  if (ws.length === 0 && process.env.E1_OFF !== '1') ev.push('E1 작업자 0명 — 다음 작업 배정 · 병합 차례');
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
    const tail = body.split('\n').filter((l) => l.trim()).slice(-25).join('\n');
    // 화면 끝에 'esc to interrupt'가 있으면 지금 일하는 중 — 위에 남은 옛 한도 문구로 E7을 내지 않는다(2026-12-09)
    const busyNow = /esc to interrupt/i.test(tail.split(/\r?\n/).slice(-4).join(' '));
    if (!busyNow && LIMIT_RE.test(tail)) ev.push(`E7 한도 · 인증 — ${tag} : ${(tail.match(LIMIT_RE) || [''])[0]}`);
    else if (INPUT_RE.test(body)) ev.push(`E2 입력 대기 — ${tag}`);
    else if (codex && CODEX_IDLE_RE.test(body) && !CODEX_BUSY_RE.test(body) && idleMin >= REVIEW_IDLE_MIN) ev.push(`E4 리뷰어 끝남/멈춤(${idleMin.toFixed(0)}분 그대로) — ${tag} → node docs/impl/tools/rvx.js "$TEMP" <작업> 로 보고 확인`);
    else if (!codex && idleMin >= STALL_MIN) ev.push(`E3 멈춤(${idleMin.toFixed(0)}분 화면 그대로) — ${tag}`);
  }
  const busy = new Set(ws.map((w) => w.workspace)).size;
  if (MIN_WORKERS && busy > 0 && busy < MIN_WORKERS) {
    if (!shortSince) shortSince = Date.now();
    let last = 0; try { last = Number(fs.readFileSync(E6_MARK, 'utf8')) || 0; } catch {}
    if ((Date.now() - shortSince) / 60000 >= SHORT_MIN && Date.now() - last > 30 * 60000) {
      ev.push(`E6 작업자 부족 — 작업 중인 worktree ${busy}개가 ${SHORT_MIN}분째(기준 ${MIN_WORKERS} — 속도 규칙 4). 파일이 겹치지 않는 다음 작업을 더 배정한다. 일부러 줄였으면 MIN_WORKERS=0 으로 띄운다`);
      try { fs.writeFileSync(E6_MARK, String(Date.now())); } catch {}
    }
  } else shortSince = 0;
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
