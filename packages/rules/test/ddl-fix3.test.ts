import { describe, expect, it } from 'vitest';
import { DEFAULT_NAMING_TEMPLATE } from '@neodb/domain';
import { gateB } from '../src/index.js';
import { A, E, input, type MutModel } from './fixtures/ddl/model.js';

/**
 * T-P2-701 수정 3 — 재리뷰 2(Sol) 막는 지적 TP2701-R2-01 회귀 시험.
 * ‘검사함’ 기록 키가 물리명과 표시명을 `|`로 이어 만들어, 서로 다른 입력이 같은 키가 되면 뒤의 무효 식별자가 검사를 건너뛰던 문제.
 */
const msgs = (g: ReturnType<typeof gateB>, id: string) => g.block.filter((f) => f.id === id).map((f) => f.msg);
const ident = (subject: string, name: string) => `${subject}: 식별자 ${name}을(를) Oracle에서 따옴표 없이 쓸 수 없습니다`;

describe('[TP2701-R2-01] 식별자 판정은 값 자체로 — 이어 붙인 키 충돌로 검사를 건너뛰지 않는다', () => {
  it('[OUT-R02][TP2701-R2-01] 범위 밖 FK 부모 — 물리명 P + 표시명 Q|R → S 통과 뒤 물리명 P|Q + 표시명 R → S도 차단', () => {
    // 키가 `${phys}|${subject}`이면 둘 다 'P|Q|R → S'가 된다. FK 이름 템플릿은 부모 이름을 쓰지 않게 해 FK 이름 검사가 대신 막지 않게 한다.
    const pk = (id: string) => A(id, '아이디', 'ID', 'V', 10, { pk: true });
    const m: MutModel = {
      entities: [
        E('c1', 'Q|R', 'C1', [pk('c1a'), A('c1b', '부모', 'PID', 'V', 10)]),
        E('c2', 'R', 'C2', [pk('c2a'), A('c2b', '부모', 'PID', 'V', 10)]),
        E('p1', 'S', 'P', [pk('p1a')]),
        E('p2', 'S', 'P|Q', [pk('p2a')]),
      ],
      relations: [
        { id: 'r1', from: 'p1', to: 'c1', kind: 'nonid', onDelete: 'restrict', fk: [{ child: 'c1b', parent: 'p1a' }] },
        { id: 'r2', from: 'p2', to: 'c2', kind: 'nonid', onDelete: 'restrict', fk: [{ child: 'c2b', parent: 'p2a' }] },
      ],
    };
    const g = gateB(input('Oracle', {
      model: m, naming: { ...DEFAULT_NAMING_TEMPLATE, fk: '%(ChildTable)_FK%(Seq)' },
      opts: { preset: 'create', comments: true, fk: true, scope: 'pick', tables: ['c1', 'c2'] },
    }));
    expect(msgs(g, 'GB-IDENT')).toEqual([ident('R → S', 'P|Q')]);
    // 같은 부모 PK 컬럼(ID)은 유효하므로 그 밖의 차단은 없다
    expect(g.block.map((f) => f.id)).toEqual(['GB-IDENT']);
  });

  it('[OUT-R02][TP2701-R2-01] ALTER 테이블 옛 이름 — A(표시명 B|C) 통과 뒤 A|B(표시명 C)도 차단', () => {
    const t = (id: string, name: string, phys: string) => E(id, name, phys, [A(`${id}a`, '아이디', 'ID', 'V', 10, { pk: true })]);
    const opts = { preset: 'alter' as const, comments: true, fk: true, scope: 'area' as const };
    const g = gateB(input('Oracle', {
      model: { entities: [t('t1', 'B|C', 'N1'), t('t2', 'C', 'N2')], relations: [] },
      base: { entities: [t('t1', 'B|C', 'A'), t('t2', 'C', 'A|B')], relations: [] },
      opts,
    }));
    expect(msgs(g, 'GB-IDENT')).toEqual([ident('C', 'A|B')]);
  });

  it('[OUT-R02][TP2701-R2-01] ALTER 컬럼 옛 이름 — 다른 테이블 사이 키 충돌(A + T.B|C.y ↔ A|T.B + C.y)에서도 차단', () => {
    const t = (id: string, name: string, phys: string, col: string, colPhys: string) => E(id, name, phys, [A(`${id}a`, '아이디', 'ID', 'V', 10, { pk: true }), A(`${id}b`, col, colPhys, 'V', 10)]);
    const opts = { preset: 'alter' as const, comments: true, fk: true, scope: 'area' as const };
    const g = gateB(input('Oracle', {
      model: { entities: [t('t1', 'T', 'T1', 'B|C.y', 'X1'), t('t2', 'C', 'T2', 'y', 'X2')], relations: [] },
      base: { entities: [t('t1', 'T', 'T1', 'B|C.y', 'A'), t('t2', 'C', 'T2', 'y', 'A|T.B')], relations: [] },
      opts,
    }));
    expect(msgs(g, 'GB-IDENT')).toEqual([ident('C.y', 'A|T.B')]);
  });

  it('[OUT-R02][TP2701-R2-01] 같은 무효 식별자가 같은 자리 · 같은 표시명으로 두 번 나오면 진단은 한 번(중복 제거 유지)', () => {
    const pk = (id: string) => A(id, '아이디', 'ID', 'V', 10, { pk: true });
    const m: MutModel = {
      entities: [
        E('c1', '주문', 'C1', [pk('c1a'), A('c1b', '부모1', 'P1', 'V', 10), A('c1c', '부모2', 'P2', 'V', 10)]),
        E('p1', '고객', 'X;Y', [pk('p1a')]),
      ],
      relations: [
        { id: 'r1', from: 'p1', to: 'c1', kind: 'nonid', onDelete: 'restrict', fk: [{ child: 'c1b', parent: 'p1a' }] },
        { id: 'r2', from: 'p1', to: 'c1', kind: 'nonid', onDelete: 'restrict', fk: [{ child: 'c1c', parent: 'p1a' }] },
      ],
    };
    const g = gateB(input('Oracle', {
      model: m, naming: { ...DEFAULT_NAMING_TEMPLATE, fk: '%(ChildTable)_FK%(Seq)' },
      opts: { preset: 'create', comments: true, fk: true, scope: 'pick', tables: ['c1'] },
    }));
    expect(msgs(g, 'GB-IDENT')).toEqual([ident('주문 → 고객', 'X;Y')]);
  });
});
