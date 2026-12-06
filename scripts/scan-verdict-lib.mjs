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

// ── 스캔 입력 검증(TP118B-01 · 03 · 06) — 판정 · 예외 생성 앞의 한 곳. 여기를 통과한 입력만 쓰고, 그 밖은 모두 ‘미실행’(종료 2) ──
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const dupsOf = (list) => { const n = new Map(); for (const x of list) n.set(x, (n.get(x) ?? 0) + 1); return [...n].filter(([, c]) => c > 1); };

/** 대상 목록 자체의 문제 — 목록 · 비어 있지 않음 · 이름 · 겹침 없음 */
function targetsProblem(list, format) {
  if (!Array.isArray(list)) return `대상 선언(${format})이 목록이 아님`;
  if (!list.length) return `대상 선언(${format})이 비어 있음`;
  const blank = list.filter((x) => !isStr(x)).length;
  if (blank) return `대상 선언(${format})에 이름이 없는 항목 ${blank}개`;
  const dup = dupsOf(list);
  if (dup.length) return `대상 선언(${format})이 겹침: ${dup.map(([r, n]) => `${r}(${n}번)`).join(', ')}`;
  return null;
}

/**
 * 선언한 대상 — 형식은 처음 있는 칸으로 정한다: refs(scan-images) → images[].ref(prod-images) → sbom[].image.
 * 결과: { format, targets }(비어 있지 않음 · 이름 · 겹침 없음) | { problem }
 */
export function declaredTargets(m) {
  if (!isObj(m)) return { problem: '이미지 목록(images.json)이 객체가 아님' };
  let format;
  let list;
  if ('refs' in m) { format = 'refs'; list = m.refs; }
  else if ('images' in m) { format = 'images[].ref'; list = Array.isArray(m.images) ? m.images.map((x) => x?.ref) : m.images; }
  else if ('sbom' in m) { format = 'sbom[].image'; list = Array.isArray(m.sbom) ? m.sbom.map((x) => x?.image) : m.sbom; }
  else return { problem: '대상 선언이 없음(refs · images[].ref · sbom[].image 중 하나가 있어야 함)' };
  const p = targetsProblem(list, format);
  return p ? { problem: p } : { format, targets: list };
}

/** grype 보고서 하나의 구조 문제 — 판정 · 예외 생성이 읽는 칸(vulnerability.id/severity/fix.state · artifact.name/type)이 모두 있어야 한다 */
export function scanDocProblem(doc) {
  if (!isObj(doc)) return '보고서가 객체가 아님(matches 배열 없음)';
  if (!Array.isArray(doc.matches)) return 'matches 배열이 없음';
  for (let i = 0; i < doc.matches.length; i++) {
    const m = doc.matches[i];
    const at = `matches[${i}]`;
    if (!isObj(m)) return `${at}이 객체가 아님`;
    const v = m.vulnerability;
    if (!isObj(v)) return `${at}.vulnerability가 없음`;
    if (!isStr(v.id)) return `${at}.vulnerability.id가 없음`;
    if (!isStr(v.severity)) return `${at}.vulnerability.severity가 없음`;
    if (v.fix != null && (!isObj(v.fix) || (v.fix.state != null && typeof v.fix.state !== 'string'))) return `${at}.vulnerability.fix 꼴이 틀림`;
    if (!isObj(m.artifact)) return `${at}.artifact가 없음`;
    if (!isStr(m.artifact.name)) return `${at}.artifact.name이 없음`;
    if (!isStr(m.artifact.type)) return `${at}.artifact.type이 없음`;
  }
  return null;
}

/** 대상 ↔ 결과 이름 대조 — 대상마다 결과가 정확히 하나, 선언 밖 결과 없음 */
function matchProblem(expected, images) {
  const count = new Map();
  for (const x of images) count.set(x, (count.get(x) ?? 0) + 1);
  const missing = expected.filter((ref) => !count.has(ref));
  if (missing.length) return `결과가 없는 대상: ${missing.join(', ')}`;
  const dup = [...count].filter(([, n]) => n > 1);
  if (dup.length) return `결과가 2개 이상인 대상: ${dup.map(([r, n]) => `${r}(${n}개)`).join(', ')}`;
  const extra = [...count.keys()].filter((ref) => !expected.includes(ref));
  if (extra.length) return `선언하지 않은 대상의 결과: ${extra.join(', ')}`;
  return null;
}

