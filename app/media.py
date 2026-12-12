"""Create a private browser rendition with the same timeline used for analysis."""

import logging
import math
import shutil
import subprocess
import time
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryFile
from threading import BoundedSemaphore

import cv2

log = logging.getLogger('podium')
REVIEW_CLIP_SECONDS = 4
clip_encoder_slots = BoundedSemaphore(2)
VIDEO_TYPES = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.avi': 'video/x-msvideo',
    '.mkv': 'video/x-matroska',
    '.3gp': 'video/3gpp',
}


def browser_copy(source: Path) -> Path:
    return source.with_suffix('.playback.mp4')


def preparing_copy(source: Path) -> Path:
    return source.with_suffix('.preparing.mp4')


def remove_recording_files(source: Path) -> None:
    for path in (preparing_copy(source), browser_copy(source), source):
        path.unlink(missing_ok=True)


@lru_cache(maxsize=1)
def ffmpeg_binary():
    # The system binary is already included in the Docker image. The wheel supplies it on Windows.
    system = shutil.which('ffmpeg')
    if system:
        return system
    try:
        from imageio_ffmpeg import get_ffmpeg_exe

        return get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        return None


def encode_review_clip(source: Path, start: float) -> bytes:
    executable = ffmpeg_binary()
    if not executable or not clip_encoder_slots.acquire(blocking=False):
        raise ValueError('Clip encoder unavailable')
    try:
        result = subprocess.run(
            [executable, '-hide_banner', '-loglevel', 'error', '-xerror', '-nostdin',
             '-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm,avi',
             '-threads', '2', '-ss', f'{start:.3f}', '-i', str(source),
             '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1',
             '-t', str(REVIEW_CLIP_SECONDS), '-filter_threads', '2',
             '-vf', "fps=30,scale=w='min(960,iw)':h='min(540,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
             '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast',
             '-b:v', '1000k', '-maxrate', '1200k', '-bufsize', '1200k',
             '-c:a', 'aac', '-ac', '2', '-b:a', '64k', '-movflags', '+frag_keyframe+empty_moov',
             '-f', 'mp4', 'pipe:1'],
            capture_output=True, timeout=25, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
        if result.returncode or b'moof' not in result.stdout:
            raise ValueError('Clip encoding failed')
        return result.stdout
    except subprocess.TimeoutExpired as error:
        raise ValueError('Clip encoding timed out') from error
    finally:
        clip_encoder_slots.release()


def read_video_metadata(capture):
    fps = capture.get(cv2.CAP_PROP_FPS)
    frame_count = capture.get(cv2.CAP_PROP_FRAME_COUNT)
    width = capture.get(cv2.CAP_PROP_FRAME_WIDTH)
    height = capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
    if (
        not all(math.isfinite(value) for value in (fps, frame_count, width, height))
        or not 1 <= fps <= 240 or not 1 <= width <= 4096 or not 1 <= height <= 4096
        or frame_count < 1 or frame_count / fps > 180.5
    ):
        raise ValueError('Unsupported metadata. Use a video of up to 180 seconds, up to 4096 pixels on either side.')
    return fps, int(frame_count), int(width), int(height)


def prepare_video(source: Path, cancelled) -> Path:
    """Use the published copy or transcode into staging. Fall back to the source on encoder errors."""
    capture = cv2.VideoCapture(str(source))
    try:
        if not capture.isOpened():
            raise ValueError('Video could not be decoded. Try MP4 or WebM.')
        fps, _, _, _ = read_video_metadata(capture)
    finally:
        capture.release()
    published = browser_copy(source)
    if published.is_file():
        return published

    executable = ffmpeg_binary()
    if not executable:
        log.warning('FFmpeg unavailable. Using the original video stream.')
        return source
    target = preparing_copy(source)
    frame_rate = min(60, round(fps))
    filters = (
        f"fps={frame_rate}:start_time=0,"
        "scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1"
    )
    args = [
        executable, '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
        '-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm,avi', '-threads', '2',
        '-i', str(source), '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1',
        '-filter_threads', '2', '-vf', filters, '-t', '181',
        '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '23',
        '-maxrate', '2500k', '-bufsize', '5000k', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-af', 'apad', '-shortest',
        '-movflags', '+faststart', str(target),
    ]
    converted = False
    try:
        with TemporaryFile() as errors:
            process = subprocess.Popen(
                args, stdout=subprocess.DEVNULL, stderr=errors,
                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
            )
            try:
                deadline = time.monotonic() + 180
                while True:
                    if cancelled():
                        raise InterruptedError('Recording processing was cancelled.')
                    status = process.poll()
                    if status is not None:
                        converted = status == 0 and target.is_file() and target.stat().st_size > 0
                        if not converted:
                            errors.seek(0)
                            log.warning('Video conversion failed: %s', errors.read(500).decode(errors='replace').strip())
                        break
                    if time.monotonic() >= deadline:
                        log.warning('Video conversion timed out. Using the original video stream.')
                        break
                    try:
                        process.wait(timeout=.25)
                    except subprocess.TimeoutExpired:
                        pass
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()
    except OSError as error:
        if isinstance(error, InterruptedError):
            raise
        log.warning('Video conversion could not run: %s', error)
    finally:
        if not converted:
            target.unlink(missing_ok=True)
    return target if converted else source
