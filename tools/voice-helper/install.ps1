# Installs (or with -Uninstall removes) the BalePatch voice helper for the current Windows user only: writes
# voice-config.json (where the tinyasr runner and its model files are) and the native messaging host manifest
# balepatch.voice.json next to this script, and points HKCU\Software\Google\Chrome\NativeMessagingHosts\balepatch.voice
# at it. No administrator rights, no network. See README.md in this folder for building the runner.
#
#   install.ps1 -TinyAsr <folder>      a folder holding models\en-fa.tzf, models\silero_vad.onnx and the runner
#                                      (runner\target\release\tinyasr-runner.exe or tinyasr-runner.exe)
#   install.ps1 -Runner <exe> -Model <en-fa.tzf> -Vad <silero_vad.onnx>
#   install.ps1                        uses $env:BALEPATCH_TINYASR, else the voice-config.json already here
#   -Threads <n>  CPU threads for the runner (default: all)   -ExtensionId <id>   -Uninstall
param([string]$TinyAsr = '', [string]$Runner = '', [string]$Model = '', [string]$Vad = '', [int]$Threads = 0, [string]$ExtensionId = '', [switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here '..\common\extension-id.ps1')
$extDir = [IO.Path]::GetFullPath((Join-Path $here '..\..')).TrimEnd('\')
$name = 'balepatch.voice'
$key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name"
$manifest = Join-Path $here "$name.json"
$configFile = Join-Path $here 'voice-config.json'

if ($Uninstall) {
  if (Test-Path $key) { Remove-Item $key -Force }
  foreach ($f in $manifest, $configFile) { if (Test-Path $f) { Remove-Item $f -Force } }
  Write-Host 'BalePatch voice helper removed.'
  exit 0
}

if (-not $TinyAsr -and -not $Runner -and $env:BALEPATCH_TINYASR) { $TinyAsr = $env:BALEPATCH_TINYASR }
if ($TinyAsr) {
  $TinyAsr = [IO.Path]::GetFullPath($TinyAsr)
  $pick = { param($list) $list | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1 }
  # A fresh clone of the tinyasr repository has the models gzipped (models\en-fa.tzf.gz): unpack the two we need.
  foreach ($n in 'en-fa.tzf', 'silero_vad.onnx') {
    $plain = Join-Path $TinyAsr "models\$n"; $gz = "$plain.gz"
    if (-not (Test-Path -LiteralPath $plain) -and (Test-Path -LiteralPath $gz)) {
      Write-Host "Unpacking $gz"
      $in = [IO.File]::OpenRead($gz); $out = [IO.File]::Create($plain)
      try { $z = New-Object IO.Compression.GZipStream($in, [IO.Compression.CompressionMode]::Decompress); $z.CopyTo($out); $z.Dispose() } finally { $out.Dispose(); $in.Dispose() }
    }
  }
  if (-not $Runner) { $Runner = & $pick @((Join-Path $TinyAsr 'runner\target\release\tinyasr-runner.exe'), (Join-Path $TinyAsr 'tinyasr-runner.exe'), (Join-Path $here 'runner\target\release\tinyasr-runner.exe')) }
  if (-not $Model) { $Model = & $pick @((Join-Path $TinyAsr 'models\en-fa.tzf'), (Join-Path $TinyAsr 'en-fa.tzf')) }
  if (-not $Vad) { $Vad = & $pick @((Join-Path $TinyAsr 'models\silero_vad.onnx'), (Join-Path $TinyAsr 'silero_vad.onnx')) }
} elseif (-not $Runner -and (Test-Path $configFile)) {
  $old = Get-Content -Raw -LiteralPath $configFile | ConvertFrom-Json
  $Runner = $old.runner; $Model = $old.model; $Vad = $old.vad
  if (-not $Threads -and $old.threads) { $Threads = [int]$old.threads }
}
$missing = @()
foreach ($pair in @(@('runner', $Runner), @('model (en-fa.tzf)', $Model), @('VAD (silero_vad.onnx)', $Vad))) {
  if (-not $pair[1] -or -not (Test-Path -LiteralPath $pair[1])) { $missing += $pair[0] }
}
if ($missing.Count) {
  Write-Host "Missing: $($missing -join ', ')."
  Write-Host 'Give the tinyasr folder:  install.cmd -TinyAsr C:\path\to\tinyasr'
  Write-Host 'or each file:             install.cmd -Runner <exe> -Model <en-fa.tzf> -Vad <silero_vad.onnx>'
  Write-Host 'How to build the runner: see README.md in this folder.'
  exit 1
}

$ids = if ($ExtensionId) { @($ExtensionId.Trim()) } else { Find-BalePatchExtensionId $extDir }
if (-not $ids.Count) {
  Write-Host "Could not find BalePatch in Chrome's profiles (looked for an unpacked extension loaded from $extDir)."
  Write-Host 'Open chrome://extensions, copy the ID shown under BalePatch, and run install.cmd again with -ExtensionId <ID>.'
  exit 1
}
foreach ($i in $ids) { if ($i -notmatch '^[a-p]{32}$') { Write-Host "Not an extension id: $i"; exit 1 } }

$cfg = [ordered]@{ engine = 'tinyasr'; runner = [IO.Path]::GetFullPath($Runner); model = [IO.Path]::GetFullPath($Model); vad = [IO.Path]::GetFullPath($Vad); threads = $Threads }
[IO.File]::WriteAllText($configFile, (ConvertTo-Json -InputObject $cfg), (New-Object Text.UTF8Encoding($false)))
Register-BalePatchHost $name 'BalePatch voice helper: turns a voice message into text on this computer (tinyasr)' (Join-Path $here 'balepatch-voice.cmd') $manifest $ids
Write-Host "BalePatch voice helper installed for extension id(s): $($ids -join ', ')"
Write-Host "Engine: $($cfg.runner)"
Write-Host 'Done. Refresh the Bale tab (F5); voice messages now have a "text on this computer" button.'
