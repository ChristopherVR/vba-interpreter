' Like with *, ?, #, character lists, ranges, negation and literal brackets.
Option Explicit

Sub Main()
    Out "abc" Like "a*", "abc" Like "a?c", "abc" Like "a?", "a1c" Like "a#c", "abc" Like "a#c"
    Out "" Like "*", "" Like "?", "x" Like "", "" Like ""
    Out "b" Like "[abc]", "d" Like "[abc]", "d" Like "[!abc]", "m" Like "[a-z]", "M" Like "[a-z]"
    Out "*" Like "[*]", "a*b" Like "a[*]b", "a?b" Like "a[?]b", "axb" Like "a[?]b", "#1" Like "[#]#"
    Out "-" Like "[-a]", "c" Like "[a-cx-z]", "y" Like "[a-cx-z]", "q" Like "[a-cx-z]"
    Out "hello world" Like "*o w*", "hello" Like "h*l*o", "hello" Like "*l", "aaa" Like "*a*a*a*"
    Out "A1-B2" Like "[A-Z]#-[A-Z]#", "abc" Like "ABC", "]" Like "]", "[" Like "[[]"
    On Error Resume Next
    Dim r As Boolean
    r = "a" Like "[a"
    Out "unclosed bracket", Err.Number
End Sub
