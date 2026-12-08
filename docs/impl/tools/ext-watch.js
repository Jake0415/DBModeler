// 외부 감시 — 조정자 **밖**에서 도는 마지막 안전망. 2026-12-08 사용자 지시(멈춤 개선 1).
// 감독(sup.js) · Stop 훅은 조정자 세션 안에서만 돈다 → 조정자 세션 자체가 멈추면(사용량 한도 · 감독 없이 턴 끝남 · 오류) 깨울 것이 없다.
// 이 스크립트는 Windows 작업 스케줄러(NeoDB-ExtWatch, 10분마다)가 한 번씩 실행한다. 한 번 보고 끝난다.
//   1) $TEMP/neodb-sup.off 가 있으면 끝(일을 마쳐 감시를 끈 상태)
//   2) 감독 생존 파일($TEMP/neodb-sup.alive)이 ALIVE_MIN(5)분 안이면 끝(정상)
//   3) 조정자 터미널(neodb-coordinator.json → 없으면 main 체크아웃의 가장 최근 터미널)이 IDLE_MIN(10)분 안에 출력했으면 끝(일하는 중)
//      Stop 훅이 ‘무방비’ 표시(neodb-sup.unguarded)를 남겼으면 2분만 본다
//   4) 화면 끝이 선택지 · 권한 확인이거나 claude가 꺼져 셸 프롬프트면 → 글을 보내지 않고 기록 + 알림 창(사람이 봐야 함)
//   5) 그 밖이면(유휴 · 사용량 한도 안내 등) 조정자 터미널에 ‘계속 진행 + 감독 다시 띄우기’를 보낸다. RESEND_MIN(30)분에 한 번만
//      → 사용량 한도 중에는 30분마다 다시 시도되므로 한도가 풀리면 저절로 이어 간다
// 기록: $TEMP/neodb-extwatch.log   시험: EXT_WATCH_DRY=1 node docs/impl/tools/ext-watch.js (보내지 않고 판단만 출력)
// 등록 · 해제: docs/impl/02-orca-runbook.md §7-3
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const T = os.tmpdir();
const DRY = process.env.EXT_WATCH_DRY === '1';
const ALIVE_MIN = Number(process.env.ALIVE_MIN || 5);
const IDLE_MIN = Number(process.env.IDLE_MIN || 10);
const RESEND_MIN = Number(process.env.RESEND_MIN || 30);
const MAIN = 'd:/project/dbmodeler';
const LOG = path.join(T, 'neodb-extwatch.log');
const STATE = path.join(T, 'neodb-extwatch.state');
const env = { ...process.env, RTK_DISABLED: '1' };
const orca = (args) => execFileSync('orca', args, { env, encoding: 'utf8', shell: true, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] });
const ageMin = (f) => { try { return (Date.now() - fs.statSync(f).mtimeMs) / 60000; } catch { return Infinity; } };
const stamp = () => new Date().toLocaleString('sv-SE').slice(0, 16);
function log(msg, always) {
  if (DRY) console.log(msg);
  else try { fs.writeFileSync(path.join(T, 'neodb-extwatch.last'), `[${stamp()}] ${msg}\n`); } catch {} // 마지막 실행 한 줄(스케줄러가 도는지 확인용)
  if (DRY && !always) return;
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 200000) fs.renameSync(LOG, LOG + '.1');
    fs.appendFileSync(LOG, `[${stamp()}] ${msg}\n`);
  } catch {}
}
function done(msg, quiet) {
  if (quiet && !DRY) { try { fs.writeFileSync(path.join(T, 'neodb-extwatch.last'), `[${stamp()}] ${msg}\n`); } catch {} } else log(msg);
  process.exit(0);
}
function state() { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return {}; } }
function popup(text) {
  if (DRY) return;
  try { spawn('msg.exe', [process.env.USERNAME || '*', '/time:0', text], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch {}
}
const DIALOG_RE = /Do you want to|❯ 1\. |^\s*1\. Yes|\(y\/n\)|\[y\/N\]|Allow (once|always)|Press Enter to|Do you trust the files|Please run \/login|OAuth token (has )?expired|Invalid API key/im;
const SHELL_RE = /^[A-Za-z]:\\[^>\n]*>\s*$|^PS [A-Za-z]:\\[^>\n]*>\s*$|^\S*\$\s*$/;

if (fs.existsSync(path.join(T, 'neodb-sup.off'))) done('감시 꺼짐(neodb-sup.off)', true);
const supAge = ageMin(path.join(T, 'neodb-sup.alive'));
if (supAge < ALIVE_MIN) done(`정상 — 감독 생존 ${supAge.toFixed(0)}분 전`, true);

let terms;
try {
  const j = JSON.parse(orca(['terminal', 'list', '--json']));
  terms = j.result.terminals || j.result || [];
} catch (e) {
  const st = state();
  if (!st.orcaDownAt || Date.now() - st.orcaDownAt > RESEND_MIN * 60000) {
    try { fs.writeFileSync(STATE, JSON.stringify({ ...st, orcaDownAt: Date.now() })); } catch {}
    log(`Orca에 닿지 않음(앱이 꺼졌거나 재시작됨) — 감독도 ${supAge === Infinity ? '기록 없음' : supAge.toFixed(0) + '분째 없음'}: ${String(e.message).slice(0, 120)}`, true);
    popup('NeoDB 외부 감시: Orca에 닿지 않습니다. Orca와 조정자 세션을 확인하세요.');
  }
  process.exit(0);
}
let coord = null;
try {
  const c = JSON.parse(fs.readFileSync(path.join(T, 'neodb-coordinator.json'), 'utf8'));
  coord = terms.find((t) => t.handle === c.terminal) || null;
} catch {}
if (!coord) {
  coord = terms.filter((t) => String(t.worktreePath || '').toLowerCase().replace(/\\/g, '/').replace(/\/$/, '') === MAIN && t.connected !== false)
    .sort((a, b) => (b.lastOutputAt || 0) - (a.lastOutputAt || 0))[0] || null;
}
const st = state();
const recently = (k) => st[k] && Date.now() - st[k] < RESEND_MIN * 60000;
const save = (k) => { if (!DRY) try { fs.writeFileSync(STATE, JSON.stringify({ ...st, [k]: Date.now() })); } catch {} };
const supTxt = supAge === Infinity ? '기록 없음' : `${supAge.toFixed(0)}분째 없음`;
if (!coord) {
  if (recently('noCoordAt')) process.exit(0);
  save('noCoordAt');
  log(`조정자 터미널을 찾지 못함(main 체크아웃에 터미널 없음) — 감독 ${supTxt}`, true);
  popup('NeoDB 외부 감시: 조정자 터미널이 없습니다. Orca에서 조정자를 다시 시작하세요.');
  process.exit(0);
}
const idle = coord.lastOutputAt ? (Date.now() - coord.lastOutputAt) / 60000 : Infinity;
const unguarded = fs.existsSync(path.join(T, 'neodb-sup.unguarded'));
const need = unguarded ? 2 : IDLE_MIN;
if (idle < need) done(`조정자 일하는 중 — 마지막 출력 ${idle.toFixed(0)}분 전(기준 ${need}분), 감독 ${supTxt}`, true);
if (recently('sentAt')) done(`이미 ${RESEND_MIN}분 안에 깨웠음 — 기다림`, true);

let scr = '';
try { scr = orca(['terminal', 'read', '--terminal', coord.handle, '--screen']); } catch {}
const lines = scr.split('\n').filter((l) => l.trim() && !/^(handle|status|source|cursor|oldest|latest|warning):/.test(l));
const tail = lines.slice(-25).join('\n');
const lastLine = (lines[lines.length - 1] || '').trim();
const head = `조정자 ${coord.handle} 유휴 ${idle === Infinity ? '?' : idle.toFixed(0)}분 · 감독 ${supTxt}${unguarded ? ' · 무방비 표시' : ''}`;
if (DIALOG_RE.test(tail) || SHELL_RE.test(lastLine)) {
  const why = SHELL_RE.test(lastLine) ? 'claude가 꺼져 셸 프롬프트 상태' : '선택지 · 권한 확인 · 로그인 대기';
  if (recently('humanAt')) process.exit(0);
  save('humanAt');
  log(`${head} → 보내지 않음(${why}). 사람이 확인해야 함`, true);
  popup(`NeoDB 외부 감시: 조정자가 멈췄습니다 (${why}). Orca에서 조정자 터미널을 확인하세요.`);
  process.exit(0);
}
// 셸 특수 문자(& | < > " %) 없이 한 줄로 — 혹시 셸에 들어가도 실행될 것이 없게
const text = `[외부 감시 ${stamp().slice(11)}] 감독 sup.js가 ${supAge === Infinity ? '돌지 않고' : supAge.toFixed(0) + '분째 돌지 않고'} 조정자 터미널이 ${idle === Infinity ? '오래' : idle.toFixed(0) + '분째'} 조용합니다. docs/impl/progress.md의 이어서 할 일을 필요한 줄만 읽고 다음 단계부터 계속 진행하세요. 먼저 감독을 백그라운드로 띄우세요: node docs/impl/tools/sup.js 30`;
if (DRY) done(`${head} → [시험] 보낼 글: ${text}`);
try {
  orca(['terminal', 'send', '--terminal', coord.handle, '--text', JSON.stringify(text), '--enter']);
  save('sentAt');
  log(`${head} → 깨움 글 보냄`, true);
} catch (e) {
  log(`${head} → 보내기 실패: ${String(e.message).slice(0, 160)}`, true);
}
