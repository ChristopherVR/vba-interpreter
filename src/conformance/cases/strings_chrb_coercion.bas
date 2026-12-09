Attribute VB_Name = "Conformance"
Option Explicit

Public Sub Main()
    Out "first byte", AscB(ChrB(0)), AscB(ChrB$(255))
    Out "rounded in range", AscB(ChrB(-0.5)), AscB(ChrB$(254.5))

    On Error Resume Next
    Dim result As Variant
    result = ChrB(-1)
    Out "negative byte", Err.Number
    Err.Clear
    result = ChrB$(256)
    Out "byte overflow", Err.Number
    Err.Clear
    result = ChrB(255.5)
    Out "rounds out of range", Err.Number
    Err.Clear
    result = ChrB(Null)
    Out "null", Err.Number
    Err.Clear
    result = ChrB("not a number")
    Out "type mismatch", Err.Number
End Sub
