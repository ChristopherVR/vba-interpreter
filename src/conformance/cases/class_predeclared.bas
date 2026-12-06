' A class with VB_PredeclaredId = True has a default instance named after the class.
Option Explicit

Sub Main()
    CConfig.Setting = "global"
    Out CConfig.Setting, CConfig.Describe()
    Dim other As New CConfig
    other.Setting = "local"
    Out other.Setting, CConfig.Setting
    Dim made As CConfig
    Set made = CConfig.Create("factory")
    Out made.Setting, made Is CConfig
End Sub
