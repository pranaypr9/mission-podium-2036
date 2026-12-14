# MISSION PODIUM 2036
**From grassroots to global glory.**

A local sports technology platform for adult athletes, guardians, verified scouts and academies. It supports football, tennis, athletics, weightlifting, wrestling, badminton and boxing. Each sport has recording guidance and a set of joints for technique review.

## Quick start (Windows, macOS, Linux)

Install Python 3.11 (recommended). From the extracted project directory:

```sh
python -m venv .venv
```

Activate it: Windows PowerShell `.\.venv\Scripts\Activate.ps1`; macOS/Linux `source .venv/bin/activate`.

```sh
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000. No third-party API key or GPU is needed for the base video processing. SQLite and private local file storage are automatically initialized in `data/`.

### Enable AI pose estimation

Use Python 3.11 and install the MediaPipe runtime. If `models/pose_landmarker_lite.task` is missing, download it from Google's model registry with the included helper:

```sh
python -m pip install -r requirements-pose.txt
python -m scripts.fetch_model
```

Restart the server. `/api/health` reports whether the model file exists. Video reports show whether the pose runtime initialized and how much of the recording yielded usable observations. The processor samples roughly five frames per second and uses landmark visibility and presence thresholds for a single detected athlete. Scene-wide frame observations and the OpenCV person detector are available without the pose runtime. [Google Pose Landmarker documentation](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)

MediaPipe processes recordings locally. The installed MediaPipe distribution can send usage and performance metrics. Review the upstream privacy notice and configure worker network access according to your deployment's privacy policy. [MediaPipe privacy notice](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/web/vision/README.md#privacy-notice)

### Create an administrator and exercise scouting

In another terminal, from the project root with the same environment:

```sh
python -m scripts.create_admin
```

1. Register an adult athlete and upload a consented solo clip (MP4 recommended, max 150 MB and 180 seconds). The persistent job runs asynchronously inside the local server. Wait for the report in the browser.
2. Opt into discovery in Profile, then share the completed recording separately if desired.
3. Register a scout or academy with a different account. Until approved, that account cannot browse athlete profiles or videos.
4. Sign in as administrator; independently verify the organization, then mark it verified. This is a manual approval workflow, not automated credential verification.
5. Sign in as the scout. Search by sport/region, open an athlete passport, inspect shared evidence and send a trial invitation.
6. Sign in as the athlete to accept or decline. The scout can withdraw pending invitations. No emails, SMS, payments or external venue reservations are sent.

### Use the training and youth workspaces

- Open **Training** to save a coaching goal, log sessions, and record a daily recovery check-in. The local coach uses pose evidence and training history to select a review task. A pain or restriction entry in the latest check-in suppresses training suggestions.
- Endurance compares the current and previous seven-day windows for running, walking and cycling. Average pace is total logged time divided by total logged distance for sessions that include both. The training load chart covers 28 days and uses minutes multiplied by self-reported effort.
- Open **Olympic benchmarking** on an adult athlete account to compare a measured 100 m, 1,500 m or 5,000 m result with sourced men's and women's gold or bronze times from Paris 2024. The comparison reports a signed time difference from the historical mark. [World Athletics Paris 2024 results](https://worldathletics.org/competitions/olympic-games/the-xxxiii-the-olympic-games-7153115)
- Register as **Parent or legal guardian** using the adult's name and email. An administrator uses **Guardian verification** to record the outcome and reference of an independent identity and authority check. The adult then grants versioned consent. Each guardian account manages a private workspace for one youth athlete and attests that each upload shows only that athlete. The workspace cannot share recordings, appear in scout discovery or receive trials. Withdrawing consent or suspending verification removes the recordings, reports, training logs and recovery records from active storage. Guardian account details and the consent audit are retained.
- The header’s language selector switches the interface among English, Hindi and Tamil. The browser remembers the selection. User-entered text is displayed as provided.

### Review technique on the video

Open a recording from the athlete passport. Select **Prepare smaller video** on older reports to rebuild playback and analysis together. Older reports with no posture data offer **Add technique review**. The posture review is available in the recording owner's workspace.

Each sport starts with one technique playbook. Football uses a dribbling turn, tennis a forehand, athletics a sprint start, weightlifting a clean, wrestling a solo stance and entry, badminton a net lunge, and boxing a shadowboxing jab. Select the athlete segment that shows you. Choose a suggested moment or pause the video and select **Review this frame**. The suggestions use visible pose signals, such as leg separation or arm extension. They are candidate moments to review.

- New uploads receive a compact H.264 MP4 preview when encoding succeeds. The pose analysis uses that preview's frame clock. The original is kept, and the player offers retry and download if playback fails.
- Play at half or quarter speed or step through frames with **Previous frame** and **Next frame**. If the selected athlete leaves the frame, choose a visible athlete or use **Go to a frame with dots**.
- Blue dots show detected posture. **Review this frame** shows that pose in green immediately. **Play with green example** holds that reference against the tracked movement. Choose matching actions, phases, and camera views. These are visual comparisons for coach review.
- Football review separates **Shot** from **Dribbling turn**. Select the shot phase manually. Movement timestamps are available in the turn view and indicate pose changes.
- Select **Use this frame as reference** to compare another repetition with a pose from your own video. Mark two events to measure video time between them or place a point on equipment you can see. Reference selections and marks last while the report is open. Open **View measurements** for the original biomechanics report.

Short-window pose association can separate visible athletes into segments. Check the selected segment around overlaps or cuts. Full-match action recognition, automatic equipment or contact detection, and coach validation of the cues remain open. The overlays describe image-plane technique. Endurance is tracked through training logs, and injury-risk reduction would require separate evidence.

## Docker + PostgreSQL

The included compose file is a local deployment example, **not tested here**. Install Docker, copy `.env.example` to `.env`, set a strong URL-safe random database password, then run:

```sh
docker compose up --build -d
docker compose exec web python -m scripts.fetch_model
docker compose exec web python -m scripts.create_admin
docker compose restart web
```

Open http://127.0.0.1:8000. The service binds to loopback by design. For public deployment, configure a reverse proxy with HTTPS, `SECURE_COOKIES=1`, secrets management, upload limits and external rate limiting. Do not expose the raw Uvicorn port publicly. Use a single embedded worker; restarting resets interrupted jobs to queued. A separate DB-backed worker entry point exists (`python -m scripts.worker`, `EMBEDDED_WORKER=0` for web), but distributed lease recovery and durable object storage need implementation before scaling. Keep video and DB backups consistent. SQLite is intended for local single-process use. The `DATABASE_URL` can point to PostgreSQL with psycopg, but PostgreSQL has not been integration-tested here.

## Implemented and tested scope

- Responsive same-origin HTML/CSS/JavaScript website with athlete, scout/academy and administrator flows. This intentionally avoids a Node build step; it is not the originally proposed Next.js/React frontend.
- FastAPI API, SQLAlchemy persistence, password hashing (scrypt), expiring opaque session cookies, request-header CSRF defense, role checks, security headers and private recording access.
- Actual upload, decoding, persistent job queue, report generation and individual video sharing/deletion.
- OpenCV frame metadata, luminance, frame-change charts and a pretrained person detector. With MediaPipe, reports add projected 2D and model-estimated 3D angles, percentile summaries, same-frame left/right comparisons, and video review timestamps based on observed angle changes.
- Seven sport-specific recording workflows and joint-selection configurations. No sport-specific action, ball, racket, shuttle, barbell, punch or takedown classifier is claimed.
- Athlete passport as a persistent recording history; exposure-balanced discovery with no camera-quality or score threshold. Users opt in. Discovery sorts by least-recent view per scout then exposure count. Actual view requests are deduplicated within one hour. This is not a mathematically proven equal-opportunity guarantee; filters, scout behavior and limited demand still affect visibility.
- Manual organization verification and genuine in-platform trial invitations with accept/decline/withdraw states.
- All data starts empty; no fictional users or simulated metrics are loaded into production.

## Scientific boundaries and launch blockers

144p–4K refers to decoding support for compatible clips. Quality, camera position and occlusion affect which joints can be measured. Landmark coverage gives the fraction of frames with observations. Scene-level pixel change includes camera and background movement. Single-camera 3D values are model estimates. Independent comparison against reference measurements on representative athlete footage is still needed.

Training and recovery records are self-reported. Recovery monitoring supports symptom history and review with a healthcare professional. Olympic comparisons are historical and cover six track events across the two competition categories. The coach uses local pose inference and deterministic decision rules.

Before public launch, validate the measurements on representative sports footage and establish safeguarding and privacy procedures for the operating jurisdiction. Guardian verification is manual and requires an operator to perform the underlying checks. Additional launch work includes account verification and recovery, independent security review, retention and export policies, production storage and worker scaling, quotas, monitoring, backups, load testing and HTTPS.

## Sports network

Restart the application after updating. Startup creates the network tables alongside the existing accounts and recordings. Existing accounts start outside the network. Adult athletes can select **Home** and join. Admins must verify scouts, academies, coaches and sponsors before they can join. Guardian workspaces remain separate.

- **Home** shows updates from members. The For you feed gives extra weight to recent updates from connections, followed accounts and the same sport. Following and Latest offer alternative views.
- **My network** lets members find people, follow them and exchange connection requests. Accepted connections can message each other. Disconnecting prevents both members from accessing the thread until they reconnect. Open chats refresh every five seconds.
- **Opportunities** lets verified professionals post trials, jobs, tournaments, scholarships and sponsorships. Members can apply with their network profile or withdraw. Publishers can review applicants and close listings. Trial invitations remain separate.
- **Network profile** shows published highlights and achievements. Verified coaches can endorse connected athletes. Admins can verify or revoke achievement claims after reviewing evidence.
- **Performance Centre** handles video upload and analysis. Select **Post to network** on a completed report to publish the recording with a caption. This shares the video with all network members. Analysis and scout access remain separate. Making a recording private removes associated network posts and their interactions.
- **Pause network profile** hides activity until rejoining. Pausing retains data. Delete individual posts to remove them permanently.

### Explore and compete

On mobile use **Explore**. On larger screens use the second navigation row.

- **Reels** previews up to 30 seconds of a published recording. Open the original post to see the full recording. **Stories** expire from the network after 24 hours. Expiry hides the post and media but does not purge stored files.
- **Communities** groups the shared feed by sport. Join a sport to follow its discussions. Use **Saved** for private bookmarks. Include a hashtag or a member’s displayed @code in a post to link to a topic or profile.
- **Passport** supports network-specific portrait and cover images, a trophy cabinet, a QR code and a printable sports CV. Links require membership. A QR generated at 127.0.0.1 points back to the scanning device. Use a reachable deployment address for sharing across devices.
- **Road to 2036** tracks private milestones, consecutive training days, badges and tournament registrations. **Challenges** compares training days and completed practice recordings for the current week starting Monday in India. Counts measure participation. Joining the leaderboard shares district and weekly totals. Accepting a challenge shares totals with the other athlete.
- **Talent map** is an opt-in schematic by state or union territory. Organiser locations group opportunities. Leaving the map also leaves rankings. **Matches** uses sport and region. **Scout mode** compares shortlisted profiles, awards and published footage. Trial invitations require scouting visibility.
- **Offers** records sponsorship proposals and responses without payment processing. Verified organisers can add fixtures to tournament listings. Members register and cancel through **Tournaments**.
- **Messages** refreshes every two seconds while a thread is open. Typing, chat presence, read status and photo attachments are available to connected members. Notifications refresh every ten seconds while the app is visible.
- Report posts or profiles for admin review. Blocking removes the social connection, proposals and challenges and prevents network access between the two members. Manage blocks under **Privacy**. Review reports and suspend or restore network access in the admin workspace. Scouting and trial permissions remain separate.

### Training studio

Open a completed athlete recording in **Performance Centre**. Automatic highlights use detected review moments or the largest changes between frames. The latter can reflect camera motion. Ghost training overlays two attempts in the same sport with a manual time offset. Use a consistent camera position.

The recording assistant provides local answers using stored analysis. Optional AI ranking uses Ollama on the server at 127.0.0.1:11434 with `qwen2.5:0.5b`. The server checks for this model without downloading it. When enabled, the model chooses from recorded observations or verified achievements. Review the editable CV before printing. Raw video stays out of model prompts.

The network is designed for a small deployment. The feed and directory currently load all visible entries. Before a public rollout, add pagination, abuse controls, a media retention policy and storage limits.

## Tests

```sh
python -m pip install -r requirements-dev.txt
python -m pytest -q
node --check app/static/app.js
node --check app/static/features.js
node --check app/static/i18n.js
node --check app/static/network.js
```

The tests use a temporary SQLite database and synthetic 144p video. They cover video processing and sharing, scouting and trials, joint calculations, training and recovery, benchmark comparisons, and protection and deletion of youth records. See `VERIFICATION.md` for delivery-environment results.

## Source layout

- `app/main.py` – API, processing jobs, access control and scouting
- `app/analysis.py` – video analysis and optional pose model
- `app/biomechanics.py` – joint calculations, summary statistics and review timestamps
- `app/training.py`, `app/benchmarks.py`, `app/guardians.py` – training and recovery, Olympic references and guardian consent
- `app/db.py`, `app/security.py` – persistence and authentication
- `app/static/` – website frontend
- `scripts/` – administrator creation, model download and worker entry point
- `tests/` – automated tests
- `Dockerfile`, `compose.yaml` – container deployment configuration

API documentation: http://127.0.0.1:8000/docs (the mutation routes require `X-Podium-Request: 1`; the browser sends it automatically). Keep interactive API docs restricted or disabled in a public production setup. This is independently developed code, not an official IOC/SAI/Khelo India system.
