# HWPX -> HWP(5.0) 변환 (한글 2010 COM 자동화)
$ErrorActionPreference = 'Stop'
$dir  = 'C:\Users\ingslee\.openclaw\workspace\04_에이전트_생성문서'
$src  = Join-Path $dir '20261102-한글설치-상태보고서.hwpx'
$out  = Join-Path $dir '20261102-한글설치-상태보고서.hwp'

Write-Output "SRC exists: $(Test-Path $src)"
$hwp = New-Object -ComObject HwpFrame.HwpObject
Write-Output "COM OK"

try { $hwp.RegisterModule('FilePathCheckDLL','FilePathCheckerModule') ; Write-Output 'SecurityModule: OK' } catch { Write-Output "SecurityModule: FAIL" }
try { $hwp.SetMessageBoxMode(0x00020000) } catch { Write-Output 'MsgBoxMode skip' }

# Visible 속성 없음 -> 프로세스 창 숨김은 생략 (2010 COM 특성)
$ok = $hwp.Open($src, 'HWPX', 'forceopen:true')
Write-Output "Open: $ok"

$saved = $hwp.SaveAs($out, 'HWP', '')
Write-Output "SaveAs: $saved"
Write-Output "SaveAs desc: $($hwp.GetTextFile('HWP','saveblock:true').Length)"

try { $hwp.Clear(1) | Out-Null } catch {}
$hwp.Quit()
Start-Sleep -Milliseconds 1500
if (Test-Path $out) { Get-Item $out | Select-Object Name, Length | Format-List } else { Write-Output 'OUTPUT MISSING' }
