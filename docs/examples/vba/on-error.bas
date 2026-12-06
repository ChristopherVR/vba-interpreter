Sub Main()
    On Error Resume Next
    Dim x As Long
    x = 1 / 0
    Debug.Print Err.Number; Err.Description
    Err.Clear
    Debug.Print Err.Number

    On Error GoTo Handler
    Err.Raise vbObjectError + 513, "Main", "Custom failure"
    Debug.Print "not reached"

Handler:
    Debug.Print Err.Number - vbObjectError; Err.Source; " "; Err.Description
    Resume Done
Done:
    Debug.Print "done"; Err.Number
End Sub
