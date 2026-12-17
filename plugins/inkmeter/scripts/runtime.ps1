function Get-InkLanguage {
    if($env:CODEX_LOCALE -match '^[a-z]{2,3}([_-][a-z0-9]{2,8})*$'){return $env:CODEX_LOCALE}
    $dir=if($env:CODEX_HOME){$env:CODEX_HOME}else{Join-Path $HOME '.codex'}
    $fallback=(Get-UICulture).Name
    if($dir -notmatch '^[a-zA-Z]:\\'){return $fallback}
    try {
        $file=Get-Item -LiteralPath (Join-Path $dir 'config.toml') -Force -ErrorAction Stop
        if($file.PSIsContainer -or $file.Length -ge 1MB -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){return $fallback}
        $section=''
        foreach($line in [IO.File]::ReadLines($file.FullName)){
            if($line -match '^\s*\[([^\]]+)'){$section=$Matches[1].Trim();continue}
            if($section -and $section -notin 'desktop','app'){continue}
            if($line -match '^\s*(?:(?:desktop|app)\.)?(?:localeOverride|locale_override)\s*=\s*["'']([a-z]{2,3}(?:[_-][a-z0-9]{2,8})*)["'']\s*(?:#.*)?$'){
                $fallback=$Matches[1]
            }
        }
    }catch{}
    return $fallback
}
function Get-InkText([string]$English,[string]$Chinese){
    if($script:inkChinese){return $Chinese}
    return $English
}

function Find-InkNode {
    # Keep the fallback order identical for Setup, the Stop hook and the UI.
    $seen = @{}
    $paths = @((Get-Command -Name node.exe -CommandType Application -All -ErrorAction SilentlyContinue).Source)
    $paths += Join-Path $env:ProgramFiles 'nodejs\node.exe'
    foreach ($step in 1,2) {
        if ($step -eq 2) {
            $pkg = Get-AppxPackage -Name OpenAI.Codex -ErrorAction SilentlyContinue | Where-Object PublisherId -eq '2p2nqsd0c76g0' | Select-Object -First 1
            if (!$pkg) { break }
            $paths = @(Join-Path $pkg.InstallLocation 'app\resources\cua_node\bin\node.exe')
        }
        foreach ($candidate in $paths) {
            if (!$candidate -or $seen[$candidate] -or $candidate -notmatch '^[a-zA-Z]:\\' -or !(Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
            $seen[$candidate] = $true
            try {
                $version = & $candidate --version 2>$null
                if ($LASTEXITCODE -eq 0 -and "$version" -match '^v(\d+)\.' -and [int]$Matches[1] -ge 22) { return $candidate }
            } catch { continue }
        }
    }
    throw (Get-InkText 'Node.js 22 or newer was not found. Install Node.js 22+ or update the Microsoft Store version of Codex.' '没有找到 Node.js 22 或更新版本。请安装 Node.js 22+ 并重新打开安装程序，或更新 Microsoft Store 版 Codex。')
}
