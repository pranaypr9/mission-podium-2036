'use strict';

const root = document.querySelector('#app');
const nav = document.querySelector('#nav');
let me = null;
let sports = [];
let page = 'home';
let poll = null;
let toastTimer = null;
let releaseReview = null;
let snapshotReview = null;
let reportRequest = 0;

const icons = {Football: '⚽', Tennis: '🎾', Athletics: '🏃', Weightlifting: '🏋', Wrestling: '🤼', Badminton: '🏸', Boxing: '🥊'};
const roles = {athlete: 'Athlete', guardian: 'Parent or legal guardian', scout: 'Scout', academy: 'Academy', admin: 'Administrator'};
const statusLabels = {pending: 'Pending', queued: 'Queued', processing: 'Processing', complete: 'Complete', failed: 'Failed', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn'};
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const btn = (label, action, cls = 'secondary') => `<button type="button" class="${cls}" data-action="${esc(action)}">${esc(t(label))}</button>`;
const options = (selected = '', all = false) => (all ? `<option value="">${t('All sports')}</option>` : '')
    + choiceOptions(Object.fromEntries(sports.map(s => [s.name, s.name])), selected);
const badge = status => `<span class="tag ${esc(status)}">${esc(t(statusLabels[status] || status))}</span>`;

function notice(message) {
    const el = document.querySelector('#notice');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}

async function api(path, method = 'GET', data) {
    const headers = {'X-Podium-Request': '1'};
    let body;
    if (data instanceof FormData) body = data;
    else if (data !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(data);
    }
    const response = await fetch('/api' + path, {method, headers, body, credentials: 'same-origin'});
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        const detail = typeof result.detail === 'string' ? result.detail : 'Check your inputs and try again.';
        throw new Error(t(detail));
    }
    return result;
}

function uploadRecording(form, data) {
    const progress = form.querySelector('progress');
    const status = form.querySelector('#upload-status');
    progress.hidden = false;
    progress.removeAttribute('value');
    status.textContent = t('Sending your video. Keep this page open.');
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('POST', '/api/videos');
        request.setRequestHeader('X-Podium-Request', '1');
        request.responseType = 'json';
        request.upload.onprogress = event => {
            if (event.lengthComputable) progress.value = event.loaded / event.total;
        };
        request.upload.onload = () => {
            progress.value = 1;
            status.textContent = t('Video sent. Waiting for confirmation.');
        };
        const fail = message => {
            progress.hidden = true;
            status.textContent = t(message);
            reject(new Error(t(message)));
        };
        request.onerror = () => fail('The connection dropped. Check your recordings before uploading again.');
        request.onload = () => {
            if (request.status >= 200 && request.status < 300 && request.response?.id) {
                resolve(request.response);
            } else {
                fail(typeof request.response?.detail === 'string' ? request.response.detail : 'The upload could not be saved. Try again.');
            }
        };
        request.send(data);
    });
}

function updateNav() {
    nav.innerHTML = me
        ? btn('Workspace', 'workspace', 'ghost') + btn('Profile', 'profile', 'ghost') + btn('Sign out', 'logout')
        : btn('Sign in', 'login', 'ghost') + btn('Join the mission', 'register', 'primary');
    nav.innerHTML += `<label class="language-picker"><span>${t('Language')}</span><select id="language"
        aria-label="${t('Language')}">${choiceOptions({en: 'English', hi: 'हिन्दी', ta: 'தமிழ்'}, locale)}</select></label>`;
    document.querySelector('#language').onchange = event => {
        setLocale(event.target.value);
        refreshChrome();
        const reportId = page.startsWith('report:') ? page.slice(7) : null;
        const athleteId = page.startsWith('athlete:') ? page.slice(8) : null;
        if (reportId) {
            const time = document.querySelector('#report-recording')?.currentTime;
            report(reportId, time, snapshotReview?.()).catch(error => notice(error.message));
        }
        else if (athleteId) athleteDetail(athleteId, false).catch(error => notice(error.message));
        else go(page);
    };
}

function refreshChrome() {
    document.documentElement.lang = locale;
    document.querySelector('.brand').setAttribute('aria-label', t('Mission Podium home'));
    document.querySelector('.brand small').textContent = t('Grassroots to global glory');
    document.querySelector('#footer-credit').textContent = t('MISSION PODIUM 2036 · Independent sports technology initiative');
    document.querySelector('#footer-note').textContent = t('Independent of the IOC, SAI and sporting federations.');
}

