import os
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware

from .schemas import (
    MemoryCreate,
    MemoryOut,
    ProjectCreate,
    ProjectOut,
    SearchRequest,
    SyncPushRequest,
    SyncPushResponse,
)

app = FastAPI(
    title="ContextBridge API",
    version="0.1.0",
    description="Optional cloud synchronization backend for ContextBridge.",
)

ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
)

# Development in-memory store replaced by PostgreSQL/SQLAlchemy repositories in deployment.
_PROJECTS: dict[str, ProjectOut] = {}
_MEMORIES: dict[str, MemoryOut] = {}
_SYNC_LOG: list[dict[str, Any]] = []


@app.middleware("http")
async def attach_request_id(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    return response


def get_current_user(authorization: str | None = Header(default=None)) -> str:
    """
    Validates bearer auth header. Replace with Supabase/OIDC JWT verification in production.
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization Bearer token.",
        )
    token = authorization.removeprefix("Bearer ").strip()
    if len(token) < 8:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid bearer token.",
        )
    # Deterministic user identifier derived without logging raw token
    return f"usr_{uuid.uuid5(uuid.NAMESPACE_OID, token).hex[:12]}"


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "contextbridge-api"}


@app.get("/ready")
def ready() -> dict[str, Any]:
    return {
        "status": "ready",
        "database_configured": bool(os.getenv("DATABASE_URL")),
        "redis_configured": bool(os.getenv("REDIS_URL")),
    }


@app.get("/api/v1/auth/me")
def auth_me(user_id: str = Depends(get_current_user)) -> dict[str, str]:
    return {"user_id": user_id}


@app.get("/api/v1/projects", response_model=list[ProjectOut])
def list_projects(user_id: str = Depends(get_current_user)) -> list[ProjectOut]:
    return [p for p in _PROJECTS.values() if p.owner_id == user_id]


@app.post("/api/v1/projects", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(
    body: ProjectCreate, user_id: str = Depends(get_current_user)
) -> ProjectOut:
    now = datetime.now(timezone.utc)
    project_id = body.id or f"proj_{uuid.uuid4().hex[:12]}"
    existing = _PROJECTS.get(project_id)
    if existing and existing.owner_id != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
    record = ProjectOut(
        id=project_id,
        owner_id=user_id,
        name=body.name,
        description=body.description,
        tags=body.tags,
        version=(existing.version + 1) if existing else 1,
        created_at=existing.created_at if existing else now,
        updated_at=now,
    )
    _PROJECTS[project_id] = record
    return record


@app.delete("/api/v1/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: str, user_id: str = Depends(get_current_user)) -> None:
    existing = _PROJECTS.get(project_id)
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    if existing.owner_id != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
    del _PROJECTS[project_id]


@app.get("/api/v1/memory", response_model=list[MemoryOut])
def list_memory(
    project_id: str | None = None, user_id: str = Depends(get_current_user)
) -> list[MemoryOut]:
    return [
        m
        for m in _MEMORIES.values()
        if m.owner_id == user_id and (project_id is None or m.project_id == project_id)
    ]


@app.post("/api/v1/memory", response_model=MemoryOut, status_code=status.HTTP_201_CREATED)
def upsert_memory(body: MemoryCreate, user_id: str = Depends(get_current_user)) -> MemoryOut:
    mem_id = body.id or f"mem_{uuid.uuid4().hex[:12]}"
    existing = _MEMORIES.get(mem_id)
    if existing and existing.owner_id != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
    record = MemoryOut(
        id=mem_id,
        owner_id=user_id,
        project_id=body.project_id,
        category=body.category,
        content=body.content,
        status=body.status,
        pinned=body.pinned,
        version=(existing.version + 1) if existing else 1,
        updated_at=datetime.now(timezone.utc),
    )
    _MEMORIES[mem_id] = record
    return record


@app.post("/api/v1/search")
def search(body: SearchRequest, user_id: str = Depends(get_current_user)) -> dict[str, Any]:
    q = body.query.lower()
    hits = [
        m.model_dump(mode="json")
        for m in _MEMORIES.values()
        if m.owner_id == user_id
        and (body.project_id is None or m.project_id == body.project_id)
        and q in m.content.lower()
    ]
    return {"results": hits[: body.limit], "total": len(hits)}


@app.post("/api/v1/sync/push", response_model=SyncPushResponse)
def sync_push(body: SyncPushRequest, user_id: str = Depends(get_current_user)) -> SyncPushResponse:
    accepted = 0
    for op in body.operations:
        _SYNC_LOG.append(
            {
                "cursor": len(_SYNC_LOG) + 1,
                "owner_id": user_id,
                **op.model_dump(mode="json"),
            }
        )
        accepted += 1
    return SyncPushResponse(accepted=accepted, conflicts=[], cursor=len(_SYNC_LOG))


@app.get("/api/v1/sync/pull")
def sync_pull(cursor: int = 0, user_id: str = Depends(get_current_user)) -> dict[str, Any]:
    deltas = [
        entry
        for entry in _SYNC_LOG
        if entry["owner_id"] == user_id and entry["cursor"] > cursor
    ]
    return {"operations": deltas, "cursor": len(_SYNC_LOG)}


@app.get("/api/v1/sync/status")
def sync_status(user_id: str = Depends(get_current_user)) -> dict[str, Any]:
    user_ops = [e for e in _SYNC_LOG if e["owner_id"] == user_id]
    return {"cursor": len(_SYNC_LOG), "synced_operations": len(user_ops)}
