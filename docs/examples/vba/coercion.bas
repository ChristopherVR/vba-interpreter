Sub Main()
    Debug.Print "1" + 2; "|"; "1" & 2; "|"; "1" + "2"
    Debug.Print CInt(2.5); CInt(3.5); Int(-2.5); Fix(-2.5)
    Debug.Print 7 \ 2; 7 Mod -3; 2 ^ 3 ^ 2; -2 ^ 2
    Debug.Print TypeName(1); " "; TypeName(100000); " "; TypeName(1.5); " "; TypeName(1@)
    Debug.Print Null + 1; " "; IsNull(Null & ""); " "; Empty = 0; " "; Empty = ""
End Sub
