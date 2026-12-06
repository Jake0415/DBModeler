// 이미지 스캔 판정(T-P1-18b — D-019 · 인프라 03 §14 I-04) — 순수 함수만(파일 · docker 없음).
// 기본 모드: 예외 목록(infra/security/scan-exceptions.yaml) + ‘고칠 수 있는 고위험 0’. 실패 조건 —
//   ① 고칠 판이 있는 High · Critical 1건 이상 ② 예외 목록 밖 Critical ③ 만료된 예외 ④ 예외에 있지만 이미 고칠 판이 생긴 항목
//   (+ 예외 칸이 틀린 항목: 이유 없음 · fixState 밖 값 · 만료일 꼴 · 오늘 + 90일 초과)
// 엄격 모드(NEODB_SCAN_STRICT=1): 예외를 무시하고 High · Critical 0(원래 I-04).
// 스캔 결과가 없으면 ‘미실행’ — 통과가 아니다(종료 코드 2).

export const HIGH = ['High', 'Critical'];
// Grype 값의 허용 목록(D-023) — 대소문자까지 정확히. 이 밖의 값은 ‘모르는 값’ = 미실행
export const SEVERITIES = ['Unknown', 'Negligible', 'Low', 'Medium', 'High', 'Critical'];
export const GRYPE_FIX_STATES = ['fixed', 'not-fixed', 'wont-fix', 'unknown'];
const ARTIFACT_TYPE_RE = /^[a-z0-9][a-z0-9-]*$/;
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

const isStrAny = (v) => typeof v === 'string';
const fail = (problem) => ({ problem });

/** 보고서 출처(source)가 있으면 선언 대상과 같아야 한다(TP118B-09). syft SBOM → grype: target.userInput = 저장소, target.manifestDigest = 태그(SBOM version) */
function sourceProblem(source, image) {
  if (source === undefined) return null;
  if (!isObj(source)) return 'source가 객체가 아님';
  if (!isStr(source.type)) return 'source.type이 없음';
  const repo = imageRepo(image);
  const tag = image.slice(repo.length + 1).split('@')[0];
  const t = source.target;
  if (typeof t === 'string') return t === image || t === repo ? null : `source.target(${t})이 선언 대상(${image})과 다름`;
  if (!isObj(t)) return 'source.target이 문자열 · 객체가 아님';
  if (!isStr(t.userInput)) return 'source.target.userInput이 없음';
  if (t.userInput === image) return null;
  if (t.userInput !== repo) return `source.target.userInput(${t.userInput})이 선언 대상(${image})과 다름`;
  const ver = t.manifestDigest;
  if (ver !== undefined && !isStrAny(ver)) return 'source.target.manifestDigest가 문자열이 아님';
  if (isStr(ver) && !ver.startsWith('sha256:') && ver !== tag) return `source.target 판(${ver})이 선언 대상의 태그(${tag})와 다름`;
  return null;
}

/**
 * grype 보고서 하나의 스키마 검사 · 정규화(D-023 — 판정 · 예외 생성 · 메시지에 쓰는 모든 칸의 허용 목록).
 * 결과: { matches: [{ id, severity, fixState, fixVersions, name, version, type }] } | { problem }. 판정은 이 사본만 읽는다
 */
