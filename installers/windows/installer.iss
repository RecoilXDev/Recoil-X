[Setup]
AppId=RecoilX.Live
AppName=RECOIL X
AppVersion=2.0.4
SetupIconFile=RecoilX.ico
DefaultDirName={localappdata}\Programs\RecoilX
DefaultGroupName=RECOIL X
OutputDir=..\..\dist
OutputBaseFilename=RECOIL-X-win-x64-setup
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
Compression=lzma2
SolidCompression=yes
[Files]
Source: "..\..\build\win\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{group}\RECOIL X"; Filename: "{app}\RecoilX.exe"
Name: "{autodesktop}\RECOIL X"; Filename: "{app}\RecoilX.exe"
[Run]
Filename: "{app}\RecoilX.exe"; Description: "Launch RECOIL X"; Flags: nowait postinstall skipifsilent
