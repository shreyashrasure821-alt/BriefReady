from datetime import datetime, timedelta, timezone
import hashlib

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from app.db.models import RateLimitAttempt


def enforce_rate_limit(
    db: Session,
    request: Request,
    scope: str,
    limit: int,
    window_seconds: int = 60,
) -> None:
    source = request.client.host if request.client else "unknown"
    bucket = hashlib.sha256(f"{scope}:{source}".encode()).hexdigest()
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=window_seconds)
    recent_count = db.query(RateLimitAttempt).filter(
        RateLimitAttempt.bucket == bucket,
        RateLimitAttempt.created_at >= cutoff,
    ).count()
    if recent_count >= limit:
        raise HTTPException(status_code=429, detail="Too many requests. Please try again shortly.")
    db.add(RateLimitAttempt(bucket=bucket, created_at=now))
    db.commit()
