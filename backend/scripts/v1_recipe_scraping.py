"""
Filter food.com recipes from Kaggle dataset to only include recipes that are anti-inflammatory. Also only get top 100.
"""

import re

import pandas as pd


def parse_iso_duration(value):
    """Parse ISO 8601 duration (e.g. 'PT1H30M') to total minutes."""
    if not isinstance(value, str):
        return None
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?", value)
    if not m:
        return None
    hours = int(m.group(1) or 0)
    mins = int(m.group(2) or 0)
    total = hours * 60 + mins
    return total if total > 0 else None

TARGET_COUNT = 100
MIN_GOOD_INGREDIENTS = 3
MIN_AVG_RATING = 4.8 
MIN_NUM_RATINGS = 100
EXCLUDE_TAGS = {"candy", "cocktails"}
OUTPUT_FILE = "backend/data/raw/foodrecipes/v1_recipe_scraping_output.csv"

GOOD = [
    "salmon", "sardine", "mackerel", "trout", "tuna", "anchov",
    "olive oil", "avocado", "walnut", "almond", "flax", "chia",
    "spinach", "kale", "swiss chard", "arugula", "collard",
    "broccoli", "brussels sprout", "cabbage", "cauliflower",
    "tomato", "bell pepper", "sweet potato", "carrot", "beet",
    "lentil", "chickpea", "garbanzo", "black bean", "kidney bean",
    "white bean", "cannellini", "quinoa", "oat", "brown rice", "barley",
    "blueberr", "strawberr", "raspberr", "blackberr", "cherr",
    "turmeric", "ginger", "garlic", "cinnamon", "green tea", "mushroom",
]
 
BAD = [
    "bacon", "sausage", "ham", "pepperoni", "salami", "hot dog",
    "bologna", "chorizo", "spam", "corn syrup", "margarine",
    "shortening", "white bread", "cake mix", "frosting", "marshmallow",
    "processed cheese", "velveeta",
]
 
BAD_STEP_PHRASES = ["deep fry", "deep-fry", "deep fat", "deep-fat"]

MEAL_TYPE_MAP = {
    "breakfast": "breakfast",
    "brunch": "breakfast",
    "lunch/snacks": "lunch",
    "lunch": "lunch",
    "snack": "snack",
    "dessert": "snack",
    "cheesecake": "snack",
    "quick breads": "breakfast",
}

# so that oat and oatmeal is included but not goat
GOOD_PATTERNS = [re.compile(r"\b" + re.escape(g)) for g in GOOD]
BAD_PATTERN = re.compile(
    r"\b(" + "|".join(re.escape(b) for b in BAD) + r")(s|es)?\b"
)

def parse_r_vector(value, keep_na=False):
    """
    This dataset stores lists in R format, e.g. c("kale", NA, "garlic").
    keep_na=True preserves NA as empty strings so positional alignment is maintained.
    """
    if not isinstance(value, str):
        return []
    inner = value.strip()
    if inner.startswith("c(") and inner.endswith(")"):
        inner = inner[2:-1]
    items = []
    for token in re.split(r",\s*(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)", inner):
        token = token.strip()
        if not token:
            continue
        m = re.match(r'^"((?:[^"\\]|\\.)*)"$', token)
        if m:
            items.append(m.group(1).replace('\\"', '"'))
        elif token == "NA":
            items.append("" if keep_na else None)
        else:
            items.append(token)
    if not keep_na:
        items = [i for i in items if i is not None]
    return items

def count_good(ingredients):
    """Counts number of good ingredients in recipe"""
    text = " | ".join(ingredients).lower()
    return sum(1 for p in GOOD_PATTERNS if p.search(text))
 
 
def has_bad(ingredients):
    """Checks if recipe contains any bad ingredients"""
    return bool(BAD_PATTERN.search(" | ".join(ingredients).lower()))
 
 
def has_bad_steps(steps):
    """Checks if recipe contains any bad steps"""
    text = " ".join(steps).lower()
    return any(p in text for p in BAD_STEP_PHRASES)
 
 
def is_excluded_category(category, keywords):
    """Checks if recipe belongs to an excluded category or contains excluded keywords"""
    cat = str(category).lower()
    if any(w in cat for w in EXCLUDE_TAGS):
        return True
    return bool(EXCLUDE_TAGS & set(keywords))
 
 
def make_url(row):
    """Generates the URL for a given recipe row"""
    snake = re.sub(r"[^a-z0-9]+", "-", str(row["Name"]).lower().replace("'", "")).strip("-")
    return f"https://www.food.com/recipe/{snake}-{row['RecipeId']}"

def _map_meal_type(category):
    if not isinstance(category, str):
        return "dinner"
    return MEAL_TYPE_MAP.get(category.strip().lower(), "dinner")


def _align_quantities(ingredients, quantities):
    """Return quantities list matching ingredient length. Drop all if lengths differ."""
    if len(ingredients) == len(quantities):
        return quantities
    return [""] * len(ingredients)


def main():
    cols = ["RecipeId", "Name", "RecipeCategory", "Keywords",
            "RecipeIngredientParts", "RecipeIngredientQuantities",
            "RecipeInstructions", "CookTime", "TotalTime", "RecipeServings",
            "AggregatedRating", "ReviewCount"]
    df = pd.read_csv("backend/data/raw/foodrecipes/recipes.csv", usecols=cols)

    df["ingredients"] = df["RecipeIngredientParts"].apply(parse_r_vector)
    df["quantities_raw"] = df["RecipeIngredientQuantities"].apply(lambda v: parse_r_vector(v, keep_na=True))
    df["steps"] = df["RecipeInstructions"].apply(lambda v: parse_r_vector(v, keep_na=False))
    df["keywords"] = df["Keywords"].apply(parse_r_vector)
    df["cook_minutes"] = df["CookTime"].apply(parse_iso_duration)
    df["total_minutes"] = df["TotalTime"].apply(parse_iso_duration)
    df["servings"] = pd.to_numeric(df["RecipeServings"], errors="coerce").astype("Int64")
    for c in ["AggregatedRating", "ReviewCount"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")

    df["good_count"] = df["ingredients"].apply(count_good)
    good_recipes = (
        (df["good_count"] >= MIN_GOOD_INGREDIENTS)
        & ~df["ingredients"].apply(has_bad)
        & ~df["steps"].apply(has_bad_steps)
        & ~df.apply(lambda r: is_excluded_category(r["RecipeCategory"], r["keywords"]), axis=1)
    )

    good_recipes &= (df["AggregatedRating"] >= MIN_AVG_RATING) & (df["ReviewCount"] >= MIN_NUM_RATINGS)

    result = df[good_recipes].sort_values(
        ["good_count", "AggregatedRating", "ReviewCount"], ascending=False
    ).head(TARGET_COUNT).copy()

    result["quantities"] = result.apply(
        lambda r: _align_quantities(r["ingredients"], r["quantities_raw"]), axis=1
    )

    result["name"] = result["Name"]
    result["url"] = result.apply(make_url, axis=1)
    result["meal_type"] = result["RecipeCategory"].apply(_map_meal_type)
    result["minutes"] = result["cook_minutes"].fillna(result["total_minutes"])
    result["ingredients"] = result["ingredients"].apply(", ".join)
    result["steps"] = result["steps"].apply(lambda s: "||".join(s))
    result["quantities"] = result["quantities"].apply(lambda q: ", ".join(q))
    out_cols = ["name", "url", "ingredients", "minutes", "servings",
                "quantities", "steps", "meal_type"]
    result[out_cols].to_csv(OUTPUT_FILE, index=False)
 
if __name__ == "__main__":
    main()