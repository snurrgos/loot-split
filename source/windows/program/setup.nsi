; Loot Split's installer. Built with NSIS, also on a Mac: node build.js setup
Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
Name "Loot Split"
OutFile "${OUT}"
InstallDir "$PROGRAMFILES64\Loot Split"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
BrandingText "An independent fan project"
VIProductVersion "${VERSION}.0.0.0"
VIAddVersionKey "ProductName" "Loot Split"
VIAddVersionKey "CompanyName" "Snurrgos"
VIAddVersionKey "FileDescription" "Installs Loot Split"
VIAddVersionKey "FileVersion" "${VERSION}.0.0.0"
VIAddVersionKey "LegalCopyright" "Free software, GPL-3.0-or-later"
!define ENTRY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Loot Split"
!define SERVICE "LootSplitListener"
!define RULE "Loot Split Listener"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING

!define MUI_PAGE_HEADER_TEXT "Before you install"
!define MUI_PAGE_HEADER_SUBTEXT "What Loot Split is, what is installed, and at whose risk you use it."
!define MUI_LICENSEPAGE_TEXT_TOP " "
!define MUI_LICENSEPAGE_TEXT_BOTTOM "Tick the box to go on."
!define MUI_LICENSEPAGE_CHECKBOX
!define MUI_LICENSEPAGE_CHECKBOX_TEXT "I have read this and use it at my own risk"
!insertmacro MUI_PAGE_LICENSE "${NOTICE}"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro CloseIt un
Function ${un}CloseIt
  IfFileExists "$INSTDIR\LootSplit.exe" 0 done
  again:
  ExecWait '"$INSTDIR\LootSplit.exe" --close' $0
  IntCmp $0 0 done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Loot Split is still open. Close its window, or quit it with the icon beside the clock. Then press Retry." /SD IDCANCEL IDRETRY again
  Abort
  done:
  nsExec::Exec '"$SYSDIR\net.exe" stop ${SERVICE}'   ; waits until it has stopped. Not there, or off already: no matter
  Pop $0
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM LootSplitListener.exe'   ; one that hangs, or is from 23: it would keep its file from being replaced
  Pop $0
  Sleep 1000
FunctionEnd
!macroend
!insertmacro CloseIt ""
!insertmacro CloseIt "un."

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Loot Split needs a 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  SetShellVarContext all
  SetRegView 64
  StrCpy $INSTDIR "$PROGRAMFILES64\Loot Split"   ; nowhere else: a part with administrator rights lies here, so only an administrator may change it
FunctionEnd
Function un.onInit
  SetShellVarContext all
  SetRegView 64
FunctionEnd

!macro Run WHAT
  nsExec::Exec '${WHAT}'
  Pop $0
  ${If} $0 != 0
    StrCpy $1 "failed"
  ${EndIf}
!macroend

; THE LISTENING PART is a service that is off. Whoever uses this PC may start it (RP for IU) and nothing else: not stop it, not change
; it. It runs as the system because Windows gives the network to nobody less, but without any of the system's privileges.
Function Service
  StrCpy $1 ""
  ReadRegStr $2 HKLM "SYSTEM\CurrentControlSet\Services\${SERVICE}" "ImagePath"
  ${If} $2 == ""
    !insertmacro Run '"$SYSDIR\sc.exe" create ${SERVICE} binPath= "\"$INSTDIR\LootSplitListener.exe\"" start= demand obj= LocalSystem DisplayName= "Loot Split Listener"'
  ${Else}
    !insertmacro Run '"$SYSDIR\sc.exe" config ${SERVICE} binPath= "\"$INSTDIR\LootSplitListener.exe\"" start= demand obj= LocalSystem DisplayName= "Loot Split Listener"'
  ${EndIf}
  !insertmacro Run '"$SYSDIR\sc.exe" sdset ${SERVICE} D:(A;;CCLCSWRPWPDTLOCRRC;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCSWRPLOCRRC;;;IU)'
  !insertmacro Run '"$SYSDIR\sc.exe" privs ${SERVICE} SeChangeNotifyPrivilege'
  !insertmacro Run '"$SYSDIR\sc.exe" description ${SERVICE} "Hears Albion Online for Loot Split on this PC, only while Loot Split is open. Uninstalling Loot Split removes it."'
  ${If} $1 != ""
    MessageBox MB_ICONEXCLAMATION "Loot Split is installed, but Windows did not take the part that hears the game. Restart the PC and run this installer again." /SD IDOK
  ${EndIf}
  ; Windows' firewall: Albion's own servers may answer this one part. No other address, no other program
  nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="${RULE}"'
  Pop $0
  nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall add rule name="${RULE}" dir=in action=allow program="$INSTDIR\LootSplitListener.exe" protocol=UDP remoteip=5.188.125.0/24,85.234.70.0/24,5.45.187.0/24,193.169.238.0/24 remoteport=5055,5056,5058'
  Pop $0
FunctionEnd

; Splits and settings of version 22 are moved over by LootSplit.exe at its first start, as the player and not as administrator
Section
  Call CloseIt
  SetOutPath "$INSTDIR"
  File /r "${FILES}/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\Loot Split.lnk" "$INSTDIR\LootSplit.exe"
  CreateShortCut "$DESKTOP\Loot Split.lnk" "$INSTDIR\LootSplit.exe"
  WriteRegStr HKLM "${ENTRY}" "DisplayName" "Loot Split"
  WriteRegStr HKLM "${ENTRY}" "DisplayVersion" "${SHOWN}"
  WriteRegStr HKLM "${ENTRY}" "Publisher" "Snurrgos"
  WriteRegStr HKLM "${ENTRY}" "DisplayIcon" "$INSTDIR\LootSplit.exe"
  WriteRegStr HKLM "${ENTRY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${ENTRY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKLM "${ENTRY}" "NoModify" 1
  WriteRegDWORD HKLM "${ENTRY}" "NoRepair" 1
  nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Loot Split listens to Albion Online"'   ; from 22 and older
  Pop $0
  Call Service
SectionEnd

Section "Uninstall"
  Call un.CloseIt
  nsExec::Exec '"$SYSDIR\sc.exe" delete ${SERVICE}'
  Pop $0
  nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="${RULE}"'
  Pop $0
  !include "${LIST}"   ; only the files this installer put there, by name
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Loot Split.lnk"
  Delete "$DESKTOP\Loot Split.lnk"
  DeleteRegKey HKLM "${ENTRY}"
  SetShellVarContext current   ; what the window itself keeps (its cache). No splits are in there
  RMDir /r "$LOCALAPPDATA\LootSplit\Window"
  RMDir "$LOCALAPPDATA\LootSplit"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete your saved splits and settings?$\r$\n$\r$\n$PROFILE\LootSplit" /SD IDNO IDNO keep
  Delete "$PROFILE\LootSplit\settings.json"
  Delete "$PROFILE\LootSplit\split.json"
  Delete "$PROFILE\LootSplit\history.json"
  Delete "$PROFILE\LootSplit\key.txt"
  Delete "$PROFILE\LootSplit\items.json"
  Delete "$PROFILE\LootSplit\restart.json"
  Delete "$PROFILE\LootSplit\log.txt"
  Delete "$PROFILE\LootSplit\log-before.txt"
  Delete "$PROFILE\LootSplit\install-log.txt"
  RMDir "$PROFILE\LootSplit"
  keep:
SectionEnd
