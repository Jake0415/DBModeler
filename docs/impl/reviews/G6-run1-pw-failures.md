# G6 1회차 Playwright 실패 목록(2026-12-09 run 2026-12-09T12-38-31-236Z)

- 실제 실패 118건 · 세션 종료로 못 돈 시험 29건(worker process exited — 2회차에서 다시 판정)
- 원본: .trace/runs/2026-12-09T12-38-31-236Z/playwright.json(main 체크아웃)

## 실제 실패
| 파일:줄 | 시험 | 상태 | 첫 오류 |
|---|---|---|---|
| behaviors/approvals-g6b10.spec.ts:416 | [BH-approvals-023] 목록 행 — 신청번호 · 유형 · 제목 · 요청자(내 신청이면 ‘(나)’) · 단계 표시 · 머문 일 · 건수 · 신청일, 끝난 | failed | Error: 건수 = 항목 수 3 |
| behaviors/approvals-g6b10.spec.ts:469 | [BH-approvals-027] 대기함이 비었고 처리 이력이 있으면(town — D0 최종 승인) ‘처리할 결재를 모두 마쳤습니다’ + 내 신청 보기 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#rows tr').first() |
| behaviors/approvals-g6b10.spec.ts:720 | [BH-approvals-046] 요약 줄(진행 중 사전 문서) — 내 차례 / (단계) 대기 · 확인할 항목 N건 · 검사 통과 또는 검사 실패 n건(검사 결과 | failed | Error: P4 검사 통과 |
| behaviors/approvals-g6b10.spec.ts:789 | [BH-approvals-053] 본문 — 신청 사유 · 탭 항목 N · 검사 결과 · 영향(항목 있는 사전 문서) · 처리 이력 N(제출 사본 항목은 모델 문서 | failed | Error: 영향 탭(항목이 있는 사전 문서) |
| behaviors/approvals-g6b10.spec.ts:940 | [BH-approvals-058] 항목 칩은 항목만 거른다 — ‘변경’ 칩 적용 전후 영향 탭 행(이름)이 같다 | failed | Error: 영향 탭(053과 같은 원인이면 여기서 실패) |
| behaviors/approvals-g6b10.spec.ts:1277 | [BH-approvals-047] 진행 중 모델 확정 문서 요약 줄 — 내 차례 · 확인할 변경 N건 · 검사 통과 또는 검사 실패 n건 | failed | Error: 검사 통과(엔터티 없음 — 실패 0) |
| behaviors/ddl-ms-g6b15.spec.ts:676 | [BH-login-018] ?expired=1&from=<모델 화면>으로 로그인 — 서버가 받지 못한 편집(브라우저 보관)을 원래 화면에서 되살려 이어서 작업 | failed | Error: expect(locator).toHaveText(expected) failed / Locator: locator('#ver') |
| behaviors/dictionary-g6b08.spec.ts:254 | [BH-dictionary-025] tda — 금칙어로 찾으면 그 표준이 맨 위 · ‘‘{금칙어}’ 대신 이 표준을 쓰세요’ 빨간 글씨 | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('main').locator('table').first().locator('tbody tr[data-id]').first().getByText('‘종업원’ 대신 이 표준을 쓰 |
| behaviors/dictionary-g6b08.spec.ts:269 | [BH-dictionary-058] tmod — 행 표시: 상태 배지 · 진행 중이면 ‘신청 중’ 보조 · 내 신청 배지 · 종류 · 출처 · 이름 · 약어 ·  | failed | Error: expect(received).toEqual(expected) // deep equality / Expected: ArrayContaining ["상태", "종류", "출처", "이름", "영문약어", "도메인 / 형식", "버전", "변경일", "사용"] |
| behaviors/dictionary-g6b08.spec.ts:367 | [BH-dictionary-061] tmod — 기관 · 승인 · 진행 중 없음만 고를 수 있고, 공통 · 진행 중은 흐리게 + 이유 | failed | Error: expect(locator).toBeDisabled() failed / Locator:  getByRole('checkbox', { name: '지육팔나 선택', exact: true }) |
| behaviors/dictionary-g6b08.spec.ts:444 | [BH-dictionary-069] tmod — [같은 값 일괄 변경…]: 창 · ‘{n}건 · {종류} — 공통 칸만 고를 수 있습니다’ · 바꿀 칸 = 고른  | failed | Error: 바꿀 칸 — 지육팔가 + 지육팔고아 |
| behaviors/dictionary-g6b08.spec.ts:561 | [BH-dictionary-076] tmod — 참조가 남은 단어를 고르면 [삭제 담기] 설명 ‘참조가 남은 … {n}건은 삭제할 수 없어 빠집니다(사용 중지를  | failed | Error: expect(locator).toHaveAttribute(expected) failed / Locator: getByRole('region', { name: '선택한 항목 일괄 처리' }).getByRole('button', { name: '삭제 담기' }) |
| behaviors/dictionary-g6b08.spec.ts:641 | [BH-dictionary-097] tmod — 모델에서 쓰는 용어: 상세 [삭제 담기]는 흐리지 않고 풍선 ‘모델에서 쓰는 용어 — 담기 전에 영향(작업본 ·  | failed | Error: expect(locator).toHaveAttribute(expected) failed / Locator:  getByRole('complementary', { name: '항목 상세' }).getByRole('button', { name: '삭제 담기' }) |
| behaviors/dictionary-g6b08.spec.ts:652 | [BH-dictionary-075][BH-dictionary-076] tmod — 모델에서 쓰는 용어 + 참조 남은 단어를 골라 [삭제 담기]: 용어는 빠지지 않 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#q-body tr[data-key]').filter({ has: getByText('지육팔마지육팔바', { exact: true }) }) |
| behaviors/dictionary-g6b08.spec.ts:759 | [BH-dictionary-105] tmod — 상세 [변경 담기]: 변경 폼 머리 ‘{이름} 단어 · {ID} · V{n}’ · 안내 · 단어 편집 칸 · 칸마 | failed | Error: 편집 칸 ‘적용 범위’ |
| behaviors/dictionary-g6b08.spec.ts:922 | [BH-dictionary-118] tmod — ‘새 항목 적용 범위’: 기관 공통 · 시스템 선택지와 안내, 시스템을 고르면 새로 담는 단어의 적용 범위가 됨 | failed | Error: expect(received).toBeGreaterThan(expected) / Expected: > 1 |
| behaviors/dictionary-g6b08.spec.ts:1000 | [BH-dictionary-122] tmod — 분석 결과: ‘단어 + 단어’ · 약어 · ‘후보 1’ + 체크 아이콘, 1음절은 ‘? 의심 · 1음절’, 미등록 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#tm-cands') |
| behaviors/dictionary-g6b09.spec.ts:211 | [BH-dictionary-127] 코드명이 비면 ‘코드명을 입력하세요’ + 코드명 칸 오류 표시 · 포커스(목업 코드 폼 cd-name) | failed | Error: expect(locator).toBeVisible() failed / Locator: getByRole('complementary', { name: '바구니 · 신청하기' }).locator('button.chip[data-rq="code"]') |
| behaviors/dictionary-g6b09.spec.ts:305 | [BH-dictionary-137] 막는 규칙에 걸리면 폼 아래 빨간 글씨로 바로(단어명이 있을 때만, 여러 개는 ‘ · ’) | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#wd-err') |
| behaviors/dictionary-g6b09.spec.ts:340 | [BH-dictionary-140] 단어명이 다른 단어의 금칙어면 ‘금칙어 — ‘{표준 단어}’을(를) 쓰세요’ 막힘 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#wd-err') |
| behaviors/dictionary-g6b09.spec.ts:347 | [BH-dictionary-141] 이음동의어 · 금칙어가 다른 단어의 이름 · 금칙어와 같으면 ‘다른 단어와 겹침’ 막힘 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#wd-err') |
| behaviors/dictionary-g6b09.spec.ts:384 | [BH-dictionary-144] 도메인 그룹(기본 ‘코드’)을 고르면 도메인분류 목록이 그 그룹의 사용 분류로 바뀜 | failed | Error: expect(received).toContain(expected) // indexOf / Expected substring: "요금" |
| behaviors/dictionary-g6b09.spec.ts:420 | [BH-dictionary-154][BH-dictionary-159] 초 아래 자릿수 타입 길이 9 초과 — 막는 문구, [바구니에 담기]면 첫 문구로 오류 알림 | timedOut | Test timeout of 30000ms exceeded. |
| behaviors/dictionary-g6b09.spec.ts:431 | [BH-dictionary-148] 자동 생성 이름 검사 배지 — 통과(초록) · 이미 있음(노랑) · 규칙 확인(빨강) | timedOut | Test timeout of 30000ms exceeded. |
| behaviors/dictionary-g6b09.spec.ts:495 | [BH-dictionary-160] 미등록 구성 단어는 분석 결과에 빨간 ‘{단어}?’ | failed | Error: expect(locator).toHaveCSS(expected) failed / Locator:  locator('#en-res').getByText(/뷁뷁\?/) |
| behaviors/dictionary-g6b09.spec.ts:631 | [BH-dictionary-174] 신규 용어 행 — ‘신규 · 용어’ · 약어 · 도메인 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#q-body tr[data-key]').filter({ hasText: '고객명' }) |
| behaviors/dictionary-g6b09.spec.ts:641 | [BH-dictionary-174] 신규 코드 행 — ‘신규 · 코드’ · ‘{약어} · 코드값 {n}개’ | failed | Error: expect(locator).toBeVisible() failed / Locator: getByRole('complementary', { name: '바구니 · 신청하기' }).locator('button.chip[data-rq="code"]') |
| behaviors/dictionary-g6b09.spec.ts:714 | [BH-dictionary-191] 결재선 — 기관 설정이 켜져 있으면 DA 승인(필수 · 템플릿 · DA 역할 n명 중 먼저 처리) + 최종 승인(기관 설정 사 | failed | Error: expect(locator).toContainText(expected) failed / Locator: getByRole('complementary', { name: '바구니 · 신청하기' }) |
| behaviors/dictionary-g6b09.spec.ts:726 | [BH-dictionary-191] 결재선 — 기관 설정에서 최종 승인을 끄면 DA 승인 단계만, 최종 승인 단계는 보이지 않음 | failed | Error: expect(locator).toContainText(expected) failed / Locator: getByRole('complementary', { name: '바구니 · 신청하기' }) |
| behaviors/dictionary-g6b09.spec.ts:753 | [BH-dictionary-194] 막는 문제가 있으면 빨간 배너 ‘고쳐야 올릴 수 있습니다 — n건’ · 항목별 문제 목록, 문서를 만들지 않음 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#rq-warn').getByRole('listitem').filter({ hasText: '시험막말' }) |
| behaviors/dictionary-g6b09.spec.ts:838 | [BH-dictionary-195] 경고만 있으면(첫 누름) 노란 배너 · 목록 · ‘경고 확인 후 신청하기’, 중복 사유로 답한 경고는 빠지고 바구니가 바뀌면  | failed | Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('#q-body tr[data-key]') |
| behaviors/dictionary-g6b09.spec.ts:891 | [BH-dictionary-192] town — 바구니 패널: 조회 전용 안내 · 신청 · 초안 버튼 숨김([닫기] · [취소]는 보임) | failed | Error: expect(locator).toContainText(expected) failed / Locator: getByRole('complementary', { name: '바구니 · 신청하기' }) |
| behaviors/dictionary-g6b09.spec.ts:891 | [BH-dictionary-192] taud — 바구니 패널: 조회 전용 안내 · 신청 · 초안 버튼 숨김([닫기] · [취소]는 보임) | failed | Error: expect(locator).toContainText(expected) failed / Locator: getByRole('complementary', { name: '바구니 · 신청하기' }) |
| behaviors/dictionary-g6b09.spec.ts:1050 | [BH-dictionary-213] 주소 q · 빈 결과 문구 · 검색 줄 · 초안 이름(본문 · aria-label) · 이름이 든 토스트가 글자 그대로 | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('#toasts .toast').filter({ hasText: '초안 ‘<i>초안</i>&"\'’을 불러왔습니다' }) |
| behaviors/dictionary-g6b09.spec.ts:1132 | [BH-dictionary-142] 입력 중 같은 이름이 진행 중 신청에 있으면 ‘{신청번호}에서 같은 이름을 신청 중’ 막힘 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#wd-err') |
| behaviors/dictionary-g6b09.spec.ts:1146 | [BH-dictionary-123] 분석 결과에 승인 전 단어 — ‘단어가 아직 승인 전입니다 — 승인 뒤 다시 분석됩니다.’ · 확인 필요 · 약어 비움 | failed | Error: expect(locator).toContainText(expected) failed / Locator: getByRole('complementary', { name: '바구니 · 신청하기' }).locator('.rq-form[data-rq="term"]') |
| behaviors/dictionary-g6b09.spec.ts:1177 | [BH-dictionary-176][BH-dictionary-187] 바꾼 칸이 없는 변경 행 — ‘바꾼 칸이 없습니다 — [고치기]’ · 상태 ‘확인’ · [신 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#q-body tr[data-key]').filter({ hasText: '지투구말' }) |
| behaviors/dictionary-g6b09.spec.ts:1192 | [BH-dictionary-177] 단어 약어 변경에 따라 자동으로 담긴 용어 행 — ‘변경 · 자동’ · 함께 반영 · 단어 행을 빼면 함께 빠짐 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#q-body tr[data-key]').filter({ hasText: '지투구말명' }) |
| behaviors/dictionary-g6b09.spec.ts:1238 | [BH-dictionary-177] 자동으로 담긴 용어가 다른 신청에서 진행 중이면 ‘{신청번호} 진행 중’(함께 반영 아님) | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#q-body tr[data-key]').filter({ hasText: '지투구말명' }) |
| behaviors/dictionary-g6b09.spec.ts:1265 | [BH-dictionary-160] 승인 전 구성 단어는 분석 결과에 ‘{단어}(승인 전)’ | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#en-res') |
| behaviors/dictionary-g6b09.spec.ts:1272 | [BH-dictionary-213] 기호가 든 영문명 · 설명 — 목록 행 · 검색어 강조 · 상세에서 글자 그대로 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('main').getByRole('row').filter({ hasText: '지투기호말' }) |
| behaviors/dictionary-g6b09.spec.ts:1299 | [BH-dictionary-219] 필터 팝오버에서 ‘제정 차수’ 고르기 — 그 차수에 제정된 항목만, 다른 차수 · 차수 없는 항목(기관 미공표 · 행정코드)은 | failed | Error: expect(locator).toBeVisible() failed / Locator: getByLabel('제정 차수') |
| behaviors/dictionary-g6b09.spec.ts:1334 | [BH-dictionary-201] 반려로 돌아온 그 문서 항목뿐인 바구니에서 ?redo — 초안으로 보관하지 않음(초안 수 그대로) | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#q-body tr[data-key]').filter({ hasText: '지투항말' }) |
| behaviors/dictionary-g6b09.spec.ts:1391 | [BH-dictionary-219] ?fcha=8 — ‘8차에 제정’ 항목만, 조건 칩 ‘제정 차수: 8차에 제정’, 주소에 fcha | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('main') |
| behaviors/dictionary-g6b09.spec.ts:1425 | [BH-dictionary-132] 새 항목 적용 범위를 시스템으로 두면 그 범위로 담기고 알림 뒤에 ‘· 적용 범위 {시스템}’ | timedOut | Test timeout of 30000ms exceeded. |
| behaviors/dictionary-g6b09.spec.ts:1433 | [BH-dictionary-174] 신규 행 — 시스템 전용 항목은 ‘{시스템} 전용’ | timedOut | Test timeout of 30000ms exceeded. |
| behaviors/model-g6b01.spec.ts:510 | [BH-model-028] 버전 배지 — 첫 작업 버전 ‘v1 작업 중’ · 툴팁 ‘확정본 없음 — 첫 작업 버전’ | failed | Error: expect(locator).toHaveText(expected) failed / Locator:  locator('#ver') |
| behaviors/model-g6b01.spec.ts:538 | [BH-model-041] ⋯ ‘DDL 가져오기’ → import?area=<영역> · ‘기존 업무 영역에 추가’가 이 영역 · [취소]는 이 모델로 | failed | Error: expect(locator).toBeChecked() failed / Locator: getByRole('radio', { name: '기존 업무 영역에 추가' }) |
| behaviors/model-g6b01.spec.ts:590 | [BH-model-064] 준수율 막대 — (표준 + 예외 + 신청 중) ÷ (엔터티 + 비대상 아닌 속성) 내림 % · 미준수 · 예외 · 비대상이 편집마다 바 | failed | Error: 준수율 33% |
| behaviors/model-g6b01.spec.ts:654 | [BH-model-068] 준수율 막대 ‘모델 검증 막음 <n> · 경고 <n>’ 클릭 — 모델 검증 패널 · 막음 수 = [확정 신청] 배지 | failed | Error: ‘모델 검증 막음 <n> · 경고 <n>’ |
| behaviors/model-g6b01.spec.ts:846 | [BH-model-028] 버전 배지 — 검토 중 ‘v1 · 검토 중…’(목업 2843줄 v<n> · workLabel) · 다음 작업 ‘v2 작업 중’(툴팁 ‘ | failed | Error: expect(locator).toHaveText(expected) failed / Locator:  locator('#ver') |
| behaviors/model-g6b01.spec.ts:880 | [BH-model-062] [v2 작업 시작] — 편집 권한 없는 DA: 시작하지 않고 이유 토스트 | failed | Error: expect(locator).toHaveText(expected) failed / Locator: locator('#confirm-btn') |
| behaviors/model-g6b01.spec.ts:889 | [BH-model-043] ⋯ ‘v1 확정본과 비교’ — 바뀐 곳 없음 · 엔터티 1 · 속성 1을 더한 뒤 정확한 건수(목업 model.html 2811줄 ·  | failed | Error: expect(locator).toBeVisible() failed / Locator: getByRole('menu', { name: '더 보기' }).getByRole('menuitem', { name: 'v1 확정본과 비교' }) |
| behaviors/model-g6b01.spec.ts:940 | [BH-model-063] 이전 확정본 사본을 보는 중 · 더 새 작업 버전 — [v2 작업 버전 열기] → 작업본 주소 | failed | Error: expect(locator).toHaveText(expected) failed / Locator:  locator('#ver') |
| behaviors/model-g6b01.spec.ts:983 | [BH-model-061] [v2 작업 시작] 클릭 — 다음 작업 버전을 열고 알림 ‘v2 작업 버전을 시작했습니다 — v1 확정본을 기준으로 변경을 기록합니다’ | failed | Error: expect(locator).toHaveText(expected) failed / Locator:  locator('#ver') |
| behaviors/model-g6b04.spec.ts:182 | [BH-model-232] [맞춤] = 모든 엔터티가 도구 막대 아래 · 아래쪽 조작부 위 영역에 들어오게 확대 · 이동 | failed | Error: 안내 띠가 보이는 상태 |
| behaviors/model-g6b04.spec.ts:347 | [BH-model-237] 캔버스 폭 760px 미만 = 미니맵이 저절로 접히고 [미니맵] 툴팁 ‘캔버스가 좁아 미니맵을 접었습니다 — 눌러서 펼치기’ | failed | Error: 캔버스 폭 |
| behaviors/model-g6b04.spec.ts:591 | [BH-model-249] [원본 v<m>로 갱신] = 참조를 새 확정본 속성으로 바꾸고 토스트 ‘‘<엔터티>’ 참조를 v<n> → v<m> 확정본으로 갱신했습니 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#toasts') |
| behaviors/model-g6b04.spec.ts:715 | [BH-model-264] 행 클릭 · ↑↓ · Home · End = 그 행 선택 강조 + 아래 선택 행 상세(모델 트리도 따라감) | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('[role="tree"] [role="treeitem"][aria-selected="true"]') |
| behaviors/model-g6b04.spec.ts:752 | [BH-model-278][BH-model-290] 상세 도메인 목록 = ‘표준 도메인’ · ‘추가 · DBMS 전용 타입 — 표준 외’ 두 묶음, 상세 필수 잠 | failed | Error: expect(locator).toHaveText(expected) failed / Locator: locator('.ag-det').locator('select').first().locator('optgroup').nth(1).locator('option').first() |
| behaviors/model-g6b04.spec.ts:807 | [BH-model-291] 제약·인덱스 탭(물리) = PK(<테이블>_PK · 인덱스 자동) · UK · FK(→ 부모 · 재귀 · ON DELETE) · FK  | failed | Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('#rpp-cons').locator('tr').filter({ hasText: /^IX/FK 인덱스/ }).filter({ hasText: /ORD_IX\d |
| behaviors/model-g6b04.spec.ts:1022 | [BH-model-265] 행 두 번 클릭 · F2 · 상세 [이름] = 캔버스의 그 속성 이름 입력 칸(용어 제안) | failed | Error: dblclick |
| behaviors/model-g6b05.spec.ts:468 | [BH-model-343] 항목 이름 클릭 — 보기에 없는 엔터티의 속성 항목이면 전체 보기로 · 그 엔터티 · 속성 행 선택 · 가운데로 · 검증 패널은 열린  | failed | Error: 그 속성 행도 선택 |
| behaviors/model-g6b05.spec.ts:745 | [BH-model-351][BH-model-361] 연결된 용어 신청 표(속성 · 문서 링크 · 단계) · 그 신청이 회수됨 — 신청하지 않고 토스트 ‘용어 신청 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('.toast').last() |
| behaviors/model-g6b05.spec.ts:998 | [BH-model-369][BH-model-370] [표] · Ctrl+F — ‘속성 표 보기’가 열리고(사전 패널 접힘 · 확대 막대 숨김) 찾기 칸 포커스 · | failed | Error: expect(locator).toBeFocused() failed / Locator:  locator('#b-grid') |
| behaviors/model-g6b05.spec.ts:1055 | [BH-model-372] 거르기 칩 — 그 조건의 속성만 보이고 칩이 눌림 표시 · 표시 행 수 300으로 초기화 | failed | Error: 표준 속성 CUST_NO 숨김 |
| behaviors/model-g6b06.spec.ts:367 | [BH-model-388][BH-model-393][BH-model-394] 지금 보기에 없는 엔터티 선택 · 트리에서 캔버스로 끌어 놓기(배치 · 이미 있음 · | failed | Error: expect(locator).toHaveText(expected) failed / Locator:  locator('#rp-title') |
| behaviors/model-g6b06.spec.ts:452 | [BH-model-389] 트리 보기 행 선택 → 그 보기 열기 / 용어 · 도메인 행 → 왼쪽 열 사전 탭 검색 | failed | Error: 트리 용어 행 |
| behaviors/model-g6b06.spec.ts:478 | [BH-model-390] 트리 ‘사용처 (관계)’ → 해당 엔터티들이 2.4초 강조 + 토스트 ‘— 캔버스에 강조했습니다’ / 용어 ‘사용 엔터티 강조’ | failed | Error: 트리 용어 행 |
| behaviors/model-g6b06.spec.ts:703 | [BH-model-408] 트리 관계 ‘관계선만 숨기기’ · ‘관계선 다시 보이기’ — 지금 보기에서 그 선만 + 토스트 + [실행 취소] | timedOut | Test timeout of 120000ms exceeded. |
| behaviors/model-g6b06.spec.ts:733 | [BH-model-409] 트리 관계 ‘FK 만들기’ — 같은 이름 속성 없으면 묻지 않고 FK 컬럼 추가 + 토스트 + [실행 취소] | timedOut | Test timeout of 120000ms exceeded. |
| behaviors/model-g6b06.spec.ts:771 | [BH-model-410] 트리 ‘FK 만들기’ — 만들 수 없는 경우의 토스트(이미 FK · M:N · 게이트 A) | timedOut | Test timeout of 120000ms exceeded. |
| behaviors/model-g6b06.spec.ts:876 | [BH-model-413] 트리 ‘보기 삭제’ — 창 문구 → [보기 삭제] → 전체 보기로 + 토스트 + [실행 취소] | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('#toasts .toast').filter({ hasText: '‘보기GG6877’ 보기를 지웠습니다 · 엔터티는 그대로입니다 — 지운 항목에서 되살릴 수 있습니다' }) |
| behaviors/model-g6b06.spec.ts:1223 | [BH-model-443] 겹치지 않는 FK가 함께 있으면 창 아래 안내 · 확정 때 함께 추가 | timedOut | Test timeout of 120000ms exceeded. |
| behaviors/model-g6b06.spec.ts:1369 | [BH-model-450] 모델 검증 패널 아래 기준 안내 — 기본값(막음 · 경고 · 5자)과 정책에 저장한 값 + ‘정책 › 모델 입력 규칙’ 링크 | failed | Error: 정책 › 모델 입력 규칙 — 정의 비어 있음 |
| behaviors/model-g6b06.spec.ts:1523 | [BH-model-427] 다른 탭에서 역할이 바뀜(편집 역할은 남음) → 편집 시도 역할 변경 안내 토스트(새로고침 요청) | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('#toasts .toast').filter({ hasText: /역할이 바뀌었습니다 — 새로고침/ }) |
| behaviors/model-g6b07-a.spec.ts:325 | [BH-model-528][BH-model-534] 버전 배지 — 기록 없음 · 엔터티 0 = ‘v1 · 작업 전’(툴팁 확정본 기준) → 첫 편집이 서버에 저장 | failed | Error: expect(locator).toHaveAttribute(expected) failed / Locator: locator('#ver') |
| behaviors/model-g6b07-a.spec.ts:346 | [BH-model-530][BH-model-531] [작업 완료 표시] — 확인 창(엔터티 · 준수율 · 미준수 · 막는 항목 수 · ‘결재는 시작되지 않습니다’ | failed | Error: tda 참조 알림 |
| behaviors/model-g6b07-a.spec.ts:374 | [BH-model-532] 작업 완료 버전에서 편집 시작 — ‘작업 완료를 풀까요?’ 확인 · [작업 중으로 돌리기] → 작업 중 · 감사 ‘작업 완료 풀기’ · | failed | Error: expect(locator).toHaveText(expected) failed / Locator: locator('#ver') |
| behaviors/model-g6b07-a.spec.ts:532 | [BH-model-453] 편집할 수 없을 때(tda) — [입력] · [예외…] 없음, 목록과 [고치기] 링크는 그대로 · [확정 신청 계속]은 확정 신청 권한 | failed | Error: 편집자: 표준 항목 [예외…] |
| behaviors/model-g6b07-a.spec.ts:552 | [BH-model-525] 막음 1(PK 없음) + 물리 반영 대기 1(연 뒤 논리 변경) — 머리 ‘신청 전 풀 것 2’(중립 색) · ‘ · 경고 n’ · [ | failed | Error: 물리 반영 대기 1 |
| behaviors/model-g6b07-a.spec.ts:789 | [BH-model-511] 결재 중인 버전의 보관본은 정리하지 않고 비교만 — 확정된 버전의 보관본은 30일 전이라도 열 때 정리 | failed | Error: 결재 중 — 보관본 남음 |
| behaviors/model-g6b07-b.spec.ts:296 | [BH-model-470] 식별 전환으로 고리를 닫음(병 → 갑 비식별 → 식별) — 바꾸지 않고 위험 토스트 ‘식별 관계가 돌아옵니다(…) — … 아무것도 바꾸 | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('#toasts .toast').filter({ hasText: '식별 관계가 돌아옵니다(' }).last() |
| behaviors/model-g6b07-b.spec.ts:463 | [BH-model-514] 지운 묶음 목록 — ‘엔터티 삭제 · 산출물’ · 개수 · 지운 때 · 지운 사람 · [되살리기] · [완전히 지우기…] / 편집 역할 | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('#pn-work').locator('#wk-trash .wk-row').filter({ hasText: '엔터티 삭제 · 산출물' }).getByRole('button',  |
| behaviors/model-g6b07-b.spec.ts:490 | [BH-model-515] [되살리기] — 같은 id로 · 함께 지운 관계 · 보기 배치가 돌아옴 · 토스트 ‘<묶음> — n개 항목을 같은 id로 되살렸습니다’ | failed | Error: 토스트 [실행 취소](model.html 2477 undoAction) |
| behaviors/model-g6b07-b.spec.ts:515 | [BH-model-516] [완전히 지우기…] — 확인 창(되살릴 수 없음 · 감사) · 창이 열린 동안 저장본이 바뀌면 최신 내용을 다시 보여 주고 멈춤 → 다 | failed | TimeoutError: locator.click: Timeout 10000ms exceeded. |
| behaviors/model-g6b07-b.spec.ts:712 | [BH-model-535][BH-model-467][BH-model-502] 작업 완료 표시 없이 [확정 신청] — 묻지 않고 신청 · 배지 ‘검토 중’ · 문서 | failed | Error: 신청 뒤 저장된 작성 상태 = 작업 완료(done) |
| behaviors/model-g6b07-b.spec.ts:763 | [BH-model-502] 물리 반영 대기가 있는 작업본 — 신청 기준 검사에서 동기화는 막음(편집 중 경고) · 신청하지 않음 | failed | Error: 동기화 묶음에 대기 항목(편집 중 경고) |
| behaviors/model-g6b07-b.spec.ts:874 | [BH-model-508][BH-model-501] 물리에 반영하지 않은 논리 변경(바꿈 · 지움 · 추가) — 물리 보기 · 작업본 DDL은 마지막 반영 모델( | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('.cv-banner').getByText(/논리 변경 \d+건 대기/).locator('xpath=ancestor::*[contains(@class,"banner")][1] |
| behaviors/model-g6b07-b.spec.ts:901 | [BH-model-500] [물리에 반영] — 물리 보기 · 작업본 DDL이 지금 논리로(바꿈 · 지움 · 추가 모두) · 띠 사라짐 · 토스트 ‘논리 변경 3건 | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('.cv-banner').getByText(/논리 변경 \d+건 대기/).locator('xpath=ancestor::*[contains(@class,"banner")][1] |
| behaviors/model-g6b07-b.spec.ts:1003 | [BH-model-522] [전체 되돌리기…] — 두 번 확인 뒤 남이 바꾼 항목까지 모두 되돌림 · 감사 ‘작업본 전체 되돌리기’ | failed | Error: 공동 편집자 알림 |
| behaviors/model-g6b07-b.spec.ts:1051 | [BH-model-536][BH-model-537] 삭제된 용어를 쓰는 표준 속성 — 작업 버전: ‘연결 끊김’(툴팁) · 상세 설명 · 미준수 · 모델 검증 막 | failed | Error: 속성 행 ‘연결 끊김’ |
| behaviors/model-g6f08.spec.ts:145 | [BH-model-180] 참조 엔터티 머리 위 ‘<원본 영역> v<n> · 참조’ 태그(툴팁 …확정본을 조회 전용으로 가져온 참조) — 원본에 새 확정본이 있으 | failed | Error: 새 작업 버전 — {"code":"NOT_FOUND","message":"요청을 처리하지 않았습니다. 찾는 대상이 없습니다 — 삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 목록을 새로고침하거나 홈에서 다시 시작하세요"} |
| behaviors/model-g6f08.spec.ts:161 | [BH-model-217] 참조 엔터티 선택 후 Delete — 같은 지움 창이 ‘참조 해제’ 문구와 버튼으로 | failed | Error: 새 작업 버전 — {"code":"NOT_FOUND","message":"요청을 처리하지 않았습니다. 찾는 대상이 없습니다 — 삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 목록을 새로고침하거나 홈에서 다시 시작하세요"} |
| behaviors/req-g6b16-a.spec.ts:285 | [MD-06] tmod — 분해 의심: 등록 단어로만 분해되지만 1음절(층)을 품으면 ‘? 의심 · 1음절’ 배지 · 약어를 자동 적용하지 않는다 | failed | Error: expect(locator).toHaveValue(expected) failed / Locator:  locator('.rq-form[data-rq="term"]').locator('#tm-abbr') |
| behaviors/req-g6b16-a.spec.ts:503 | [SC-11] 직접 등록 — 단어 표에 한 행을 쓰면 ‘정상 1’ → [정상 행 바구니에 담기 (1)] → 사전 바구니에 그 단어 | timedOut | Test timeout of 30000ms exceeded. |
| behaviors/req-g6b16-a.spec.ts:618 | [PN-21] 결재 문서 상세 — 변경 항목의 이전 값 → 이후 값(둘 다) · 결재선 진행 · 검사 결과 탭 · 처리 이력 | failed | Error: expect(locator).toBeVisible() failed / Locator: getByRole('complementary', { name: '결재 문서' }).locator('.diff-old').filter({ hasText: 'PN-21 이전 설명' }) |
| behaviors/req-g6b16-a.spec.ts:647 | [MD-23] 버전별 이력 — 변경 승인 뒤 항목 버전 V1 → V2, 변경 내역에 칸별 이전 값 → 이후 값(둘 다) | failed | Error: expect(locator).toHaveCount(expected) failed / Locator:  getByRole('complementary', { name: '항목 상세' }).locator('.ev') |
| behaviors/req-g6b16-a.spec.ts:681 | [MD-41] 기관 사전 설정 — Admin이 기관 사전 이름 · 메일(SMTP · 발신 주소) · 사전 신청 최종 승인 사용 여부를 저장하면 다시 열어도 그 값 | timedOut | Test timeout of 150000ms exceeded. |
| behaviors/req-g6b16-b.spec.ts:166 | [PN-33][LG-R02] 엔터티 패널 — 탭(속성 · 엔터티 · 관계, 물리는 제약·인덱스 추가) · 속성 그리드 열(상태 · PK · 이름 · 도메인 · 필 | failed | Error: expect(locator).toHaveText(expected) failed / Locator: locator('#rp').getByRole('tab') |
| behaviors/req-g6b16-c.spec.ts:301 | [PN-38] 확정 신청 패널 — 결재선(DA → 최종) · 참조자 · 예외 목록 확인 → 사유 → 신청 201 · 검토 중 | failed | Error: expect(locator).toBeVisible() failed / Locator: locator('#pn-confirm') |
| behaviors/req-g6b16-c.spec.ts:392 | [OUT-R04] 정의서 산출: 유형 먼저(카드를 바꾸면 패널 제목 · 선택 표시가 그 유형으로) · 범위 별도(선택한 테이블 — 주문 하나) → 만든 파일에 주 | timedOut | Test timeout of 300000ms exceeded. |
| behaviors/req-g6b16-c.spec.ts:444 | [MD-51] 속성에 건 기관 용어의 단어 약어가 바뀌면(사전 승인) — 모델은 자동으로 고치지 않고 판정이 ‘연결 기준 변경’(재검토 필요) | failed | Error: 신청 POST 시작 또는 새 확인 상태 |
| behaviors/req-g6b16-c.spec.ts:746 | [SC-40] 설정 › 기관 — 기관 정보 · 결재(사전 신청 최종 승인 · 결재선 템플릿 · 자기 승인) · 알림(메일) · 도메인 그룹 | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#st-pane-org') |
| behaviors/req-g6b16-c.spec.ts:754 | [MD-40] 시스템 표준 기준 지정 — [시스템 등록]에서 정한 DBMS(PostgreSQL) · 버전 · 기본 스키마가 그 시스템 설정에 그대로(읽기 전용), | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('.toast').last() |
| behaviors/req-g6b16-c.spec.ts:815 | [ST-R02] 시스템 등록(분류체계 = 기관 사전 하나) — 설정 › 시스템 [시스템 등록] → 고르기 상자에 새 시스템 선택 · 안내, 사전 선택 칸 없음 · | timedOut | Test timeout of 30000ms exceeded. |
| behaviors/standardize.spec.ts:156 | [BH-standardize-054] 확정한 적 없는 영역 — 띠 ③ 남은 용어 · 건수 · [용어 자동분석] 주 버튼 | failed | Error: expect(received).toBe(expected) // Object.is equality / Expected: "fresh comb 2 unreg 1 okapply 0" |
| behaviors/std-import-g6b14-a.spec.ts:1094 | [BH-standardize-068] 표준 속성이 쓰는 용어가 사전에서 삭제되면 — ‘조합 가능’ · ‘T-GONE 표준 연결 끊김 — 사전에서 삭제된 용어 ‘{ | failed | Error: 판정 목록 최신(ec2b69f3-9f75-4df6-ae2f-59a32d747924) |
| behaviors/std-import-g6b14-b.spec.ts:509 | [BH-import-excel-090] 검사가 끝나면 — 띠 ‘사전 기준 표준 예상 n%(가져올 컬럼 N개 중 m개가 사전 용어) · 사전에 없는 용어 n개 ·  | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('section[data-step="3"]') |
| behaviors/std-import-g6b14-b.spec.ts:573 | [BH-import-excel-070][BH-import-excel-004] 기존 영역 [가져오기] — 개수는 같고 추가 · 제외 대상만 바뀌면 추가 계획 탭 · | failed | Error: expect(locator).toContainText(expected) failed / Locator: locator('#steps [aria-current="step"]') |
| perf/dict-search-perf.spec.ts:274 | [SC-10] 가상화 표(23 §6 #3) — 빈 검색으로 끝까지 내릴 때 DOM에 그린 결과 행 수 · (참고) 입력 → 행 그림 시간 | failed | Error: 끝까지 받으면 받은 건수 = 전체 |
| states/mockup-states.spec.ts:5 | [MS-approvals-2] 결재함 · 문서 상세 · 자기 승인 · 반려 — 엑셀 문서 @tmulti | failed | Error: 시험 데이터 doc:excel 없음 — 사전 엑셀 일괄 문서를 만드는 API가 없음 — POST /api/v1/approvals 400 {"code":"VALIDATION_MALFORMED","message":"요청을 처리하지 않았습니다. 요청 내용이 올바르지 않습니다. 새 |
| states/mockup-states.spec.ts:7 | [MS-approvals-4] 결재함 · 문서 상세 · 자기 승인 · 반려 — 최종 승인 차례(이현업) @town | failed | Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 |
| states/mockup-states.spec.ts:24 | [MS-ddl-1] DDL 출력 · 게이트 B · DBMS 비교 — 기본 @tmulti | failed | Error: DBMS 비교 |
| states/mockup-states.spec.ts:31 | [MS-dictionary-1] 표준 사전 통합 검색 · 상세 · 등록 신청 — 기본(최근 변경) @tmulti | failed | Error: 최근 변경 |
| states/mockup-states.spec.ts:32 | [MS-dictionary-1] 표준 사전 통합 검색 · 상세 · 등록 신청 — 기본(최근 변경) @tview | failed | Error: 최근 변경 |
| states/mockup-states.spec.ts:35 | [MS-dictionary-3] 표준 사전 통합 검색 · 상세 · 등록 신청 — 편집용 내려받기 @tmulti | failed | Error: 편집용 내려받기 |
| states/mockup-states.spec.ts:56 | [MS-import-excel-2] 모델 엑셀 가져오기(정의서 · 테이블 설계 → 모델) — 오류 예시 @tmulti | timedOut | Test timeout of 30000ms exceeded. |

## 못 돈 시험(세션 종료)
- behaviors/approvals-g6b11-b.spec.ts:354 [BH-approvals-077] 항목 탭 · 모델 — ‘연결된 용어 신청 n’ 표(속성 · 신청 링크 · 
- behaviors/approvals-g6b11.spec.ts:219 [BH-approvals-092][BH-approvals-099] 진행 중 · 내 차례 아님 — 승인 · 반
- behaviors/model-g6b02.spec.ts:272 [BH-model-081][BH-model-083][BH-model-084] tmod: 빈 검색창 → 안내 
- behaviors/model-g6b03.spec.ts:339 [BH-model-160] 한글 조합 중 Enter · Esc는 입력기에만 — 엔터티 이름 · 속성 이름 모
- behaviors/model-g6f01.spec.ts:193 [BH-model-208] 배타 도구로 첫 관계선 클릭 → 선이 골라짐 표시 · 안내 ‘두 번째 관계선을 클
- behaviors/shell.spec.ts:24 [SC-00] 홈: 상단 바(로고 · 주 메뉴 · 검색 · 알림 · 사용자)와 왼쪽 모델 트리가 그려지고, 
- behaviors/std-import-g6b14-b.spec.ts:704 [BH-import-excel-099] 주소의 요청 시스템(SCM)이 다른 시스템(ERP)으로 바뀌어 열리면
- behaviors/system-g6b12.spec.ts:157 [BH-system-001] 주소 열기 — 제목 = 시스템 이름 · 배지 ‘DBMS 버전 · 스키마’ · 브
- behaviors/uir.spec.ts:26 [UIR-06] 로그인 실패: ‘ID 또는 비밀번호가 맞지 않습니다’ + 계속 틀리면 잠김 · 관리자 초기화
- rbac/collab-permissions.spec.ts:220 [RBAC-collab][model.view][F-391] 접속 — 쿠키 없음 · 모르는 세션 · 로그아웃한
- rbac/permissions.spec.ts:126 [R-15] tadm · audit.view · -
- rbac/standard-content-audit.spec.ts:39 [R-04] 권한표 · PERMS — 표준 내용 권한(type.std · type.add · dict.gro
- scenarios/s01-role-menus.spec.ts:56 [S-01] 로그인 가능한 시험 계정 11개가 모두 기대 표에 있다
- scenarios/s02-dict-approve.spec.ts:50 [S-02][MD-20] 0. tadm 시작 정책 읽기 · 사전 신청 최종 승인 켬
- scenarios/s03-dict-reject-withdraw.spec.ts:71 [S-03] 준비: tadm 시작 정책 읽기 · 사전 신청 최종 승인 켬 · 계정별 창
- scenarios/s04-self-approval.spec.ts:56 [S-04][R-02] 0. tadm 자기 승인 허용 · 사전 신청 최종 승인 끔 · 사유 → 저장: 마지막
- scenarios/s05-co-edit.spec.ts:311 [S-05][BH-model-029][BH-model-038][BH-model-243] ① tmod ‖ tm
- scenarios/s06-confirm-lock.spec.ts:233 [S-06] 0. 준비 — tadm ERP · 영역 2개(API) · collab · 계정 5개 컨텍스트 ·
- scenarios/s07-scope-403.spec.ts:218 [S-07] ① 준비 — tadm: 시스템 ERP · SCM · RQMS, 영역 ERP 인사관리 · SCM 
- scenarios/s08-ddl-gate-b.spec.ts:214 [S-08][SC-37][BH-ddl-032][BH-ddl-016][BH-ddl-017][BH-ddl-021
- scenarios/s09-temp-password.spec.ts:36 [S-09][BH-login-028] tdatmp 로그인 → 비밀번호 변경 화면
- scenarios/s13-revoke-session.spec.ts:105 [S-13] 두 창 로그인: tmod는 모델러로 화면 · API를 쓰는 중, tadm은 설정 › 사용자
- scenarios/s14-dict-view.spec.ts:152 [S-14][SC-10] 세 계정 모두 /dictionary가 열리고 같은 검색어의 결과 행 · 건수 줄이 
- scenarios/s15-excel-import.spec.ts:141 [S-15][SC-36a][BH-import-excel-001][BH-import-excel-003][BH-
- scenarios/s16-import-standardize.spec.ts:185 [S-16][BH-standardize-006] ① 가져오기 → 연결 — tmod: 로그인 화면 → 엑셀 정
- scenarios/s18-first-standardize.spec.ts:257 [S-18][BH-approvals-162] ① 0단계 사전 준비 — tmodin: 사전 신청(새 단어 ‘멤
- scenarios/s19-save-recover.spec.ts:265 [S-19][BH-model-029] ① 저장 표시 — tmod: 인사관리 E1 이름 고침 → ‘저장 중’ 
- scenarios/s20-import-revert.spec.ts:325 [S-20][BH-import-excel-096] ① tmod: F0을 새 영역 ‘S20’으로 화면 가져오기
- scenarios/s25-biz-review.spec.ts:234 [S-25][FB-7] 0. 준비 — tadm이 ERP(인사관리 · 급여) · RQMS(요구사항) 만들기 ·
