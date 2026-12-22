; INFERNO installer hooks.
; The installer runs per-machine (elevated), so it can register the Core
; Service directly through the bundled service binary.

!macro NSIS_HOOK_POSTINSTALL
  DetailPrint "Installing the INFERNO Core Service..."
  nsExec::ExecToLog '"$INSTDIR\resources\inferno-service.exe" install'
  Pop $0
  StrCmp $0 "0" inferno_service_install_done
    MessageBox MB_ICONEXCLAMATION|MB_OK "The INFERNO Core Service could not be installed (exit $0). You can install it later by running scripts\install-service.ps1 as administrator."
  inferno_service_install_done:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DetailPrint "Removing the INFERNO Core Service..."
  nsExec::ExecToLog '"$INSTDIR\resources\inferno-service.exe" uninstall'
  Pop $0
!macroend
