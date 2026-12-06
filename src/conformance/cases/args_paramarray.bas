' ParamArray collects trailing arguments (none at all too) into a zero-based Variant array.
Option Explicit

Function Sum(ParamArray nums() As Variant) As Double
    Dim x As Variant
    For Each x In nums
        Sum = Sum + x
    Next
End Function

Function Describe(ByVal title As String, ParamArray rest() As Variant) As String
    Describe = title & ":" & (UBound(rest) - LBound(rest) + 1) & ":" & LBound(rest) & ":" & UBound(rest)
End Function

Function Forward(ParamArray items() As Variant) As String
    Dim copy As Variant
    copy = items
    Forward = Describe("fwd", copy) & " " & TypeName(copy)
End Function

Function JoinAll(ByVal sep As String, ParamArray parts() As Variant) As String
    Dim i As Long
    For i = 0 To UBound(parts)
        If i > 0 Then JoinAll = JoinAll & sep
        If IsMissing(parts(i)) Then
            JoinAll = JoinAll & "<missing>"
        Else
            JoinAll = JoinAll & parts(i)
        End If
    Next
End Function

Sub Main()
    Out Sum(), Sum(1), Sum(1, 2, 3.5), Sum("4", True)
    Out Describe("none"), Describe("two", 1, 2), Describe("arr", Array(1, 2, 3))
    Out Forward(1, 2, 3)
    Out JoinAll("-", "a", "b", "c"), JoinAll(","), "[" & JoinAll(",", "x") & "]"
    Out JoinAll("/", "a", , "c")
End Sub
