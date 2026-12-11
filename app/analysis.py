"""Video-derived observations; no athletic rating or medical inference."""
import os, math
from pathlib import Path
import cv2
import numpy as np
from .biomechanics import JOINTS, angle as angle, extract_joints, summarize
from .media import read_video_metadata
from .technique import PoseTracks

SPORTS = {
 'Football': ('Single-athlete footwork drill','Full-body view; use a stable camera. Match event and ball metrics are not supported.'),
 'Tennis': ('Groundstroke or serve shadow drill','Film one athlete side-on with the full body visible. Ball and racket tracking are not supported.'),
 'Athletics': ('Running or event technique clip','Use a fixed camera and one athlete; event times and distances require independently verified measurements.'),
 'Weightlifting': ('Lift technique clip','Film from the side, with the full body visible. Load and bar trajectory are not inferred.'),
 'Wrestling': ('Solo stance or footwork drill','Record a solo drill. Multi-athlete grappling is not supported by pose measurements.'),
 'Badminton': ('Shadow footwork or stroke drill','Film one athlete with the full body visible. Shuttle and racket metrics are not supported.'),
 'Boxing': ('Shadowboxing technique clip','Film solo shadowboxing with the full body visible. Punch force, impact and injury risk are not inferred.'),
}

def pose_engine(num_poses=4):
    path=Path(os.environ.get('POSE_MODEL','models/pose_landmarker_lite.task'))
    if not path.is_file(): return None, None, 'Model weights not installed'
    try:
        import mediapipe as mp
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        opts=vision.PoseLandmarkerOptions(base_options=python.BaseOptions(model_asset_path=str(path)),running_mode=vision.RunningMode.VIDEO,num_poses=num_poses,min_pose_detection_confidence=.6,min_pose_presence_confidence=.6,min_tracking_confidence=.6)
        return vision.PoseLandmarker.create_from_options(opts), mp, None
    except Exception:
        return None,None,'Pose runtime could not initialize; check server logs and dependencies.'

