# Puts Loot Split in %USERPROFILE%\LootSplit and an icon on the desktop. Needs no administrator,
# and changes nothing else. Run it again to update. The program runs on Node: the one beside this file is
# used, else the one from before, else the one on this PC. It fetches nothing and asks nothing. For friends
# Node's own signed node.exe is in the zip, and checked against its published sum. Not in AppData: what a
# packaged app such as Claude writes there, only that app can see. The registry is the same, so
# start.vbs puts the line under Settings, Apps, the first time the icon is used.
#   powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1            install or update
#   powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 -Remove    take it away again
#   -Friend   for "Install Loot Split.cmd": speaks in small windows and starts the program afterwards
#   -Try C:\somewhere   the whole of it beside a real one: own folder, own port, no icon on the desktop, nothing in the registry
# What happened is in install-log.txt in the LootSplit folder, without the name of the user.
param([switch]$Remove, [switch]$Friend, [string]$Try)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
# where a company or Smart App Control only lets approved scripts run, neither this nor the listening part can work
if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { Write-Host 'Loot Split was not installed: this Windows only runs approved scripts (Smart App Control, or a rule from a company or school).'; exit 1 }
# node.exe out of nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip; build.js packs no other one
$NodeSum = '48D1892809AC34D21AED7B21B3FBF6D6A4273B34A6637215E02F2D8FCEFCB38E'
if ($Try -and $Try.TrimEnd('\') -eq $env:USERPROFILE.TrimEnd('\')) { Write-Host 'A test copy needs a folder of its own.'; exit 1 }
$root = $env:USERPROFILE; $port = 4500; if ($Try) { $root = $Try; $port = 4571 }
$home_ = Join-Path $root 'LootSplit'
$app = Join-Path $home_ 'app'
$notes = Join-Path $home_ 'install-log.txt'
$desktop = if ($Try) { $Try } else { [Environment]::GetFolderPath('Desktop') }
$icon = Join-Path $desktop 'Loot Split.lnk'
$entry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LootSplit'   # the line under Settings, Apps
$script:plain = ''; $name = if ($Try) { 'Loot Split (test copy)' } else { 'Loot Split' }
function Note($text) { if ($Remove) { return }; try { Add-Content -LiteralPath $notes -Encoding UTF8 -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + ([string]$text).Replace($env:USERPROFILE, '%USERPROFILE%')) } catch { } }
# 69632 = in front of the other windows. A try does not wait for an answer
function Say($text, $kind = 64) { $wait = 0; if ($Try) { $wait = 20 }; (New-Object -ComObject WScript.Shell).Popup($text, $wait, $name, $kind + 69632) }
function Halt($text) { $script:plain = $text; throw $text }   # for what we know can go wrong; anything else also says where
trap {
  $what = if ($script:plain) { $script:plain } else { 'Something unexpected went wrong: ' + $_.Exception.Message }
  Note ('FAILED: ' + $what); Note ('  line ' + $_.InvocationInfo.ScriptLineNumber + ', ' + $_.Exception.GetType().FullName + ': ' + $_.Exception.Message)
  if ($Friend -or $Remove) {
    $not = if ($Remove) { 'uninstalled' } else { 'installed' }; $where = if ($Remove) { '' } else { "`n`nWhat happened is written in:`n" + $notes }
    Write-Host "$name was not $not. $what"; try { Say ("$name was not $not.`n`n" + $what + $where) 48 | Out-Null } catch { }; exit 1
  }
  break
}
if (-not $Remove) {
  New-Item -ItemType Directory -Force -Path $app | Out-Null
  $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  Note ('--- install, Windows ' + [Environment]::OSVersion.Version + ', PowerShell ' + $PSVersionTable.PSVersion + ', 64-bit ' + [Environment]::Is64BitOperatingSystem + ', as administrator ' + $admin + ', from ' + $PSScriptRoot)
}
$busy = { Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue }
if (& $busy) {
  $ours = $false; Note 'port in use'; try { $ours = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "http://127.0.0.1:$port/").Content -match '<title>Loot Split</title>' } catch { }
  if ($ours -and ($Remove -or $Friend)) {   # it closes itself, for whoever can read its key. The split is kept
    $key = ''; try { $key = (Get-Content -LiteralPath (Join-Path $home_ 'key.txt') -Raw).Trim() } catch { }
    $why = if ($Remove) { '{"why":"removed"}' } else { '{"why":"update"}' }   # its open windows then say so
    try { Invoke-RestMethod -Method Post -ContentType 'application/json' -Headers @{ 'X-Loot-Split-Key' = $key } -Body $why -TimeoutSec 5 "http://127.0.0.1:$port/quit" | Out-Null; Note 'asked the running one to close' } catch { Note ('asked the running one to close: ' + $_.Exception.Message) }
    for ($i = 0; $i -lt 20 -and (& $busy); $i++) { Start-Sleep -Milliseconds 500 }; Start-Sleep -Seconds 1
  }
  if ((& $busy) -and ($ours -or -not $Remove)) { if ($ours) { Halt 'Loot Split is running. Open its Menu and press Quit Loot Split, then try again.' }; Halt "Another program on this PC uses the same port ($port), so Loot Split cannot start beside it." }
}
if ($Remove) {
  Set-Location $env:SystemRoot   # not inside the folder that goes
  # only what is Loot Split's own; the folder itself goes when nothing else is in it
  $own = 'app', 'demo', 'settings.json', 'split.json', 'history.json', 'key.txt', 'items.json', 'restart.json', 'listen.ps1', 'log.txt', 'log-before.txt', 'settings.json.new', 'split.json.new', 'history.json.new', 'install-log.txt' | ForEach-Object { Join-Path $home_ $_ }
  $gone = @($icon) + $own; if (-not $Try) { $gone += $entry }
  foreach ($f in $gone) { if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Recurse -Force } }
  if ((Test-Path -LiteralPath $home_) -and -not (Get-ChildItem -LiteralPath $home_ -Force)) { Remove-Item -LiteralPath $home_ -Force }
  if ($Try) {
    $text = "The test copy of Loot Split is removed. It was in:`n$home_"
    if (Test-Path -LiteralPath (Join-Path $env:USERPROFILE 'LootSplit\app')) { $text += "`n`nYour own Loot Split is still installed and was not touched." }
  } else { $text = "Loot Split is uninstalled from this PC, with its settings and saved splits. It was in:`n$home_" }
  Say ($text + "`n`nIf a window of it is still open, you can close it.") | Out-Null; return
}
$mine = Join-Path $app 'node.exe'; $beside = Join-Path $PSScriptRoot 'node.exe'; $node = $null
if ((Test-Path -LiteralPath $beside) -and $beside -ne $mine) {
  if (-not [Environment]::Is64BitOperatingSystem) { Halt 'Loot Split needs a 64-bit Windows.' }
  $sum = (Get-FileHash -LiteralPath $beside -Algorithm SHA256).Hash
  if ($Friend -and $sum -ne $NodeSum) { Note ('node.exe: ' + $sum); Halt 'A file in the folder "files" is damaged (node.exe). Unpack the zip again, or ask for it once more.' }
  $have = ''; if (Test-Path -LiteralPath $mine) { $have = (Get-FileHash -LiteralPath $mine -Algorithm SHA256).Hash }
  if ($have -ne $sum) {   # after closing, the old one can be in use for another moment
    for ($i = 0; ; $i++) { try { Copy-Item -LiteralPath $beside -Destination $mine -Force; break } catch { if ($i -ge 10) { throw }; Start-Sleep -Seconds 1 } }
  }
  Unblock-File -LiteralPath $mine
}
if (Test-Path -LiteralPath $mine) { $node = $mine }
elseif (-not $Try -and -not $Friend) {
  $there = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  if ($there) { $v = ''; try { $v = [string](& $there --version) } catch { }; Note ('Node on this PC: ' + $v); if ($v -match '^v(\d+)\.' -and [int]$Matches[1] -ge 20) { $node = $there } }
}
if (-not $node) { if ($Friend) { Halt 'The file node.exe is missing in the folder "files". Unpack the whole zip again, then start the installer from the new folder.' }; Halt 'Node 20 or newer is not on this PC.' }
foreach ($f in 'loot-split.js', 'start.vbs', 'loot-split.ico', 'install.ps1') { $from = Join-Path $PSScriptRoot $f; if ($PSScriptRoot -ne $app) { Copy-Item -LiteralPath $from -Destination $app -Force }; Unblock-File -LiteralPath (Join-Path $app $f) }
Note ('Node: ' + $node)
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($icon)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$s.Arguments = '"' + (Join-Path $app 'start.vbs') + '" "' + $node + '"'; if ($Try) { $s.Arguments += ' "' + $Try.TrimEnd('\') + '"' }
$s.WorkingDirectory = $app; $s.IconLocation = (Join-Path $app 'loot-split.ico') + ',0'; $s.Description = 'Splits the loot of your party in Albion Online'
$s.Save()
Note 'installed'; Write-Host "  Installed in $app"
if ($Friend) {
  Start-Process -FilePath $icon
  Write-Host '  Starting...'; $up = $false
  for ($i = 0; $i -lt 40 -and -not $up; $i++) { Start-Sleep -Milliseconds 500; $up = [bool](& $busy) }
  if (-not $up) {
    Note 'FAILED: installed, but nothing answers after starting it'
    $what = "$name is installed, but it did not start.`n`nTry the icon $(if ($Try) { 'in that folder' } else { 'on the desktop' }). If that does nothing either, send install-log.txt and log.txt from this folder to whoever gave you Loot Split:`n" + $home_
    Write-Host $what; Say $what 48 | Out-Null; exit 1
  }
  Note 'started'; Write-Host "  Done. $name is open, and its icon is $(if ($Try) { 'in that folder' } else { 'on your desktop' })."
}
