' What a statement has evaluated while the rest of it drops the last variable.
Public G As C
Public V As Variant
Public Type T
  O As C
  Any As Variant
End Type
Public Rec As T
Public Kept As New C
Public Recs(1) As T
Function Mk(n) As C
  Set Mk = New C: Mk.N = n
End Function
Function Drop()
  Set G = Nothing: V = Empty: Dim r As T: Rec = r
  Out "dropped"
End Function
Sub Show(ByVal a, b)
  Out a.N
End Sub
Sub ShowRef(a, b)
  Out a.N
End Sub
Function Zero()
  Drop
  Zero = 0
End Function
Function DropFor(n) As C
  Set DropFor = Mk(n): Drop
End Function
Sub ShowRest(ParamArray p())
  Out p(0).N
End Sub
Sub Case0()
On Error Resume Next
V = Array(Mk("v")): Show V(0), Drop()
Out "next"
V = 0
End Sub
Sub Case1()
On Error Resume Next
V = Array(Mk("v")): ShowRef V(0), Drop()
Out "next"
V = 0
End Sub
Sub Case2()
On Error Resume Next
V = Array(Mk("v")): ShowRest V(0), Drop()
Out "next"
V = 0
End Sub
Sub Case3()
On Error Resume Next
V = Array(Mk("v")): Out IIf(True, V(0), Drop()).N
Out "next"
V = 0
End Sub
Sub Case4()
On Error Resume Next
Dim x: V = Array(Mk("v")): x = Array(V, Drop()): Out x(0)(0).N
Out "next"
V = 0
End Sub
Sub Case5()
On Error Resume Next
Set G = Mk("a"): G.Take Drop()
Out "next"
V = 0
End Sub
Sub Case6()
On Error Resume Next
Dim o As Object: Set o = New K: o.Fill: o.Late
Out "next"
V = 0
End Sub
Sub Case7()
On Error Resume Next
Set G = Mk("a"): G.P(Drop()) = 1
Out "next"
V = 0
End Sub
Sub Case8()
On Error Resume Next
Set G = Mk("a"): Set G.O = DropFor("b")
Out "next"
V = 0
End Sub
Sub Case9()
On Error Resume Next
V = Array(Mk("v")): Show V(0), 1 / 0
Out "next"
V = 0
End Sub
Sub Case10()
On Error Resume Next
V = Array(Mk("v")): Set Kept.S(Drop()) = V(0)
Out "next"
V = 0
End Sub
Sub Case11()
On Error Resume Next
V = Array(Mk("v")): Kept.L(Drop()) = V
Out "next"
V = 0
End Sub
Sub Case12()
On Error Resume Next
Dim o As Object: Set o = Kept: V = Array(Mk("v")): Set o.S(V(0)) = DropFor("b")
Out "next"
V = 0
End Sub
Sub Case13()
On Error Resume Next
V = Array(Mk("v")): Out V(0) Is DropFor("b")
Out "next"
V = 0
End Sub
Sub Case14()
On Error Resume Next
V = Array(Mk("v")): Out V(Zero()).N
Out "next"
V = 0
End Sub
Sub Case15()
On Error Resume Next
V = Array(Mk("v")): Set Recs(Zero()).O = V(0)
Out "next"
V = 0
End Sub
Sub Case16()
On Error Resume Next
V = Array(Mk("v")): Dim a(1) As C: Set a(Zero()) = V(0): Out a(0).N
Out "next"
V = 0
End Sub
Sub Case17()
On Error Resume Next
V = Array(Mk("v")): ShowRef V(Zero()), 1
Out "next"
V = 0
End Sub
Sub Main()
Out "-0": Case0
Out "-1": Case1
Out "-2": Case2
Out "-3": Case3
Out "-4": Case4
Out "-5": Case5
Out "-6": Case6
Out "-7": Case7
Out "-8": Case8
Out "-9": Case9
Out "-10": Case10
Out "-11": Case11
Out "-12": Case12
Out "-13": Case13
Out "-14": Case14
Out "-15": Case15
Out "-16": Case16
Out "-17": Case17
End Sub
