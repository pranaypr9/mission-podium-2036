"""Image-plane pose observations and candidate review timestamps."""

from dataclasses import dataclass
from math import hypot, log
from statistics import median

from .biomechanics import LANDMARK_THRESHOLD, angle

LANDMARK_IDS = (11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32)
POINT_INDEX = {joint: index for index, joint in enumerate(LANDMARK_IDS)}
TORSO_SIDES = ((11, 23), (12, 24))
WRISTS = (15, 16)
EDGES = ((11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24),
         (23, 24), (23, 25), (25, 27), (24, 26), (26, 28), (27, 29), (29, 31),
         (27, 31), (28, 30), (30, 32), (28, 32))


@dataclass(frozen=True)
class Playbook:
    action: str
    phase: str
    signal: str
    cue: str
    drill: str
    check: str
    framing: str
    correction: None = None


PLAYBOOKS = {
    'Football': Playbook(
        'Dribbling turn', 'Foot separation and screen-direction change', 'turn',
        'Compare the frame before the supporting step and the frame after it.',
        'Walk through a cone turn. Plant, turn, and take one short touch into the next step.',
        'Compare clips from the same angle. Check whether you can leave the turn without an extra recovery step.',
        'Keep your feet and the ball in view. Use a stationary camera to compare direction changes.',
    ),
    'Tennis': Playbook(
        'Forehand', 'Visible arm extension', 'arm',
        'Pause to see the shoulder, elbow and wrist during arm extension.',
        'Use a slow shadow forehand. Turn first, swing through, then finish without forcing the elbow straight.',
        'Compare relaxed swings filmed from the same angle. Check that the arm can move freely into the finish.',
        'Film the hitting arm, racket and ball. The timestamp uses arm motion only.',
    ),
    'Athletics': Playbook(
        'Sprint start', 'Leg separation early in this segment', 'stride',
        'Compare your torso and feet over the first few clearly visible steps.',
        'Film a few short starts from the side. Rehearse the first steps at a comfortable effort and let your torso rise gradually.',
        'Compare the first three steps from the same camera position. Check whether the change in torso position is gradual.',
        'Use a fixed side view that includes the start. Mark the start separately when you review the clip.',
    ),
    'Weightlifting': Playbook(
        'Clean', 'Visible knee bend', 'depth',
        'Review the feet, hips and shoulders from a clear side view.',
        'With your coach, rehearse the receiving position with a light practice implement before attempting another lift.',
        'Compare the receiving position from the same side. Ask your coach to review the bar path and your ability to stand up under control.',
        'Use a fixed side view with your feet and the bar in frame. The timestamp uses body landmarks only.',
    ),
    'Wrestling': Playbook(
        'Solo stance and entry', 'Visible knee bend and foot separation', 'entry',
        'Watch the change in hip height and foot position before the next step.',
        'Rehearse a slow stance-to-entry movement without a partner. Pause briefly at the lowest position.',
        'Review the pause and the next step. Check whether you can step again without needing to regain balance.',
        'Keep your full body visible. Review partner contact separately with a coach.',
    ),
    'Badminton': Playbook(
        'Net lunge', 'Visible increase in foot separation', 'feet',
        'Watch the front foot and torso before and after the step.',
        'Practise a slow shadow lunge to a close target. Land in balance, then push back toward your starting position.',
        'Compare the landing and first step back. Check whether you can recover smoothly while still reaching the target.',
        'Keep both feet and your torso in view. Mark reaction timing manually when the opponent hit and shuttle are visible.',
    ),
    'Boxing': Playbook(
        'Shadowboxing jab', 'Visible arm extension', 'arm',
        'Watch both hands as the arm extends and returns.',
        'Rehearse slow single jabs in shadowboxing and pause briefly to check your hand positions.',
        'Compare the extension and return from the same angle. Check that the other hand stays near its starting guard.',
        'Keep both wrists and shoulders in view for guard review.',
    ),
}


def visible_points(landmarks):
    points = []
    for index in LANDMARK_IDS:
        landmark = landmarks[index]
        visible = landmark.visibility is not None and landmark.presence is not None
        if visible and landmark.visibility >= LANDMARK_THRESHOLD and landmark.presence >= LANDMARK_THRESHOLD:
            if 0 <= landmark.x <= 1 and 0 <= landmark.y <= 1:
                points.append([round(landmark.x, 4), round(landmark.y, 4)])
                continue
        points.append(None)
    return points


def point(points, index):
    return points[POINT_INDEX[index]]


