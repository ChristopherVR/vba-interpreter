# Captures the expected results of the conformance corpus from a real Excel, through its documented
# COM automation only: for each case it adds a new, unsaved workbook, imports the case's modules and
# the harness (VBProject.VBComponents.Import), runs the case's Main with Application.Run and reads
# the output lines back from the first worksheet. Nothing inside Office is inspected.
#
# Needs Excel for Windows and "Trust access to the VBA project object model"
# (HKCU\Software\Microsoft\Office\16.0\Excel\Security\AccessVBOM = 1). The script never changes
# that setting: it stops with a message when access is not trusted.
#
# Usage (from the repository root):
#   powershell -ExecutionPolicy Bypass -File src/conformance/capture-excel.ps1 [-Case name,...]
#
# A case is cases/<name>.bas (the module "Conformance", with Sub Main or Function Main), plus
# optional extra modules cases/<name>.<Module>.bas and cases/<name>.<Class>.cls (exported format,
# VB_Name = <Class>). It writes cases/<name>.expected.json:
#   { "output": [lines], "result": "TypeName:value" | null, "error": {number, description} | null,
#     "ended": true when End stopped the program }
#
# A file case (file_<name>) runs in a new, empty folder of its own under the system temp folder:
# the runner first calls HarnessFiles.Enter, which makes it the current folder. Its cases use
# relative paths only and never print the folder's own path.
#
# A case with an End statement runs from Excel's own message loop (Application.OnTime) rather than
# inside Application.Run: End under a COM client's Run call ends the Excel process. The script then
# waits for the case to finish (a marker in column B), or for its output to settle after End.
param(
	[string[]]$Case = @(),
	[string]$Cases = (Join-Path $PSScriptRoot 'cases')
)
$ErrorActionPreference = 'Stop'

$trust = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Office\16.0\Excel\Security' -Name AccessVBOM -ErrorAction SilentlyContinue
if (-not $trust -or $trust.AccessVBOM -ne 1) {
	Write-Error 'Excel does not trust access to the VBA project object model (AccessVBOM). Enable it in Excel''s Trust Center (Macro Settings) and run again; this script does not change it.'
	exit 2
}

$ansi = [System.Text.Encoding]::GetEncoding(1252)
$utf8 = New-Object System.Text.UTF8Encoding($false)
$work = Join-Path ([System.IO.Path]::GetTempPath()) ("vba-conformance-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null

# Writes a module as an importable file: CRLF line ends, Windows-1252, and a VB_Name attribute.
function Write-ModuleFile([string]$source, [string]$name, [string]$ext) {
	$text = $source -replace "`r`n", "`n" -replace "`n", "`r`n"
	if ($ext -eq '.bas' -and $text -notmatch '(?im)^\s*Attribute\s+VB_Name') {
		$text = "Attribute VB_Name = `"$name`"`r`n" + $text
	}
	if (-not $text.EndsWith("`r`n")) { $text += "`r`n" }
	$path = Join-Path $work "$name$ext"
	[System.IO.File]::WriteAllText($path, $text, $ansi)
	return $path
}

$sinkCode = @'
Private HarnessLine As Long

' Excel's sink: one worksheet row per line, so the output survives an End statement.
Public Sub HarnessSink(ByVal s As String)
    HarnessLine = HarnessLine + 1
    ThisWorkbook.Worksheets(1).Cells(HarnessLine, 1).Value = "|" & s
End Sub
'@

function Get-RunCode([bool]$isFunction) {
	$call = if ($isFunction) { "    r = Conformance.Main()`r`n    RunCase = `"OK|`" & Harness.Show(r)" } else { "    Conformance.Main`r`n    RunCase = `"OK|`"" }
	return "Public Function RunCase() As String`r`n    Dim r As Variant`r`n    On Error GoTo F`r`n$call`r`n    Exit Function`r`nF:`r`n    RunCase = `"ERR|`" & Err.Number & `"|`" & Err.Description`r`nEnd Function`r`n"
}

# The OnTime runner: Go runs the case and leaves OK or ERR|number|description in B1; after End,
# B1 stays empty.
$laterCode = @'
Public Sub Go()
    On Error GoTo F
    Conformance.Main
    ThisWorkbook.Worksheets(1).Cells(1, 2).Value = "OK"
    Exit Sub
F:
    ThisWorkbook.Worksheets(1).Cells(1, 2).Value = "ERR|" & Err.Number & "|" & Err.Description
End Sub

Public Function RunCase() As String
    Application.OnTime Now, "'" & ThisWorkbook.Name & "'!HarnessRun.Go"
    RunCase = "LATER"
End Function
'@

# Reads a cell, retrying while Excel is busy running the case (it rejects calls then).
function Read-Cell($sheet, [int]$row, [int]$column) {
	for ($try = 0; $try -lt 200; $try++) {
		try { return $sheet.Cells.Item($row, $column).Value2 } catch { Start-Sleep -Milliseconds 50 }
	}
	throw "Excel stayed busy reading row $row"
}

# Waits for an OnTime run: the B1 marker, or (after End) column A unchanged for two seconds.
function Wait-Later($sheet) {
	$last = -1
	$stable = 0
	for ($i = 0; $i -lt 300; $i++) {
		Start-Sleep -Milliseconds 100
		$marker = Read-Cell $sheet 1 2
		if ($null -ne $marker) { return [string]$marker }
		$count = 0
		while ($null -ne (Read-Cell $sheet ($count + 1) 1)) { $count++ }
		if ($count -eq $last) { $stable++ } else { $stable = 0; $last = $count }
		if ($stable -ge 20) { return '' }
	}
	throw 'the case did not finish within 30 seconds'
}

$harness = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'harness/Harness.bas')
$mains = Get-ChildItem -Path $Cases -Filter '*.bas' | Where-Object { $_.BaseName -notmatch '\.' }
if ($Case.Count -gt 0) { $mains = $mains | Where-Object { $Case -contains $_.BaseName } }

