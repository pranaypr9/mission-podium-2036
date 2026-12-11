import urllib.request, pathlib, hashlib
path=pathlib.Path('models/pose_landmarker_lite.task'); path.parent.mkdir(exist_ok=True)
url='https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
print('Review the model terms before use: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker')
urllib.request.urlretrieve(url,path.with_suffix('.tmp')); path.with_suffix('.tmp').replace(path)
print('Downloaded',path,'SHA256:',hashlib.sha256(path.read_bytes()).hexdigest())
