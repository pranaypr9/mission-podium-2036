from dataclasses import dataclass
from typing import Dict, List, Tuple

@dataclass
class KeyMoment:
    name: str
    description: str
    landmark_indices: List[int]
    angle_thresholds: Dict[str, Tuple[float, float]]
    detection_logic: str

@dataclass
class CueTexts:
    en: str
    hi: str
    ta: str

class SportRules:
    key_moments: Dict[str, KeyMoment] = {}
    cue_texts: Dict[str, Dict[str, CueTexts]] = {}
    landmark_map: Dict[str, int] = {}
