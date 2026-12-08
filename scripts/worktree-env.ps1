<#
.SYNOPSIS
  worktree마다 개발 DB와 포트를 따로 쓰도록 .env를 맞춘다 (docs/impl/00-orchestration-plan.md §1-6).

.DESCRIPTION
  - 작업 이름 = 현재 브랜치에서 'impl/' 를 뺀 것(또는 -Name).
  - DB 이름: neodb_<정리한 이름 앞 40자>_<원래 이름 해시 12자리> — 이름이 비슷해도 겹치지 않는다.
    이미 배정된 worktree는 기록된 DB 이름을 그대로 쓴다.
  - DB 역할(인프라 03 §6.1, T-P1-17): 역할 4개를 infra/postgres/initdb/10-roles.sql로 맞추고(클러스터 단위 · 다시 실행 안전 —
    비밀번호는 새로 만드는 역할에만 개발 값으로, 있는 공용 역할의 비밀번호는 그대로. 다시 맞추려면 -ResetRolePasswords),
    새 DB는 neodb_owner 소유로 만든 뒤 20-database.sql로 접속 · 소유를 맞춘다(기존 DB도 — 슈퍼유저 소유 개체를 neodb_owner로, 행은 그대로).
    .env 에는 주소 두 개: DATABASE_URL = 앱 계정 neodb_app, DATABASE_OWNER_URL = 소유 계정 neodb_owner(마이그레이션 · 시드).
  - API_PORT: 4400 ~ 4899, WEB_PORT = API_PORT + 1000. 다른 worktree에 배정된 포트와 사용 중인 포트는 피한다.
    COLLAB_PORT = API_PORT + 2000, COLLAB_RPC_PORT = API_PORT + 3000 (T-P2-G6E — E2E 의 collab · playwright.config.ts 가 읽는다).
    새로 배정할 때는 네 포트 모두 비어 있어야 한다. 이미 배정된 worktree 는 API_PORT 를 그대로 두고 collab 포트만 더한다.
    네 포트 중 하나라도 Fetch 표준 금지 포트($FetchBlockedPorts — 예: 6665 ~ 6669)면 그 API_PORT 후보는 건너뛴다(F-647).
    이미 금지 포트로 배정된 worktree 는 다음 실행 때 새로 고른다. 판정 확인: -PrintPorts -ApiPort 4665,4423 (아무것도 바꾸지 않음).
  - 배정 기록: <git 공용 디렉터리>/neodb-worktrees.json (모든 worktree가 같이 본다), 동시 실행은 잠금으로 막는다.
  - 기본 체크아웃(main 폴더)에서는 실행하지 않는다 — main 은 기본 DB 'neodb' 와 .env 그대로.
  - 개발 PostgreSQL 컨테이너는 main 체크아웃에서 `npm run db:up` 으로 띄운다. worktree에서 db:up 을 실행하지 않는다
    (compose 의 ./data/pg 경로가 worktree 폴더로 바뀌어 같은 이름의 컨테이너를 다시 만든다).
  - 의존성: main 체크아웃에 있는 apps/*/node_modules · packages/*/node_modules 를 이 worktree의 같은 경로에
    접합(Junction)으로 만든다(루트 node_modules 는 Orca 가 접합). 'main 접합' = Junction 이고 대상이 main 체크아웃의
    같은 상대 경로 node_modules 인 것 — 만들기 · 떼기가 같은 판정을 쓴다. 이미 있는 main 접합은 그대로, 그 밖(실제 폴더 ·
    다른 곳을 가리키는 접합 · 심볼릭 링크)은 건드리지 않고 경고.
  - -Drop 은 DB 를 지우기 전에 main 접합만 비재귀로 떼어 낸다(대상 폴더는 지우지 않는다). 떼지 않은 링크(다른 대상 접합 ·
    심볼릭 링크 · 떼기 실패)가 남으면 DB 를 지우지 않고 실패한다 — 아카이브 후크 실패 = Orca 가 폴더 삭제를 멈춘다.
  - 모드는 하나만(기본 · -ModulesOnly · -Drop · -Prune). 맞지 않는 스위치 조합은 아무것도 바꾸기 전에 거부한다.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Drop
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -ModulesOnly
#>
param(
  [string]$Name,          # 작업 이름을 직접 지정 (기본: 현재 브랜치)
  [switch]$Reset,         # 이 worktree의 DB를 지우고 다시 만든다
  [switch]$Seed,          # 마이그레이션 뒤 시드도 넣는다
  [switch]$NoMigrate,     # 마이그레이션을 건너뛴다
  [switch]$Drop,          # 이 worktree의 DB와 배정 기록을 지우고 끝낸다 (worktree 정리 때)
  [switch]$Adopt,         # 배정 기록 없이 남아 있는 같은 이름의 DB를 이 worktree가 넘겨받는다
  [switch]$TestAccounts,  # 시험 계정(계획 §9.1)도 다시 만든다 — npm run db:seed:test
  [switch]$ResetRolePasswords, # 있는 DB 역할(클러스터 공용 — main · 모든 worktree)의 비밀번호도 개발 값으로 다시 맞춘다(기본: 새 역할에만 씀)
  [switch]$ModulesOnly,   # 워크스페이스 안쪽 node_modules 접합만 맞추고 끝낸다 (DB · .env · Docker 를 건드리지 않음)
  [switch]$Prune,       # (어느 체크아웃에서든) -Target 으로 지정한, 폴더가 이미 사라진 worktree 하나의 DB와 배정 기록을 지운다
  [string]$Target,        # -Prune 대상 worktree 경로 (orca worktree rm --run-hooks 가 실패했을 때의 예비 수단)
  [switch]$PrintPorts,    # (시험용) -ApiPort 후보마다 네 포트 · 금지 포트 여부 · 고를 API_PORT 를 JSON 줄로 출력하고 끝낸다 — git · DB · .env 를 건드리지 않음
  [string]$ApiPort        # -PrintPorts 의 API_PORT 후보, 쉼표로 구분 (예: -ApiPort 4665,4423 — -File 실행은 배열을 나누지 않으므로 문자열로 받는다)
)

