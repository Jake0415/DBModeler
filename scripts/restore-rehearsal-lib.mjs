// 복구 리허설(T-P1-15b · T-P6-703 — 인프라 03 §7 7단계 · §14 I-06)의 순수 판정 · 기록 함수. docker를 부르지 않는다(시험: scripts/test/restore-rehearsal.test.ts).
// 실행은 scripts/restore-rehearsal.mjs(npm run rehearsal:restore).

/** D-1(RPO · RTO)은 사람 결정 전 — 설계 제안값으로 판정한다(03 §7 · §15 D-1: RPO DB 15분 · RTO 4시간) */
export const PROPOSED = { rpoDbSec: 15 * 60, rtoSec: 4 * 3600, rpoFiles: '하루(일일 스냅샷 — 쓰는 즉시 복제 file.replicate는 아직 없음)' };

/** 결과 한 줄의 상태 — pass(통과) · fail(실패) · todo(아직 없음 — 통과로 세지 않는다) */
export const STATUS_TEXT = { pass: '통과', fail: '실패', todo: '아직 없음' };

/** neodb.sh 출력의 시간 표시(`@@ step <이름> <초>` · `@@ restore-total <초>`)를 읽는다 */
export function parseSteps(text) {
  const steps = [];
  let total = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const s = /^@@ step ([a-z0-9-]+) (\d+)$/.exec(line.trim());
    if (s) { steps.push({ name: s[1], sec: Number(s[2]) }); continue; }
    const t = /^@@ restore-total (\d+)$/.exec(line.trim());
    if (t) total = Number(t[1]);
  }
  return { steps, total };
}

/** 대조 요약 줄(`SUMMARY ok=… missing=… changed=… bad=…`) — 마지막 것 */
export function parseSummary(text) {
  const all = [...String(text ?? '').matchAll(/SUMMARY ok=(\d+) missing=(\d+) changed=(\d+) bad=(\d+)/g)];
  const m = all.at(-1);
  return m ? { ok: Number(m[1]), missing: Number(m[2]), changed: Number(m[3]), bad: Number(m[4]) } : null;
}

/**
 * DB가 가리키는 파일 대조 판정(TP6703-05 · TP6703-RR1-04) — text = check-files 키별 결과(`OK <키>` · `MISSING <키>` · `CHANGED <키>` · `SUMMARY …` — neodb.sh가 남긴
 * $NEODB_HOME/restore-dbref.out), okKeys = 정상 복구돼야 할 참조 파일 키 목록, missingKey = 지운(스냅샷에 없는) 참조 파일 키.
 * 기대 키마다 본다: match(체크섬 일치) = okKeys 각각이 `OK`로 정확히 하나만 있고 MISSING · CHANGED에 없음(결과에 없으면 실패 — 다른 참조가 맞아도 대신하지 않음).
 * missing(누락 보고) = missingKey가 `MISSING`으로 있고 OK · CHANGED에 없음. 기대 키 목록이 비면 fail.
 * 요약이 없으면 둘 다 fail(대조 안 됨), 꼴이 아닌 줄(BAD)이 있으면 둘 다 fail.
 * 참조 0개도 둘 다 fail — 리허설은 기대 키(refOk · refGone)를 넣어 두므로 0건은 기대 키가 대조에서 빠진 것(F-1873 · TP6703-RR2-02, 예전 todo는 시점 복원 경로에서 통과로 새었다).
 * 그래서 이 함수는 todo를 내지 않는다(pass · fail만)
 */
export function dbRefCheck(text, { okKeys, missingKey }) {
  const s = parseSummary(text);
  if (!s) return { match: 'fail', missing: 'fail', detail: '대조 요약 없음(대조가 실행되지 않음)' };
  const results = new Map();
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*(OK|MISSING|CHANGED) (\S+)\s*$/.exec(line);
    if (m) results.set(m[2], [...(results.get(m[2]) ?? []), m[1]]);
  }
  const state = (key) => {
    const r = results.get(key) ?? [];
    return r.length === 0 ? '결과 없음' : r.length > 1 ? `결과 여럿(${r.join('·')})` : r[0];
  };
  const refs = s.ok + s.missing + s.changed;
  const keys = Array.isArray(okKeys) ? okKeys : [];
  const perKey = [...keys.map((k) => `${k} ${state(k)}`), `${missingKey} ${state(missingKey)}`].join(' · ');
  const detail = `참조 ${refs}개 — 맞음 ${s.ok} · 없음 ${s.missing} · 다름 ${s.changed} · 꼴 ${s.bad} · 키별: ${perKey}`;
  if (s.bad > 0) return { match: 'fail', missing: 'fail', detail };
  if (refs === 0) return { match: 'fail', missing: 'fail', detail: `${detail} — 대조 결과 0건(기대 키가 대조에 없음)` };
  const match = keys.length > 0 && keys.every((k) => state(k) === 'OK') ? 'pass' : 'fail';
  const missing = state(missingKey) === 'MISSING' ? 'pass' : 'fail';
  return { match, missing, detail };
}

/**
 * 시점 복원 경로의 단계 4 두 행(F-1873) — r = dbRefCheck 결과 · missingKey = refGone 키 · suffix = 첫 행 근거 뒤에 붙일 말.
 * --latest 경로는 dbRefPass(r)로 같은 두 판정을 한 행에 묶는다
 */
