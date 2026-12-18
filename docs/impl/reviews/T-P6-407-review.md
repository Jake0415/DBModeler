# T-P6-407 리뷰 기록

## 리뷰 1(Sol medium · 범위 main...b9d01fae, 951 dc4ad974 포함)

치명 0 · 높음 1 · 중간 2 · 낮음 0

**[TP6407-01] 높음 · [apps/collab/src/server.ts:520](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/collab/src/server.ts:520)**

- **문제** — 영역 상태를 `beforeHandleMessage`에서 한 번 읽은 뒤, 쓰기 차례와 참조 조회를 기다릴 수 있습니다. 그 사이 영역이 삭제되거나 사용 중지되고 알림이 유실되면, 최종 쓰기 판정은 이전 `live` 상태로 편집을 허용할 수 있습니다. 저장 경로에도 영역 상태를 다시 확인하는 조건이 없습니다. D-194 ②의 알림 실패 안전망에 공백이 있습니다.
- **재현 조건** — 통합 시험에서 영역 상태 조회가 `live`를 반환한 뒤 쓰기를 대기시키고, 삭제 또는 사용 중지를 커밋합니다. 상태 알림 없이 대기를 풀었을 때 갱신 행과 ACK가 모두 0인지 확인합니다.
- **고칠 방향** — 대기가 끝난 뒤 최종 반영 시점의 영역 상태를 확인하고, 영역 정리 커밋과 쓰기 허용 판정의 순서를 보장합니다. 알림 조회와 쓰기 조회가 겹칠 때도 늦게 도착한 이전 상태가 최신 판정을 덮지 않도록 합니다. [D-194 ②](/D:/project/DBModeler/docs/impl/decisions/D-194-p6-951-collab-area-state.md:11) · [최종 쓰기 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/collab/src/server.ts:587) · [저장 경로](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/collab/src/store.ts:228)

**[TP6407-02] 중간 [참고] · [e2e/rbac/p6-bypass.spec.ts:549](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/rbac/p6-bypass.spec.ts:549)**

- **문제 및 재현 조건** — P6A-1 시험은 쓰기 전 도착한 `readOnly` 알림만으로 대기를 끝내고, 시간 초과도 무시합니다. 서버가 해당 편집을 판정하기 전에 연결을 닫으면 ACK 0건과 작업본에 엔터티가 없다는 단언이 모두 통과할 수 있습니다.
- **고칠 방향** — 해당 편집에 대한 `read-only` 거부를 받은 뒤 ACK 0건과 작업본 미반영을 확인합니다. 판정 응답이 없으면 시험을 실패시킵니다.

**[TP6407-03] 중간 [참고] · [apps/web/src/pages/model/modelRules.ts:102](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/web/src/pages/model/modelRules.ts:102)**

- **문제 및 재현 조건** — 이미 삭제되거나 사용 중지된 영역을 모델러가 열어 둔 상태에서 다른 세션이 되살리거나 다시 사용하면, collab은 `readOnly: false`를 보냅니다. 모델 화면은 기존 영역 조회 결과의 `lifeState`와 `off`를 별도로 적용하므로, 영역 정보를 다시 읽기 전까지 편집 도구가 잠긴 채 남을 수 있습니다.
- **고칠 방향** — 편집 가능 상태 알림을 받을 때 영역 조회를 갱신하고, 이미 열려 있는 모델 화면에서 편집 도구가 다시 활성화되는지 확인합니다.

내부 RPC는 기존 공유 비밀 인증을 거치며 공개 프록시 경로에 연결되지 않습니다. 알림 실패는 로그로 처리되어 API 성공 응답을 유지합니다. 단건 알림은 응답 전에 최대 2초를 기다립니다. 일반 쓰기 경로에는 세션 조회 직후 영역 기본 키 조회가 순차로 1회 추가됩니다. 지연은 실측하지 않았습니다. 권한 매트릭스는 기준표에서 70칸을 선택해 허용·거부 상태와 오류 코드를 단언하며, `surface-map`의 `area.manage` 대표 경로도 OpenAPI 권한과 대조합니다.

