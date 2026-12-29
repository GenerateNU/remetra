"""Integration tests for user ingredient preferenced."""

from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import delete, func, select

from models.component import Component
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent
from models.user import User
from models.user_ingredient import UserIngredient
from services.user_ingredient_service import UserIngredientService


@pytest.fixture
def ingredients(db_session):
    """Three real ingredients to categorize."""
    rows = [
        Ingredient(slug="gluten", canonical_name="gluten"),
        Ingredient(slug="garlic", canonical_name="garlic"),
        Ingredient(slug="rice", canonical_name="rice"),
    ]
    db_session.add_all(rows)
    db_session.commit()
    for row in rows:
        db_session.refresh(row)
    return rows


def _put(test_client, avoid=(), suspect=(), safe=()):
    return test_client.put(
        "/users/me/ingredients",
        json={
            "avoid": [str(i) for i in avoid],
            "suspect": [str(i) for i in suspect],
            "safe": [str(i) for i in safe],
        },
    )


def _names(group):
    return [item["canonical_name"] for item in group]


class TestUserIngredientsRouter:
    """HTTP tests for the user ingredient preference endpoints."""

    def test_put_then_get_returns_same_lists(self, test_client, authenticated_user, ingredients):
        """Saved preferences come back grouped exactly as they were sent."""
        gluten, garlic, rice = ingredients
        put = _put(test_client, avoid=[gluten.id], suspect=[garlic.id], safe=[rice.id])
        assert put.status_code == 200, put.text

        body = test_client.get("/users/me/ingredients").json()

        assert _names(body["avoid"]) == ["gluten"]
        assert _names(body["suspect"]) == ["garlic"]
        assert _names(body["safe"]) == ["rice"]

    def test_get_with_nothing_saved_returns_empty_lists(self, test_client, authenticated_user):
        """All three keys are present even when the user hasn't saved anything."""
        body = test_client.get("/users/me/ingredients").json()

        assert body == {"avoid": [], "suspect": [], "safe": []}

    def test_second_put_replaces_first(self, test_client, authenticated_user, ingredients):
        """A second save replaces the first set rather than adding to it."""
        gluten, garlic, rice = ingredients
        _put(test_client, avoid=[gluten.id, garlic.id])
        _put(test_client, safe=[rice.id])

        body = test_client.get("/users/me/ingredients").json()

        assert body["avoid"] == []
        assert _names(body["safe"]) == ["rice"]

    def test_same_ingredient_in_two_lists_returns_422(self, test_client, authenticated_user, ingredients):
        """An ingredient can't be both avoided and safe."""
        gluten, _, _ = ingredients
        response = _put(test_client, avoid=[gluten.id], safe=[gluten.id])

        assert response.status_code == 422

    def test_duplicate_within_one_list_is_saved_once(self, test_client, authenticated_user, ingredients):
        """Repeating an ingredient in the same list is harmless and saved once."""
        gluten, _, _ = ingredients
        response = _put(test_client, avoid=[gluten.id, gluten.id])

        assert response.status_code == 200, response.text
        assert _names(response.json()["avoid"]) == ["gluten"]

    def test_unknown_ingredient_returns_404_and_writes_nothing(self, test_client, authenticated_user, ingredients):
        """An unknown ID is rejected and the user's existing preferences stay untouched."""
        gluten, _, _ = ingredients
        _put(test_client, avoid=[gluten.id])

        response = _put(test_client, safe=[uuid4()])

        assert response.status_code == 404
        body = test_client.get("/users/me/ingredients").json()
        assert _names(body["avoid"]) == ["gluten"]


class TestDiagnoses:
    """Diagnoses are saved through the existing profile update path."""

    def test_diagnoses_save_through_profile_update(self, test_client, authenticated_user):
        """Diagnoses are stored on the user through the existing PUT /auth/me."""
        response = test_client.put("/auth/me", json={"disease": ["celiac", "lupus"]})

        assert response.status_code == 200, response.text
        assert response.json()["disease"] == ["celiac", "lupus"]


