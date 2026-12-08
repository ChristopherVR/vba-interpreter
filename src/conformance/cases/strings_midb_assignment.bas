Attribute VB_Name = "Conformance"
Option Explicit

Public Sub Main()
    Dim s As String
    s = "abc"
    MidB(s, 3, 2) = "XY"
    Out "aligned", s, LenB(s)

    s = "abc"
    MidB(s, 2, 2) = ChrW(&H5958)
    Out "crossing", AscW(Left$(s, 1)), AscW(Mid$(s, 2, 1)), LenB(s)

    s = "abc"
    MidB(s, 2, 1) = ChrW(&H5958)
    Out "single", AscW(Left$(s, 1)), Mid$(s, 2), LenB(s)

    s = "abc"
    MidB(s, 5) = "XYZ"
    Out "clipped", s, LenB(s)

    Dim v As Variant
    v = "abc"
    MidB(v, 3, 4) = "Z"
    Out "short replacement", v, LenB(v)

    On Error Resume Next
    MidB(s, 0, 1) = "X"
    Out "zero start", Err.Number, s
    Err.Clear
    MidB(s, 7, 1) = "X"
    Out "past end", Err.Number, s
    Err.Clear
    MidB(s, 1, -1) = "X"
    Out "negative length", Err.Number, s
    Err.Clear
    MidB(s, 1, 0) = "X"
    Out "zero length", Err.Number, s
End Sub
