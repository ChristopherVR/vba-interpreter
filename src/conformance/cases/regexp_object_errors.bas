' RegExp argument and property errors: Null and missing arguments, coerced property values, read-only members, bad indexes.
Option Explicit

Sub Main()
    Dim re As Object
    Set re = CreateObject("VBScript.RegExp")
    re.Pattern = "a"
    On Error Resume Next
    Out re.Test(Null)
    Out "test null", Err.Number, Err.Description
    Err.Clear
    Out re.Execute(Null).Count
    Out "execute null", Err.Number, Err.Description
    Err.Clear
    Out re.Replace(Null, "x")
    Out "replace null", Err.Number, Err.Description
    Err.Clear
    Out re.Replace("a", Null)
    Out "replace with null", Err.Number, Err.Description
    Err.Clear
    re.Pattern = Null
    Out "pattern null", Err.Number, Err.Description, re.Pattern
    Err.Clear
    re.Global = "yes"
    Out "global text", Err.Number, Err.Description, re.Global
    Err.Clear
    re.Global = "true"
    Out "global true text", Err.Number, re.Global
    Err.Clear
    re.Global = Null
    Out "global null", Err.Number, Err.Description, re.Global
    Err.Clear
    Out re.Test()
    Out "test no arg", Err.Number, Err.Description
    Err.Clear
    Out re.Test(Empty), re.Test(True)
    Out "test empty", Err.Number
    Err.Clear
    Out re.Replace("abc")
    Out "replace one arg", Err.Number, Err.Description
    Err.Clear
    Dim ms As Object
    Set ms = re.Execute("aaa")
    Out ms.Count
    ms.Count = 3
    Out "let count", Err.Number, Err.Description
    Err.Clear
    Out ms("0")
    Out "string index", Err.Number, Err.Description
    Err.Clear
    Out ms("x")
    Out "text index", Err.Number, Err.Description
    Err.Clear
    Out ms(0.6)
    Out "fraction index", Err.Number
    Err.Clear
    Dim arr(1) As String
    Out re.Test(arr)
    Out "test array", Err.Number, Err.Description
    Err.Clear
    Out re.Nope
    Out "unknown member", Err.Number, Err.Description
    Err.Clear
    re.Pattern = "b"
    Out re.Execute(123).Count, re.Test(CDbl(1.5)), re.Replace(True, "x")
    Out "coerced", Err.Number
End Sub
