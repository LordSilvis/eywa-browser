; registers eywa with windows as a browser, so it shows up in Settings > Apps > Default apps
; (windows doesn't let a program make itself the default; the user picks it there).
; everything goes to SHCTX because eywa installs per user.

!macro NSIS_HOOK_POSTINSTALL
  ; how links / html files open in eywa
  WriteRegStr SHCTX "Software\Classes\eywaURL" "" "eywa Document"
  WriteRegStr SHCTX "Software\Classes\eywaURL" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\eywaURL\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr SHCTX "Software\Classes\eywaURL\shell\open\command" "" '"$INSTDIR\eywa.exe" "%1"'
  WriteRegStr SHCTX "Software\Classes\eywaHTML" "" "eywa HTML Document"
  WriteRegStr SHCTX "Software\Classes\eywaHTML\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr SHCTX "Software\Classes\eywaHTML\shell\open\command" "" '"$INSTDIR\eywa.exe" "%1"'

  ; the browser entry
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa" "" "eywa"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\shell\open\command" "" '"$INSTDIR\eywa.exe"'
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\eywa\Capabilities" "ApplicationName" "eywa"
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
