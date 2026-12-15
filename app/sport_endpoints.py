from fastapi import HTTPException

async def get_sport_config(sport_id: str):
    from app.sports import get_sport_rules
    rules = get_sport_rules(sport_id)
    if not rules:
        raise HTTPException(404, "Sport not found")
    return {
        "key_moments": {k: {"name": v.name, "description": v.description, "landmark_indices": v.landmark_indices,
                           "angle_thresholds": v.angle_thresholds, "detection_logic": v.detection_logic}
                       for k, v in rules.key_moments.items()},
        "cue_texts": {k: {lang: {"en": v.en, "hi": v.hi, "ta": v.ta}
                          for lang, v in cues.items()}
                      for k, cues in rules.cue_texts.items()},
        "landmark_map": rules.landmark_map
    }

async def get_movenet_model(variant: str):
    if variant not in ("thunder", "lightning"):
        raise HTTPException(404, "Model variant not found")
    return {"status": "unavailable", "available": False, "variant": variant}
