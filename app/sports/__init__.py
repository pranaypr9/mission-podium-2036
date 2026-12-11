from .base import SportRules, KeyMoment, CueTexts
from .football import FootballRules
from .tennis import TennisRules
from .athletics import AthleticsRules
from .weightlifting import WeightliftingRules
from .wrestling import WrestlingRules
from .badminton import BadmintonRules
from .boxing import BoxingRules

def get_sport_rules(sport_id: str) -> SportRules:
    registry = {
        'football': FootballRules,
        'tennis': TennisRules,
        'athletics': AthleticsRules,
        'weightlifting': WeightliftingRules,
        'wrestling': WrestlingRules,
        'badminton': BadmintonRules,
        'boxing': BoxingRules,
    }
    cls = registry.get(sport_id.lower())
    return cls() if cls else None
