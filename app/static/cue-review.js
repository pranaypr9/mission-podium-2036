'use strict';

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


function recordingPlayer(id, owner) {
    return `<div class="clip-stage">
        <video id="report-recording" controls playsinline preload="metadata" src="/api/videos/${esc(id)}/file"></video>
        ${owner ? '<canvas id="clip-focus" aria-hidden="true"></canvas>' : ''}
    </div>
    <output id="video-playback-status" class="small playback-status" hidden></output>
    <div id="video-playback-recovery" class="row review-screen-tools" hidden>
        <button type="button" id="retry-video" class="secondary">${t('Retry video')}</button>
        <a class="button secondary" href="/api/videos/${esc(id)}/file?original=true&amp;download=true" download>${t('Download recording')}</a>
    </div>`;
}

const clipCues = {
    Football: ['Foot movement', 'Watch where your standing foot lands. Then watch your kicking leg swing through.', 'Practise a slow kick. Put your standing foot beside the ball and let your kicking leg finish the swing.', 'plant'],
    Tennis: ['Racket arm', 'Watch your racket-side arm as you swing and finish.', 'Use a slow shadow forehand. Turn first, swing through, then finish without forcing the elbow straight.', 'follow_through'],
    Athletics: ['First steps', 'Watch your first few steps and how your body rises.', 'Film a few short starts from the side. Rehearse the first steps at a comfortable effort and let your torso rise gradually.', 'acceleration'],
    Weightlifting: ['Receiving position', 'Watch where your feet land and how steadily you receive the lift.', 'With your coach, rehearse the receiving position with a light practice implement before attempting another lift.', 'catch'],
    Wrestling: ['Stance and entry', 'Watch how your hips lower just before you step.', 'Rehearse a slow stance-to-entry movement without a partner. Pause briefly at the lowest position.', 'penetration'],
    Badminton: ['Lunge and recovery', 'Watch where your front foot lands, then look at your first step back.', 'Practise a slow shadow lunge to a close target. Land in balance, then push back toward your starting position.', 'landing'],
    Boxing: ['Jab and guard', 'Watch both hands as the arm extends and returns.', 'Rehearse slow single jabs in shadowboxing and pause briefly to check your hand positions.', 'guard'],
};

function cueReviewPanel() {
    return `<section class="card stack clip-review">
        <div><h3>${t('Watch and improve')}</h3>
            <p class="small">${t('Watch a short clip, then try one thing on your next attempt.')}</p></div>
        <div id="clip-moments" class="stack"></div>
        <div class="row">
            <button type="button" id="use-clip-time" class="secondary" disabled>${t('Use this moment')}</button>
            <button type="button" id="expand-clip-review" class="secondary">${t('Full screen review')}</button>
        </div>
        <div id="clip-active" class="stack" hidden></div>
        <output id="clip-status" class="small" role="status"></output>
        <details id="compare-recording">
            <summary>${t('Compare another recording')}</summary>
            <p class="small">${t('Choose another attempt of the same move from the same camera angle.')}</p>
            <div class="stack" id="compare-options"></div>
        </details>
    </section>`;
}

