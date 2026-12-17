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
    throw '没有找到 Node.js 22 或更新版本。请安装 Node.js 22+ 并重新打开安装程序，或更新 Microsoft Store 版 Codex。'
}