class TestUserIngredientCascade:
    """Database-level behavior of the user_ingredients table."""

    def test_deleting_user_removes_their_preferences(self, test_client, db_session, authenticated_user, ingredients):
        """Removing a user also removes their UserIngredient rows."""
        gluten, _, _ = ingredients
        _put(test_client, avoid=[gluten.id])

        user = db_session.get(User, authenticated_user["username"])
        db_session.delete(user)
        db_session.commit()

        remaining = db_session.query(UserIngredient).filter(UserIngredient.username == authenticated_user["username"])
        assert remaining.all() == []


def _component(slug: str) -> Component:
    return Component(
        slug=slug,
        display_name=slug,
        category="fodmap",
        inclusion_confidence="high",
        prior_tier="high",
    )


def _link(db_session, ingredient: Ingredient, component: Component) -> None:
    db_session.add(
        IngredientComponent(
            ingredient_id=ingredient.id,
            component_id=component.id,
            concentration_level=3,
            confidence="high",
        )
    )


@pytest.fixture
def onboarding_taxonomy(db_session):
    """A few taxonomy rows the onboarding labels resolve through."""
    for model in (IngredientComponent, Ingredient, Component):
        db_session.execute(delete(model))
    lactose, gluten, meat = _component("lactose"), _component("gluten"), _component("mammalian_meat")
    milk = Ingredient(slug="milk", canonical_name="milk")
    bread = Ingredient(slug="wheat_bread", canonical_name="wheat bread")
    pork = Ingredient(slug="pork", canonical_name="pork")
    beef = Ingredient(slug="beef", canonical_name="beef")
    coffee = Ingredient(slug="coffee", canonical_name="coffee")
    db_session.add_all([lactose, gluten, meat, milk, bread, pork, beef, coffee])
    db_session.flush()
    _link(db_session, milk, lactose)
    _link(db_session, bread, gluten)
    _link(db_session, pork, meat)
    _link(db_session, beef, meat)
    db_session.flush()


def _put_labels(test_client, avoid=(), suspect=(), safe=()):
    return test_client.put(
        "/users/me/ingredients/labels",
        json={"avoid": list(avoid), "suspect": list(suspect), "safe": list(safe)},
    )


class TestOnboardingLabels:
    """Onboarding chips are stored as ingredient preferences."""

    def test_labels_resolve_to_ingredient_lists(self, test_client, authenticated_user, onboarding_taxonomy):
        """Dairy, gluten, and coffee labels come back as the ingredients in those groups."""
        response = _put_labels(test_client, avoid=["Dairy"], suspect=["Gluten"], safe=["Coffee"])

        assert response.status_code == 200, response.text
        body = test_client.get("/users/me/ingredients").json()
        assert _names(body["avoid"]) == ["milk"]
        assert _names(body["suspect"]) == ["wheat bread"]
        assert _names(body["safe"]) == ["coffee"]

    def test_empty_labels_clear_saved_preferences(self, test_client, authenticated_user, onboarding_taxonomy):
        """Skipping every food screen stores empty lists."""
        _put_labels(test_client, avoid=["Dairy"])

        response = _put_labels(test_client)

        assert response.status_code == 200, response.text
        assert response.json() == {"avoid": [], "suspect": [], "safe": []}

    def test_unknown_label_returns_422_and_writes_nothing(self, test_client, authenticated_user, onboarding_taxonomy):
        """An unknown chip is rejected and the previous save stays in place."""
        _put_labels(test_client, avoid=["Dairy"])

        response = _put_labels(test_client, avoid=["Not a food"])

        assert response.status_code == 422
        body = test_client.get("/users/me/ingredients").json()
        assert _names(body["avoid"]) == ["milk"]

    def test_avoid_wins_when_a_food_is_also_marked_safe(self, test_client, authenticated_user, onboarding_taxonomy):
        """Pork stays avoided when red meat, which also contains pork, is marked safe."""
        response = _put_labels(test_client, avoid=["Pork"], suspect=["Coffee"], safe=["Red meat", "Coffee"])

        assert response.status_code == 200, response.text
        body = response.json()
        assert _names(body["avoid"]) == ["pork"]
        assert _names(body["suspect"]) == ["coffee"]
        assert _names(body["safe"]) == ["beef"]

    def test_a_label_with_no_matching_ingredients_saves_the_rest(
        self, test_client, authenticated_user, onboarding_taxonomy
    ):
        """A known group that is absent from the taxonomy does not block the other groups."""
        response = _put_labels(test_client, avoid=["Mushrooms", "Dairy"])

        assert response.status_code == 200, response.text
        assert _names(response.json()["avoid"]) == ["milk"]


