param(
    [Parameter(Mandatory)]
    [string]$InstallerPath
)

$ErrorActionPreference = 'Stop'
$installerPath = (Get-Item -LiteralPath $InstallerPath).FullName
$installer = New-Object -ComObject WindowsInstaller.Installer
$database = $installer.GetType().InvokeMember('OpenDatabase', 'InvokeMethod', $null, $installer, @($installerPath, 0))

function Read-MsiColumn([string]$Query) {
    $view = $database.GetType().InvokeMember('OpenView', 'InvokeMethod', $null, $database, @($Query))
    try {
        $view.GetType().InvokeMember('Execute', 'InvokeMethod', $null, $view, $null) | Out-Null
        while ($row = $view.GetType().InvokeMember('Fetch', 'InvokeMethod', $null, $view, $null)) {
            $row.GetType().InvokeMember('StringData', 'GetProperty', $null, $row, @(1))
        }
    } finally {
        $view.GetType().InvokeMember('Close', 'InvokeMethod', $null, $view, $null) | Out-Null
    }
}

$filename = @(Read-MsiColumn 'SELECT FileName FROM File WHERE File = ''Path''')
$component = @(Read-MsiColumn 'SELECT Component_ FROM File WHERE File = ''Path''')
$required = @(Read-MsiColumn 'SELECT Component_ FROM FeatureComponents WHERE Feature_ = ''MainProgram''')
if ($filename.Count -ne 1 -or ($filename[0] -split '\|')[-1] -ine 'vps-monitor.exe' -or
    $component.Count -ne 1 -or $required -notcontains $component[0]) {
    throw 'The MSI MainProgram feature must install vps-monitor.exe.'
}
$guard = @(Read-MsiColumn 'SELECT Condition FROM InstallExecuteSequence WHERE Action = ''RequireMainProgram''')
if ($guard.Count -ne 1 -or $guard[0] -notmatch '&MainProgram') {
    throw 'The MSI must refuse installation without MainProgram.'
}

Write-Output 'PASS: MSI MainProgram includes the executable and its required-feature check.'
