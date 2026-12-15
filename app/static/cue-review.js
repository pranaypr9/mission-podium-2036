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

// The angle is measured in the camera plane. The drill remains a suggestion.
const checksBySport = {
    Football: 'Check the support foot during the swing. If it shifts, rehearse the plant without the kick first.',
    Tennis: 'Check the finish as the elbow angle changes. If the swing stops abruptly, rehearse a continuous shadow swing.',
    Athletics: 'Compare this knee with the next step on the same side. If the rhythm breaks, repeat the start more slowly.',
    Weightlifting: 'Compare the knee and hip as you change height. If you lose balance, review the receiving position with your coach before adding load.',
    Wrestling: 'Check the first step after lowering. If you need a second step to balance, try a shorter solo entry.',
    Badminton: 'Check the first step back from the lunge. If you need an extra step, shorten the reach and repeat.',
    Boxing: 'Check the other hand as this elbow moves. If it drops, pause a slow shadow jab and reset the guard.',
};

function measuredCue(moment) {
    const {joint, change, phase, samples} = moment.observation;
    const start = phase === 'before' ? 0 : 1;
    const values = {
        joint: t(jointLabels[joint]), delta: number(Math.abs(change)),
        start: number(samples[start].seconds, 3), end: number(samples[start + 1].seconds, 3),
    };
    return t(change > 0 ? '{joint} opened by {delta}° from {start} to {end} s.'
        : '{joint} bent by {delta}° from {start} to {end} s.', values);
}

