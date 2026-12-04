"""Database model for a user's learned state per component: its family confidences and exposure count."""

import uuid
from typing import NamedTuple

from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from database import Base
from models.symptom_family import SymptomFamily


class FamilyColumns(NamedTuple):
    """The columns that hold one symptom family's values on a component row."""

    log_odds: str
    expected_reactions: str


# The only place a family's column names are spelled out. Adding a family: one entry here, plus its columns below.
FAMILY_COLUMNS: dict[SymptomFamily, FamilyColumns] = {
    SymptomFamily.GI: FamilyColumns("gi_log_odds", "gi_expected_reactions"),
    SymptomFamily.SKIN: FamilyColumns("skin_log_odds", "skin_expected_reactions"),
    SymptomFamily.HEAD: FamilyColumns("head_log_odds", "head_expected_reactions"),
}


class UserComponentConfidence(Base):
    """One row per user per component: the log-odds and expected reactions R for each family, and n_c.

    Per user, so this is not on the shared taxonomy `components` table. Read and write the family columns through
    FAMILY_COLUMNS (FamilyConfidenceRepository does), never by name.
    """

    __tablename__ = "user_component_confidences"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String, ForeignKey("users.username", ondelete="CASCADE"), nullable=False)
    component_id = Column(UUID(as_uuid=True), ForeignKey("components.id", ondelete="CASCADE"), nullable=False)
    gi_log_odds = Column(Float, nullable=False)
    skin_log_odds = Column(Float, nullable=False)
    head_log_odds = Column(Float, nullable=False)
    gi_expected_reactions = Column(Float, nullable=False, default=0.0, server_default="0")
    skin_expected_reactions = Column(Float, nullable=False, default=0.0, server_default="0")
    head_expected_reactions = Column(Float, nullable=False, default=0.0, server_default="0")
    # n_c: meals with e >= 0.34 of this component whose 48 h have passed
    exposure_count = Column(Integer, nullable=False, default=0, server_default="0")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    component = relationship("Component")

    __table_args__ = (
        UniqueConstraint("username", "component_id", name="uq_user_component_confidences_user_component"),
    )
