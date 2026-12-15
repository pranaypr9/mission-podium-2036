"""Short review moments derived from the recording's existing pose analysis."""

from math import hypot, isfinite
from statistics import median

from .biomechanics import JOINTS, angle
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
    for index, (before, center, after) in enumerate(zip(frames, frames[1:], frames[2:]), 1):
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
                candidates.append((speed * size, center[0], focus, size, frames, index, ankle, step))
    return candidates


def joint_window(frames, index, joint, fps, aspect, landmarks, step):
    """Measure one limb in image coordinates over a short, uninterrupted track."""
    if not 0 < step / fps <= .15:
        return None
    radius = max(1, round(.16 * fps / step))
    if index < radius or index + radius >= len(frames):
        return None
    rows = []
    lengths = []
    center = frames[index][0]
    for offset in range(-radius, radius + 1):
        frame, points = frames[index + offset]
        if frame != center + offset * step:
            return None
        chain = [visible_point(points, key, landmarks) for key in JOINTS[joint]]
        if not all(chain):
            return None
        xy = [(x * aspect, y) for x, y in chain]
        segments = [hypot(x - u, y - v) for (x, y), (u, v) in zip(xy, xy[1:])]
        # Reject foreshortened limbs and unstable pose estimates.
        if min(segments) < .035:
            return None
        lengths.append(segments)
        degrees = angle(*xy)
        if degrees is None or (rows and abs(rows[-1]['degrees'] - degrees) > 65):
            return None
        rows.append({'seconds': round(frame / fps, 3), 'degrees': round(degrees), 'points': chain})
    if any(max(side) > 1.8 * min(side) for side in zip(*lengths)):
        return None
    # A one-frame excursion between similar neighbours is often a tracking error.
    for a, b, c in zip(rows, rows[1:], rows[2:]):
        if abs(a['degrees'] - c['degrees']) < 10 and abs(a['degrees'] - b['degrees']) > 28:
            return None
    return {'joint': joint, 'samples': [rows[0], rows[radius], rows[-1]]}


def observation(frames, index, target, fps, aspect, landmarks, step):
    # The tracked wrist or fast-moving ankle determines the side. For a two-leg
    # signal, compare both visible knees and highlight the larger excursion.
    if target in (15, 16):
        joints = ['left_elbow' if target == 15 else 'right_elbow']
    elif target in (27, 28):
        joints = ['left_knee' if target == 27 else 'right_knee']
    else:
        joints = ['left_knee', 'right_knee']
    choices = []
    for joint in joints:
        window = joint_window(frames, index, joint, fps, aspect, landmarks, step)
        if not window:
            continue
        start, middle, end = [sample['degrees'] for sample in window['samples']]
        change = max(abs(middle - start), abs(end - middle))
        if change < 10:
            continue
        window['phase'] = 'before' if abs(middle - start) >= abs(end - middle) else 'after'
        delta = middle - start if window['phase'] == 'before' else end - middle
        window['change'] = delta
        choices.append(window)
    return max(choices, key=lambda entry: abs(entry['change']), default=None)


def playback_pose(technique):
    """Expose visible segments for synchronized owner playback only."""
    fps = technique.get('fps')
    if not fps or not isfinite(fps) or fps <= 0:
        return None
    indices = {key: i for i, key in enumerate(technique.get('landmarks') or POINT_INDEX)}
    edges = [[indices[a], indices[b]] for a, b in technique.get('edges', [])
             if a in indices and b in indices]
    if not edges:
        return None
    frames = {}
    for track in technique.get('tracks', []):
        for frame, points in track['frames']:
            # Don't pick a person when more than one pose is present.
            frames[frame] = points if frame not in frames else None
    visible = {frame: points for frame, points in frames.items() if points}
    if visible:
        return {'fps': fps, 'stride': technique.get('stride') or 1, 'edges': edges, 'frames': visible}


def review_moments(sport, technique):
    fps = technique.get('fps')
    aspect = technique.get('aspect', 1)
    if not fps or not isfinite(fps) or fps <= 0 or not isfinite(aspect) or aspect <= 0:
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
        frame_indices = {frame: index for index, (frame, _) in enumerate(frames)}
        step = technique.get('stride') or median(b[0] - a[0] for a, b in zip(frames, frames[1:]))
        for moment in track.get('moments', []):
            frame = moment['frame']
            index = frame_indices.get(frame)
            if index is None:
                continue
            points = frames[index][1]
            target = moment.get('wrist') or (23 if PLAYBOOKS[sport].signal in ('depth', 'entry') else 27)
            dimensions = [
                hypot((a[0] - b[0]) * aspect, a[1] - b[1])
                for hip, shoulder in ((23, 11), (24, 12))
                if (a := visible_point(points, hip, landmarks)) and (b := visible_point(points, shoulder, landmarks))
            ]
            if dimensions:
                size = max(dimensions)
                candidates.append((size, frame, visible_point(points, target, landmarks), size,
                                   frames, index, moment.get('wrist'), step))

    moments, fallback = [], []
    largest = max((item[3] for item in candidates), default=0)
    for _, frame, focus, size, frames, index, target, step in sorted(candidates, key=lambda item: item[0], reverse=True):
        if size < largest * .55:
            continue
        seconds = round(frame / fps, 3)
        if focus and not all(.05 <= coordinate <= .95 for coordinate in focus):
            focus = None
        if all(abs(seconds - item['seconds']) >= 2 for item in moments):
            moment = {'seconds': seconds, 'focus': focus}
            detail = observation(frames, index, target, fps, aspect, landmarks, step)
            if detail:
                moment['observation'] = detail
                moment['focus'] = detail['samples'][1]['points'][1]
                moments.append(moment)
            else:
                fallback.append(moment)
        if len(moments) == 3:
            break
    for moment in fallback:
        if len(moments) == 3:
            break
        if all(abs(moment['seconds'] - other['seconds']) >= 2 for other in moments):
            moments.append(moment)
    return sorted(moments, key=lambda item: item['seconds'])
