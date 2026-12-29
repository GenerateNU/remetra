from uuid import UUID

from sqlalchemy.orm import Session

from models.user_ingredient import IngredientPreference
from repositories.taxonomy_repository import TaxonomyRepository
from repositories.user_ingredient_repository import UserIngredientRepository
from schemas.user import (
    IngredientSummary,
    UserIngredientLabelsResponse,
    UserIngredientLabelsUpdate,
    UserIngredientsResponse,
    UserIngredientsUpdate,
)
from services.onboarding_groups import ONBOARDING_GROUPS


class UnknownOnboardingLabel(Exception):
    """A food-group label from the client is not one onboarding collects."""

    def __init__(self, labels: list[str]):
        self.labels = labels
        super().__init__(f"Unknown food groups: {', '.join(labels)}")


class UserIngredientService:
    """Business logic for a user's ingredient preferences."""

    def __init__(self):
        self.repo = UserIngredientRepository()
        self.taxonomy = TaxonomyRepository()

    def get_ingredients(self, db: Session, username: str) -> UserIngredientsResponse:
        grouped = {preference: [] for preference in IngredientPreference}
        for preference, ingredient in self.repo.get_with_ingredients(db, username):
            grouped[preference].append(IngredientSummary.model_validate(ingredient))
        return UserIngredientsResponse(
            avoid=grouped[IngredientPreference.AVOID],
            suspect=grouped[IngredientPreference.SUSPECT],
            safe=grouped[IngredientPreference.SAFE],
        )

    def get_labels(self, db: Session, username: str) -> UserIngredientLabelsResponse:
        """Work out which onboarding labels the user's saved ingredients add up to.

        The inverse of replace_from_labels: a label is in a list when its whole group is saved
        there, allowing for ingredients a higher-priority list took (avoid, then suspect, then safe).
        Saving these labels again stores the same ingredients.
        """
        saved = {preference: set() for preference in IngredientPreference}
        for preference, ingredient in self.repo.get_with_ingredients(db, username):
            saved[preference].add(ingredient.id)
        groups = {label: self._ids_for_labels(db, [label]) for label in ONBOARDING_GROUPS}
        return UserIngredientLabelsResponse(**_labels_for(groups, saved))

    def replace_ingredients(self, db: Session, username: str, data: UserIngredientsUpdate) -> UserIngredientsResponse:
        preferences = {}
        for ingredient_id in data.avoid:
            preferences[ingredient_id] = IngredientPreference.AVOID
        for ingredient_id in data.suspect:
            preferences[ingredient_id] = IngredientPreference.SUSPECT
        for ingredient_id in data.safe:
            preferences[ingredient_id] = IngredientPreference.SAFE

        missing = set(preferences) - self.repo.get_existing_ingredient_ids(db, set(preferences))
        if missing:
            raise ValueError(f"Unknown ingredient IDs {', '.join(str(i) for i in missing)}")

        self.repo.replace_for_user(db, username, preferences)
        return self.get_ingredients(db, username)

    def replace_from_labels(
        self, db: Session, username: str, data: UserIngredientLabelsUpdate
    ) -> UserIngredientsResponse:
        """Replace preferences from onboarding labels.

        A label in a higher-priority list wins when groups share an ingredient:
        avoid, then suspect, then safe. An empty payload clears every preference.
        """
        unknown = [
            label for label in dict.fromkeys([*data.avoid, *data.suspect, *data.safe]) if label not in ONBOARDING_GROUPS
        ]
        if unknown:
            raise UnknownOnboardingLabel(unknown)

        avoid_ids = self._ids_for_labels(db, data.avoid)
        suspect_ids = self._ids_for_labels(db, data.suspect) - avoid_ids
        safe_ids = self._ids_for_labels(db, data.safe) - avoid_ids - suspect_ids

        preferences: dict[UUID, IngredientPreference] = {}
        for ingredient_id in avoid_ids:
            preferences[ingredient_id] = IngredientPreference.AVOID
        for ingredient_id in suspect_ids:
            preferences[ingredient_id] = IngredientPreference.SUSPECT
        for ingredient_id in safe_ids:
            preferences[ingredient_id] = IngredientPreference.SAFE

        self.repo.replace_for_user(db, username, preferences)
        return self.get_ingredients(db, username)

    def add_new_group_ingredients(self, db: Session) -> int:
        """Give every user's saved food groups the ingredients the taxonomy gained since they saved.

        Preferences are stored as ingredients, so a food added to the taxonomy later (pine nuts under
        Tree nuts) is not avoided by someone who picked Tree nuts before it existed. For each user,
        this works out which groups their preferences covered when they last saved, using only the
        ingredients that existed then, and gives that group's newer ingredients the same preference
        (avoid, then suspect, then safe when groups overlap).

        A user who saves again afterwards without one of those ingredients keeps it out, because their
        save is newer than the ingredient. Safe to run any number of times. Returns the rows added.
        """
        added_at = self.taxonomy.ingredient_created_at(db)
        groups = {label: self._ids_for_labels(db, [label]) for label in ONBOARDING_GROUPS}
        rows: list[tuple[str, UUID, IngredientPreference]] = []
        for username, preferences in self.repo.get_all_preferences(db).items():
            saved_at = min(created_at for _, created_at in preferences.values())
            saved = {preference: set() for preference in IngredientPreference}
            for ingredient_id, (preference, _) in preferences.items():
                saved[preference].add(ingredient_id)
            existed = {label: {i for i in ids if added_at[i] <= saved_at} for label, ids in groups.items()}
            labels = _labels_for(existed, saved)

            new: dict[UUID, IngredientPreference] = {}
            for key, preference in (
                ("safe", IngredientPreference.SAFE),
                ("suspect", IngredientPreference.SUSPECT),
                ("avoid", IngredientPreference.AVOID),
            ):
                for label in labels[key]:
                    for ingredient_id in groups[label] - existed[label] - preferences.keys():
                        new[ingredient_id] = preference  # a higher-priority list, applied later, wins
            rows.extend((username, ingredient_id, preference) for ingredient_id, preference in new.items())

        self.repo.add_preferences(db, rows)
        return len(rows)

    def _ids_for_labels(self, db: Session, labels: list[str]) -> set[UUID]:
        components: set[str] = set()
        slugs: set[str] = set()
        for label in labels:
            group = ONBOARDING_GROUPS[label]
            components.update(group.components)
            slugs.update(group.slugs)
        if not components and not slugs:
            return set()
        return self.taxonomy.ingredient_ids_for(db, component_slugs=components, ingredient_slugs=slugs)


def _labels_for(groups: dict[str, set[UUID]], saved: dict[IngredientPreference, set[UUID]]) -> dict[str, list[str]]:
    """The onboarding labels that saved preferences add up to, given each label's ingredient ids.

    A label is in a list when its whole group is saved there, allowing for ingredients a
    higher-priority list took (avoid, then suspect, then safe). A label with no ingredients is in none.
    """
    avoid = saved[IngredientPreference.AVOID]
    suspect = saved[IngredientPreference.SUSPECT]
    safe = saved[IngredientPreference.SAFE]
    labels: dict[str, list[str]] = {"avoid": [], "suspect": [], "safe": []}
    for label, ids in groups.items():
        if not ids:
            continue
        if ids <= avoid:
            labels["avoid"].append(label)
        if ids & suspect and ids <= avoid | suspect:
            labels["suspect"].append(label)
        if ids & safe and ids <= avoid | suspect | safe:
            labels["safe"].append(label)
    return labels
