' Unallocated dynamic arrays: UBound raises 9, For Each over them fails, Erase is harmless; IsArray is True.
Option Explicit

Function IsAllocated(ByRef a() As String) As Boolean
    On Error Resume Next
    Dim u As Long
    u = UBound(a)
    IsAllocated = (Err.Number = 0)
End Function

Sub Main()
    Dim a() As String
    Out IsArray(a), IsAllocated(a)
    ReDim a(0)
    Out IsAllocated(a)
    Erase a
    Out IsAllocated(a)
    Erase a
    Out "second Erase is fine"
    Dim v As Variant
    v = a
    Out TypeName(v), IsArray(v)
    On Error Resume Next
    Dim x As Variant, n As Long
    For Each x In a
        n = n + 1
    Next
    Out "For Each over unallocated", Err.Number, n
    Err.Clear
    a(0) = "x"
    Out "write to unallocated", Err.Number
End Sub