function stopPoll() {
    clearTimeout(poll);
    poll = null;
    releaseReview?.();
    releaseReview = null;
    snapshotReview = null;
}

async function go(destination) {
    stopPoll();
    page = destination;
    updateNav();
    try {
        if (page === 'home') home();
        else if (page === 'login' || page === 'register') authForm(page);
        else if (!me) return go('login');
        else if (page === 'workspace') {
            if (me.role === 'athlete') await athleteWorkspace();
            else if (me.role === 'guardian') await guardianPage(true);
            else if (me.role === 'admin') await admin();
            else await discover();
        } else if (page.startsWith('compare:')) {
            await openComparison(page.slice(8).split(':'));
        } else if (page === 'profile') profile();
        else if (page === 'trials') await trialsPage();
        else if (page === 'training') await trainingPage();
        else if (page === 'benchmarks') await benchmarksPage();
        else if (page === 'guardian') await guardianPage();
        else if (page === 'guardian-admin') await guardianAdminPage();
        window.scrollTo(0, 0);
    } catch (error) {
        if (page !== destination) return;
        root.innerHTML = `<div class="card"><h2>${t('Unable to load')}</h2><p class="error">${esc(error.message)}</p>
            ${btn('Return to workspace', 'workspace')}</div>`;
    }
}

function home() {
    root.innerHTML = `<section class="hero"><div class="eyebrow">${t("India's next generation of athletes")}</div>
        <h1>${t('Talent is everywhere.')}<br>${t('Opportunity should be too.')}</h1>
        <p>${t('Mission Podium 2036 connects grassroots athletes with verified sporting opportunities through video analysis and equitable scouting.')}</p>
        <div class="row">${btn('Start your journey', me ? 'workspace' : 'register', 'primary')}
        ${me ? '' : btn('Sign in', 'login', 'primary')}</div></section>
        <section class="section"><h2>${t('Sports')}</h2><div class="grid">
        ${sports.map(s => `<article class="card"><span class="sport-icon" aria-hidden="true">${icons[s.name]}</span>
            <h3>${esc(t(s.name))}</h3><p>${esc(t(s.mode))}</p></article>`).join('')}</div></section>
        <section class="section grid">
            <div class="card"><h3>${t('Video technique review')}</h3><p>${t('Review what your recordings show with pose measurements and timestamps when enough joints are visible.')}</p></div>
            <div class="card"><h3>${t('Training and recovery')}</h3><p>${t('Track training, review endurance trends and get coaching tasks based on your goal.')}</p></div>
            <div class="card"><h3>${t('Verified scouting')}</h3><p>${t('Adult athletes can choose to share recordings and receive trial invitations. Guardians manage private youth workspaces.')}</p></div>
        </section>`;
}

function authForm(destination) {
    const registering = destination === 'register';
    root.innerHTML = `<div class="card form"><h2>${t(registering ? 'Create your account' : 'Welcome back')}</h2>
        <form id="auth" class="stack">
        ${registering ? `<label>${t('Full name')}<input name="name" required maxlength="100" autocomplete="name"></label>
            <label>${t('Account type')}<select name="role">${choiceOptions({athlete: roles.athlete, guardian: roles.guardian, scout: roles.scout, academy: roles.academy})}</select></label>
            <label>${t('Primary sport')}<select name="sport">${options()}</select></label>
            <label>${t('District or state')}<input name="region" required maxlength="100"></label>` : ''}
        <label>${t('Email')}<input name="email" type="email" required autocomplete="email"></label>
        <label>${t('Password')}<input name="password" type="password" required minlength="${registering ? 12 : 1}"
            maxlength="128" autocomplete="${registering ? 'new-password' : 'current-password'}"></label>
        ${registering ? `<label class="check"><input type="checkbox" name="adult" required> ${t('I am 18 or older.')}</label>
            <label class="check"><input type="checkbox" name="consent" required> ${t('I consent to processing my account information.')}</label>
            <p id="guardian-signup" class="small" hidden>${t('Register with your own name and email. An administrator verifies guardianship before you can create youth records.')}</p>` : ''}
        <button>${t(registering ? 'Create account' : 'Sign in')}</button></form><div class="divider"></div>
        ${btn(registering ? 'Already registered? Sign in' : 'New here? Create account', registering ? 'login' : 'register', 'ghost')}</div>`;
    const form = document.querySelector('#auth');
    if (registering) form.elements.role.onchange = () => {
        document.querySelector('#guardian-signup').hidden = form.elements.role.value !== 'guardian';
    };
    form.onsubmit = event => {
        event.preventDefault();
        const body = Object.fromEntries(new FormData(form));
        if (registering) {
            body.adult = Boolean(body.adult);
            body.consent = Boolean(body.consent);
        }
        action(form, async () => {
            me = await api(registering ? '/register' : '/login', 'POST', body);
            await openStartPage();
        });
    };
}

