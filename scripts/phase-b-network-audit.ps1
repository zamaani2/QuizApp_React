param(
    [string]$PublicIpService = "https://api.ipify.org?format=json",
    [switch]$SkipPublicLookup
)

$ErrorActionPreference = "Stop"

function Test-IsPrivateOrSharedIPv4 {
    param([string]$Address)

    $parts = $Address.Split(".")
    if ($parts.Count -ne 4) {
        return $false
    }

    $a = [int]$parts[0]
    $b = [int]$parts[1]

    return (
        $a -eq 10 -or
        ($a -eq 172 -and $b -ge 16 -and $b -le 31) -or
        ($a -eq 192 -and $b -eq 168) -or
        ($a -eq 100 -and $b -ge 64 -and $b -le 127)
    )
}

$route = Get-NetRoute -AddressFamily IPv4 -DestinationPrefix "0.0.0.0/0" -ErrorAction SilentlyContinue |
    Sort-Object RouteMetric, InterfaceMetric |
    Select-Object -First 1

$addresses = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -ne "127.0.0.1" } |
    Select-Object InterfaceAlias, IPAddress, PrefixLength

$gateway = $route.NextHop
$gatewayAdminReachable = $false
$gatewayAdminStatus = $null

if ($gateway) {
    try {
        $gatewayResponse = Invoke-WebRequest -Uri "http://$gateway/" -TimeoutSec 5 -UseBasicParsing
        $gatewayAdminReachable = $true
        $gatewayAdminStatus = [int]$gatewayResponse.StatusCode
    } catch {
        $gatewayAdminReachable = $false
    }
}

$publicIp = $null
if (-not $SkipPublicLookup) {
    try {
        $publicIp = (Invoke-RestMethod -Uri $PublicIpService -TimeoutSec 15).ip
    } catch {
        $publicIp = "LOOKUP_FAILED"
    }
}

$localIp = @($addresses | Where-Object {
    $_.InterfaceAlias -eq $route.InterfaceAlias
} | Select-Object -First 1).IPAddress

if (-not $localIp -and $addresses) {
    $localIp = $addresses[0].IPAddress
}

[pscustomobject]@{
    AuditDateUtc = [DateTime]::UtcNow.ToString("o")
    DefaultRouteInterface = $route.InterfaceAlias
    DefaultGateway = $gateway
    GatewayAdminReachable = $gatewayAdminReachable
    GatewayAdminStatus = $gatewayAdminStatus
    LocalIPv4 = $localIp
    LocalAddressPrivateOrShared = $(if ($localIp) { Test-IsPrivateOrSharedIPv4 -Address $localIp } else { $null })
    PublicIPv4 = $publicIp
    PublicAddressPrivateOrShared = $(if ($publicIp -and $publicIp -ne "LOOKUP_FAILED") { Test-IsPrivateOrSharedIPv4 -Address $publicIp } else { $null })
    CGNATVerdict = "UNKNOWN - compare router WAN IPv4 and confirm with the ISP"
    Inbound80And443Verdict = "UNKNOWN - external test or router/ISP confirmation required"
    HostUptimeVerdict = "UNKNOWN - operator must confirm exam-day availability"
    HostnameOwnershipVerdict = "UNKNOWN - operator must verify DNS/domain ownership"
    ProviderSelectionVerdict = "NOT CONFIGURED"
}
