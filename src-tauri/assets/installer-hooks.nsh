!define MUI_WELCOMEPAGE_TEXT "Setup will install A Better Wrike for your Windows account.$\r$\n$\r$\nABW stores preferences and downloaded files locally and connects to Wrike using your existing account."
!define ABW_RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define ABW_PREF_KEY "Software\net.insidemedia.abw"
!define ABW_INSTALLER_ASSETS "${__FILEDIR__}"
!define MUI_CUSTOMFUNCTION_GUIINIT AbwCaptureStartup

Function AbwCaptureStartup
  ReadRegStr $R0 HKCU "${ABW_RUN_KEY}" "ABW"
  StrCmp $R0 "" abw_capture_disabled
    WriteRegDWORD HKCU "${ABW_PREF_KEY}" "StartupEnabled" 1
    StrCpy $R1 $R0 12 -12
    StrCpy $R2 0
    StrCmp $R1 " --minimized" 0 +2
      StrCpy $R2 1
    WriteRegDWORD HKCU "${ABW_PREF_KEY}" "StartupMinimized" $R2
    Return
  abw_capture_disabled:
  IfFileExists "$INSTDIR\ABW.exe" 0 abw_capture_done
    WriteRegDWORD HKCU "${ABW_PREF_KEY}" "StartupEnabled" 0
    WriteRegDWORD HKCU "${ABW_PREF_KEY}" "StartupMinimized" 0
  abw_capture_done:
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  IfSilent abw_preinstall_capture
  StrCmp $UpdateMode 1 abw_preinstall_capture
  StrCmp $PassiveMode 1 abw_preinstall_capture abw_preinstall_done
  abw_preinstall_capture:
    Call AbwCaptureStartup
  abw_preinstall_done:
    IfFileExists "$INSTDIR\abw.exe" 0 abw_preinstall_host_done
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File /oname=stop-native-po-host.ps1 "${ABW_INSTALLER_ASSETS}\stop-native-po-host.ps1"
    IfFileExists "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe" 0 abw_preinstall_sysdir_ps
      nsExec::ExecToLog /TIMEOUT=12000 '"$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\stop-native-po-host.ps1" -InstallDirectory "$INSTDIR"'
      Pop $R0
      Goto abw_preinstall_host_after
    abw_preinstall_sysdir_ps:
      nsExec::ExecToLog /TIMEOUT=12000 '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\stop-native-po-host.ps1" -InstallDirectory "$INSTDIR"'
      Pop $R0
    abw_preinstall_host_after:
    SetOutPath "$INSTDIR"
  abw_preinstall_host_done:
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ClearErrors
  ReadRegDWORD $R0 HKCU "${ABW_PREF_KEY}" "StartupEnabled"
  IfErrors abw_startup_new abw_startup_apply
  abw_startup_new:
    StrCpy $R0 0
    IfSilent abw_startup_apply
    StrCmp $UpdateMode 1 abw_startup_apply
    StrCmp $PassiveMode 1 abw_startup_apply
    MessageBox MB_YESNO|MB_ICONQUESTION "Start ABW automatically when you sign in to Windows?" IDNO abw_startup_apply
    StrCpy $R0 1
  abw_startup_apply:
    WriteRegDWORD HKCU "${ABW_PREF_KEY}" "StartupEnabled" $R0
    StrCmp $R0 1 abw_startup_enable
    DeleteRegValue HKCU "${ABW_RUN_KEY}" "ABW"
    Goto abw_startup_done
  abw_startup_enable:
    ClearErrors
    ReadRegDWORD $R1 HKCU "${ABW_PREF_KEY}" "StartupMinimized"
    IfErrors abw_startup_visible
    StrCmp $R1 1 0 abw_startup_visible
    WriteRegStr HKCU "${ABW_RUN_KEY}" "ABW" '"$INSTDIR\ABW.exe" --minimized'
    Goto abw_startup_done
  abw_startup_visible:
    WriteRegStr HKCU "${ABW_RUN_KEY}" "ABW" '"$INSTDIR\ABW.exe"'
  abw_startup_done:
  WriteRegStr HKCU "Software\Classes\wrikeapp" "" "URL:Wrike Protocol"
  WriteRegStr HKCU "Software\Classes\wrikeapp" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\wrikeapp\DefaultIcon" "" "$INSTDIR\ABW.exe,0"
  WriteRegStr HKCU "Software\Classes\wrikeapp\shell\open\command" "" '"$INSTDIR\ABW.exe" "%1"'
  IfFileExists "$LOCALAPPDATA\ABW\po-check\native-host.json.updating" 0 abw_postinstall_host_done
    Delete "$LOCALAPPDATA\ABW\po-check\native-host.json"
    Rename "$LOCALAPPDATA\ABW\po-check\native-host.json.updating" "$LOCALAPPDATA\ABW\po-check\native-host.json"
  abw_postinstall_host_done:
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  StrCmp $UpdateMode 1 abw_uninstall_done
    DeleteRegValue HKCU "${ABW_RUN_KEY}" "ABW"
    DeleteRegKey HKCU "${ABW_PREF_KEY}"
    DeleteRegKey HKCU "Software\Classes\wrikeapp"
    DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\net.insidemedia.abw.po_check"
    Delete "$LOCALAPPDATA\ABW\po-check\native-host.json"
    Delete "$LOCALAPPDATA\ABW\po-check\native-host.json.updating"
    Delete "$LOCALAPPDATA\ABW\po-check\declined-chrome-extension"
  abw_uninstall_done:
!macroend