class TestGetOnboardingLabels:
    """Saved ingredients are read back as the onboarding chips they came from."""

    def test_saved_labels_come_back_in_their_lists(self, test_client, authenticated_user, onboarding_taxonomy):
        """Each list returns the chips that were saved to it."""
        _put_labels(test_client, avoid=["Dairy"], suspect=["Gluten"], safe=["Coffee"])

        response = test_client.get("/users/me/ingredients/labels")

        assert response.status_code == 200, response.text
        assert response.json() == {"avoid": ["Dairy"], "suspect": ["Gluten"], "safe": ["Coffee"]}

    def test_nothing_saved_returns_empty_lists(self, test_client, authenticated_user, onboarding_taxonomy):
        """All three keys are present when the user hasn't saved anything."""
        body = test_client.get("/users/me/ingredients/labels").json()

        assert body == {"avoid": [], "suspect": [], "safe": []}

    def test_a_group_partly_taken_by_avoid_still_shows_as_safe(
        self, test_client, authenticated_user, onboarding_taxonomy
    ):
        """Red meat stays a safe chip even though avoided pork took one of its ingredients."""
        _put_labels(test_client, avoid=["Pork"], safe=["Red meat"])

        body = test_client.get("/users/me/ingredients/labels").json()

        assert body["avoid"] == ["Pork"]
        assert body["safe"] == ["Red meat"]

    def test_a_partly_saved_group_is_not_listed(self, test_client, authenticated_user, onboarding_taxonomy, db_session):
        """A group only shows when every one of its ingredients is saved in that list."""
        beef = db_session.query(Ingredient).filter_by(slug="beef").one()
        _put(test_client, safe=[beef.id])

        body = test_client.get("/users/me/ingredients/labels").json()

        assert "Red meat" not in body["safe"]

    def test_saving_the_returned_labels_keeps_the_same_ingredients(
        self, test_client, authenticated_user, onboarding_taxonomy
    ):
        """Reading labels and saving them straight back changes nothing."""
        _put_labels(test_client, avoid=["Pork"], suspect=["Coffee"], safe=["Red meat", "Dairy"])
        before = test_client.get("/users/me/ingredients").json()

        labels = test_client.get("/users/me/ingredients/labels").json()
        _put_labels(test_client, **labels)

        assert test_client.get("/users/me/ingredients").json() == before


def _saved_component(db_session, slug: str) -> Component:
    return db_session.execute(select(Component).where(Component.slug == slug)).scalar_one()


def _added_later(db_session, slug: str, component: str | None = None) -> Ingredient:
    """An ingredient the taxonomy gained after the user saved (everything else in a test shares one now())."""
    later = db_session.execute(select(func.now())).scalar() + timedelta(days=1)
    ingredient = Ingredient(slug=slug, canonical_name=slug.replace("_", " "), created_at=later)
    db_session.add(ingredient)
    db_session.flush()
    if component:
        _link(db_session, ingredient, _saved_component(db_session, component))
        db_session.flush()
    return ingredient


def _sync_and_read(test_client, db_session):
    added = UserIngredientService().add_new_group_ingredients(db_session)
    body = test_client.get("/users/me/ingredients").json()
    return added, {key: _names(body[key]) for key in ("avoid", "suspect", "safe")}


