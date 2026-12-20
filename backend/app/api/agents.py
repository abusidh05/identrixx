"""Module 1 endpoints – agents and tasks."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin
from app.models import AccessRequest, Resource
from app.schemas.models import (
    AccessRequestOut,
    AgentCreate,
    AgentOut,
    AgentStatusUpdate,
    ResourceOut,
    TaskCreate,
    TaskOut,
    TaskStatusUpdate,
)
from app.services import agent_service

router = APIRouter(tags=["Agent identity management"])


@router.get("/agents", response_model=list[AgentOut])
def list_agents(db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return agent_service.list_agents(db)


@router.post("/agents", response_model=AgentOut, status_code=status.HTTP_201_CREATED)
def register_agent(body: AgentCreate, db: Session = Depends(get_db), admin: str = Depends(require_admin)):
    return agent_service.register_agent(db, body.model_dump(), actor=admin)


@router.get("/agents/{agent_id}", response_model=AgentOut)
def get_agent(agent_id: str, db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return agent_service.get_agent(db, agent_id)


@router.get("/agents/{agent_id}/requests", response_model=list[AccessRequestOut])
def agent_requests(agent_id: str, limit: int = 20, db: Session = Depends(get_db), _: str = Depends(require_admin)):
    agent = agent_service.get_agent(db, agent_id)
    stmt = (
        select(AccessRequest)
        .where(AccessRequest.agent_id == agent.id)
        .order_by(AccessRequest.created_at.desc())
        .limit(min(max(limit, 1), 100))
    )
    return list(db.execute(stmt).scalars())


@router.patch("/agents/{agent_id}/status", response_model=AgentOut)
def update_status(agent_id: str, body: AgentStatusUpdate, db: Session = Depends(get_db), admin: str = Depends(require_admin)):
    return agent_service.set_agent_status(db, agent_id, body.status, body.reason, actor=admin)


@router.get("/tasks", response_model=list[TaskOut], tags=["Tasks"])
def list_tasks(agent_id: str | None = None, db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return agent_service.list_tasks(db, agent_id)


@router.post("/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED, tags=["Tasks"])
def create_task(body: TaskCreate, db: Session = Depends(get_db), admin: str = Depends(require_admin)):
    return agent_service.create_task(db, body.model_dump(), actor=admin)


@router.patch("/tasks/{task_id}/status", response_model=TaskOut, tags=["Tasks"])
def update_task_status(task_id: str, body: TaskStatusUpdate, db: Session = Depends(get_db), admin: str = Depends(require_admin)):
    return agent_service.set_task_status(db, task_id, body.status, actor=admin)


@router.get("/resources", response_model=list[ResourceOut], tags=["Resources"])
def list_resources(db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return list(db.execute(select(Resource).order_by(Resource.name)).scalars())