def analyze(path, sport, *, cancelled=None, solo_only=False):
    if sport not in SPORTS: raise ValueError('Unsupported sport')
    cap=cv2.VideoCapture(str(path))
    try:
        if not cap.isOpened():
            raise ValueError('Video could not be decoded. Try MP4 or WebM.')
        fps, count, w, h = read_video_metadata(cap)
    except ValueError:
        cap.release()
        raise
    # Run inference on each frame of short clips so quick movements are measured
    # directly. Cap work on longer recordings and keep summary metrics sparse.
    pose_stride = 1 if count <= 720 else max(1, math.ceil(fps / 12))
    stride = min(max(1, count - 1), pose_stride * max(1, round(fps / (5 * pose_stride))))
    pose, mp, pose_error = pose_engine(2 if solo_only else 4)
    tracks = PoseTracks(w, h, pose_stride)
    samples=[]; prev=None; i=0; last_ms=-1
    pose_rows=[]; world_samples=[]; brightness=[]; sharpness=[]; motion=[]; hog_seen=[]
    # OpenCV's built-in pretrained linear SVM person detector provides a real
    # fallback visibility cue, not identity or athletic performance.
    hog=cv2.HOGDescriptor(); hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
    try:
        while i<count:
            if cancelled and i % (stride * 5) == 0 and cancelled():
                raise ValueError('Recording consent was withdrawn.')
            ok=cap.grab()
            if not ok: break
            metric_frame = i % stride == 0
            if not metric_frame and (pose is None or i % pose_stride):
                i+=1; continue
            ok,frame=cap.retrieve()
            if not ok: break
            if frame is None: break
            frame_index = i
            t=i/fps; i+=1
            scale=min(1.,640/max(frame.shape[:2])); small=cv2.resize(frame,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA) if scale<1 else frame
            res = None
            if pose is not None and frame_index % pose_stride == 0:
                rgb=cv2.cvtColor(small,cv2.COLOR_BGR2RGB); ms=max(last_ms+1,round(t*1000)); last_ms=ms
                res=pose.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(rgb)),ms)
                if not solo_only or len(res.pose_landmarks) == 1:
                    tracks.add(frame_index, res.pose_landmarks)
            if not metric_frame:
                continue
            gray=cv2.cvtColor(small,cv2.COLOR_BGR2GRAY)
            b=float(gray.mean()); sh=float(cv2.Laplacian(gray,cv2.CV_64F).var()); brightness.append(b); sharpness.append(sh)
            m=None
            if prev is not None and prev.shape == gray.shape:
                # Global pixel change, intentionally NOT attributed to an athlete.
                m=float(np.mean(cv2.absdiff(gray,prev)))/255*100; motion.append(m)
            prev=gray
            if len(samples)%5==0 and small.shape[0]>=128 and small.shape[1]>=64:
                boxes,_=hog.detectMultiScale(small,winStride=(8,8),padding=(8,8),scale=1.08)
                hog_seen.append(bool(len(boxes)))
            row = dict.fromkeys(JOINTS)
            row.update(t=round(t, 3), motion=None if m is None else round(m, 3))
            # Preserve the single-athlete semantics of the scientific report.
            if res is not None and len(res.pose_landmarks)==1:
                hh, ww = small.shape[:2]
                world = res.pose_world_landmarks[0] if len(res.pose_world_landmarks) == 1 else None
                projected, estimated = extract_joints(res.pose_landmarks[0], world, ww, hh)
                if projected:
                    row.update(projected)
                    pose_rows.append(row)
                    world_samples.append(estimated)
            samples.append(row)
    finally:
        cap.release()
        if pose is not None: pose.close()
    if len(samples)<2: raise ValueError('Not enough decodable video frames.')
    metrics=[]
    def metric(label,value,unit,method): metrics.append(dict(label=label,value=value,unit=unit,method=method))
    metric('Source resolution',f'{w} × {h}','px','Decoder metadata')
    metric('Source frame rate',round(fps,2),'fps','Decoder metadata; may be nominal for variable-rate video')
    metric('Clip duration',round(count/fps,2),'s','Frame count / nominal FPS')
    metric('Mean frame brightness',round(float(np.mean(brightness)),1),'/255','Mean grayscale intensity')
    metric('Mean frame change',round(float(np.mean(motion)),2) if motion else None,'%','Mean absolute pixel intensity difference; includes camera and background movement')
    metric('Pose observation coverage',round(100*len(pose_rows)/len(samples),1) if pose else None,'%','Share of sampled frames with at least one visible joint; NOT accuracy or confidence')
    metric('Person detector positive frames',round(100*sum(hog_seen)/len(hog_seen),1) if hog_seen else None,'%','Pretrained HOG/SVM; sparse frame sampling; detection rate is not accuracy or identity confirmation')
    joint_keys={'Football':('left_knee','right_knee','left_hip','right_hip'),'Tennis':('left_elbow','right_elbow','left_hip','right_hip'),'Athletics':('left_knee','right_knee','left_hip','right_hip'),'Weightlifting':('left_knee','right_knee','left_hip','right_hip','left_elbow','right_elbow'),'Wrestling':('left_knee','right_knee','left_hip','right_hip'),'Badminton':('left_elbow','right_elbow','left_knee','right_knee'),'Boxing':('left_elbow','right_elbow','left_hip','right_hip')}[sport]
    for k in joint_keys:
        vals=[r[k] for r in pose_rows if r[k] is not None]
        if len(vals)>=5: metric(k.replace('_',' ').title()+' observed angle range',f'{min(vals):.1f}–{max(vals):.1f}','°',f'2D projected angle; {len(vals)} sampled frames; not lab-validated')
    guidance=[SPORTS[sport][1]]
    if h<360 or w<360: guidance.append('Low-resolution clip: move closer and keep the full body in frame. Small equipment may not be observable.')
    if np.mean(brightness)<50: guidance.append('Footage is dark; try diffuse daylight for the next recording.')
    if pose_error: guidance.append(pose_error.rstrip('.')+'. Only video-level observations are available.')
    elif len(pose_rows)/len(samples)<.5: guidance.append('Limited pose coverage. Try a single-athlete, stable, unobstructed view.')
    return {'sport':sport,'mode':SPORTS[sport][0],'metrics':metrics,'samples':samples,'guidance':guidance,'pose_enabled':pose is not None,'validation':'No calibrated accuracy or clinical validation. Review measurements with a coach and use consistent camera framing.','sampled_frames':len(samples),'sharpness_proxy':round(float(np.mean(sharpness)),1),
            'biomechanics': summarize(samples, world_samples, sport, stride / fps),
            'technique': tracks.report(sport, fps)}
