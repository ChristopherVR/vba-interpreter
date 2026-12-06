' Objects referring to each other: a department with employees in a Collection, shared references.
Option Explicit

Sub Main()
    Dim d As New CDept
    d.Title = "Sales"
    Dim e As CEmployee
    Set e = d.Hire("Ann", 5000)
    d.Hire "Bob", 4200
    d.Hire "Cy", 3900
    Out d.Title, d.Staff.Count, d.Payroll
    e.Salary = e.Salary + 500
    Out "raise seen through the department", d.Payroll
    Out e.Dept.Title, e.Dept Is d
    Dim x As CEmployee
    For Each x In d.Staff
        Out x.Name, x.Salary, x.Dept.Title
    Next
    Set e = Nothing
    Out "still in collection", d.Staff(1).Name
    Dim arr(2) As CEmployee, i As Long
    For i = 1 To 3
        Set arr(i - 1) = d.Staff(i)
    Next
    Set arr(0) = arr(2)
    Out arr(0).Name, arr(0) Is arr(2), arr(1).Name
End Sub