def midpoint(points, first, second):
    candidates = [p for p in (point(points, first), point(points, second)) if p is not None]
    if candidates:
        return [sum(p[axis] for p in candidates) / len(candidates) for axis in (0, 1)]
    return None


def torso(points, aspect, sides=TORSO_SIDES):
    """Use complete shoulder/hip pairs to avoid a center jump as one side becomes hidden."""
    shoulders = [point(points, shoulder) for shoulder, _ in sides]
    hips = [point(points, hip) for _, hip in sides]
    center = tuple(sum(hip[axis] for hip in hips) / len(hips) for axis in (0, 1))
    size = median(hypot((s[0] - h[0]) * aspect, s[1] - h[1]) for s, h in zip(shoulders, hips))
    return (center[0] * aspect, center[1]), size


def matching_torso_sides(*poses):
    return [
        side for side in TORSO_SIDES
        if all(point(points, joint) is not None for points in poses for joint in side)
    ]


def match_cost(previous, current, aspect, earlier):
    sides = matching_torso_sides(previous, current)
    if not sides:
        return None
    center, size = torso(previous, aspect, sides)
    other, scale = torso(current, aspect, sides)
    if size < .035 or not .65 <= scale / size <= 1.55:
        return None
    dx, dy = other[0] - center[0], other[1] - center[1]
    distance = hypot(dx, dy) / size
    prediction_error = distance
    if earlier is not None and matching_torso_sides(earlier, previous, current) == sides:
        origin, _ = torso(earlier, aspect, sides)
        vx, vy = center[0] - origin[0], center[1] - origin[1]
        if hypot(vx, vy) / size <= .95:
            prediction_error = hypot(dx - vx, dy - vy) / size
    # Allow faster translation only when it continues the observed movement.
    if distance > .95 or (distance > .56 and prediction_error > .32):
        return None

    residual = []
    for side in sides:
        for joint in side:
            before, after = point(previous, joint), point(current, joint)
            residual.append(hypot((after[0] - before[0]) * aspect - dx, after[1] - before[1] - dy) / size)
    if max(residual) > .47:
        return None
    return .55 * distance + .45 * min(prediction_error, distance + .2) + .25 * abs(log(scale / size)) + .30 * median(residual)


def overlapping(poses, aspect):
    """Flag similar-size detections with too little space between their hips to distinguish."""
    centers = [torso(points, aspect, matching_torso_sides(points)) for points in poses]
    blocked = set()
    for first, (center, size) in enumerate(centers):
        for second in range(first + 1, len(centers)):
            other, scale = centers[second]
            if .65 <= scale / size <= 1.55 and hypot(center[0] - other[0], center[1] - other[1]) < .42 * min(size, scale):
                blocked.update((first, second))
    return blocked


class PoseTracks:
    """Associate nearby torsos across consecutive samples without carrying through occlusions."""

    def __init__(self, width, height, stride):
        self.aspect = width / height
        self.stride = stride
        self.tracks = []
        self.active = []

    def add(self, frame, poses):
        detections = []
        for landmarks in poses:
            points = visible_points(landmarks)
            sides = matching_torso_sides(points)
            if sides and torso(points, self.aspect, sides)[1] >= .035:
                detections.append(points)

        active = [track for track in self.active if frame - track['frames'][-1][0] == self.stride]
        self.active = []
        previous_poses = [track['frames'][-1][1] for track in active]
        ambiguous_previous = overlapping(previous_poses, self.aspect)
        ambiguous_current = overlapping(detections, self.aspect)
        pairs = []
        for t, track in enumerate(active):
            if t in ambiguous_previous:
                continue
            earlier = track['frames'][-2][1] if len(track['frames']) >= 2 else None
            for d, points in enumerate(detections):
                if d in ambiguous_current:
                    continue
                cost = match_cost(previous_poses[t], points, self.aspect, earlier)
                if cost is not None:
                    pairs.append((cost, t, d))
        used_detections = set()
        used_tracks = set()
        for distance, t, d in sorted(pairs):
            if t in used_tracks or d in used_detections:
                continue
            # Close alternatives can indicate an athlete crossing. Start a new segment in that case.
            rivals = (other for other, rival_t, rival_d in pairs
                      if (rival_t == t) != (rival_d == d))
            if any(other <= distance + .16 for other in rivals):
                continue
            track = active[t]
            track['frames'].append([frame, detections[d]])
            self.active.append(track)
            used_tracks.add(t)
            used_detections.add(d)
        for d, detection in enumerate(detections):
            # Overlapping detections are kept out of continuous segments.
            if d not in used_detections and d not in ambiguous_current:
                track = {'frames': [[frame, detection]]}
                self.active.append(track)
                self.tracks.append(track)

    def report(self, sport, fps):
        playbook = PLAYBOOKS[sport]
        tracks = sorted(self.tracks, key=lambda track: -len(track['frames']))[:12]
        return {
            'fps': fps, 'stride': self.stride, 'aspect': self.aspect, 'edges': EDGES,
            'review_version': 2, 'analysis_kind': 'image_plane_observations',
            'assessment_available': False,
            'landmarks': LANDMARK_IDS, 'playbook': vars(playbook),
            'tracks': [
                {'id': index + 1, 'frames': track['frames'],
                 'start_frame': track['frames'][0][0], 'end_frame': track['frames'][-1][0],
                 'moments': find_moments(playbook, track['frames'], fps, self.aspect)}
                for index, track in enumerate(tracks) if len(track['frames']) >= 4
            ],
        }


