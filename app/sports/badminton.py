from .base import SportRules, KeyMoment, CueTexts

class BadmintonRules(SportRules):
    def __init__(self):
        self.key_moments = {
            'preparation': KeyMoment('preparation', 'Racket back and non-hitting arm up', [11, 13], {}, 'position'),
            'jump': KeyMoment('jump', 'Explosive rear foot takeoff', [15, 16], {}, 'velocity'),
            'contact': KeyMoment('contact', 'High point smash contact', [15, 16], {}, 'angle'),
            'landing': KeyMoment('landing', 'Balanced two-foot landing', [15, 16], {}, 'position')
        }
        self.cue_texts = {
            'preparation': {'en': CueTexts('High racket preparation', '', ''), 'hi': CueTexts('रैकेट ऊपर रखें', '', ''), 'ta': CueTexts('மட்டையை உயரமாக வைக்கவும்', '', '')},
            'jump': {'en': CueTexts('Explosive jump up', '', ''), 'hi': CueTexts('ऊपर की ओर कूदें', '', ''), 'ta': CueTexts('மேலே குதிக்கவும்', '', '')},
            'contact': {'en': CueTexts('Smash at highest point', '', ''), 'hi': CueTexts('सबसे ऊंचे बिंदु पर स्मैश करें', '', ''), 'ta': CueTexts('உயர்ந்த புள்ளியில் ஸ்மாஷ் செய்யவும்', '', '')},
            'landing': {'en': CueTexts('Land balanced and ready', '', ''), 'hi': CueTexts('संतुलित लैंडिंग करें', '', ''), 'ta': CueTexts('சமநிலையுடன் தரையிறங்கவும்', '', '')}
        }