export function normalizeScanDoc(doc, image) {
  if (!isObj(doc)) return fail('보고서가 객체가 아님(matches 배열 없음)');
  if (!Array.isArray(doc.matches)) return fail('matches 배열이 없음');
  const sp = sourceProblem(doc.source, image);
  if (sp) return fail(sp);
  const matches = [];
  for (let i = 0; i < doc.matches.length; i++) {
    const m = doc.matches[i];
    const at = `matches[${i}]`;
    if (!isObj(m)) return fail(`${at}이 객체가 아님`);
    const v = m.vulnerability;
    const a = m.artifact;
    if (!isObj(v)) return fail(`${at}.vulnerability가 없음`);
    if (!isStr(v.id)) return fail(`${at}.vulnerability.id가 없음(문자열)`);
    if (!SEVERITIES.includes(v.severity)) return fail(`${at}.vulnerability.severity가 Grype 등급(${SEVERITIES.join(' · ')})이 아님`);
    if (!isObj(v.fix)) return fail(`${at}.vulnerability.fix가 없음(객체)`);
    if (!GRYPE_FIX_STATES.includes(v.fix.state)) return fail(`${at}.vulnerability.fix.state가 ${GRYPE_FIX_STATES.join(' · ')} 중 하나가 아님`);
    if (!Array.isArray(v.fix.versions) || !v.fix.versions.every(isStrAny)) return fail(`${at}.vulnerability.fix.versions가 문자열 목록이 아님`);
    if (!isObj(a)) return fail(`${at}.artifact가 없음`);
    if (!isStr(a.name)) return fail(`${at}.artifact.name이 없음(문자열)`);
    if (!isStrAny(a.version)) return fail(`${at}.artifact.version이 문자열이 아님`);
    if (!isStrAny(a.type) || !ARTIFACT_TYPE_RE.test(a.type)) return fail(`${at}.artifact.type이 패키지 종류 꼴(소문자 · 숫자 · -)이 아님`);
    matches.push({ id: v.id, severity: v.severity, fixState: v.fix.state, fixVersions: [...v.fix.versions], name: a.name, version: a.version, type: a.type });
  }
  return { matches };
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
 * 이미 읽은 결과 [{ image, doc }] + 선언한 대상(expected) → { ok: true, scans: [{ image, matches(정규화) }] } | { ok: false, reason }.
 * judgeScans · makeExceptions가 이것만 거쳐 정규화 사본을 읽는다
 */
export function normalizeScans(scans, expected) {
  const no = (reason) => ({ ok: false, reason });
  if (!Array.isArray(scans) || !scans.length) return no('스캔 결과가 없음(0개)');
  const tp = targetsProblem(expected, 'expected');
  if (tp) return no(tp);
  const out = [];
  for (const x of scans) {
    if (!isObj(x) || !isStr(x.image)) return no('스캔 결과에 이미지 이름이 없음');
    const n = normalizeScanDoc(x.doc, x.image);
    if (n.problem) return no(`스캔 결과(${x.image}): ${n.problem}`);
    out.push({ image: x.image, matches: n.matches });
  }
  const mp = matchProblem(expected, out.map((x) => x.image));
  return mp ? no(mp) : { ok: true, scans: out };
}

/**
 * 스캔 입력 검증 — images.json 꼴(manifest)과 결과 파일 읽기(readDoc(path) → JSON, 실패는 throw)를 받아
 * { ok: true, expected, scans: [{ image, doc }], normalized: [{ image, matches }] } 또는 { ok: false, reason }. 판정 · 예외 생성은 ok인 입력만 쓴다.
 *   ① 대상 선언(형식별 · 비어 있지 않음) ② scan.status = done(reason은 있으면 문자열) ③ scan.results 목록 · 항목마다 image · path
 *   ④ 대상 ↔ 결과 일대일 ⑤ 결과 파일 일대일(fileKey — CLI는 장치:inode) ⑥ 파일 읽기 ⑦ 보고서 스키마(normalizeScanDoc)
 */
export function validateScanInput({ manifest, readDoc, fileKey = (p) => p }) {
  const no = (reason) => ({ ok: false, reason });
  const t = declaredTargets(manifest);
  if (t.problem) return no(t.problem);
  const scan = manifest.scan;
  if (!isObj(scan)) return no('images.json의 scan이 객체가 아님');
  if (!isStrAny(scan.status)) return no('images.json의 scan.status가 문자열이 아님');
  if (scan.reason !== undefined && !isStrAny(scan.reason)) return no('images.json의 scan.reason이 문자열이 아님');
  if (scan.status !== 'done') return no(`images.json에 스캔 결과가 없습니다: ${scan.reason || '알 수 없음'}`);
  if (!Array.isArray(scan.results) || !scan.results.length) return no('스캔 결과 목록(scan.results)이 비어 있거나 목록이 아님');
  const badAt = scan.results.findIndex((r) => !isObj(r) || !isStr(r.image) || !isStr(r.path));
  if (badAt >= 0) return no(`스캔 결과 목록 ${badAt}번 항목에 image · path가 없음`);
  const mp = matchProblem(t.targets, scan.results.map((r) => r.image));
  if (mp) return no(mp);
  const byFile = new Map();
  for (const r of scan.results) {
    let k;
    try { k = String(fileKey(r.path)); } catch (e) { return no(`스캔 입력 실패: ${e.message}`); }
    byFile.set(k, [...(byFile.get(k) ?? []), r.image]);
  }
  const shared = [...byFile.values()].filter((v) => v.length > 1);
  if (shared.length) return no(`같은 결과 파일을 가리키는 대상: ${shared.map((v) => v.join(' · ')).join(', ')}`);
  const scans = [];
  for (const r of scan.results) {
    let doc;
    try { doc = readDoc(r.path); } catch (e) { return no(`스캔 입력 실패: ${e.message}`); }
    scans.push({ image: r.image, doc });
  }
  const n = normalizeScans(scans, t.targets);
  if (!n.ok) return no(n.reason);
  return { ok: true, expected: t.targets, scans, normalized: n.scans };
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
  const input = normalizeScans(scans, expected);
  if (!input.ok) return { verdict: 'not-run', mode, reason: input.reason, images: [], problems: [] };
  const problems = [];
  if (!strict) {
    for (const e of exceptions) problems.push(...checkException(e, today));
    for (const e of exceptions.filter((x) => isExpired(x, today))) problems.push(`만료된 예외: ${e.id} (${e.package}, ${e.image}) — 만료일 ${e.expires}`);
  }
  const images = [];
  for (const { image, matches } of input.scans) {
    const key = imageKey(image);
    const repo = imageRepo(image);
    const row = { image: key, ref: image, highOrCritical: 0, fixable: 0, excepted: 0, unexceptedCritical: 0, unexceptedHigh: 0, expired: 0, exceptionFixed: 0 };
    const lists = { fixable: [], unexceptedCritical: [], exceptionFixed: [] };
    // 정규화 사본만 읽는다(D-023): severity · fixState는 허용 목록 안, 나머지 칸은 문자열
    for (const m of matches) {
      const sev = m.severity;
      if (!HIGH.includes(sev)) continue;
      row.highOrCritical++;
      const fixed = m.fixState === 'fixed';
      if (strict) { if (fixed) row.fixable++; continue; }
      const label = `${m.id} (${m.name}${m.version ? ` ${m.version}` : ''}, ${sev})`;
      const e = exceptions.find((x) => x.id === m.id && x.package === m.name && x.type === m.type && x.image === repo);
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
  const input = normalizeScans(scans, expected ?? (Array.isArray(scans) ? scans.map((x) => x?.image) : null));
  if (!input.ok) throw new Error(`예외를 만들 스캔 입력이 틀림(미실행): ${input.reason}`);
  const exceptions = [];
  const skipped = [];
  const seen = new Set();
  for (const { image, matches } of input.scans) {
    const key = imageRepo(image);
    for (const m of matches) {
      if (!HIGH.includes(m.severity) || m.fixState === 'fixed') continue;
      const k = `${m.id}|${m.name}|${m.type}|${key}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (m.type !== 'deb') { skipped.push({ image: key, id: m.id, package: m.name, type: m.type, why: '기반 이미지(deb) 패키지가 아님 — 손으로 판단' }); continue; }
      exceptions.push({ id: m.id, package: m.name, type: 'deb', image: key, reason: BASE_REASON, fixState: m.fixState === 'wont-fix' ? 'wont-fix' : 'not-fixed', expires: addDays(today, days) });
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
