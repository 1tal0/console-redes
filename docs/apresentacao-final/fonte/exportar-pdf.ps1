# Exporta o .pptx para PDF com o próprio PowerPoint (Windows, Office instalado).
# Uso: powershell -ExecutionPolicy Bypass -File exportar-pdf.ps1
$base = Split-Path -Parent $PSScriptRoot
$pptx = Join-Path $base 'Console-N2-Apresentacao-Final.pptx'
$pdf  = Join-Path $base 'Console-N2-Apresentacao-Final.pdf'
$app = New-Object -ComObject PowerPoint.Application
try {
  $deck = $app.Presentations.Open($pptx, $true, $false, $false)  # somente leitura, sem janela
  $deck.SaveAs($pdf, 32)                                          # 32 = ppSaveAsPDF
  $deck.Close()
  Write-Output "PDF gerado: $pdf"
} finally {
  $app.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
