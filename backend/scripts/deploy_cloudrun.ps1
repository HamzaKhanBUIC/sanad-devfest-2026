param(
    [Parameter(Mandatory = $true)][string]$ProjectId,
    [string]$Region = "us-central1",
    [string]$ServiceName = "sanad-api"
)

Write-Host "Deploying $ServiceName to Cloud Run ($Region) with Firestore Vector & 60m WebSocket timeout..."
gcloud run deploy $ServiceName `
    --project=$ProjectId `
    --region=$Region `
    --source=. `
    --allow-unauthenticated `
    --timeout=3600 `
    --session-affinity `
    --set-env-vars="STORAGE_BACKEND=firestore,GOOGLE_CLOUD_PROJECT=$ProjectId,GOOGLE_CLOUD_LOCATION=$Region"
