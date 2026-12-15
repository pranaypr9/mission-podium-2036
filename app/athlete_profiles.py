import json
from datetime import date

SPORT_SCHEMAS = {
    "Football": {
        "primary_position": {"label": "Primary position", "type": "choice", "options": ["Goalkeeper (GK)", "Centre Back (CB)", "Left Back (LB)", "Right Back (RB)", "Left Wing Back (LWB)", "Right Wing Back (RWB)", "Defensive Midfielder (CDM)", "Central Midfielder (CM)", "Attacking Midfielder (CAM)", "Left Midfielder (LM)", "Right Midfielder (RM)", "Left Winger (LW)", "Right Winger (RW)", "Centre Forward (CF)", "Striker (ST)", "Second Striker (SS)", "Not sure"]},
        "secondary_position": {"label": "Secondary position", "type": "choice", "optional": True, "options": ["Goalkeeper (GK)", "Centre Back (CB)", "Left Back (LB)", "Right Back (RB)", "Defensive Midfielder (CDM)", "Central Midfielder (CM)", "Attacking Midfielder (CAM)", "Left Winger (LW)", "Right Winger (RW)", "Centre Forward (CF)", "Striker (ST)", "Not sure"]},
        "preferred_foot": {"label": "Preferred foot", "type": "choice", "options": ["Left", "Right", "Both"]},
        "playing_style": {"label": "Playing style", "type": "choice", "options": ["Attacking", "Defensive", "Balanced", "Playmaker", "Not sure"]},
        "playing_format": {"label": "Playing format", "type": "choice", "options": ["5v5", "7v7", "8v8", "9v9", "11v11", "Multiple"]},
    },
    "Tennis": {
        "dominant_hand": {"label": "Dominant hand", "type": "choice", "options": ["Left", "Right", "Both"]},
        "playing_category": {"label": "Playing category", "type": "choice", "options": ["Singles", "Doubles", "Both"]},
        "backhand": {"label": "Backhand", "type": "choice", "options": ["One-handed", "Two-handed", "Not sure"]},
        "playing_style": {"label": "Playing style", "type": "choice", "options": ["Attacking", "Defensive", "All-round", "Not sure"]},
        "preferred_court": {"label": "Preferred court", "type": "choice", "options": ["Grass", "Clay", "Hard", "Any"]},
    },
    "Boxing": {
        "dominant_hand": {"label": "Dominant hand", "type": "choice", "options": ["Left", "Right", "Both"]},
        "stance": {"label": "Stance", "type": "choice", "options": ["Orthodox", "Southpaw", "Switch", "Not sure"]},
        "weight_category": {"label": "Verified competition weight category", "type": "choice", "optional": True, "options": ["Not sure"]},
        "boxing_experience": {"label": "Boxing experience", "type": "choice", "options": ["Beginner", "Amateur", "Professional"]},
        "reach_cm": {"label": "Reach", "type": "number", "optional": True, "min": 30, "max": 260, "unit": "cm"},
    },
    "Athletics": {
        "discipline": {"label": "Discipline", "type": "athletics_discipline"},
        "event": {"label": "Event", "type": "athletics_event"},
        "secondary_event": {"label": "Secondary event", "type": "choice", "optional": True, "options": []},
        "personal_best": {"label": "Personal best", "type": "dynamic_measure"},
        "dominant_limb": {"label": "Dominant leg or arm", "type": "choice", "optional": True, "options": ["Left", "Right", "Both"]},
    },
    "Weightlifting": {
        "weight_category": {"label": "Verified competition weight category", "type": "choice", "optional": True, "options": ["Not sure"]},
        "snatch_best_kg": {"label": "Snatch personal best", "type": "number", "optional": True, "min": 0, "max": 500, "unit": "kg"},
        "clean_jerk_best_kg": {"label": "Clean and jerk personal best", "type": "number", "optional": True, "min": 0, "max": 500, "unit": "kg"},
        "training_days": {"label": "Training days per week", "type": "choice", "options": [str(i) for i in range(8)]},
    },
    "Badminton": {
        "dominant_hand": {"label": "Dominant hand", "type": "choice", "options": ["Left", "Right", "Both"]},
        "playing_category": {"label": "Playing category", "type": "choice", "options": ["Singles", "Doubles", "Mixed Doubles", "Multiple"]},
        "playing_style": {"label": "Playing style", "type": "choice", "options": ["Attacking", "Defensive", "All-round", "Not sure"]},
        "court_position": {"label": "Preferred court position", "type": "choice", "options": ["Front", "Rear", "Both", "Not sure"]},
        "training_days": {"label": "Training days per week", "type": "choice", "options": [str(i) for i in range(8)]},
    },
    "Wrestling": {
        "wrestling_style": {"label": "Wrestling style", "type": "choice", "options": ["Freestyle", "Greco-Roman", "Traditional/Kushti", "Beach Wrestling", "Other"]},
        "weight_category": {"label": "Verified competition weight category", "type": "choice", "optional": True, "options": ["Not sure"]},
        "dominant_hand": {"label": "Dominant hand", "type": "choice", "options": ["Left", "Right", "Both"]},
        "preferred_stance": {"label": "Preferred stance", "type": "choice", "options": ["Left", "Right", "Switch", "Not sure"]},
        "training_days": {"label": "Training days per week", "type": "choice", "options": [str(i) for i in range(8)]},
    },
}

