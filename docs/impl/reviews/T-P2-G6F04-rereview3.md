치명 0 · 높음 2 · 중간 2 · 낮음 0

T-P2-G6F04 재리뷰 3 · `6dafee1...fe51a8f` · outcome `failed`

- **TPG6F04-R2-04 고쳐짐.** 초기 바구니 로드가 세대를 올리지 않아 응답 순서와 관계없이 `?ids=`의 첫 탭이 적용됩니다. 사용자 방식·탭 변경은 늦은 응답의 화면 전환을 막고, 칸 입력·붙여넣기도 같은 동기 흐름에서 세대를 올립니다. [초기 응답](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:499) · [세대 갱신](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:243)
- **TPG6F04-R2-07 고쳐짐.** 실패 행은 선택할 수 없고 50건 상한과 결과 건수에서 빠집니다. [다시 확인]으로 정상 결과가 51건이 되면 앞 50건과 안내가 표시됩니다. 이 화면의 선택은 행별 체크박스로 이뤄집니다. [결과 집계](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:574) · [표시 상한](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:1409)
- **TPG6F04-R2-10 안 고쳐짐.** 단어 조회가 끝난 상태에서는 이름 A → B → A와 약어 비우기가 동작합니다. 불러온 약어가 있는 행은 손대기 전까지 값이 유지되고, 복원 시 재판별은 바구니 용어 행에만 적용됩니다. 조회 전 편집과 이번 버전에서 저장한 직접 입력 잠금에 회귀가 있습니다. [자동 채움](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/grid.ts:194) · [복원](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:127)

- **[TPG6F04-R3-01] 높음(회귀) · DictGridPage.tsx:348.** 바구니를 열자마자 용어명을 바꾸면, 첫 단어 조회가 끝나기 전에 미확인 조합을 불일치로 판정해 `ld`를 지우고 약어를 잠급니다. 수정 2에서는 조회가 끝나면 다시 비교했지만, 이번에는 조회가 성공해도 옛 약어가 남습니다. 원래 이름의 단어 조합을 확인할 수 있을 때까지 잠금 판정을 보류해야 합니다. [잠금 적용](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:348) · [목업 §856–857](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/docs/ux/mockups/dict-grid.html:856)
- **[TPG6F04-R3-02] 높음(회귀) · DictGridPage.tsx:127.** 바구니 용어의 약어를 현재 자동값과 같은 값으로 직접 다시 써서 잠근 뒤, 같은 바구니를 일반 복원하고 이름을 바꾸면 약어가 자동으로 바뀝니다. 복원 코드가 이번 버전에서 직접 입력해 저장한 `abbrT`도 지웁니다. 이전 형식의 저장본에만 값 기반 재판별을 적용해야 합니다. [복원](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:127) · [직접 입력 후 잠금 사양](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/docs/ux/mockups/dict-grid.html:428)

**참고**

- **[TPG6F04-R3-03] 중간 · DictGridPage.tsx:1060.** 기존 코드에서 반영 후 다시 읽기가 미조회 상세를 기다리면, 판정 잠금이 풀린 뒤 사용자가 편집한 표를 늦은 응답이 덮을 수 있습니다. 세대 확인 없이 `s.bk` 전체를 교체합니다. 세대 갱신 지점은 [다시 불러오기]를 포함해 다섯 곳입니다. [반영 후 다시 읽기](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:1060) · [다시 불러오기](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:1500)
- **[TPG6F04-R3-04] 중간 · dict-grid-fix3.test.ts:96.** 시험 10건은 탭·행 유지, 건수·체크박스 상태, 약어 칸 값 또는 헬퍼 반환값을 단언합니다. 단어 조회를 지연한 첫 편집, 직접 잠근 이번 버전 저장본의 재복원, [다시 확인]으로 정상 결과가 50건에서 51건이 되는 전환은 검증하지 않습니다. [검색 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/test/dict-grid-fix3.test.ts:96) · [약어 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/test/dict-grid-fix3.test.ts:174)

대상 3파일을 정적으로 검토했습니다. `git diff --check 6dafee1...fe51a8f` 종료 코드는 0이며, 시험은 실행하지 않았습니다.