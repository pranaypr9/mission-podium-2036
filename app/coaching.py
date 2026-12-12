"""Short review moments derived from the recording's existing pose analysis."""

from math import hypot, isfinite
from statistics import median

from .technique import PLAYBOOKS, POINT_INDEX


def visible_point(points, joint, landmarks):
    index = landmarks.get(joint)
    if index is None or index >= len(points):
        return None
    xy = points[index]
    if xy and len(xy) >= 2 and all(isfinite(value) and 0 <= value <= 1 for value in xy[:2]):
        return xy[:2]
    return None


def ankle_motion(frames, fps, aspect, landmarks):
    """Find quick ankle movement relative to the hips, including a kicking swing."""
    step = median(b[0] - a[0] for a, b in zip(frames, frames[1:]))
    if not 0 < step / fps <= .15:
        return []
    candidates = []
    for before, center, after in zip(frames, frames[1:], frames[2:]):
        if center[0] - before[0] != step or after[0] - center[0] != step:
            continue
        for hip, shoulder, ankle in ((23, 11, 27), (24, 12, 28)):
            positions = [
                [visible_point(entry[1], joint, landmarks) for joint in (hip, shoulder, ankle)]
                for entry in (before, center, after)
            ]
            if not all(all(body) for body in positions):
                continue
            (x, y), (sx, sy), _ = positions[1]
            size = hypot((sx - x) * aspect, sy - y)
            if size < .05:
                continue
            offsets = [((foot[0] - h[0]) * aspect, foot[1] - h[1]) for h, _, foot in positions]
            _, _, focus = positions[1]
            if not all(.05 <= coordinate <= .95 for coordinate in focus):
                continue
            incoming, outgoing = [(b[0] - a[0], b[1] - a[1]) for a, b in zip(offsets, offsets[1:])]
            if incoming[0] * outgoing[0] + incoming[1] * outgoing[1] <= 0:
                continue
            change = hypot(incoming[0] + outgoing[0], incoming[1] + outgoing[1])
            speed = change * fps / (2 * step * size)
            if 2.5 <= speed <= 16:
                candidates.append((speed * size, center[0], focus, size))
    return candidates


def review_moments(sport, technique):
    fps = technique.get('fps')
    aspect = technique.get('aspect', 1)
    if not fps or not isfinite(fps) or fps <= 0:
        return []
    landmarks = {joint: index for index, joint in enumerate(technique['landmarks'])} if technique.get('landmarks') else POINT_INDEX
    candidates = []
    for track in technique.get('tracks', []):
        frames = track.get('frames', [])
        if len(frames) < 5:
            continue
        if sport == 'Football':
            candidates.extend(ankle_motion(frames, fps, aspect, landmarks))
            continue
        frame_points = dict(frames)
        for moment in track.get('moments', []):
            frame = moment['frame']
            points = frame_points.get(frame)
            if points is None:
                continue
            target = moment.get('wrist') or (23 if PLAYBOOKS[sport].signal in ('depth', 'entry') else 27)
            dimensions = [
                hypot((a[0] - b[0]) * aspect, a[1] - b[1])
                for hip, shoulder in ((23, 11), (24, 12))
                if (a := visible_point(points, hip, landmarks)) and (b := visible_point(points, shoulder, landmarks))
            ]
            if dimensions:
                size = max(dimensions)
                candidates.append((size, frame, visible_point(points, target, landmarks), size))

    moments = []
    largest = max((item[3] for item in candidates), default=0)
    for _, frame, focus, size in sorted(candidates, key=lambda item: item[0], reverse=True):
        if size < largest * .55:
            continue
        seconds = round(frame / fps, 3)
        if focus and not all(.05 <= coordinate <= .95 for coordinate in focus):
            focus = None
        if all(abs(seconds - item['seconds']) >= 2 for item in moments):
            moments.append({'seconds': seconds, 'focus': focus})
        if len(moments) == 3:
            break
    return sorted(moments, key=lambda item: item['seconds'])
