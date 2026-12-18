// [T-P1-15b] 복구 리허설 판정 · 기록(scripts/restore-rehearsal-lib.mjs) — T-P6-703. docker를 부르지 않는다.
import { describe, expect, it } from 'vitest';
import { PROPOSED, dbRefCheck, dbRefPass, dbRefRows, duration, formatRecord, parseSteps, parseSummary, rehearsalVerdict, stamp } from '../restore-rehearsal-lib.mjs';

describe('[T-P1-15b][I-06] 복구 리허설 판정 · 기록', () => {
  it('neodb.sh 시간 표시(@@ step · @@ restore-total)를 읽고 다른 줄은 무시한다', () => {
    const out = ['① 확인', '@@ step precheck 3', '  SUMMARY ok=1 missing=0 changed=0 bad=0', '@@ step restore-db 41', '@@ step bogus x', '@@ restore-total 180'].join('\n');
    expect(parseSteps(out)).toEqual({ steps: [{ name: 'precheck', sec: 3 }, { name: 'restore-db', sec: 41 }], total: 180 });
    expect(parseSteps('')).toEqual({ steps: [], total: null });
  });
  it('대조 요약은 마지막 SUMMARY를 쓴다', () => {
    expect(parseSummary('SUMMARY ok=1 missing=0 changed=0 bad=0\nMISSING a\nSUMMARY ok=2 missing=1 changed=0 bad=0')).toEqual({ ok: 2, missing: 1, changed: 0, bad: 0 });
    expect(parseSummary('없음')).toBeNull();
  });
  it('아직 없음(todo)은 통과로 세지 않는다 — 실패가 없고 통과가 하나 이상일 때만 통과', () => {
    expect(rehearsalVerdict([{ status: 'pass' }, { status: 'todo' }])).toEqual({ pass: 1, fail: 0, todo: 1, ok: true });
    expect(rehearsalVerdict([{ status: 'todo' }])).toMatchObject({ ok: false });
    expect(rehearsalVerdict([{ status: 'pass' }, { status: 'fail' }])).toMatchObject({ ok: false, fail: 1 });
    expect(() => rehearsalVerdict([{ status: 'skip' }])).toThrow(/알 수 없는 상태/);
  });
  it('기록: 제안값 기준(D-1 사람 결정 전)이라고 적고 RTO · WAL 지연 · 아직 없음 · 정리 자원을 남긴다', () => {
    const md = formatRecord({
      when: new Date('2026-12-17T10:00:00Z'), revision: 'abc', bundle: 'neodb-0.1.0.tar',
      rows: [{ step: '3', name: '시점 T 복구 | T 값 있음', status: 'pass', detail: 'before-T\nonly', sec: 61 }, { step: '6', name: '큐 중복 억제', status: 'todo', detail: '' }],
      timings: [{ name: 'restore-db', sec: 41 }], rto: { sec: 1234, from: '설치 시작', to: '역할별 점검 끝' }, wal: { switchSec: 2, timeoutSec: 900 },
      todo: ['file.replicate(쓰는 즉시 복제)'], cleanup: ['컨테이너 neodb-t703-rehearsal-x(안쪽 이미지 · 볼륨 포함)'],
    });
    expect(md).toMatch(/판정: \*\*통과\*\* — 통과 1 · 실패 0 · 아직 없음 1/);
    expect(md).toMatch(/설계 제안값\*\*\(D-1 사람 결정 전/);
    expect(md).toMatch(/측정 RTO: \*\*20분 34초\*\*\(설치 시작 → 역할별 점검 끝\) — 제안값 4시간 안/);
    expect(md).toMatch(/WAL 전환 → 저장소 보관 2초 · 전환 없을 때 상한 archive_timeout 900초 → DB RPO ≤ 16분/);
    expect(md).toMatch(/\| 3 \| 시점 T 복구 ｜ T 값 있음 \| 통과 \| 1분 1초 \| before-T only \|/);
    expect(md).toMatch(/\| 6 \| 큐 중복 억제 \| 아직 없음 \|/);
    expect(md).toMatch(/- file\.replicate/);
    expect(md).toMatch(/- 컨테이너 neodb-t703-rehearsal-x/);
    expect(formatRecord({ rows: [{ step: '1', name: 'x', status: 'pass', detail: '' }], rto: { sec: PROPOSED.rtoSec + 1, from: 'a', to: 'b' } })).toMatch(/제안값 4시간 초과/);
  });
  it('DB 참조 파일 대조 판정(TP6703-05): 참조 0개면 ‘확인 안 됨’(통과 아님) · 체크섬 일치 · 누락 보고를 따로 본다', () => {
    const keys = { okKeys: ['exports/rehearsal/ref-ok-x.txt'], missingKey: 'exports/rehearsal/ref-gone-x.txt' };
    const okKey = keys.okKeys[0]!;
    // 참조 0개 — 기대 키를 정한 리허설에서 대조 결과 0건은 기대 키가 빠진 것 → 실패(F-1873 · TP6703-RR2-02 — ‘아직 없음’으로 넘기지 않음)
    expect(dbRefCheck('  ⑧ … SUMMARY ok=0 missing=0 changed=0 bad=0', keys)).toMatchObject({ match: 'fail', missing: 'fail' });
    // 요약 없음(대조 안 됨) → 실패
    expect(dbRefCheck('결과 없음', keys)).toMatchObject({ match: 'fail', missing: 'fail' });
    // 정상: 맞는 파일은 OK <키> · 지운 파일은 MISSING으로 보고
    const good = `OK ${okKey}\nMISSING ${keys.missingKey}\nSUMMARY ok=1 missing=1 changed=0 bad=0\n`;
    expect(dbRefCheck(good, keys)).toMatchObject({ match: 'pass', missing: 'pass' });
    // 지운 파일을 보고하지 않음 → 누락 판정 실패
    expect(dbRefCheck(`OK ${okKey}\nOK other/a.bin\nSUMMARY ok=2 missing=0 changed=0 bad=0`, keys)).toMatchObject({ match: 'pass', missing: 'fail' });
    // 맞아야 할 파일이 CHANGED · MISSING → 체크섬 판정 실패
    expect(dbRefCheck(`CHANGED ${okKey}\nMISSING ${keys.missingKey}\nSUMMARY ok=0 missing=1 changed=1 bad=0`, keys)).toMatchObject({ match: 'fail', missing: 'pass' });
    // 꼴이 아닌 줄(BAD)이 있으면 둘 다 실패
    expect(dbRefCheck(`OK ${okKey}\nMISSING ${keys.missingKey}\nBAD 3\nSUMMARY ok=1 missing=1 changed=0 bad=1`, keys)).toMatchObject({ match: 'fail', missing: 'fail' });
  });
  it('DB 참조 대조는 기대 키마다 본다(TP6703-RR1-04): refOk가 대조 결과에서 빠지면 다른 참조가 맞고 refGone이 MISSING이어도 실패', () => {
    const keys = { okKeys: ['exports/rehearsal/ref-ok-x.txt'], missingKey: 'exports/rehearsal/ref-gone-x.txt' };
    const okKey = keys.okKeys[0]!;
    // refOk 빠짐 — 다른 참조 ok · refGone MISSING
    const dropped = dbRefCheck(`OK other/a.bin\nMISSING ${keys.missingKey}\nSUMMARY ok=1 missing=1 changed=0 bad=0`, keys);
    expect(dropped).toMatchObject({ match: 'fail', missing: 'pass' });
    expect(dropped.detail).toMatch(/ref-ok-x\.txt 결과 없음/);
    // refOk 체크섬 다름
    expect(dbRefCheck(`CHANGED ${okKey}\nOK other/a.bin\nMISSING ${keys.missingKey}\nSUMMARY ok=1 missing=1 changed=1 bad=0`, keys)).toMatchObject({ match: 'fail' });
    // refOk가 OK와 MISSING에 함께(모순) → 실패
    expect(dbRefCheck(`OK ${okKey}\nMISSING ${okKey}\nMISSING ${keys.missingKey}\nSUMMARY ok=1 missing=2 changed=0 bad=0`, keys)).toMatchObject({ match: 'fail' });
    // refGone이 결과에 없거나 OK로 나오면 누락 판정 실패
    expect(dbRefCheck(`OK ${okKey}\nOK ${keys.missingKey}\nSUMMARY ok=2 missing=0 changed=0 bad=0`, keys)).toMatchObject({ missing: 'fail' });
    // 기대 키가 여럿이면 모두 OK여야
    const two = { okKeys: [okKey, 'exports/rehearsal/ref-ok-y.txt'], missingKey: keys.missingKey };
    expect(dbRefCheck(`OK ${okKey}\nMISSING ${keys.missingKey}\nSUMMARY ok=1 missing=1 changed=0 bad=0`, two)).toMatchObject({ match: 'fail' });
    expect(dbRefCheck(`OK ${okKey}\nOK exports/rehearsal/ref-ok-y.txt\nMISSING ${keys.missingKey}\nSUMMARY ok=2 missing=1 changed=0 bad=0`, two)).toMatchObject({ match: 'pass', missing: 'pass' });
    // 기대 키 목록이 비면 판정할 수 없음 → 실패
    expect(dbRefCheck(`MISSING ${keys.missingKey}\nSUMMARY ok=0 missing=1 changed=0 bad=0`, { okKeys: [], missingKey: keys.missingKey })).toMatchObject({ match: 'fail' });
  });
  // F-1873(TP6703-RR2-02) — 시점 복원 경로(단계 4의 두 행 → 전체 판정)와 --latest 경로(한 행)가 같은 판정. 0건 · 한 키 빠짐 · 정상
  describe('DB 참조 대조 — 시점 복원 · --latest 두 경로 같은 판정(F-1873 · TP6703-RR2-02)', () => {
    const keys = { okKeys: ['exports/rehearsal/ref-ok-x.txt'], missingKey: 'exports/rehearsal/ref-gone-x.txt' };
    const okKey = keys.okKeys[0]!;
    /** 시점 복원 경로: 단계 4의 두 행 + 나머지 단계는 모두 통과라고 둔다 → 리허설 전체 판정 */
    const timePath = (text: string) => rehearsalVerdict([{ step: '3', status: 'pass' }, ...dbRefRows(dbRefCheck(text, keys), keys), { step: '7', status: 'pass' }]).ok;
    /** --latest 경로: 그 행의 판정 */
    const latestPath = (text: string) => dbRefPass(dbRefCheck(text, keys));
    const cases: [string, string, boolean][] = [
      ['대조 결과 0건(refOk · refGone 모두 빠짐)', '⑧ … SUMMARY ok=0 missing=0 changed=0 bad=0', false],
      ['refOk 한 키 빠짐(다른 참조가 맞음)', `OK other/a.bin\nMISSING ${keys.missingKey}\nSUMMARY ok=1 missing=1 changed=0 bad=0`, false],
      ['refGone 한 키 빠짐', `OK ${okKey}\nSUMMARY ok=1 missing=0 changed=0 bad=0`, false],
      ['정상(refOk OK · refGone MISSING)', `OK ${okKey}\nMISSING ${keys.missingKey}\nSUMMARY ok=1 missing=1 changed=0 bad=0`, true],
    ];
    for (const [name, text, want] of cases) {
      it(`${name} → 시점 복원 ${want ? '통과' : '실패'} · --latest ${want ? '통과' : '실패'}`, () => {
        expect(timePath(text)).toBe(want);
        expect(latestPath(text)).toBe(want);
        // 두 행 어느 것도 ‘아직 없음’(통과로 세지 않지만 전체를 실패시키지도 않음)이 되지 않는다
        expect(dbRefRows(dbRefCheck(text, keys), keys).map((r) => r.status).every((s) => s === 'pass' || s === 'fail')).toBe(true);
      });
    }
    it('시점 복원 행 — 단계 4 · 이름 · 근거(refGone 보고 여부)', () => {
      const rows = dbRefRows(dbRefCheck(`OK ${okKey}\nMISSING ${keys.missingKey}\nSUMMARY ok=1 missing=1 changed=0 bad=0`, keys), { ...keys, suffix: ' · 요약 없음' });
      expect(rows.map((r) => [r.step, r.status])).toEqual([['4', 'pass'], ['4', 'pass']]);
      expect(rows[0]!.name).toMatch(/① 정상 복구 — refOk/);
      expect(rows[0]!.detail).toMatch(/ · 요약 없음$/);
      expect(rows[1]!.detail).toContain(`MISSING ${keys.missingKey} 보고됨`);
    });
  });
  it('시간 표기 · 기록 파일 시각', () => {
    expect(duration(3723)).toBe('1시간 2분 3초');
    expect(duration(5)).toBe('5초');
    expect(duration(-1)).toBe('?');
    expect(stamp(new Date(2026, 11, 17, 9, 5))).toBe('20261217-0905');
  });
});
