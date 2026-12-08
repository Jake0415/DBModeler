  T-P2-505 완료 — S-16 흐름 통과 · 제품 차이 4종으로 대조 판정 실패
  요약: S-16 시나리오(엑셀 가져오기 → 표준 맞추기 → 미리보기 → 경합 → 적용 → 다른 사람 같은 판정 → 거부)를 만들어 돌림 — 흐름은 끝까지 되고 권한 거부도 맞지만, 목업 · 계약과 다른 제품 차이 15건(6종)으로 대조 판정 시험 1건 실패.
  결과: succeeded(작업 완료 — 시나리오 판정은 실패: 제품 결함 있음)
  브랜치 · 커밋: Jake0415/t-p2-505 2e33e2d
  바꾼 파일: e2e/scenarios/s16-import-standardize.spec.ts(새) · e2e/scenarios/support.ts(collabEnvProblem · startFixedCollab 추가, gapExpect에 toBeChecked 추가 — 기존 함수 동작은 그대로)
  
  실행 명령(비밀 값 없음, worktree API 4423 · WEB 5423):
  COLLAB_PORT=4523 COLLAB_RPC_URL=http://127.0.0.1:4524 COLLAB_RPC_SECRET_FILE=<worktree>/test-results/s16-collab-rpc.secret npx playwright test e2e/scenarios/s16-import-standardize.spec.ts --workers=1
  (변수가 없으면 beforeAll이 ‘환경: collab RPC 미설정’으로 실패 — skip 아님)
  
  검증(G1):
  - npm run typecheck: 종료 0(이 명령은 e2e를 포함하지 않음 — 따로 tsc로 s16 · support.ts 검사, 오류 0)
  - npm run lint: ESLint No issues(종료 0 — lint 설정이 e2e를 무시함)
  - playwright s16: 통과 7 · 실패 1 · 건너뜀 0(실행 3 · 4회째 같은 결과. 1 · 2회째는 시험 쪽 오류 — 등록일자가 비대상 규칙 행, 모델 화면 로케이터 — 고침)
  - 실패 1 = 파일 끝 ‘목업 · 권한표 · 계약 대조 판정’(앞 단계 차이 모음). 흐름 단계 ①~⑥ 시험 7건은 모두 통과.
  
  추적 ID:
  - S-16 ①②③④⑤⑥ 덮음(시험 제목 [S-16] + 단계 번호).
  - 덮음(시험 통과 + 단언): BH-standardize-016 · 023 · 024 · 025 · 037 · 038 · 039 · 042 · 046 · 047 · 059 · 065 · 066 · 067.
  - 덮었으나 차이(제품): BH-006(배너) · 012 · 013(진단 문구) · 014(미등록 행 제안).
  - 못 덮음: BH-054 진행 띠 — apps/web에 ‘처음 표준화’ 띠 구현이 없고, 띠를 만드는 구현 작업이 배정 목록에 없음(504 지시서에도 없음, S-18 · T-P2-705에서 볼 예정) → 배정 단계로 미룸, 조정자 확인 필요.
  
  단계 표(계정 · 행동 · 기대 · 실제 · 판정):
  ① tmod · 시스템 홈 [+ 업무 영역] → 엑셀로 만들기 → 파일 → 가져오기 → 완료 [표준 맞추기] 클릭 · /standardize?area&from=import&imp 이동 = 통과 / BH-006 엑셀 배너(목업 121줄 ‘엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 2 · 컬럼 8 · 경고 K…’) → 실제 중립 문구 ‘가져오기가 끝나 열었습니다. …’ = 실패(제품 1)
  ② tmod · 판정: API 고객번호 · 고객명 · 주문일자 · 주문금액 = 사전에 있음, 부서코드 = 조합 가능, 빙글코드 · 사원번호 = 미등록 단어 = 통과. 물리명 두 줄(BH-014) · 기본 체크(사전에 있음만, BH-016) · ‘4건 선택’ · ‘4모델 변경 · 0결재 신청 · 0후보 등록 · 3남는 미준수’ · 툴팁 ‘물리명 변경 3건 포함’ · 조합 가능 고르면 ‘1결재 신청 (용어 1)’ · 머리 체크 중간 상태 · 모두 해제 → ‘처리할 행을 고르세요’ + 적용 흐리게 = 통과. 진단 문구 · 미등록 표시 · 미등록 행 제안 = 실패(제품 2 · 3)
  ③ tmod · [선택 적용] → ‘표준 맞추기 적용’ 창(모델 변경 4건 · 물리명 변경 3 · 결재 신청 0건(용어 0) · 후보 등록 0건 · 남는 미준수 3 · 물리명 경고 BH-039 · 되돌리기 안내) = 통과. 다시 [적용] → 200 applied 3 · /model?area= 이동 · 알림 ‘표준 맞추기 — 적용 3건 · 재검토로 남김 1건 · 적용 직전 시점을 작업본 기록에 남겼습니다’(BH-067) · 복귀 안내 ‘남은 할 일 4건’(BH-042 left) · 서버본 CUST_NM · ORDR_AMT(주문일자는 tmodin 값 ORDER_DT) · 모델 화면(새로고침 없이 · 새로 열기, 통합 보기) CUST_NM · ORDR_AMT · ORDER_DT = 통과. API 수 okapply 4→1 · ok 0→3 = 결국 맞음, 단 적용 뒤 첫 읽기가 옛 수인데 fresh · stale false = 실패(제품 4)
  ④ tview · tmodin · 새로 연 화면 칩 수 · 행별 배지 = tmod와 같음, API counts = 적용 응답 counts = 통과(BH-059). 열어 둔 화면(새로고침 없이)은 바뀌지 않음(옛 판정 그대로) — 구현대로 기록.
  ⑤ tmod ‖ tmodin · 미리보기 연 뒤 tmodin이 collab으로 주문일자 물리명 저장 → [적용] → 토스트 ‘적용하기 직전에 다시 보니 그사이 바뀐 대상 1건이 더 있습니다 — 빼 두었으니 …’(BH-066) · 창 유지 · 재검토 배너 ‘열어 둔 사이 바뀐 대상 1건 — 재검토’ · ‘물리명 ORD_DT → ORDER_DT’ · 기본 해제(BH-065) = 통과
  ⑥ 거부 = 통과(아래 대조 표). 거부 뒤 부서코드 판정 · 칩 수 그대로.
  
  계정 3개 대조 표(같은 ERP 영역 / tmodin은 SCM 영역):
  - tmod(ERP 담당 모델러): 배너 없음 · 행 체크 · 처리 선택 · 일괄 줄 · [선택 적용] 있음 · 미리보기 200 · 적용 200 · SCM 목록 403 FORBIDDEN_SCOPE
  - tview(역할 없음): 배너 ‘조회 전용 — 표준 맞추기는 모델러 역할만 할 수 있습니다.’ + [모델로] · 행 체크 · 머리 체크 · 처리 선택 · 일괄 줄 · [선택 적용] DOM 없음(숨김) · 미리보기 403 FORBIDDEN · 적용 403 FORBIDDEN
  - tmodin(SCM — 담당 시스템 아님): 배너 ‘조회 전용 — 내 담당 시스템에 공급망이 없어 조회만 할 수 있습니다. 담당 시스템 추가 요청’(/mypage?req=sys&sys=…) + [모델로] · 편집 요소 DOM 없음 · 미리보기 403 FORBIDDEN_SCOPE · 적용 403 FORBIDDEN_SCOPE · 목록 200(model.view)
  - tmodin(ERP — 담당): 같은 판정 확인 · collab 쓰기 가능(경합 상대)
  
  제품 버그(고치지 않음 — 재현 · 기대 · 실제):
  1) [높음 추정] 엑셀 가져오기 완료 → [표준 맞추기] 배너가 엑셀 문구가 아님(BH-006). 재현: 엑셀 가져오기 완료 화면 [표준 맞추기] 클릭. 기대: 목업 standardize.html 121줄 엑셀 문구(테이블 · 컬럼 · 경고 수). 실제: 중립 문구. 원인 단서: 완료 링크 imp = 엑셀 가져오기 묶음 id(GET /model-imports/{imp} 200)인데, stdAlignList importId는 change batch id로 찾음(apps/api std-align.service.ts importSummary — CB.id) → GET …/std-align?importId=<imp> 의 import = null. 504(FE 링크) ↔ 503b(API) 이음매.
  2) [중간] 진단 문구가 목업과 다름(BH-012 · 013). 기대: 목업 standardize.html 178 · 181줄 — ‘T-HAVE 사전에 있음 <ID>’ · ‘T-COMB 단어 조합 가능 — 용어 신청’ · ‘W-UNREG 미등록 단어 ‘X’’. 실제: ‘T-HAVE 용어 미지정’ · ‘T-COMB 용어 없음’ · ‘W-UNREG 용어 없음’. 또 미등록 행 이름 칸 아랫줄 ‘‘X’ 미등록’(목업 288줄) 없음.
  3) [중간] 미등록 단어 행에 한글이 든 물리명 제안(빙글코드 → ‘빙글_CD’, 사원번호 → ‘사원_NO’). 기대: 목업 181줄 — 미등록 행은 제안 없음(pr term · phys 빈 값) → 값만(BH-014). 실제: 물리명 칸 두 줄로 한글 물리명 제안.
  4) [중간] 적용 직후 목록 머리가 옛 수(okapply 4 · ok 0)를 state fresh · stale false로 돌려줌 — 약 3초 뒤(실행 2회째는 그보다 오래) 맞는 수로 바뀜. 기대: 계약 StdAlignHead.stale ‘머리 세대 < 지금 세대면 stale’ → 화면 ‘판정 갱신 중’. 실제: 최신이라고 표시하며 옛 판정을 보여 줌(재현: 적용 뒤 /model 이동 · 새로 연 표준 맞추기 화면을 바로 열면 칩이 적용 전 수). 3 · 4회째 재현, 1회째는 재현 안 됨(시점 의존).
  
  배정 단계로 미룬 칸: BH-standardize-054 진행 띠(구현 없음 · 구현 작업 배정 없음 — S-18 · T-P2-705 / 조정자 확인).
  
  스크린샷: test-results/s16/01-import-preview-tmod · 01-import-done-tmod · 01-standardize-tmod · 02-judge-tmod · 02-judge-comb-tmod · 03-preview-tmod · 05-review-tmod · 03-applied-model-tmod · 03-applied-model-both-tmod · 03-model-reopen-tmod · 04-live-{tview,tmodin} · 04-reopen-{tview,tmodin} · 06-readonly-tview · 06-scm-readonly-tmodin(.png, 커밋 안 함).
  목업 대비: 지시서의 기준 이미지 e2e/baseline/mockups/standardize__*.png는 저장소에 없음(어디에도 없음) — 나란히 비교하지 못함. 화면 차이는 위 DOM 단언(문구 · 숨김 · 배너)으로 대신 판정.
  
  스스로 정한 것:
  - tmodin도 시드상 ERP 담당이라 같은 영역에서 ‘담당 시스템 아님’이 될 수 없음 → ERP에서는 같은 판정 확인 · 경합 상대로, BH-047 거부는 tadm이 만든 SCM 영역에서 확인.
  - 경합(⑤)은 tmodin의 collab 원자 연산(transactAtomic — 서버 쓰기 검증 경로)으로 대상 속성 물리명만 저장.
  - BH-067 ‘적용 뒤 남는 미준수’는 목업 463줄 알림 문구에 없어 알림에서 단언하지 않고, 모델 화면 복귀 안내(‘남은 할 일 n건’, BH-042 left)로 확인.
  - 등록일자(사전 용어지만 비대상 규칙 X-NA-RULE)는 판정을 단언하지 않고 관찰만.
  - npm run typecheck · lint가 e2e를 포함하지 않아 s16 · support.ts는 임시 tsconfig로 따로 tsc 검사(오류 0).
  
  남은 것 · 위험: 제품 결함 4건(위) — 504 · 503b 쪽 수정 필요. 서버 · collab · 브라우저 모두 끔(포트 4423 · 5423 · 4523 · 4524 듣는 것 없음).
  조정자에게: ① BH-054 진행 띠 구현 배정 공백 확인 ② 버그 1(imp id 종류 불일치)은 FE · BE 어느 쪽을 고칠지 결정 필요 ③ 기본 typecheck · lint가 e2e를 안 봄(followup 후보).
  
  payload: taskId=task_763a09ffa13c dispatchId=ctx_661e02df22fa outcome=succeeded filesModified=e2e/scenarios/s16-import-standardize.spec.ts,e2e/scenarios/support.ts
To give this worker more work: orca orchestration send --to dispatch:ctx_661e02df22fa --subject '...' --body '...'

