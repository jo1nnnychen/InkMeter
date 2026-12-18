param([switch]$Settings,[switch]$CheckOnly,[switch]$VerifyTurnsOnly,[ValidateSet('compact','status','off')][string]$MeterAction,[ValidateSet('wallcheck','glass','glasscheck','glassoff','cleanup')][string]$ThemeAction)
$ErrorActionPreference='Stop'
$langRuntime=Join-Path $PSScriptRoot '..\plugins\inkmeter\scripts\runtime.ps1'
if(!(Test-Path -LiteralPath $langRuntime)){Write-Host 'Missing runtime.ps1. Extract the full ZIP. 缺少 runtime.ps1，请完整解压。';exit 1}
. $langRuntime
$script:inkChinese=(Get-InkLanguage) -match '^zh([_-]|$)'
if($ThemeAction -and $MeterAction){throw (Get-InkText 'Check one item at a time.' '一次只能检查一项。')}
$only=if($ThemeAction){$ThemeAction}else{$MeterAction}
function Start-InkReceiptCheck([int]$ClientId) {
  $worker=Join-Path $PSScriptRoot 'verify-turns.cjs'
  if(!(Test-Path -LiteralPath $worker -PathType Leaf)){return}
  $existing=Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='cua_node.exe'" |
    Where-Object { $_.ExecutablePath -eq $node -and $_.CommandLine -and
      $_.CommandLine.IndexOf($worker,[StringComparison]::OrdinalIgnoreCase) -ge 0 -and
      $_.CommandLine -match "\s$ClientId\s*$" } | Select-Object -First 1
  if($existing){return}
  Start-Process -FilePath $node -ArgumentList @(('"{0}"' -f $worker),"$ClientId") -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
}
function Show-InkNotice([string]$Text) {
  if($CheckOnly -or $VerifyTurnsOnly -or $only){throw $Text}
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $notice=New-Object System.Windows.Forms.NotifyIcon
  try {
    $notice.Icon=[System.Drawing.SystemIcons]::Information
    $notice.Visible=$true
    $notice.ShowBalloonTip(4000,(Get-InkText 'InkMeter' '墨尺 InkMeter'),$Text,[System.Windows.Forms.ToolTipIcon]::Info)
    Start-Sleep -Milliseconds 4400
  } finally { $notice.Dispose() }
}
try {
  $pkg=Get-AppxPackage -Name OpenAI.Codex | Where-Object PublisherId -eq '2p2nqsd0c76g0' | Select-Object -First 1
  if(!$pkg){throw (Get-InkText 'Microsoft Store edition of Codex not found.' '未找到 Microsoft Store 版 Codex。')}
  $appExe=Join-Path $pkg.InstallLocation 'app\ChatGPT.exe'
  $node=Find-InkNode
  if(!(Test-Path -LiteralPath $appExe) -or !(Test-Path -LiteralPath $node)){throw (Get-InkText 'Codex desktop or Node.js 22+ was not found.' '未找到桌面客户端或 Node.js 22 运行环境。')}
  $entry=Join-Path $PSScriptRoot 'attach.cjs'
  foreach($file in 'attach.cjs','layer.js','panel.css','panel.html','meter.js','meter.css','glass.js','glass.css','frames.cjs','locale.cjs'){
    if(!(Test-Path -LiteralPath (Join-Path $PSScriptRoot $file))){throw (Get-InkText 'Missing interface files. Extract the full ZIP again.' '缺少背景组件，请恢复整个文件夹。')}
  }
  function Get-InkClient {
    Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object {
      $_.ExecutablePath -eq $appExe -and $_.CommandLine -notmatch '(?:^|\s)--type='
    } | Select-Object -First 1
  }
  $main=Get-InkClient
  if($CheckOnly){[pscustomobject]@{Store=$pkg.Version.ToString();Node=(& $node -v);Running=[bool]$main;Compatible=[bool]($main -and $main.CommandLine -match '--inkmeter-local-wallpaper')};return}
  if($VerifyTurnsOnly){
    if(!$main -or $main.CommandLine -notmatch '(?:^|\s)--inkmeter-local-wallpaper(?:\s|$)'){throw 'InkMeter is not active'}
    Start-InkReceiptCheck $main.ProcessId
    return
  }
  if($only -and !$main){throw (Get-InkText 'No running InkMeter window was found.' '未检测到已启动的墨尺窗口。')}
  if($main){
    if($main.CommandLine -notmatch '(?:^|\s)--inkmeter-local-wallpaper(?:\s|$)' -or $main.CommandLine -notmatch '(?:^|\s)--remote-debugging-port=(\d+)(?:\s|$)'){
      Show-InkNotice (Get-InkText 'Save your work, fully quit ChatGPT / Codex from the tray, then run Launch.cmd. InkMeter will not close your chats.' '当前 Codex 是从普通入口启动的。请先保存工作，从托盘完全退出 ChatGPT / Codex，再双击「启动带壁纸的 Codex」。本工具不会关闭你的聊天。')
      return
    }
    $port=[int]([regex]::Match($main.CommandLine,'--remote-debugging-port=(\d+)').Groups[1].Value)
    $Settings=$true
  }else{
    Add-Type -AssemblyName System.Windows.Forms
    $consent=[System.Windows.Forms.MessageBox]::Show((Get-InkText "Codex will open a random debugging port on 127.0.0.1 until you fully quit Codex. Other local programs that can reach it could read or control the window. Continue only on a trusted device. InkMeter disconnects after loading. A local usage check runs until you quit Codex. Continue?" "这次启动会让 Codex 在本机 127.0.0.1 开启一个随机调试端口，直到完全退出 Codex。同机能访问此端口的程序可能读取或控制窗口。仅在信任这台电脑上的其他程序时使用。墨尺加载后断开调试连接，本地用量核对进程随 Codex 退出。是否继续？"),(Get-InkText 'InkMeter · Launch Codex' '墨尺 · 启动带壁纸的 Codex'),'OKCancel','Information','Button2')
    if($consent -ne [System.Windows.Forms.DialogResult]::OK){return}
    $port=Get-Random -Minimum 49152 -Maximum 65536
    $argsList=@('--remote-debugging-address=127.0.0.1',"--remote-debugging-port=$port",'--inkmeter-local-wallpaper')
    # Codex is the only visible process. The local usage check has no window.
    Start-Process -FilePath $appExe -ArgumentList $argsList -WorkingDirectory (Split-Path -Parent $appExe) -WindowStyle Normal
    for($i=0;$i -lt 24;$i++){
      Start-Sleep -Milliseconds 450
      $main=Get-InkClient
      if($main){break}
    }
    if(!$main -or $main.CommandLine -notmatch "(?:^|\s)--remote-debugging-port=$port(?:\s|$)"){throw (Get-InkText 'Codex did not start through InkMeter. Fully quit Codex, then retry.' 'Codex 没有从专用入口启动。请确认客户端已彻底退出后重试。')}
  }
  $mode=if($only){$only}elseif($Settings){'settings'}else{'auto'}
  & $node $entry $port $main.ProcessId $mode ($pkg.Version.ToString())
  switch ($LASTEXITCODE) {
    0 {
      if($mode -in 'auto','settings','glass','glassoff'){
        $base=if($env:CODEX_HOME){$env:CODEX_HOME}else{Join-Path $HOME '.codex'}
        $data=Join-Path $base 'inkmeter'
        [void][IO.Directory]::CreateDirectory($data)
        if(!((Get-Item -LiteralPath $data -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){
          $marker=Join-Path $data 'ui.installed'
          if(!(Test-Path -LiteralPath $marker)){[IO.File]::Open($marker,[IO.FileMode]::CreateNew).Dispose()}
          if($mode -in 'auto','settings'){try{Start-InkReceiptCheck $main.ProcessId}catch{Write-Warning $_.Exception.Message}}
        }
      }
      return
    }
    7 {return}
    2 {throw (Get-InkText 'Use Node.js 22 or newer with WebSocket support.' '需要 Node.js 22 或更新版本，且需支持 WebSocket。')}
    3 {throw (Get-InkText 'Could not verify the local Codex window. Loading stopped.' '无法验证本机 Codex 窗口的归属，已停止加载。')}
    4 {throw (Get-InkText 'InkMeter could not load this interface. The original appearance remains available.' '界面暂不兼容，已保留原版，统计可独立使用。')}
    default {throw (Get-InkText 'No ready Codex main window found. Restore the window and run Launch.cmd once the application is ready.' '没找到可用的 Codex 主窗口。请恢复窗口，等待界面加载后再双击一次启动器。')}
  }
} catch {
  if($CheckOnly -or $VerifyTurnsOnly -or $only){throw}
  Show-InkNotice $_.Exception.Message
}