function measuredPanel(moment) {
    const {samples} = moment.observation;
    return `<div class="joint-window">
        <strong>${esc(measuredCue(moment))}</strong>
        <div>${samples.map((sample, i) => `<button type="button" data-sample="${i}">
            <span>${t(['Before', 'Moment', 'After'][i])}</span>
            <b>${number(sample.degrees)}°</b>
            <span>${number(sample.seconds, 3)} s</span></button>`).join('')}</div>
        <small>${t('Tap a time to inspect the joint. Camera angles are estimates, not target values.')}</small>
    </div>`;
}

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
    let selected = saved?.selected?.manual ? saved.selected
        : moments.find(moment => moment.seconds === saved?.selected?.seconds) ?? null;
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
            `<button type="button" class="secondary" data-clip="${index}" data-measured="${Boolean(moment.observation)}" aria-pressed="false">${t('Watch at {seconds} s', {seconds: number(moment.seconds, 3)})}${moment.observation ? ' · ' + t(jointLabels[moment.observation.joint]) : ''}</button>`
        ).join('')}</div></div>` : `<p class="small">${t(prompt)}</p>`;

    const pose = recording.coaching?.pose;
    const tools = document.createElement('div');
    tools.className = 'studio-tools';
    tools.innerHTML = `<input aria-label="Recording timeline" type="range" disabled min="0" max="1" step=".001" value="0">
        <output>0:00</output>
        <button type="button" data-rate=".25">0.25×</button>
        <button type="button" data-rate=".5">0.5×</button>
        <button type="button" data-rate="1">1×</button>
        ${pose ? '<button type="button" aria-pressed="false" data-tracking>Pose overlay</button>' : ''}`;
    canvas.parentElement.after(tools);
    const timeline = tools.querySelector('input');
    const tracking = tools.querySelector('[data-tracking]');
    const rail = document.createElement('div');
    rail.className = 'moment-rail';
    if (moments.length) {
        timeline.before(rail);
        for (const moment of moments) {
            const pin = document.createElement('button');
            pin.type = 'button';
            pin.dataset.measured = Boolean(moment.observation);
            pin.title = t('Watch at {seconds} s', {seconds:number(moment.seconds,3)});
            pin.setAttribute('aria-label', pin.title + (moment.observation ? ' / '+t(jointLabels[moment.observation.joint]) : ''));
            listen(pin,'click',()=>video.dispatchEvent(new CustomEvent('inspect-moment',{detail:moment.seconds})));
            rail.append(pin);
        }
    }
    let frameRequest;
    function progress() {
        if (!Number.isFinite(video.duration)) return;
        timeline.disabled = false;
        if (Number(timeline.max) !== video.duration || !rail.dataset.ready) {
            timeline.max = video.duration;
            [...rail.children].forEach((pin,i)=>{
                pin.style.left = Math.min(100,100*moments[i].seconds/video.duration)+'%';
            });
            rail.dataset.ready = 'true';
        }
        timeline.value = video.currentTime;
        tools.querySelector('output').textContent = duration(video.currentTime,1)+' / '+duration(video.duration,1);
    }
    for (const event of ['loadedmetadata','durationchange','timeupdate']) listen(video,event,progress);
    progress();
    listen(timeline,'input',()=>{
        ++playRequest;
        bounds = null;
        video.pause();
        video.currentTime = Number(timeline.value);
    });
    function showRate() {
        tools.querySelectorAll('[data-rate]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.rate)===video.playbackRate)));
    }
    showRate();
    listen(video,'ratechange',showRate);
    listen(tools,'click',event=>{
        const button = event.target;
        if (button.dataset.rate) video.playbackRate = Number(button.dataset.rate);
        if (button === tracking) {
            tracking.setAttribute('aria-pressed', String(tracking.getAttribute('aria-pressed')!=='true'));
            animatePose();
        }
    });
    let lastDrawnFrame;
    function animatePose() {
        cancelAnimationFrame(frameRequest);
        const frame = pose && Math.round(video.currentTime * pose.fps / pose.stride);
        if (video.paused || frame !== lastDrawnFrame) highlight();
        lastDrawnFrame = frame;
        if (!video.paused && tracking?.getAttribute('aria-pressed')==='true') frameRequest=requestAnimationFrame(animatePose);
    }
    listen(video,'playing',animatePose);

    function highlight() {
        overlay.clear();
        const sample = selected?.observation?.samples.find(row =>
            video.paused && !video.seeking && Math.abs(video.currentTime - row.seconds) < .008);
        for (const button of active.querySelectorAll('[data-sample]')) {
            const pressed = String(Boolean(sample && sample === selected.observation.samples[button.dataset.sample]));
            if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
        }
        if (!video.videoWidth || video.seeking || document.fullscreenElement === video) return;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
        const imageWidth = video.videoWidth * scale;
        const imageHeight = video.videoHeight * scale;
        const project = ([x, y]) => ({
            x: (width - imageWidth) / 2 + x * imageWidth,
            y: (height - imageHeight) / 2 + y * imageHeight,
        });
        if (tracking?.getAttribute('aria-pressed')==='true') {
            const frame = Math.round(video.currentTime*pose.fps/pose.stride)*pose.stride;
            const points = pose.frames[frame];
            if (points) {
                ctx.save();
                ctx.shadowBlur = 7;
                ctx.shadowColor = '#28dac7';
                for (const [a,b] of pose.edges) {
                    if (!points[a] || !points[b]) continue;
                    overlay.drawTrajectory([project(points[a]),project(points[b])],{color:'#8dffee',width:2});
                }
                for (const xy of points) if (xy) overlay.drawCircle(project(xy),{color:'#fff',radius:3});
                ctx.restore();
            }
        }
        if (!selected?.focus || !video.paused ||
            (selected.observation ? !sample : Math.abs(video.currentTime - selected.seconds) > .045)) return;
        const focus = project(sample?.points[1] || selected.focus);
        if (sample) {
            const limb = sample.points.map(project);
            overlay.drawTrajectory(limb, {width: 6, color: '#141411'});
            overlay.drawTrajectory(limb, {width: 3, color: '#ffdf95'});
        }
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
        active.innerHTML = `${selected.observation ? measuredPanel(selected) : ''}
        <div class="clip-tip">
            <h4>${t('What to watch')}</h4><p>${t(selected.observation ? checksBySport[recording.sport] : watch)}</p>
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

    function inspect(time) {
        const request = ++playRequest;
        bounds = null;
        video.pause();
        whenReady(() => {
            if (request !== playRequest || events.signal.aborted) return;
            video.currentTime = Math.max(0, Math.min(time, video.duration - .001));
            highlight();
        });
    }

    listen(video, 'inspect-moment', event => {
        const moment = moments.find(item => item.seconds === event.detail);
        if (!moment) return;
        selected = moment;
        renderSelection();
        inspect(moment.seconds);
    });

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
        if (command === 'pause' || button.hasAttribute('data-sample')) {
            const time = selected.observation?.samples[button.dataset.sample]?.seconds ?? selected.seconds;
            inspect(time);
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
    listen(video, 'seeked', () => {
        const exact = moments.find(m=>Math.abs(video.currentTime-m.seconds)<.008);
        if (exact && selected !== exact && video.paused && !bounds && !selected?.manual) {
            selected = exact;
            renderSelection();
        } else highlight();
    });
    listen(video, 'seeking', highlight);
    listen(video, 'pause', highlight);
    listen(video, 'play', highlight);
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
            const sync = document.createElement('label');
            sync.className = 'check';
            sync.innerHTML = '<input type="checkbox"> Link playback to first recording';
            other.append(sync);
            const linked = sync.querySelector('input');
            const follow = () => {
                if (!linked.checked || other.hidden || !Number.isFinite(compared.duration)) return;
                compared.playbackRate = video.playbackRate;
                if (Math.abs(compared.currentTime-video.currentTime) > .12 || video.paused) {
                    compared.currentTime = Math.min(video.currentTime, compared.duration);
                }
                if (video.paused || video.currentTime >= compared.duration) compared.pause();
                else if (compared.paused) compared.play().catch(()=>{linked.checked=false; compared.controls=true;});
            };
            listen(linked,'change',()=>{
                compared.controls = !linked.checked;
                compared.muted = linked.checked;
                if (!linked.checked) compared.pause();
                else follow();
            });
            for (const event of ['play','pause','seeked','ratechange','timeupdate']) listen(video,event,follow);
            listen(compared,'loadedmetadata',follow);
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
            cancelAnimationFrame(frameRequest);
            resize.disconnect();
            clearTimeout(clipTimer);
            video.pause();
            compared?.pause();
            stopCue();
            if (fullscreen) setExpanded(false);
        },
    };
}
