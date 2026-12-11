/**
 * [양식 내려받기 (.xlsx)] — 목업 import-excel.html 60 ~ 63 · 162 ~ 190 · 224 ~ 231줄(BH-import-excel-005).
 * 파일은 화면이 만든다(‘테이블 설계’ · ‘작성가이드’ 두 시트). 감사 사건 import.template_download가 저장된 뒤에만 내보내고(F-1135 — 인쇄 · ERD 내보내기와 같은 차례), 실패하면 알리고 [다시 시도].
 */
import { useEffect, useRef } from 'react';
import type { System } from '@neodb/api-client';
import { DEFAULT_LOGICAL_TYPES, importTemplateFileName } from '@neodb/domain';
import { defaultTypeRules } from '@neodb/rules';
import { useApi } from '../../context';
import { actorRefused } from '../../session/actor';
import { identityEpochNow } from '../../session/sessionIdentity';
import { useToast } from '../../shell/Toast';
import { dbmsText } from '../datatypes/typeRules';
import { ListError, failText } from '../dictionary/fail';
import { useAuthExit } from '../dictionary/publication';
import { saveBook, type XlsxSheet } from '../model-confirm/xlsxLite';
import { useTypeMap } from '../system/useCatalog';

const FAILED = '양식을 내려받지 못했습니다';
const HEAD = ['테이블 물리명', '테이블 논리명', '테이블 설명', '컬럼 물리명', '컬럼 논리명', '컬럼 타입', '길이', '소수점 자리수', 'PK', '필수', '기본값', '컬럼 설명', '참조 테이블', '참조 컬럼'];
export type SampleTypes = Record<'V' | 'N' | 'T' | 'C', string>;

export function templateSheets(db: string, t: SampleTypes): XlsxSheet[] {
  const DEPT = ['DEPT_M', '부서기본', '조직 부서'];
  const EMP = ['EMP_M', '사원기본', '사원 인적 정보'];
  const ATND = ['ATND_D', '근태내역', '일자별 근태'];
  return [
    {
      name: '테이블 설계',
      rows: [
        HEAD,
        [...DEPT, 'DEPT_CD', '부서코드', t.V, '10', '', 'Y', 'Y', '', '부서 식별 코드', '', ''],
        [...DEPT, 'DEPT_NM', '부서명', t.V, '100', '', '', 'Y', '', '', '', ''],
        [...DEPT, 'UPR_DEPT_CD', '상위부서코드', t.V, '10', '', '', '', '', '상위 부서(자기 참조)', 'DEPT_M', 'DEPT_CD'],
        [...EMP, 'EMP_NO', '사원번호', t.V, '10', '', 'Y', 'Y', '', '', '', ''],
        [...EMP, 'EMP_NM', '사원명', t.V, '100', '', '', 'Y', '', '', '', ''],
        [...EMP, 'DEPT_CD', '부서코드', t.V, '10', '', '', 'Y', '', '소속 부서', 'DEPT_M', 'DEPT_CD'],
        [...EMP, 'HIRE_DATE', '입사일자', t.C, '8', '', '', '', '', '', '', ''],
        [...ATND, 'EMP_NO', '사원번호', t.V, '10', '', 'Y', 'Y', '', '', 'EMP_M', 'EMP_NO'],
        [...ATND, 'ATND_DATE', '근태일자', t.C, '8', '', 'Y', 'Y', '', '', '', ''],
        [...ATND, 'WORK_HR', '근무시간', t.N, '5', '2', '', '', '0', '', '', ''],
        [...ATND, 'REG_DT', '등록일시', t.T, '', '', '', 'Y', '', '', '', ''],
      ],
    },
    {
      name: '작성가이드',
      rows: [
        ['열', '필수', '설명', '예시'],
        ['테이블 물리명', '필수', '모든 행에 반복합니다. 한 테이블의 행은 이어서 씁니다(떨어진 곳에 다시 쓰면 중복)', 'EMP_M'],
        ['테이블 논리명', '', '모든 행에 같은 값으로 반복합니다. 다른 테이블과 겹치면 안 됩니다', '사원기본'],
        ['테이블 설명', '', '모든 행에 같은 값으로 반복합니다', ''],
        ['컬럼 물리명', '필수', '같은 테이블 안에서 겹치면 안 됩니다', 'EMP_NO'],
        ['컬럼 논리명', '필수', '같은 테이블 안에서 겹치면 안 됩니다', '사원번호'],
        ['컬럼 타입', '필수', `이 시스템(${db}) 매핑의 타입을 권합니다`, t.V],
        ['길이', '', 'VARCHAR · CHAR · NUMBER 계열은 권장', '10'],
        ['소수점 자리수', '', '숫자 계열에서', '2'],
        ['PK', '', 'Y = PK 컬럼(빈칸 = 아님)', 'Y'],
        ['필수', '', 'Y = 값이 꼭 있어야 함(DB에서는 NOT NULL), 빈칸 = 필수 아님', 'Y'],
        ['기본값', '', '', '0'],
        ['컬럼 설명', '', '', ''],
        ['참조 테이블', '', '참조 컬럼과 함께. 이 파일 · 대상 영역 · 같은 시스템 다른 영역(확정본)의 테이블', 'DEPT_M'],
        ['참조 컬럼', '', '부모의 PK 컬럼. 부모 PK가 여러 개면 모두 한 행씩', 'DEPT_CD'],
        [],
        ['원칙', '', '한 행 = 한 컬럼. 관계명은 가져온 뒤 ERD에서 입력합니다. 인덱스는 엑셀로 받지 않습니다.', ''],
      ],
    },
  ];
}

