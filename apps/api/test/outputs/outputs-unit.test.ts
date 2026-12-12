import { describe, expect, it } from 'vitest';
import { DEFAULT_LOGICAL_TYPES, DEFAULT_NAMING_TEMPLATE, ddlFileName, SNAP_HASH_LABEL_RE } from '@neodb/domain';
import { ddl, domainSecurityLookup, type DdlLine } from '@neodb/rules';
import { modelOfBody, type BasisModel } from '../../src/outputs/basis';
import { complianceOf } from '@neodb/rules';
import { badgeOf, complianceEntities, complianceInput, compliancePolicy, parseBasisQuery, parseDdlQuery, parseDownload } from '../../src/outputs/outputs.service';
import { parseCreate } from '../../src/outputs/exports.service';
import {
  contentDisposition, exportAct, exportWhy, physLineCount, physLineEntities, piiColumns, safeFilePart, scopedEntities, tableDefFileName, toExport, type ExportRow,
} from '../../src/outputs/outputs.sql';

const H = `sha256:${'a'.repeat(64)}`;
const err = (f: () => unknown) => { try { f(); } catch (e) { const r = (e as { getResponse(): { code: string; field?: string } }).getResponse(); return { code: r.code, field: r.field }; } return null; };

const MODEL = modelOfBody({
  entities: [
    { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [
      { id: 'a1', name: '사원번호', phys: 'EMP_NO', type: 'N', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '' },
      { id: 'a2', name: '주민번호', phys: 'RRN', type: 'V', len: 13, scale: null, pk: false, nn: false, dom: 'DOM_PII', desc: '' },
      { id: 'a3', name: '전화', phys: 'TEL', type: 'V', len: 20, scale: null, pk: false, nn: false, dom: '전화번호', desc: '' },
    ] },
    { id: 'e2', name: '부서', phys: 'DEPT', desc: '', ref: null, attrs: [{ id: 'b1', name: '부서번호', phys: 'DEPT_NO', type: 'N', len: 4, scale: null, pk: true, nn: true, dom: null, desc: '' }] },
    { id: 'r1', name: '참조', phys: 'REF_T', desc: '', ref: { area: 'x', id: 'y' }, attrs: [{ id: 'c1', name: 'x', phys: 'X', type: 'N', len: 1, scale: null, pk: true, nn: true, dom: 'DOM_PII', desc: '' }] },
  ],
  relations: [],
  // ok 표시는 연결 용어 id가 있어야 유효(TPG6F29-R1-03 — rules complianceMarkOf)
  extra: { attrs: { a1: { s: 'ok', term: 't1' }, a2: { s: 'unreg' }, a3: { s: 'na' } } },
});

