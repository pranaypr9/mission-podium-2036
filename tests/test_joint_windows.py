"""Exercise the same stored pose format served by the owner review API."""

from math import cos, radians, sin

import pytest

from app.coaching import playback_pose, review_moments
from app.technique import LANDMARK_IDS, POINT_INDEX


def technique(sport, degrees=(100, 118, 140, 155, 166)):
    arm = sport in ('Tennis', 'Boxing')
    ids = (12, 14, 16) if arm else (24, 26, 28)
    frames = []
    for frame, value in enumerate(degrees):
        points = [None] * len(LANDMARK_IDS)
        points[POINT_INDEX[12]] = [.5, .2]
        points[POINT_INDEX[24]] = [.5, .45]
        y = .35 if arm else .6
        points[POINT_INDEX[ids[1]]] = [.5, y]
        points[POINT_INDEX[ids[2]]] = [.5 + .075 * sin(radians(value)), y - .15 * cos(radians(value))]
        frames.append([frame, points])
    return {'fps': 12, 'aspect': 2, 'landmarks': LANDMARK_IDS, 'stride': 1, 'tracks': [
        {'frames': frames, 'moments': [{'frame': 2, 'wrist': 16 if arm else None}]},
    ]}


@pytest.mark.parametrize('sport', [
    'Football', 'Tennis', 'Weightlifting', 'Badminton', 'Boxing', 'Wrestling', 'Athletics',
])
def test_window_tracks_correct_side_and_corrects_aspect(sport):
    data = technique(sport)
    if sport == 'Football':
        # The fastest valid ankle sample is the central frame.
        data = technique(sport, (100, 110, 140, 170, 175))
    moment, = review_moments(sport, data)
    detail = moment['observation']
    assert detail['joint'] == ('right_elbow' if sport in ('Tennis', 'Boxing') else 'right_knee')
    assert detail['phase'] == 'before'
    assert detail['change'] == 40
    assert [sample['seconds'] for sample in detail['samples']] == [0, .167, .333]
    assert [sample['degrees'] for sample in detail['samples']] == [100, 140, 175 if sport == 'Football' else 166]
    assert detail['samples'][1]['points'][1] == moment['focus']


@pytest.mark.parametrize('issue', ['gap', 'missing', 'unstable', 'small', 'outlier', 'slow'])
def test_unclear_signal_keeps_replay_without_measurement(issue):
    data = technique('Tennis')
    frames = data['tracks'][0]['frames']
    if issue == 'gap':
        frames[-1][0] += 1
    elif issue == 'missing':
        frames[1][1][POINT_INDEX[16]] = None
    elif issue == 'unstable':
        frames[1][1][POINT_INDEX[16]] = [.95, .95]
    elif issue == 'slow':
        data['fps'] = 4
    elif issue == 'small':
        data = technique('Tennis', (122, 123, 124, 123, 123))
    else:
        data = technique('Tennis', (100, 101, 145, 103, 105))
    moment, = review_moments('Tennis', data)
    assert 'observation' not in moment


def test_follow_through_can_be_largest_change():
    data = technique('Boxing', (150, 160, 165, 141, 110))
    detail = review_moments('Boxing', data)[0]['observation']
    assert detail['phase'] == 'after'
    assert detail['change'] == -55


def test_playback_overlay_skips_ambiguous_frames_and_maps_landmarks():
    data = technique('Tennis')
    data['edges'] = [(12, 14), (14, 16), (16, 99)]
    data['tracks'].append({'frames': [data['tracks'][0]['frames'][2]]})
    pose = playback_pose(data)
    assert set(pose['frames']) == {0, 1, 3, 4}
    assert pose['edges'] == [[POINT_INDEX[12], POINT_INDEX[14]], [POINT_INDEX[14], POINT_INDEX[16]]]
    assert playback_pose({}) is None