$ErrorActionPreference = 'Stop'

# --- 스위치 조합 확인 — 아무것도 바꾸기 전에(git · 접합 · Docker · 잠금 · .env 보다 먼저) 거부한다 (T-P0-06 수정 1)
#   모드는 하나만: 기본(DB 준비) · -ModulesOnly(접합만) · -Drop(이 worktree 정리) · -Prune(지운 worktree 하나 정리)
#   -Reset -Seed -NoMigrate -Adopt -TestAccounts -ResetRolePasswords = 기본에서만 / -Name = 기본 · -Drop / -Target = -Prune 에서만(필수)
function Stop-BadSwitches([string]$why) { throw "스위치 조합이 맞지 않습니다 — $why. 아무것도 바꾸지 않았습니다." }
$modeArgs = @()
if ($ModulesOnly) { $modeArgs += '-ModulesOnly' }
if ($Drop) { $modeArgs += '-Drop' }
if ($Prune) { $modeArgs += '-Prune' }
if ($PrintPorts) { $modeArgs += '-PrintPorts' }
if ($modeArgs.Count -gt 1) { Stop-BadSwitches "$($modeArgs -join ' · ') 는 함께 줄 수 없습니다(한 번에 하나)" }
$setupArgs = @()
if ($Reset) { $setupArgs += '-Reset' }
if ($Seed) { $setupArgs += '-Seed' }
if ($NoMigrate) { $setupArgs += '-NoMigrate' }
if ($Adopt) { $setupArgs += '-Adopt' }
if ($TestAccounts) { $setupArgs += '-TestAccounts' }
if ($ResetRolePasswords) { $setupArgs += '-ResetRolePasswords' }
if ($modeArgs.Count -and $setupArgs.Count) { Stop-BadSwitches "$($setupArgs -join ' · ') 는 기본 실행(DB 준비)에서만 씁니다 — $($modeArgs[0]) 와 함께 줄 수 없습니다" }
if ($PSBoundParameters.ContainsKey('Name') -and ($ModulesOnly -or $Prune)) { Stop-BadSwitches "-Name 은 기본 실행과 -Drop 에서만 씁니다" }
if ($PSBoundParameters.ContainsKey('Name') -and $PrintPorts) { Stop-BadSwitches "-Name 은 기본 실행과 -Drop 에서만 씁니다" }
if ($PSBoundParameters.ContainsKey('ApiPort') -and -not $PrintPorts) { Stop-BadSwitches "-ApiPort 는 -PrintPorts 와 함께만 씁니다" }
if ($PrintPorts -and -not $ApiPort) { throw "-PrintPorts 는 -ApiPort <후보,...> 와 함께만 실행합니다." }
if ($PSBoundParameters.ContainsKey('Target') -and -not $Prune) { Stop-BadSwitches "-Target 은 -Prune 과 함께만 씁니다(-Drop 은 언제나 지금 worktree 를 정리합니다)" }
if ($Prune) {
  if (-not $Target) { throw "-Prune 은 -Target <지운 worktree 경로> 와 함께만 실행합니다(한 번에 하나)." }
  # 상대 경로는 받지 않는다 — 기록 조회와 폴더 확인이 같은 절대 경로를 쓰게(경로 해석 기준 차이로 살아 있는 worktree DB를 지우지 않게)
  # 드라이브 문자 + \ (예: C:\...) 또는 UNC(\\서버\...)만 — 'D:worktree' · '\worktree' 처럼 현재 위치에 따라 바뀌는 경로는 거부
  if ($Target -notmatch '^[A-Za-z]:[\\/]' -and $Target -notmatch '^\\\\[^\\]+\\') { throw "-Target 은 완전한 절대 경로(C:\... 또는 \\서버\...)로 주세요: $Target" }
}

