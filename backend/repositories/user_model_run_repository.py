from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from models.user_model_run import UserModelRun


class UserModelRunRepository:
    """Access to when the nightly model last ran for each user."""

    def get(self, db: Session, username: str, for_update: bool = False) -> UserModelRun | None:
        """The user's run marker. `for_update` locks the row until the transaction ends and re-reads it, so two
        runs for the same user can't both apply the same night."""
        query = select(UserModelRun).where(UserModelRun.username == username)
        if for_update:
            query = query.with_for_update().execution_options(populate_existing=True)
        return db.execute(query).scalar_one_or_none()

    def create(self, db: Session, username: str, last_update: datetime) -> UserModelRun:
        try:
            run = UserModelRun(username=username, last_update=last_update)
            db.add(run)
            db.commit()
            return run
        except Exception:
            db.rollback()
            raise

    def set_last_update(self, db: Session, run: UserModelRun, last_update: datetime, commit: bool = True) -> None:
        try:
            run.last_update = last_update
            if commit:
                db.commit()
        except Exception:
            db.rollback()
            raise
