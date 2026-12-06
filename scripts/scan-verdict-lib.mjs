// 이미지 스캔 판정(T-P1-18b — D-019 · 인프라 03 §14 I-04) — 순수 함수만(파일 · docker 없음).
// 기본 모드: 예외 목록(infra/security/scan-exceptions.yaml) + ‘고칠 수 있는 고위험 0’. 실패 조건 —
//   ① 고칠 판이 있는 High · Critical 1건 이상 ② 예외 목록 밖 Critical ③ 만료된 예외 ④ 예외에 있지만 이미 고칠 판이 생긴 항목
//   (+ 예외 칸이 틀린 항목: 이유 없음 · fixState 밖 값 · 만료일 꼴 · 오늘 + 90일 초과)
// 엄격 모드(NEODB_SCAN_STRICT=1): 예외를 무시하고 High · Critical 0(원래 I-04).
// 스캔 결과가 없으면 ‘미실행’ — 통과가 아니다(종료 코드 2).

export const HIGH = ['High', 'Critical'];
export const FIX_STATES = ['wont-fix', 'not-fixed'];
export const EXCEPTION_MAX_DAYS = 90;
export const BASE_REASON = '기반 이미지(Debian) 패키지 · 고칠 판 없음';
// image = 저장소 전체 이름(태그 · 다이제스트 제외, 예: neodb/api), type = grype artifact.type(예: deb) — TP118B-02
const FIELDS = ['id', 'package', 'type', 'image', 'reason', 'fixState', 'expires'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'neodb/api:0.1.0-b1' · 'reg/neodb/api@sha256:…' → 'api' (예외 파일의 image 칸) */
export function imageKey(ref) {
  const noDigest = String(ref).split('@')[0];
  const last = noDigest.split('/').at(-1);
  return last.split(':')[0];
}

/** 'reg:5000/neodb/api:1.0@sha256:…' → 'reg:5000/neodb/api' (예외 파일의 image 칸 — 저장소 전체 이름) */
export function imageRepo(ref) {
  const noDigest = String(ref).split('@')[0];
  const slash = noDigest.lastIndexOf('/');
  const colon = noDigest.lastIndexOf(':');
  return colon > slash ? noDigest.slice(0, colon) : noDigest;
}

/**
 * 판정 입력 검사(TP118B-01) — 결과마다 matches 배열 · 선언한 대상(expected)마다 결과가 정확히 하나. 문제가 있으면 미실행 사유(문장), 없으면 null
 */
export function scanInputProblem(scans, expected) {
  const bad = scans.filter((x) => !Array.isArray(x?.doc?.matches)).map((x) => x?.image ?? '(이름 없음)');
  if (bad.length) return `스캔 결과(${bad.join(', ')})에 matches 배열이 없음`;
  if (!expected) return null;
  const count = new Map();
  for (const x of scans) count.set(x.image, (count.get(x.image) ?? 0) + 1);
  const missing = expected.filter((ref) => !count.has(ref));
  if (missing.length) return `결과가 없는 대상: ${missing.join(', ')}`;
  const dup = [...count].filter(([, n]) => n > 1);
  if (dup.length) return `결과가 2개 이상인 대상: ${dup.map(([r, n]) => `${r}(${n}개)`).join(', ')}`;
  const extra = [...count.keys()].filter((ref) => !expected.includes(ref));
  if (extra.length) return `선언하지 않은 대상의 결과: ${extra.join(', ')}`;
  return null;
}

export function strictFromEnv(env = process.env) { return env.NEODB_SCAN_STRICT === '1'; }

export function scanExitCode(verdict) { return verdict === 'pass' ? 0 : verdict === 'fail' ? 1 : 2; }

const dayNum = (d) => Date.parse(`${d}T00:00:00Z`) / 86400000;
const addDays = (d, n) => new Date((dayNum(d) + n) * 86400000).toISOString().slice(0, 10);

/** 예외 항목 하나의 칸 검사 — 문제 문장 목록 */
function checkException(e, today) {
  const p = [];
  const name = `${e.id ?? '(id 없음)'}/${e.package ?? '?'}/${e.image ?? '?'}`;
  for (const f of FIELDS) if (!e[f] || !String(e[f]).trim()) p.push(`예외 ${name}: ${f} 칸이 비어 있습니다`);
  if (e.fixState && !FIX_STATES.includes(e.fixState)) p.push(`예외 ${name}: fixState는 ${FIX_STATES.join(' · ')} 중 하나여야 합니다(${e.fixState})`);
  if (e.expires && (!DATE_RE.test(e.expires) || Number.isNaN(dayNum(e.expires)))) p.push(`예외 ${name}: expires는 YYYY-MM-DD 꼴이어야 합니다(${e.expires})`);
  else if (e.expires && dayNum(e.expires) - dayNum(today) > EXCEPTION_MAX_DAYS) p.push(`예외 ${name}: 만료일 ${e.expires}이 오늘 + ${EXCEPTION_MAX_DAYS}일을 넘습니다`);
  return p;
}

const isExpired = (e, today) => DATE_RE.test(e.expires ?? '') && dayNum(e.expires) < dayNum(today);

/**
 * 판정. scans: [{ image: 'neodb/api:태그', doc: grype JSON }] (없으면 미실행), expected: 선언한 대상 참조 목록(있으면 대상마다 결과 하나), exceptions: 예외 항목 목록, strict, today: 'YYYY-MM-DD'.
 * 결과: { verdict: pass|fail|not-run, mode, reason?, images: [이미지별 수치], problems: [] }
 */
export function judgeScans({ scans, expected = null, exceptions = [], strict = false, today, reason = '스캔 결과 없음' }) {
  const mode = strict ? 'strict' : 'default';
  if (!scans || !scans.length) return { verdict: 'not-run', mode, reason, images: [], problems: [] };
  const inputProblem = scanInputProblem(scans, expected);
  if (inputProblem) return { verdict: 'not-run', mode, reason: inputProblem, images: [], problems: [] };
  const problems = [];
  if (!strict) {
    for (const e of exceptions) problems.push(...checkException(e, today));
    for (const e of exceptions.filter((x) => isExpired(x, today))) problems.push(`만료된 예외: ${e.id} (${e.package}, ${e.image}) — 만료일 ${e.expires}`);
  }
  const images = [];
  for (const { image, doc } of scans) {
    const key = imageKey(image);
    const repo = imageRepo(image);
    const row = { image: key, ref: image, highOrCritical: 0, fixable: 0, excepted: 0, unexceptedCritical: 0, unexceptedHigh: 0, expired: 0, exceptionFixed: 0 };
    const lists = { fixable: [], unexceptedCritical: [], exceptionFixed: [] };
    for (const m of doc.matches) {
      const sev = m.vulnerability?.severity;
      if (!HIGH.includes(sev)) continue;
      row.highOrCritical++;
      const fixed = m.vulnerability?.fix?.state === 'fixed';
      if (strict) { if (fixed) row.fixable++; continue; }
      const id = m.vulnerability?.id;
      const pkg = m.artifact?.name;
      const label = `${id} (${pkg} ${m.artifact?.version ?? ''}, ${sev})`.replace(' ,', ',');
      const e = exceptions.find((x) => x.id === id && x.package === pkg && x.type === m.artifact?.type && x.image === repo);
      if (fixed) { row.fixable++; lists.fixable.push(label); }
      if (e && fixed) { row.exceptionFixed++; lists.exceptionFixed.push(label); continue; }
      if (e && isExpired(e, today)) { row.expired++; continue; }
      if (e) { row.excepted++; continue; }
      if (fixed) continue;
      if (sev === 'Critical') { row.unexceptedCritical++; lists.unexceptedCritical.push(label); } else row.unexceptedHigh++;
    }
    if (strict) {
      if (row.highOrCritical) problems.push(`${key}: 엄격 모드 — 고위험 ${row.highOrCritical}건(High · Critical, 기준 0)`);
    } else {
      if (row.fixable) problems.push(`${key}: 고칠 판이 있는 고위험 ${row.fixable}건 — ${short(lists.fixable)}`);
      if (row.unexceptedCritical) problems.push(`${key}: 예외 목록 밖 Critical ${row.unexceptedCritical}건 — ${short(lists.unexceptedCritical)}`);
      if (row.exceptionFixed) problems.push(`${key}: 예외에 있지만 고칠 판이 생긴 항목 ${row.exceptionFixed}건 — 예외를 지우고 기반 이미지를 갱신합니다: ${short(lists.exceptionFixed)}`);
    }
    images.push(row);
  }
  return { verdict: problems.length ? 'fail' : 'pass', mode, images, problems };
}

const short = (list, n = 5) => (list.length > n ? `${list.slice(0, n).join(', ')} 외 ${list.length - n}건` : list.join(', '));

/** 스캔 결과에서 예외 후보 만들기 — 고칠 판 없는(fixed가 아닌) 기반 이미지(deb) High · Critical만, (id, 패키지, 종류, 저장소) 중복 없이 */
export function makeExceptions(scans, { today, days = EXCEPTION_MAX_DAYS } = {}) {
  const exceptions = [];
  const skipped = [];
  const seen = new Set();
  for (const { image, doc } of scans ?? []) {
    const key = imageRepo(image);
    for (const m of doc?.matches ?? []) {
      const v = m.vulnerability ?? {};
      if (!HIGH.includes(v.severity) || v.fix?.state === 'fixed') continue;
      const k = `${v.id}|${m.artifact?.name}|${m.artifact?.type}|${key}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (m.artifact?.type !== 'deb') { skipped.push({ image: key, id: v.id, package: m.artifact?.name, type: m.artifact?.type, why: '기반 이미지(deb) 패키지가 아님 — 손으로 판단' }); continue; }
      exceptions.push({ id: v.id, package: m.artifact.name, type: 'deb', image: key, reason: BASE_REASON, fixState: v.fix?.state === 'wont-fix' ? 'wont-fix' : 'not-fixed', expires: addDays(today, days) });
    }
  }
  return { exceptions, skipped };
}

// ── 예외 파일(YAML의 좁은 부분집합: 주석 · `version: n` · `exceptions:` 아래 `- 키: 값` 목록) ──
const quote = (v) => JSON.stringify(String(v));
const unquote = (raw, line) => {
  const s = raw.trim();
  if (s.startsWith('"')) { try { return JSON.parse(s); } catch { throw new Error(`예외 파일 줄 ${line}: 따옴표 값을 읽지 못했습니다`); } }
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  return s.replace(/\s+#.*$/, '');
};

export function serializeExceptions(list, { header = '' } = {}) {
  const head = header ? `${header.split('\n').map((l) => `# ${l}`.trimEnd()).join('\n')}\n` : '';
  if (!list.length) return `${head}version: 1\nexceptions: []\n`;
  const body = list.map((e) => FIELDS.map((f, i) => `${i ? '    ' : '  - '}${f}: ${quote(e[f] ?? '')}`).join('\n')).join('\n');
  return `${head}version: 1\nexceptions:\n${body}\n`;
}

export function parseExceptions(text) {
  const out = [];
  let inList = false;
  let cur = null;
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  lines.forEach((raw, i) => {
    const n = i + 1;
    if (!raw.trim() || raw.trim().startsWith('#')) return;
    let m;
    if ((m = /^([A-Za-z]+):\s*(.*)$/.exec(raw))) {
      if (m[1] === 'exceptions') { inList = true; if (m[2].trim() && m[2].trim() !== '[]') throw new Error(`예외 파일 줄 ${n}: exceptions 값은 목록이어야 합니다`); }
      else inList = false;
      return;
    }
    if (inList && (m = /^\s*-\s+([A-Za-z]+):\s*(.*)$/.exec(raw))) { cur = { [m[1]]: unquote(m[2], n) }; out.push(cur); return; }
    if (inList && cur && (m = /^\s{4,}([A-Za-z]+):\s*(.*)$/.exec(raw))) { cur[m[1]] = unquote(m[2], n); return; }
    throw new Error(`예외 파일 줄 ${n}: 읽을 수 없는 줄입니다 — ${raw.trim()}`);
  });
  return out;
}
