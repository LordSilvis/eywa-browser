; registers eywa with windows as a browser, so it shows up in Settings > Apps > Default apps
; (windows doesn't let a program make itself the default; the user picks it there).
; everything goes to HKCU because eywa installs per user.

!macro NSIS_HOOK_POSTINSTALL
  ; how links / html files open in eywa
  WriteRegStr HKCU "Software\Classes\eywaURL" "" "eywa Document"
  WriteRegStr HKCU "Software\Classes\eywaURL" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\eywaURL\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr HKCU "Software\Classes\eywaURL\shell\open\command" "" '"$INSTDIR\eywa.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\eywaHTML" "" "eywa HTML Document"
  WriteRegStr HKCU "Software\Classes\eywaHTML\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr HKCU "Software\Classes\eywaHTML\shell\open\command" "" '"$INSTDIR\eywa.exe" "%1"'

  ; the browser entry
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa" "" "eywa"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\DefaultIcon" "" "$INSTDIR\eywa.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\shell\open\command" "" '"$INSTDIR\eywa.exe"'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities" "ApplicationName" "eywa"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities" "ApplicationIcon" "$INSTDIR\eywa.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities" "ApplicationDescription" "A fast browser with ad blocking built in."
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities\URLAssociations" "http" "eywaURL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities\URLAssociations" "https" "eywaURL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities\FileAssociations" ".html" "eywaHTML"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities\FileAssociations" ".htm" "eywaHTML"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities\FileAssociations" ".pdf" "eywaHTML"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa\Capabilities\StartMenu" "StartMenuInternet" "eywa"
  WriteRegStr HKCU "Software\RegisteredApplications" "eywa" "Software\Clients\StartMenuInternet\eywa\Capabilities"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\eywaURL"
  DeleteRegKey HKCU "Software\Classes\eywaHTML"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\eywa"
  DeleteRegValue HKCU "Software\RegisteredApplications" "eywa"
!macroend