/**
 * 판정 입력 검사(이미 읽은 결과) — judgeScans · makeExceptions 안의 마지막 방어. scans 비어 있지 않음 · expected 대상 목록 · 보고서 구조 · 일대일.
 * 문제가 있으면 미실행 사유(문장), 없으면 null
 */
export function scanInputProblem(scans, expected) {
  if (!Array.isArray(scans) || !scans.length) return '스캔 결과가 없음(0개)';
  const tp = targetsProblem(expected, 'expected');
  if (tp) return tp;
  for (const x of scans) {
    if (!isObj(x) || !isStr(x.image)) return '스캔 결과에 이미지 이름이 없음';
    const d = scanDocProblem(x.doc);
    if (d) return `스캔 결과(${x.image}): ${d}`;
  }
  return matchProblem(expected, scans.map((x) => x.image));
}

/**
 * 스캔 입력 검증 — images.json 꼴(manifest)과 결과 파일 읽기(readDoc(path) → JSON, 실패는 throw)를 받아
 * { ok: true, expected, scans } 또는 { ok: false, reason }. 판정 · 예외 생성은 ok인 입력만 쓴다.
 *   ① 대상 선언(형식별 · 비어 있지 않음) ② scan.status = done ③ scan.results 목록 · 항목마다 image · path
 *   ④ 대상 ↔ 결과 일대일 ⑤ 결과 파일 일대일(fileKey로 같은 파일 판별) ⑥ 파일 읽기 ⑦ 보고서 구조(matches 원소 칸)
 */
export function validateScanInput({ manifest, readDoc, fileKey = (p) => p }) {
  const no = (reason) => ({ ok: false, reason });
  const t = declaredTargets(manifest);
  if (t.problem) return no(t.problem);
  const scan = manifest.scan;
  if (!isObj(scan) || scan.status !== 'done') return no(`images.json에 스캔 결과가 없습니다: ${(isObj(scan) && scan.reason) || '알 수 없음'}`);
  if (!Array.isArray(scan.results) || !scan.results.length) return no('스캔 결과 목록(scan.results)이 비어 있거나 목록이 아님');
  const badAt = scan.results.findIndex((r) => !isObj(r) || !isStr(r.image) || !isStr(r.path));
  if (badAt >= 0) return no(`스캔 결과 목록 ${badAt}번 항목에 image · path가 없음`);
  const mp = matchProblem(t.targets, scan.results.map((r) => r.image));
  if (mp) return no(mp);
  const byFile = new Map();
  for (const r of scan.results) {
    let k;
    try { k = fileKey(r.path); } catch (e) { return no(`스캔 입력 실패: ${e.message}`); }
    byFile.set(k, [...(byFile.get(k) ?? []), r.image]);
  }
  const shared = [...byFile.values()].filter((v) => v.length > 1);
  if (shared.length) return no(`같은 결과 파일을 가리키는 대상: ${shared.map((v) => v.join(' · ')).join(', ')}`);
  const scans = [];
  for (const r of scan.results) {
    let doc;
    try { doc = readDoc(r.path); } catch (e) { return no(`스캔 입력 실패: ${e.message}`); }
    const d = scanDocProblem(doc);
    if (d) return no(`스캔 결과(${r.image}): ${d}`);
    scans.push({ image: r.image, doc });
  }
  return { ok: true, expected: t.targets, scans };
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
 * 판정. scans: [{ image: 'neodb/api:태그', doc: grype JSON }] (없으면 미실행), expected: 선언한 대상 참조 목록(필수 — 없거나 비면 미실행, 대상마다 결과 하나), exceptions: 예외 항목 목록, strict, today: 'YYYY-MM-DD'.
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
export function makeExceptions(scans, { today, days = EXCEPTION_MAX_DAYS, expected } = {}) {
  const bad = scanInputProblem(scans, expected ?? (Array.isArray(scans) ? scans.map((x) => x?.image) : null));
  if (bad) throw new Error(`예외를 만들 스캔 입력이 틀림(미실행): ${bad}`);
  const exceptions = [];
  const skipped = [];
  const seen = new Set();
  for (const { image, doc } of scans) {
    const key = imageRepo(image);
    for (const m of doc.matches) {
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
