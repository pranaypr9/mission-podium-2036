from types import SimpleNamespace

import pytest

from app.technique import PLAYBOOKS, POINT_INDEX, PoseTracks, find_moments, visible_points


def athlete(center, *, shown_sides=('left', 'right'), left_reach=.06, right_reach=.06):
    points = [SimpleNamespace(x=center, y=.5, visibility=0., presence=0.) for _ in range(33)]
    for side, shoulder, elbow, wrist, hip, knee, ankle, direction, reach in (
        ('left', 11, 13, 15, 23, 25, 27, -1, left_reach),
        ('right', 12, 14, 16, 24, 26, 28, 1, right_reach),
    ):
        if side not in shown_sides:
            continue
        x = center + .014 * direction
        joints = [(shoulder, x, .28), (hip, x, .5), (knee, x, .65), (ankle, x, .8)]
        if reach is not None:
            joints += [(elbow, x + reach * .5 * direction, .29), (wrist, x + reach * direction, .3)]
        for joint, xpos, ypos in joints:
            points[joint] = SimpleNamespace(x=xpos, y=ypos, visibility=1., presence=1.)
    return points


def centers(track):
    hip = POINT_INDEX[23]
    return [points[hip][0] for _, points in track['frames']]


def test_tracks_split_when_similar_athletes_overlap_or_a_detection_disappears():
    tracker = PoseTracks(400, 400, 1)
    for frame, xpos in enumerate((.30, .34, .38, .42, .46)):
        detections = [athlete(xpos), athlete(1 - xpos)]
        tracker.add(frame, detections[::-1] if frame % 2 else detections)
    # A detector can return only one of the athletes just after the overlap.
    # Resume when separated and require a new segment selection.
    for frame, xpos in enumerate((.57, .61, .65, .69, .73), start=5):
        tracker.add(frame, [athlete(xpos)])

    review = tracker.report('Football', 20)
    assert review['analysis_kind'] == 'image_plane_observations'
    assert review['assessment_available'] is False
    assert review['playbook']['correction'] is None
    segments = sorted(review['tracks'], key=lambda segment: segment['start_frame'])
    assert [(segment['start_frame'], segment['end_frame']) for segment in segments] == [(0, 3), (0, 3), (5, 9)]
    assert all(max(xs) < .5 or min(xs) > .5 for xs in map(centers, segments))


def test_tracks_use_the_same_visible_torso_side_and_accept_coherent_fast_movement():
    tracker = PoseTracks(400, 400, 1)
    for frame, xpos in enumerate((.12, .22, .365, .51, .65, .70, .74, .78)):
        sides = ('right',) if 2 <= frame <= 4 else ('left', 'right')
        tracker.add(frame, [athlete(xpos, shown_sides=sides)])

    segments = tracker.report('Tennis', 20)['tracks']
    assert len(segments) == 1
    assert segments[0]['start_frame'] == 0
    assert segments[0]['end_frame'] == 7


def test_tracks_require_a_shared_side_instead_of_matching_across_an_occlusion():
    tracker = PoseTracks(400, 400, 1)
    for frame in range(8):
        side = 'left' if frame < 4 else 'right'
        tracker.add(frame, [athlete(.45, shown_sides=(side,))])
    segments = tracker.report('Athletics', 20)['tracks']
    assert [(segment['start_frame'], segment['end_frame']) for segment in segments] == [(0, 3), (4, 7)]


@pytest.mark.parametrize('sport', ('Tennis', 'Boxing'))
def test_arm_timestamp_uses_a_continuous_signal_from_the_same_wrist(sport):
    reaches = [.08, .085, .15, .20, .16, .09, .08]
    frames = [
        [frame * 2, visible_points(athlete(.45, left_reach=reach, right_reach=.19))]
        for frame, reach in enumerate(reaches)
    ]
    assert find_moments(PLAYBOOKS[sport], frames, 20, 1.) == [{'frame': 6, 'wrist': 15}]
    frames[2][1][POINT_INDEX[15]] = None
    assert find_moments(PLAYBOOKS[sport], frames, 20, 1.) == []


@pytest.mark.parametrize('sport', ('Football', 'Athletics', 'Weightlifting', 'Wrestling', 'Badminton'))
def test_visible_leg_movement_yields_a_timestamp_only_with_a_continuous_peak(sport):
    # All five playbooks can observe leg movement. None has a view of the ball,
    # shuttle, bar or supporting surface beyond the projected landmarks.
    centers = [.31, .32, .34, .38, .44, .40, .36, .34, .33]
    movement = [.03, .04, .06, .10, .18, .10, .06, .04, .03]
    frames = []
    for i, (center, extension) in enumerate(zip(centers, movement)):
        points = athlete(center)
        if sport in ('Weightlifting', 'Wrestling'):
            points[25].x += extension
            points[26].x += extension
        else:
            points[27].x -= extension
            points[28].x += extension
        frames.append([i * 2, visible_points(points)])

    assert find_moments(PLAYBOOKS[sport], frames, 20, 1.) == [{'frame': 8, 'wrist': None}]
    for item in frames[5:]:
        item[0] += 20
    assert find_moments(PLAYBOOKS[sport], frames, 20, 1.) == []


def test_off_camera_and_unknown_confidence_points_are_omitted():
    points = athlete(.45)
    points[15].visibility = None
    points[27].x = -0.02
    result = visible_points(points)
    assert result[POINT_INDEX[15]] is None
    assert result[POINT_INDEX[27]] is None
    assert result[POINT_INDEX[28]] is not None
