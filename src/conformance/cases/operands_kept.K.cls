VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "K"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Public Sub Fill()
  Set G = Mk("k")
End Sub
Public Sub Late()
  Dim o As Object: Set o = G
  With New Collection
    .Add o: Set o = Nothing
    .Item(1).Take Drop()
    .Remove 1
  End With
End Sub
