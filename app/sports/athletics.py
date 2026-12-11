from .base import SportRules, KeyMoment, CueTexts

class AthleticsRules(SportRules):
    def __init__(self):
        self.key_moments = {
            'block_clearance': KeyMoment('block_clearance', 'Explosive start from blocks', [15, 16], {}, 'velocity'),
            'acceleration': KeyMoment('acceleration', 'Low body angle drive phase', [11, 12], {}, 'angle'),
            'max_velocity': KeyMoment('max_velocity', 'Maximum speed upright form', [11, 13], {}, 'angle')
        }
        self.cue_texts = {
            'block_clearance': {'en': CueTexts('Drive hard out of blocks', '', ''), 'hi': CueTexts('ब्लॉक से तेजी से निकलें', '', ''), 'ta': CueTexts('தடைகளில் இருந்து வெளியேறவும்', '', '')},
            'acceleration': {'en': CueTexts('Keep body low and drive', '', ''), 'hi': CueTexts('शरीर को नीचे रखें', '', ''), 'ta': CueTexts('உடலை தாழ்த்தி ஓடவும்', '', '')},
            'max_velocity': {'en': CueTexts('Run tall and relaxed', '', ''), 'hi': CueTexts('लंबा और सहज दौड़ें', '', ''), 'ta': CueTexts('நிமிர்ந்து ஓடவும்', '', '')}
        }