**시험 실행 결과**

- 통과 4건 · `area-state-407.test.ts`. `git diff --check`도 통과했습니다.
- 환경 실패 · API 포트 단위 시험은 임시 디렉터리 생성 `EPERM`으로 본문을 실행하지 못했습니다.
- 환경 실패 · 협업 서버와 영역 정리 통합 시험은 컨테이너 런타임을 찾지 못해 87건이 건너뛰어졌습니다.
- 미실행 · Playwright는 설정 초기화 중 임시 RPC 키 파일 생성이 `EPERM`으로 차단됐습니다.

`main...b9d01fae`를 검토했으며 `dc4ad974`를 포함했습니다. 파일 변경은 없습니다.

### 판정(조정자)
- TP6407-01(높음 — 안전망 확인과 최종 쓰기 사이 경합)은 막는 실패 → 수정 1(opus-5-5 medium): 저장 트랜잭션 안에서 영역 행을 잠가(FOR SHARE) 상태를 확인 — 정리 커밋과 쓰기 순서 보장. TP6407-02 → F-1900, TP6407-03 → F-1901. 리뷰어 환경 EPERM · 컨테이너 없음으로 못 돌린 통합 · E2E는 작업자 실행 결과로 보고 수정 1 제출에서 다시.

## 수정 1(opus-5-5 medium — c35780a5 RED · bc3fca97 GREEN)
- Store.saveBatch 트랜잭션 첫 문장에서 catalog.areas 행 FOR SHARE → off · 삭제 · 행 없음이면 AreaClosedError(넣기 0). 잠금 순서 영역 → 버전(API lockArea → lockVersions와 같음). DocCtl은 거절을 받아 applyAreaState(조회 전용 · 상태 알림) 뒤 메모리 문서 invalidate(4409). beforeHandleMessage 확인은 빠른 거절로 남김.
- 보고: typecheck · lint 통과, vitest apps/collab 403/0/0, 통합 collab.server 30 + collab 통합 17파일 모두 통과, E2E p6-bypass 11 통과, 커버리지 area-state 100% · doc-ctl 83.3% · store.ts 바꾼 줄은 통합으로만(단위 24%). 기존 work-touch 2건(닫힌 영역 저장 성공 단언)을 거절 · 행 0으로 강화.
- 지시 위반 자진 보고: ① src를 먼저 고쳤다가 스크래치로 옮기고 시험을 먼저 커밋해 RED 확인 후 되돌려 놓음(RED 커밋에서 실패 확인은 됨 — 순서 위반, 결과 영향 없음 → 수용) ② 통합 여러 파일을 메모리 5GB 미만(최저 1.4GB)에서 연달아 실행 — 모두 통과, 다른 작업 영향 보고 없음 → 수용, 다음 지시서에 다시 강조.

## 재리뷰 1(Sol medium — b9d01fae..bc3fca97)
- 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과. TP6407-01 해결(saveBatch 첫 문장 영역 행 FOR SHARE · 잠금 순서 영역 → 버전 · DocCtl 조회 전용 · ACK 없음). 새 통합 시험이 경합을 실제로 재현함을 확인.
- 판정: 통과 → 951 + 407 함께 병합(D-194 4항), G4 · 병합 확인 E2E.
- G4(main 745532ff) 통과 — 797 파일 · 13380 · push. 병합 확인 E2E M04(t-p3-107) 시작.
- 병합 확인 E2E M04(main 1b2f3079): p6-bypass 11/0/0 · p6-matrix 16/0/0 · system-p3cov 39/0/1(기존 fixme F-1838) · model-p3cov 1회차 51/1/3 → 재실행 0 실패(불안정, F-1903). F-1896 · F-1897 닫음. 951 + 407 완료.
