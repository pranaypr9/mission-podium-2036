FROM python:3.11-slim
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends libglib2.0-0 libgl1 ffmpeg && rm -rf /var/lib/apt/lists/*
COPY requirements*.txt ./
RUN pip install --no-cache-dir -r requirements-pose.txt
RUN useradd --create-home podium && mkdir -p /srv/data /srv/models && chown -R podium:podium /srv
COPY --chown=podium:podium app app
COPY --chown=podium:podium scripts scripts
USER podium
ENV DATA_DIR=/srv/data POSE_MODEL=/srv/models/pose_landmarker_lite.task PYTHONUNBUFFERED=1
EXPOSE 8000
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000","--workers","1"]
