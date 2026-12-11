import type { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CLIENT_AUDIT_MSG, parseClientAuditEvent } from '../../src/audit/client-audit.service.js';

// T-P3-401 — 가져오기 양식 내려받기(import.template_download · F-1135) 본문. DB 동작은 integration/client-audit-template.test.ts
const thrown = (f: () => unknown) => { try { f(); return null; } catch (e) { return (e as HttpException).getResponse(); } };
const ok = { event: 'import.template_download', system: 'ERP' };

describe('[F-1135] 양식 내려받기 사건 본문', () => {
  it('시스템만 받는다', () => expect(parseClientAuditEvent(ok)).toEqual(ok));
  it('시스템 없음 · 형식 밖은 400', () => {
    for (const system of [undefined, null, '']) expect(thrown(() => parseClientAuditEvent({ ...ok, system }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'system', message: CLIENT_AUDIT_MSG.systemRequired });
    for (const system of ['erp', 'E', 'ERP_1', 'ABCDEFGHIJK', 1, ['ERP'], '전체']) expect(thrown(() => parseClientAuditEvent({ ...ok, system })), String(system)).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'system' });
  });
  it('다른 사건의 칸은 받지 않고, 이 사건의 칸도 다른 사건에 쓸 수 없다', () => {
    for (const k of ['areaId', 'ver', 'unsaved', 'keepWhy', 'scope', 'fileName', 'sys']) expect(thrown(() => parseClientAuditEvent({ ...ok, [k]: 'x' })), k).toMatchObject({ code: 'VALIDATION_MALFORMED', field: k });
    expect(thrown(() => parseClientAuditEvent({ event: 'model.discard_leave', areaId: '0e9b3c1a-1111-4222-8333-444455556666', ver: 1, unsaved: 0, system: 'ERP' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'system' });
    expect(thrown(() => parseClientAuditEvent({ event: 'x.y', system: 'ERP' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'event' });
  });
});
