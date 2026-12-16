# Registro local opcional, sin credenciales ni acceso de escritura al portafolio.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$python = (Resolve-Path (Join-Path $root '.venv\Scripts\python.exe')).Path
$script = (Resolve-Path (Join-Path $root 'scripts\terminal.py')).Path
$name = 'OmniCapital Terminal - datos locales'
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {
    throw 'La tarea ya existe. No se ha reemplazado.'
}
$action = New-ScheduledTaskAction -Execute $python -WorkingDirectory $root -Argument ('"'+ $script +'" --macro --universe')
$trigger = New-ScheduledTaskTrigger -Daily -At '08:30'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 40)
Register-ScheduledTask -Action $action -Trigger $trigger -TaskName $name -Settings $settings -Description 'Actualiza la cache de investigacion local en modo lectura.'
