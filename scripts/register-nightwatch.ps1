param(
    [Parameter(Mandatory)]
    [datetime]$TestDate,
    [string]$TirionDirectory = "$env:LOCALAPPDATA\Programs\tirion"
)

$ErrorActionPreference = 'Stop'
if ((Get-TimeZone).Id -ne 'India Standard Time') {
    throw 'Set the Windows time zone to India Standard Time before registering these IST triggers.'
}
$agent = Join-Path (Split-Path -Parent $PSScriptRoot) 'agent'
$node = (Get-Command node.exe).Source
$tirion = Join-Path $TirionDirectory 'tirion.exe'
if (!(Test-Path -LiteralPath $tirion -PathType Leaf)) {
    throw 'Set -TirionDirectory to the installed Tirion CLI directory.'
}
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$testStart = $TestDate.Date.AddHours(14).AddMinutes(30)
$testReport = $TestDate.Date.AddHours(15)
if ($testStart -le (Get-Date)) {
    throw 'The requested 2:30 PM test start has already passed. Select a future test date.'
}
$midnight = (Get-Date).Date.AddDays(1)

function XmlText([string]$text) {
    [Security.SecurityElement]::Escape($text)
}
function Quote([string]$value) {
    "'" + $value.Replace("'", "''") + "'"
}
function Register-ShiftTask($name, $start, $mode, $action, $cadence = '', $duration = '', [switch]$Daily) {
    $startBoundary = $start.ToString('yyyy-MM-ddTHH:mm:ss')
    $repeat = if ($cadence) {
        "<Repetition><Interval>$cadence</Interval><Duration>$duration</Duration><StopAtDurationEnd>false</StopAtDurationEnd></Repetition>"
    } else { '' }
    $trigger = if ($Daily) {
        "<CalendarTrigger>$repeat<StartBoundary>$startBoundary</StartBoundary><Enabled>true</Enabled><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger>"
    } else {
        "<TimeTrigger>$repeat<StartBoundary>$startBoundary</StartBoundary><Enabled>true</Enabled></TimeTrigger>"
    }
    $launch = '& { $env:Path = ' + (Quote ($TirionDirectory + ';')) + ' + $env:Path; ' +
        '& ' + (Quote $node) + ' --env-file-if-exists=.env src/scheduled.ts ' + $mode + ' ' + $action +
        '; exit $LASTEXITCODE }'
    $arguments = XmlText ('-NoProfile -NonInteractive -Command "' + $launch + '"')
    $command = XmlText $powershell
    $directory = XmlText $agent
    $xml = @"
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>NightWatch read-only SonarQube triage and Discord report ($mode $action).</Description></RegistrationInfo>
  <Triggers>$trigger</Triggers>
  <Principals><Principal id="User"><UserId>$sid</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <WakeToRun>true</WakeToRun>
    <ExecutionTimeLimit>PT8M</ExecutionTimeLimit>
  </Settings>
  <Actions Context="User"><Exec><Command>$command</Command><Arguments>$arguments</Arguments><WorkingDirectory>$directory</WorkingDirectory></Exec></Actions>
</Task>
"@
    Register-ScheduledTask -TaskName $name -Xml $xml -Force | Out-Null
    Get-ScheduledTaskInfo -TaskName $name | Select-Object TaskName, NextRunTime
}

Register-ShiftTask 'NightWatch Test Collect' $testStart test collect PT10M PT30M
Register-ShiftTask 'NightWatch Test Discord Report' $testReport test report
Register-ShiftTask 'NightWatch Night Collect' $midnight night collect PT30M PT7H -Daily
Register-ShiftTask 'NightWatch Morning Discord Report' $midnight.AddHours(7) night report -Daily
