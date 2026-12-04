param(
    [Parameter(Mandatory = $true)][string]$ProjectId,
    [string]$Region = "us-central1",
    [string]$ApiService = "sanad-api",
    [string]$WebService = "sanad-web"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Continue"
$RepoRoot = $PSScriptRoot

function Read-DotEnvMap {
    param([string]$EnvPath)
    $map = @{}
    if (-not (Test-Path $EnvPath)) {
        return $map
    }
    foreach ($line in Get-Content -Path $EnvPath -Encoding UTF8) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
        $idx = $trimmed.IndexOf("=")
        if ($idx -lt 1) { continue }
        $k = $trimmed.Substring(0, $idx).Trim()
        $v = $trimmed.Substring($idx + 1).Trim()
        if (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'"))) {
            if ($v.Length -ge 2) {
                $v = $v.Substring(1, $v.Length - 2)
            }
        }
        $map[$k] = $v
    }
    return $map
}

function Write-YamlEnvFile {
    param(
        [hashtable]$Vars,
        [string]$Path
    )
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($k in ($Vars.Keys | Sort-Object)) {
        $val = [string]$Vars[$k]
        $escaped = $val -replace "'", "''"
        $lines.Add("${k}: '${escaped}'")
    }
    [System.IO.File]::WriteAllLines($Path, $lines, [System.Text.UTF8Encoding]::new($false))
}

function Invoke-StepCommand {
    param(
        [string]$Description,
        [scriptblock]$Action
    )
    Write-Host $Description
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "Step failed (exit code $LASTEXITCODE): $Description"
    }
}

Write-Host "[1/11] Verifying active gcloud authentication and project billing..."
$activeAcct = (& gcloud auth list --filter="status:ACTIVE" --format="value(account)" 2>$null | Select-Object -First 1)
if (-not $activeAcct) {
    throw "No active gcloud account found. Run 'gcloud auth login' first."
}
Write-Host "  Active gcloud account: $activeAcct"

$billingInfo = (& gcloud billing projects describe $ProjectId --format="value(billingEnabled)" 2>&1)
if ($LASTEXITCODE -ne 0) {
    throw "Could not inspect billing for project '$ProjectId'. Output: $($billingInfo -join ' ')"
}
if (($billingInfo | Select-Object -First 1).ToString().Trim() -ne "True") {
    throw "Billing is not enabled on '$ProjectId' (billingEnabled='$($billingInfo -join ' ')'). Link your Buildathon billing account first."
}
Write-Host "  Billing verified enabled on $ProjectId."

& gcloud config set project $ProjectId 2>$null | Out-Null

Write-Host "[2/11] Enabling required Google Cloud APIs..."
$apis = @(
    "run.googleapis.com",
    "cloudbuild.googleapis.com",
    "artifactregistry.googleapis.com",
    "firestore.googleapis.com",
    "aiplatform.googleapis.com",
    "storage.googleapis.com",
    "secretmanager.googleapis.com"
)
Invoke-StepCommand -Description "  Enabling 7 GCP services on $ProjectId" -Action {
    & gcloud services enable @apis --project=$ProjectId
}

Write-Host "[3/11] Ensuring Artifact Registry repository 'sanad' ($Region) exists..."
& gcloud artifacts repositories describe sanad --project=$ProjectId --location=$Region *> $null
if ($LASTEXITCODE -ne 0) {
    Invoke-StepCommand -Description "  Creating Artifact Registry Docker repo 'sanad'" -Action {
        & gcloud artifacts repositories create sanad `
            --project=$ProjectId `
            --location=$Region `
            --repository-format=docker `
            --description="Sanad Cloud Run containers"
    }
} else {
    Write-Host "  Artifact Registry repo 'sanad' already exists."
}