describe('[OUT-R04] 물리 줄 · 파일 이름 · 머리', () => {
  it('[BH-ddl-022] F-413 — 물리 줄 수 = sql을 \\n으로 나눈 수, 줄별 엔터티는 개행이 든 DdlLine을 그 수만큼 펼친다', () => {
    const lines: DdlLine[] = [{ text: '-- 머리', kind: 'comment' }, { text: 'CREATE TABLE A (\n  X NUMBER\n);', kind: 'stmt', entityId: 'e1' }, { text: '', kind: 'comment' }];
    const sql = lines.map((l) => l.text).join('\n');
    expect(lines.length).toBe(3);
    expect(physLineCount(sql)).toBe(5);
    expect(physLineEntities(lines)).toEqual([null, 'e1', 'e1', 'e1', null]);
  });

  it('[BH-ddl-022] 실제 rules ddl() 결과에서도 줄별 엔터티 길이 = 물리 줄 수', () => {
    const r = ddl({
      model: MODEL, dbms: 'Oracle', schema: 'ERP', types: DEFAULT_LOGICAL_TYPES, naming: DEFAULT_NAMING_TEMPLATE,
      opts: { preset: 'create', scope: 'area', comments: true, fk: true },
      header: { system: 'ERP', area: '주문\n관리', badge: 'v1 확정본', provenance: { kind: 'confirmed', ver: 1, docId: null, snapshotHash: H } },
    });
    expect(physLineEntities(r.lines).length).toBe(physLineCount(r.text));
    expect(physLineEntities(r.lines)).toContain('e1');
  });

  it('[BH-ddl-023] 파일 이름 — 경로 글자는 _, DDL은 ddlFileName(_REVIEW · _ALTER), 정의서는 목업 205줄 꼴(검토용)', () => {
    expect(safeFilePart('주문/관리:*?')).toBe('주문_관리_');
    expect(safeFilePart('  ')).toBe('_');
    expect(ddlFileName({ schema: 'ERP', area: safeFilePart('주문 관리'), ver: 3, basis: 'review', preset: 'alter' })).toBe('ERP_주문 관리_v3_REVIEW_ALTER.sql');
    expect(tableDefFileName({ area: '주문관리', ver: 3, basis: 'confirmed' })).toBe('주문관리_테이블 정의서_v3.xlsx');
    expect(tableDefFileName({ area: '주문관리', ver: 4, basis: 'review' })).toBe('주문관리_테이블 정의서_v4_검토용.xlsx');
  });

  it('[BH-ddl-023] Content-Disposition — ASCII 대체 filename + UTF-8 filename*(한글 · 따옴표 · 괄호)', () => {
    const d = contentDisposition('ERP_주문 "관리"(1).sql');
    expect(d).toBe(`attachment; filename="ERP___ ____(1).sql"; filename*=UTF-8''ERP_%EC%A3%BC%EB%AC%B8%20%22%EA%B4%80%EB%A6%AC%22%281%29.sql`);
    expect(decodeURIComponent(d.split("UTF-8''")[1]!)).toBe('ERP_주문 "관리"(1).sql');
  });

  it('[BH-ddl-036] 머리 배지 — 확정본(문서 있음 · 없음) · 작업본 · 제출 사본(검토용) · 반려/회수', () => {
    expect(badgeOf({ kind: 'confirmed', ver: 3, docId: 'AP-1' })).toBe('v3 확정본 · AP-1');
    expect(badgeOf({ kind: 'confirmed', ver: 3, docId: null })).toBe('v3 확정본');
    expect(badgeOf({ kind: 'work', ver: 4, docId: null })).toBe('v4 작업본');
    expect(badgeOf({ kind: 'review', ver: 4, docId: 'RQ-2' })).toBe('v4 제출 사본 · RQ-2 — 검토용');
    expect(badgeOf({ kind: 'ended', ver: 4, docId: 'RQ-0' })).toBe('v4 제출 사본 · RQ-0');
  });
});

