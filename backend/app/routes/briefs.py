from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.models import Brief, User
from app.db.session import get_db
from app.schemas.briefs import BriefCreate, BriefResponse, BriefUpdate

router = APIRouter(prefix="/briefs", tags=["Briefs"])


def owned_brief(db: Session, user_id: int, brief_id: int) -> Brief:
    brief = db.scalar(select(Brief).where(Brief.id == brief_id, Brief.owner_id == user_id))
    if brief is None:
        raise HTTPException(status_code=404, detail="Brief not found")
    return brief


@router.get("", response_model=list[BriefResponse])
def list_briefs(
    q: str = Query(default="", max_length=180),
    analyzed: bool | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Brief).where(Brief.owner_id == current_user.id)
    if q.strip():
        pattern = f"%{q.strip()}%"
        query = query.where(or_(Brief.title.ilike(pattern), Brief.request.ilike(pattern)))
    if analyzed is True:
        query = query.where(Brief.analysis.is_not(None))
    elif analyzed is False:
        query = query.where(Brief.analysis.is_(None))
    return db.scalars(query.order_by(Brief.updated_at.desc()).limit(limit)).all()


@router.post("", response_model=BriefResponse, status_code=status.HTTP_201_CREATED)
def create_brief(
    data: BriefCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    brief = Brief(owner_id=current_user.id, **data.model_dump())
    db.add(brief)
    db.commit()
    db.refresh(brief)
    return brief


@router.get("/{brief_id}", response_model=BriefResponse)
def get_brief(
    brief_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return owned_brief(db, current_user.id, brief_id)


@router.patch("/{brief_id}", response_model=BriefResponse)
def update_brief(
    brief_id: int,
    data: BriefUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    brief = owned_brief(db, current_user.id, brief_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(brief, field, value)
    brief.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(brief)
    return brief


@router.delete("/{brief_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brief(
    brief_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    brief = owned_brief(db, current_user.id, brief_id)
    db.delete(brief)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
