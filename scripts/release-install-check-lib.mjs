// 망 분리 설치 확인(scripts/release-install-check.mjs)의 판정 — 전후 비교 · 비밀 파일 소유(TP115A-08).
// 수집 명령의 종료 코드와 결과 완전성까지 보고, 실패 · 불완전 결과 두 개를 ‘같음’으로 판정하지 않는다.

/** 비밀 폴더의 파일 17개(= 설치가 만드는 파일: writeSecrets 15 + TLS 사본 2 — compose.prod.yml secrets 15개를 모두 포함, 시험이 대조) — 이름별 기대 소유 UID(읽는 컨테이너). 03 §17.3 · prod-run-lib writeSecrets(--chown)
 *  *-super · *-scram · 저장소 복호화 키(backup-cipher — postgres archive-push · backup 컨테이너) = 999(postgres) · *-owner · *-app · 앱 비밀 3개(collab-rpc · erd-render · dict-row-sig) = 1000(api · erd-collab · job-worker) ·
 *  TLS 사본 = 101(nginx) · ro · backup 평문 = 0(읽는 컨테이너 없음 — pgBackRest는 소켓 peer(postgres)로 접속해 neodb_backup 비밀번호를 쓰지 않는다, T-P6-703) */
export const SECRET_UIDS = Object.freeze({
  'neodb-secret-collab-rpc': 1000,
  'neodb-secret-erd-render': 1000,
  'neodb-secret-dict-row-sig': 1000,
  'neodb-secret-db-super': 999,
  'neodb-secret-db-owner': 1000,
  'neodb-secret-db-app': 1000,
  'neodb-secret-db-ro': 0,
  'neodb-secret-db-backup': 0,
  'neodb-secret-db-owner-scram': 999,
  'neodb-secret-db-app-scram': 999,
  'neodb-secret-db-ro-scram': 999,
  'neodb-secret-db-backup-scram': 999,
  // F-1834 운영 쓰기 역할(neodb_ops_worker) — 평문 = job-worker, 검증값 = postgres 초기화
  'neodb-secret-db-ops-worker': 1000,
  'neodb-secret-db-ops-worker-scram': 999,
  'neodb-secret-backup-cipher': 999,
  'neodb-tls-cert': 101,
  'neodb-tls-key': 101,
});

