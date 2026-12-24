' The type a Variant counter takes from the start, end and step.
Sub T(n, a, b, c)
Dim v, r, k
On Error Resume Next
r = ""
For v = a To b Step c
r = r & TypeName(v) & " "
k = k + 1: If k > 1 Then Exit For
Next
Out n, r, Err.Number
End Sub
Sub T2(n, a, b)
Dim v, r, k
On Error Resume Next
r = ""
For v = a To b
r = r & TypeName(v) & " "
k = k + 1: If k > 1 Then Exit For
Next
Out n, r, Err.Number
End Sub
Sub Main()
T2 "II ", CInt(1), CInt(1)
T2 "IL ", CInt(1), CLng(1)
T2 "IB ", CInt(1), CByte(1)
T2 "IS ", CInt(1), CSng(1)
T2 "ID ", CInt(1), CDbl(1)
T2 "IC ", CInt(1), CCur(1)
T2 "IE ", CInt(1), CDec(1)
T2 "IT ", CInt(1), CDate(1)
T2 "IQ ", CInt(1), CLngLng(1)
T2 "IX ", CInt(1), "1"
T2 "IZ ", CInt(1), True
T2 "IN ", CInt(1), Empty
T2 "LI ", CLng(1), CInt(1)
T2 "LL ", CLng(1), CLng(1)
T2 "LB ", CLng(1), CByte(1)
T2 "LS ", CLng(1), CSng(1)
T2 "LD ", CLng(1), CDbl(1)
T2 "LC ", CLng(1), CCur(1)
T2 "LE ", CLng(1), CDec(1)
T2 "LT ", CLng(1), CDate(1)
T2 "LQ ", CLng(1), CLngLng(1)
T2 "LX ", CLng(1), "1"
T2 "LZ ", CLng(1), True
T2 "LN ", CLng(1), Empty
T2 "BI ", CByte(1), CInt(1)
T2 "BL ", CByte(1), CLng(1)
T2 "BB ", CByte(1), CByte(1)
T2 "BS ", CByte(1), CSng(1)
T2 "BD ", CByte(1), CDbl(1)
T2 "BC ", CByte(1), CCur(1)
T2 "BE ", CByte(1), CDec(1)
T2 "BT ", CByte(1), CDate(1)
T2 "BQ ", CByte(1), CLngLng(1)
T2 "BX ", CByte(1), "1"
T2 "BZ ", CByte(1), True
T2 "BN ", CByte(1), Empty
T2 "SI ", CSng(1), CInt(1)
T2 "SL ", CSng(1), CLng(1)
T2 "SB ", CSng(1), CByte(1)
T2 "SS ", CSng(1), CSng(1)
T2 "SD ", CSng(1), CDbl(1)
T2 "SC ", CSng(1), CCur(1)
T2 "SE ", CSng(1), CDec(1)
T2 "ST ", CSng(1), CDate(1)
T2 "SQ ", CSng(1), CLngLng(1)
T2 "SX ", CSng(1), "1"
T2 "SZ ", CSng(1), True
T2 "SN ", CSng(1), Empty
T2 "DI ", CDbl(1), CInt(1)
T2 "DL ", CDbl(1), CLng(1)
T2 "DB ", CDbl(1), CByte(1)
T2 "DS ", CDbl(1), CSng(1)
T2 "DD ", CDbl(1), CDbl(1)
T2 "DC ", CDbl(1), CCur(1)
T2 "DE ", CDbl(1), CDec(1)
T2 "DT ", CDbl(1), CDate(1)
T2 "DQ ", CDbl(1), CLngLng(1)
T2 "DX ", CDbl(1), "1"
T2 "DZ ", CDbl(1), True
T2 "DN ", CDbl(1), Empty
T2 "CI ", CCur(1), CInt(1)
T2 "CL ", CCur(1), CLng(1)
T2 "CB ", CCur(1), CByte(1)
T2 "CS ", CCur(1), CSng(1)
T2 "CD ", CCur(1), CDbl(1)
T2 "CC ", CCur(1), CCur(1)
T2 "CE ", CCur(1), CDec(1)
T2 "CT ", CCur(1), CDate(1)
T2 "CQ ", CCur(1), CLngLng(1)
T2 "CX ", CCur(1), "1"
T2 "CZ ", CCur(1), True
T2 "CN ", CCur(1), Empty
T2 "EI ", CDec(1), CInt(1)
T2 "EL ", CDec(1), CLng(1)
T2 "EB ", CDec(1), CByte(1)
T2 "ES ", CDec(1), CSng(1)
T2 "ED ", CDec(1), CDbl(1)
T2 "EC ", CDec(1), CCur(1)
T2 "EE ", CDec(1), CDec(1)
T2 "ET ", CDec(1), CDate(1)
T2 "EQ ", CDec(1), CLngLng(1)
T2 "EX ", CDec(1), "1"
T2 "EZ ", CDec(1), True
T2 "EN ", CDec(1), Empty
T2 "TI ", CDate(1), CInt(1)
T2 "TL ", CDate(1), CLng(1)
T2 "TB ", CDate(1), CByte(1)
T2 "TS ", CDate(1), CSng(1)
T2 "TD ", CDate(1), CDbl(1)
T2 "TC ", CDate(1), CCur(1)
T2 "TE ", CDate(1), CDec(1)
T2 "TT ", CDate(1), CDate(1)
T2 "TQ ", CDate(1), CLngLng(1)
T2 "TX ", CDate(1), "1"
T2 "TZ ", CDate(1), True
T2 "TN ", CDate(1), Empty
T2 "QI ", CLngLng(1), CInt(1)
T2 "QL ", CLngLng(1), CLng(1)
T2 "QB ", CLngLng(1), CByte(1)
T2 "QS ", CLngLng(1), CSng(1)
T2 "QD ", CLngLng(1), CDbl(1)
T2 "QC ", CLngLng(1), CCur(1)
T2 "QE ", CLngLng(1), CDec(1)
T2 "QT ", CLngLng(1), CDate(1)
T2 "QQ ", CLngLng(1), CLngLng(1)
T2 "QX ", CLngLng(1), "1"
T2 "QZ ", CLngLng(1), True
T2 "QN ", CLngLng(1), Empty
T2 "XI ", "1", CInt(1)
T2 "XL ", "1", CLng(1)
T2 "XB ", "1", CByte(1)
T2 "XS ", "1", CSng(1)
T2 "XD ", "1", CDbl(1)
T2 "XC ", "1", CCur(1)
T2 "XE ", "1", CDec(1)
T2 "XT ", "1", CDate(1)
T2 "XQ ", "1", CLngLng(1)
T2 "XX ", "1", "1"
T2 "XZ ", "1", True
T2 "XN ", "1", Empty
T2 "ZI ", True, CInt(1)
T2 "ZL ", True, CLng(1)
T2 "ZB ", True, CByte(1)
T2 "ZS ", True, CSng(1)
T2 "ZD ", True, CDbl(1)
T2 "ZC ", True, CCur(1)
T2 "ZE ", True, CDec(1)
T2 "ZT ", True, CDate(1)
T2 "ZQ ", True, CLngLng(1)
T2 "ZX ", True, "1"
T2 "ZZ ", True, True
T2 "ZN ", True, Empty
T2 "NI ", Empty, CInt(1)
T2 "NL ", Empty, CLng(1)
T2 "NB ", Empty, CByte(1)
T2 "NS ", Empty, CSng(1)
T2 "ND ", Empty, CDbl(1)
T2 "NC ", Empty, CCur(1)
T2 "NE ", Empty, CDec(1)
T2 "NT ", Empty, CDate(1)
T2 "NQ ", Empty, CLngLng(1)
T2 "NX ", Empty, "1"
T2 "NZ ", Empty, True
T2 "NN ", Empty, Empty
T "II/I ", CInt(1), CInt(1), CInt(1)
T "II/L ", CInt(1), CInt(1), CLng(1)
T "II/B ", CInt(1), CInt(1), CByte(1)
T "II/S ", CInt(1), CInt(1), CSng(1)
T "II/D ", CInt(1), CInt(1), CDbl(1)
T "II/C ", CInt(1), CInt(1), CCur(1)
T "II/E ", CInt(1), CInt(1), CDec(1)
T "II/T ", CInt(1), CInt(1), CDate(1)
T "II/Q ", CInt(1), CInt(1), CLngLng(1)
T "II/X ", CInt(1), CInt(1), "1"
T "II/Z ", CInt(1), CInt(1), True
T "II/N ", CInt(1), CInt(1), Empty
T "DD/I ", CDbl(1), CDbl(1), CInt(1)
T "DD/L ", CDbl(1), CDbl(1), CLng(1)
T "DD/B ", CDbl(1), CDbl(1), CByte(1)
T "DD/S ", CDbl(1), CDbl(1), CSng(1)
T "DD/D ", CDbl(1), CDbl(1), CDbl(1)
T "DD/C ", CDbl(1), CDbl(1), CCur(1)
T "DD/E ", CDbl(1), CDbl(1), CDec(1)
T "DD/T ", CDbl(1), CDbl(1), CDate(1)
T "DD/Q ", CDbl(1), CDbl(1), CLngLng(1)
T "DD/X ", CDbl(1), CDbl(1), "1"
T "DD/Z ", CDbl(1), CDbl(1), True
T "DD/N ", CDbl(1), CDbl(1), Empty
T "EE/I ", CDec(1), CDec(1), CInt(1)
T "EE/L ", CDec(1), CDec(1), CLng(1)
T "EE/B ", CDec(1), CDec(1), CByte(1)
T "EE/S ", CDec(1), CDec(1), CSng(1)
T "EE/D ", CDec(1), CDec(1), CDbl(1)
T "EE/C ", CDec(1), CDec(1), CCur(1)
T "EE/E ", CDec(1), CDec(1), CDec(1)
T "EE/T ", CDec(1), CDec(1), CDate(1)
T "EE/Q ", CDec(1), CDec(1), CLngLng(1)
T "EE/X ", CDec(1), CDec(1), "1"
T "EE/Z ", CDec(1), CDec(1), True
T "EE/N ", CDec(1), CDec(1), Empty
End Sub