describe('[R-14] 감사 문구 · 개인정보 컬럼', () => {
  it('[R-14][BH-ddl-023] why — 목업 337줄 꼴(결재 문서 · 문서 없는 확정본 · 검토용 · 개인정보 사유)', () => {
    expect(exportWhy({ system: 'ERP 시스템', lines: 12, ver: 3, basis: 'confirmed', docId: 'AP-1', hash: H, pii: 0, reason: null })).toBe(`ERP 시스템 · 12줄 · 결재 AP-1 · 스냅숏 ${H}`);
    expect(exportWhy({ system: 'ERP 시스템', lines: 12, ver: 3, basis: 'confirmed', docId: null, hash: H, pii: 0, reason: null })).toBe(`ERP 시스템 · 12줄 · v3 확정본 · 결재 문서 기록 없음 · 스냅숏 ${H}`);
    expect(exportWhy({ system: 'ERP 시스템', lines: null, ver: 4, basis: 'review', docId: 'RQ-2', hash: H, pii: 2, reason: '감리 제출' }))
      .toBe(`ERP 시스템 · v4 제출 사본 · 결재 RQ-2 — 검토용 · 스냅숏 ${H} · 개인정보 2개 · 사유 감리 제출`);
    expect(exportAct('table_def', 'review')).toBe('내려받기 — 테이블 정의서 (검토용)');
  });

  it('[R-14] 개인정보 컬럼 = 도메인 id · 이름이 개인정보인 속성(범위 안 · 참조 사본 제외), <테이블>.<컬럼>', () => {
    const look = domainSecurityLookup([{ id: 'DOM_PII', name: '주민등록번호', personal: true, encrypted: false }]);
    expect(piiColumns(scopedEntities(MODEL, 'area', []), look)).toEqual(['EMP.RRN']);
    expect(piiColumns(scopedEntities(MODEL, 'pick', ['e2']), look)).toEqual([]);
    expect(piiColumns(scopedEntities(MODEL, 'area', []), domainSecurityLookup([{ id: 'D-T', name: '전화번호', personal: true, encrypted: false }]))).toEqual(['EMP.TEL']);
  });

  it('[R-14] T-P3-804 — 암호화 표시만 있는 옛 속성 · 도메인은 세지 않고, 직접 지정(sec 객체)은 센다', () => {
    const at = (id: string, phys: string, o: object) => ({ id, name: phys, phys, type: 'V', len: 1, scale: null, pk: false, nn: false, dom: null, desc: '', ...o });
    const m = modelOfBody({ entities: [{ id: 'e', name: 'e', phys: 'E', desc: '', ref: null, attrs: [
      at('a', 'A', { sec: '암호화 대상' }), at('b', 'B', { dom: 'D-E' }), at('c', 'C', { dom: 'D-E', sec: { kind: 'sensitive', enc: null, basis: null, why: '건강 정보' } }),
    ] }], relations: [] });
    expect(piiColumns(scopedEntities(m, 'area', []), domainSecurityLookup([{ id: 'D-E', name: '암호', personal: false, encrypted: true }]))).toEqual(['E.C']);
  });

  it('[R-14] TP3502-02 — 직접 지정(속성 자체 sec) · 도메인 상속을 같은 판정으로 센다(worker 개인정보 컬럼 목록과 같은 고정 입력 · 같은 결과)', () => {
    // 같은 고정 입력이 apps/worker/test/outputs/generators.test.ts PII_SAME에도 있다 — 두 쪽 결과(열 목록)가 같아야 한다
    const PII_SAME = modelOfBody({ entities: [
      { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [
        { id: 'a1', name: '사원번호', phys: 'EMP_NO', type: 'N', len: 6, scale: null, pk: true, nn: true, dom: null, desc: '' },
        { id: 'a2', name: '주민번호', phys: 'RRN', type: 'V', len: 13, scale: null, pk: false, nn: false, dom: 'DOM_PII', desc: '' },
        { id: 'a3', name: '사원명', phys: 'EMP_NM', type: 'V', len: 100, scale: null, pk: false, nn: false, dom: '성명', desc: '' },
        { id: 'a4', name: '요청고객명', phys: 'REQ_CUST_NM', type: 'V', len: 100, scale: null, pk: false, nn: false, dom: null, desc: '', sec: '개인정보', secReason: '대외 연계' },
        { id: 'a5', name: '카드번호', phys: 'CARD_NO', type: 'V', len: 20, scale: null, pk: false, nn: false, dom: null, desc: '', sec: '개인정보', enc: '단방향(SHA-256)' },
        { id: 'a6', name: '지운칸', phys: 'GONE', type: 'V', len: 1, scale: null, pk: false, nn: false, dom: null, desc: '', sec: '개인정보', del: { at: 'x' } },
        { id: 'a7', name: '빈지정', phys: 'NOSEC', type: 'V', len: 1, scale: null, pk: false, nn: false, dom: null, desc: '', sec: '' },
      ] },
    ], relations: [] });
    const dom = (id: string, name: string) => ({ id, name, personal: true, encrypted: false });
    expect(piiColumns(scopedEntities(PII_SAME, 'area', []), domainSecurityLookup([dom('DOM_PII', '주민등록번호'), dom('DOM_NM', '성명')])))
      .toEqual(['EMP.RRN', 'EMP.EMP_NM', 'EMP.REQ_CUST_NM', 'EMP.CARD_NO']);
  });
});

