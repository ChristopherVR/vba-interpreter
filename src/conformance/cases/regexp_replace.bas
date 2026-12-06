' Replace: $1..$99, $&, $`, $', $$, references to groups that do not exist, Global and IgnoreCase, coerced arguments.
Option Explicit

Sub Main()
    Dim re As Object
    Set re = CreateObject("VBScript.RegExp")
    re.Global = True
    re.Pattern = "(\d+)-(\d+)-(\d+)"
    Out re.Replace("on 2024-03-15 and 1999-12-31", "$3/$2/$1")
    re.Pattern = "b"
    Out re.Replace("abc", "[$&]"), re.Replace("abc", "[$`]"), re.Replace("abc", "[$']"), re.Replace("abc", "[$$]")
    Out re.Replace("abc", "[$1]"), re.Replace("abc", "[$0]"), re.Replace("abc", "[$]"), re.Replace("abc", "[$x]"), re.Replace("abc", "$")
    re.Pattern = "(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)"
    Out re.Replace("abcdefghijk", "$11-$10-$1-$01-$011-$12-$00")
    re.Pattern = "(a)(b)"
    Out re.Replace("ab", "$10|$3|$20|$2$1|$00|$01|$02|$03")
    re.Pattern = "(x)?b"
    Out re.Replace("ab", "[$1]")
    re.Pattern = "\s+"
    Out "[" & re.Replace("  a   b  ", " ") & "]"
    re.Pattern = "^\s+|\s+$"
    Out "[" & re.Replace("  a   b  ", "") & "]"
    re.Pattern = "A"
    re.IgnoreCase = True
    Out re.Replace("banana", "o")
    re.Global = False
    Out re.Replace("banana", "o")
    Out re.Replace("banana", 7), re.Replace(12321, "x"), TypeName(re.Replace(12321, "x"))
    re.Pattern = "n"
    re.Global = True
    Out re.Replace("banana", "$&$&"), re.Replace("banana", "")
    re.Pattern = "q"
    Out re.Replace("banana", "x")
    re.Pattern = "(a)(?:n)"
    Out re.Replace("banana", "<$1|$2>")
    re.Pattern = "(n)(a)?"
    Out re.Replace("banan", "<$2$1>")
End Sub
