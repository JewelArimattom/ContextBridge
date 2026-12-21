from datetime import datetime, timezone
from typing import Any, Literal
from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    id: str | None = None
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    tags: list[str] = Field(default_factory=list)


class ProjectOut(ProjectCreate):
    id: str
    owner_id: str
    version: int = 1
    created_at: datetime
    updated_at: datetime


class MemoryCreate(BaseModel):
    id: str | None = None
    project_id: str
    category: str
    content: str = Field(min_length=1)
    status: Literal["candidate", "active", "updated", "superseded", "archived", "deleted"] = "active"
    pinned: bool = False


class MemoryOut(MemoryCreate):
    id: str
    owner_id: str
    version: int = 1
    updated_at: datetime


class SyncOperationIn(BaseModel):
    id: str
    entity_type: str
    entity_id: str
    operation: Literal["upsert", "delete"]
    version: int = 1
    payload: dict[str, Any] | None = None
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class SyncPushRequest(BaseModel):
    cursor: int = 0
    operations: list[SyncOperationIn] = Field(default_factory=list)


class SyncPushResponse(BaseModel):
    accepted: int
    conflicts: list[dict[str, Any]] = Field(default_factory=list)
    cursor: int


class SearchRequest(BaseModel):
    query: str = Field(min_length=1)
    project_id: str | None = None
    limit: int = Field(default=20, ge=1, le=100)
