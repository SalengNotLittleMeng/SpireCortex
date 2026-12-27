param(
 [string]$Game = 'D:\steam\steamapps\common\Slay the Spire 2',
 [string]$Compiler = "$PSScriptRoot\..\.local\roslyn\tasks\net472\csc.exe"
)
$ErrorActionPreference='Stop'
$refs = Get-ChildItem "$Game\data_sts2_windows_x86_64\*.dll" | ForEach-Object {
 try {
   [Reflection.AssemblyName]::GetAssemblyName($_.FullName) | Out-Null
   "/reference:$($_.FullName)"
 } catch [BadImageFormatException] {}
}
$files = Get-ChildItem $PSScriptRoot -Recurse -Filter '*.cs' | ForEach-Object FullName
& $Compiler /nologo /langversion:preview /nullable:enable /target:library "/out:$PSScriptRoot\SpireStudio.dll" $refs $files
if ($LASTEXITCODE) {throw 'Compilation failed'}

