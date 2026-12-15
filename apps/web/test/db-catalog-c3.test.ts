// DB 카탈로그 C3 화면 규칙(T-P5-210) — 목업 db-catalog.html(C3 부분) · 12-c3-contract §1 ~ §5 문구 · 판정
import { describe, expect, it } from 'vitest';
import { DBCAT_IMPORT_WHY, type ApiError } from '@neodb/domain';
import type { Area } from '@neodb/api-client';
import {
  ARCH_BANNER_TAIL,
  AUDIT_FAIL,
  DDL_NOTE_BODY,
  DDL_NOTE_HEAD,
  EMPTY_PLAN,
  IMP_ROW,
  IN_FLIGHT,
  MIXED_TOAST,
  archBanner,
  archLabel,
  areaOption,
  areaWhy,
  candsFail,
  doneHead,
  importBoxWhy,
  importConfirm,
  importFailText,
  importToast,
  isDdl,
  pickFiles,
} from '../src/pages/db-catalog/c3';
import { isAccepted, readUrl, writeUrl } from '../src/pages/db-catalog/rules';

const area = (id: string, o: Partial<Area> = {}): Area =>
  ({ id, name: `영역${id}`, systemCode: 'ERP', off: false, owner: null, ownerName: null, rev: 1, description: '', reviewStep: null, submittedAt: null, tables: 0, version: { ver: 2, state: 'edit' }, ...o }) as unknown as Area;

describe('DDL 파일 수집(C3 §2)', () => {
  it('[BH-db-catalog-056] 수집 탭 안내 문구 — 목업 그대로', () => {
    expect(DDL_NOTE_HEAD).toBe('DDL 파일로도 수집할 수 있습니다');
    expect(DDL_NOTE_BODY).toBe(
      ' — 추출 SQL을 돌릴 수 없으면 DBA가 준 테이블 정의 파일(.sql · .ddl, CREATE TABLE · 제약 · COMMENT)을 [파일 고르기]로 올리세요. 같은 미리보기 · 판 저장을 거치고, 행 수 · 통계는 비어 있습니다. CSV와 함께 올릴 수는 없습니다.',
    );
  });
  it('[BH-db-catalog-060] CSV(엑셀)와 DDL을 함께 고르면 막고, 그 밖 확장자는 따로 알린다', () => {
    const f = (name: string) => ({ name });
    expect(isDdl('a.SQL')).toBe(true);
    expect(isDdl('a.ddl')).toBe(true);
    expect(isDdl('a.csv')).toBe(false);
    expect(isAccepted('d.sql')).toBe(true);
    expect(pickFiles([f('t.csv'), f('a.sql')])).toEqual({ mixed: true, take: [], other: [] });
    expect(pickFiles([f('t.xlsx'), f('a.ddl')]).mixed).toBe(true);
    expect(pickFiles([f('a.sql'), f('b.ddl'), f('c.zip')])).toEqual({ mixed: false, take: [f('a.sql'), f('b.ddl')], other: [f('c.zip')] });
    expect(pickFiles([f('t.csv'), f('c.txt')])).toEqual({ mixed: false, take: [f('t.csv')], other: [f('c.txt')] });
    expect(MIXED_TOAST).toBe('CSV와 DDL 파일을 함께 올릴 수 없습니다 — 한 가지 방식만 고르세요');
  });
});

describe('DB에만 있는 테이블 후보(C3 §3-1)', () => {
  // 후보 판정(뷰 · 제외 규칙 · 같은 시스템 모든 영역 물리명 · 앞 스키마)은 서버 dbcatListImportCandidates(domain dbcatImportCands)가 한다 — F-1665 · T-P5-216.
  it('[BH-db-catalog-063] 후보 조회 실패 글 — 404는 다시 시도 없이 판 목록 안내, 그 밖은 서버 글 + [다시 시도]', () => {
    expect(candsFail(404, '없음')).toEqual({ text: '이 판을 찾을 수 없습니다 — 판 목록을 새로 고치세요', retry: false });
    expect(candsFail(503, '잠시 뒤 다시')).toEqual({ text: '잠시 뒤 다시', retry: true });
    expect(candsFail(0, '응답 없음')).toEqual({ text: '응답 없음', retry: true });
    expect(IMP_ROW).toBe('위 ‘DB에만 있는 테이블’에서 모델로 가져올 수 있음');
  });
});

