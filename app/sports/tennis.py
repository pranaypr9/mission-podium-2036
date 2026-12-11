from .base import SportRules, KeyMoment, CueTexts

class TennisRules(SportRules):
    def __init__(self):
        self.key_moments = {
            'toss': KeyMoment('toss', 'Ball toss height and arm extension', [9, 10], {}, 'position'),
            'trophy': KeyMoment('trophy', 'Trophy position shoulder rotation', [11, 13], {}, 'angle'),
            'contact': KeyMoment('contact', 'Racket contact point overhead', [15, 16], {}, 'angle'),
            'follow_through': KeyMoment('follow_through', 'Follow through across body', [15, 16], {}, 'velocity')
        }
        self.cue_texts = {
            'toss': {'en': CueTexts('High clean toss', '', ''), 'hi': CueTexts('ऊंचा और सीधा टॉस', '', ''), 'ta': CueTexts('உயர்ந்த தூக்கி எறிதல்', '', '')},
            'trophy': {'en': CueTexts('Set trophy pose', '', ''), 'hi': CueTexts('ट्रॉफी पोज बनाएं', '', ''), 'ta': CueTexts('கோப்பை நிலை', '', '')},
            'contact': {'en': CueTexts('Hit at highest point', '', ''), 'hi': CueTexts('सबसे ऊंचे बिंदु पर मारें', '', ''), 'ta': CueTexts('உயர்ந்த புள்ளியில் அடிக்கவும்', '', '')},
            'follow_through': {'en': CueTexts('Finish across body', '', ''), 'hi': CueTexts('शरीर के पार लाएं', '', ''), 'ta': CueTexts('உடலைக் கடந்து முடிக்கவும்', '', '')}
        }
