# BalePatch voice helper: a Chrome native messaging host (name balepatch.voice) that turns a voice message into text
# on this computer with tinyasr (Telegram's open on-device speech model, github.com/telegramdesktop/tinyasr, GPL-3.0;
# its en-fa model reads Persian and English). The extension decodes the voice itself and sends 16 kHz mono float32
# samples; this script hands them to the tinyasr runner (a small CLI over the tinyasr crate, see README.md here) and
# answers with the text. Chrome starts it through balepatch-voice.cmd for each request and talks to it over
# stdin/stdout (4-byte little-endian length + UTF-8 JSON). It opens no network connection and keeps nothing on disk.
#
# Requests: {"cmd":"ping"} -> {"ok":true,"v":1,"engine":"tinyasr","ready":true|false}
#           {"cmd":"stt","pcm":"<base64 of float32 little-endian samples, 16 kHz mono>","lang":"fa,en"}
#             -> {"ok":true,"text":"...","lang":"fa","seconds":12.3,"elapsed":0.4} or {"ok":false,"err":"..."}
# The engine's files are named in voice-config.json beside this script (written by install.ps1).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$stdin = [Console]::OpenStandardInput()
$stdout = [Console]::OpenStandardOutput()
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Add-Type -AssemblyName System.Web.Extensions
$ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$ser.MaxJsonLength = [int]::MaxValue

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
  $bytes = [Text.Encoding]::UTF8.GetBytes($ser.Serialize($obj))
  $stdout.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
  $stdout.Write($bytes, 0, $bytes.Length)
  $stdout.Flush()
}

function Get-Config {
  $f = Join-Path $here 'voice-config.json'
  if (-not (Test-Path -LiteralPath $f)) { return $null }
  $c = $ser.DeserializeObject([IO.File]::ReadAllText($f))
  foreach ($k in 'runner', 'model', 'vad') { if (-not $c.ContainsKey($k) -or -not (Test-Path -LiteralPath ([string]$c[$k]))) { return $null } }
  return $c
}

# tinyasr's words are [start, end, text, join]: join=true continues the word before with no space. A pause of two
# seconds or more starts a new line, so a long voice does not come back as one block.
function Join-Words($words) {
  $sb = New-Object Text.StringBuilder
  $lastEnd = -1.0
  foreach ($w in $words) {
    $t = ([string]$w[2]).Replace([string][char]0x064A, [string][char]0x06CC).Replace([string][char]0x0643, [string][char]0x06A9).Trim()
    if (-not $t) { continue }
    $start = [double]$w[0]
    if ($sb.Length -eq 0) { }
    elseif ($w[3]) { }
    elseif ($lastEnd -ge 0 -and $start - $lastEnd -ge 2.0) { [void]$sb.Append("`n") }
    else { [void]$sb.Append(' ') }
    [void]$sb.Append($t)
    $lastEnd = [double]$w[1]
  }
  return $sb.ToString()
}

try {
  $head = Read-Exact 4
  if ($null -eq $head) { exit 0 }
  $len = [BitConverter]::ToInt32($head, 0)
  if ($len -le 0 -or $len -gt 67108864) { Send-Reply @{ ok = $false; err = 'bad-length' }; exit 0 }
  $body = Read-Exact $len
  if ($null -eq $body) { exit 0 }
  $msg = $ser.DeserializeObject([Text.Encoding]::UTF8.GetString($body))
  $body = $null
  $cfg = Get-Config

  if ($msg['cmd'] -eq 'ping') { Send-Reply @{ ok = $true; v = 1; engine = 'tinyasr'; ready = ($null -ne $cfg) }; exit 0 }
  if ($msg['cmd'] -ne 'stt') { Send-Reply @{ ok = $false; err = 'unknown-cmd' }; exit 0 }
  if ($null -eq $cfg) { Send-Reply @{ ok = $false; err = 'no-engine' }; exit 0 }

  $lang = 'fa,en'
  if ($msg.ContainsKey('lang') -and ([string]$msg['lang']) -match '^[a-z]{2}(,[a-z]{2})*$') { $lang = [string]$msg['lang'] }
  $pcm = [Convert]::FromBase64String([string]$msg['pcm'])
  $msg = $null
  if ($pcm.Length -lt 3200) { Send-Reply @{ ok = $true; text = ''; lang = ''; seconds = 0; elapsed = 0 }; exit 0 }
  $threads = [Environment]::ProcessorCount
  if ($cfg.ContainsKey('threads') -and [int]$cfg['threads'] -gt 0) { $threads = [int]$cfg['threads'] }

  $psi = New-Object Diagnostics.ProcessStartInfo
  $psi.FileName = [string]$cfg['runner']
  $q = { param($s) '"' + ([string]$s).Replace('"', '\"') + '"' }
  $psi.Arguments = (& $q $cfg['model']) + ' ' + (& $q $cfg['vad']) + ' ' + $lang + ' ' + $threads + ' -'
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
  $t0 = [Diagnostics.Stopwatch]::StartNew()
  $p = [Diagnostics.Process]::Start($psi)
  $errTask = $p.StandardError.ReadToEndAsync()
  try {
    # The runner reads all of stdin before it writes anything, so writing everything first cannot deadlock.
    $p.StandardInput.BaseStream.Write($pcm, 0, $pcm.Length)
    $p.StandardInput.Close()
  } catch { }
  $words = New-Object Collections.ArrayList
  $heard = @{}
  $seconds = $pcm.Length / 64000.0
  $done = $false
  while ($null -ne ($line = $p.StandardOutput.ReadLine())) {
    if (-not $line.Trim()) { continue }
    $r = $ser.DeserializeObject($line)
    if ($r.ContainsKey('done')) { $done = $true; break }
    $ws = $r['words']
    if ($ws) { foreach ($w in $ws) { [void]$words.Add($w) } }
    if ($r.ContainsKey('lang') -and $ws) { $l = [string]$r['lang']; $heard[$l] = [int]$heard[$l] + $ws.Count }
    if ($r.ContainsKey('dur')) { $seconds = [double]$r['dur'] }
  }
  if (-not $p.WaitForExit(30000)) { try { $p.Kill() } catch { } }
  if (-not $done -or $p.ExitCode -ne 0) {
    $tail = ''
    try { $tail = (($errTask.Result -split "`n") | Where-Object { $_.Trim() } | Select-Object -Last 1) } catch { }
    Send-Reply @{ ok = $false; err = ('engine-stopped: ' + $tail).Substring(0, [Math]::Min(120, ('engine-stopped: ' + $tail).Length)) }
    exit 0
  }
  $top = ''
  if ($heard.Count) { $top = ($heard.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 1).Key }
  Send-Reply @{ ok = $true; text = (Join-Words $words); lang = $top; seconds = [Math]::Round($seconds, 2); elapsed = [Math]::Round($t0.Elapsed.TotalSeconds, 2) }
} catch {
  try { $m = 'error: ' + $_.Exception.Message; Send-Reply @{ ok = $false; err = $m.Substring(0, [Math]::Min(120, $m.Length)) } } catch { }
}
