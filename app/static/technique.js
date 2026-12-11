'use strict';

const movementChecks = {
    'Forehand': 'Watch the racket-side arm before and after the swing. Compare two swings from the same angle.',
    'Sprint start': 'Watch the first few steps. Compare how your body rises as you run.',
    'Clean': 'Watch your feet as you receive the lift. Compare your position at the same point in the next lift.',
    'Solo stance and entry': 'Watch your hips as you lower and step forward. Compare that step in two attempts.',
    'Net lunge': 'Watch where your front foot lands, then look at your first step back.',
    'Shadowboxing jab': 'In shadowboxing, compare where your hands are before and after the jab.',
};

function techniquePlayer(id, technique) {
    return `<div class="pose-stage">
        <video id="report-recording" controls playsinline ${technique ? 'controlslist="nofullscreen" disablepictureinpicture' : ''} preload="metadata" src="/api/videos/${esc(id)}/file"></video>
        ${technique ? '<canvas id="pose-overlay" aria-hidden="true"></canvas>' : ''}
    </div><output id="video-playback-status" class="small playback-status" hidden></output>
    <div id="video-playback-recovery" class="row review-screen-tools" hidden>
        <button type="button" id="retry-video" class="secondary">${t('Retry video')}</button>
        <a class="button secondary" href="/api/videos/${esc(id)}/file?original=true&amp;download=true" download>${t('Download recording')}</a>
    </div>
    ${technique ? `<div class="stack review-screen-tools">
        <p class="small">${t('Blue follows the athlete. Pause and tap Review this frame to keep that pose in green while the video plays.')}</p>
        <div class="row">
            ${technique.tracks.length > 1 ? `<button type="button" id="pick-video-athlete" class="secondary" aria-pressed="false">${t('Select athlete on video')}</button>` : ''}
            <button type="button" id="inspect-frame">${t('Review this frame')}</button>
            <button type="button" id="fuller-green-example" class="secondary" hidden></button>
            <button type="button" id="play-green-example" class="secondary">${t('Play with green example')}</button>
            <button type="button" id="clear-green-example" class="ghost" hidden>${t('Clear reference')}</button>
            <button type="button" id="review-fullscreen" class="secondary">${t('Full screen review')}</button>
        </div>
        <output id="green-example-message" class="small">${t('Play with green example uses the current pose when you have no saved example.')}</output>
    </div>` : ''}`;
}

function setupVideoPlayback(id, owner, playback) {
    const video = document.querySelector('#report-recording');
    const status = document.querySelector('#video-playback-status');
    const recovery = document.querySelector('#video-playback-recovery');
    const retry = document.querySelector('#retry-video');
    let timer, resume = null, lastTime = 0;

    function clear() {
        clearTimeout(timer);
        status.hidden = true;
        recovery.hidden = true;
    }
    function show(message, actions = false) {
        status.textContent = t(message);
        status.hidden = false;
        recovery.hidden = !actions;
    }
    function loading() {
        if (video.error) return;
        clearTimeout(timer);
        timer = setTimeout(() => show('Video is loading. You can retry if it stays here.', true), 3500);
    }
    function failed() {
        clearTimeout(timer);
        const unsupported = [3, 4].includes(video.error?.code);
        show(unsupported ? 'This video could not play in your browser.' : 'Video stopped loading. Try again.', true);
        if (unsupported && owner && playback?.variant !== 'normalized' && !recovery.querySelector('[data-action]')) {
            recovery.insertAdjacentHTML('beforeend', btn('Prepare video again', 'analyse-technique:' + id));
        }
    }
    function metadataLoaded() {
        if (resume != null && Number.isFinite(video.duration) && resume < video.duration) video.currentTime = resume;
        resume = null;
    }
    retry.onclick = () => {
        resume = lastTime;
        clear();
        loading();
        video.load();
    };
    const listeners = {
        loadstart: loading, waiting: loading, stalled: loading, loadedmetadata: metadataLoaded,
        canplay: clear, playing: clear, error: failed,
        timeupdate: () => { if (!video.error) lastTime = video.currentTime; },
    };
    for (const [event, handler] of Object.entries(listeners)) video.addEventListener(event, handler);
    if (video.error) failed();
    else if (video.readyState < 2) loading();
    return () => {
        clearTimeout(timer);
        for (const [event, handler] of Object.entries(listeners)) video.removeEventListener(event, handler);
    };
}

