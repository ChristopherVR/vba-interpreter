# Captures VBA's own answers for the runtime's conformance probes from a real Excel, through its
# documented COM automation: it adds a temporary standard module to a new, unsaved workbook
# (VBProject.VBComponents.Add), runs it with Application.Run and records TypeName and CStr of each
# probe's value (or the error number it raised). Nothing inside Office is inspected; this only
# observes documented automation output.
#
# Needs Excel for Windows and "Trust access to the VBA project object model"
# (HKCU\Software\Microsoft\Office\16.0\Excel\Security\AccessVBOM = 1). The script never changes
# that setting: it stops with a message when access is not trusted.
#
# Usage (from the repository root):
#   bun src/runtime/office-capture/list-probes.ts > probes.json
#   powershell -ExecutionPolicy Bypass -File src/runtime/office-capture/capture-excel.ps1 `
#     -Probes probes.json -Out src/runtime/office-capture/expected-excel.json
param(
	[Parameter(Mandatory = $true)][string]$Probes,
	[Parameter(Mandatory = $true)][string]$Out,
	[int]$ChunkSize = 80,
	# Writes the generated modules next to -Out (to find a probe that does not compile).
	[switch]$DumpCode
)
$ErrorActionPreference = 'Stop'

$trust = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Office\16.0\Excel\Security' -Name AccessVBOM -ErrorAction SilentlyContinue
if (-not $trust -or $trust.AccessVBOM -ne 1) {
	Write-Error 'Excel does not trust access to the VBA project object model (AccessVBOM). Enable it in Excel''s Trust Center (Macro Settings) and run again; this script does not change it.'
	exit 2
}

$list = Get-Content -Raw -Encoding UTF8 $Probes | ConvertFrom-Json

$reprCode = @'
Private Function R(ByRef v As Variant) As String
    Dim t As String
    On Error GoTo F
    t = TypeName(v)
    If IsObject(v) Then R = t & "|": Exit Function
    If IsArray(v) Then
        Dim i As Long, s As String
        s = LBound(v) & ".." & UBound(v) & ":"
        For i = LBound(v) To UBound(v)
            If i > LBound(v) Then s = s & ";"
            s = s & R(v(i))
        Next
        R = t & "|" & s
        Exit Function
    End If
    If IsNull(v) Or IsEmpty(v) Then R = t & "|": Exit Function
    R = t & "|" & CStr(v)
    Exit Function
F:
    R = t & "|ERR:" & Err.Number
End Function
'@

function Build-Module([object[]]$items, [string]$prefix, [bool]$text) {
	$sb = New-Object System.Text.StringBuilder
	if ($text) { [void]$sb.AppendLine('Option Compare Text') }
	[void]$sb.AppendLine($reprCode)
	$entries = @()
	$n = 0
	foreach ($p in $items) {
		$n++
		$name = "Probe_${prefix}_S$n"
		[void]$sb.AppendLine("Private Function $name() As Variant")
		[void]$sb.AppendLine('    Dim v As Variant')
		if ($p.vba.StartsWith('!')) {
			[void]$sb.AppendLine($p.vba.Substring(1))
		} else {
			[void]$sb.AppendLine("    v = ($($p.vba))")
		}
		# A probe that traps an error with On Error Resume Next leaves Err set when it ends; clear
		# it so the caller does not read that error as the probe's own.
		[void]$sb.AppendLine('    Err.Clear')
		[void]$sb.AppendLine("    If IsObject(v) Then Set $name = v Else $name = v")
		[void]$sb.AppendLine('End Function')
		$entries += $name
	}
	$chunks = @()
	for ($i = 0; $i -lt $entries.Count; $i += $ChunkSize) {
		$c = $chunks.Count + 1
		# A name like "BP1" would be read as a cell reference by Application.Run.
		$fn = "Probe_${prefix}_P$c"
		$chunks += $fn
		[void]$sb.AppendLine("Public Function $fn() As String")
		[void]$sb.AppendLine('    Dim s As String, v As Variant')
		[void]$sb.AppendLine('    On Error Resume Next')
		$end = [Math]::Min($i + $ChunkSize, $entries.Count) - 1
		foreach ($k in $i..$end) {
			$e = $entries[$k]
			[void]$sb.AppendLine("    Err.Clear: v = Empty: v = $e()")
			[void]$sb.AppendLine('    If Err.Number <> 0 Then s = s & "ERR:" & Err.Number Else s = s & R(v)')
			[void]$sb.AppendLine('    s = s & Chr(30)')
		}
		[void]$sb.AppendLine("    $fn = s")
		[void]$sb.AppendLine('End Function')
	}
	return @{ Code = $sb.ToString(); Chunks = $chunks }
}

