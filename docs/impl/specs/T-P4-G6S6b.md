# T-P4-G6S6 이어서(처음 회차 계속) — 메모리 부족으로 멈춘 나머지

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-110, 브랜치 Jake0415/t-p4-g6s6(a5dd62ac 위에 이어서). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 회차 처음(이어서). **E2E는 여유 메모리 5GB 이상일 때만 — 모자라면 기다렸다가 돌린다(다른 작업자 5명이 함께 돈다).**
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 이미 한 것(a5dd62ac — 다시 하지 않는다)
- BH-login-038 경합(p4-204 · system-p3cov-b) · BH-login-041 fixme 풀기 · MS-audit-1 · login-3 · mypage-1 ~ 3 · settings-2 · 3 fixme 풀기 · MS-settings-1 fixme 사유(제품 결함) · 새 p4-g6s6-std-common(BH-std-common-004 ~ 008 · 034) · p4-g6s6-notify-cand(MD-27 · MD-43) · F-1499 p4-matrix.

## 이번에 할 것
1. p4-g6s6-notify-cand · p4-g6s6-std-common 마지막 실행(각 --workers=1) — 통과 수 확인.
2. F-1497 R-26 잠금 재검사(모델 검증을 통과하는 가져오기 자료를 API로 만든다).
3. 아래 행 목록에서 아직 남은 것: BH-mypage-066 ~ 072 fixme · BH-login-004 · 006 · 013 fixme · BH-_shell-029 · 077 · 089 · 103 fixme · MD-21 · MD-25 fixme · R-06 fixme · BH-candidates-022 단위만 · F-1274 · F-1283 · F-1284 남은 행. 기능이 들어와 풀 수 있는 것은 풀고, 아니면 사유를 맞게 고친다.

## 공통
- 관문 실행 결과: main 체크아웃의 .trace/runs/2026-12-14T09-51-54-085Z(main 1fb492db, 관문 DB neodb_gate — playwright.json · vitest.json에 실패 내용 · 첨부). 읽기만 한다. 실패 판단은 이 결과의 오류 · 첨부로 시작한다.
- 관문은 전체 시험을 한 DB(neodb_gate)에서 차례로 돈다. 단독으로 통과하는 시험이면 **앞 시험이 남긴 설정 · 자료(인증 방식 · 자기 승인 · 결재 정책 · 역할 등)에 기대거나 그것을 되돌리지 않는 것**이 원인일 수 있다 — 시험이 쓰는 설정을 시작할 때 맞추고 끝날 때 되돌리게 고친다(단언은 약하게 하지 않는다).
- 시험 기대가 목업(docs/ux/mockups · assets/app.js)과 다르면 목업을 따른다(예: 결재 이력 ‘최종 승인’ → 목업 문구 ‘기관 담당자 승인’). 제품이 목업과 다르면 제품을 고친다(허용 범위 안에서) — 판단 근거(목업 파일:줄)를 보고에 적는다.
- 만들 수 없는 행(화면 · API가 아직 없음)은 단언을 약하게 남기지 말고 test.fixme(사유)로 두고 보고한다. 단위 시험만 있는 행은 화면 동작이면 E2E를 쓴다.
- 새 E2E 파일 이름은 e2e/behaviors/p4-g6<묶음>-*.spec.ts. 추적 태그는 [행 ID]를 시험 제목에.

## 고칠 것
- 아래 행: fixme를 풀 수 있게 된 것(기능이 P4에서 들어옴)은 풀어서 통과시키고, 단위만 행은 E2E로 덮는다. states/mockup-states의 MS-* fixme는 이제 화면이 있으면 풀기.
- BH-login-038 실패(p4-204-mypage.spec.ts:549 시작 화면 = 최근 업무 영역) — 원인 가르고 고침.
- [속도] F-1274(G6F4 시간 상한 행) · F-1283(fixme 13행) · F-1284(단위만 · 시험 없음) · F-1497(R-26 잠금 재검사 — 모델 검증을 통과하는 가져오기 자료를 시험이 API로 만든다) · F-1499(tadm admin.confirm 칸 — 두 번째 관리자 계정을 시드 없이 만들 수 없으면 사유 정리 · 보고).
- 하지 않음(D-156): F-1271 · F-1272 · F-1273(엑셀 applyScope · baseline API · 124 재현 — 새 계약이 필요한 제품 기능, P5로 미룸). BH-excel-import-003 · 052 · 124 행은 그대로 둔다. dict-batch-perf의 건너뜀(023 · 036 · 038 · 039 · 058)은 G6S2가 성능 시험을 고치면 풀린다 — 손대지 않는다.

