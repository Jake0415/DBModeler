# T-P4-004b FE MD-42 화면 몫 리뷰 기록

## 리뷰 1 (커밋 ef714cd0 · Sol medium) — 2026-12-13
- 작업자 보고: 단위 4파일 18 통과(RED 9 → GREEN), 관련 vitest 33파일 897 통과, typecheck · lint 통과. E2E [MD-42]는 서버가 아직 W-UNREG라 단언 2개 실패(002 뒤 다시).
```
• 치명 0 · 높음 4 · 중간 2 · 낮음 0
  [TP4004b-01] 높음 · AttrTab.tsx:93 (apps/web/src/pages/model/panel/AttrTab.tsx:93) · 신청 중인 후보의 ‘· 후보’ 표지
  가 사라집니다. 표준 맞추기에서 등록한 속성은 모델 문서의 a.cand 없이 서버 판정으로 표지를 얻습니다. 이 후보가 신청
  중으로 바뀌어 W-PEND가 오면 candMark는 false를 반환합니다. 목업은 해당 속성의 표지를 유지합니다. 후보와 연결된 W-
  PEND와 일반 승인 대기를 구별할 수 있는 근거를 사용하고, W-CAND에서 W-PEND로 바뀌는 경우를 시험에 추가하세요. 근거는
  T-P4-004b 작업 항목 2 , D-129 결정 2, model.html:1023 (docs/ux/mockups/model.html:1023)입니다.
  [TP4004b-02] 높음 · dx.ts:58 (apps/web/src/pages/standardize/dx.ts:58) · W-PEND에서 볼 수 있는 신청번호도 빠집니다.
  목업은 승인 대기 · 신청번호를 표시하고, 서버는 열람 가능한 번호를 docId로 내려줍니다. 현재 진단 문구는 그 값을 사용
  하지 않습니다. docId가 있을 때 번호를 붙이고, 값이 없을 때는 승인 대기만 표시하는 두 경우를 검증하세요. 근거는 T-P4-
  004b 작업 항목 1 , standardize.html:181 (docs/ux/mockups/
  standardize.html:181), std-align.service.ts:161 (apps/api/src/std-align/std-align.service.ts:161)입니다.
    [TP4004b-03] 높음 · StandardizePage.tsx:821 · 후보 등록을
  재시도해 성공해도 판정이 갱신되지 않습니다. 최초 적용은 STD_KEY를 갱신하지만, 토스트의 [다시 시도]는 후보 목록만 갱
  신합니다. 최초 실패 뒤 재시도하거나 일부 실패한 묶음을 재시도하면 성공 알림 뒤에도 해당 행은 W-UNREG로 남을 수 있습
  니다. 최초 등록과 재시도가 공유하는 성공 처리에서 STD_KEY를 갱신하고, 재시도 시험에 행의 W-CAND 전환 단언을 추가하세
  요. 근거는 T-P4-004b 작업 항목 3 , cand-page.test.ts:67 (apps/
  web/test/standardize/cand-page.test.ts:67)입니다.
  [TP4004b-04] 높음 · StandardizePage.tsx:270 · 후보 발생 위
  치가 다른 영역에만 있으면 W-CAND의 상태가 빠집니다. D-129의 판정은 이름으로 살아 있는 후보를 찾습니다. 반면 /
  candidates?area=는 현재 영역에 발생 위치가 있는 후보만 반환합니다. 그 결과 판정 응답에 candSt가 있어도 화면은 단어
  ‘…’ 후보까지만 표시합니다. 판정 행의 candSt를 문구에 사용하고, 후보 신청번호가 필요한 경우에는 서버가 열람 권한을 확
  인한 값을 사용하도록 맞추세요. 근거는 D-129 결정 2~3, 판정 응답 계약,
  candidates.sql.ts:39입니다.
  [TP4004b-05] 중간 · StandardizePage.tsx:270 · W-CAND 한 행
  때문에 영역 후보 전체를 순차 조회합니다. 200건씩 마지막 커서까지 읽으므로 영역 후보가 3만 건이면 추가 GET이 150회입
  니다. 중간 페이지 하나가 실패해도 이미 받은 상태를 모두 잃고, 화면의 [다시 분석]은 판정 목록만 다시 읽습니다. 판정
  응답에 포함된 상태를 사용하면 이 추가 조회와 실패 경로를 없앨 수 있습니다. 근거는 candPort.ts:85 (apps/web/src/
  pages/candidates/candPort.ts:85), D-129 결정 3입니다.
  [TP4004b-06] 중간 · useModelCands.tsx:84 · 등록 전에 시작한 첫
  판정 응답이 등록 뒤에도 사용될 수 있습니다. 캐시가 있는 재조회는 진행 중인 요청을 취소하지만, 캐시가 비어 있으면
  TanStack Query는 진행 중인 첫 요청을 재사용합니다. 모델 속성 패널의 첫 조회 중 후보 등록이 성공하면 등록 전 판정이
  남을 수 있습니다. 해당 판정 요청을 취소한 뒤 다시 읽고, 등록 전 응답을 지연시킨 시험에서 표지가 갱신되는지 확인하세
  요. 근거는 T-P4-004b 작업 항목 2~3 , TanStack Query의 진행 중
  요청 처리입니다.
  커밋 ef714cd0을 정적으로 검토했습니다. cand-page.test.ts의 기존 등록 본문·멱등 키 단언은 유지됐고, 새 시험은 최초 등
  록 성공 뒤 W-CAND 문구를 확인합니다. 기존 BH-candidates-001·011·019는 후보 큐 E2E에서 다룹니다. 후보 목록 API의
  dict.view 가드, 영역별 model.view 재검사, 신청번호 열람 필터도 확인했습니다. 단위 시험과 E2E는 실행하지 않았습니다.
```

