; registers eywa with windows as a browser, so it shows up in Settings > Apps > Default apps
; (windows doesn't let a program make itself the default; the user picks it there).
; everything goes to SHCTX because eywa installs per user.

!macro EYWA_FIX_CASE DIR
  ; an older eywa made "eywa.lnk". windows keeps a file's old spelling when it's overwritten, so the
  ; shortcut kept showing "eywa": rename it through a temporary name to get "Eywa"
  IfFileExists "${DIR}\Eywa.lnk" 0 +3
    Rename "${DIR}\Eywa.lnk" "${DIR}\Eywa.lnk.tmp"
    Rename "${DIR}\Eywa.lnk.tmp" "${DIR}\Eywa.lnk"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro EYWA_FIX_CASE "$DESKTOP"
  !insertmacro EYWA_FIX_CASE "$SMPROGRAMS"
  ; one desktop icon only: when eywa is on this pc for everyone (public desktop) and an older install
  ; for just this user left its own, the user's one goes (otherwise you'd see two)
  ReadEnvStr $0 "PUBLIC"
  IfFileExists "$0\Desktop\eywa.lnk" 0 eywa_one_icon_done
    IfFileExists "$PROFILE\Desktop\eywa.lnk" 0 +2
      Delete "$PROFILE\Desktop\eywa.lnk"
    IfFileExists "$PROFILE\OneDrive\Desktop\eywa.lnk" 0 +2
      Delete "$PROFILE\OneDrive\Desktop\eywa.lnk"
  eywa_one_icon_done:
  ; "uninstall" in windows settings opens eywa's own uninstall window (eywa.exe --uninstall). installers and updates
  ; that call it with /UPDATE or _?= get handed straight on to uninstall.exe, so those keep working
  WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" --uninstall"

  ; how links / html files open in eywa
  WriteRegStr SHCTX "Software\Classes\eywaURL" "" "Eywa Document"
  WriteRegStr SHCTX "Software\Classes\eywaURL" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\eywaURL\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr SHCTX "Software\Classes\eywaURL\shell\open\command" "" '"$INSTDIR\eywa.exe" "%1"'
  WriteRegStr SHCTX "Software\Classes\eywaHTML" "" "Eywa HTML Document"
  WriteRegStr SHCTX "Software\Classes\eywaHTML\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr SHCTX "Software\Classes\eywaHTML\shell\open\command" "" '"$INSTDIR\eywa.exe" "%1"'

  ; the browser entry
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa" "" "Eywa"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\shell\open\command" "" '"$INSTDIR\eywa.exe"'
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities" "ApplicationName" "Eywa"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities" "ApplicationIcon" "$INSTDIR\eywa.exe,0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities" "ApplicationDescription" "A fast browser with ad blocking built in."
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities\URLAssociations" "http" "eywaURL"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities\URLAssociations" "https" "eywaURL"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities\FileAssociations" ".html" "eywaHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities\FileAssociations" ".htm" "eywaHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities\FileAssociations" ".pdf" "eywaHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities\StartMenu" "StartMenuInternet" "eywa"
  WriteRegStr SHCTX "Software\RegisteredApplications" "eywa" "Software\Clients\StartMenuInternet\eywa\Capabilities"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey SHCTX "Software\Classes\eywaURL"
  DeleteRegKey SHCTX "Software\Classes\eywaHTML"
  DeleteRegKey SHCTX "Software\Clients\StartMenuInternet\eywa"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "eywa"
!macroend
