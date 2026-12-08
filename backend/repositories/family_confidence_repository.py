from collections import defaultdict
from collections.abc import Mapping
from dataclasses import dataclass
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, contains_eager

from analysis.model_constants import INITIAL_LOG_ODDS
from analysis.nightly_refresh import ConfidenceKey
from models.component import Component
from models.symptom_family import SymptomFamily
from models.user_background_total import UserBackgroundTotal
from models.user_component_confidence import FAMILY_COLUMNS, UserComponentConfidence


@dataclass(frozen=True)
class FamilyConfidence:
    """One component's confidence for one family, read from the component's row."""

    component_id: UUID
    component_slug: str
    family: SymptomFamily
    log_odds: float
    expected_reactions: float


@dataclass(frozen=True)
class ComponentConfidence:
    """One component's row: its confidence in every family, and its exposure count n_c."""

    component_id: UUID
    component_slug: str
    families: Mapping[SymptomFamily, FamilyConfidence]
    exposure_count: int
    display_name: str
    definition: str | None


class FamilyConfidenceRepository:
    """Access to a user's per-component confidences and per-family background totals.

    Confidences are stored one row per user and component, with a column per family (FAMILY_COLUMNS). This class
    is the only code that maps those rows to and from the (component, family) keys the rest of the model uses.
    """

    def get_all_components(self, db: Session) -> list[Component]:
        """Return every component in the taxonomy."""
        return list(db.execute(sa.select(Component)).scalars().all())

    def initialize_for_user(
        self, db: Session, username: str, starting_log_odds: dict[UUID, float] | None = None
    ) -> None:
        """Insert a confidence row for every component, and a background total for every family.

        `starting_log_odds` overrides the starting log-odds per component in every family (e.g. raised by onboarding
        conditions); components not in it start at INITIAL_LOG_ODDS. Expected reactions and n_c start at 0.

        Idempotent: rows that already exist are left alone, so calling this twice changes nothing.
        """
        starting_log_odds = starting_log_odds or {}
        try:
            component_ids = db.execute(sa.select(Component.id)).scalars().all()
            confidence_rows = [
                {
                    "username": username,
                    "component_id": component_id,
                    **{
                        columns.log_odds: starting_log_odds.get(component_id, INITIAL_LOG_ODDS)
                        for columns in FAMILY_COLUMNS.values()
                    },
                }
                for component_id in component_ids
            ]
            if confidence_rows:
                db.execute(insert(UserComponentConfidence).values(confidence_rows).on_conflict_do_nothing())
            background_rows = [{"username": username, "family": family.value} for family in FAMILY_COLUMNS]
            db.execute(insert(UserBackgroundTotal).values(background_rows).on_conflict_do_nothing())
            db.commit()
        except Exception:
            db.rollback()
            raise

    def has_confidences(self, db: Session, username: str) -> bool:
        """Return whether the user has any confidence rows yet."""
        query = sa.select(sa.exists().where(UserComponentConfidence.username == username))
        return db.execute(query).scalar()

    def get_component_confidences(
        self, db: Session, username: str, component_ids: list[UUID] | None = None
    ) -> list[ComponentConfidence]:
        """Return the user's rows, one per component, ordered by slug; optionally only the given components."""
        query = (
            sa.select(UserComponentConfidence)
            .join(UserComponentConfidence.component)
            .options(contains_eager(UserComponentConfidence.component))
            .where(UserComponentConfidence.username == username)
            .order_by(Component.slug)
        )
        if component_ids is not None:
            query = query.where(UserComponentConfidence.component_id.in_(component_ids))
        return [_to_component_confidence(row) for row in db.execute(query).scalars().all()]

    def get_all_confidences(self, db: Session, username: str) -> list[FamilyConfidence]:
        """Return every (component, family) confidence for the user, ordered by family then slug."""
        rows = self.get_component_confidences(db, username)
        return [row.families[family] for family in sorted(FAMILY_COLUMNS) for row in rows]

    def get_confidences(
        self,
        db: Session,
        username: str,
        family: SymptomFamily,
        component_ids: list[UUID] | None = None,
    ) -> list[FamilyConfidence]:
        """Return the user's confidences for one family, optionally limited to the given components."""
        return [row.families[family] for row in self.get_component_confidences(db, username, component_ids)]

    def get_background_total(self, db: Session, username: str, family: SymptomFamily) -> float:
        """Return the user's background total for a family, or 0.0 if they have no row for it."""
        query = sa.select(UserBackgroundTotal.background_total).where(
            UserBackgroundTotal.username == username,
            UserBackgroundTotal.family == family.value,
        )
        total = db.execute(query).scalar_one_or_none()
        return total if total is not None else 0.0

    def add_to_confidences(
        self,
        db: Session,
        username: str,
        log_odds: Mapping[ConfidenceKey, float] | None = None,
        expected_reactions: Mapping[ConfidenceKey, float] | None = None,
        exposure_counts: Mapping[UUID, int] | None = None,
        commit: bool = True,
    ) -> None:
        """Add to the stored log-odds and expected reactions per (component, family), and to n_c per component.

        One UPDATE per component row, all in one transaction. Components the user has no row for are skipped.
        """
        increments: dict[UUID, dict[str, float]] = defaultdict(dict)
        for (component_id, family), delta in (log_odds or {}).items():
            increments[component_id][FAMILY_COLUMNS[family].log_odds] = delta
        for (component_id, family), amount in (expected_reactions or {}).items():
            increments[component_id][FAMILY_COLUMNS[family].expected_reactions] = amount
        for component_id, count in (exposure_counts or {}).items():
            increments[component_id]["exposure_count"] = count

        try:
            for component_id, amounts in increments.items():
                db.execute(
                    sa.update(UserComponentConfidence)
                    .where(
                        UserComponentConfidence.username == username,
                        UserComponentConfidence.component_id == component_id,
                    )
                    .values(
                        {
                            column: getattr(UserComponentConfidence, column) + amount
                            for column, amount in amounts.items()
                        }
                    )
                )
            if commit:
                db.commit()
        except Exception:
            db.rollback()
            raise

    def add_background_total(
        self, db: Session, username: str, family: SymptomFamily, amount: float, commit: bool = True
    ) -> None:
        """Add an amount to the user's background total for a family."""
        try:
            db.execute(
                sa.update(UserBackgroundTotal)
                .where(
                    UserBackgroundTotal.username == username,
                    UserBackgroundTotal.family == family.value,
                )
                .values(background_total=UserBackgroundTotal.background_total + amount)
            )
            if commit:
                db.commit()
        except Exception:
            db.rollback()
            raise


def _to_component_confidence(row: UserComponentConfidence) -> ComponentConfidence:
    """Split a component row into its per-family confidences."""
    families = {
        family: FamilyConfidence(
            component_id=row.component_id,
            component_slug=row.component.slug,
            family=family,
            log_odds=getattr(row, columns.log_odds),
            expected_reactions=getattr(row, columns.expected_reactions),
        )
        for family, columns in FAMILY_COLUMNS.items()
    }
    return ComponentConfidence(
        component_id=row.component_id,
        component_slug=row.component.slug,
        families=families,
        exposure_count=row.exposure_count,
        display_name=row.component.display_name,
        definition=row.component.definition,
    )