class TestNewGroupIngredients:
    """Ingredients added to the taxonomy later join the food groups a user saved."""

    def test_a_new_food_in_an_avoided_group_is_avoided(
        self, test_client, db_session, authenticated_user, onboarding_taxonomy
    ):
        _put_labels(test_client, avoid=["Dairy"], suspect=["Gluten"], safe=["Coffee"])
        _added_later(db_session, "cream", component="lactose")
        _added_later(db_session, "rye_bread", component="gluten")

        added, lists = _sync_and_read(test_client, db_session)

        assert added == 2
        assert lists["avoid"] == ["cream", "milk"]
        assert lists["suspect"] == ["rye bread", "wheat bread"]
        assert lists["safe"] == ["coffee"]

    def test_avoid_wins_when_the_new_food_is_in_two_saved_groups(
        self, test_client, db_session, authenticated_user, onboarding_taxonomy
    ):
        """Ham is in Pork by slug and in Red meat by component."""
        _put_labels(test_client, avoid=["Pork"], safe=["Red meat"])
        _added_later(db_session, "ham", component="mammalian_meat")

        _, lists = _sync_and_read(test_client, db_session)

        assert "ham" in lists["avoid"]
        assert "ham" not in lists["safe"]

    def test_a_group_the_user_only_partly_saved_gets_nothing(
        self, test_client, db_session, authenticated_user, onboarding_taxonomy
    ):
        """Avoiding milk and not cheese, which already existed, isn't the whole Dairy group."""
        cheese = Ingredient(slug="cheese", canonical_name="cheese")
        db_session.add(cheese)
        db_session.flush()
        _link(db_session, cheese, _saved_component(db_session, "lactose"))
        milk = db_session.execute(select(Ingredient).where(Ingredient.slug == "milk")).scalar_one()
        _put(test_client, avoid=[milk.id])
        _added_later(db_session, "cream", component="lactose")

        added, lists = _sync_and_read(test_client, db_session)

        assert added == 0
        assert lists["avoid"] == ["milk"]

    def test_a_food_removed_in_a_later_save_stays_removed(
        self, test_client, db_session, authenticated_user, onboarding_taxonomy
    ):
        _put_labels(test_client, avoid=["Dairy"])
        cream = _added_later(db_session, "cream", component="lactose")
        UserIngredientService().add_new_group_ingredients(db_session)
        milk = db_session.execute(select(Ingredient).where(Ingredient.slug == "milk")).scalar_one()
        # The user takes cream back off. This save is newer than cream, so cream counts as existing.
        db_session.execute(delete(UserIngredient).where(UserIngredient.ingredient_id == cream.id))
        db_session.execute(
            UserIngredient.__table__.update()
            .where(UserIngredient.ingredient_id == milk.id)
            .values(created_at=cream.created_at + timedelta(hours=1))
        )

        added, lists = _sync_and_read(test_client, db_session)

        assert added == 0
        assert lists["avoid"] == ["milk"]

    def test_running_again_adds_nothing(self, test_client, db_session, authenticated_user, onboarding_taxonomy):
        _put_labels(test_client, avoid=["Dairy"])
        _added_later(db_session, "cream", component="lactose")

        first = UserIngredientService().add_new_group_ingredients(db_session)
        second, lists = _sync_and_read(test_client, db_session)

        assert (first, second) == (1, 0)
        assert lists["avoid"] == ["cream", "milk"]

    def test_a_user_with_nothing_saved_gets_nothing(
        self, test_client, db_session, authenticated_user, onboarding_taxonomy
    ):
        _added_later(db_session, "cream", component="lactose")

        added, lists = _sync_and_read(test_client, db_session)

        assert added == 0
        assert lists == {"avoid": [], "suspect": [], "safe": []}


class TestOnboardingDisease:
    """Finishing onboarding writes disease, including an empty list."""

    def test_new_user_disease_is_null_and_empty_list_is_stored(self, test_client, authenticated_user, db_session):
        """Null means onboarding has not been saved. [] means it was saved with nothing selected."""
        user = db_session.get(User, authenticated_user["username"])
        assert user.disease is None

        response = test_client.put("/auth/me", json={"disease": []})

        assert response.status_code == 200, response.text
        assert response.json()["disease"] == []
        db_session.expire_all()
        assert db_session.get(User, authenticated_user["username"]).disease == []
