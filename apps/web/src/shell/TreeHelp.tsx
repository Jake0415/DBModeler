/** 트리 보는 법(목업 app.js #mn-thelp 3208) — 아이콘의 뜻과 준수 상태 색 */
import { DropMenu } from './DropMenu';
import { Icon, type IconName } from './icons';

const ROWS: ReadonlyArray<[IconName, string, string, string]> = [
  ['db', '업무 영역', '시스템 안의 업무 묶음. 버전과 결재(확정)의 단위입니다', '인사관리 · 재무관리 · 회계관리'],
  ['flow', '다이어그램', '같은 영역의 테이블을 목적별로 나눠 그린 ERD', '급여 · 근태 · 휴가'],
  ['table', '테이블(엔터티)', '데이터를 담는 표. 오른쪽 회색 글자가 DB 이름입니다', '사원기본 = EMP_M'],
  ['col', '컬럼(속성)', '테이블의 칸', '사원명 · 입사일자'],
  ['key', '기본키(PK)', '행 하나를 구별하는 값', '사원번호'],
  ['link', 'FK · 관계', '다른 테이블을 가리키는 칸, 테이블 사이의 연결', '부서 → 사원 (소속된다)'],
  ['layers', '서브타입', '한 테이블을 종류별로 나눈 구조', '정규직 · 계약직'],
  ['term', '표준 용어', '표준 사전에 등록된 이름과 영문 약어', '사원번호 = EMP_NO'],
  ['tag', '도메인', '데이터 형식 묶음', '금액N18 · 연월일C8'],
  ['shield', '제약조건', '물리 모드: PK · FK · UK 규칙', 'EMP_M_PK'],
  ['list', '인덱스', '물리 모드: 검색을 빠르게 하는 색인', 'EMP_M_IX01'],
  ['ext', '참조', '다른 영역의 테이블을 조회 전용으로 가져온 것', '회계관리의 은행계좌'],
];

export function TreeHelp() {
  return (
    <DropMenu buttonClass="tadd" menuClass="menu thelp" ariaLabel="트리 보는 법" label={<Icon name="help" size={14} />}>
      {() => (
        <>
          <div className="thelp-h">
            트리 보는 법 <span className="caption muted">예: 통합ERP · 인사관리</span>
          </div>
          {ROWS.map(([ic, name, desc, ex]) => (
            <div key={name} className="thelp-r">
              <span className="tico">
                <Icon name={ic} size={14} />
              </span>
              <div>
                <b>{name}</b>
                <div className="caption">{desc}</div>
                <div className="caption faint">예: {ex}</div>
              </div>
            </div>
          ))}
          <div className="thelp-st">
            <span className="tico ti-ok">
              <Icon name="table" size={14} />
            </span>
            표준 준수
            <span className="tico ti-bad">
              <Icon name="table" size={14} />
            </span>
            미준수 있음(숫자 = 개수)
            <span className="tico ti-ex">
              <Icon name="table" size={14} />
            </span>
            예외 있음
          </div>
        </>
      )}
    </DropMenu>
  );
}
