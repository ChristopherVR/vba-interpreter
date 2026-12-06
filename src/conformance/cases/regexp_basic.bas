' VBScript.RegExp basics: the defaults, Test, Execute without Global, a Match's Value, FirstIndex and Length, coerced properties.
Option Explicit

Sub Main()
    Dim re As Object, ms As Object, m As Object
    Set re = CreateObject("VBScript.RegExp")
    Out TypeName(re), "[" & re.Pattern & "]", re.Global, re.IgnoreCase, re.MultiLine
    re.Pattern = "b+"
    Out re.Test("abbbc"), re.Test("ac"), re.Test("ABC")
    Set ms = re.Execute("abbcbbb")
    Out TypeName(ms), ms.Count
    Set m = ms(0)
    Out TypeName(m), m & "", m.Value, m.FirstIndex, m.Length
    Out ms.Item(0).Value, ms(0).FirstIndex
    Set ms = re.Execute("xyz")
    Out ms.Count
    re.IgnoreCase = True
    Out re.Test("ABC"), re.Execute("aBBc")(0)
    re.Pattern = ""
    Set ms = re.Execute("abc")
    Out ms.Count, "[" & ms(0) & "]", ms(0).FirstIndex, ms(0).Length
    re.Global = 1
    Out re.Global, TypeName(re.Global)
    re.Pattern = 123
    Out re.Pattern, TypeName(re.Pattern), re.Test("x123y")
    Out re.Test(456123), TypeName(re.Test("1"))
    re.Global = False
    re.Pattern = "(\d+)"
    Set m = re.Execute("ab 42 cd 7")(0)
    Out m.Value, m.FirstIndex, m.Length, TypeName(m.FirstIndex), TypeName(m.Length), TypeName(m.Value)
End Sub
