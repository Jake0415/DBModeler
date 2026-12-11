F-번호 | 분류 | 근거 한 줄
--- | --- | ---
F-052 | B | rules std-align.ts:116~124 · collab bulk.ts에 자식 FK 전파 없음(모델 검증 FK 타입 경고로는 보임)
F-696 | B | worker judge/rows.ts:13~24 '추정' 그대로, term-sig.ts 사용처 없음
F-856 | B | areaRules.ts:4 · catalog.service.ts:34 검토 중 문서 번호 칸 없음. system-g6b12 518 실패 예상
F-857 | B | SystemPage.tsx:72~82 checkUser가 401도 unknown 처리 → 권한 회수 뒤 로그인 화면 대신 토스트. system-g6b12 737 실패 예상
F-943 | B | 서버 몫 남음 — stdSettle.ts:6 엔터티 용어 반려 때 미승인 물리명 지우기 미구현
F-1025 | B | UploadsPage.tsx:375 재검증 필요 배지가 고른 행에만(목록 계약에 stale 없음)
F-1043 | B | dict.sql.ts:157~165 pend()가 res='edit'만 → '내 신청 중'에 추가 신청 새 이름 없음
F-1186 | B | rules policyConflicts에 소수점 기호 '_' 충돌 검사 없음
F-1194 | B | ModelObjTree.tsx navOf 'ddl'이 고른 사본 기준을 넘기지 않음
F-835 | C | 성능 환경
F-837 | C | 남은 fixme 묶음
F-860 | C | s18 — 제품 쪽 flowBand · BulkBar 있음, 재실행
F-987 | C | excel-import-p3 E2E fixme
F-1045 | C | s18 재실행
F-033 | D | 영역 삭제 · 보관 자체가 P6(D-094)
F-050 | D | apps/api에 프로필 수정 요청 기능이 아직 없음(FB-11 미결) — 만들 때 한 트랜잭션
F-190 | D | 감사 · 설정 가드 있음, ops-status 화면은 아직 없음(P6)
F-241 | D | DB 카탈로그 단계 켤 때
F-689 | D | 525 물리 기준은 872로 들어감. 370 · 343 · 450은 해당 E2E 결과를 봐야 함
F-720 | D | grid.ts:233 ldStep 'lock' 뒤 다시 풀리는지 호출부를 봐야 함(값 손실 없음)
F-743 | D | approvals-4 @town 403 · dictionary-3 · model-4 시나리오 재실행 필요
F-745 | D | dict-grid-g6b13 1016 재실행 필요
F-750 | D | 배포 전, 발생 안 함
F-783 | D | 413 · 515는 고쳐짐(viewModel.ts:68 · WorkPanel.tsx undoAct), 108b · login-018 · PH-R04는 재실행 필요
F-950 | D | s18 469줄 재실행 필요(entRow 조건)
F-1067 | D | 이번 전체 시험에서 excel-import-page.test.ts가 초록이면 A
F-1121 | D | 드문 경합(SSE 5번 연속) — P6 가능
F-1137 | D | 같은 속성 id가 두 엔터티에 있을 때만
F-1140 | D | rowDomainName 쉼표만 되살림 — 드문 설정 되돌리기
F-1142 | D | 수 ms 경합 — P6 가능
F-1148 | D | 수 ms 경합, 조정자가 하향 — P6 가능
F-1159 | D | 열린 화면만 늦게 갱신, 확정 신청 때 서버가 다시 검사 — 계약(SSE) 필요
F-1160 | D | 서버가 키 불일치를 거절해 잘못 지우지 않음 — P6 가능
F-1165 | D | SentProposal 같은 키 재전송 있음 — 거의 무해
F-1167 | D | 승인 때 최신 기준으로 다시 검사 — P6 가능
F-1173 | D | 두 탭 경합 + 같은 영역 두 번째 ?focus= 이동 무시(05는 화면에서 확인 필요)
F-1176 | D | 타입 중지와 모델 저장 경합 — 공유 잠금 유무 확인 필요
F-1180 | D | 자료 손실 의심 — T-P3-043 조사 중
F-019 | A | 처리됨 표시(fkCand.ts 접두어 묶음별 miss)
F-034 | A | model-doc checkpoint-restore 시험
F-049 | A | collab tx.ts:104 · work.ts 저장과 같은 트랜잭션
F-051 | A | domain/std-align.ts:187~214 relink 감시 칸에 t · len · scale · domain 포함(alignWatch)
F-069 | A | 처리됨 표시 b98642f
F-078 | A | 처리됨 표시 b98642f
F-084 | A | 처리됨 표시 b98642f
F-092 | A | packages/db/package.json:11 --env-file-if-exists
F-093 | A | 4b8eeb38
F-111 | A | auth/session.service.ts:212~219 원자 증가
F-138 | A | 3cba3dad
F-279 | A | 닫음 표시 — T-P1-28
F-283 | A | 닫음 표시 — T-P2-010
F-302 | A | dict 계약 '앞 5단어'
F-307 | A | DictionaryPage.tsx:914 '금칙어: forbidHit' 표시(결과 순서 · 문구는 E2E 254 시험이 판정)
F-324 | A | idempotency 공용 헬퍼
F-340 | A | 33315a3c
F-364 | A | a4c594a
F-378 | A | a071ea30
F-391 | A | ab034c92
F-422 | A | df144903
F-443 | A | Done.tsx:128 고친 항목 목록 · alsoRemove, 닫음 표시
F-449 | A | 4b8eeb38
F-457 | A | s15 fixme 해제
F-492 | A | 2bfefa28
F-495 | A | c0bd42ca
F-496 | A | 70434ea2
F-572 | A | 닫음 표시 — T-P2-602s
F-590 | A | 닫음 표시 — T-P2-FC1 aefb7ce
F-608 | A | 닫음 표시 — T-P2-FC1 aefb7ce
F-611 | A | 닫음 표시 — T-P2-406r2 23894fe
F-619 | A | 닫음 표시 — T-P2-504r
F-624 | A | 1e9e9996
F-642 | A | 84b3f192
F-648 | A | 66ec5c4a
F-659 | A | 닫음 표시 — FC1 7d11622b
F-685 | A | 1711d6bb · 987bc8f7
F-690 | A | T-P3-004 · 005 · 006 병합(계약 · 서버 · 화면)
F-693 | A | rules/dict-scope.ts(T-P3-007)
F-698 | A | 3aee29a8
F-704 | A | e6e141ec, judge.integration 343
F-714 | A | c0f47ca4
F-737 | A | 후보 API 계약 · 시험(g6f20-contract.test.ts:55)
F-740 | A | e4ab6362 · ff736a9d
F-748 | A | a525b337
F-751 | A | 1df12095
F-752 | A | a1e09046
F-753 | A | af286f15
F-755 | A | a2197431
F-768 | A | c6fd6cfc
F-771 | A | 99f00d2f
F-780 | A | c25d7cce
F-786 | A | d812788d
F-801 | A | 858bda36
F-803 | A | ea395731
F-808 | A | 094bd7b9
F-809 | A | 99a596ea · 3fe7e359
F-811 | A | T-P3-707 s14 단언 되살림
F-828 | A | 84b3f192 · 0ebd5ca6
F-832 | A | 93f93f78
F-833 | A | 34365047
F-834 | A | 725b9c69
F-836 | A | eaf35989
F-858 | A | 46a750fc
F-859 | A | 46a750fc
F-871 | A | 169ad535
F-872 | A | model-versions.service.ts:341 phys 전달
F-901 | A | 169ad535
F-971 | A | d0dc58e2
F-1016 | A | 0314c650
F-1035 | A | 3bc7de80 · 4cf36958
F-1068 | A | 닫음 표시 — 039 c23f7fee
F-1069 | A | 닫음 표시 — 040 9ace5acd
F-1090 | A | 닫음 표시 — T-P3-110 84b2e68d
F-1115 | A | 3a06677c
F-003 | 제외 | 처리 시점 P4 이상 · P6
F-079 | 제외 | 하향
F-085 | 제외 | 하향
F-087 | 제외 | 하향
F-129 | 제외 | 하향
F-139 | 제외 | 하향
F-145 | 제외 | 하향
F-150 | 제외 | 하향
F-165 | 제외 | 하향
F-168 | 제외 | 하향
F-169 | 제외 | 하향
F-259 | 제외 | 처리 시점 P4 이상 · P6
F-260 | 제외 | 처리 시점 P4 이상 · P6
F-293 | 제외 | 처리 시점 P4 이상 · P6
F-294 | 제외 | 처리 시점 P4 이상 · P6
F-446 | 제외 | 하향
F-448 | 제외 | 하향
F-472 | 제외 | 하향
F-473 | 제외 | 하향
F-477 | 제외 | 하향
F-506 | 제외 | 심각도 중간
F-528 | 제외 | 처리 시점 P4 이상 · P6
F-548 | 제외 | 하향
F-623 | 제외 | 하향
F-625 | 제외 | 하향
F-738 | 제외 | 심각도 중간
F-744 | 제외 | 심각도 중간
F-779 | 제외 | 처리 시점 P4 이상 · P6
F-807 | 제외 | 처리 시점 P4 이상 · P6
F-916 | 제외 | 처리 시점 P4 이상 · P6
F-1054 | 제외 | 처리 시점 P4 이상 · P6
F-1105 | 제외 | 하향
F-1117 | 제외 | 처리 시점 P4 이상 · P6
F-1123 | 제외 | 처리 시점 P4 이상 · P6
F-1125 | 제외 | 처리 시점 P4 이상 · P6
F-1131 | 제외 | 처리 시점 P4 이상 · P6
F-1143 | 제외 | 처리 시점 P4 이상 · P6
F-1181 | 제외 | 처리 시점 P4 이상 · P6
F-1188 | 제외 | 처리 시점 P4 이상 · P6
F-1195 | 제외 | 처리 시점 P4 이상 · P6
F-1196 | 제외 | 처리 시점 P4 이상 · P6