function techniquePanel(report, id, owner) {
    const review = report.technique;
    if (!review || !report.pose_enabled) {
        return owner ? `<section class="card"><h3>${t('Technique review')}</h3>
            <p>${t(review ? 'The pose model was unavailable. Once it is ready, process the recording again.' :
                'Process this recording again to add posture overlays and sport-specific coaching cues.')}</p>
            ${btn('Add technique review', 'analyse-technique:' + id, 'primary')}</section>` : '';
    }
    return `<section class="card technique-review stack" id="technique-review">
        <div><h3>${t('Technique review')}</h3>
        <p class="small">${t('Choose the person to follow. Compare the same move from the same camera angle.')}</p></div>
        ${review.playbook.action === 'Dribbling turn' ? `<label>${t('Football action')}
            <select id="football-action"><option value="shot">${t('Shot')}</option>
            <option value="turn">${t('Dribbling turn')}</option></select>
        </label>` : ''}
        <div class="review-fields">
            <label>${t('Who to follow')}<select id="pose-track" ${review.tracks.length ? '' : 'disabled'}>
                ${review.tracks.length !== 1 ? `<option value="" disabled selected>${t('Choose athlete')}</option>` : ''}
                ${review.tracks.map(track => `<option value="${track.id}">${esc(t('Segment {number} · {start}s–{end}s', {
                    number: track.id, start: number(track.frames[0][0] / review.fps), end: number(track.frames.at(-1)[0] / review.fps),
                }))}</option>`).join('')}
            </select></label>
            <label>${t('Playback speed')}<select id="review-speed">
                <option value="1">1×</option><option value="0.5">½×</option><option value="0.25">¼×</option>
            </select></label>
        </div>
        <p class="small">${t('Choose the segment that follows you. A new segment can start when athletes overlap or leave the frame.')}</p>
        <div class="row review-controls">
            <button type="button" id="frame-back" class="secondary">${t('Previous frame')}</button>
            <button type="button" id="frame-next" class="secondary">${t('Next frame')}</button>
            <output id="review-time" aria-live="off"></output>
        </div>
        <div class="pose-legend">
            <span class="pose-current">${t('Blue · Your posture')}</span>
            <label class="check pose-target"><input id="show-correction" type="checkbox" checked> ${t('Green · Show reference')}</label>
        </div>
        <p class="small" id="correction-status"></p>
        ${review.stride > 1 ? `<p class="small">${t('Between measured frames, blue dots are interpolated.')}</p>` : ''}
        <div id="frame-athletes" class="row" hidden></div>
        <button type="button" id="nearest-pose" class="secondary" hidden>${t('Go to a frame with dots')}</button>
        ${review.playbook.action === 'Dribbling turn' ? '<p class="small" id="football-feet-status"></p>' : ''}
        <div>
            <h4>${t('Moments to watch')}</h4>
            <div class="row" id="technique-moments"></div>
        </div>
        ${review.playbook.action === 'Dribbling turn' ? `<div id="shot-review" class="stack">
            <p class="small">${t('Pause where the boot touches the ball. Tap Mark ball contact, then use Previous frame or Next frame.')}</p>
            <div class="row"><button type="button" id="mark-ball-contact" class="secondary">${t('Mark ball contact')}</button>
                <button type="button" id="clear-ball-contact" class="ghost" hidden>${t('Clear ball contact')}</button></div>
            <output id="shot-phase" class="small"></output>
        </div>` : ''}
        <div id="technique-cue" class="coach-message"></div>
        <details>
            <summary>${t('Compare with your own repetition')}</summary>
            <p class="small">${t('Choose a frame from the same action and camera view as your reference, then jump to another repetition. The green guide follows your selected reference.')}</p>
            <div class="row"><button type="button" id="mark-reference" class="secondary">${t('Use this frame as reference')}</button>
                <button type="button" id="clear-reference" class="ghost" hidden>${t('Clear reference')}</button></div>
            <output id="review-reference"></output>
        </details>
        <details>
            <summary>${t('Mark a timing comparison')}</summary>
            <p class="small">${t('Mark two visible events yourself, such as the opponent hit and your first step, or landing and recovery. The result is elapsed video time.')}</p>
            <div class="row"><button type="button" id="mark-start" class="secondary">${t('Mark start')}</button>
                <button type="button" id="mark-end" class="secondary">${t('Mark end')}</button></div>
            <output id="review-interval"></output>
            <p class="small">${t('You can also mark the ball, shuttle, bar or another visible point on a paused frame.')}</p>
            <div class="row"><button type="button" id="mark-point" class="secondary" aria-pressed="false">${t('Mark a point on the video')}</button>
                <button type="button" id="clear-point" class="ghost">${t('Clear this frame’s point')}</button></div>
            <output id="point-status"></output>
        </details>
    </section>`;
}

