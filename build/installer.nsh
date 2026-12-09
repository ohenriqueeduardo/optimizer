!macro customInit
  ${If} ${FileExists} "$INSTDIR\HQ Tech Control Center.exe"
    MessageBox MB_YESNO|MB_ICONQUESTION "Uma instalacao existente do HQ Tech Control Center foi encontrada em:$\r$\n$INSTDIR$\r$\n$\r$\nDeseja ATUALIZAR ou REPARAR esta instalacao?$\r$\n(Sim = Atualizar / Reparar  |  Nao = Cancelar)" IDYES +2
    Abort
  ${EndIf}
!macroend

!macro customInstall
  nsExec::ExecToLog 'schtasks /Create /TN "HQ Tech Control Center" /TR "\"$INSTDIR\HQ Tech Control Center.exe\" --autostart" /SC ONLOGON /RL HIGHEST /F'
!macroend

!macro customUnInstall
  nsExec::ExecToLog 'schtasks /Delete /TN "HQ Tech Control Center" /F'
!macroend