$Container = 'neodb-dev-postgres'
$PgUser = 'neodb'
$PgHostPort = 55432
# 역할 비밀번호 — 개발 전용 값(infra/docker-compose.dev.yml NEODB_*_PASSWORD · .env.example 주소와 같아야 한다, packages/db/test/db-roles.test.ts가 본다)
$RolePasswords = [ordered]@{
  'NEODB_OWNER_PASSWORD' = 'neodb-owner-dev'
  'NEODB_APP_PASSWORD' = 'neodb-app-dev'
  'NEODB_RO_PASSWORD' = 'neodb-ro-dev'
  'NEODB_BACKUP_PASSWORD' = 'neodb-backup-dev'
}
$PortMin = 4400
$PortSpan = 500
$CollabPortOffset = 2000      # COLLAB_PORT = API_PORT + 2000 (scripts/playwright-reporters.mjs COLLAB_PORT_OFFSET 와 같아야 한다)
$CollabRpcPortOffset = 3000   # COLLAB_RPC_PORT = API_PORT + 3000 (COLLAB_RPC_PORT_OFFSET)
$WebPortOffset = 1000         # WEB_PORT = API_PORT + 1000
# Fetch 표준 금지 포트(https://fetch.spec.whatwg.org/#port-blocking — node_modules/undici/lib/web/fetch/constants.js badPorts 와 같은 목록).
# 시험의 Node fetch · WebSocket(undici)과 브라우저가 이 포트로는 접속하지 않는다(F-647) — 네 포트 중 하나라도 걸리면 그 API_PORT 후보를 건너뛴다.
$FetchBlockedPorts = @(
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79,
  87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137,
  139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532,
  540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723,
  2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679,
  6697, 10080
)
# API_PORT 하나에서 정해지는 네 포트(오프셋 규칙 — scripts/playwright-reporters.mjs · playwright.config.ts 가 같은 오프셋을 가정)
function Get-WorktreePorts([int]$api) {
  return [ordered]@{ API_PORT = $api; WEB_PORT = $api + $WebPortOffset; COLLAB_PORT = $api + $CollabPortOffset; COLLAB_RPC_PORT = $api + $CollabRpcPortOffset }
}
# 네 포트 중 Fetch 금지 포트에 걸린 것(이름=포트). 비었으면 쓸 수 있는 후보
function Get-BlockedWorktreePorts([int]$api) {
  $hit = [ordered]@{}
  $ports = Get-WorktreePorts $api
  foreach ($k in $ports.Keys) { if ($FetchBlockedPorts -contains $ports[$k]) { $hit[$k] = $ports[$k] } }
  return $hit
}
# API_PORT 고르기: $PortMin + ($base + i) % $PortSpan 순서로, 금지 포트에 걸리지 않고 $taken 에 없고 $isFree 가 참인 첫 후보. 없으면 $null
function Select-ApiPort([int]$base, [hashtable]$taken, [scriptblock]$isFree) {
  for ($i = 0; $i -lt $PortSpan; $i++) {
    $p = $PortMin + (($base + $i) % $PortSpan)
    if ($taken[$p]) { continue }
    if ((Get-BlockedWorktreePorts $p).Count) { continue }
    if (& $isFree $p) { return $p }
  }
  return $null
}

# --- -PrintPorts(시험용): 후보마다 JSON 한 줄 — 금지 포트 판정과 고르기(배정 기록 · 사용 중 확인 없이)만 보여 주고 끝낸다
if ($PrintPorts) {
  foreach ($s in ($ApiPort -split '[,\s]+' | Where-Object { $_ })) {
    if ($s -notmatch '^\d+$') { throw "-ApiPort 후보는 숫자여야 합니다: $s" }
    $a = [int]$s
    if ($a -lt $PortMin -or $a -ge ($PortMin + $PortSpan)) { throw "-ApiPort 는 $PortMin ~ $($PortMin + $PortSpan - 1) 안이어야 합니다: $a" }
    $blocked = Get-BlockedWorktreePorts $a
    $picked = Select-ApiPort ($a - $PortMin) @{} { param($p) $true }
    [pscustomobject]@{ candidate = $a; ports = (Get-WorktreePorts $a); blocked = $blocked; skipped = [bool]$blocked.Count; picked = $picked; pickedPorts = (Get-WorktreePorts $picked) } | ConvertTo-Json -Compress -Depth 4
  }
  return
}

