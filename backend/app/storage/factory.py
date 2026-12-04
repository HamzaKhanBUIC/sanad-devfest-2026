from __future__ import annotations

from app.config import Settings
from app.storage.base import StorageRepository
from app.storage.firestore_repo import FirestoreRepository
from app.storage.local_sqlite import LocalSQLiteRepository


def create_storage_repository(settings: Settings) -> StorageRepository:
    if settings.storage_backend == "firestore":
        return FirestoreRepository(
            project_id=settings.google_cloud_project,
            gcs_bucket_name=settings.gcs_bucket_name,
        )
    return LocalSQLiteRepository(data_dir=settings.local_data_path)