describe('가져오기 표시 · 창(C3 §1 · §3-2)', () => {
  it('[BH-db-catalog-065] 흐림 이유 — 담당 밖 · 시스템 상태 · 최신 판 아님 · 영역 없음 순서', () => {
    expect(importBoxWhy({ role: true, why: DBCAT_IMPORT_WHY.scope }, false, '사용 중지')).toBe(DBCAT_IMPORT_WHY.scope);
    expect(importBoxWhy({ role: true, why: DBCAT_IMPORT_WHY.noArea }, true, '사용 중지한 시스템')).toBe('사용 중지한 시스템');
    expect(importBoxWhy({ role: true, why: DBCAT_IMPORT_WHY.noArea }, false, '')).toBe(DBCAT_IMPORT_WHY.notLatest);
    expect(importBoxWhy({ role: true, why: DBCAT_IMPORT_WHY.noArea }, true, '')).toBe(DBCAT_IMPORT_WHY.noArea);
    expect(importBoxWhy({ role: true, why: null }, true, '')).toBe('');
    expect(importBoxWhy(undefined, true, '')).toBe('');
  });
  it('[BH-db-catalog-066] 대상 영역 흐린 선택지 이유 · 한 줄 글', () => {
    expect(areaWhy(area('a'), false)).toBe('이 업무 영역의 편집 권한이 없습니다');
    expect(areaWhy(area('a', { version: { ver: 3, state: 'review' } } as Partial<Area>), true)).toBe('결재 중에는 바꿀 수 없습니다 — 신청을 회수한 뒤 하세요');
    expect(areaWhy(area('a', { version: { ver: 3, state: 'confirmed' } } as Partial<Area>), true)).toBe('확정된 버전은 바꿀 수 없습니다 — 다음 작업 버전에서 하세요');
    expect(areaWhy(area('a'), true)).toBe('');
    expect(areaOption(area('a'), '')).toBe('영역a v2');
    expect(areaOption(area('a'), '결재 중')).toBe('영역a v2 — 결재 중');
  });
  it('[BH-db-catalog-068] 확인 · 완료 · 알림 문구', () => {
    expect(importConfirm(2, '인사', 3, 1)).toBe('DB에만 있는 테이블 2개를 ‘인사’ v3 작업 중 버전에 추가합니다. 이미 있는 1개는 건너뜁니다. 가져오기 이력에서 취소할 수 있습니다.');
    expect(importConfirm(2, '인사', 3, 0)).toBe('DB에만 있는 테이블 2개를 ‘인사’ v3 작업 중 버전에 추가합니다. 가져오기 이력에서 취소할 수 있습니다.');
    expect(doneHead('인사', 3)).toBe('가져왔습니다 — 인사 v3 작업 중');
    expect(importToast(2, '인사')).toBe('테이블 2개를 ‘인사’에 가져왔습니다 — 감사 로그에 남았습니다');
    expect(EMPTY_PLAN).toBe('가져올 테이블이 없습니다(모두 건너뜀 · 뺌)');
  });
  it('[BH-db-catalog-069] 실행 실패 → 계약 문구(권한 · 잠금 · 결재 · 변경 · 감사 · 응답 유실)', () => {
    const e = (code: string, detail?: unknown) => ({ code, message: `서버 ${code}`, ...(detail ? { detail } : {}) }) as ApiError & { detail?: unknown };
    expect(importFailText(403, e('DBCAT_IMPORT_FORBIDDEN'))).toEqual({ text: DBCAT_IMPORT_WHY.live, stale: false, unclear: false });
    expect(importFailText(403, e('FORBIDDEN_STALE_PERMISSION')).text).toBe(DBCAT_IMPORT_WHY.live);
    expect(importFailText(409, e('LOCK_HELD')).text).toBe('그 업무 영역은 지금 편집할 수 없습니다(결재 중) — 가져오지 않았습니다');
    expect(importFailText(409, e('CONFLICT_STATE')).text).toBe('그 업무 영역은 지금 편집할 수 없습니다(확정본) — 가져오지 않았습니다');
    expect(importFailText(409, e('DBCAT_IMPORT_STALE'))).toEqual({ text: DBCAT_IMPORT_WHY.stale, stale: true, unclear: false });
    expect(importFailText(409, e('DBCAT_IMPORT_STALE', { why: DBCAT_IMPORT_WHY.notLatest }))).toEqual({ text: DBCAT_IMPORT_WHY.notLatest, stale: true, unclear: false });
    expect(importFailText(409, e('DBCAT_SNAPSHOT_NOT_LATEST')).text).toBe(DBCAT_IMPORT_WHY.notLatest);
    expect(importFailText(409, e('DBCAT_WRITE_LOCKED', { why: '사용 중지한 시스템입니다' })).text).toBe('사용 중지한 시스템입니다');
    expect(importFailText(409, e('DBCAT_WRITE_LOCKED')).text).toBe('서버 DBCAT_WRITE_LOCKED');
    expect(importFailText(422, e('DBCAT_IMPORT_EMPTY')).text).toBe(EMPTY_PLAN);
    expect(importFailText(422, e('DBCAT_AREA_MISMATCH')).text).toBe(DBCAT_IMPORT_WHY.areaMismatch);
    expect(importFailText(500, e('SERVER_AUDIT_FAILED'))).toEqual({ text: AUDIT_FAIL, stale: false, unclear: false });
    expect(AUDIT_FAIL).toBe('감사 기록에 실패해 가져오기를 되돌렸습니다');
    const lost = importFailText(0, e('NETWORK'));
    expect(lost.unclear).toBe(true);
    expect(lost.text).toBe('응답을 받지 못했습니다 — 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)');
    expect(importFailText(503, e('SERVER_UNAVAILABLE')).unclear).toBe(true);
    // 같은 키의 앞 요청이 아직 처리 중(계약 §1) — 결과 미확정: 계획을 막지 않고 같은 키로 다시(TP5210-08)
    expect(importFailText(409, e('CONFLICT_DUPLICATE', { reason: 'idempotency_in_progress' }))).toEqual({ text: IN_FLIGHT, stale: false, unclear: true });
    expect(IN_FLIGHT).toBe('앞서 보낸 가져오기를 아직 처리하고 있습니다 — 잠시 뒤 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)');
    // 다른 사유의 CONFLICT_DUPLICATE는 확정 거절 그대로
    expect(importFailText(409, e('CONFLICT_DUPLICATE', { reason: 'idempotency_body_mismatch' })).unclear).toBe(false);
    expect(importFailText(400, e('VALIDATION_FORMAT')).text).toContain('가져오기');
  });
});

