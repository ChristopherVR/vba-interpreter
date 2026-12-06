' An unhandled error ends the case; output written before it is kept.
Sub Main()
    Dim x As Long
    Out "before"
    x = 1 / 0
    Out "not reached"
End Sub
