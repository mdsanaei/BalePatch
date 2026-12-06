# Installs (or with -Uninstall removes) the BalePatch copy helper for the current Windows user only: writes the native
# messaging host manifest balepatch.copy.json next to this script and points
# HKCU\Software\Google\Chrome\NativeMessagingHosts\balepatch.copy at it. No administrator rights, no network.
# The extension's id is found in Chrome's own profile files (the unpacked extension loaded from this folder's parent's
# parent), or given with -ExtensionId. Run it again after loading the extension from another folder.
param([string]$ExtensionId = '', [switch]$Uninstall, [switch]$Find)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here '..\common\extension-id.ps1')
$extDir = [IO.Path]::GetFullPath((Join-Path $here '..\..')).TrimEnd('\')
$name = 'balepatch.copy'
$key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name"
$manifest = Join-Path $here "$name.json"

if ($Uninstall) {
  if (Test-Path $key) { Remove-Item $key -Force }
  if (Test-Path $manifest) { Remove-Item $manifest -Force }
  Write-Host 'BalePatch copy helper removed.'
  exit 0
}

$ids = if ($ExtensionId) { @($ExtensionId.Trim()) } else { Find-BalePatchExtensionId $extDir }
if (-not $ids.Count) {
  Write-Host "Could not find BalePatch in Chrome's profiles (looked for an unpacked extension loaded from $extDir)."
  Write-Host 'Open chrome://extensions, copy the ID shown under BalePatch, and run:'
  Write-Host "  powershell -ExecutionPolicy Bypass -File `"$($MyInvocation.MyCommand.Path)`" -ExtensionId <ID>"
  exit 1
}
foreach ($i in $ids) { if ($i -notmatch '^[a-p]{32}$') { Write-Host "Not an extension id: $i"; exit 1 } }
if ($Find) { Write-Host "Found extension id(s): $($ids -join ', ')"; exit 0 }

Register-BalePatchHost $name 'BalePatch copy helper: puts a file saved by the extension on the Windows clipboard' (Join-Path $here 'balepatch-copy.cmd') $manifest $ids
Write-Host "BalePatch copy helper installed for extension id(s): $($ids -join ', ')"
Write-Host "Manifest: $manifest"
Write-Host 'Done. In Bale, open a message menu and choose the copy-file item, then press Ctrl+V where you want the file.'
