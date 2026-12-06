' Format with string placeholders @ and &, upper and lower case markers, and right alignment.
Option Explicit

Sub Main()
    Out "[" & Format("abc", "@@@@@") & "]", "[" & Format("abc", "!@@@@@") & "]", "[" & Format("abc", "&&&&&") & "]"
    Out Format("Hello", ">"), Format("Hello", "<"), Format("5551234", "@@@-@@@@"), Format("ab", "(@@@)")
    Out "[" & Format(42, "@@@@@") & "]", Format("x", "@;empty"), "[" & Format("", "@;empty") & "]"
End Sub
