# Shared by the helpers' installers: finds the id(s) Chrome gave the unpacked BalePatch extension loaded from $ExtDir,
# by reading Chrome's own profile files (Preferences / Secure Preferences of every profile). Nothing is written.
# JavaScriptSerializer is used because ConvertFrom-Json in Windows PowerShell 5.1 fails on keys that differ only in case.
function Find-BalePatchExtensionId([string]$ExtDir) {
  $ExtDir = [IO.Path]::GetFullPath($ExtDir).TrimEnd('\')
  Add-Type -AssemblyName System.Web.Extensions
  $ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
  $ser.MaxJsonLength = [int]::MaxValue
  $ids = @()
  $root = Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data'
  $files = Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName 'Secure Preferences'; Join-Path $_.FullName 'Preferences' } | Where-Object { Test-Path -LiteralPath $_ }
  foreach ($f in $files) {
    try {
      $j = $ser.DeserializeObject([IO.File]::ReadAllText($f))
      if (-not $j.ContainsKey('extensions')) { continue }
      $ex = $j['extensions']
      if (-not $ex.ContainsKey('settings')) { continue }
      foreach ($k in $ex['settings'].Keys) {
        $s = $ex['settings'][$k]
        if ($s -is [System.Collections.IDictionary] -and $s.ContainsKey('path')) {
          $p = [string]$s['path']
          if ($p -and [IO.Path]::IsPathRooted($p) -and ([IO.Path]::GetFullPath($p).TrimEnd('\') -ieq $ExtDir)) { $ids += $k }
        }
      }
    } catch { }
  }
  return @($ids | Sort-Object -Unique)
}

# Writes the native messaging host manifest and points HKCU\Software\Google\Chrome\NativeMessagingHosts\<name> at it.
function Register-BalePatchHost([string]$Name, [string]$Description, [string]$Exe, [string]$Manifest, [string[]]$Ids) {
  $obj = [ordered]@{
    name = $Name
    description = $Description
    path = $Exe
    type = 'stdio'
    allowed_origins = @($Ids | ForEach-Object { "chrome-extension://$_/" })
  }
  [IO.File]::WriteAllText($Manifest, (ConvertTo-Json -InputObject $obj -Depth 3), (New-Object Text.UTF8Encoding($false)))
  $key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$Name"
  New-Item -Path $key -Force | Out-Null
  Set-ItemProperty -Path $key -Name '(default)' -Value $Manifest
}
