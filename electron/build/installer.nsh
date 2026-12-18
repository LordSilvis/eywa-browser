; eywa chromium (beta) installer hooks. it installs next to eywa and never touches eywa's own install or data.
; it shows up as its own browser in windows (settings > apps > default apps), "Eywa Chromium"

!macro customInstall
  WriteRegStr HKCU "Software\Classes\eywaChromiumURL" "" "Eywa Chromium Document"
  WriteRegStr HKCU "Software\Classes\eywaChromiumURL" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\eywaChromiumURL\DefaultIcon" "" "$INSTDIR\eywa-chromium.exe,0"
  WriteRegStr HKCU "Software\Classes\eywaChromiumURL\shell\open\command" "" '"$INSTDIR\eywa-chromium.exe" "%1"'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa-chromium" "" "Eywa Chromium"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa-chromium\DefaultIcon" "" "$INSTDIR\eywa-chromium.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa-chromium\shell\open\command" "" '"$INSTDIR\eywa-chromium.exe"'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa-chromium\Capabilities" "ApplicationName" "Eywa Chromium"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa-chromium\Capabilities" "ApplicationIcon" "$INSTDIR\eywa-chromium.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa-chromium\Capabilities" "ApplicationDescription" "Eywa on its own Chromium (beta)."
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa-chromium\Capabilities\URLAssociations" "http" "eywaChromiumURL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\eywa-chromium\Capabilities\URLAssociations" "https" "eywaChromiumURL"
  WriteRegStr HKCU "Software\RegisteredApplications" "eywa-chromium" "Software\Clients\StartMenuInternet\eywa-chromium\Capabilities"
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\eywaChromiumURL"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\eywa-chromium"
  DeleteRegValue HKCU "Software\RegisteredApplications" "eywa-chromium"
!macroend
