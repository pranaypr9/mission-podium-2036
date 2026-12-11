from .base import SportRules, KeyMoment, CueTexts

class WeightliftingRules(SportRules):
    def __init__(self):
        self.key_moments = {
            'pull': KeyMoment('pull', 'First and second pull extension', [11, 13, 15], {}, 'angle'),
            'turnover': KeyMoment('turnover', 'Under the bar speed', [11, 13], {}, 'velocity'),
            'catch': KeyMoment('catch', 'Receive in deep squat', [11, 13, 15], {}, 'angle'),
            'recovery': KeyMoment('recovery', 'Stand up with control', [11, 12], {}, 'position')
        }
        self.cue_texts = {
            'pull': {'en': CueTexts('Explosive hip extension', '', ''), 'hi': CueTexts('हिप का जोरदार फैलाव', '', ''), 'ta': CueTexts('இடுப்பு நீட்சி', '', '')},
            'turnover': {'en': CueTexts('Fast elbows under', '', ''), 'hi': CueTexts('कोहनी तेजी से नीचे लाएं', '', ''), 'ta': CueTexts('விரைவான முழங்கைகள்', '', '')},
            'catch': {'en': CueTexts('Solid stable catch', '', ''), 'hi': CueTexts('मजबूत पकड़', '', ''), 'ta': CueTexts('உறுதியான பிடிப்பு', '', '')},
            'recovery': {'en': CueTexts('Stand tall with control', '', ''), 'hi': CueTexts('नियंत्रण के साथ खड़े हों', '', ''), 'ta': CueTexts('கட்டுப்பாட்டுடன் நிற்கவும்', '', '')}
        }