Write-Host "[4/11] Ensuring Firestore Native (default) database and vector index..."
& gcloud firestore databases describe --project=$ProjectId --database="(default)" *> $null
if ($LASTEXITCODE -ne 0) {
    $dbOut = (& gcloud firestore databases create `
        --project=$ProjectId `
        --database="(default)" `
        --location=$Region `
        --type=firestore-native 2>&1)
    if ($LASTEXITCODE -ne 0 -and (($dbOut -join "`n") -notmatch "ALREADY_EXISTS|already exists")) {
        throw "Failed creating Firestore database: $($dbOut -join "`n")"
    }
} else {
    Write-Host "  Firestore (default) database already exists."
}

$idxOut = (& "$RepoRoot\backend\scripts\create_firestore_indexes.ps1" -ProjectId $ProjectId 2>&1)
if ($LASTEXITCODE -ne 0) {
    $idxMsg = $idxOut -join "`n"
    if ($idxMsg -match "ALREADY_EXISTS|already exists|index already") {
        Write-Host "  Firestore vector index already exists."
    } else {
        throw "Failed creating Firestore composite vector index: $idxMsg"
    }
} else {
    Write-Host "  Firestore composite vector index ready."
}

Write-Host "[5/11] Ensuring GCS media bucket gs://$ProjectId-sanad-media ($Region)..."
$bucketName = "$ProjectId-sanad-media"
$bucketUri = "gs://$bucketName"
& gcloud storage buckets describe $bucketUri --project=$ProjectId *> $null
if ($LASTEXITCODE -ne 0) {
    Invoke-StepCommand -Description "  Creating bucket $bucketUri" -Action {
        & gcloud storage buckets create $bucketUri `
            --project=$ProjectId `
            --location=$Region `
            --uniform-bucket-level-access
    }
} else {
    Write-Host "  Bucket $bucketUri already exists."
}

Write-Host "[6/11] Granting IAM roles to Compute Engine default service account..."
$projectNumber = (& gcloud projects describe $ProjectId --format="value(projectNumber)").ToString().Trim()
if (-not $projectNumber -or $LASTEXITCODE -ne 0) {
    throw "Failed to look up projectNumber for '$ProjectId'."
}
$computeSa = "$projectNumber-compute@developer.gserviceaccount.com"
foreach ($role in @(
    "roles/aiplatform.user",
    "roles/datastore.user",
    "roles/storage.objectAdmin",
    "roles/cloudbuild.builds.builder",
    "roles/artifactregistry.writer",
    "roles/logging.logWriter"
)) {
    Invoke-StepCommand -Description "  Binding $role to $computeSa" -Action {
        & gcloud projects add-iam-policy-binding $ProjectId `
            --member="serviceAccount:$computeSa" `
            --role="$role" `
            --quiet | Out-Null
    }
}

Write-Host "[7/11] Loading runtime secrets from backend/.env into secure temporary env file..."
$envMap = Read-DotEnvMap -EnvPath "$RepoRoot\backend\.env"
$apiEnvVars = @{
    STORAGE_BACKEND          = "firestore"
    GOOGLE_CLOUD_PROJECT     = $ProjectId
    GOOGLE_CLOUD_LOCATION    = $Region
    GCS_BUCKET_NAME          = $bucketName
    RAG_CONFIDENCE_THRESHOLD = ($envMap["RAG_CONFIDENCE_THRESHOLD"] | Where-Object { $_ })
    MAX_VERIFICATION_LOOPS   = ($envMap["MAX_VERIFICATION_LOOPS"] | Where-Object { $_ })
    CORS_ORIGINS             = "http://localhost:3000,http://127.0.0.1:3000"
}
if (-not $apiEnvVars["RAG_CONFIDENCE_THRESHOLD"]) { $apiEnvVars["RAG_CONFIDENCE_THRESHOLD"] = "0.72" }
if (-not $apiEnvVars["MAX_VERIFICATION_LOOPS"]) { $apiEnvVars["MAX_VERIFICATION_LOOPS"] = "2" }

foreach ($secretKey in @("SPEECHMATICS_API_KEY", "GEMINI_API_KEYS", "GEMINI_API_KEY", "FALLBACK_OPENAI_BASE_URL", "FALLBACK_OPENAI_API_KEY", "FALLBACK_OPENAI_MODEL")) {
    if ($envMap.ContainsKey($secretKey) -and $envMap[$secretKey]) {
        $apiEnvVars[$secretKey] = $envMap[$secretKey]
    }
}

$tmpEnvFile = Join-Path ([System.IO.Path]::GetTempPath()) ("sanad-env-" + [System.Guid]::NewGuid().ToString("N") + ".yaml")
$apiImage = "$Region-docker.pkg.dev/$ProjectId/sanad/${ApiService}:latest"
$webImage = "$Region-docker.pkg.dev/$ProjectId/sanad/${WebService}:latest"

try {
    Write-YamlEnvFile -Vars $apiEnvVars -Path $tmpEnvFile

    Write-Host "[8/11] Building & deploying $ApiService to Cloud Run ($Region)..."
    Invoke-StepCommand -Description "  Cloud Build: $apiImage" -Action {
        & gcloud builds submit "$RepoRoot" `
            --project=$ProjectId `
            --config="$RepoRoot\cloudbuild.backend.yaml" `
            --substitutions="_IMAGE=$apiImage"
    }
    Invoke-StepCommand -Description "  Cloud Run deploy: $ApiService" -Action {
        & gcloud run deploy $ApiService `
            --project=$ProjectId `
            --region=$Region `
            --image=$apiImage `
            --allow-unauthenticated `
            --timeout=3600 `
            --session-affinity `
            --memory=2Gi `
            --cpu=2 `
            --min-instances=0 `
            --max-instances=4 `
            --env-vars-file="$tmpEnvFile"
    }
    $apiUrl = (& gcloud run services describe $ApiService --project=$ProjectId --region=$Region --format="value(status.url)").ToString().Trim()
    if (-not $apiUrl) { throw "Failed to retrieve $ApiService URL." }
    Write-Host "  Backend API URL: $apiUrl"

    Write-Host "[9/11] Building & deploying $WebService to Cloud Run ($Region)..."
    Invoke-StepCommand -Description "  Cloud Build: $webImage" -Action {
        & gcloud builds submit "$RepoRoot" `
            --project=$ProjectId `
            --config="$RepoRoot\cloudbuild.web.yaml" `
            --substitutions="_IMAGE=$webImage,_API_URL=$apiUrl"
    }
    Invoke-StepCommand -Description "  Cloud Run deploy: $WebService" -Action {
        & gcloud run deploy $WebService `
            --project=$ProjectId `
            --region=$Region `
            --image=$webImage `
            --allow-unauthenticated `
            --memory=1Gi `
            --cpu=1 `
            --min-instances=0 `
            --max-instances=4 `
            --set-env-vars="NEXT_PUBLIC_API_URL=$apiUrl"
    }
    $webUrl = (& gcloud run services describe $WebService --project=$ProjectId --region=$Region --format="value(status.url)").ToString().Trim()
    if (-not $webUrl) { throw "Failed to retrieve $WebService URL." }
    Write-Host "  Frontend Web URL: $webUrl"

    Write-Host "[10/11] Updating $ApiService CORS_ORIGINS with live web URL..."
    $apiEnvVars["CORS_ORIGINS"] = "$webUrl,http://localhost:3000,http://127.0.0.1:3000"
    Write-YamlEnvFile -Vars $apiEnvVars -Path $tmpEnvFile
    Invoke-StepCommand -Description "  Cloud Run update CORS_ORIGINS on $ApiService" -Action {
        & gcloud run services update $ApiService `
            --project=$ProjectId `
            --region=$Region `
            --env-vars-file="$tmpEnvFile"
    }

    Write-Host "[11/11] Verifying live Cloud Run endpoints..."
    $readyz = Invoke-RestMethod -Uri "$apiUrl/readyz" -TimeoutSec 30
    $agentCard = Invoke-RestMethod -Uri "$apiUrl/.well-known/agent-card.json" -TimeoutSec 30
    Write-Host "  /readyz status: $($readyz.status) | storage: $($readyz.storage.backend) | active_tier: $($readyz.model_router.active_tier)"
    Write-Host "  /.well-known/agent-card.json: $($agentCard.name) ($($agentCard.skills.Count) skills)"
    Write-Host ""
    Write-Host "DEPLOYMENT COMPLETE:"
    Write-Host "  SANAD WEB URL : $webUrl"
    Write-Host "  SANAD API URL : $apiUrl"
}
finally {
    if (Test-Path $tmpEnvFile) {
        Remove-Item -Path $tmpEnvFile -Force -ErrorAction SilentlyContinue
    }
}
