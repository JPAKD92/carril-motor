' Arranca el control de Carril TV sin ventana. Lo usa el inicio de Windows.
Set fso = CreateObject("Scripting.FileSystemObject")
carpeta = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = carpeta
sh.Run "python.exe """ & carpeta & "\carril_tv.py"" --sin-navegador --oculto", 0, False