function framePose(frames, index, stride) {
    let low = 0, high = frames.length;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (frames[mid][0] < index) low = mid + 1;
        else high = mid;
    }
    const after = frames[low];
    if (after?.[0] === index) return after[1];
    const before = frames[low - 1];
    if (!before || !after || after[0] - before[0] > stride) return null;
    const mix = (index - before[0]) / (after[0] - before[0]);
    return before[1].map((p, i) => {
        const q = after[1][i];
        return p && q ? [p[0] + (q[0] - p[0]) * mix, p[1] + (q[1] - p[1]) * mix] : null;
    });
}

function alignedReference(reference, current, aspect) {
    const [shoulder, hip] = reference.anchor;
    if (!current?.[shoulder] || !current[hip]) return null;
    const axis = points => [
        (points[hip][0] - points[shoulder][0]) * aspect,
        points[hip][1] - points[shoulder][1],
    ];
    const [sx, sy] = axis(reference.points);
    const [cx, cy] = axis(current);
    const sourceSize = Math.hypot(sx, sy), targetSize = Math.hypot(cx, cy);
    const scale = targetSize / sourceSize;
    if (sourceSize < .035 || scale < .75 || scale > 1.33 ||
        sx * cx + sy * cy < sourceSize * targetSize * Math.cos(Math.PI / 4)) return null;
    const [x, y] = current[hip];
    const [oldX, oldY] = reference.points[hip];
    const shifted = reference.points.map(point => point && [point[0] + x - oldX, point[1] + y - oldY]);
    return shifted.some(point => point?.some(value => value < 0 || value > 1)) ? null : shifted;
}

