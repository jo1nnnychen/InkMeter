param([switch]$Settings,[switch]$CheckOnly,[ValidateSet('compact','status','off')][string]$MeterAction,[ValidateSet('wallcheck','glass','glasscheck','glassoff','cleanup')][string]$ThemeAction)
$ErrorActionPreference='Stop'
if($ThemeAction -and $MeterAction){throw '一次只能检查一项。'}
$only=if($ThemeAction){$ThemeAction}else{$MeterAction}
function Show-InkNotice([string]$Text) {
  if($CheckOnly -or $only){throw $Text}
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $notice=New-Object System.Windows.Forms.NotifyIcon
  try {
    $notice.Icon=[System.Drawing.SystemIcons]::Information
    $notice.Visible=$true
    $notice.ShowBalloonTip(4000,'墨尺 InkMeter',$Text,[System.Windows.Forms.ToolTipIcon]::Info)
    Start-Sleep -Milliseconds 4400
  } finally { $notice.Dispose() }
}
try {
  $pkg=Get-AppxPackage -Name OpenAI.Codex | Where-Object PublisherId -eq '2p2nqsd0c76g0' | Select-Object -First 1
  if(!$pkg){throw '未找到 Microsoft Store 版 Codex。'}
  $appExe=Join-Path $pkg.InstallLocation 'app\ChatGPT.exe'
  . (Join-Path $PSScriptRoot '..\plugins\inkmeter\scripts\runtime.ps1')
  $node=Find-InkNode
  if(!(Test-Path -LiteralPath $appExe) -or !(Test-Path -LiteralPath $node)){throw '未找到桌面客户端或 Node.js 22 运行环境。'}
  $entry=Join-Path $PSScriptRoot 'attach.cjs'
  foreach($file in 'attach.cjs','layer.js','panel.css','panel.html','meter.js','meter.css','glass.js','glass.css','frames.cjs'){
    if(!(Test-Path -LiteralPath (Join-Path $PSScriptRoot $file))){throw '缺少背景组件，请恢复整个文件夹。'}
  }
  function Get-InkClient {
    Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object {
      $_.ExecutablePath -eq $appExe -and $_.CommandLine -notmatch '(?:^|\s)--type='
    } | Select-Object -First 1
  }
  $main=Get-InkClient
  if($CheckOnly){[pscustomobject]@{Store=$pkg.Version.ToString();Node=(& $node -v);Running=[bool]$main;Compatible=[bool]($main -and $main.CommandLine -match '--inkmeter-local-wallpaper')};return}
  if($only -and !$main){throw '未检测到已启动的墨尺窗口。'}
  if($main){
    if($main.CommandLine -notmatch '(?:^|\s)--inkmeter-local-wallpaper(?:\s|$)' -or $main.CommandLine -notmatch '(?:^|\s)--remote-debugging-port=(\d+)(?:\s|$)'){
      Show-InkNotice '当前 Codex 是从普通入口启动的。请先保存工作，从托盘完全退出 ChatGPT / Codex，再双击「启动带壁纸的 Codex」。本工具不会关闭你的聊天。'
      return
    }
    $port=[int]([regex]::Match($main.CommandLine,'--remote-debugging-port=(\d+)').Groups[1].Value)
    $Settings=$true
  }else{
    Add-Type -AssemblyName System.Windows.Forms
    $consent=[System.Windows.Forms.MessageBox]::Show("这次启动会让 Codex 在本机 127.0.0.1 开启一个随机调试端口，直到完全退出 Codex。同机能访问此端口的程序可能读取或控制窗口。仅在信任这台电脑上的其他程序时使用。启动器加载完即退出。是否继续？",'墨尺 · 启动带壁纸的 Codex','OKCancel','Information','Button2')
    if($consent -ne [System.Windows.Forms.DialogResult]::OK){return}
    $port=Get-Random -Minimum 49152 -Maximum 65536
    $argsList=@('--remote-debugging-address=127.0.0.1',"--remote-debugging-port=$port",'--inkmeter-local-wallpaper')
    # The explicitly requested interactive Codex window is the only app launched.
    Start-Process -FilePath $appExe -ArgumentList $argsList -WorkingDirectory (Split-Path -Parent $appExe) -WindowStyle Normal
    for($i=0;$i -lt 24;$i++){
      Start-Sleep -Milliseconds 450
      $main=Get-InkClient
      if($main){break}
    }
    if(!$main -or $main.CommandLine -notmatch "(?:^|\s)--remote-debugging-port=$port(?:\s|$)"){throw 'Codex 没有从专用入口启动。请确认客户端已彻底退出后重试。'}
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
        }
      }
      return
    }
    7 {return}
    2 {throw '需要 Node.js 22 或更新版本，且需支持 WebSocket。'}
    3 {throw '无法验证本机 Codex 窗口的归属，已停止加载。'}
    4 {throw '界面暂不兼容，已保留原版，统计可独立使用。'}
    default {throw '没找到可用的 Codex 主窗口。请恢复窗口，等待界面加载后再双击一次启动器。'}
  }
} catch {
  if($CheckOnly -or $only){throw}
  Show-InkNotice $_.Exception.Message
}
