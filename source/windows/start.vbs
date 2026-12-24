' Starts Loot Split without a terminal window. The shortcut hands over where Node is, and for a
' test copy also its folder, so it never touches the real one.
Set files = CreateObject("Scripting.FileSystemObject")
here = files.GetParentFolderName(WScript.ScriptFullName)
node = "node.exe"
If WScript.Arguments.Count > 0 Then node = WScript.Arguments(0)
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = here
If WScript.Arguments.Count > 1 Then
  Set env = shell.Environment("PROCESS")
  env("USERPROFILE") = WScript.Arguments(1)
  env("PORT") = "4571"
  env("PARTY_PORT") = "4671"
  env("LOOT_SPLIT_TRY") = "1"
End If
On Error Resume Next
' Listed under Settings, Apps, so it can be uninstalled there
' (not when it is only tried beside a real one)
If shell.Environment("PROCESS")("LOOT_SPLIT_TRY") = "" Then
  key = "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\LootSplit\"
  shell.RegWrite key & "DisplayName", "Loot Split", "REG_SZ"
  shell.RegWrite key & "DisplayIcon", here & "\loot-split.ico", "REG_SZ"
  shell.RegWrite key & "Publisher", "Snurrgos", "REG_SZ"
  shell.RegWrite key & "InstallLocation", here, "REG_SZ"
  shell.RegWrite key & "UninstallString", """" & shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\WindowsPowerShell\v1.0\powershell.exe"" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & here & "\install.ps1"" -Remove", "REG_SZ"
  shell.RegWrite key & "NoModify", 1, "REG_DWORD"
  shell.RegWrite key & "NoRepair", 1, "REG_DWORD"
End If
Err.Clear
shell.Run """" & node & """ """ & here & "\loot-split.js""", 0, False
If Err.Number <> 0 Then MsgBox "Loot Split could not start, because a part of it is missing. Install it again.", 48, "Loot Split"