$binary = @($list | Where-Object { -not $_.text })
$textItems = @($list | Where-Object { $_.text })
$excel = New-Object -ComObject Excel.Application
$results = [ordered]@{}
try {
	$excel.Visible = $false
	$excel.DisplayAlerts = $false
	$wb = $excel.Workbooks.Add()
	function Reset-Project {
		try {
			$reset = $excel.VBE.CommandBars.FindControl(1, 228)
			if ($reset -and $reset.Enabled) { $reset.Execute() }
		} catch {
			Write-Warning "could not reset the VBA project: $($_.Exception.Message)"
		}
	}
	# Runs a group of probes in one module. A module that does not compile cannot run at all, so on
	# failure the group is split in halves until the probes that do not compile are found; those
	# record "COMPILE".
	function Capture-Group([object[]]$items, [string]$prefix, [bool]$text) {
		if ($items.Count -eq 0) { return }
		$built = Build-Module $items $prefix $text
		if ($DumpCode) { [System.IO.File]::WriteAllText($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath("$Out.$prefix.bas"), $built.Code) }
		$component = $wb.VBProject.VBComponents.Add(1)
		$component.CodeModule.AddFromString($built.Code)
		$answers = @()
		try {
			foreach ($fn in $built.Chunks) {
				$raw = [string]$excel.Run("'$($wb.Name)'!$fn")
				$answers += $raw.Split([char]30) | Select-Object -SkipLast 1
			}
		} catch {
			Write-Warning "group of $($items.Count) failed: $($_.Exception.Message)"
			# A compile error leaves the project in break mode, where every later Run fails too:
			# reset it (the Run > Reset command, through the documented CommandBars API) first.
			Reset-Project
			$wb.VBProject.VBComponents.Remove($component)
			if ($items.Count -eq 1) {
				$results[$items[0].id] = 'COMPILE'
				return
			}
			$half = [Math]::Floor($items.Count / 2)
			Capture-Group $items[0..($half - 1)] "$prefix`a" $text
			Capture-Group $items[$half..($items.Count - 1)] "$prefix`b" $text
			return
		}
		$wb.VBProject.VBComponents.Remove($component)
		for ($i = 0; $i -lt $items.Count; $i++) {
			$results[$items[$i].id] = $answers[$i]
		}
	}
	Capture-Group $binary 'B' $false
	Capture-Group $textItems 'T' $true
	$ordered = [ordered]@{}
	foreach ($p in $list) { if ($results.Contains($p.id)) { $ordered[$p.id] = $results[$p.id] } }
	$results = $ordered
	$culture = Get-Culture
	$payload = [ordered]@{
		comment     = 'Captured from Excel VBA by capture-excel.ps1; regenerate, never edit by hand.'
		excel       = [string]$excel.Version
		culture     = $culture.Name
		shortDate   = $culture.DateTimeFormat.ShortDatePattern
		longTime    = $culture.DateTimeFormat.LongTimePattern
		decimal     = $culture.NumberFormat.NumberDecimalSeparator
		capturedOn  = (Get-Date).ToString('yyyy-MM-dd')
		results     = $results
	}
	$json = $payload | ConvertTo-Json -Depth 4
	[System.IO.File]::WriteAllText($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out), $json + "`n", (New-Object System.Text.UTF8Encoding($false)))
	Write-Output "captured $($results.Count) probes from Excel $($excel.Version)"
} finally {
	if ($wb) { $wb.Close($false) }
	$excel.Quit()
	[void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
	[GC]::Collect()
	[GC]::WaitForPendingFinalizers()
}
