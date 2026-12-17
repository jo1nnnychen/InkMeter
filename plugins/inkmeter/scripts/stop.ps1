$ErrorActionPreference = 'Stop'
try {
    [Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
    $payload = [Console]::In.ReadToEnd()
    . (Join-Path $PSScriptRoot 'runtime.ps1')
    $node = Find-InkNode
    $OutputEncoding = [Text.UTF8Encoding]::new($false)
    $result = $payload | & $node (Join-Path $PSScriptRoot 'report.cjs') 2>$null
    if ($LASTEXITCODE -eq 0 -and $result) { [Console]::WriteLine([string]$result); exit 0 }
} catch {}
[Console]::WriteLine('{}')
exit 0