# 네이티브 명령: stderr 를 따로 받고 종료 코드로 판단한다 (PowerShell 5.1 NativeCommandError 회피)
function Invoke-Native([string]$exe, [string[]]$argv) {
  if (-not (Get-Command $exe -CommandType Application -ErrorAction SilentlyContinue)) { throw "'$exe' 실행 파일을 찾지 못했습니다(PATH 확인)." }
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $global:LASTEXITCODE = $null
    $errFile = [System.IO.Path]::GetTempFileName()
    $out = & $exe @argv 2> $errFile
    $code = $LASTEXITCODE
    $err = (Get-Content $errFile -Raw -ErrorAction SilentlyContinue)
    Remove-Item $errFile -Force -ErrorAction SilentlyContinue
  } finally { $ErrorActionPreference = $prev }
  if ($null -eq $code) { throw "'$exe' 실행 결과(종료 코드)를 받지 못했습니다." }
  return [pscustomobject]@{ Code = $code; Out = (($out | Out-String).Trim()); Err = ("$err").Trim() }
}
function Invoke-Psql([string]$sql) {
  # CREATE/DROP DATABASE 는 트랜잭션 밖에서만 되므로 SET 을 붙이지 않고 PGOPTIONS 로 NOTICE 를 끈다
  $r = Invoke-Native 'docker' @('exec', '-e', 'PGOPTIONS=-c client_min_messages=warning', $Container, 'psql', '-U', $PgUser, '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-tA', '-c', $sql)
  if ($r.Code -ne 0) { throw "psql 실패(종료 코드 $($r.Code)): $($r.Err)" }
  return $r.Out
}
# 초기화 SQL(infra/postgres/initdb/<파일>)을 컨테이너에 복사해 슈퍼유저 psql로 실행한다 — 개발 compose 초기화 · npm run db:roles 와 같은 SQL.
# 역할 비밀번호는 docker exec -e <이름>으로만 넘긴다(값은 이 프로세스 환경에서 잠깐 — 명령 줄에 쓰지 않는다). NOTICE 줄만 보여 준다.
# 넘긴 비밀번호는 새로 만드는 역할에만 쓰인다 — $resetPw(-ResetRolePasswords)일 때만 있는 역할의 비밀번호도 다시 맞춘다(리뷰 TP117-02).
# 오류 · 알림 출력에서 역할 비밀번호 값을 가린다(리뷰 TP117-05 — psql 오류 문맥에 ALTER ROLE … PASSWORD 문장이 섞일 수 있다).
function Hide-RoleSecrets([string]$text) {
  $out = "$text"
  foreach ($v in $RolePasswords.Values) { if ($v) { $out = $out.Replace($v, '***') } }
  return $out
}
function Invoke-PsqlFile([string]$file, [string]$dbName, [bool]$resetPw = $false) {
  $src = Join-Path $root "infra\postgres\initdb\$file"
  if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { throw "초기화 SQL이 없습니다: $src" }
  $dst = "/tmp/neodb-wt-$PID-$file"
  $r = Invoke-Native 'docker' @('cp', $src, "${Container}:$dst")
  if ($r.Code -ne 0) { throw "docker cp 실패($file): $($r.Err)" }
  $argv = @('exec', '-e', 'PGCLIENTENCODING=UTF8')
  foreach ($k in $RolePasswords.Keys) { $argv += @('-e', $k) }
  if ($resetPw) { $argv += @('-e', 'NEODB_RESET_ROLE_PASSWORDS=1') }
  $argv += @($Container, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', $PgUser, '-d', $dbName, '-f', $dst)
  $prevEnc = [Console]::OutputEncoding
  try {
    foreach ($k in $RolePasswords.Keys) { Set-Item -Path "Env:$k" -Value $RolePasswords[$k] }
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
    $r = Invoke-Native 'docker' $argv
  } finally {
    [Console]::OutputEncoding = $prevEnc
    foreach ($k in $RolePasswords.Keys) { Remove-Item -Path "Env:$k" -ErrorAction SilentlyContinue }
    Invoke-Native 'docker' @('exec', $Container, 'rm', '-f', $dst) | Out-Null
  }
  if ($r.Code -ne 0) { throw "초기화 SQL 실패($file, DB $dbName, 종료 코드 $($r.Code)): $(Hide-RoleSecrets $r.Err)" }
  foreach ($l in ("$($r.Out)`n$($r.Err)" -split "`r?`n")) { if ($l -match 'NOTICE:\s*(.*)$') { Write-Host "  $(Hide-RoleSecrets $Matches[1])" } }
}
function Get-NormPath([string]$p) { return [System.IO.Path]::GetFullPath($p).TrimEnd('\', '/').ToLowerInvariant() }
function Test-SamePath([string]$a, [string]$b) { try { return (Get-NormPath $a) -eq (Get-NormPath $b) } catch { return $false } }
# main 보호 — 일반 실행 · 접합 만들기 · 접합 떼기가 모두 이 조건 하나를 쓴다
function Assert-NotMainCheckout([string]$main, [string]$here) {
  if (Test-SamePath $main $here) { throw "기본 체크아웃($main)에서는 실행하지 않습니다. main 은 기본 DB 'neodb' 와 .env · node_modules 를 그대로 둡니다. 작업 worktree에서 실행하세요." }
}

# --- 저장소 · worktree 확인
$r = Invoke-Native 'git' @('rev-parse', '--show-toplevel')
if ($r.Code -ne 0) { throw "git 저장소가 아닙니다: $($r.Err)" }
$root = $r.Out
$r = Invoke-Native 'git' @('worktree', 'list', '--porcelain')
if ($r.Code -ne 0) { throw "git worktree 목록 조회 실패: $($r.Err)" }
$mainPath = (($r.Out -split "`r?`n") | Where-Object { $_ -like 'worktree *' } | Select-Object -First 1) -replace '^worktree ', ''
if (-not $Prune) { Assert-NotMainCheckout $mainPath $root }   # -Prune 은 접합을 다루지 않는다(위 조합 확인으로 -Drop · -ModulesOnly 와 함께 올 수 없음)
$r = Invoke-Native 'git' @('rev-parse', '--git-common-dir')
if ($r.Code -ne 0) { throw "git 공용 디렉터리 조회 실패: $($r.Err)" }
$commonDir = $r.Out
if (-not [System.IO.Path]::IsPathRooted($commonDir)) { $commonDir = Join-Path $root $commonDir }
$registryPath = Join-Path $commonDir 'neodb-worktrees.json'
$rootKey = Get-NormPath $root

# --- 워크스페이스 안쪽 node_modules 접합 (T-P0-06)
#   Orca 새 worktree는 루트 node_modules 만 main 체크아웃으로 접합한다. 루트로 끌어올려지지 않은 의존성
#   (예: apps/api/node_modules 의 @nestjs/* — 고정 버전 tslib 2.9.1 등이 루트 버전과 달라 안쪽에 설치됨)은
#   main 의 같은 경로를 접합(Junction)해서 쓴다.
#   'main 접합' = Junction 이고 대상이 main 체크아웃의 같은 상대 경로 node_modules — 만들기 · 떼기가 같은 판정(Test-MainJunction)을 쓴다.
#   떼어 낼 때는 main 접합만 비재귀 삭제로 지운다 — 접합 대상(main 쪽 폴더)은 절대 건드리지 않는다.
$WorkspaceDirs = @('apps', 'packages')   # 루트 package.json workspaces = apps/* · packages/*
# 경로 하나의 종류: none · dir · file · junction · symlink · reparse(그 밖의 재분석 지점) · error(조회 실패 — 없음으로 치지 않는다)
#   속성으로 판단하므로 대상이 사라진 접합도 잡는다(Test-Path 는 대상을 따라간다)
function Get-PathEntry([string]$p) {
  try { $a = [System.IO.File]::GetAttributes($p) }
  catch [System.IO.FileNotFoundException], [System.IO.DirectoryNotFoundException] { return [pscustomobject]@{ Kind = 'none'; Target = $null; Note = $null } }
  catch { return [pscustomobject]@{ Kind = 'error'; Target = $null; Note = $_.Exception.Message } }
  if (($a -band [System.IO.FileAttributes]::ReparsePoint) -eq 0) {
    $k = if (($a -band [System.IO.FileAttributes]::Directory) -ne 0) { 'dir' } else { 'file' }
    return [pscustomobject]@{ Kind = $k; Target = $null; Note = $null }
  }
  try { $it = Get-Item -LiteralPath $p -Force } catch { return [pscustomobject]@{ Kind = 'error'; Target = $null; Note = $_.Exception.Message } }
  $k = switch ("$($it.LinkType)") { 'Junction' { 'junction' } 'SymbolicLink' { 'symlink' } default { 'reparse' } }
  return [pscustomobject]@{ Kind = $k; Target = (@($it.Target) | Select-Object -First 1); Note = $null }
}
function Test-MainJunction($entry, [string]$mainNodeModules) {
  return ($entry.Kind -eq 'junction' -and $entry.Target -and (Test-SamePath $entry.Target $mainNodeModules))
}
# main 접합이 아닌 것을 건드리지 않을 때의 경고 문구(만들기 · 떼기 공통)
function Get-ForeignNote([string]$p, $entry, [string]$mainNodeModules) {
  switch ($entry.Kind) {
    'junction' { return "접합이 다른 곳을 가리켜 그대로 둡니다: $p → $($entry.Target) (main 접합이면: $mainNodeModules)" }
    'symlink' { return "접합(Junction)이 아닌 심볼릭 링크라 그대로 둡니다: $p → $($entry.Target)" }
    'reparse' { return "접합이 아닌 재분석 지점이라 그대로 둡니다: $p" }
    'error' { return "종류를 확인하지 못해 그대로 둡니다: $p ($($entry.Note))" }
    default { return "실제 폴더가 있어 건드리지 않습니다: $p" }
  }
}
function Sync-WorkspaceModules([string]$main, [string]$wt) {
  Assert-NotMainCheckout $main $wt
  $made = 0; $kept = 0; $warned = 0
  foreach ($ws in $WorkspaceDirs) {
    $dir = Join-Path $main $ws
    if (-not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
    foreach ($pkg in @(Get-ChildItem -LiteralPath $dir -Directory)) {
      $src = Join-Path $pkg.FullName 'node_modules'
      if ((Get-PathEntry $src).Kind -ne 'dir') { continue }   # main 쪽이 실제 폴더일 때만
      $rel = "$ws\$($pkg.Name)\node_modules"
      $wsDir = Join-Path $wt "$ws\$($pkg.Name)"
      if (-not (Test-Path -LiteralPath (Join-Path $wsDir 'package.json') -PathType Leaf)) {
        Write-Host "  건너뜀  : $rel — 이 브랜치에 그 워크스페이스가 없습니다"
        continue
      }
      $dst = Join-Path $wsDir 'node_modules'
      $e = Get-PathEntry $dst
      if ($e.Kind -eq 'none') {
        New-Item -ItemType Junction -Path $dst -Target $src | Out-Null
        Write-Host "  접합    : $rel → $src"
        $made++
      } elseif (Test-MainJunction $e $src) {
        $kept++
      } else {
        $note = Get-ForeignNote $dst $e $src
        if ($e.Kind -in 'dir', 'file') { $note += ' (main 것을 쓰려면 이 폴더를 직접 지운 뒤 다시 실행)' }
        Write-Warning $note
        $warned++
      }
    }
  }
  Write-Host "의존성 접합: 새로 $made · 그대로 $kept · 경고 $warned"
}
# 떼어 내지 않고 남긴 링크 수를 돌려준다 — 실제 폴더는 worktree 것이라 세지 않는다(폴더와 함께 지워진다)
function Remove-WorkspaceModuleLinks([string]$main, [string]$wt) {
  Assert-NotMainCheckout $main $wt
  $removed = 0; $left = 0
  foreach ($ws in $WorkspaceDirs) {
    $dir = Join-Path $wt $ws
    if (-not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
    foreach ($pkg in @(Get-ChildItem -LiteralPath $dir -Directory)) {
      $p = Join-Path $pkg.FullName 'node_modules'
      $src = Join-Path $main "$ws\$($pkg.Name)\node_modules"   # main 체크아웃의 같은 상대 경로
      $e = Get-PathEntry $p
      if ($e.Kind -eq 'none') { continue }
      if ($e.Kind -in 'dir', 'file') { Write-Warning "$(Get-ForeignNote $p $e $src) — worktree 것이라 폴더와 함께 지워집니다"; continue }
      if (-not (Test-MainJunction $e $src)) { Write-Warning "$(Get-ForeignNote $p $e $src) — 떼어 내지 않습니다"; $left++; continue }
      try {
        # 비재귀 삭제 = 재분석 지점만 제거(RemoveDirectory). Remove-Item -Recurse 는 쓰지 않는다.
        [System.IO.Directory]::Delete($p, $false)
        if ((Get-PathEntry $p).Kind -ne 'none') { throw '지운 뒤에도 남아 있습니다' }
        Write-Host "  접합 해제: $p"
        $removed++
      } catch {
        Write-Warning "접합을 떼어 내지 못했습니다: $p ($($_.Exception.Message))"
        $left++
      }
    }
  }
  Write-Host "의존성 접합 해제: $removed · 남김 $left"
  return $left
}
$mainFull = [System.IO.Path]::GetFullPath($mainPath)
if ($Drop) {
  # 아카이브 후크(orca worktree rm --run-hooks): 폴더가 지워지기 전에 접합부터 떼어 낸다 — DB · Docker 상태와 상관없이 먼저
  $leftLinks = Remove-WorkspaceModuleLinks $mainFull $root
  if ($leftLinks -gt 0) {
    # 후크가 실패하면 Orca 가 폴더 삭제를 멈춘다 — 링크가 남은 채로 폴더를 지우면 링크 대상이 지워질 수 있다
    throw "떼어 내지 않은 링크 $leftLinks 개가 남아 여기서 멈춥니다(DB · 배정 기록은 그대로). 위 경고의 경로를 확인하고 'rmdir <경로>'(/s 없이)로 떼어 낸 뒤 다시 실행하세요."
  }
} elseif (-not $Prune) {
  Sync-WorkspaceModules $mainFull $root
  if ($ModulesOnly) { return }
}

if (-not $Name -and -not $Prune) {
  $r = Invoke-Native 'git' @('rev-parse', '--abbrev-ref', 'HEAD')
  if ($r.Code -ne 0) { throw "현재 브랜치 조회 실패: $($r.Err)" }
  if ($r.Out -eq 'HEAD') { throw "분리된 HEAD입니다. -Name 으로 작업 이름을 주세요." }
  $Name = $r.Out -replace '^impl/', ''
}

# --- DB 이름 (정리한 이름 + 원래 이름 해시)
$md5 = [System.Security.Cryptography.MD5]::Create()
$hash = $md5.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($Name))
$hex = -join ($hash[0..5] | ForEach-Object { $_.ToString('x2') })   # 12자리
$slug = ($Name.ToLowerInvariant() -replace '[^a-z0-9]+', '_').Trim('_')
if ($slug.Length -gt 40) { $slug = $slug.Substring(0, 40).TrimEnd('_') }
if (-not $slug) { $slug = 'wt' }
$db = "neodb_${slug}_$hex"   # [a-z0-9_] 만 — SQL 식별자로 안전

# --- 컨테이너 확인
$r = Invoke-Native 'docker' @('ps', '--filter', "name=^/$Container$", '--format', '{{.Names}}')
if ($r.Code -ne 0) { throw "Docker에 접속하지 못했습니다(Docker Desktop 실행 여부 확인): $($r.Err)" }
if ($r.Out -ne $Container) { throw "개발 DB 컨테이너($Container)가 실행 중이 아닙니다. main 체크아웃에서 'npm run db:up' 을 먼저 실행하세요." }

# --- 배정 기록 (잠금 안에서 읽고 쓴다)
function Read-Registry {
  $h = @{}
  if (Test-Path $registryPath) {
    $raw = [System.IO.File]::ReadAllText($registryPath, [System.Text.Encoding]::UTF8)
    if ($raw.Trim()) {
      $obj = $raw | ConvertFrom-Json
      foreach ($p in $obj.PSObject.Properties) { $h[$p.Name] = $p.Value }
    }
  }
  return $h
}
function Write-Registry($h) {
  $tmp = "$registryPath.tmp"
  $json = ($h | ConvertTo-Json -Depth 4)
  if (-not $json) { $json = '{}' }
  [System.IO.File]::WriteAllText($tmp, $json, (New-Object System.Text.UTF8Encoding $false))
  if (Test-Path $registryPath) { [System.IO.File]::Replace($tmp, $registryPath, [NullString]::Value) } else { [System.IO.File]::Move($tmp, $registryPath) }
}
function Test-PortFree([int]$p) { return -not (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) }

# 잠금: git 공용 디렉터리의 잠금 파일을 독점으로 연다 (세션과 상관없이 모든 worktree가 같이 본다)
$lockPath = Join-Path $commonDir 'neodb-worktrees.lock'
$lock = $null
$deadline = (Get-Date).AddMinutes(2)
while (-not $lock) {
  try { $lock = [System.IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None') }
  catch [System.IO.IOException] {
    if ((Get-Date) -gt $deadline) { throw '다른 worktree 준비가 끝나지 않았습니다(잠금 대기 2분 초과).' }
    Start-Sleep -Milliseconds 300
  }
}
try {
  $reg = Read-Registry

  # 정리(예비 수단): 지정한 worktree 하나 — 폴더가 이미 사라졌을 때만 그 DB · 배정 기록을 지운다
  #   기본은 orca worktree rm --run-hooks (아카이브 스크립트가 그 worktree 안에서 -Drop)
  if ($Prune) {
    # -Target 유무 · 절대 경로 형식은 맨 앞 스위치 조합 확인에서 이미 걸렀다
    $abs = [System.IO.Path]::GetFullPath($Target)
    $k = Get-NormPath $abs
    if (-not $reg.ContainsKey($k)) { Write-Host "배정 기록에 없는 경로입니다: $abs"; return }
    if (Test-Path -LiteralPath $abs) { throw "worktree 폴더가 아직 있습니다($abs). 먼저 orca worktree rm --run-hooks 로 지우세요." }
    $old = [string]$reg[$k].db
    if ($old -match '^neodb_[a-z0-9_]+$') { Invoke-Psql "DROP DATABASE IF EXISTS `"$old`" WITH (FORCE)" | Out-Null }
    $reg.Remove($k)
    Write-Registry $reg
    Write-Host "정리: $k → DB $old 삭제 · 배정 해제"
    return
  }

  $mine = $reg[$rootKey]

  # 이미 배정된 worktree: 작업 이름이 같아야 하고, 기록된 DB 이름을 그대로 쓴다
  if ($mine) {
    if ($mine.name -cne $Name) {
      throw "이 worktree는 이미 작업 '$($mine.name)'(DB '$($mine.db)')로 배정돼 있습니다. 먼저 -Name '$($mine.name)' -Drop 으로 정리하세요."
    }
    $db = [string]$mine.db
  }

  # 같은 DB 이름을 다른 worktree가 쓰고 있으면 중단
  foreach ($k in @($reg.Keys)) {
    if ($k -ne $rootKey -and $reg[$k].db -eq $db) { throw "DB '$db' 는 다른 worktree($k)에 배정돼 있습니다. -Name 을 다르게 주세요." }
  }

  if ($Drop) {
    if (-not $mine) {
      Write-Host "이 worktree의 배정 기록이 없습니다. DB를 지우지 않습니다($db)."
      return
    }
    Invoke-Psql "DROP DATABASE IF EXISTS `"$db`" WITH (FORCE)" | Out-Null
    $reg.Remove($rootKey)
    Write-Registry $reg
    Write-Host "DB 삭제 · 배정 해제: $db"
    return
  }

  # 배정 기록 없이 남은 같은 이름의 DB는 -Adopt 일 때만 넘겨받는다
  $exists = Invoke-Psql "SELECT 1 FROM pg_database WHERE datname = '$db'"
  if ($exists -eq '1' -and -not $mine -and -not $Adopt) {
    throw "DB '$db' 가 배정 기록 없이 이미 있습니다. 이 worktree가 넘겨받으려면 -Adopt 를, 지우려면 -Adopt -Reset 을 주세요."
  }

  # 포트: 내 배정이 있으면 그대로, 없으면 다른 배정 · 사용 중인 포트를 피해서
  $taken = @{}
  foreach ($k in @($reg.Keys)) { if ($k -ne $rootKey) { $taken[[int]$reg[$k].apiPort] = $true } }
  $port = $null
  if ($mine -and $mine.apiPort) {
    $port = [int]$mine.apiPort
    # 예전에 금지 포트로 배정된 worktree(F-647) — 기록을 버리고 새로 고른다(.env 의 네 포트 · 배정 기록이 아래에서 함께 바뀐다)
    $hit = Get-BlockedWorktreePorts $port
    if ($hit.Count) {
      Write-Warning "배정된 API_PORT $port 의 포트가 Fetch 금지 포트입니다($((@($hit.Keys) | ForEach-Object { "$_=$($hit[$_])" }) -join ', ')) — 새로 고릅니다."
      $port = $null
    }
  }
  if (-not $port) {
    $base = [BitConverter]::ToUInt16($hash, 6) % $PortSpan
    $port = Select-ApiPort $base $taken { param($p) (Test-PortFree $p) -and (Test-PortFree ($p + $WebPortOffset)) -and (Test-PortFree ($p + $CollabPortOffset)) -and (Test-PortFree ($p + $CollabRpcPortOffset)) }
  }
  if (-not $port) { throw "$PortMin ~ $($PortMin + $PortSpan - 1) 에 빈 포트가 없습니다." }
  $webPort = $port + $WebPortOffset
  # collab 포트는 API_PORT 에서 정해진다 — API_PORT 가 배정 기록에서 겹치지 않으므로 collab 포트도 worktree 끼리 겹치지 않는다
  $collabPort = $port + $CollabPortOffset
  $collabRpcPort = $port + $CollabRpcPortOffset

  # .env 내용을 먼저 만들고 임시 파일까지 써 본다 (DB 를 건드리기 전에 검증)
  $envPath = Join-Path $root '.env'
  $lines = @()
  if (Test-Path $envPath) { $lines = [System.IO.File]::ReadAllLines($envPath, [System.Text.Encoding]::UTF8) }
  elseif (Test-Path (Join-Path $root '.env.example')) { $lines = [System.IO.File]::ReadAllLines((Join-Path $root '.env.example'), [System.Text.Encoding]::UTF8) }
  else { throw '.env 와 .env.example 이 모두 없습니다.' }
  # 주소 두 개(T-P1-17): 앱 = neodb_app, 마이그레이션 · 시드 = neodb_owner
  $url = "postgres://neodb_app:$($RolePasswords['NEODB_APP_PASSWORD'])@localhost:${PgHostPort}/$db"
  $ownerUrl = "postgres://neodb_owner:$($RolePasswords['NEODB_OWNER_PASSWORD'])@localhost:${PgHostPort}/$db"
  $set = [ordered]@{ DATABASE_URL = $url; DATABASE_OWNER_URL = $ownerUrl; API_PORT = "$port"; WEB_PORT = "$webPort"; COLLAB_PORT = "$collabPort"; COLLAB_RPC_PORT = "$collabRpcPort" }
  $out = New-Object System.Collections.Generic.List[string]
  $done = @{}
  foreach ($l in $lines) {
    $k = ($l -split '=', 2)[0]
    if ($set.Contains($k)) { $out.Add("$k=$($set[$k])"); $done[$k] = $true } else { $out.Add($l) }
  }
  foreach ($k in $set.Keys) { if (-not $done[$k]) { $out.Add("$k=$($set[$k])") } }
  # .env.example 에만 있는 키(나중에 추가된 시험값 등)는 가져온다
  $examplePath = Join-Path $root '.env.example'
  if (Test-Path $examplePath) {
    # 키 비교는 Node --env-file 처럼 앞뒤 공백 · 'export ' 접두어를 무시한다
    $have = @{}; foreach ($l in $out) { if ($l -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=') { $have[$Matches[1]] = $true } }
    foreach ($l in [System.IO.File]::ReadAllLines($examplePath, [System.Text.Encoding]::UTF8)) {
      if ($l -match '^([A-Z][A-Z0-9_]*)=' -and -not $have[$Matches[1]]) { $out.Add($l) }
    }
  }
  # 실제로 교체에 쓸 임시 파일을 지금 써 둔다 — 여기서 실패하면 DB 는 그대로다
  $tmpEnv = "$envPath.tmp"
  [System.IO.File]::WriteAllLines($tmpEnv, $out, (New-Object System.Text.UTF8Encoding $false))

  # 배정을 먼저 기록(예약)한 뒤 DB 를 만든다 — DB 만들기가 실패하면 예약을 되돌린다
  $hadEntry = [bool]$mine
  $reg[$rootKey] = [pscustomobject]@{ name = $Name; db = $db; apiPort = $port; webPort = $webPort; collabPort = $collabPort; collabRpcPort = $collabRpcPort; updated = (Get-Date).ToString('s') }
  Write-Registry $reg
  $created = $false
  try {
    # 역할(클러스터 단위 — 모든 worktree · main이 같이 쓴다, 다시 실행 안전). 잠금 안에서 돌려 동시 실행의 CREATE ROLE 충돌을 막는다
    # 있는 역할의 비밀번호는 건드리지 않는다 — -ResetRolePasswords일 때만 다시 맞춘다(리뷰 TP117-02)
    Invoke-PsqlFile '10-roles.sql' 'postgres' $ResetRolePasswords.IsPresent
    if ($Reset -and $exists -eq '1') { Invoke-Psql "DROP DATABASE IF EXISTS `"$db`" WITH (FORCE)" | Out-Null; $exists = '' }
    if ($exists -ne '1') { Invoke-Psql "CREATE DATABASE `"$db`" OWNER neodb_owner" | Out-Null; $created = $true }
    # DB 소유 · 접속 · 기존 개체 소유 이전(슈퍼유저로 마이그레이션된 기존 worktree DB도 — 행은 그대로)
    Invoke-PsqlFile '20-database.sql' $db
  } catch {
    Remove-Item $tmpEnv -Force -ErrorAction SilentlyContinue
    if (-not $hadEntry) { $reg.Remove($rootKey); Write-Registry $reg }
    throw
  }

  if (Test-Path $envPath) { [System.IO.File]::Replace($tmpEnv, $envPath, [NullString]::Value) } else { [System.IO.File]::Move($tmpEnv, $envPath) }
} finally {
  $lock.Dispose()
}

# --- 마이그레이션 · 시드 (스크립트는 .env 를 읽지 않으므로 이 프로세스 환경으로 넘긴다)
foreach ($k in $set.Keys) { Set-Item -Path "Env:$k" -Value $set[$k] }
foreach ($l in $out) { if ($l -match '^(SEED_ADMIN_ID|SEED_ADMIN_NAME|SESSION_IDLE_MIN|SESSION_ABSOLUTE_HOURS)=(.*)$') { Set-Item -Path "Env:$($Matches[1])" -Value $Matches[2] } }
Set-Location $root
if (-not $NoMigrate) {
  npm run db:migrate --silent
  if ($LASTEXITCODE -ne 0) { throw '마이그레이션 실패' }
}
if ($Seed) {
  npm run db:seed --silent
  if ($LASTEXITCODE -ne 0) { throw '시드 실패' }
}
if ($TestAccounts) {
  npm run db:seed:test --silent
  if ($LASTEXITCODE -ne 0) { throw '시험 계정 시드 실패' }
}

Write-Host ''
Write-Host 'worktree 개발 환경'
Write-Host "  작업      : $Name"
Write-Host "  DB        : $db $(if ($created) { '(새로 만듦)' } else { '(기존)' })"
Write-Host "  API_PORT  : $port"
Write-Host "  WEB_PORT  : $webPort"
Write-Host "  COLLAB    : $collabPort (RPC $collabRpcPort)"
Write-Host "  .env      : $envPath"
Write-Host "  배정 기록 : $registryPath"
