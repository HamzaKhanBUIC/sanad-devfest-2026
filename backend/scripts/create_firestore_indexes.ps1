param(
    [Parameter(Mandatory = $true)][string]$ProjectId,
    [string]$DatabaseId = "(default)"
)

Write-Host "Creating Firestore composite vector index on rag_chunks (pack_id + 768-dim cosine embedding)..."
gcloud firestore indexes composite create `
    --project=$ProjectId `
    --database=$DatabaseId `
    --collection-group=rag_chunks `
    --query-scope=COLLECTION `
    '--field-config=field-path=pack_id,order=ASCENDING' `
    '--field-config=field-path=embedding,vector-config={\"dimension\":768,\"flat\":{}}'
