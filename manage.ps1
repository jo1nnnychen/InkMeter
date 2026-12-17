param([ValidateSet('install','uninstall')][string]$Action='install')
$ErrorActionPreference='Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$OutputEncoding = [Console]::OutputEncoding
$market='inkmeter-local'
$id='inkmeter@inkmeter-local'
$homePath = if($env:CODEX_HOME){$env:CODEX_HOME}else{Join-Path $HOME '.codex'}
$owned = Join-Path $homePath 'inkmeter'
$next='请完整解压到可写的本地目录，更新 Microsoft Store 版 Codex 后重试。'
function Invoke-InkCli {
    param([string[]]$Arguments)
    $result = & $cli @Arguments
    if($LASTEXITCODE -ne 0){throw "Codex CLI 操作失败（退出码 $LASTEXITCODE）。"}
    return ($result -join [Environment]::NewLine)
}
function Get-InkMarket {
    $list = Invoke-InkCli -Arguments @('plugin','marketplace','list','--json') | ConvertFrom-Json
    return $list.marketplaces | Where-Object { $_.name -eq $market } | Select-Object -First 1
}
function Test-InkInstalled {
    $list = Invoke-InkCli -Arguments @('plugin','list','--marketplace',$market,'--json') | ConvertFrom-Json
    return [bool]($list.installed | Where-Object { $_.pluginId -eq $id -or $_.name -eq 'inkmeter' })
}
function Clear-InkData {
    if(!(Test-Path -LiteralPath $owned -PathType Container)){return}
    if((Get-Item -LiteralPath $owned -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw '数据目录为链接，已保留。请手动检查墨尺目录。'}
    foreach($f in Get-ChildItem -LiteralPath $owned -File -Force){
        if($f.Name -match '^(usage\.json|usage\.lock|usage\.[a-f0-9]+\.tmp|ui\.installed)$'){
            Remove-Item -LiteralPath $f.FullName -Force
        }
    }
    if(!(Get-ChildItem -LiteralPath $owned -Force)){Remove-Item -LiteralPath $owned}
}
try {
    $pkg=Get-AppxPackage -Name OpenAI.Codex | Where-Object PublisherId -eq '2p2nqsd0c76g0' | Select-Object -First 1
    if(!$pkg){throw '没有检测到受支持的 Microsoft Store 版 Codex。'}
    $cli=Join-Path $pkg.InstallLocation 'app\resources\codex.exe'
    if(!(Test-Path -LiteralPath $cli)){throw '未找到客户端内置的 Codex CLI。'}
    if($Action -eq 'install' -and $env:CODEX_HOME -and !(Test-Path -LiteralPath $homePath)){
        if($homePath -notmatch '^[a-zA-Z]:\\'){throw '请将 CODEX_HOME 设置为本地目录的绝对路径。'}
        [void][IO.Directory]::CreateDirectory($homePath)
    }
    $prev=Get-InkMarket
    if($Action -eq 'uninstall'){
        $next='请关闭正在写入统计的操作，使用原安装目录中的卸载脚本重试。'
        if($prev -and [IO.Path]::GetFullPath($prev.root).TrimEnd('\') -ne $PSScriptRoot.TrimEnd('\')){throw '当前注册来自其他目录。已保留该安装。'}
        if(Test-Path -LiteralPath (Join-Path $owned 'ui.installed')){
            $next='请用此版本的带壁纸入口启动 Codex，保留窗口后重新卸载，以清理墨尺界面设置。'
            & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File (Join-Path $PSScriptRoot 'wallpaper\launch.ps1') -ThemeAction cleanup
            if($LASTEXITCODE){throw '无法确认界面数据已清除。'}
        }
        $next='请关闭正在写入统计的操作，使用原安装目录中的卸载脚本重试。'
        if($prev){
            if(Test-InkInstalled){Invoke-InkCli -Arguments @('plugin','remove',$id)|Write-Host}
            Invoke-InkCli -Arguments @('plugin','marketplace','remove',$market)|Write-Host
        }
        $cache=Join-Path $homePath 'plugins\cache\inkmeter-local'
        if(Test-Path -LiteralPath $cache -PathType Container){
            $attrs=(Get-Item -LiteralPath $cache -Force).Attributes
            if(!($attrs -band [IO.FileAttributes]::ReparsePoint) -and !(Get-ChildItem -LiteralPath $cache -Force)){
                [IO.Directory]::Delete($cache,$false)
            }
        }
        Clear-InkData
        Write-Host '已卸载墨尺，清理了插件注册、本地市场和累计数据。解压的源文件由你保留。'
        exit 0
    }
    $runtime=Join-Path $PSScriptRoot 'plugins\inkmeter\scripts\runtime.ps1'
    foreach($path in '.agents\plugins\marketplace.json','plugins\inkmeter\.codex-plugin\plugin.json','plugins\inkmeter\hooks\hooks.json','plugins\inkmeter\scripts\report.cjs','plugins\inkmeter\scripts\usage.cjs','plugins\inkmeter\scripts\stop.ps1','plugins\inkmeter\scripts\runtime.ps1'){
        if(!(Test-Path -LiteralPath (Join-Path $PSScriptRoot $path) -PathType Leaf)){throw "缺少 $path。"}
    }
    $next='请重新下载完整安装包，并解压到一个新的本地目录后重试。'
    try{
        $catalog=Get-Content -LiteralPath (Join-Path $PSScriptRoot '.agents\plugins\marketplace.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        $manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'plugins\inkmeter\.codex-plugin\plugin.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        $hooks=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'plugins\inkmeter\hooks\hooks.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        if($catalog.name -ne $market -or $catalog.plugins.Count -ne 1 -or $catalog.plugins[0].name -ne 'inkmeter' -or $manifest.name -ne 'inkmeter' -or !$hooks.hooks.Stop){throw 'invalid'}
    }catch{throw '墨尺市场、插件或钩子配置缺失或损坏。'}
    $next='请安装 Node.js 22+ 或更新 Microsoft Store 版 Codex 后重试。'
    . $runtime
    $node=Find-InkNode
    Write-Host "墨尺 InkMeter 2.0.0  |  Node $(& $node --version)"
    Write-Host "安装目录  $PSScriptRoot"
    $next='请检查原安装文件夹是否完整，并在设置中核对本地插件市场。'
    $hadPlugin=$false
    if($prev){
        $hadPlugin=Test-InkInstalled
        $nameFile=Join-Path $prev.root 'plugins\inkmeter\.codex-plugin\plugin.json'
        if(!(Test-Path -LiteralPath $nameFile) -or (Get-Content -LiteralPath $nameFile -Raw -Encoding UTF8 | ConvertFrom-Json).name -ne 'inkmeter'){throw '发现同名市场，无法核实来源。请先检查设置中的插件市场。'}
        Write-Host '已识别现有墨尺安装，正在更新，保留用量数据。'
    }
    $next='请检查本地目录权限或在设置中查看 inkmeter-local 市场，再重新运行安装程序。'
    $removed=$false
    $added=$false
    try{
        if($prev){
            if($hadPlugin){Invoke-InkCli -Arguments @('plugin','remove',$id)|Write-Host}
            Invoke-InkCli -Arguments @('plugin','marketplace','remove',$market)|Write-Host
            $removed=$true
        }
        Invoke-InkCli -Arguments @('plugin','marketplace','add',$PSScriptRoot)|Write-Host
        $added=$true
        Invoke-InkCli -Arguments @('plugin','add',$id)|Write-Host
        if(!(Test-InkInstalled)){throw '注册后未找到墨尺。'}
    }catch{
        if($added){
            if(Test-InkInstalled){& $cli plugin remove $id | Out-Null}
            & $cli plugin marketplace remove $market | Out-Null
        }
        if($removed){& $cli plugin marketplace add $prev.root | Out-Null}
        if($hadPlugin){& $cli plugin add $id | Out-Null}
        throw
    }
    Write-Host '安装完成。首次使用请在 Codex → 设置 → Hooks 中审核墨尺 Stop 钩子，随后新建对话。'
    Write-Host '启用玻璃界面前请阅读使用说明第一步。'
    exit 0
}catch{
    Write-Host "操作未完成。$($_.Exception.Message)" -ForegroundColor Yellow
    Write-Host "下一步：$next" -ForegroundColor Yellow
    exit 1
}
