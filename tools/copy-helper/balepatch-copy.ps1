# BalePatch copy helper: a Chrome native messaging host (name balepatch.copy) that puts a file saved by the extension
# on the Windows clipboard as a file (CF_HDROP, drop effect "copy"), so Ctrl+V pastes the file itself in Telegram,
# the Claude app, Word or Explorer. Chrome starts it through balepatch-copy.cmd for each request and talks to it over
# stdin/stdout (4-byte little-endian length + UTF-8 JSON). It reads nothing but the message, touches nothing but the
# clipboard, and opens no network connection.
#
# Requests: {"cmd":"ping"} -> {"ok":true,"v":1}
#           {"cmd":"copy","path":"C:\\...\\Downloads\\BalePatch\\name.ext"} -> {"ok":true} or {"ok":false,"err":"..."}
# Only an existing file directly in <Windows Downloads folder>\BalePatch is accepted.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$stdin = [Console]::OpenStandardInput()
$stdout = [Console]::OpenStandardOutput()

function Read-Exact([int]$n) {
  $buf = New-Object byte[] $n
  $off = 0
  while ($off -lt $n) {
    $r = $stdin.Read($buf, $off, $n - $off)
    if ($r -le 0) { return $null }
    $off += $r
  }
  return ,$buf
}

function Send-Reply($obj) {
  $json = ConvertTo-Json -InputObject $obj -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  $stdout.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
  $stdout.Write($bytes, 0, $bytes.Length)
  $stdout.Flush()
}

try {
  $head = Read-Exact 4
  if ($null -eq $head) { exit 0 }
  $len = [BitConverter]::ToInt32($head, 0)
  if ($len -le 0 -or $len -gt 65536) { Send-Reply @{ ok = $false; err = 'bad-length' }; exit 0 }
  $body = Read-Exact $len
  if ($null -eq $body) { exit 0 }
  $msg = [Text.Encoding]::UTF8.GetString($body) | ConvertFrom-Json

  if ($msg.cmd -eq 'ping') { Send-Reply @{ ok = $true; v = 1 }; exit 0 }
  if ($msg.cmd -ne 'copy') { Send-Reply @{ ok = $false; err = 'unknown-cmd' }; exit 0 }

  $path = [string]$msg.path
  if (-not $path -or -not [IO.Path]::IsPathRooted($path)) { Send-Reply @{ ok = $false; err = 'bad-path' }; exit 0 }
  $full = [IO.Path]::GetFullPath($path)
  if (-not [IO.File]::Exists($full)) { Send-Reply @{ ok = $false; err = 'no-file' }; exit 0 }
  # The file must sit directly in <Windows Downloads folder>\BalePatch, where the extension saves it.
  $dl = ''
  try { $dl = [Environment]::ExpandEnvironmentVariables((Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -Name '{374DE290-123F-4565-9164-39C4925E467B}' -ErrorAction Stop).'{374DE290-123F-4565-9164-39C4925E467B}') } catch { }
  $allowed = @(@($dl, (Join-Path $env:USERPROFILE 'Downloads')) | Where-Object { $_ } | ForEach-Object { [IO.Path]::GetFullPath((Join-Path $_ 'BalePatch')).TrimEnd('\') })
  $parent = [IO.Path]::GetFullPath((Split-Path -Parent $full)).TrimEnd('\')
  if (-not ($allowed | Where-Object { $_ -ieq $parent })) { Send-Reply @{ ok = $false; err = 'not-downloads-balepatch' }; exit 0 }

  Add-Type -AssemblyName System.Windows.Forms
  $files = New-Object System.Collections.Specialized.StringCollection
  [void]$files.Add($full)
  $data = New-Object System.Windows.Forms.DataObject
  $data.SetFileDropList($files)
  # DROPEFFECT_COPY, so a paste in Explorer copies rather than moves the file.
  $effect = New-Object IO.MemoryStream (, [byte[]](1, 0, 0, 0))
  $data.SetData('Preferred DropEffect', $effect)
  $done = $false
  for ($i = 0; $i -lt 5 -and -not $done; $i++) {
    try { [System.Windows.Forms.Clipboard]::SetDataObject($data, $true); $done = $true }
    catch { Start-Sleep -Milliseconds 120 }
  }
  if ($done) { Send-Reply @{ ok = $true } } else { Send-Reply @{ ok = $false; err = 'clipboard-busy' } }
} catch {
  try { Send-Reply @{ ok = $false; err = ('error: ' + $_.Exception.Message).Substring(0, [Math]::Min(80, ('error: ' + $_.Exception.Message).Length)) } } catch { }
}
