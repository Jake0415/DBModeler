import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DDL_LIMITS } from '@neodb/domain';
import { DDL_PASTE_NAME, ddlFingerprintBody, parseDdlUpload, stdMarkOf, systemOff } from '../../src/model-imports/ddl-upload.service.js';

const AREA = '3b6f2e1d-8c4a-4f7b-b2d9-61a0c1d2e3f4';
const err = (f: () => unknown): string => {
  try { f(); return 'ok'; } catch (e) { const x = e as { getStatus(): number; getResponse(): { code: string; field?: string } }; return `${x.getStatus()} ${x.getResponse().code}:${x.getResponse().field ?? ''}`; }
};

describe('DDL 올리기 — 본문 검사(parseDdlUpload)', () => {
  it('붙여넣기 기본 이름 · 방언 생략(null — 서버가 시스템 DBMS) · 새 영역 이름 정리 · sha256은 UTF-8 바이트', () => {
    const sql = 'CREATE TABLE 사원 (번호 NUMBER(10));';
    const r = parseDdlUpload({ sql, areaName: '  인사  ' });
    expect(r).toMatchObject({ fileName: DDL_PASTE_NAME, dialect: null, t: { target: 'new_area', areaName: '인사', areaId: null } });
    expect(r.bytes).toBe(Buffer.byteLength(sql, 'utf8'));
    expect(r.sha256).toBe(createHash('sha256').update(Buffer.from(sql, 'utf8')).digest('hex'));
    const e = parseDdlUpload({ sql, fileName: 'C:/tmp/../hr.sql', dialect: 'PostgreSQL', target: 'existing_area', areaId: AREA.toUpperCase() });
    expect(e).toMatchObject({ fileName: 'hr.sql', dialect: 'PostgreSQL', t: { target: 'existing_area', areaId: AREA } });
  });

  it('틀린 본문 — 400(형식 · 필수 · 꼴), UTF-8 5MB 넘음 413', () => {
    expect(err(() => parseDdlUpload('x'))).toBe('400 VALIDATION_MALFORMED:');
    expect(err(() => parseDdlUpload({ sql: 'x', areaName: 'a', extra: 1 }))).toBe('400 VALIDATION_MALFORMED:extra');
    expect(err(() => parseDdlUpload({ areaName: 'a' }))).toBe('400 VALIDATION_REQUIRED_INPUT:sql');
    expect(err(() => parseDdlUpload({ sql: '   ', areaName: 'a' }))).toBe('400 VALIDATION_REQUIRED_INPUT:sql');
    expect(err(() => parseDdlUpload({ sql: 1, areaName: 'a' }))).toBe('400 VALIDATION_MALFORMED:sql');
    expect(err(() => parseDdlUpload({ sql: 'x', areaName: 'a', dialect: 'DB2' }))).toBe('400 VALIDATION_FORMAT:dialect');
    expect(err(() => parseDdlUpload({ sql: 'x', areaName: 'a', fileName: ' ' }))).toBe('400 VALIDATION_FORMAT:fileName');
    expect(err(() => parseDdlUpload({ sql: 'x', areaName: 'a', fileName: 3 }))).toBe('400 VALIDATION_MALFORMED:fileName');
    expect(err(() => parseDdlUpload({ sql: 'x' }))).toBe('400 VALIDATION_REQUIRED_INPUT:areaName');
    expect(err(() => parseDdlUpload({ sql: 'x', target: 'existing_area' }))).toBe('400 VALIDATION_REQUIRED_INPUT:areaId');
    // 글자 수가 아니라 UTF-8 바이트 — 한글 3바이트
    const han = '가'.repeat(Math.floor(DDL_LIMITS.maxBytes / 3) + 1);
    expect(err(() => parseDdlUpload({ sql: han, areaName: 'a' }))).toBe('413 VALIDATION_FILE_TOO_LARGE:sql');
    expect(err(() => parseDdlUpload({ sql: 'a'.repeat(DDL_LIMITS.maxBytes), areaName: 'a' }))).toBe('ok');
  });
});

describe('DDL 올리기 — 멱등 지문(ddlFingerprintBody)', () => {
  it('sql 해시 + 방언 + 정규화한 대상 — 파일 이름은 넣지 않는다, 꼴이 틀린 본문은 그대로', () => {
    const a = ddlFingerprintBody({ sql: 'create table t (a int);', fileName: 'a.sql', areaName: ' 인사 ' });
    const b = ddlFingerprintBody({ sql: 'create table t (a int);', fileName: 'b.sql', areaName: '인사' });
    expect(a).toEqual(b);
    expect(a).toEqual({ fileSha256: createHash('sha256').update('create table t (a int);').digest('hex'), target: 'new_area', areaId: null, areaName: '인사', dialect: null });
    expect(ddlFingerprintBody({ sql: 'create table t (a int);', areaName: '인사', dialect: 'MySQL' })).not.toEqual(a);
    expect(ddlFingerprintBody({ sql: 'x', target: 'existing_area', areaId: AREA.toUpperCase() })).toMatchObject({ target: 'existing_area', areaId: AREA, areaName: null });
    expect(ddlFingerprintBody('raw')).toBe('raw');
    expect(ddlFingerprintBody({ sql: 'x', target: 'bad' })).toEqual({ sql: 'x', target: 'bad' });
  });
});

describe('DDL 올리기 — 표준 판정 · 시스템 막음', () => {
  it('사용 용어면 ok, 아는 사용 단어 조합이면 comb, 모르는 조각이 있으면 unreg', () => {
    const dict = [
      { id: 'w1', kind: 'word', name: '사원', abbr: 'EMP', ver: 1, status: 'active' },
      { id: 'w2', kind: 'word', name: '번호', abbr: 'NO', ver: 1, status: 'active' },
    ] as never;
    const std = stdMarkOf(new Set(['사원번호']), { dict, open: [] });
    expect(std('사원번호')).toBe('ok');
    expect(std('번호사원')).toBe('comb');
    expect(std('직급코드')).toBe('unreg');
  });

  it('대상 시스템 사용 중지 · 삭제 — 409 CONFLICT_STATE(detail.reason system_off · system_deleted)', () => {
    expect(systemOff('off').getStatus()).toBe(409);
    expect(systemOff('off').getResponse()).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'system_off' } });
    expect(systemOff('deleted').getResponse()).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'system_deleted' } });
  });
});
