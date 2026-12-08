from sqlalchemy.orm import Session

from models.nightly_run_log import NightlyRunLog


class NightlyRunLogRepository:
    """Writes the nightly run record."""

    def create(self, db: Session, **fields) -> NightlyRunLog:
        try:
            entry = NightlyRunLog(**fields)
            db.add(entry)
            db.commit()
            return entry
        except Exception:
            db.rollback()
            raise

    def list_for_user(self, db: Session, username: str) -> list[NightlyRunLog]:
        """The user's entries, oldest first."""
        return list(
            db.query(NightlyRunLog)
            .filter(NightlyRunLog.username == username)
            .order_by(NightlyRunLog.run_at.asc(), NightlyRunLog.created_at.asc())
            .all()
        )
