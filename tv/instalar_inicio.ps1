# Pone el control de Carril TV en el inicio de Windows (arranca oculto al iniciar sesion).
# Para sacarlo: borrar "Carril TV" de la carpeta shell:startup.
$tv = Split-Path -Parent $MyInvocation.MyCommand.Path
$inicio = [Environment]::GetFolderPath('Startup')
$lnk = Join-Path $inicio 'Carril TV.lnk'
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut($lnk)
$s.TargetPath = "$env:WINDIR\System32\wscript.exe"
$s.Arguments = '"' + (Join-Path $tv 'arrancar_oculto.vbs') + '"'
$s.WorkingDirectory = $tv
$s.Description = 'Control de la tele del mostrador (Carril TV)'
$s.Save()
Write-Host "Inicio de Windows: $inicio"
Get-ChildItem $inicio | Format-Table Name, LastWriteTime -AutoSize
