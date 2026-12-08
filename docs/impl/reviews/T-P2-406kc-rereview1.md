치명 0 · 높음 3 · 중간 0 · 낮음 0

막는 실패 3건 · outcome `failed`

- **TP2406kc-01 고침** — `docFromBase`를 재사용하고, 통합 시험은 `submissionOf`가 만든 저장 본문을 사용한다.
- **TP2406kc-02 고침** — 서버가 관계 삭제 키에 `lone`을 적용한다. 통합 시험은 관계만 지워지고 양쪽 엔터티는 남는다고 단언한다.
- **TP2406kc-03 고침** — 살아 있는 소속 속성에 같은 `grp`를 붙이고 기존 `grp`를 보존한다. 참조 사본에서 생기는 회귀는 아래에 별도로 기록했다.
- **TP2406kc-04 고침** — 선택한 관계에서 옛 FK 짝을 먼저 해제한 뒤 시점의 짝을 연결한다. 관계 ID 순서를 바꾼 전체 되돌리기 시험이 시점과의 차이 및 구조 오류가 없다고 단언한다.
- **TP2406kc-05 안 고침** — 엔터티를 되살리면 관계가 강제 선택되고, 그 관계가 동료가 삭제한 FK 속성을 다시 강제 선택할 수 있다. 관계가 다른 쪽 엔터티의 동료 변경 때문에 초기 선택 `on`에서 빠진 경우, `on.delete(r.bound)`는 아무것도 제거하지 못한다. 그 결과 397행에서 동료 변경이 포함된 `fx.keys`를 반환한다. 근거는 설계 §13.1의 동료 변경 기본 해제 규칙이다. [checkpoint-restore.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/packages/model-doc/src/checkpoint-restore.ts:382)
- **TP2406kc-06 고침** — 쓰기 차례를 얻은 뒤 계획 생성 전에 재응답을 조회한다. 동시 요청 시험은 같은 `changeBatchId`와 `applied`, 묶음 1건을 단언한다. 공통 쓰기 기한 회귀는 아래에 별도로 기록했다.
- **TP2406kc-07 고침** — 실제 딸린 관계·속성의 부모 키를 빼고 요청해 409 `review`, 문서 바이트·저장 순번·묶음 수 불변을 단언한다.
- **TP2406kc-08·09 고침** — `base_ver = null`은 409 `stale`로 처리한다. 재검토는 행 자체의 안정 ID와 종류를 사용하고, 사라진 행은 키에서 복원한다.

**[TP2406kc-R1-01] 높음 · `packages/model-doc/src/checkpoint-restore.ts:522`**  
문제 — 시점 이후 추가된 참조 사본에 살아 있는 속성이 있으면 전체 되돌리기가 422 `ref-modified`로 거부된다. 이번 수정으로 속성의 `del`까지 바뀌지만 지문 비교는 엔터티 자체의 `del`만 제외한다.  
근거 — 설계 §13.1 쓰기 검증과 참조 사본 삭제를 허용하는 기존 시험. [validate.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/packages/model-doc/src/validate.ts:214) · [collab-403.test.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/packages/model-doc/test/collab-403.test.ts:34)  
제안 — 같은 `grp`의 삭제 표시만 지문 비교에서 허용하고, 속성이 있는 참조 사본으로 전체 되돌리기를 검증한다.

**[TP2406kc-R1-02] 높음 · `apps/collab/src/batch/run.ts:133`**  
문제 — 새 재응답 조회는 묶음의 남은 기한을 적용하지 않은 채 쓰기 문을 잡는다. `import_excel`과 `restore`도 이 경로를 타므로, 쓰기 차례 대기에 기한 대부분을 사용한 요청이 조회 때문에 기한을 넘겨 쓰기를 막을 수 있다.  
근거 — T-P2-403b 공통 설계 §4는 묶음 기한 초과 시 503을 요구한다. 기존 트랜잭션은 DB 문장마다 남은 기한을 적용한다. [T-P2-403b.md](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/docs/impl/specs/T-P2-403b.md:55) · [tx.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406kc/apps/collab/src/batch/tx.ts:75)  
제안 — 계획 전 재응답 조회에도 남은 기한과 종료 신호를 적용한다.

`09cd63d...65ef353`을 정적 검토했습니다. `git diff --check`는 통과했고, 시험은 실행하지 않았습니다.