async function action(form, run) {
    const button = form.querySelector('button[type=submit],button:not([type])');
    if (button) button.disabled = true;
    try { await run(); }
    catch (error) { notice(error.message); }
    finally { if (button) button.disabled = false; }
}

function workspaceHead(title, subtitle, canTrain = true) {
    const links = [btn('Overview', 'workspace')];
    if (canTrain && ['athlete', 'guardian'].includes(me.role)) links.push(btn('Training', 'training'));
    if (me.role === 'athlete') links.push(btn('Olympic benchmarking', 'benchmarks'));
    if (me.role === 'guardian') links.push(btn('Guardian consent', 'guardian'));
    else if (me.role === 'admin') links.push(btn('Guardian verification', 'guardian-admin'));
    else links.push(btn('Trial invitations', 'trials'));
    return `<div class="workspace-heading"><h2>${esc(t(title))}</h2><p>${esc(t(subtitle))}</p>
        <div class="row subnav">${links.join('')}</div></div>`;
}

function profile() {
    root.innerHTML = workspaceHead('Your profile', 'Control the information you share.') + `
        <div class="card form"><form id="profile-form" class="stack">
        <label>${t('Name')}<input name="name" value="${esc(me.name)}" required maxlength="100"></label>
        <label>${t('Primary sport')}<select name="sport">${options(me.sport)}</select></label>
        <label>${t('District or state')}<input name="region" value="${esc(me.region)}" required maxlength="100"></label>
        ${me.role === 'guardian' ? '' : `<label>${t('Biography')}<textarea name="bio" maxlength="1000">${esc(me.bio)}</textarea></label>`}
        ${me.role === 'athlete' ? `<label class="check"><input type="checkbox" name="visible" ${me.visible ? 'checked' : ''}>
            ${t('Allow verified scouts to discover my profile. I choose which recordings to share.')}</label>` : ''}
        <button>${t('Save profile')}</button></form></div>`;
    const form = document.querySelector('#profile-form');
    form.onsubmit = event => {
        event.preventDefault();
        const body = Object.fromEntries(new FormData(form));
        body.visible = Boolean(body.visible);
        body.bio ??= '';
        action(form, async () => {
            me = await api('/me', 'PUT', body);
            notice(t('Profile saved.'));
            await go('workspace');
        });
    };
}

async function athleteWorkspace() {
    const list = await api('/videos');
    if (page !== 'workspace') return;
    const youth = me.role === 'guardian';
    root.innerHTML = workspaceHead(youth ? 'Private youth workspace' : 'Your performance centre',
        youth ? 'Manage recordings and training for the athlete in your care.' : 'Review recordings and manage scouting access.') + `
        <div class="panel"><section class="card"><h3>${t('Upload a sports recording')}</h3>
        <p class="small">${t('Up to 150 MB and 180 seconds. Use a stable, solo full-body view.')}</p>
        <form id="upload" class="stack">
            <label>${t('Sport')}<select name="sport">${options(me.sport)}</select></label>
            <p class="small" id="guidance"></p>
            <label>${t('Recording title')}<input name="title" required maxlength="150"></label>
            <label>${t('Video file')}<input name="file" type="file" accept="video/*,.mkv,.avi,.3gp" required></label>
            <label class="check"><input type="checkbox" name="consent" required>
                ${t(youth ? 'Only the youth athlete in my care appears in this recording, and I have permission to upload it.' : 'I have permission from everyone recorded, and the footage contains no minors.')}</label>
            <button>${t('Upload and analyse')}</button>
            <progress max="1" hidden aria-label="${t('Upload progress')}"></progress>
            <p id="upload-status" class="small" role="status"></p>
        </form></section>
        <section class="card"><div class="row between"><h3>${t('Digital athlete passport')}</h3>${btn('Refresh', 'workspace', 'ghost')}</div>
        <p class="small">${t(youth ? 'Private youth recordings' : me.visible ? 'Discoverable by verified scouts' : 'Private profile')}</p>
        ${youth ? '' : `<p class="small">${t('Recorded profile views')} · ${number(me.exposures)}</p>`}
        <div id="video-list" class="stack"></div></section></div>`;
    const form = document.querySelector('#upload');
    const guide = () => {
        document.querySelector('#guidance').textContent = t(sports.find(s => s.name === form.elements.sport.value)?.guidance || '');
    };
    form.elements.sport.onchange = guide;
    guide();
    form.onsubmit = event => {
        event.preventDefault();
        const data = new FormData(form);
        data.set('consent', 'true');
        if (youth) data.set('youth_solo', 'true');
        action(form, async () => {
            const video = await uploadRecording(form, data);
            if (!form.isConnected || page !== 'workspace') return;
            notice(t('Video queued for processing.'));
            await report(video.id);
        });
    };
    renderVideos(list);
}