- **01 ~ 04(높음)** → 수정 1([지시서](../specs/T-P4-004b-fix1.md)). 02 · 04의 서버 몫(겹친 행 candSt · W-PEND docId)은 T-P4-002 수정 1에 보충 지시(msg_fbd0397f93ea). 05는 04로 함께 없어짐. 06 → F-1338.


## 재리뷰 1 (수정 1, 커밋 b2fc5322 · Sol medium) — 2026-12-13 — **통과**
- 작업자 보고: 단위 RED 5 → GREEN, typecheck · lint 통과, standardize · candidates · model vitest 1619 통과 · 1 실패(model-collab-page F-393 — HEAD에서도 실패, 무관). E2E p4-008-flow 3 통과 · 1 실패([MD-42] — 서버 D-129 몫 대기).
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  b2fc5322 재리뷰에서 이전 지적 5건이 모두 고쳐졌습니다. 병합을 막는 지적은 없습니다.
  • TP4004b-01 고침 — W-PEND 행에 candSt가 있으면 모델 속성의 ‘· 후보’ 표지를 유지합니다. 시험은 W-CAND → W-PEND 전환과
    candSt가 없는 일반 승인 대기를 확인합니다. AttrTab.tsx:96 · model-
    attr-cand.test.ts:19
  • TP4004b-02 고침 — W-PEND 문구에 docId가 있으면 신청번호를 붙입니다. 시험은 번호가 있는 경우, null인 경우, 필드가 생략
    된 경우를 확인합니다. dx.ts:40 · dx-cand.test.ts:21
  • TP4004b-03 고침 — 최초 등록과 재시도가 공유하는 성공 처리에서 판정을 다시 읽습니다. 재시도 시험은 같은 행이 W-UNREG에
    서 W-CAND로 바뀌는지 확인합니다. StandardizePage.tsx:815 ·
    cand-page.test.ts:67
  • TP4004b-04 고침 — W-CAND 상태 문구를 판정 행의 candSt에서 읽으므로 다른 영역에서 생긴 후보도 상태를 표시합니다.
    dx.ts:24
  • TP4004b-05 고침 — 영역 후보 전체 조회를 제거했습니다. 화면 시험은 W-CAND 상태 문구가 표시되고 후보 목록 GET이 발생하
    지 않는지 확인합니다. cand-page.test.ts:57
  [TP4004b-R11] 중간 · 후속 · 최초 등록 성공 시 판정 재조회 중복
  • 문제 — 최초 후보 등록이 성공하면 공용 성공 처리에서 STD_KEY를 무효화한 직후, 적용 완료 처리에서 같은 키를 다시 무효화
    합니다. 캐시된 판정이 있으면 두 번째 호출이 진행 중인 첫 재조회를 취소하고 요청을 다시 시작할 수 있습니다.
    StandardizePage.tsx:821 · StandardizePage.tsx:880
  • 제안 — 최초 적용과 재시도에서 각각 필요한 판정 갱신을 한 번만 요청하도록 호출 지점을 정리합니다.
  정적 재리뷰와 git diff --check를 완료했습니다. 단위 시험과 E2E는 재실행하지 않았습니다. 커밋 보고에 따르면 [MD-42] E2E
  는 T-P4-002의 서버 변경이 병합되기 전 W-UNREG 응답에서 실패했습니다.
```

- 01 ~ 05 고침 → 통과 · 병합. R11 → F-1340. **[MD-42] E2E는 T-P4-002 병합 뒤 조정자가 다시 돌린다.**