function setupTechnique(review, saved) {
    if (!review) return;
    const panel = document.querySelector('#technique-review');
    const video = document.querySelector('#report-recording');
    const layout = video.closest('.review-layout');
    const fullscreen = layout.querySelector('#review-fullscreen');
    const fullerExample = layout.querySelector('#fuller-green-example');
    const playExample = layout.querySelector('#play-green-example');
    const clearExample = layout.querySelector('#clear-green-example');
    const exampleMessage = layout.querySelector('#green-example-message');
    const pickAthlete = layout.querySelector('#pick-video-athlete');
    const canvas = document.querySelector('#pose-overlay');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const byId = id => panel.querySelector('#' + id);
    const indices = new Map(review.landmarks.map((id, i) => [id, i]));
    const trackSelect = byId('pose-track');
    const action = byId('football-action');
    const toggle = byId('show-correction');
    const cue = byId('technique-cue');
    const fps = review.fps;
    let track = review.tracks.length === 1 ? review.tracks[0] : null;
    let selected = null;
    let callback = null;
    let start = null, end = null;
    let reference = null;
    let contactFrame = null;
    const shotReview = byId('shot-review');
    const shotPhase = byId('shot-phase');
    let presentedTime = null;
    const status = byId('correction-status');
    const frameAthletes = byId('frame-athletes');
    let athleteOptions = '';
    const nearestPose = byId('nearest-pose');
    const feetStatus = byId('football-feet-status');
    const feet = [[27, 29, 31], [28, 30, 32]];
    const markedPoints = new Map();
    const markButton = byId('mark-point');
    let picking = false;

    function athletesAt(frame) {
        return review.tracks.flatMap(candidate => {
            const pose = framePose(candidate.frames, frame, review.stride);
            if (!pose) return [];
            const hips = [pose[indices.get(23)], pose[indices.get(24)]].filter(Boolean);
            const anchor = hips.length ? [0, 1].map(axis => hips.reduce((sum, p) => sum + p[axis], 0) / hips.length) : null;
            return anchor ? [{candidate, anchor}] : [];
        });
    }

    function setPicking(enabled) {
        if (!pickAthlete) return;
        picking = enabled;
        pickAthlete.setAttribute('aria-pressed', enabled);
        canvas.classList.toggle('marking', enabled);
        if (!enabled) exampleMessage.textContent = '';
    }
    if (pickAthlete) pickAthlete.onclick = () => {
        if (!video.videoWidth || video.seeking) return;
        video.pause();
        const enabled = !picking;
        setMarking(false);
        setPicking(enabled);
        if (enabled) exampleMessage.textContent = t('Tap the gold circle on the athlete you want to follow.');
        draw();
    };

    function showFrameAthletes(frame) {
        const choices = [];
        for (const candidate of review.tracks) {
            if (candidate === track || frame < candidate.frames[0][0] || frame > candidate.frames.at(-1)[0]) continue;
            const pose = framePose(candidate.frames, frame, review.stride);
            if (!pose) continue;
            const torso = pose[indices.get(23)] || pose[indices.get(24)] || pose[indices.get(11)] || pose[indices.get(12)];
            if (torso) choices.push({candidate, x: torso[0]});
        }
        choices.sort((a, b) => a.x - b.x);
        const key = choices.map(({candidate, x}) => candidate.id + ':' + Math.floor(x * 3)).join(',');
        if (key === athleteOptions) return choices.length;
        athleteOptions = key;
        frameAthletes.hidden = !choices.length;
        frameAthletes.replaceChildren();
        for (const {candidate, x} of choices) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'secondary';
            const position = t(x < 1/3 ? 'Left side' : x < 2/3 ? 'Centre' : 'Right side');
            button.textContent = t('{position} · Segment {number}', {position, number: candidate.id});
            button.onclick = () => selectTrack(candidate.id);
            frameAthletes.append(button);
        }
        return choices.length;
    }

    function drawSkeleton(points, box, color, dashed) {
        const x = p => box.left + p[0] * box.width;
        const y = p => box.top + p[1] * box.height;
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineWidth = dashed ? 2 : 2.5;
        ctx.setLineDash(dashed ? [5, 4] : []);
        for (const [a, b] of review.edges) {
            const first = points[indices.get(a)], second = points[indices.get(b)];
            if (!first || !second) continue;
            ctx.beginPath();
            ctx.moveTo(x(first), y(first));
            ctx.lineTo(x(second), y(second));
            ctx.stroke();
        }
        ctx.setLineDash([]);
        for (const [index, p] of points.entries()) {
            if (!p) continue;
            const foot = feetStatus && feet.some(side => side.includes(review.landmarks[index]));
            const radius = foot ? (dashed ? 7 : 4.5) : (dashed ? 5.6 : 3.4);
            ctx.beginPath();
            ctx.arc(x(p), y(p), radius, 0, Math.PI * 2);
            if (foot && !dashed) {
                ctx.strokeStyle = '#10251e';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            if (dashed) ctx.stroke();
            else ctx.fill();
        }
    }

    const frameNumber = time => Math.floor(time * fps + .01);
    function shotCheckpoint(frame) {
        if (contactFrame == null) return 'Mark the frame where the boot touches the ball to review this kick.';
        if (frame === contactFrame) return 'Ball contact. Check where the boot meets the ball.';
        if (Math.abs(frame - contactFrame) > .5 * fps) return 'Move closer to the marked kick to review it.';
        return frame < contactFrame
            ? 'Before the kick. Look at where the foot you stand on lands.'
            : 'After the kick. Look at where the kicking leg goes next.';
    }
    function fittedVideo(width, height) {
        if (!video.videoWidth || !video.videoHeight || !width || !height) return null;
        const fit = Math.min(width / video.videoWidth, height / video.videoHeight);
        const fittedWidth = video.videoWidth * fit, fittedHeight = video.videoHeight * fit;
        return {width: fittedWidth, height: fittedHeight, left: (width - fittedWidth) / 2, top: (height - fittedHeight) / 2};
    }

    function draw(time = video.currentTime) {
        const width = video.clientWidth, height = video.clientHeight;
        const ratio = window.devicePixelRatio || 1;
        const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
        if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
        if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, width, height);
        const frame = frameNumber(time);
        if (shotPhase && !shotReview.hidden) {
            const hint = t(shotCheckpoint(frame));
            if (shotPhase.textContent !== hint) shotPhase.textContent = hint;
        }
        byId('review-time').textContent = t('Frame {frame} · {time}s', {frame: frame + 1, time: number(time, 2)});
        const box = fittedVideo(width, height);
        if (!box || video.seeking) return;
        const points = track && framePose(track.frames, frame, review.stride);
        const alternatives = showFrameAthletes(frame);
        nearestPose.hidden = !track || Boolean(points);
        let overlayMessage = 'Choose a reference frame to show the green outline.';
        if (points) {
            drawSkeleton(points, box, '#2587ff', false);
        } else {
            overlayMessage = alternatives ? 'Choose the athlete you want to follow on this frame.'
                : 'The body dots are unavailable at this moment.';
        }
        if (reference && toggle.checked) {
            const target = alignedReference(reference, points, review.aspect);
            drawSkeleton(target ?? reference.points, box, '#64ff87', true);
            overlayMessage = target ? 'Green holds the saved pose from {time}s.'
                : 'Green stays at its saved position from {time}s because it cannot be aligned here.';
        }
        const label = t(toggle.checked || !points ? overlayMessage : 'Green overlay is turned off.',
            {time: reference ? number(reference.frame / fps, 2) : ''});
        if (status.textContent !== label) status.textContent = label;
        if (picking) {
            ctx.setLineDash([]);
            ctx.strokeStyle = '#ffd15c';
            ctx.lineWidth = 4;
            for (const {anchor} of athletesAt(frame)) {
                ctx.beginPath();
                ctx.arc(box.left + anchor[0] * box.width, box.top + anchor[1] * box.height, 12, 0, 2 * Math.PI);
                ctx.stroke();
            }
        }
        if (feetStatus) {
            const labels = ['Left foot', 'Right foot'];
            const visibility = feet.map((side, index) => {
                const [ankle, heel, toe] = side.map(joint => points?.[indices.get(joint)]);
                const state = heel && toe ? 'Heel and toe visible' : ankle || heel || toe ? 'Partially visible' : 'Out of view or unclear';
                return t('{foot} · {state}', {foot: t(labels[index]), state: t(state)});
            }).join('  |  ');
            if (feetStatus.textContent !== visibility) feetStatus.textContent = visibility;
        }
        const marker = markedPoints.get(frame);
        if (marker) {
            ctx.beginPath();
            ctx.arc(box.left + marker[0] * box.width, box.top + marker[1] * box.height, 7, 0, 2 * Math.PI);
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#ffbd39';
            ctx.stroke();
        }
    }

    function seek(frame) {
        if (!Number.isFinite(video.duration)) return;
        video.pause();
        if (picking) setPicking(false);
        setMarking(false);
        const last = Math.max(0, Math.ceil(video.duration * fps) - 1);
        // Seek inside the requested frame. Rounded media timestamps can put
        // a seek near the leading boundary on the preceding frame.
        video.currentTime = Math.min(video.duration - .001, (Math.max(0, Math.min(last, frame)) + .5) / fps);
    }

    function showCue() {
        const frame = selected?.frame;
        const points = frame != null && track && framePose(track.frames, frame, review.stride);
        const checkpoint = action?.value === 'shot'
            ? 'Use the message next to Mark ball contact as you step through the kick.'
            : action?.value === 'turn'
                ? 'For a dribbling turn, compare the plant step and first step out of the turn at the same phase.'
                : movementChecks[review.playbook.action] ?? 'Compare the same phase of the movement in both frames.';
        const alreadyReference = reference?.frame === frame;
        cue.innerHTML = `<h4>${frame == null ? t('What to compare') : `${t('Selected frame')} · ${number(frame / fps, 2)}s`}</h4>
            <p>${t(frame != null && !points ? 'The body dots are unavailable at this moment.' : checkpoint)}</p>
            <p class="small">${t('Blue shows this frame. Green shows the frame you saved.')}</p>
            ${points && !alreadyReference ? `<button type="button" class="secondary" id="use-selected-reference">${t('Use this pose for comparison')}</button>` : ''}`;
        if (points && !alreadyReference) byId('use-selected-reference').onclick = () => setReference(frame);
    }

    function showMoments() {
        const destination = byId('technique-moments');
        destination.replaceChildren();
        if (action?.value === 'shot') {
            destination.textContent = t('Pause at the shot phase you want to review.');
            return;
        }
        if (!track?.moments.length) {
            destination.textContent = t('No clear automatic moments. You can choose a frame manually.');
            return;
        }
        for (const moment of track.moments) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'secondary';
            button.textContent = number(moment.frame / fps, 2) + ' s';
            button.setAttribute('aria-label', t('Review movement at {time}s', {time: number(moment.frame / fps, 2)}));
            button.onclick = () => {
                selected = {frame: moment.frame};
                showCue();
                seek(moment.frame);
            };
            destination.append(button);
        }
    }

    function selectTrack(id) {
        track = review.tracks.find(item => item.id === id);
        if (!track) return;
        trackSelect.value = track.id;
        video.pause();
        if (picking) setPicking(false);
        selected = null;
        resetContact();
        clearReference();
        showMoments();
        if (!framePose(track.frames, frameNumber(video.currentTime), review.stride)) seek(track.frames[0][0]);
        draw();
    }
    trackSelect.onchange = () => selectTrack(Number(trackSelect.value));
    if (action) action.onchange = () => {
        shotReview.hidden = action.value !== 'shot';
        selected = null;
        resetContact();
        clearReference();
        showMoments();
    };
    byId('review-speed').onchange = event => { video.playbackRate = Number(event.target.value); };
    byId('frame-back').onclick = () => seek(frameNumber(video.currentTime) - 1);
    byId('frame-next').onclick = () => seek(frameNumber(video.currentTime) + 1);
    const currentFrame = () => {
        const time = video.currentTime;
        return frameNumber(presentedTime != null && Math.abs(time - presentedTime) < 1 / fps ? presentedTime : time);
    };
    function resetContact() {
        contactFrame = null;
        if (shotReview) byId('clear-ball-contact').hidden = true;
    }
    if (shotReview) {
        byId('mark-ball-contact').onclick = () => {
            if (!video.videoWidth || video.seeking) return;
            video.pause();
            contactFrame = currentFrame();
            selected = {frame: contactFrame};
            byId('clear-ball-contact').hidden = false;
            showCue();
            draw();
        };
        byId('clear-ball-contact').onclick = () => {
            resetContact();
            showCue();
            draw();
        };
    }
    layout.querySelector('#inspect-frame').onclick = () => {
        video.pause();
        selected = {frame: currentFrame()};
        setReference(selected.frame, false);
    };
    toggle.onchange = () => draw();

    function clearReference() {
        reference = null;
        fullerExample.hidden = true;
        clearExample.hidden = true;
        exampleMessage.textContent = t('Play with green example uses the current pose when you have no saved example.');
        byId('review-reference').textContent = '';
        byId('clear-reference').hidden = true;
        showCue();
        draw();
    }
    byId('clear-reference').onclick = clearReference;
    clearExample.onclick = clearReference;
    function setReference(frame, openDetails = true) {
        video.pause();
        const points = track && framePose(track.frames, frame, review.stride);
        const anchor = [[11, 23], [12, 24]].map(side => side.map(joint => indices.get(joint)))
            .find(side => side.every(index => points?.[index]));
        fullerExample.hidden = true;
        if (openDetails) byId('mark-reference').closest('details').open = true;
        if (!anchor || !alignedReference({points, anchor}, points, review.aspect)) {
            clearReference();
            const message = t(track ? 'Choose a frame where a shoulder and hip on the same side are visible.'
                : 'Choose the athlete you want to follow on this frame.');
            byId('review-reference').textContent = message;
            exampleMessage.textContent = message;
            return false;
        }
        reference = {frame, points, anchor};
        clearExample.hidden = false;
        toggle.checked = true;
        const visible = points.filter(Boolean).length;
        exampleMessage.textContent = t('Green example saved at {time}s with {visible} of {total} points.', {
            time: number(frame / fps, 2), visible: number(visible), total: number(points.length),
        });
        if (visible < points.length) {
            const nearby = track.frames
                .filter(([index, pose]) => Math.abs(index - frame) <= .5 * fps &&
                    pose.filter(Boolean).length > visible && anchor.every(i => pose[i]) &&
                    alignedReference({points: pose, anchor}, points, review.aspect))
                .sort((a, b) => b[1].filter(Boolean).length - a[1].filter(Boolean).length ||
                    Math.abs(a[0] - frame) - Math.abs(b[0] - frame))[0];
            if (nearby) {
                fullerExample.hidden = false;
                fullerExample.textContent = t('Use fuller example at {time}s', {time: number(nearby[0] / fps, 2)});
                fullerExample.onclick = () => setReference(nearby[0]);
            }
        }
        byId('review-reference').textContent = t('Reference set at {time}s', {time: number(frame / fps, 2)});
        byId('clear-reference').hidden = false;
        showCue();
        draw();
        return true;
    }
    byId('mark-reference').onclick = () => setReference(currentFrame());
    nearestPose.onclick = () => {
        if (!track) return;
        const at = frameNumber(video.currentTime);
        const nearest = track.frames.reduce((best, [frame]) => Math.abs(frame - at) < Math.abs(best - at) ? frame : best, track.frames[0][0]);
        seek(nearest);
    };
    playExample.onclick = async () => {
        if (video.seeking || video.readyState < 2) {
            exampleMessage.textContent = t('Wait for the video frame to load, then try again.');
            return;
        }
        if (!reference && !setReference(currentFrame(), false)) return;
        if (!framePose(track.frames, frameNumber(video.currentTime), review.stride) || video.ended) {
            seek(reference.frame);
        }
        toggle.checked = true;
        try {
            await video.play();
            draw();
        } catch {
            exampleMessage.textContent = t('Press play on the video to begin the comparison.');
        }
    };

    function showInterval() {
        const output = byId('review-interval');
        const range = [start, end].map(value => value == null ? '—' : number(value, 2) + ' s').join(' → ');
        output.textContent = start != null && end != null && end >= start
            ? range + ' · ' + t('{time}s elapsed', {time: number(end - start, 2)})
            : range;
    }
    byId('mark-start').onclick = () => {
        video.pause();
        start = video.currentTime;
        end = null;
        showInterval();
    };
    byId('mark-end').onclick = () => {
        video.pause();
        end = video.currentTime;
        if (start != null && end < start) {
            byId('review-interval').textContent = t('Choose an end after the start.');
            return;
        }
        showInterval();
    };
    function setMarking(enabled) {
        markButton.setAttribute('aria-pressed', enabled);
        canvas.classList.toggle('marking', enabled);
    }
    markButton.onclick = () => {
        if (!video.videoWidth || video.seeking) return;
        video.pause();
        if (picking) setPicking(false);
        const enabled = markButton.getAttribute('aria-pressed') !== 'true';
        setMarking(enabled);
        byId('point-status').textContent = enabled ? t('Click the point in the paused video.') : '';
    };
    canvas.onclick = event => {
        if (!canvas.classList.contains('marking')) return;
        const rect = canvas.getBoundingClientRect();
        const box = fittedVideo(rect.width, rect.height);
        if (!box) return;
        const x = (event.clientX - rect.left - box.left) / box.width;
        const y = (event.clientY - rect.top - box.top) / box.height;
        if (x < 0 || x > 1 || y < 0 || y > 1) return;
        if (picking) {
            const candidates = athletesAt(currentFrame()).map(({candidate, anchor}) => ({
                candidate, distance: Math.hypot((x - anchor[0]) * box.width, (y - anchor[1]) * box.height),
            })).sort((a, b) => a.distance - b.distance);
            if (candidates[0]?.distance <= 24 &&
                (!candidates[1] || candidates[1].distance - candidates[0].distance >= 8)) {
                selectTrack(candidates[0].candidate.id);
            } else {
                exampleMessage.textContent = t('Choose a clear frame, then tap the gold circle on your athlete.');
            }
            return;
        }
        markedPoints.set(frameNumber(video.currentTime), [x, y]);
        setMarking(false);
        byId('point-status').textContent = t('Point marked on this frame.');
        draw();
    };
    byId('clear-point').onclick = () => {
        markedPoints.delete(frameNumber(video.currentTime));
        byId('point-status').textContent = '';
        setMarking(false);
        draw();
    };

    function animate() {
        if (!video.requestVideoFrameCallback || video.paused || callback !== null) return;
        callback = video.requestVideoFrameCallback((_, metadata) => {
            callback = null;
            presentedTime = metadata.mediaTime;
            draw(metadata.mediaTime);
            animate();
        });
    }
    const redraw = () => draw();
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(redraw) : null;
    if (resize) resize.observe(video);
    else window.addEventListener('resize', redraw);
    const events = ['loadedmetadata', 'seeked', 'pause'];
    if (!video.requestVideoFrameCallback) events.push('timeupdate');
    for (const event of events) video.addEventListener(event, redraw);
    const seeking = () => {
        presentedTime = null;
        draw();
    };
    video.addEventListener('seeking', seeking);
    video.addEventListener('play', animate);
    let expanded = false;
    function fullscreenChanged() {
        fullscreen.textContent = t(expanded || document.fullscreenElement === layout ? 'Exit full screen' : 'Full screen review');
        redraw();
    }
    function setExpanded(value) {
        expanded = value;
        layout.classList.toggle('review-expanded', value);
        document.body.classList.toggle('review-expanded-page', value);
        fullscreenChanged();
    }
    function exitExpanded(event) {
        if (event.key === 'Escape' && expanded) setExpanded(false);
    }
    fullscreen.onclick = async () => {
        if (expanded) return setExpanded(false);
        try {
            if (document.fullscreenElement === layout) await document.exitFullscreen();
            else if (layout.requestFullscreen) await layout.requestFullscreen();
            else setExpanded(true);
        } catch {
            setExpanded(true);
        }
    };
    // Intercept double-click so the review panel and canvas stay with the video.
    video.ondblclick = event => {
        event.preventDefault();
        fullscreen.click();
    };
    document.addEventListener('fullscreenchange', fullscreenChanged);
    document.addEventListener('keydown', exitExpanded);
    if (saved) {
        track = review.tracks.find(candidate => candidate.id === saved.track) ?? track;
        if (track) trackSelect.value = track.id;
        if (action && saved.action) action.value = saved.action;
        contactFrame = saved.contact ?? null;
        if (shotReview) byId('clear-ball-contact').hidden = contactFrame == null;
        video.playbackRate = saved.speed;
        byId('review-speed').value = saved.speed;
        selected = saved.selected;
        if (saved.reference != null) setReference(saved.reference, false);
        toggle.checked = saved.showReference;
    }
    if (shotReview) shotReview.hidden = action.value !== 'shot';
    showMoments();
    showCue();
    showInterval();
    draw();
    return {snapshot: () => ({
        track: track?.id, selected, reference: reference?.frame, action: action?.value, contact: contactFrame,
        speed: video.playbackRate, showReference: toggle.checked,
    }), cleanup: () => {
        if (resize) resize.disconnect();
        else window.removeEventListener('resize', redraw);
        for (const event of events) video.removeEventListener(event, redraw);
        video.removeEventListener('seeking', seeking);
        video.removeEventListener('play', animate);
        document.removeEventListener('fullscreenchange', fullscreenChanged);
        document.removeEventListener('keydown', exitExpanded);
        if (expanded) setExpanded(false);
        if (document.fullscreenElement === layout) document.exitFullscreen().catch(() => {});
        if (callback !== null) video.cancelVideoFrameCallback(callback);
    }};
}