describe('삭제한 시스템 보관(C3 §4)', () => {
  const s = { sysName: '구 민원관리', systemCode: 'OLDS', env: '운영' as const, schemas: ['OLDS', 'X'], archivedAt: '2026-12-01T03:00:00.000Z' };
  it('[BH-db-catalog-071] 원천 고르기 글 · 안내 띠', () => {
    expect(archLabel(s)).toBe('구 민원관리(OLDS) · 운영 · OLDS, X');
    const b = archBanner(s);
    expect(b.head).toBe('영구 삭제한 시스템 ‘구 민원관리’(OLDS)의 카탈로그입니다');
    expect(b.tail).toMatch(/^ — \d{4}-\d{2}-\d{2} 영구 삭제\. 읽기 전용 보관입니다/);
    expect(b.tail.endsWith(ARCH_BANNER_TAIL)).toBe(true);
    expect(ARCH_BANNER_TAIL).toBe('읽기 전용 보관입니다 — 판 저장 · 모델 비교 · 원천 변경은 할 수 없습니다. 이 원천이 남아 있어 그 시스템 코드는 다시 쓸 수 없습니다(CAT-9).');
    expect(archBanner(null)).toEqual({ head: '', tail: ARCH_BANNER_TAIL });
  });
  it('[BH-db-catalog-070] 주소 archive=1 — 읽고 쓰기(system은 남기지 않음)', () => {
    const u = readUrl('?archive=1&src=SRC-OLDS-OP&tab=tables');
    expect(u.archive).toBe(true);
    expect(u.tab).toBe('tables');
    expect(readUrl('?system=ERP').archive).toBe(false);
    expect(writeUrl('', { ...u, system: '' })).toBe('?src=SRC-OLDS-OP&tab=tables&archive=1');
    expect(writeUrl('?archive=1', { ...u, archive: false, system: 'ERP' })).toBe('?system=ERP&src=SRC-OLDS-OP&tab=tables');
  });
});