ATHLETICS_EVENTS = {
    "Sprints": ["50m", "60m", "100m", "200m", "300m", "400m"],
    "Middle Distance": ["600m", "800m", "1000m", "1500m", "Mile", "2000m"],
    "Long Distance": ["3000m", "5000m", "10000m"],
    "Hurdles": ["60m hurdles", "80m hurdles", "100m hurdles", "110m hurdles", "300m hurdles", "400m hurdles"],
    "Steeplechase": ["2000m", "3000m"],
    "Relays": ["4x100m", "4x200m", "4x400m", "4x800m", "Mixed Relay"],
    "Jumping Events": ["Long Jump", "High Jump", "Triple Jump", "Pole Vault"],
    "Throwing Events": ["Shot Put", "Discus Throw", "Javelin Throw", "Hammer Throw"],
    "Road Running": ["5km", "10km", "Half Marathon", "Marathon", "Ultramarathon"],
    "Race Walking": ["5km", "10km", "20km", "35km", "Half Marathon", "Marathon"],
    "Combined Events": ["Pentathlon", "Heptathlon", "Decathlon"],
    "Additional Categories": ["Cross Country", "Mountain Running", "Trail Running", "Other"],
}

EXPERIENCE_OPTIONS = ["Just started", "Less than 1 year", "1–2 years", "More than 2 but less than 5 years", "5+ years"]
COMPETITION_OPTIONS = ["Beginner", "School", "College/University", "Club/Academy", "District", "State", "National", "International", "Professional"]

def age_from_birth(date_of_birth):
    if not date_of_birth:
        return None
    try:
        birth = date.fromisoformat(date_of_birth)
        today = date.today()
        return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))
    except (TypeError, ValueError, OverflowError):
        return None

def load_sport_profiles(raw):
    try:
        value = json.loads(raw or "{}")
        return {k:v for k,v in value.items() if isinstance(v,dict)} if isinstance(value,dict) else {}
    except (json.JSONDecodeError, TypeError):
        return {}

def sport_profile_public(raw, sport, include_private=False):
    profiles = load_sport_profiles(raw)
    return profiles.get(sport, {}) if include_private else dict(profiles.get(sport, {}))

def validate_sport_profile(sport, data):
    schema = SPORT_SCHEMAS.get(sport)
    if not schema:
        raise ValueError("Choose a supported sport.")
    cleaned = {}
    for key, field in schema.items():
        value = data.get(key)
        if value in (None, ""):
            if not field.get("optional") and key not in ("secondary_event",):
                raise ValueError(f"{field['label']} is required.")
            continue
        if isinstance(value, (dict, list, bool)):
            raise ValueError(f"{field['label']} is invalid.")
        if field["type"] in ("choice", "athletics_discipline", "athletics_event"):
            if field["type"] == "athletics_discipline":
                if value not in ATHLETICS_EVENTS:
                    raise ValueError("Choose a valid athletics discipline.")
            elif field["type"] == "athletics_event":
                discipline = data.get("discipline")
                if discipline not in ATHLETICS_EVENTS or value not in ATHLETICS_EVENTS[discipline]:
                    raise ValueError("Choose a valid athletics event.")
            elif field["type"] == "choice" and field.get("options") and value not in field["options"]:
                raise ValueError(f"{field['label']} is invalid.")
        if field["type"] == "number":
            try:
                number = float(value)
            except (TypeError, ValueError, OverflowError):
                raise ValueError(f"{field['label']} must be a number.")
            if not field["min"] <= number <= field["max"]:
                raise ValueError(f"{field['label']} is outside the allowed range.")
            value = number
        if field["type"] == "dynamic_measure":
            text = str(value).strip()
            if len(text) > 40:
                raise ValueError("Personal best is too long.")
            value = text
        cleaned[key] = value
    return cleaned
