Unicode true
ManifestDPIAware true
RequestExecutionLevel user
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
LoadLanguageFile "${NSISDIR}\Contrib\Language files\Indonesian.nlf"

!define ROOT "$LOCALAPPDATA\Programs\ChatLoop"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\NgertiKode.ChatLoop"
Name "ChatLoop"
Caption "ChatLoop  ·  NgertiKode.id"
OutFile "${OUTPUT}"
Icon "${ICON}"
UninstallIcon "${ICON}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "ChatLoop"
VIAddVersionKey "CompanyName" "NgertiKode.id"
VIAddVersionKey "FileDescription" "Instal ChatLoop untuk Windows"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "NgertiKode.id"
SetCompressor /FINAL lzma
SetCompressorDictSize 16
SetFont "Segoe UI" 10
InstallButtonText "Instal ChatLoop"
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
Page custom welcome
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
UninstallText "Hapus aplikasi ChatLoop dari komputer ini? Akun, percakapan dan data lokal tetap tersimpan."
UninstallButtonText "Hapus aplikasi"
BrandingText "ChatLoop  ·  NgertiKode.id"

Var lock
Var stage
Var previous
Var shortcut

!macro acquire
  SetShellVarContext current
  SetRegView 64
  StrCpy $INSTDIR "${ROOT}"
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\NgertiKode.ChatLoop.Desktop") p .r0 ?e'
  Pop $1
  ${If} $0 == 0
  ${OrIf} $1 == 183
    MessageBox MB_ICONEXCLAMATION|MB_OK "Tutup ChatLoop dan pemasang lain terlebih dahulu." /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
  StrCpy $lock $0
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP|MB_OK "ChatLoop memerlukan Windows 64-bit." /SD IDOK
    Abort
  ${EndIf}
  !insertmacro acquire
  StrCpy $shortcut ${BST_CHECKED}
  IfFileExists "$INSTDIR\*.*" 0 ready
  IfFileExists "$INSTDIR\NgertiKode.ChatLoop" ready 0
    MessageBox MB_ICONSTOP|MB_OK "Folder aplikasi sudah digunakan. Isinya tetap utuh. Hubungi dukungan ChatLoop." /SD IDOK
    Abort
ready:
FunctionEnd

Function un.onInit
  !insertmacro acquire
  IfFileExists "$INSTDIR\NgertiKode.ChatLoop" valid 0
    SetErrorLevel 3
    Abort
valid:
FunctionEnd

Function welcome
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 10u 7u 275u 25u "ChatLoop"
  Pop $0
  CreateFont $1 "Segoe UI" 20 600
  SendMessage $0 ${WM_SETFONT} $1 1
  SetCtlColors $0 195EC2 transparent
  ${NSD_CreateLabel} 11u 36u 266u 34u "Kelola WhatsApp bisnis dari komputer Anda.$\r$\nAplikasi dan database akan disiapkan otomatis."
  Pop $0
  ${NSD_CreateLabel} 11u 74u 266u 34u "Siapkan kode lisensi dari area member. Data pengguna lama tetap tersimpan."
  Pop $0
  ${NSD_CreateCheckBox} 11u 112u 256u 16u "Buat pintasan di desktop"
  Pop $0
  ${NSD_Check} $0
  ${NSD_OnClick} $0 onShortcut
  nsDialogs::Show
FunctionEnd

Function onShortcut
  Pop $0
  ${NSD_GetState} $0 $shortcut
FunctionEnd

; Only remove the standard application files inside a marked installation.
; The database, session, credentials and logs live outside Programs.
!macro removeApp dir
  ${If} ${FileExists} "${dir}\NgertiKode.ChatLoop"
    RMDir /r "${dir}\runtime"
    Delete "${dir}\ChatLoop.exe"
    Delete "${dir}\ChatLoop.ico"
    Delete "${dir}\EULA.md"
    Delete "${dir}\INSTALL-DESKTOP.md"
    Delete "${dir}\Uninstall.exe"
    Delete "${dir}\NgertiKode.ChatLoop"
    RMDir "${dir}"
    ClearErrors
  ${EndIf}
!macroend

Section "ChatLoop"
  SetOutPath "$LOCALAPPDATA\Programs"
  GetTempFileName $stage "$LOCALAPPDATA\Programs"
  IfErrors problem
  Delete "$stage"
  CreateDirectory "$stage"
  IfErrors problem
  SetOutPath "$stage"
  IfErrors failed
  DetailPrint "Menyiapkan aplikasi dan database lokal…"
  SetOverwrite on
  ClearErrors
  File "${PAYLOAD}\ChatLoop.exe"
  File "${PAYLOAD}\docs\EULA.md"
  File "..\..\docs\INSTALL-DESKTOP.md"
  File "/oname=ChatLoop.ico" "${ICON}"
  File /r "${PAYLOAD}\runtime"
  WriteUninstaller "$stage\Uninstall.exe"
  FileOpen $1 "$stage\NgertiKode.ChatLoop" w
  FileWrite $1 "${VERSION}"
  FileClose $1
  IfErrors failed
  SetOutPath "$LOCALAPPDATA\Programs"
  StrCpy $previous ""
  IfFileExists "$INSTDIR\NgertiKode.ChatLoop" 0 promote
    GetTempFileName $previous "$LOCALAPPDATA\Programs"
    IfErrors failed
    Delete "$previous"
    Rename "$INSTDIR" "$previous"
    IfErrors failed
promote:
  Rename "$stage" "$INSTDIR"
  IfErrors rollback
  StrCmp $previous "" shortcuts
  !insertmacro removeApp "$previous"
shortcuts:
  SetOutPath "$INSTDIR"
  CreateShortcut "$SMPROGRAMS\ChatLoop.lnk" "$INSTDIR\ChatLoop.exe" "" "$INSTDIR\ChatLoop.ico"
  ${If} $shortcut == ${BST_CHECKED}
    CreateShortcut "$DESKTOP\ChatLoop.lnk" "$INSTDIR\ChatLoop.exe" "" "$INSTDIR\ChatLoop.ico"
  ${Else}
    Delete "$DESKTOP\ChatLoop.lnk"
  ${EndIf}
  WriteRegStr HKCU "${KEY}" "DisplayName" "ChatLoop"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "NgertiKode.id"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\ChatLoop.ico"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  System::Call 'kernel32::CloseHandle(p $lock)'
  IfSilent done
  Exec '"$INSTDIR\ChatLoop.exe"'
  Goto done
rollback:
  StrCmp $previous "" failed
  Rename "$previous" "$INSTDIR"
failed:
  SetOutPath "$LOCALAPPDATA\Programs"
  StrCmp $stage "" problem
  RMDir /r "$stage"
problem:
  MessageBox MB_ICONSTOP|MB_OK "Pemasangan gagal. Tutup ChatLoop dan periksa ruang disk. Data pengguna tetap tersimpan." /SD IDOK
  SetErrorLevel 1
  Abort
done:
SectionEnd

Section "Uninstall"
  SetOutPath "$LOCALAPPDATA\Programs"
  Delete "$DESKTOP\ChatLoop.lnk"
  Delete "$SMPROGRAMS\ChatLoop.lnk"
  DeleteRegKey HKCU "${KEY}"
  !insertmacro removeApp "$INSTDIR"
SectionEnd