const q = (p) => `'${String(p).replace(/'/g, `'\\''`)}'`;

/** compose.prod.yml 맨 위 구역(services · secrets …)의 2칸 들여쓴 항목 줄들 — { name, lines } 순서대로(주석 줄 제외) */
function composeSection(text, section) {
  const out = [];
  let inSec = false;
  let cur = null;
  for (const l of String(text).replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*#/.test(l) || l.trim() === '') continue;
    if (/^\S/.test(l)) { inSec = l.trim() === `${section}:`; cur = null; continue; }
    if (!inSec) continue;
    const m = /^ {2}([A-Za-z0-9._-]+):\s*$/.exec(l);
    if (m) { cur = { name: m[1], lines: [] }; out.push(cur); continue; }
    if (cur) cur.lines.push(l);
  }
  return out;
}

/** compose secrets 이름 목록(설치가 만드는 비밀 파일 이름과 같다 — file: ${NEODB_SECRETS_DIR}/<이름>) */
export const composeSecrets = (text) => composeSection(text, 'secrets').map((s) => s.name);

/**
 * compose 서비스 — { name, image(태그 뺀 저장소 이름), count(deploy.replicas · scale, 없으면 1), oneshot(restart "no" — 끝나고 종료 0) }.
 * neodb.sh expected_services와 같은 규칙(서비스 목록 · deploy.replicas)을 설정 원문에서 읽는다. profiles가 있는 서비스는 기본 기동에 없으므로 뺀다
 */
export function composeServices(text) {
  return composeSection(text, 'services').flatMap(({ name, lines }) => {
    if (lines.some((l) => /^ {4}profiles:/.test(l))) return [];
    const image = (/^ {4}image:\s*"?([^:"\s]+)/.exec(lines.find((l) => /^ {4}image:/.test(l)) ?? '') ?? [])[1] ?? null;
    let count = 1;
    let inDeploy = false;
    for (const l of lines) {
      if (/^ {4}\S/.test(l)) inDeploy = /^ {4}deploy:/.test(l);
      const sc = /^ {4}scale:\s*"?(\d+)/.exec(l);
      if (sc) count = Number(sc[1]);
      const rp = inDeploy && /^ {6}replicas:\s*"?(\d+)/.exec(l);
      if (rp) count = Number(rp[1]);
    }
    const oneshot = lines.some((l) => /^ {4}restart:\s*["']?no["']?\s*$/.test(l));
    return [{ name, image, count, oneshot }];
  });
}

/**
 * 망 분리 설치 확인의 기대값 — 이미지 = 묶음 목록(BUNDLE_IMAGES) 이름(정렬), 컨테이너 = compose 서비스 기대 개수의 합, 서비스 목록.
 * compose가 쓰는 이미지가 묶음에 없거나 묶음 이미지를 compose가 쓰지 않으면 던진다(기대값을 지어내지 않는다)
 */
export function installExpect(composeText, bundleImages) {
  const services = composeServices(composeText);
  const images = [...new Set(bundleImages.map((b) => b.name))].sort();
  const used = [...new Set(services.map((s) => s.image))].sort();
  const notBundled = used.filter((i) => !images.includes(i));
  const unused = images.filter((i) => !used.includes(i));
  if (!services.length || notBundled.length || unused.length || services.some((s) => !s.image)) {
    throw new Error(`compose · 묶음 이미지가 맞지 않습니다 — 묶음에 없음 [${notBundled.join(', ')}] · compose가 안 씀 [${unused.join(', ')}]`);
  }
  return { images, containers: services.reduce((n, s) => n + s.count, 0), services };
}

/**
 * 전후 비교용 수집 스크립트(sh) — 엔진(이미지 · 컨테이너 · 볼륨 · 네트워크) + 설치 홈 · TLS 원본 폴더의 파일별 경로 · 종류 · 소유 · 권한 · 크기 · 시각 · 내용 해시.
 * 단계마다 실패하면 바로 0이 아닌 종료(set -e, 파이프 없이 파일로).
 * 출력: TLS 원본 폴더의 직계 항목마다(숨김 이름 포함 — . · ..만 뺌) 한 줄 `T <이름> <유형 f|d|l|o> <UID:GID:권한> <내용 해시|->`(이름 → 유형 · 해시 · 소유 · 권한을 묶어서 — TP115A-08),
 * 마지막 줄 `<요약 md5> <일반 파일 수> <내용 해시 수>`. TLS 원본은 공개 인증서 · 운영자 키라 해시만(값 아님) 내보낸다.
 * 비밀 폴더 값은 내보내지 않는다(해시를 다시 해시한 요약값 · 수만). 폴더 시각은 잠금을 잡았다 놓아 바뀌므로 빼고 본다.
 */
export function snapScript(home, tls) {
  const dirs = `${q(home)} ${q(tls)}`;
  return [
    'set -e', 'o=$(mktemp -d)', 'trap \'rm -rf "$o"\' EXIT',
    'docker images -q --no-trunc > "$o/1"', 'docker ps -aq --no-trunc > "$o/2"', 'docker volume ls -q > "$o/3"', 'docker network ls -q > "$o/4"',
    `find ${dirs} -type d -exec stat -c 'D %n %u:%g %a' {} + > "$o/5"`,
    `find ${dirs} ! -type d -exec stat -c 'F %n %F %u:%g %a %s %Y' {} + > "$o/6"`,
    `find ${dirs} -type f > "$o/7"`,
    `find ${dirs} -type f -exec sha256sum {} + > "$o/8"`,
    // TLS 원본 폴더 항목마다: 링크면 l(따라가지 않음) · 일반 파일이면 f + 내용 해시 · 폴더 d · 그 밖 o.
    // 직계 항목은 숨김 이름까지 모두 — * · .[!.]*(.x) · ..?*(..x · ...)로 . · ..만 빼고 모은다(TP115A-08)
    `for p in ${q(tls)}/* ${q(tls)}/.[!.]* ${q(tls)}/..?*; do`,
    '  [ -e "$p" ] || [ -L "$p" ] || continue',
    '  if [ -L "$p" ]; then k=l; h=-; elif [ -f "$p" ]; then k=f; h=$(sha256sum < "$p"); h=${h%% *}; elif [ -d "$p" ]; then k=d; h=-; else k=o; h=-; fi',
    '  printf \'T %s %s %s %s\\n\' "${p##*/}" "$k" "$(stat -c \'%u:%g:%a\' "$p")" "$h"',
    'done > "$o/9"',
    'for x in 1 2 3 4 5 6 8 9; do sort "$o/$x"; echo --; done > "$o/all"',
    'm=$(md5sum < "$o/all")', 'n7=$(wc -l < "$o/7")', 'n8=$(wc -l < "$o/8")',
    'sort "$o/9"',
    'printf \'%s %s %s\\n\' "${m%% *}" $n7 $n8',
  ].join('\n');
}

