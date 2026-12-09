$ErrorActionPreference = "Stop"

$oldId = "vpuaihznkswrpsqxgcvm"
$newId = "yyqryyhrxnscvtyfcoqt"
$files = @(
    "index.html",
    "vercel.json",
    "admin-app.js",
    "web-auth.js",
    "telegram-miniapp-source.html"
)

$total = 0
foreach ($file in $files) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Required file not found: $file. Run this script from the repository root."
    }

    $content = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $file))
    $count = ([regex]::Matches($content, [regex]::Escape($oldId))).Count

    if ($count -gt 0) {
        $content = $content.Replace($oldId, $newId)
        $encoding = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText((Resolve-Path -LiteralPath $file), $content, $encoding)
        Write-Output "UPDATED  $file : $count replacement(s)"
        $total += $count
    } elseif ($content.Contains($newId)) {
        Write-Output "ALREADY  $file : already points to Europe"
    } else {
        Write-Output "CHECK    $file : source project ID not found"
    }
}

Write-Output ""
Write-Output "Total replacements: $total"
Write-Output "New Supabase project: $newId"
Write-Output "Seoul project was not changed."
