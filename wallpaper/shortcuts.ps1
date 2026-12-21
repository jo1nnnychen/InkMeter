param([switch]$Remove,[switch]$Chinese)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$launcher=Join-Path $PSScriptRoot 'launch.ps1'
$icon=Join-Path $PSScriptRoot 'inkmeter.ico'
$exe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$arguments='-NoLogo -NoProfile -WindowStyle Hidden -File "'+$launcher+'" -Smart -Activate'
$label=if($Chinese){'Codex 墨尺'}else{'Codex InkMeter'}
$description=if($Chinese){'自动查找当前版本的 Codex，加载墨尺界面和本地用量统计。'}else{'Open the installed version of Codex with InkMeter and local usage totals.'}
$names=if($Remove){@('Codex 墨尺','Codex InkMeter')}else{@($label)}
if(!$Remove){
  foreach($file in $exe,$launcher,$icon){if(!(Test-Path -LiteralPath $file -PathType Leaf)){throw "Missing $file"}}
}
$shell=New-Object -ComObject WScript.Shell
foreach($folder in 'DesktopDirectory','Programs'){
  $dir=[Environment]::GetFolderPath($folder)
  if(!$dir -or !(Test-Path -LiteralPath $dir -PathType Container)){continue}
  foreach($name in $names){
    $path=Join-Path $dir ($name+'.lnk')
    $exists=Test-Path -LiteralPath $path
    if(!$exists -and $Remove){continue}
    if($exists -and ((Get-Item -Force -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)){continue}
    $link=$shell.CreateShortcut($path)
    # Never replace or delete a user shortcut with the same name.
    if($exists -and ($link.TargetPath -ne $exe -or $link.Arguments -ne $arguments)){continue}
    if($Remove){
      Remove-Item -LiteralPath $path
      continue
    }
    $link.TargetPath=$exe
    $link.Arguments=$arguments
    $link.WorkingDirectory=$root
    $link.Description=$description
    $link.IconLocation=$icon+',0'
    $link.WindowStyle=7
    $link.Save()
    $saved=$shell.CreateShortcut($path)
    if($saved.TargetPath -ne $exe -or $saved.Arguments -ne $arguments -or $saved.WorkingDirectory -ne $root){throw "Check shortcut $path"}
    Write-Output $path
  }
}
