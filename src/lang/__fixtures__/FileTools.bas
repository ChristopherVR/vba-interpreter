Attribute VB_Name = "FileTools"
Option Explicit
Option Base 1
DefLng I-N

#If VBA7 Then
    Private Declare PtrSafe Sub Sleep Lib "kernel32" (ByVal ms As LongPtr)
    Private Declare PtrSafe Function GetTickCount Lib "kernel32" () As Long
#Else
    Private Declare Sub Sleep Lib "kernel32" (ByVal ms As Long)
    Private Declare Function GetTickCount Lib "kernel32" () As Long
#End If

#Const TRACE = 0

Public Type LogRecord
    Stamp As Date
    Level As Integer
    Text As String * 80
End Type

Public Function ReadLines(ByVal path As String) As String()
    Dim f As Integer, line As String, lines() As String, count As Long
    f = FreeFile
    Open path For Input Access Read Shared As #f
    Do Until EOF(f)
        Line Input #f, line
        count = count + 1
        ReDim Preserve lines(1 To count)
        lines(count) = line
    Loop
    Close #f
    ReadLines = lines
End Function

Public Sub WriteReport(ByVal path As String, values As Variant)
    Dim f As Integer, i As Long
    f = FreeFile()
    Open path For Output As #f
    Print #f, "Report"; Tab(20); Format$(Now, "yyyy-mm-dd hh:nn:ss")
    Print #f,
    For i = LBound(values) To UBound(values)
        Write #f, i, values(i), #1/2/2003#
    Next i
    Close f
End Sub

Public Sub AppendLog(rec As LogRecord)
    Dim f As Integer
    f = FreeFile
    Open Environ$("TEMP") & "\macro.log" For Random As f Len = Len(rec)
    Put #f, LOF(f) \ Len(rec) + 1, rec
    Get #f, 1, rec
    Seek #f, 1
    Lock #f, 1 To 2
    Unlock #f, 1 To 2
    Close #f
#If TRACE Then
    Debug.Print "logged "; rec.Text
#End If
End Sub

Sub LegacyStyle()
    Dim n%, s$, d#
10  n = 0
20  On Error Resume Next
30  Kill "C:\temp\nothing.txt"
40  If Err.Number <> 0 Then Err.Clear
50  GoSub Report
60  Exit Sub
Report:
    s$ = "n=" & n% & " d=" & d#
    Mid$(s$, 1, 1) = "N"
    Return
End Sub

Sub Retry()
    Dim attempts As Integer
    On Error GoTo Handler
Again:
    attempts = attempts + 1
    Sleep 10
    Error 5
    Exit Sub
Handler:
    If attempts < 3 Then Resume Again
    On Error GoTo 0
    If Err.Number = 5 Then Resume Next
End Sub

Sub RenameIt()
    Name "C:\a.txt" As "C:\b.txt"
    Dim t As Long: t = GetTickCount
    Debug.Print "took"; GetTickCount - t; "ms"
End Sub
