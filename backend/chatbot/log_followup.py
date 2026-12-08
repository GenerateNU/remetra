"""
The reply for a logging message that didn't produce a draft card.

The model writes its answer before the server decides whether a draft can be built, so it may say "logged it"
when nothing will be saved. When no draft card is built, the answer is replaced with a question asking for the
detail that's missing, so the reply never promises a log the user can't see.
"""

ASK_FOOD = "What did you eat or drink? Tell me and I'll draft the entry for you to save."
ASK_FEELING = "what it felt like (bloating, pain, cramping...)"
ASK_WHERE = "where you felt it"
ASK_INTENSITY = "how strong it was from 1 to 10"


def _valid_intensity(value) -> bool:
    return isinstance(value, int) and 1 <= value <= 10


def missing_details(fields: dict) -> list[str]:
    """What a symptom message left out, in the order to ask for it."""
    missing = []
    if not fields.get("feeling"):
        missing.append(ASK_FEELING)
    if not fields.get("where"):
        missing.append(ASK_WHERE)
    if not _valid_intensity(fields.get("intensity")):
        missing.append(ASK_INTENSITY)
    return missing


def followup_question(kind: str, fields: dict) -> str:
    """The question to send instead of the model's answer when a food or symptom draft couldn't be built."""
    if kind == "food":
        return ASK_FOOD

    missing = missing_details(fields) or [ASK_FEELING, ASK_WHERE, ASK_INTENSITY]
    if len(missing) == 1:
        asks = missing[0]
    else:
        asks = ", ".join(missing[:-1]) + " and " + missing[-1]
    return f"Almost there! Before I draft that symptom for you to save, tell me {asks}."