export function TemplateButton({ system }: { system: System }) {
  const api = useApi();
  const toast = useToast();
  const map = useTypeMap(system.code);
  /** 이 시스템 매핑의 첫 규칙 — 매핑을 못 읽으면 DBMS 기본 규칙 */
  const of = (ab: string): string => {
    const lt = DEFAULT_LOGICAL_TYPES.find((x) => x.ab === ab)!;
    const r = (map.data?.rules[ab] ?? defaultTypeRules(system.dbms, lt))[0];
    return (r?.t ?? '').replace(/\(.*$/, '').trim().toUpperCase();
  };
  const t: SampleTypes = { V: of('V'), N: of('N'), T: of('T'), C: of('C') };
  const db = dbmsText(system);
  const exit = useAuthExit();
  const busy = useRef(false);
  /** 화면을 떠났거나 다른 시스템으로 바뀜 — 늦게 온 답으로 파일을 내보내지 않는다 */
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const down = async () => {
    if (busy.current || gone.current) return;
    busy.current = true;
    const epoch = identityEpochNow();
    const left = () => gone.current || epoch !== identityEpochNow();
    const fail = (text: string) => toast(text, 'danger', [{ label: '다시 시도', fn: () => void latest.current() }]);
    try {
      const sheets = templateSheets(db, t);
      const r = await api.call('auditClientEvent', { body: { event: 'import.template_download', system: system.code } });
      if (left()) return;
      if (!r.ok) {
        if (exit(r) || actorRefused(r)) return;
        return r.status === 403 ? toast(r.error.message, 'danger') : fail(failText(new ListError(r.status, r.error), FAILED));
      }
      saveBook(importTemplateFileName(system.code), sheets);
      toast('양식을 내려받았습니다 — ‘테이블 설계’ 시트에 한 행씩 쓰세요', 'success');
    } catch {
      if (!left()) fail(FAILED);
    } finally {
      busy.current = false;
    }
  };
  const latest = useRef(down);
  useEffect(() => {
    latest.current = down;
  });
  return (
    <div className="flex u-gap-8 u-mt-8">
      <button type="button" className="btn" id="xi-tpl" disabled={map.isLoading} onClick={() => void down()}>
        양식 내려받기 (.xlsx)
      </button>
      <span className="caption muted" id="xi-tpl-note">
        {map.isLoading ? '' : `예시 타입: ${db} 매핑(${t.V} · ${t.N} · ${t.T})`}
      </span>
    </div>
  );
}
