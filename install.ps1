# Codex 77 Desktop 설치
#   powershell -ExecutionPolicy Bypass -File install.ps1
# %LOCALAPPDATA%\Codex77-Desktop 에 Codex CLI(npm 패키지)와 Node.js, GUI를 설치하고
# 바탕화면 바로가기를 만든다. 기존 대화(gui-chats)와 저장된 연결(account.dat)은 그대로 둔다.
# -PackageDir: codex.tgz / node.tgz 가 있는 폴더를 주면 내려받지 않고 그 파일을 쓴다.
# -NoShortcut: 바탕화면 바로가기를 만들지 않는다.
param([string]$CodexVersion = '0.177.4', [string]$NodeVersion = '24.18.0', [string]$PackageDir, [switch]$NoShortcut)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$dest = Join-Path $env:LOCALAPPDATA 'Codex77-Desktop'
New-Item -ItemType Directory -Force $dest | Out-Null
$tmp = Join-Path $env:TEMP ('c77-' + [guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null

function Get-Package($url, $name) {
  $file = Join-Path $tmp "$name.tgz"
  if ($PackageDir -and (Test-Path (Join-Path $PackageDir "$name.tgz"))) { Copy-Item (Join-Path $PackageDir "$name.tgz") $file }
  else { Write-Host "내려받는 중: $url"; Invoke-WebRequest $url -OutFile $file -UseBasicParsing }
  $dir = Join-Path $tmp $name
  New-Item -ItemType Directory $dir | Out-Null
  tar -xzf $file -C $dir
  if ($LASTEXITCODE) { throw "$name 압축을 풀지 못했습니다." }
  Join-Path $dir 'package'
}

try {
  # Codex CLI (OpenAI, Apache-2.0) — Windows x64 빌드
  $codex = Get-Package "https://registry.npmjs.org/@openai/codex/-/codex-$CodexVersion-win32-x64.tgz" 'codex'
  $old = Join-Path $dest 'package'
  if (Test-Path $old) { Remove-Item -Recurse -Force $old }
  Move-Item $codex $old

  # Node.js 런타임
  $node = Get-Package "https://registry.npmjs.org/node-win-x64/-/node-win-x64-$NodeVersion.tgz" 'node'
  Copy-Item (Join-Path $node 'bin\node.exe') $dest -Force

  # GUI
  Copy-Item -Recurse -Force (Join-Path $PSScriptRoot 'gui') $dest

  $catalog = Join-Path $dest 'models_local.json'
  if (-not (Test-Path $catalog)) { Copy-Item (Join-Path $PSScriptRoot 'models_template.json') $catalog }

  $config = Join-Path $dest 'config.toml'
  if (-not (Test-Path $config)) {
    $catalogPath = $catalog -replace '\\', '/'
    $toml = @"
model_context_window = 131072
model = "template"
model_provider = "llm77"
model_catalog_json = "$catalogPath"
approval_policy = "on-request"
sandbox_mode = "workspace-write"
[model_providers.llm77]
name = "LLM77"
base_url = "http://127.0.0.1:18192/v1"
wire_api = "responses"
[agents]
enabled = false

[features]
apply_patch_preserve_line_endings = true
"@
    [IO.File]::WriteAllText($config, $toml, (New-Object Text.UTF8Encoding $false))
  }

  if (-not $NoShortcut) {
  $shell = New-Object -ComObject WScript.Shell
  $lnk = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Codex 77 Desktop.lnk'))
  $lnk.TargetPath = Join-Path $dest 'node.exe'
  $lnk.Arguments = 'gui/app.cjs'
  $lnk.WorkingDirectory = $dest
  $lnk.WindowStyle = 7
  $lnk.Save()
  }
  Write-Host "설치 완료: 바탕화면의 'Codex 77 Desktop' 을 실행하세요."
}
finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
