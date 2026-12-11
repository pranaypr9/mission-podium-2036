# Delivery verification

## Version 0.4 playback and technique review

- All 19 pytest tests passed. They cover video processing, seven sport-specific motion checks, track switching and gaps, reprocessing, synchronized playback files, access rules, sharing and deletion, training and recovery, and the original role and trial workflows.
- Chrome at 390 px uploaded a synthetic AVI under each of the seven sports, opened every report, and played the generated MP4 preview. Each report identified its preview as synchronized and each preview served an HTTP range response. The pose model was disabled for this fixture to also check the unavailable-pose message.
- Chrome played the existing football and badminton recordings using a read-only report fixture. Both passed overlay and frame-step checks, recovery from an injected temporary media failure, fullscreen, and preserving the timestamp, athlete and green reference while switching to Hindi and Tamil. The reviewed layouts fit at 320 and 390 px.
- A copy of the real badminton sample went from 32.5 MB to approximately 1 MB after encoding. Compression varies by clip. The football shooter remained tracked in the tested clip after reanalysis with the stricter association rules.
- The green outline shows a user-selected reference. The tests establish playback, visible pose comparison, and scoped motion checks. Coach-validated technique scoring and accuracy testing on representative footage remain open.

## Automated checks

- Python compilation passed for `app/` and `scripts/`. Node syntax checks passed for all three frontend scripts.
- The previous release's seven pytest tests passed against temporary SQLite storage. They cover the original adult athlete, scout and administrator flows, video processing across all seven sports, joint math and missing observations, logged pace and workload, recovery and coaching, historical benchmarks, and guardian access and deletion.
- A copy of the existing SQLite database started successfully with the new tables and preserved the existing user, video and trial counts.

## Browser and model

- Headless Chrome and Playwright completed adult registration, a report upload, the pose report and coach link, a running session with calculated pace, a recovery hold, a Paris 2024 time comparison, switching languages, and a 390 px Tamil layout check.
- A separate browser session verified a guardian, then exercised consent, opening the private workspace and withdrawal. Automated API tests confirmed denied scout access and deletion from active storage.
- MediaPipe processed a synthetic clip made from Google's public sample image. The report contained eight usable projected and estimated 3D joints across 15 sampled frames. [MediaPipe sample image](https://storage.googleapis.com/mediapipe-assets/pose.jpg)

## Release limits

Real-athlete accuracy, clinical validation, independent security and safeguarding reviews, PostgreSQL and Docker deployment remain unverified. The benchmark data covers three track distances across the men's and women's Paris 2024 finals.
