# Deploys the three edge functions to your Supabase project and uploads their secrets.
# Functions are bundled on Supabase's side (--use-api), so Docker is not required.
# Run from the project folder:  powershell -ExecutionPolicy Bypass -File scripts\deploy-functions.ps1
# Needs: supabase/functions/.env filled in (copy .env.example). No key is typed here or printed.
param([string]$ProjectRef = '')
$ErrorActionPreference = 'Stop'
# Works when run as a file, and when pasted into a terminal opened in the project folder.
if ($PSScriptRoot) { Set-Location (Split-Path $PSScriptRoot -Parent) }
if (-not (Test-Path supabase\functions)) { throw 'Run this from the BuildScope project folder (G:\PROJECTS\BuildScope).' }

function Read-Env($path) { Get-Content $path | Where-Object { $_ -match '^\s*[A-Z_]+=' } | ForEach-Object { $k, $v = $_ -split '=', 2; @{ k = $k.Trim(); v = $v.Trim() } } }

if (-not $ProjectRef) {
  $line = Get-Content .env.local -ErrorAction SilentlyContinue | Where-Object { $_ -match '^VITE_SUPABASE_URL=' } | Select-Object -First 1
  if ($line -match 'https://([a-z0-9]{20})\.supabase\.co') { $ProjectRef = $Matches[1] }
}
if ($ProjectRef -notmatch '^[a-z0-9]{20}$') { throw 'Project reference not found. Pass -ProjectRef <20 characters> or set VITE_SUPABASE_URL in .env.local.' }

if (-not (Test-Path supabase\functions\.env)) { throw 'Create supabase\functions\.env first (copy supabase\functions\.env.example and fill it in).' }
$vars = Read-Env supabase\functions\.env
foreach ($need in 'ANTHROPIC_API_KEY', 'BRAVE_API_KEY', 'ALLOWED_ORIGINS') {
  if (-not ($vars | Where-Object { $_.k -eq $need -and $_.v })) { throw "$need is empty in supabase\functions\.env" }
}
if ($vars | Where-Object { $_.k -like 'SUPABASE_*' }) { throw 'Remove any SUPABASE_* names from supabase\functions\.env. Supabase supplies them.' }
$origins = ($vars | Where-Object { $_.k -eq 'ALLOWED_ORIGINS' }).v
if ($origins -match '\*' -or $origins -match '/(,|$)') { throw 'ALLOWED_ORIGINS must list exact addresses with no wildcard and no trailing slash.' }

Write-Output "Project: $ProjectRef"
Write-Output '1/4 Signing in (a browser window may open)...'
npx supabase login
Write-Output '2/4 Linking the project...'
npx supabase link --project-ref $ProjectRef
Write-Output '3/4 Uploading secrets (values are not shown)...'
npx supabase secrets set --env-file supabase\functions\.env --project-ref $ProjectRef
Write-Output '4/4 Deploying functions (bundled by Supabase, so Docker is not needed)...'
$failed = @()
foreach ($fn in 'search-prices', 'read-plan', 'process-avatar') {
  npx supabase functions deploy $fn --use-api --project-ref $ProjectRef
  if ($LASTEXITCODE -ne 0) { $failed += $fn }
}
if ($failed.Count) { throw "These functions were NOT deployed: $($failed -join ', '). Read the messages above, fix the cause, and run this script again." }
Write-Output 'Done. All functions deployed. Run: node scripts\check-functions.mjs'