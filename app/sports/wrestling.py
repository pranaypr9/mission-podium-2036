from .base import SportRules, KeyMoment, CueTexts

class WrestlingRules(SportRules):
    def __init__(self):
        self.key_moments = {
            'setup': KeyMoment('setup', 'Level change and hand control', [11, 12], {}, 'position'),
            'penetration': KeyMoment('penetration', 'Deep step and penetration', [13, 15], {}, 'velocity'),
            'finish': KeyMoment('finish', 'Drive through and elevate', [11, 13], {}, 'angle'),
            'control': KeyMoment('control', 'Secure top position', [11, 12, 13, 14], {}, 'position')
        }
        self.cue_texts = {
            'setup': {'en': CueTexts('Change levels quickly', '', ''), 'hi': CueTexts('स्तर तेजी से बदलें', '', ''), 'ta': CueTexts('மட்டத்தை மாற்றவும்', '', '')},
            'penetration': {'en': CueTexts('Step deep into shot', '', ''), 'hi': CueTexts('गहरा कदम बढ़ाएं', '', ''), 'ta': CueTexts('ஆழமான படி எடுக்கவும்', '', '')},
            'finish': {'en': CueTexts('Drive and lift', '', ''), 'hi': CueTexts('जोर लगाएं और उठाएं', '', ''), 'ta': CueTexts('உந்தவும் உயர்த்தவும்', '', '')},
            'control': {'en': CueTexts('Lock down position', '', ''), 'hi': CueTexts('स्थिति मजबूत करें', '', ''), 'ta': CueTexts('நிலையைப் பூட்டவும்', '', '')}
        }