/** TLS 원본 항목 한 줄(`T <이름> <유형> <UID:GID:권한> <해시|->`)이 ‘일반 파일 + 그 파일의 해시’인가 — 아니면 그 까닭 */
const tlsEntryProblem = (e) => (!e ? '없음'
  : e.kind !== 'f' ? `일반 파일 아님(${{ d: '폴더', l: '링크', o: '파일 아님' }[e.kind] ?? e.kind})`
  : !/^[0-9a-f]{64}$/.test(e.hash) ? '내용 해시 없음'
  : !/^\d+:\d+:[0-7]{3,4}$/.test(e.own) ? '소유 · 권한 꼴 아님'
  : '');

/** 수집 결과 → { ok, reason, digest, files, hashed, names, tls, text }.
 *  ok = 종료 0 · 요약 꼴 · 일반 파일 ≥ 1 · 일반 파일 수 = 해시 수 · TLS 폴더 이름 집합 = 기대 이름 · 기대 이름마다 일반 파일 + 내용 해시 + 소유 · 권한(한 줄로 묶어서) */
export function parseSnap(r, { tlsNames = ['cert.pem', 'key.pem'] } = {}) {
  const lines = String(r?.stdout ?? '').trim().split(/\r?\n/).filter(Boolean);
  const last = lines.at(-1) ?? '';
  const [digest = '', f = '', h = '', ...more] = last.split(' ');
  const entries = lines.slice(0, -1).filter((l) => l.startsWith('T ')).map((l) => { const [, name = '', kind = '', own = '', hash = ''] = l.split(' '); return { name, kind, own, hash }; });
  const names = entries.map((e) => e.name).sort().join(',');
  const want = [...tlsNames].sort();
  const files = /^\d+$/.test(f) ? Number(f) : NaN;
  const hashed = /^\d+$/.test(h) ? Number(h) : NaN;
  const bad = want.map((n) => [n, tlsEntryProblem(entries.find((e) => e.name === n))]).filter(([, p]) => p);
  const reason = r?.code !== 0 ? `수집 명령 종료 ${r?.code}`
    : !/^[0-9a-f]{32}$/.test(digest) || more.length ? '요약 꼴이 아님'
    : !(files >= 1) ? '일반 파일 수가 없음'
    : files !== hashed ? `일반 파일 ${f} ≠ 내용 해시 ${h}`
    : names !== want.join(',') ? `TLS 원본 이름 ${names || '없음'}(기대 ${want.join(',')})`
    : bad.length ? `TLS 원본 ${bad.map(([n, p]) => `${n} ${p}`).join(', ')}`
    : '';
  const tls = entries.map((e) => `${e.name} ${e.kind} ${e.own} ${e.hash}`).sort().join('\n');
  return { ok: reason === '', reason, digest, files, hashed, names, tls, text: reason ? `불완전(${reason})` : `요약 ${digest.slice(0, 12)} · 일반 파일 ${files} · 내용 해시 ${hashed} · TLS 원본 ${entries.length}개(일반 파일 · 해시)` };
}

/** 두 수집 결과가 모두 완전하고 같은가(TLS 원본은 이름별 유형 · 소유 · 권한 · 해시까지) */
export const sameSnap = (a, b) => Boolean(a?.ok && b?.ok) && a.digest === b.digest && a.files === b.files && a.hashed === b.hashed && a.names === b.names && a.tls === b.tls;

/** `stat -c '%a %u %n'` 결과(이름만) → 비밀 파일 17개(SECRET_UIDS — F-1834 운영 쓰기 역할 2개 포함)의 정확한 이름 집합 · 이름별 기대 UID · 0400 판정 */
export function secretOwners(r) {
  const rows = String(r?.stdout ?? '').trim().split(/\r?\n/).filter(Boolean).map((l) => l.split(' '));
  const names = rows.map((x) => x[2]);
  const want = Object.keys(SECRET_UIDS);
  const problems = [];
  if (r?.code !== 0) problems.push(`수집 명령 종료 ${r?.code}`);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  if (dup.length) problems.push(`같은 이름 두 번: ${dup.join(', ')}`);
  const missing = want.filter((n) => !names.includes(n));
  if (missing.length) problems.push(`빠짐: ${missing.join(', ')}`);
  const extra = names.filter((n) => !want.includes(n));
  if (extra.length) problems.push(`목록 밖: ${extra.join(', ')}`);
  let matched = 0;
  for (const [mode, uid, n] of rows) {
    if (!want.includes(n)) continue;
    if (mode === '400' && Number(uid) === SECRET_UIDS[n]) matched++;
    else problems.push(`${n} ${mode} ${uid}(기대 400 ${SECRET_UIDS[n]})`);
  }
  return { ok: problems.length === 0 && matched === want.length && rows.length === want.length, matched, total: rows.length, detail: problems.join(', ') };
}