### 실패한 시험(첫 오류)
- behaviors/p4-204-mypage.spec.ts:549 failed :: Error: expect(page).toHaveURL(expected) failed / Expected: predicate to succeed / Received: "http://localhost:5173/model?area=b8a50353-6266-4a6c-acee-9b7024165ada" / Timeout:  5000ms

### 통과하지 않은 추적 행
- BH-login-038 | P4 | 실패 | 로그인 성공 뒤 이동 · 로그인 성공 · 안전한 from 없음 · 시작 화면 설정 = ‘최근 업무 영역’ → 최근 업무 영역이 있으면 model.html?area
- MS-settings-1 | P4 | 건너뜀 · fixme | 설정(기관 · 사업 · 시스템 · 사용자 · 역할) — 기관(이데이터 Admin)
- MS-settings-2 | P4 | 건너뜀 · fixme | 설정(기관 · 사업 · 시스템 · 사용자 · 역할) — 시스템
- MS-settings-3 | P4 | 건너뜀 · fixme | 설정(기관 · 사업 · 시스템 · 사용자 · 역할) — Admin 아님 → 403
- MD-21 | P2 | 건너뜀 · fixme | 회수·재신청
- MD-25 | P2 | 건너뜀 · fixme | 자기 승인 (v1.1)
- MD-27 | P3 | 단위 테스트만(E2E 없음) | 알림 (v1.1)
- MD-43 | P3 | 단위 테스트만(E2E 없음) | 후보 승인
- R-06 | P2 | 건너뜀 · fixme | canUserAct · approversFor · lineGaps · 대기함 · 알림이 자기 승인 정책을 함께 본다. 비허용이면 자기 신청은 대기함 · 알림에 뜨
- MS-audit-1 | P4 | 건너뜀 · fixme | 감사 로그 — DA로 보기
- MS-login-3 | P4 | 건너뜀 · fixme | 로그인 — SSO 실패
- MS-mypage-1 | P4 | 건너뜀 · fixme | 마이페이지 · 사용자 메뉴 — 프로필
- MS-mypage-2 | P4 | 건너뜀 · fixme | 마이페이지 · 사용자 메뉴 — 내 신청
- MS-mypage-3 | P4 | 건너뜀 · fixme | 마이페이지 · 사용자 메뉴 — 알림 설정
- BH-_shell-029 | P3 | 건너뜀 · fixme | 상단 바 · 바구니 · dict.request 권한이 없을 때 → 바구니 아이콘이 보이지 않음
- BH-_shell-077 | P4 | 건너뜀 · fixme | 표시 설정 · 마이페이지에서 고른 표 밀도 · 테마 → 모든 화면에서 저장된 표 밀도(촘촘 32 · 기본 36 · 넓게 44) · 테마로 그려짐
- BH-_shell-089 | P3 | 건너뜀 · fixme | 모델 트리 · 트리 그려짐 → 업무 영역 › 다이어그램 · 엔터티(6개 넘고 종류가 둘 이상이면 기준 정보 · 거래 · 이력 · 코드 묶음) · 다른 영역에서 참
- BH-_shell-103 | P3 | 건너뜀 · fixme | 모델 트리 · 엔터티 행 끌기 → 모델 캔버스에 놓으면 같은 영역은 지금 보기에 배치, 다른 영역은 참조로 추가(모델 화면이 처리)
- BH-candidates-022 | P3 | 단위 테스트만(E2E 없음) | 상세 패널 · 하단 · 임시 비밀번호 상태의 DA가 후보 선택 → [반려] · [{종류} 신청으로 전환]이 흐려지고(aria-disabled) ‘임시 비밀번호를
- BH-excel-import-003 | P3 | 단위 테스트만(E2E 없음) | 1단계 · 가져오는 방식 · 카드 ‘편집용 파일 다시 올리기’ 클릭(기본 선택) → 숨김 열(항목 ID·버전·기준본)로 바뀐 것만 찾는 왕복 방식 선택. 2단계
- BH-excel-import-023 | P3 | 건너뜀 · fixme | 2단계 · 파일 검사 · 10만 행 넘는 파일 올림 → 오류 배너 ‘올릴 수 없습니다 — {n}행 · 상한 10만 행을 넘었습니다(파일 {크기}). 시트를 나누거
- BH-excel-import-036 | P3 | 건너뜀 · fixme | 4단계 · 검증·비교 · 검증 진행 중(자동) → 진행 막대(%) · ‘{n} / {N}행 확인 · {p}% · {단계}’ 문구 · 단계 표시(입력 형식 → 업무
- BH-excel-import-038 | P3 | 건너뜀 · fixme | 4단계 · 검증·비교 · 버튼 ‘취소’ 클릭 → 검증을 멈추고 3단계로 돌아감, 토스트 ‘검증을 취소했습니다 — 열 매핑으로 돌아왔습니다(저장한 것 없음)’
- BH-excel-import-039 | P3 | 건너뜀 · fixme | 하단 바 · 4단계 진행 중 → [이전] · [다음] 흐리게, 안내 ‘검증이 끝나면 결과 검토로 넘어갑니다’
- BH-excel-import-052 | P3 | 단위 테스트만(E2E 없음) | 5단계 · 도구 줄 · 필터를 걸어 내려받은 기준본으로 올렸을 때(자동) → ‘기준본 {ID} 범위({범위}) 밖 n행은 비교·신청에서 뺐습니다’ 안내. 빠짐 판
- BH-excel-import-058 | P3 | 건너뜀 · fixme | 5단계 · 결과 표 · 결과 표시(자동) → 행마다 원본 행 · 상태 배지(신규 · 변경 · 동일 · 같은 내용 결재 중 · 다른 내용 결재 중 · 버전 충돌 ·
- BH-excel-import-124 | P3 | 테스트 없음 | 6단계 · 신청 · [신청] 시 진행 중인 다른 신청과 겹침 → 토스트 ‘진행 중인 다른 신청과 겹치는 행이 있습니다 — {항목}. 결과 검토에서 그 행을 다시
- BH-login-004 | P4 | 건너뜀 · fixme | 배너 · 주소에 ?fail=1(SSO 실패로 돌아옴) → 빨간 배너 ‘SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.’
- BH-login-006 | P1 | 건너뜀 · fixme | 배너 · 주소에 ?revoked=1 → 안내 배너 ‘계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.’
- BH-login-013 | P1 | 건너뜀 · fixme | 로그인 폼 · 계정 상태 · 비밀번호는 맞지만 계정이 사용 중지 → ‘사용이 중지된 계정입니다. 관리자에게 문의하세요’
- BH-login-041 | P4 | 건너뜀 · fixme | 로그인 성공 뒤 이동 · 로그인 성공 · 안전한 from 없음 · 시작 화면 설정 = ‘결재함’ → approvals.html 로 이동
- BH-mypage-066 | P4 | 건너뜀 · fixme | 복구 사본 · 표 · 탭 열기(recoveryList()에 사본이 있을 때) → 표 ‘업무 영역 · 버전 · 보관 시각(YYYY-MM-DD HH:mm) · 편집
- BH-mypage-067 | P4 | 건너뜀 · fixme | 복구 사본 · 빈 상태 · 보관된 사본이 없을 때 → ‘이 브라우저에 보관된 복구 사본이 없습니다 — 서버에 저장되지 않은 편집이 생기면 여기에 보관됩니다’
- BH-mypage-068 | P4 | 건너뜀 · fixme | 복구 사본 · 행 · [모델에서 열기] 클릭(보관 중 · 적용 불가 행) → model.html?area={영역}&recover=1로 이동 — 모델 화면이 사본을
- BH-mypage-069 | P4 | 건너뜀 · fixme | 복구 사본 · 행 · [지우기] 클릭 → 확인 창 ‘복구 사본 지우기’ — ‘{영역} v{버전} · {보관 시각} 보관 · 편집 n건의 복구 사본을 이 브라우저에
- BH-mypage-070 | P4 | 건너뜀 · fixme | 복구 사본 · 다른 탭에서 사본이 생기거나 지워진 뒤 이 창으로 돌아옴 → 창에 초점이 오면 목록을 다시 읽는다
- BH-mypage-071 | P4 | 건너뜀 · fixme | 복구 사본 목록 · [모델에서 열기] → 고른 사본의 키를 주소에 담아 연다 — 같은 영역 · 버전에 사본이 둘이어도 고른 것이 열림(‘같은 버전 사본 i/n’
- BH-mypage-072 | P4 | 건너뜀 · fixme | 복구 사본 목록 · 목록에 들어올 때 → 내 만료 사본(30일 지남 · 그 버전 확정)을 정리하고 ‘만료된 복구 사본 n개(30일 지남 · 그 버전 확정)를 정리
- BH-mypage-073 | P4 | 건너뜀 · fixme | 복구 사본 목록 · [지우기] — 지금 로그인한 사람의 사본이 아닐 때(다른 탭에서 계정이 바뀜) → 지우지 않고 ‘복구 사본을 지우지 못했습니다. 지금 로그인한
- BH-std-common-004 | P3 | 단위 테스트만(E2E 없음) | 행정표준코드 목록 · 목록을 볼 때 → 공통 행정표준코드만 코드명(신청 중이면 ‘신청 중’) · 영문 · 도메인 · 코드값 수(원문 일부면 ‘원문 일부’, 보완을
- BH-std-common-005 | P3 | 단위 테스트만(E2E 없음) | 행정표준코드 목록 · 검색어 입력 → 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어를 칸별로(초성 · 여러 단어 · 띄어쓰기 무시) 찾아 바로 바뀜
- BH-std-common-006 | P3 | 단위 테스트만(E2E 없음) | 행정표준코드 목록 · 소관기관 선택 → ‘소관기관 전체’와 기관별 ‘{기관} · {건수}’(표기 없는 코드는 맨 끝 ‘(소관기관 표기 없음)’) 중 고른 기관 코
- BH-std-common-007 | P3 | 단위 테스트만(E2E 없음) | 행정표준코드 목록 · 원문 칩(전체 · 원문 일부 · 원문 전체) 클릭 → 원문이 코드값 일부만 싣는 코드 / 전부 싣는 코드만 보임, 칩에 건수
- BH-std-common-008 | P3 | 단위 테스트만(E2E 없음) | 결과 줄 · 목록이 바뀔 때 → 조건이 없으면 ‘행정표준코드 {n}종 · 원문 일부 {m}종 · 연결 용어 {k}건’, 있으면 ‘{n}종 중 {m}종’ + 조건
- BH-std-common-034 | P3 | 테스트 없음 | 1 원본 올리기 · 원본 파일을 고를 때(목업) → 실제 파일을 읽지 않고 고정 예시 차이를 쓰며 ‘목업: 예시 차이로 보여 줍니다’ 표시
- BH-uploads-029 | P3 | 단위 테스트만(E2E 없음) | 상세 패널 · 보류 · [보류 행 다시 검증] — 다시 검증할 행 상세가 없음 → 토스트 ‘이 묶음에는 다시 검증할 보류 행이 없습니다(목업 시드는 행 상세가 없


## 범위(쓰기 허용)
e2e/states/mockup-states.spec.ts · e2e/behaviors/p4-204-mypage.spec.ts · p4-203-mypage.spec.ts · 새 e2e/behaviors/p4-g6s6-*.spec.ts · fixme가 있는 해당 시험 파일(위 표의 다른 묶음 파일 제외) · e2e/rbac/(F-1497 · F-1499 행만)

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 다른 G6 묶음이 맡은 시험 파일(아래 표).

| 묶음 | 맡은 시험 파일 |
|---|---|
| G6S1 | approvals-g6b10 · g6b11 · s04 · req-g6b16-a · -c · settings-user-areas · s13 |
| G6S2 | s02 · s03 · s23 · s12 · fixtures/actor-header · model-g6b04 · g6b05 · shell-p3 · perf/* · apps/web/test/login.test.ts |
| G6S3 | p4-304-login-sso · p4-304-settings-sso-mail · p4-307-* |
| G6S4 | 새 p4-g6s4-* (설정 화면) |
| G6S5 | 새 p4-g6s5-* (홈 · 알림 · 산출물) |
| G6S6 | states/mockup-states · p4-204-mypage · p4-203-mypage · 새 p4-g6s6-* · excel-import 관련 |

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 E2E 파일 하나씩 --workers=1(여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 · fixme 수.

## 보고 → worker_done
행마다 원인 · 고친 내용 · RED 증거 · 남은 fixme(사유) · 명령별 수 · 커밋 해시. 보고 본문(행별 · 검증 · 조정자에게)을 worker_done에 빠짐없이 적는다. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음(이어서).
