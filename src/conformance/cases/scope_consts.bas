' Constants: typed and untyped, built from other constants, local and module-level, public in another module.
Option Explicit
Private Const A = 3
Private Const B As Long = A * 4
Private Const NAME_PREFIX As String = "item"
Private Const FULL = NAME_PREFIX & "-" & B
Private Const RATE As Double = 1 / 8
Private Const BIG = 40000
Private Const SMALL = 7
Private Const NEG = -SMALL
Private Const FLAG As Boolean = A > 2

Sub Main()
    Const LOCAL_ONE As Integer = 1, LOCAL_TWO = LOCAL_ONE + 1
    Out A, B, FULL, RATE, LOCAL_TWO, NEG, FLAG
    Out Show(A), Show(B), Show(RATE), Show(BIG), Show(SMALL), Show(LOCAL_TWO), Show(FULL)
    Out ModConst.LIMIT, LIMIT * 2, ModConst.GREETING
    Out vbCrLf = Chr(13) & Chr(10), Len(vbNullString), vbTab = Chr(9), vbNullChar = Chr(0)
    Out True, False, vbTrue, vbFalse, vbObjectError
End Sub
