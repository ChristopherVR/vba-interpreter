' Select Case on Variants of mixed types, dates, Booleans and strings compared with Is and To.
Option Explicit

Function Kind(ByVal v As Variant) As String
    Select Case VarType(v)
        Case vbEmpty, vbNull: Kind = "nothing"
        Case vbInteger, vbLong, vbByte: Kind = "whole"
        Case vbSingle, vbDouble, vbCurrency, vbDecimal: Kind = "fraction"
        Case vbString: Kind = "text"
        Case vbDate: Kind = "date"
        Case vbBoolean: Kind = "flag"
        Case Is >= vbArray: Kind = "array"
        Case Else: Kind = "other " & VarType(v)
    End Select
End Function

Function Season(ByVal d As Date) As String
    Select Case Month(d)
        Case 12, 1 To 2: Season = "winter"
        Case 3 To 5: Season = "spring"
        Case 6 To 8: Season = "summer"
        Case Else: Season = "autumn"
    End Select
End Function

Function Band(ByVal v As Variant) As String
    Select Case v
        Case "a" To "m": Band = "a-m"
        Case "n" To "z": Band = "n-z"
        Case Is < 0: Band = "negative"
        Case Else: Band = "else"
    End Select
End Function

Sub Main()
    Out Kind(Empty), Kind(Null), Kind(3), Kind(3.5), Kind(CCur(1)), Kind("x"), Kind(#1/1/2024#), Kind(True), Kind(Array(1))
    Out Season(#1/15/2024#), Season(#4/1/2024#), Season(#8/31/2024#), Season(#10/10/2024#), Season(#12/1/2024#)
    Out Band("k"), Band("q"), Band("Z"), Band(5), Band(-5), Band("")
    Select Case #3/1/2024#
        Case #1/1/2024# To #2/29/2024#: Out "first two months"
        Case Is > #2/29/2024#: Out "after February"
    End Select
    Select Case True
        Case 1 > 2, 3 > 2: Out "second test of the list matched"
    End Select
    Dim b As Boolean
    Select Case b
        Case True: Out "true"
        Case False: Out "false branch for False"
    End Select
End Sub
