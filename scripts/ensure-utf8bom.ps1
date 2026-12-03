<#
  ensure-utf8bom.ps1
  - Ensures text files are saved as UTF-8 WITH BOM (iPhone-safe Korean rendering)
  - Usage:
      & scripts\ensure-utf8bom.ps1 -Path <file-or-folder> [-Recurse]
  - Behavior:
      * UTF-8 + BOM          -> skip (already done)
      * UTF-8 no BOM         -> BOM added
      * UTF-16 LE/BE         -> re-encoded to UTF-8 + BOM
      * invalid UTF-8 (e.g. EUC-KR) -> skipped, flagged for manual check
#>
param(
  [Parameter(Mandatory = $true)][string]$Path,
  [switch]$Recurse
)

function Convert-File([string]$file) {
  try {
    $bytes = [System.IO.File]::ReadAllBytes($file)
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
      return @{ File = $file; Status = 'SKIP'; Note = 'already UTF-8 BOM' }
    }
    if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) {
      $text = [System.Text.Encoding]::Unicode.GetString($bytes, 2, $bytes.Length - 2)
      $new  = [System.Text.Encoding]::UTF8.GetPreamble() + [System.Text.Encoding]::UTF8.GetBytes($text)
      [System.IO.File]::WriteAllBytes($file, $new)
      return @{ File = $file; Status = 'CONVERT'; Note = 'UTF-16LE -> UTF-8 BOM' }
    }
    if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFE -and $bytes[1] -eq 0xFF) {
      $text = [System.Text.Encoding]::BigEndianUnicode.GetString($bytes, 2, $bytes.Length - 2)
      $new  = [System.Text.Encoding]::UTF8.GetPreamble() + [System.Text.Encoding]::UTF8.GetBytes($text)
      [System.IO.File]::WriteAllBytes($file, $new)
      return @{ File = $file; Status = 'CONVERT'; Note = 'UTF-16BE -> UTF-8 BOM' }
    }
    try {
      $utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
      [void]$utf8Strict.GetString($bytes)
      $new = [System.Text.Encoding]::UTF8.GetPreamble() + $bytes
      [System.IO.File]::WriteAllBytes($file, $new)
      return @{ File = $file; Status = 'BOM-ADD'; Note = 'UTF-8 -> BOM added' }
    } catch {
      return @{ File = $file; Status = 'SKIP'; Note = 'not valid UTF-8 (EUC-KR?) - manual check' }
    }
  } catch {
    return @{ File = $file; Status = 'ERROR'; Note = $_.Exception.Message }
  }
}

$targets = @()
if (Test-Path $Path -PathType Container) {
  $targets = @(Get-ChildItem -Path $Path -Filter *.md -Recurse:$Recurse -File)
} else {
  $targets = @(Get-Item $Path)
}

$results = @()
foreach ($t in $targets) {
  $results += Convert-File $t.FullName
}

$results | Format-Table -AutoSize | Out-String -Width 220 | Write-Output