export function dbRefRows(r, { missingKey, suffix = '' }) {
  return [
    { step: '4', name: 'DB가 가리키는 파일 대조 ① 정상 복구 — refOk 체크섬 일치(file_key · file_sha256 열의 모든 표)', status: r.match, detail: `${r.detail}${suffix}` },
    { step: '4', name: 'DB가 가리키는 파일 대조 ② 누락 보고 — 복원본에 없는 refGone을 MISSING(복구 확인 필요)으로 보고', status: r.missing,
      detail: `${r.detail} · MISSING ${missingKey} ${r.missing === 'pass' ? '보고됨' : '보고 안 됨'}` },
  ];
}

/** --latest 경로의 DB 참조 대조 판정 — 시점 복원 경로의 두 행(dbRefRows)이 모두 통과일 때만 참(두 경로 같은 판정, F-1873) */
export function dbRefPass(r) {
  return dbRefRows(r, { missingKey: '' }).every((x) => x.status === 'pass');
}

/** 전체 판정 — 실패가 하나라도 있으면 실패. 아직 없음(todo)은 통과로 세지 않고 따로 센다 */
export function rehearsalVerdict(rows) {
  const count = { pass: 0, fail: 0, todo: 0 };
  for (const r of rows) {
    if (!(r.status in count)) throw new Error(`알 수 없는 상태: ${r.status}`);
    count[r.status] += 1;
  }
  return { ...count, ok: count.fail === 0 && count.pass > 0 };
}

/** 초 → ‘1시간 2분 3초’ */
export function duration(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '?';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.round(sec % 60);
  return [h ? `${h}시간` : '', m ? `${m}분` : '', `${s}초`].filter(Boolean).join(' ');
}

/** 기록 파일 이름의 시각 — YYYYMMDD-HHMM(UTC 아님 — 다른 test-runs 기록과 같은 지역 시각) */
export function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/** 마크다운 표 칸 — 줄바꿈 · 세로줄을 바꾼다 */
const cell = (v) => String(v ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '｜').trim();

/**
 * 리허설 기록(docs/impl/test-runs/<시각>_T-P1-15b_rehearsal.md).
 * rows: [{ step: '1' ~ '7' | '준비' | '정리', name, status, detail, sec? }] · timings: [{ name, sec }] · rto: { sec, from, to } · wal: { switchSec, timeoutSec }
 */
export function formatRecord({ when = new Date(), revision = '', bundle = '', docker = '', rows = [], timings = [], rto = null, wal = null, todo = [], notes = [], cleanup = [] }) {
  const v = rehearsalVerdict(rows);
  const rtoOk = rto && Number.isFinite(rto.sec) ? rto.sec <= PROPOSED.rtoSec : null;
  const out = [];
  out.push('# 복구 리허설 기록 — T-P1-15b(T-P6-703) · 인프라 03 §7 7단계 · I-06', '');
  out.push(`- 시각: ${when.toISOString()} · 커밋 ${revision || '?'} · 묶음 ${bundle || '?'} · ${docker || ''}`.trim());
  out.push(`- 판정: **${v.ok ? '통과' : '실패'}** — 통과 ${v.pass} · 실패 ${v.fail} · 아직 없음 ${v.todo}(아직 없음은 통과로 세지 않음)`);
  out.push(`- 판정 기준: **설계 제안값**(D-1 사람 결정 전 — 03 §15): RPO DB ${PROPOSED.rpoDbSec / 60}분 · RTO ${PROPOSED.rtoSec / 3600}시간 · 파일 RPO ${PROPOSED.rpoFiles}`);
  if (rto) out.push(`- 측정 RTO: **${duration(rto.sec)}**(${rto.from} → ${rto.to}) — 제안값 ${PROPOSED.rtoSec / 3600}시간 ${rtoOk === null ? '판정 불가' : rtoOk ? '안' : '초과'}`);
  if (wal) out.push(`- WAL 보관 지연 실측: WAL 전환 → 저장소 보관 ${wal.switchSec ?? '?'}초 · 전환 없을 때 상한 archive_timeout ${wal.timeoutSec ?? '?'}초 → DB RPO ≤ ${wal.timeoutSec && wal.switchSec !== undefined ? `${Math.ceil((wal.timeoutSec + wal.switchSec) / 60)}분` : '?'}(제안값 ${PROPOSED.rpoDbSec / 60}분${wal.timeoutSec && wal.switchSec !== undefined && wal.timeoutSec + wal.switchSec > PROPOSED.rpoDbSec ? ' — 보관 시간만큼 넘을 수 있음(archive_timeout 900초 + 보내는 시간)' : ''})`);
  out.push('', '## 단계별 결과', '', '| 단계 | 확인 | 결과 | 걸린 시간 | 근거 |', '|---|---|---|---|---|');
  for (const r of rows) out.push(`| ${cell(r.step)} | ${cell(r.name)} | ${STATUS_TEXT[r.status]} | ${r.sec === undefined ? '' : duration(r.sec)} | ${cell(r.detail)} |`);
  if (timings.length) {
    out.push('', '## neodb.sh restore 단계 시간', '', '| 단계 | 초 |', '|---|---|');
    for (const t of timings) out.push(`| ${cell(t.name)} | ${t.sec} |`);
  }
  out.push('', '## 아직 없음(통과로 세지 않음)', '');
  for (const t of todo) out.push(`- ${t}`);
  if (!todo.length) out.push('- 없음');
  if (notes.length) { out.push('', '## 참고', ''); for (const n of notes) out.push(`- ${n}`); }
  out.push('', '## 정리한 docker 자원', '');
  for (const c of cleanup) out.push(`- ${c}`);
  if (!cleanup.length) out.push('- 없음');
  out.push('');
  return out.join('\n');
}
