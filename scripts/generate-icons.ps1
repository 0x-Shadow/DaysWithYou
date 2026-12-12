# Generates the PWA icons (heart on wine gradient) — run once:
#   powershell -File scripts/generate-icons.ps1
Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = "Stop"
$outDir = Join-Path $PSScriptRoot "..\icons"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-HeartIcon {
    param([int]$Size, [double]$Scale, [string]$Path)

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    # background: diagonal wine gradient
    $rect = New-Object System.Drawing.Rectangle(0, 0, $Size, $Size)
    $c1 = [System.Drawing.Color]::FromArgb(255, 142, 36, 54)   # #8e2436
    $c2 = [System.Drawing.Color]::FromArgb(255, 60, 11, 24)    # #3c0b18
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $c1, $c2, 45)
    $g.FillRectangle($brush, $rect)

    # heart = union of two circles (lobes) + triangle (point)
    # base geometry designed on a 512 canvas:
    $k = ($Size / 512.0) * $Scale
    $cx = $Size / 2.0
    $cy = $Size / 2.0
    function S([double]$v) { return $v * $k }
    function X([double]$v) { return $cx + (S($v - 256)) }
    function Y([double]$v) { return $cy + (S($v - 265)) }

    $r  = S(100)
    $heartBrush = New-Object System.Drawing.SolidBrush(
        [System.Drawing.Color]::FromArgb(255, 247, 218, 221))  # #f7dadd blush

    # PowerShell quirk: "Func(a) - $b" parses as a command call and the trailing
    # "- $b" becomes extra arguments the function silently ignores —
    # so precompute every coordinate into a variable first.
    $lobeLX = X(186)
    $lobeRX = X(326)
    $lobeY  = Y(200)
    $dotX   = X(340)
    $dotY   = Y(140)

    # left lobe, right lobe, point — filled separately so overlaps
    # stay solid (a shared GraphicsPath would use the even-odd rule and punch holes)
    $g.FillEllipse($heartBrush, ($lobeLX - $r), ($lobeY - $r), (2 * $r), (2 * $r))
    $g.FillEllipse($heartBrush, ($lobeRX - $r), ($lobeY - $r), (2 * $r), (2 * $r))
    $points = @(
        (New-Object System.Drawing.PointF([float](X(98)),  [float](Y(250)))),
        (New-Object System.Drawing.PointF([float](X(414)), [float](Y(250)))),
        (New-Object System.Drawing.PointF([float](X(256)), [float](Y(430))))
    )
    $g.FillPolygon($heartBrush, $points)

    # small gold accent dot
    $gold = New-Object System.Drawing.SolidBrush(
        [System.Drawing.Color]::FromArgb(220, 201, 162, 75))   # #c9a24b
    $dotR = S(26)
    $g.FillEllipse($gold, ($dotX - $dotR), ($dotY - $dotR), (2 * $dotR), (2 * $dotR))

    $g.Dispose()
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "wrote $Path ($Size px)"
}

New-HeartIcon -Size 192 -Scale 1.0  -Path (Join-Path $outDir "icon-192.png")
New-HeartIcon -Size 512 -Scale 1.0  -Path (Join-Path $outDir "icon-512.png")
New-HeartIcon -Size 512 -Scale 0.74 -Path (Join-Path $outDir "icon-512-maskable.png")
New-HeartIcon -Size 180 -Scale 1.0  -Path (Join-Path $outDir "apple-touch-icon.png")
