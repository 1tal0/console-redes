# Compila a documentação oficial no Windows (MiKTeX ou TeX Live) e copia o PDF final.
# Uso (PowerShell, na pasta docs\documentacao-oficial):  .\scripts\compilar.ps1 [-Limpar]
param([switch]$Limpar)
$ErrorActionPreference = 'Continue'
Set-Location (Join-Path $PSScriptRoot '..')
if ($Limpar -and (Test-Path build)) { Remove-Item -Recurse -Force build }

foreach ($ferramenta in 'latexmk', 'pdflatex', 'bibtex') {
    if (-not (Get-Command $ferramenta -ErrorAction SilentlyContinue)) {
        Write-Host "ERRO: '$ferramenta' não encontrado no PATH (instale MiKTeX ou TeX Live com abnTeX2)."; exit 1
    }
}

latexmk *> build-saida.txt
# O latexmk interrompe as repetições por causa do aviso conhecido da longtable; passagens explícitas resolvem citações.
pdflatex -interaction=nonstopmode -file-line-error -output-directory=build main.tex *>> build-saida.txt
Copy-Item referencias.bib build\ -Force
Push-Location build; bibtex main *>> ..\build-saida.txt; Pop-Location
pdflatex -interaction=nonstopmode -file-line-error -output-directory=build main.tex *>> build-saida.txt
pdflatex -interaction=nonstopmode -file-line-error -output-directory=build main.tex *>> build-saida.txt

if (-not (Test-Path build\main.pdf)) { Write-Host 'ERRO: build\main.pdf não foi gerado. Ver build-saida.txt e build\main.log.'; exit 1 }
$log = Get-Content build\main.log -Raw -Encoding UTF8
$erros = ($log -split "`n") | Where-Object { $_ -match '^\S+\.tex:\d+: ' -and $_ -notmatch 'ignored error: Infinite glue' }
if ($erros) { Write-Host 'ERROS DE COMPILAÇÃO:'; $erros | ForEach-Object { Write-Host $_ }; exit 1 }
$indef = ($log -split "`n") | Where-Object { $_ -match 'LaTeX Warning: (Reference|Citation) .* undefined' } | Sort-Object -Unique
if ($indef) { Write-Host "AVISO: $($indef.Count) referência(s) ou citação(ões) indefinida(s)"; $indef | Select-Object -First 20 }

Copy-Item build\main.pdf Console-N2-Documentacao-Oficial.pdf -Force
$m = [regex]::Matches(($log -replace "`r?`n", ''), '\((\d+) pages')
Write-Host "OK: Console-N2-Documentacao-Oficial.pdf ($($m[$m.Count - 1].Groups[1].Value) páginas)."
Remove-Item build-saida.txt -ErrorAction SilentlyContinue
