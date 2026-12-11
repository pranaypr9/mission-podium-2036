"""Projected and model-estimated joint kinematics for technique review."""

import numpy as np

JOINTS = {
    'left_knee': (23, 25, 27), 'right_knee': (24, 26, 28),
    'left_elbow': (11, 13, 15), 'right_elbow': (12, 14, 16),
    'left_hip': (11, 23, 25), 'right_hip': (12, 24, 26),
    'left_shoulder': (23, 11, 13), 'right_shoulder': (24, 12, 14),
    'left_ankle': (25, 27, 31), 'right_ankle': (26, 28, 32),
}
SPORT_JOINTS = {
    'Football': ('knee', 'hip', 'ankle'),
    'Tennis': ('elbow', 'shoulder', 'hip'),
    'Athletics': ('knee', 'hip', 'ankle', 'elbow'),
    'Weightlifting': ('knee', 'hip', 'elbow', 'shoulder', 'ankle'),
    'Wrestling': ('knee', 'hip', 'shoulder'),
    'Badminton': ('elbow', 'shoulder', 'knee', 'ankle'),
    'Boxing': ('elbow', 'shoulder', 'hip'),
}
MIN_SAMPLES = 5
LANDMARK_THRESHOLD = .7


def angle(a, b, c):
    u, v = np.asarray(a) - b, np.asarray(c) - b
    denominator = np.linalg.norm(u) * np.linalg.norm(v)
    if not np.isfinite(denominator) or denominator < 1e-8:
        return None
    cosine = np.dot(u, v) / denominator
    if not np.isfinite(cosine):
        return None
    return float(np.degrees(np.arccos(np.clip(cosine, -1, 1))))


def extract_joints(image, world, width, height):
    projected, estimated = {}, {}
    for joint, indices in JOINTS.items():
        points = [image[index] for index in indices]
        if not all(
            point.visibility >= LANDMARK_THRESHOLD and point.presence >= LANDMARK_THRESHOLD
            and 0 <= point.x <= 1 and 0 <= point.y <= 1 for point in points
        ):
            continue
        value = angle(*[np.array([point.x * width, point.y * height]) for point in points])
        if value is None:
            continue
        projected[joint] = round(value, 1)
        if world:
            value = angle(*[np.array([world[index].x, world[index].y, world[index].z]) for index in indices])
            if value is not None:
                estimated[joint] = round(value, 1)
    return projected, estimated


def distribution(values, total):
    if len(values) < MIN_SAMPLES:
        return None
    low, median, high = np.percentile(values, [10, 50, 90])
    return {
        'samples': len(values), 'coverage_pct': round(100 * len(values) / total, 1),
        'p10': round(float(low), 1), 'median': round(float(median), 1), 'p90': round(float(high), 1),
    }


def review_moments(samples, joints, interval):
    candidates = []
    for first, second in zip(samples, samples[1:]):
        elapsed = second['t'] - first['t']
        if not 0 < elapsed <= 1.5 * interval:
            continue
        for joint in joints:
            if first.get(joint) is None or second.get(joint) is None:
                continue
            change = abs(second[joint] - first[joint])
            if change >= 10:
                candidates.append((change / elapsed, second['t'], joint, change))
    chosen = []
    for _, seconds, joint, change in sorted(candidates, reverse=True):
        if all(abs(seconds - item['seconds']) >= 1 for item in chosen):
            chosen.append({'seconds': seconds, 'joint': joint, 'change_degrees': round(change, 1)})
        if len(chosen) == 3:
            break
    return chosen


def summarize(samples, world_samples, sport, interval):
    joint_stats, paired = {}, {}
    for kind in SPORT_JOINTS[sport]:
        left, right = f'left_{kind}', f'right_{kind}'
        for key in (left, right):
            stats = distribution([sample[key] for sample in samples if sample.get(key) is not None], len(samples))
            if stats:
                stats['estimated_3d'] = distribution(
                    [sample[key] for sample in world_samples if key in sample], len(samples),
                )
                joint_stats[key] = stats
        differences = [
            abs(sample[left] - sample[right])
            for sample in samples if sample.get(left) is not None and sample.get(right) is not None
        ]
        stats = distribution(differences, len(samples))
        if stats:
            paired[kind] = stats
    return {
        'joints': joint_stats, 'paired': paired,
        'review_moments': review_moments(samples, joint_stats, interval),
        'sample_interval_seconds': round(interval, 3), 'minimum_samples': MIN_SAMPLES,
        'landmark_threshold': LANDMARK_THRESHOLD,
    }