$excel = New-Object -ComObject Excel.Application
$captured = 0
try {
	$excel.Visible = $false
	$excel.DisplayAlerts = $false
	foreach ($main in $mains) {
		$name = $main.BaseName
		$source = Get-Content -Raw -Encoding UTF8 $main.FullName
		$isFunction = $source -match '(?im)^\s*(Public\s+)?Function\s+Main\b'
		$extras = @(Get-ChildItem -Path $Cases -File | Where-Object { $_.BaseName -like "$name.*" -and $_.Extension -in '.bas', '.cls' })
		$texts = @($source) + @($extras | ForEach-Object { Get-Content -Raw -Encoding UTF8 $_.FullName })
		$later = @($texts | Where-Object { $_ -match '(?im)^[ \t]*End[ \t]*(''.*)?\r?$' }).Count -gt 0
		$wb = $excel.Workbooks.Add()
		try {
			$project = $wb.VBProject
			[void]$project.VBComponents.Import((Write-ModuleFile $harness 'Harness' '.bas'))
			[void]$project.VBComponents.Import((Write-ModuleFile $source 'Conformance' '.bas'))
			foreach ($extra in $extras) {
				$module = $extra.BaseName.Substring($name.Length + 1)
				$text = Get-Content -Raw -Encoding UTF8 $extra.FullName
				[void]$project.VBComponents.Import((Write-ModuleFile $text $module $extra.Extension))
			}
			$sink = $project.VBComponents.Add(1)
			$sink.Name = 'HarnessExcel'
			$sink.CodeModule.AddFromString($sinkCode)
			if ($name.StartsWith('file_')) {
				$folder = Join-Path $work "fs-$name"
				New-Item -ItemType Directory -Path $folder | Out-Null
				$enter = $project.VBComponents.Add(1)
				$enter.Name = 'HarnessFiles'
				$enter.CodeModule.AddFromString("Public Sub Enter()`r`n    ChDrive `"$($folder.Substring(0, 1))`"`r`n    ChDir `"$folder`"`r`nEnd Sub`r`n")
				[void]$excel.Run("'$($wb.Name)'!HarnessFiles.Enter")
			}
			$runner = $project.VBComponents.Add(1)
			$runner.Name = 'HarnessRun'
			$runner.CodeModule.AddFromString($(if ($later) { $laterCode } else { Get-RunCode $isFunction }))

			$answer = $null
			try {
				$answer = [string]$excel.Run("'$($wb.Name)'!HarnessRun.RunCase")
				if ($later) {
					$answer = Wait-Later $wb.Worksheets.Item(1)
					if ($answer -eq 'OK') { $answer = 'OK|' }
				}
			} catch {
				Write-Warning "$name did not run: $($_.Exception.Message)"
				continue
			}
			$sheet = $wb.Worksheets.Item(1)
			$lines = @()
			for ($row = 1; $row -le 100000; $row++) {
				$value = $sheet.Cells.Item($row, 1).Value2
				if ($null -eq $value) { break }
				$lines += ([string]$value).Substring(1)
			}
			$result = $null
			$err = $null
			$ended = $false
			if ($answer -eq '') {
				$ended = $true
			} elseif ($answer.StartsWith('ERR|')) {
				$parts = $answer.Split('|', 3)
				$err = [ordered]@{ number = [int]$parts[1]; description = $parts[2] }
			} elseif ($isFunction) {
				$result = $answer.Substring(3)
			}
			$payload = [ordered]@{ output = $lines; result = $result; error = $err; ended = $ended }
			$json = ConvertTo-Json -InputObject $payload -Depth 4
			[System.IO.File]::WriteAllText((Join-Path $Cases "$name.expected.json"), $json + "`n", $utf8)
			$captured++
		} finally {
			$wb.Close($false)
		}
	}
	$culture = Get-Culture
	$info = [ordered]@{
		comment    = 'Expected results captured from Excel VBA by capture-excel.ps1; regenerate, never edit by hand.'
		excel      = [string]$excel.Version
		culture    = $culture.Name
		shortDate  = $culture.DateTimeFormat.ShortDatePattern
		longTime   = $culture.DateTimeFormat.LongTimePattern
		decimal    = $culture.NumberFormat.NumberDecimalSeparator
		capturedOn = (Get-Date).ToString('yyyy-MM-dd')
	}
	[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'capture-info.json'), (ConvertTo-Json $info) + "`n", $utf8)
	Write-Output "captured $captured of $(@($mains).Count) cases from Excel $($excel.Version)"
} finally {
	$excel.Quit()
	[void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
	[GC]::Collect()
	[GC]::WaitForPendingFinalizers()
	Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