function setupCueReview(recording, saved) {
    const video = document.querySelector('#report-recording');
    const canvas = document.querySelector('#clip-focus');
    const panel = document.querySelector('.clip-review');
    const layout = panel.closest('.review-layout');
    const moments = recording.coaching?.moments || [];
    const [label, watch, tryNext, audioKey] = clipCues[recording.sport];
    const active = panel.querySelector('#clip-active');
    const status = panel.querySelector('#clip-status');
    const chooseTime = panel.querySelector('#use-clip-time');
    const expand = panel.querySelector('#expand-clip-review');
    const comparison = panel.querySelector('#compare-recording');
    const events = new AbortController();
    const listen = (el, event, callback) => el.addEventListener(event, callback, {signal: events.signal});
    let selected = saved?.selected ?? null;
    let bounds = null;
    let audio;
    let utterance;
    let compared;
    let comparisonRequest;
    let fullscreen = false;
    let clipTimer;
    const ctx = canvas.getContext('2d');
    const overlay = new OverlayRenderer(ctx);

    const prompt = recording.playback?.synchronized === false
        ? 'Use the video controls to choose a moment. Prepare the recording again for suggestions.'
        : 'No clear moment found. Pause the video where you want to look, then tap Use this moment.';
    panel.querySelector('#clip-moments').innerHTML = moments.length ? `<div>
        <h4>${t(label)}</h4><div class="row">${moments.map((moment, index) =>
            `<button type="button" class="secondary" data-clip="${index}" aria-pressed="false">${t('Watch at {seconds} s', {seconds: number(moment.seconds, 1)})}</button>`
        ).join('')}</div></div>` : `<p class="small">${t(prompt)}</p>`;

    function highlight() {
        overlay.clear();
        if (!selected?.focus || !video.videoWidth || video.seeking || !video.paused ||
            Math.abs(video.currentTime - selected.seconds) > .045 || document.fullscreenElement === video) return;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;
        canvas.width = width;
        canvas.height = height;
        const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
        const imageWidth = video.videoWidth * scale;
        const imageHeight = video.videoHeight * scale;
        const [x, y] = selected.focus;
        const focus = {x: (width - imageWidth) / 2 + x * imageWidth, y: (height - imageHeight) / 2 + y * imageHeight};
        const radius = Math.max(13, Math.min(imageWidth, imageHeight) * .045);
        overlay.drawCircle(focus, {radius: radius + 2, color: '#302008'});
        overlay.drawCircle(focus, {radius, color: '#ffcc58'});
    }

    const resize = new ResizeObserver(highlight);
    resize.observe(canvas);
    function renderSelection() {
        if (!selected) return;
        status.textContent = '';
        active.hidden = false;
        active.innerHTML = `<div class="clip-tip">
            <h4>${t('What to watch')}</h4><p>${t(watch)}</p>
            <h4>${t('Try this next')}</h4><p>${t(tryNext)}</p>
        </div>
        <div class="row">
            <button type="button" data-clip-command="replay">${t('Play clip again')}</button>
            <button type="button" data-clip-command="slow" class="secondary">${t('Play slowly')}</button>
            <button type="button" data-clip-command="pause" class="secondary">${t('Pause at the moment')}</button>
            <button type="button" data-clip-command="speak" class="secondary">${t('Listen to cue')}</button>
            ${recording.coaching?.export ? `<button type="button" data-clip-command="download" class="secondary">${t('Save clip')}</button>` : ''}
        </div>`;
        panel.querySelectorAll('[data-clip]').forEach(button => {
            button.setAttribute('aria-pressed', String(moments[Number(button.dataset.clip)]?.seconds === selected.seconds && !selected.manual));
        });
        highlight();
    }

    function clipBounds() {
        const start = Math.max(0, Math.min(selected.seconds - 2, video.duration - 4));
        return {start, end: Math.min(video.duration, start + 4)};
    }

    function limitPlayback() {
        clearTimeout(clipTimer);
        if (!bounds || video.paused || video.seeking) return;
        if (video.currentTime < bounds.start - .05 || video.currentTime >= bounds.end - .02) {
            if (video.currentTime >= bounds.end - .02 && video.currentTime <= bounds.end + .3) video.pause();
            bounds = null;
            return;
        }
        clipTimer = setTimeout(limitPlayback, Math.max(16, (bounds.end - video.currentTime) * 1000 / video.playbackRate));
    }

    function whenReady(callback) {
        if (video.readyState >= 1) {
            if (Number.isFinite(video.duration)) callback();
        } else listen(video, 'loadedmetadata', function loaded() {
            video.removeEventListener('loadedmetadata', loaded);
            if (Number.isFinite(video.duration)) callback();
        });
    }

    let playRequest = 0;
    function playClip(rate) {
        const request = ++playRequest;
        whenReady(() => {
            if (request !== playRequest) return;
            bounds = clipBounds();
            video.playbackRate = rate;
            video.currentTime = bounds.start;
            video.play().catch(error => {
                if (error.name !== 'AbortError') status.textContent = t('Tap play on the video to start the clip.');
            });
        });
    }

    function stopCue() {
        audio?.pause();
        if (utterance) window.speechSynthesis.cancel();
        audio = null;
        utterance = null;
    }

    async function playCue() {
        stopCue();
        const player = new Audio(`/static/audio/cues/${recording.sport.toLowerCase()}/${locale}/${audioKey}.mp3`);
        audio = player;
        try {
            await player.play();
        } catch {
            if (audio !== player) return;
            if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
                status.textContent = t('Audio is unavailable on this device.');
                return;
            }
            utterance = new SpeechSynthesisUtterance(t(tryNext));
            utterance.lang = {en: 'en-IN', hi: 'hi-IN', ta: 'ta-IN'}[locale];
            utterance.onerror = event => {
                if (!['interrupted', 'canceled'].includes(event.error)) status.textContent = t('Audio is unavailable on this device.');
            };
            window.speechSynthesis.speak(utterance);
        }
    }

    async function downloadClip(button) {
        button.disabled = true;
        status.textContent = t('Preparing your clip…');
        try {
            const {start} = clipBounds();
            const response = await fetch(`/api/videos/${encodeURIComponent(recording.id)}/clip?start=${start}`, {signal: events.signal});
            if (!response.ok) throw new Error();
            const url = URL.createObjectURL(await response.blob());
            const link = document.createElement('a');
            link.href = url;
            link.download = 'technique-clip.mp4';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            status.textContent = '';
        } catch {
            if (!events.signal.aborted) status.textContent = t('Could not save this clip. Try again.');
        } finally {
            button.disabled = false;
        }
    }

    listen(panel, 'click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.hasAttribute('data-clip')) {
            selected = moments[Number(button.dataset.clip)];
            renderSelection();
            playClip(1);
        }
        if (button === chooseTime) {
            video.pause();
            bounds = null;
            selected = {seconds: video.currentTime, manual: true};
            renderSelection();
            playClip(1);
        }
        const command = button.dataset.clipCommand;
        if (command === 'replay') playClip(1);
        if (command === 'slow') playClip(.5);
        if (command === 'pause') {
            ++playRequest;
            bounds = null;
            video.pause();
            whenReady(() => {
                video.currentTime = Math.max(0, Math.min(selected.seconds, video.duration - .001));
                highlight();
            });
        }
        if (command === 'speak') playCue();
        if (command === 'download' && video.readyState >= 1) downloadClip(button);
    });

    function setExpanded(expanded) {
        fullscreen = expanded;
        layout.classList.toggle('review-expanded', expanded);
        document.body.classList.toggle('review-expanded-page', expanded);
        expand.textContent = t(expanded ? 'Exit full screen' : 'Full screen review');
    }
    listen(expand, 'click', () => setExpanded(!fullscreen));
    listen(document, 'keydown', event => {
        if (fullscreen && event.key === 'Escape') setExpanded(false);
    });
    listen(video, 'loadedmetadata', () => { chooseTime.disabled = !Number.isFinite(video.duration); });
    listen(video, 'error', () => { chooseTime.disabled = true; });
    listen(video, 'seeked', highlight);
    listen(video, 'seeking', highlight);
    listen(video, 'pause', highlight);
    listen(video, 'playing', highlight);
    ['playing', 'seeked', 'pause', 'timeupdate', 'ratechange'].forEach(event => listen(video, event, limitPlayback));
    chooseTime.disabled = video.readyState < 1 || !Number.isFinite(video.duration);
    renderSelection();

    listen(comparison, 'toggle', async () => {
        if (!comparison.open) {
            compared?.pause();
            return;
        }
        if (comparisonRequest) return;
        const target = comparison.querySelector('#compare-options');
        target.textContent = t('Loading…');
        comparisonRequest = api('/videos');
        try {
            const recordings = (await comparisonRequest).filter(item =>
                item.id !== recording.id && item.sport === recording.sport && item.status === 'complete');
            if (events.signal.aborted) return;
            if (!recordings.length) {
                target.textContent = t('Upload a second recording in this sport to compare.');
                return;
            }
            layout.insertAdjacentHTML('beforeend', `<div class="card comparison-recording" hidden>
                <h3>${t('Second recording')}</h3><video controls playsinline preload="metadata"></video>
            </div>`);
            const other = layout.querySelector('.comparison-recording');
            compared = other.querySelector('video');
            target.innerHTML = `<label>${t('Second recording')}<select>
                <option value="">${t('Choose a recording')}</option>
                ${recordings.map(item => `<option value="${esc(item.id)}">${esc(item.title)}</option>`).join('')}
            </select></label>`;
            const select = target.querySelector('select');
            const share = document.createElement('label');
            share.hidden = true;
            share.textContent = t('Coach review link');
            const link = document.createElement('input');
            link.type = 'url';
            link.readOnly = true;
            link.addEventListener('focus', () => link.select());
            share.append(link);
            target.append(share);
            listen(select, 'change', () => {
                other.hidden = !select.value;
                compared.pause();
                if (select.value) compared.src = `/api/videos/${encodeURIComponent(select.value)}/file`;
                else compared.removeAttribute('src');
                compared.load();
                const next = recordings.find(item => item.id === select.value);
                share.hidden = !(recording.shared && next?.shared && me.role === 'athlete' && me.visible);
                const url = new URL('/', location.origin);
                url.searchParams.set('compare', [recording.id, select.value].join(','));
                link.value = share.hidden ? '' : url.href;
            });
            listen(compared, 'error', () => {
                if (select.value) status.textContent = t('This video could not play in your browser.');
            });
            listen(comparison, 'toggle', () => { other.hidden = !comparison.open || !select.value; });
        } catch (error) {
            comparisonRequest = null;
            target.textContent = error.message;
        }
    });

    return {
        snapshot: () => ({selected}),
        cleanup() {
            events.abort();
            resize.disconnect();
            clearTimeout(clipTimer);
            video.pause();
            compared?.pause();
            stopCue();
            if (fullscreen) setExpanded(false);
        },
    };
}
