# Opens the .pptx in Microsoft PowerPoint, exports the PDF and prints the slide count.
param([Parameter(Mandatory = $true)][string]$Pptx, [Parameter(Mandatory = $true)][string]$Pdf)
$ErrorActionPreference = "Stop"
$app = New-Object -ComObject PowerPoint.Application
try {
    # Open(FileName, ReadOnly = msoTrue, Untitled = msoFalse, WithWindow = msoFalse)
    $p = $app.Presentations.Open((Resolve-Path $Pptx).Path, -1, 0, 0)
    $p.SaveAs($Pdf, 32)   # 32 = ppSaveAsPDF
    $n = $p.Slides.Count
    $p.Close()
    Write-Output "pdf: $Pdf ($n slides)"
}
finally {
    $app.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null
}
