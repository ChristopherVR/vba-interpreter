' Conversion functions raise Overflow (6) and Type mismatch (13) on bad input.
Option Explicit

Function Try(ByVal kind As String, ByVal v As Variant) As String
    On Error GoTo bad
    Select Case kind
        Case "CByte": Try = CStr(CByte(v))
        Case "CInt": Try = CStr(CInt(v))
        Case "CLng": Try = CStr(CLng(v))
        Case "CSng": Try = CStr(CSng(v))
        Case "CCur": Try = CStr(CCur(v))
        Case "CDate": Try = CStr(CDate(v))
        Case "CBool": Try = CStr(CBool(v))
        Case "CDbl": Try = CStr(CDbl(v))
    End Select
    Exit Function
bad:
    Try = "err" & Err.Number
End Function

Sub Main()
    Out Try("CByte", 255), Try("CByte", 256), Try("CByte", -0.5), Try("CByte", -0.6), Try("CByte", "x")
    Out Try("CInt", 32767.4), Try("CInt", 32767.5), Try("CInt", -32768.5), Try("CInt", "1e4")
    Out Try("CLng", 2147483647.4), Try("CLng", 2147483648#), Try("CLng", Null), Try("CLng", Empty)
    Out Try("CSng", 1E+300), Try("CCur", "1e20"), Try("CDate", "31/31/2024"), Try("CDate", 3000000)
    Out Try("CBool", "abc"), Try("CBool", "TRUE"), Try("CBool", 0), Try("CDbl", True), Try("CDbl", "1.2.3")
End Sub