/** 엔터티별 판정을 속성 id로 편 값(시험 자료는 속성 id가 겹치지 않는다) */
const judgeOf = (m: BasisModel) => Object.assign({}, ...Object.values(complianceInput(m).byEnt)) as Record<string, { s: string }>;
describe('[MD-55][ST-R08] 준수율 — 판정 출처 · 엔터티별', () => {
  it('[MD-55] 판정 = 사본 본문 extra.attrs[].s만(501 투영 전) — 없으면 빈 판정', () => {
    expect(judgeOf(MODEL)).toEqual({ a1: { s: 'ok' }, a2: { s: 'unreg' }, a3: { s: 'na' } });
    expect(judgeOf(modelOfBody({ entities: [] }))).toEqual({});
  });

  it('[ST-R08][MD-54] 작업본 스냅샷(toSnapshot — extra 없음)은 속성 · 엔터티 표시(s · term)를 판정으로 읽는다(F-780 · D-089) — 모델 화면과 같은 값', () => {
    const snap = modelOfBody({
      entities: [{ id: 'e', name: '고객', phys: 'G16R_CUST_M', desc: '', ref: null, attrs: [
        { id: 'k1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '', s: 'ok', term: 't1' },
        { id: 'k2', name: '고객명', phys: 'CUST_NM', type: 'V', len: 50, scale: null, pk: false, nn: false, dom: null, desc: '' },
        { id: 'k3', name: '등록일자', phys: 'REG_YMD', type: 'V', len: 8, scale: null, pk: false, nn: false, dom: null, desc: '' },
      ] }],
      relations: [],
    });
    expect(judgeOf(snap)).toEqual({ k1: { s: 'ok' } });
    const pol = compliancePolicy({ code: 'ERP', name: 'ERP', dbms: 'Oracle', dbmsVersion: '', schemaName: 'ERP', namingTemplateId: 'default', namingTemplateVer: 1 });
    // 엔터티 용어 미지정(MD-54) + 속성 3(표준 1) → 1 / 4 = 25% · 미준수 3
    expect(complianceOf(complianceInput(snap).model, {}, pol, undefined, { byEnt: complianceInput(snap).byEnt })).toMatchObject({ rate: 25, bad: 3, tot: 4 });
    const linked = modelOfBody({ ...snap, entities: [{ ...snap.entities[0]!, term: 'et1' }] } as unknown as Record<string, unknown>);
    expect(complianceOf(complianceInput(linked).model, {}, pol, undefined, { byEnt: complianceInput(linked).byEnt })).toMatchObject({ rate: 50, bad: 2 });
    // 본문 extra가 있으면 문서 표시를 그 위에 덮는다(신청 검증 checkModelOf와 같은 병합)
    expect(judgeOf(MODEL)).toEqual({ a1: { s: 'ok' }, a2: { s: 'unreg' }, a3: { s: 'na' } });
  });

  it('[ST-R08] 엔터티별 대상 · 미준수 · 위반 바로가기(참조 사본 제외, 이름 순) — 속성만 센다', () => {
    const pol = compliancePolicy({ code: 'ERP', name: 'ERP', dbms: 'Oracle', dbmsVersion: '', schemaName: 'ERP', namingTemplateId: 'default', namingTemplateVer: 1 });
    const ents = complianceEntities(complianceInput(MODEL), pol);
    expect(ents.map((e) => e.name)).toEqual(['부서', '사원']);
    const emp = ents.find((e) => e.entityId === 'e1')!;
    expect(emp).toMatchObject({ phys: 'EMP', tot: 2, bad: 1, violations: [{ entityId: 'e1', attrId: 'a2' }] });
    // 판정 없는 부서번호 = 미준수(rules 규칙)
    expect(ents.find((e) => e.entityId === 'e2')).toMatchObject({ tot: 1, bad: 1, violations: [{ entityId: 'e2', attrId: 'b1' }] });
  });

  it('[MD-55] 이전 판(legacy) 빈 제출본 → 빈 모델', () => {
    const m: BasisModel = modelOfBody({});
    expect(m.entities).toEqual([]);
    expect(m.relations).toEqual([]);
  });
});

describe('[OUT-R04] 입력 검사(400)', () => {
  it('[BH-ddl-033] 쿼리 — 모르는 enum · 숫자 아닌 ver · 긴 snap = VALIDATION_FORMAT, 기본값', () => {
    expect(parseDdlQuery({})).toEqual({ basis: {}, opts: { preset: 'create', scope: 'area', tables: [], comments: true, fk: true } });
    expect(parseDdlQuery({ basis: 'confirmed', ver: '3', tables: 'e1, e2,', comments: 'false', scope: 'pick', preset: 'alter', fk: 'false' }))
      .toEqual({ basis: { basis: 'confirmed', ver: 3 }, opts: { preset: 'alter', scope: 'pick', tables: ['e1', 'e2'], comments: false, fk: false } });
    expect(err(() => parseBasisQuery({ basis: 'x' }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'basis' });
    expect(err(() => parseBasisQuery({ ver: '0' }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'ver' });
    expect(err(() => parseBasisQuery({ snap: 'x'.repeat(65) }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'snap' });
    expect(err(() => parseDdlQuery({ fk: 'yes' }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'fk' });
    expect(err(() => parseDdlQuery({ preset: ['a', 'b'] }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'preset' });
  });

  it('[BH-ddl-039] 내려받기 본문 — 필수 · 모르는 칸 · 타입 = MALFORMED, 해시 꼴(64자) · enum = FORMAT, 사유는 다듬는다', () => {
    const ok = { preset: 'create', scope: 'area', expectedHash: H };
    expect(parseDownload({ ...ok, reason: '  감리  ', snap: 'AP-1' })).toMatchObject({ basis: { snap: 'AP-1' }, expectedHash: H, reason: '감리' });
    expect(err(() => parseDownload(null))).toEqual({ code: 'VALIDATION_MALFORMED', field: undefined });
    expect(err(() => parseDownload({ ...ok, extra: 1 }))).toEqual({ code: 'VALIDATION_MALFORMED', field: 'extra' });
    expect(err(() => parseDownload({ scope: 'area', expectedHash: H }))).toEqual({ code: 'VALIDATION_MALFORMED', field: 'preset' });
    expect(err(() => parseDownload({ ...ok, expectedHash: 'sha256:9f2c41d0' }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'expectedHash' });
    expect(err(() => parseDownload({ ...ok, preset: 'drop' }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'preset' });
    expect(err(() => parseDownload({ ...ok, tables: [1] }))).toEqual({ code: 'VALIDATION_MALFORMED', field: 'tables' });
    expect(err(() => parseDownload({ ...ok, ver: 0 }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'ver' });
    expect(err(() => parseDownload({ ...ok, comments: 'x' }))).toEqual({ code: 'VALIDATION_MALFORMED', field: 'comments' });
  });

  it('[OUT-R04] 만들기 본문 — worker 종류(T-P3-502: table_def 밖 종류는 exports-p3.test.ts), ddl은 400', () => {
    expect(parseCreate({ kind: 'table_def', basis: 'confirmed', ver: 2, reason: ' r ' })).toEqual({ basis: { basis: 'confirmed', ver: 2 }, x: { kind: 'table_def', reason: ' r ' }, reason: 'r', template: 'org', cover: true }); // 양식 · 표지 기본값(T-P4-001 계약 · BH-outputs-019)
    expect(parseCreate({ kind: 'table_def', template: 'basic', cover: false })).toMatchObject({ template: 'basic', cover: false });
    expect(err(() => parseCreate({ kind: 'table_def', template: 'x' }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'template' });
    expect(err(() => parseCreate({ kind: 'table_def', cover: 1 }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'cover' });
    expect(err(() => parseCreate({}))).toEqual({ code: 'VALIDATION_MALFORMED', field: 'kind' });
    expect(err(() => parseCreate({ kind: 'ddl' }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'kind' });
    expect(err(() => parseCreate({ kind: 'table_def', x: 1 }))).toEqual({ code: 'VALIDATION_MALFORMED', field: 'x' });
    expect(err(() => parseCreate([]))).toEqual({ code: 'VALIDATION_MALFORMED', field: undefined });
  });
});

describe('[OUT-R04] 행 → 응답', () => {
  it('[OUT-R04] F-432 — 응답 해시는 늘 sha256: + 64자, piiCols는 개수, byName은 있을 때만', () => {
    const row = {
      id: 'x', kind: 'ddl', systemCode: 'ERP', areaId: 'a', ver: 1, basisKind: 'confirmed', docId: 'AP-1', snapshotId: 's', snapshotHash: 'b'.repeat(64), dbms: 'Oracle',
      preset: 'create', options: {}, typeRulesVer: 0, namingTemplateId: 'default', namingTemplateVer: 1, rendererVer: 1, fileKey: null, fileName: 'f.sql',
      fileSha256: 'c'.repeat(64), bytes: 3, lineCount: 1, piiCols: ['A.B', 'A.C'], reason: 'r', by: 'tmod', at: new Date('2026-12-08T00:00:00Z'), status: 'done',
      format: null, entityIds: [], renderMeta: null, renderNonce: null,
    } as ExportRow;
    const d = toExport(row, '시험', null);
    expect(d.snapshotHash).toMatch(SNAP_HASH_LABEL_RE);
    expect(d).toMatchObject({ piiCols: 2, docId: null, byName: '시험', namingTemplate: { id: 'default', ver: 1 }, at: '2026-12-08T00:00:00.000Z' });
    expect('fileKey' in d).toBe(false);
    expect('byName' in toExport(row, undefined)).toBe(false);
  });
});
