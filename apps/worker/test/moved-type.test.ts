import { describe, expect, it } from 'vitest';
import type { LogicalType } from '@neodb/domain';
import { physAttrConv } from '../src/intake/plan-context.js';
import { tableDefSheets } from '../src/outputs/table-def.js';

/* T-P3-402 · D-110 1 — 축약명을 옮겨도 모델 문서는 그대로다. 읽는 곳이 옛 축약명을 새 타입으로 잇는다 */
const t = (ab: string, o: Partial<LogicalType> = {}): LogicalType => ({ ab, name: ab, arg: '', kind: 'add', scope: '공통', status: '사용', phys: { Oracle: 'CLOB' }, ...o });
const TYPES = [t('JS', { status: '중지', movedTo: 'JN' }), t('JN', { status: '중지', movedTo: 'JX' }), t('JX'), t('OFF', { status: '중지' })];
const MAP = { JX: [{ lo: null, hi: null, t: 'XMLTYPE' }] };
const attr = (type: string | null) => ({ id: 'a', phys: 'A', name: 'a', type, len: null, scale: null, pk: false, nn: false, desc: '' });

describe('옮긴 축약명 읽기(worker)', () => {
  it('가져오기 관계 판정 — 두 번 옮긴 축약명도 새 타입의 물리 타입, 모르는 · 사용 중지한 타입은 그대로', () => {
    const conv = physAttrConv(TYPES, { code: 'ERP', map: MAP }, 'Oracle');
    expect(['JS', 'JX', 'OFF', 'VARCHAR2', null].map((x) => conv(attr(x) as never).type)).toEqual(['XMLTYPE', 'XMLTYPE', 'OFF', 'VARCHAR2', null]);
  });

  it('테이블 정의서 — 옛 축약명 컬럼에 새 타입의 물리 타입', () => {
    const model = { entities: [{ id: 'e', name: 'e', phys: 'E', attrs: [attr('JS')] }] };
    const [s] = tableDefSheets(model as never, { dbms: 'Oracle', systemCode: 'ERP', types: TYPES, typeMap: MAP, domainName: () => null, privacy: () => null });
    expect(s!.rows[0]![2]).toBe('XMLTYPE');
  });
});
