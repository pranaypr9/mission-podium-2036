from .base import SportRules, KeyMoment, CueTexts

class FootballRules(SportRules):
    def __init__(self):
        self.landmark_map = {
            'left_hip': 11, 'right_hip': 12,
            'left_knee': 13, 'right_knee': 14,
            'left_ankle': 15, 'right_ankle': 16,
        }
        self.key_moments = {
            'plant': KeyMoment(
                name='plant',
                description='Plant foot position and knee flexion',
                landmark_indices=[12, 14, 16],
                angle_thresholds={'right_knee': (135.0, 150.0)},
                detection_logic='angle'
            ),
            'contact': KeyMoment(
                name='contact',
                description='Ball contact with hip and knee extension',
                landmark_indices=[11, 13, 15],
                angle_thresholds={'left_knee': (160.0, 180.0)},
                detection_logic='angle'
            ),
            'follow_through': KeyMoment(
                name='follow_through',
                description='Follow through and landing balance',
                landmark_indices=[11, 12, 15, 16],
                angle_thresholds={},
                detection_logic='velocity'
            ),
            'approach': KeyMoment(
                name='approach',
                description='Approach run and stride alignment',
                landmark_indices=[11, 12, 13, 14, 15, 16],
                angle_thresholds={},
                detection_logic='position'
            )
        }
        self.cue_texts = {
            'plant': {
                'en': CueTexts('Plant firmly on the ground', 'Plant firmly on the ground', 'Plant firmly on the ground'),
                'hi': CueTexts('पैर जमीन पर मजबूती से रखें', 'पैर जमीन पर मजबूती से रखें', 'पैर जमीन पर मजबूती से रखें'),
                'ta': CueTexts('காலarp உறுதியாக ஊன்றவும்', 'காலarp உறுதியாக ஊன்றவும்', 'காலarp உறுதியாக ஊன்றவும்')
            },
            'contact': {
                'en': CueTexts('Strike through the center of the ball', 'Strike through the center of the ball', 'Strike through the center of the ball'),
                'hi': CueTexts('गेंद के केंद्र पर वार करें', 'गेंद के केंद्र पर वार करें', 'गेंद के केंद्र पर वार करें'),
                'ta': CueTexts('பந்தின் மையத்தில் அடிக்கவும்', 'பந்தின் மையத்தில் அடிக்கவும்', 'பந்தின் மையத்தில் அடிக்கவும்')
            },
            'follow_through': {
                'en': CueTexts('Complete your follow through towards target', 'Complete your follow through towards target', 'Complete your follow through towards target'),
                'hi': CueTexts('अपने शॉट को पूरा करें', 'अपने शॉट को पूरा करें', 'अपने शॉट को पूरा करें'),
                'ta': CueTexts('உங்கள் பின்தொடர்தலை முடிக்கவும்', 'உங்கள் பின்தொடர்தலை முடிக்கவும்', 'உங்கள் பின்தொடர்தலை முடிக்கவும்')
            },
            'approach': {
                'en': CueTexts('Maintain balanced approach stride', 'Maintain balanced approach stride', 'Maintain balanced approach stride'),
                'hi': CueTexts('संतुलित दौड़ बनाए रखें', 'संतुलित दौड़ बनाए रखें', 'संतुलित दौड़ बनाए रखें'),
                'ta': CueTexts('சமநிலையான அணுகுமுறையை பராமரிக்கவும்', 'சமநிலையான அணுகுமுறையை பராமரிக்கவும்', 'சமநிலையான அணுகுமுறையை பராமரிக்கவும்')
            }
        }