def pose_signal(points, signal, aspect, wrist=None):
    hips, shoulders = midpoint(points, 23, 24), midpoint(points, 11, 12)
    if hips is None or shoulders is None:
        return None
    torso = hypot((hips[0] - shoulders[0]) * aspect, hips[1] - shoulders[1])
    if torso < .035:
        return None
    if signal == 'arm':
        if wrist not in WRISTS:
            return None
        # Evaluate both arms independently. A visibility change must not switch sides.
        chain = [point(points, index) for index in (wrist - 4, wrist - 2, wrist)]
        if not all(chain):
            return None
        return hypot((chain[0][0] - chain[2][0]) * aspect, chain[0][1] - chain[2][1]) / torso
    ankles = [point(points, index) for index in (27, 28)]
    if not all(ankles):
        return None
    spread = abs(ankles[0][0] - ankles[1][0]) * aspect / torso
    if signal in ('depth', 'entry'):
        # Knee bend is an image-plane cue for a lower phase. It is not bar or contact detection.
        bends = []
        for indices in ((23, 25, 27), (24, 26, 28)):
            chain = [point(points, index) for index in indices]
            if all(chain):
                observed = angle(*[(p[0] * aspect, p[1]) for p in chain])
                if observed is not None:
                    bends.append((180 - observed) / 90)
        if not bends:
            return None
        return median(bends) + (.35 * spread if signal == 'entry' else 0)
    if signal == 'stride':
        spread += abs(ankles[0][1] - ankles[1][1]) / torso
    return spread


def movement_candidates(playbook, frames, fps, aspect, wrist):
    signal = [pose_signal(points, playbook.signal, aspect, wrist) for _, points in frames]
    scores = [reading for reading in signal if reading is not None]
    if len(scores) < 5:
        return []
    baseline = median(scores)
    candidates = []
    # Times are sampled similarly across source frame rates. Keep peaks within one continuous run.
    sample_step = median(right[0] - left[0] for left, right in zip(frames, frames[1:]))
    for index in range(1, len(frames) - 1):
        before, current, after = signal[index - 1:index + 2]
        if None in (before, current, after):
            continue
        frame = frames[index][0]
        if max(frame - frames[index - 1][0], frames[index + 1][0] - frame) > sample_step:
            continue
        if playbook.signal == 'stride' and frame - frames[0][0] > 3 * fps:
            continue
        if current < baseline + .18 or current < before or current <= after:
            continue
        if max(before, after) < baseline + .08:
            continue
        if playbook.signal == 'turn':
            # Screen-space direction changes need context on both sides of the plant.
            if index < 2 or index + 2 == len(frames):
                continue
            first, last = frames[index - 2][0], frames[index + 2][0]
            if last - first != 4 * sample_step:
                continue
            earlier, center, later = (midpoint(frames[i][1], 23, 24) for i in (index - 2, index, index + 2))
            if any(hip is None for hip in (earlier, center, later)):
                continue
            incoming, outgoing = center[0] - earlier[0], later[0] - center[0]
            if incoming * outgoing >= 0 or min(abs(incoming), abs(outgoing)) < .012:
                continue
        candidates.append((current, frame, wrist))
    return candidates


def find_moments(playbook, frames, fps, aspect):
    wrists = WRISTS if playbook.signal == 'arm' else (None,)
    candidates = [moment for wrist in wrists for moment in movement_candidates(playbook, frames, fps, aspect, wrist)]
    chosen = []
    for _, frame, wrist in sorted(candidates, reverse=True):
        if all(abs(frame - item['frame']) >= .65 * fps for item in chosen):
            chosen.append({'frame': frame, 'wrist': wrist})
        if len(chosen) == 5:
            break
    return sorted(chosen, key=lambda item: item['frame'])
