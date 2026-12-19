# Arranca el control como lo hace Windows al iniciar (oculto) y muestra si quedo andando.
$tv = Split-Path -Parent $MyInvocation.MyCommand.Path
Start-Process "$env:WINDIR\System32\wscript.exe" -ArgumentList ('"' + (Join-Path $tv 'arrancar_oculto.vbs') + '"')
Start-Sleep -Seconds 8
Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
  Where-Object { $_.CommandLine -like '*carril_tv.py*' } |
  Format-Table ProcessId, CommandLine -AutoSize -Wrap
Get-Content (Join-Path $tv 'carril_tv.log') -Tail 6
