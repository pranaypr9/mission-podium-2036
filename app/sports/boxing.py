from .base import SportRules, KeyMoment, CueTexts

class BoxingRules(SportRules):
    def __init__(self):
        self.key_moments = {
            'stance': KeyMoment('stance', 'Balanced fighting stance', [11, 12, 15, 16], {}, 'position'),
            'extension': KeyMoment('extension', 'Straight punch extension and rotation', [13, 15], {}, 'angle'),
            'retraction': KeyMoment('retraction', 'Fast return to guard', [13, 15], {}, 'velocity'),
            'guard': KeyMoment('guard', 'High protective guard', [11, 12], {}, 'position')
        }
        self.cue_texts = {
            'stance': {'en': CueTexts('Solid balanced stance', '', ''), 'hi': CueTexts('मजबूत स्टांस रखें', '', ''), 'ta': CueTexts('உறுதியான நிலை', '', '')},
            'extension': {'en': CueTexts('Snap punch straight out', '', ''), 'hi': CueTexts('सीधा घूंसा मारें', '', ''), 'ta': CueTexts('நேராக குத்தவும்', '', '')},
            'retraction': {'en': CueTexts('Return hand instantly', '', ''), 'hi': CueTexts('हाथ तुरंत वापस लाएं', '', ''), 'ta': CueTexts('கையை உடனடியாகத் திருப்பவும்', '', '')},
            'guard': {'en': CueTexts('Keep guard up high', '', ''), 'hi': CueTexts('गार्ड ऊंचा रखें', '', ''), 'ta': CueTexts('பாதுகாப்பை உயரமாக வைக்கவும்', '', '')}
        }
