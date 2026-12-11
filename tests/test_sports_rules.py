from app.sports.football import FootballRules

def test_football_rules_structure():
    rules = FootballRules()
    assert hasattr(rules, 'key_moments')
    assert 'plant' in rules.key_moments
    assert 'contact' in rules.key_moments
    assert 'follow_through' in rules.key_moments
    assert hasattr(rules, 'cue_texts')
    # The structure is moment -> lang -> CueTexts
    # Let's check a specific moment's language
    assert 'plant' in rules.cue_texts
    assert 'en' in rules.cue_texts['plant']
    assert 'hi' in rules.cue_texts['plant']
    assert 'ta' in rules.cue_texts['plant']