function renderVideos(list) {
    const el = document.querySelector('#video-list');
    if (!el) return;
    el.innerHTML = list.length ? list.map(video => `<div class="card metriccard">
        <div class="row between"><b>${esc(video.title)}</b>${badge(video.status)}</div>
        <p class="small">${esc(t(video.sport))} · ${t(video.shared ? 'Shared with scouts' : 'Private')}</p>
        ${btn('Open report', 'report:' + video.id)}</div>`).join('') : `<div class="empty">${t('No recordings yet. Upload a video to begin.')}</div>`;
    if (list.some(video => ['queued', 'processing'].includes(video.status))) {
        poll = setTimeout(async () => {
            try {
                const latest = await api('/videos');
                if (page === 'workspace') renderVideos(latest);
            } catch (error) { notice(error.message); }
        }, 2500);
    }
}

function chart(samples, key, max, unit) {
    const width = 700, height = 200, pad = 30;
    if (samples.filter(sample => sample[key] != null).length < 2) {
        return `<div class="empty">${t('Insufficient observations for this chart.')}</div>`;
    }
    const end = Math.max(samples.at(-1).t, 1);
    let path = '';
    let connected = false;
    for (const sample of samples) {
        if (sample[key] == null) {
            connected = false;
            continue;
        }
        const x = pad + sample.t / end * (width - 2 * pad);
        const y = height - pad - Math.min(max, sample[key]) / max * (height - 2 * pad);
        path += (connected ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2) + ' ';
        connected = true;
    }
    return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img"
        aria-label="${esc(t(key === 'motion' ? 'Frame change over time' : jointLabels[key]))}">
        <g stroke="#cddbd1" stroke-width="1">${[0, .25, .5, .75, 1].map(level => {
            const y = height - pad - level * (height - 2 * pad);
            return `<line x1="${pad}" x2="${width - pad}" y1="${y}" y2="${y}"/>`;
        }).join('')}</g>
        <path d="${path}" fill="none" stroke="#218369" stroke-width="2.2"/>
        <g fill="#456052" font-size="12"><text x="4" y="${pad}">${max}${unit}</text>
        <text x="8" y="${height - pad}">0</text><text x="${pad}" y="${height - 5}">0 s</text>
        <text x="${width - 65}" y="${height - 5}">${number(end)} s</text></g></svg>`;
}

function metricText(label) {
    const joint = Object.values(jointLabels).find(name => label.toLowerCase() === name.toLowerCase() + ' observed angle range');
    return joint ? t('Observed angle range · {joint}', {joint: t(joint)}) : t(label);
}

function metricMethod(method) {
    const angleMethod = /^2D projected angle; (\d+) sampled frames; not lab-validated$/.exec(method);
    return angleMethod ? t('Projected 2D angle · {count} sampled frames', {count: number(Number(angleMethod[1]))}) : t(method);
}

async function report(id, seconds, savedReview) {
    stopPoll();
    const request = ++reportRequest;
    page = 'report:' + id;
    const video = await api('/videos/' + id + '?review=true');
    if (page !== 'report:' + id || request !== reportRequest) return;
    const owner = ['athlete', 'guardian'].includes(me.role);
    let body = `<div class="row between"><div><div class="eyebrow">${t('Sports AI report')}</div>
        <h2>${esc(video.title)}</h2><p>${esc(t(video.sport))} · ${badge(video.status)}</p></div>
        ${btn('Back to workspace', 'workspace')}</div>`;
    if (['queued', 'processing'].includes(video.status)) {
        root.innerHTML = body + `<div class="card"><h3>${t('Processing your recording')}</h3>
            <p>${t('This page refreshes automatically.')}</p></div>`;
        const retry = (activeRequest = request) => {
            if (page !== 'report:' + id || activeRequest !== reportRequest) return;
            const next = report(id, seconds, savedReview);
            const pending = reportRequest;
            next.catch(error => {
                if (page !== 'report:' + id || pending !== reportRequest) return;
                notice(error.message);
                poll = setTimeout(() => retry(pending), 5000);
            });
        };
        poll = setTimeout(retry, 2200);
        return;
    }
    if (video.status === 'failed') {
        root.innerHTML = body + `<div class="notice">${esc(t(video.error))}</div>
            ${owner ? btn('Process recording again', 'analyse-technique:' + id) + ' ' + btn('Delete recording', 'delete:' + id, 'danger') : ''}`;
        return;
    }
    const result = video.result;
    const synchronized = video.playback?.synchronized !== false;
    const review = owner ? cueReviewPanel() : '';
    const biomechanics = synchronized || !result.biomechanics ? result.biomechanics
        : {...result.biomechanics, review_moments: []};
    body += `${video.error && owner ? `<p class="notice">${esc(t(video.error))}</p>` : ''}
        <div class="section panel ${owner ? 'review-layout' : ''}">
            <div class="card"><h3>${t('Recording')}</h3>${recordingPlayer(id, owner)}
            ${owner ? `<div class="row section">
                ${me.role === 'athlete' ? btn(video.shared ? 'Make private' : 'Share with verified scouts', `share:${id}:${!video.shared}`) : ''}
                ${btn('Delete recording', 'delete:' + id, 'danger')}</div>` : ''}</div>
            ${review || `<div class="card"><h3>${t('Recording guidance')}</h3><p>${esc(t(result.mode))}</p>
                <ul>${result.guidance.map(value => `<li>${esc(t(value.replace('dependencies..', 'dependencies.')))}</li>`).join('')}</ul>
                <p class="small">${t('{count} sampled frames', {count: number(result.sampled_frames)})} ·
                ${t(result.pose_enabled ? 'Pose model enabled' : 'Pose model unavailable')}</p></div>`}
        </div>
        ${owner && video.playback?.variant === 'source'
            ? `<p class="row">${btn('Prepare smaller video', 'analyse-technique:' + id)}</p>` : ''}
        ${owner ? `<details class="card section"><summary>${t('View measurements')}</summary>` : ''}
        <div class="notice">${esc(t(result.validation))}</div>
        ${biomechanicsSection(biomechanics)}
        <section class="section"><h3>${t('Observed measurements')}</h3><div class="grid">
            ${result.metrics.map(metric => `<div class="card metriccard"><p class="small">${esc(metricText(metric.label))}</p>
                <div class="metric">${metric.value == null ? t('Not available') : esc(metric.value)}
                <small>${metric.value == null ? '' : esc(metric.unit)}</small></div>
                <p class="small">${esc(metricMethod(metric.method))}</p></div>`).join('')}</div></section>
        <div class="card section"><h3>${t('Frame change over time')}</h3>
            <p class="small">${t('Changes in brightness across the scene include camera and background movement.')}</p>
            ${chart(result.samples, 'motion', 100, '%')}</div>
        ${Object.keys(jointLabels).filter(key => result.samples.filter(sample => sample[key] != null).length >= 5)
            .map(key => `<div class="card section"><h3>${esc(t(jointLabels[key]))}</h3>
                <p class="small">${t('2D angle in degrees. Gaps indicate missing observations.')}</p>
                ${chart(result.samples, key, 180, '°')}</div>`).join('')}
        ${owner ? '</details>' : ''}`;
    root.innerHTML = body;
    const cleanupPlayback = setupVideoPlayback(id, owner, video.playback);
    const player = owner ? setupCueReview(video, savedReview) : null;
    snapshotReview = player?.snapshot;
    releaseReview = () => {
        player?.cleanup();
        cleanupPlayback();
    };
    if (seconds !== undefined) seekRecording(seconds, !savedReview);
}

async function discover() {
    if (!me.verified) {
        root.innerHTML = workspaceHead('Verification required', 'An administrator must verify your organization before athlete discovery.');
        return;
    }
    root.innerHTML = workspaceHead('Talent discovery', 'Discover adult athletes who have opted in.') + `
        <div class="card"><form id="search" class="grid">
            <label>${t('Sport')}<select name="sport">${options('', true)}</select></label>
            <label>${t('District or state')}<input name="region" placeholder="${t('All India')}"></label>
            <div class="row"><button>${t('Discover athletes')}</button></div>
        </form><p class="small">${t('Profiles with fewer and less recent views appear first.')}</p></div>
        <div id="results" class="grid section"></div>`;
    const form = document.querySelector('#search');
    const load = async () => {
        const results = await api('/discover?' + new URLSearchParams(new FormData(form)));
        if (!form.isConnected) return;
        document.querySelector('#results').innerHTML = results.length
            ? results.map(athlete => `<article class="card"><span class="sport-icon" aria-hidden="true">${icons[athlete.sport]}</span>
                <h3>${esc(athlete.name)}</h3><p>${esc(t(athlete.sport))} · ${esc(athlete.region)}</p>
                <p class="small">${esc(athlete.bio || t('No biography provided.'))}</p>
                <p class="small">${t('Recorded profile views')} · ${number(athlete.exposures)}</p>
                ${btn('View athlete', 'athlete:' + athlete.id)}</article>`).join('')
            : `<div class="empty">${t('No opted-in athletes match these filters.')}</div>`;
    };
    form.onsubmit = event => {
        event.preventDefault();
        action(form, load);
    };
    await load();
}

async function athleteDetail(id, recordView = true) {
    stopPoll();
    page = 'athlete:' + id;
    const athlete = await api('/athletes/' + id);
    if (recordView) await api('/athletes/' + id + '/view', 'POST');
    if (page !== 'athlete:' + id) return;
    root.innerHTML = `<div class="row between"><div><div class="eyebrow">${t('Digital athlete passport')}</div>
        <h2>${esc(athlete.profile.name)}</h2><p>${esc(t(athlete.profile.sport))} · ${esc(athlete.profile.region)}</p></div>
        ${btn('Back to workspace', 'workspace')}</div>
        <div class="panel"><div class="card"><h3>${t('Shared recordings')}</h3><p>${esc(athlete.profile.bio)}</p>
        ${athlete.videos.length ? athlete.videos.map(video => `<div class="row between">
            <b>${esc(video.title)}</b>${btn('View analysis', 'report:' + video.id)}</div>`).join('')
            : `<p>${t('No shared recordings.')}</p>`}</div>
        <div class="card"><h3>${t('Invite to a trial')}</h3><form id="invite" class="stack">
            <label>${t('Title')}<input required name="title" maxlength="150"></label>
            <label>${t('Official venue, date and details')}<textarea required name="details" minlength="10" maxlength="3000"></textarea></label>
            <p class="small">${t('Provide official organization details. Do not request private or financial information.')}</p>
            <button>${t('Send invitation')}</button></form></div></div>`;
    const form = document.querySelector('#invite');
    form.onsubmit = event => {
        event.preventDefault();
        action(form, async () => {
            await api('/trials', 'POST', {...Object.fromEntries(new FormData(form)), athlete: id});
            notice(t('Invitation sent.'));
            await go('trials');
        });
    };
}

async function trialsPage() {
    const trials = await api('/trials');
    if (page !== 'trials') return;
    root.innerHTML = workspaceHead('Trial invitations', 'Manage invitations and responses.') + `
        <div class="stack">${trials.length ? trials.map(trial => `<article class="card">
            <div class="row between"><h3>${esc(trial.title)}</h3>${badge(trial.status)}</div>
            <p>${esc(trial.other_name)}</p><p>${esc(trial.details)}</p>
            ${trial.status !== 'pending' ? '' : me.role === 'athlete'
        ? btn('Accept', `decision:${trial.id}:accepted`, 'primary') + ' ' + btn('Decline', `decision:${trial.id}:declined`)
        : btn('Withdraw', `decision:${trial.id}:withdrawn`)}</article>`).join('')
        : `<div class="empty">${t('No invitations yet.')}</div>`}</div>`;
}

async function admin() {
    const organizations = await api('/admin/organizations');
    if (page !== 'workspace') return;
    root.innerHTML = workspaceHead('Organization verification', 'Verify organizations independently before granting access.') + `
        <div class="stack">${organizations.length ? organizations.map(org => `<article class="card">
            <div class="row between"><div><h3>${esc(org.name)}</h3><p>${t(roles[org.role])} · ${esc(org.region)} ·
            ${t(org.verified ? 'Verified' : 'Unverified')}</p></div>
            ${btn(org.verified ? 'Revoke verification' : 'Mark verified', `verify:${org.id}:${!org.verified}`)}</div></article>`).join('')
        : `<div class="empty">${t('No organizations registered.')}</div>`}</div>`;
}

document.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const [operation, id, value] = button.dataset.action.split(':');
    button.disabled = true;
    try {
        switch (operation) {
            case 'logout':
                await api('/logout', 'POST');
                me = null;
                await go('home');
                break;
            case 'report': await report(id, value ? Number(value) : undefined); break;
            case 'athlete': await athleteDetail(id); break;
            case 'seek': seekRecording(Number(id)); break;
            case 'analyse-technique':
                await api('/videos/' + id + '/technique', 'POST');
                await report(id);
                break;
            case 'share':
                await api('/videos/' + id + '/share', 'PUT', {shared: value === 'true'});
                await report(id);
                break;
            case 'delete':
                if (confirm(t('Permanently delete this recording and its analysis?'))) {
                    await api('/videos/' + id, 'DELETE');
                    await go('workspace');
                }
                break;
            case 'delete-session':
            case 'delete-checkin':
                if (confirm(t('Permanently delete this entry?'))) {
                    await api(`/training/${operation === 'delete-session' ? 'sessions' : 'recovery'}/${id}`, 'DELETE');
                    await trainingPage();
                }
                break;
            case 'decision':
                await api('/trials/' + id, 'PUT', {status: value});
                await go('trials');
                break;
            case 'verify':
                if (confirm(t('Confirm independent verification decision?'))) {
                    await api('/admin/organizations/' + id, 'PUT', {verified: value === 'true'});
                    await go('workspace');
                }
                break;
            default: await go(operation);
        }
    } catch (error) { notice(error.message); }
    finally { button.disabled = false; }
});

(async () => {
    refreshChrome();
    try {
        sports = await api('/sports');
        try { me = await api('/me'); } catch {}
        await openStartPage();
    } catch {
        root.textContent = t('Unable to reach the server. Reload to try again.');
    }
})();

function openStartPage() {
    const ids = new URLSearchParams(location.search).get('compare')?.split(',');
    if (ids?.length === 2 && ids.every(id => /^[0-9a-f-]{36}$/.test(id))) {
        return go(me ? 'compare:' + ids.join(':') : 'login');
    }
    return go(me ? 'workspace' : 'home');
}

async function openComparison(ids) {
    const destination = page;
    const recordings = await Promise.all(ids.map(id => api('/videos/' + id + '?review=true')));
    if (page !== destination) return;
    if (!recordings.every(video => video.status === 'complete' && video.sport === recordings[0].sport)) {
        throw new Error(t('Video not available.'));
    }
    root.innerHTML = `<div class="row between"><h2>${t('Compare recordings')}</h2>${btn('Back to workspace', 'workspace')}</div>
        <p>${t('Choose another attempt of the same move from the same camera angle.')}</p>
        <div class="recording-comparison">${recordings.map(video => `<section class="card">
            <h3>${esc(video.title)}</h3>
            <video controls playsinline preload="metadata" src="/api/videos/${esc(video.id)}/file"></video>
            <details><summary>${t('View measurements')}</summary>
                <dl class="stats">${video.result.metrics.filter(metric => metric.value != null)
                    .map(metric => `<div><dt>${esc(metricText(metric.label))}</dt><dd>${esc(metric.value)} ${esc(metric.unit)}</dd></div>`).join('')}
                </dl>
            </details></section>`).join('')}</div>`;
}
