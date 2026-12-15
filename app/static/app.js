'use strict';

const root = document.querySelector('#app');
const nav = document.querySelector('#nav');
let me = null;
let sports = [];
window.athleteSchemas = null;
let page = 'home';
let poll = null;
let toastTimer = null;
let releaseReview = null;
let snapshotReview = null;
let reportRequest = 0;

const icons = {Football: '⚽', Tennis: '🎾', Athletics: '🏃', Weightlifting: '🏋', Wrestling: '🤼', Badminton: '🏸', Boxing: '🥊'};
const roles = {athlete: 'Athlete', guardian: 'Parent or legal guardian', scout: 'Scout', academy: 'Academy', coach: 'Coach', sponsor: 'Sponsor', admin: 'Administrator'};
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
        ? typeof networkNav === 'function' && !['guardian','admin'].includes(me.role) ? networkNav() : btn('Workspace', 'workspace', 'ghost') + btn('Profile', 'profile', 'ghost') + btn('Sign out', 'logout')
        : '';
    nav.innerHTML += `<label class="language-picker"><span>${t('Language')}</span><select id="language"
        aria-label="${t('Language')}">${choiceOptions({en: 'English', hi: 'हिन्दी', ta: 'தமிழ்'}, locale)}</select></label>`;
    experienceNav();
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
    clearInterval(showcaseTimer);
    motionEvents?.abort();
    page = destination;
    document.body.classList.toggle('guest', !me);
    sportsBackdrop(Boolean(me));
    document.body.dataset.sport = me?.sport || featuredSport;
    updateNav();
    const loading = me && setTimeout(() => {
        if (page === destination) root.classList.add('pending-view');
    }, 240);
    try {
        if (!me && (page === 'login' || page === 'register')) authForm(page);
        else if (!me) return go('login');
        else if (page === 'workspace') {
            if (me.role === 'athlete') await athleteWorkspace();
            else if (me.role === 'guardian') await guardianPage(true);
            else if (me.role === 'admin') await admin();
            else if (['coach','sponsor'].includes(me.role)) await networkPage('feed');
            else await discover();
        } else if (page.startsWith('compare:')) {
            await openComparison(page.slice(8).split(':'));
        } else if (page.startsWith('social-')) await networkPage(page.slice(7));
        else if (page === 'profile') profile();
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
    } finally {
        clearTimeout(loading);
        if (page === destination) root.classList.remove('pending-view');
    }
}

async function action(form, run) {
    const button = form.querySelector('button[type=submit],button:not([type])');
    if (button) button.disabled = true;
    try { await run(); }
    catch (error) { notice(error.message); }
    finally { if (button) button.disabled = false; }
}

function workspaceLinks(canTrain = true) {
    const links = [btn('Overview', 'workspace')];
    if (canTrain && ['athlete', 'guardian'].includes(me.role)) links.push(btn('Training', 'training'));
    if (me.role === 'athlete') links.push(btn('Olympic benchmarking', 'benchmarks'));
    if (me.role === 'guardian') links.push(btn('Guardian consent', 'guardian'));
    else if (me.role === 'admin') links.push(btn('Guardian verification', 'guardian-admin'));
    else if (['athlete','scout','academy'].includes(me.role)) links.push(btn('Trial invitations', 'trials'));
    return `<div class="row subnav">${links.join('')}</div>`;
}

function workspaceHead(title, subtitle, canTrain = true) {
    return `<div class="workspace-heading"><h2>${esc(t(title))}</h2><p>${esc(t(subtitle))}</p>
        ${workspaceLinks(canTrain)}</div>`;
}

function profile() {
    root.innerHTML = workspaceHead('Your profile', 'Control the information you share.') + `
        <div class="card form"><form id="profile-form" class="stack">
        <label>${t('Name')}<input name="name" value="${esc(me.name)}" required maxlength="100"></label>
        <label>${t('Primary sport')}<select name="sport">${options(me.sport)}</select></label>
        <label>${t('District or state')}<input name="region" value="${esc(me.region)}" required maxlength="100"></label>
        ${me.role === 'guardian' ? '' : `<label>${t('Biography')}<textarea name="bio" maxlength="250">${esc(me.bio)}</textarea></label>`}
        ${me.role === 'athlete' ? `<label class="check"><input type="checkbox" name="visible" ${me.visible ? 'checked' : ''}>
            ${t('Allow verified scouts to discover my profile. I choose which recordings to share.')}</label>` : ''}
        ${['coach','scout','sponsor','academy'].includes(me.role) ? '<p class="small">Changing your name requires a new verification.</p>' : ''}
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
    let list = await api('/videos');
    if (page !== 'workspace') return;
    const youth = me.role === 'guardian';
    const passportSport = me.sport_profile || {};
    const passportRole = passportSport.primary_position || passportSport.playing_category || passportSport.discipline || passportSport.wrestling_style || '';
    const passport = youth ? '' : `
        <div class="athlete-id">
            ${me.profile_picture ? `<img class="passport-photo" src="/api/me/photo" alt="">` : `<div class="passport-photo placeholder" aria-hidden="true">${esc((me.name||'A').slice(0,1).toUpperCase())}</div>`}
            <div><h3>${esc(me.name)}</h3><p>${esc(t(me.sport))}${passportRole ? ' · ' + esc(passportRole) : ''}</p>
            <div class="passport-meta">
                ${me.age ? `<span>${me.age} yrs</span>` : ''}
                ${me.height_cm ? `<span>${number(me.height_cm)} cm</span>` : ''}
                ${me.weight_kg ? `<span>${number(me.weight_kg)} kg</span>` : ''}
                ${me.state ? `<span>${esc(me.state)}${me.district ? ', ' + esc(me.district) : ''}</span>` : ''}
            </div></div>
            <button type="button" class="mobile-edit" data-action="profile" aria-label="${t('Edit profile')}">${symbol('edit')}</button>
        </div>`;
    root.innerHTML = sportHero(youth, passport) + `
        <div class="panel recordings-panel">
        <section class="card upload-card">
        <h3><span class="panel-icon">${symbol('upload')}</span>${t('Upload a sports recording')}</h3>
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
        <section class="card library"><div class="row between"><h3><span class="panel-icon">${symbol('library')}</span>${t('Digital athlete passport')}</h3>${btn('Refresh', 'workspace', 'ghost')}</div>
        <p class="small">${t(youth ? 'Private youth recordings' : me.visible ? 'Discoverable by verified scouts' : 'Private profile')}</p>
        <div id="video-list" class="stack"></div></section></div>`;
    const form = document.querySelector('#upload');
    const guide = () => {
        updateSportHero(form.elements.sport.value, list);
        document.querySelector('#guidance').textContent = t(sports.find(s => s.name === form.elements.sport.value)?.guidance || '');
    };
    form.elements.sport.onchange = guide;
    const selector = document.querySelector('#hero-sport');
    selector.onchange = () => {
        form.elements.sport.value = selector.value;
        guide();
    };
    for (const button of root.querySelectorAll('[data-cycle]')) {
        button.onclick = () => {
            const count = selector.options.length;
            selector.selectedIndex = (selector.selectedIndex + Number(button.dataset.cycle) + count) % count;
            selector.onchange();
        };
    }
    guide();
    bindExperience();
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
    renderVideos(list, latest => {
        list = latest;
        updateLatestRecording(form.elements.sport.value, list);
    });
}

function renderVideos(list, onRefresh) {
    const el = document.querySelector('#video-list');
    if (!el) return;
    el.innerHTML = list.length ? list.map(video => `<div class="recording-row">
        <img loading="lazy" src="${esc(sportPhoto(video.sport))}" alt="">
        <div><b>${esc(video.title)}</b>
        <p class="small">${esc(t(video.sport))} · ${[video.shared && t('Shared with scouts'), video.network_posted && 'Network post'].filter(Boolean).join(' + ') || t('Private')}</p></div>
        ${badge(video.status)}
        <button type="button" data-action="report:${esc(video.id)}" aria-label="${t('Open report')} · ${esc(video.title)}" title="${t('Open report')}">${symbol('arrow')}</button></div>`).join('') : `<div class="empty">${t('No recordings yet. Upload a video to begin.')}</div>`;
    if (list.some(video => ['queued', 'processing'].includes(video.status))) {
        let failures = 0;
        async function refresh() {
            if (page !== 'workspace' || !el.isConnected) return;
            try {
                const latest = await api('/videos');
                if (page === 'workspace' && el.isConnected) {
                    onRefresh(latest);
                    renderVideos(latest, onRefresh);
                }
            } catch (error) {
                if (page !== 'workspace' || !el.isConnected) return;
                if (!failures) notice(error.message);
                if (++failures <= 4) poll = setTimeout(refresh, 2500 * 2 ** failures);
                else notice(t('Unable to load') + '. ' + t('Refresh'));
            }
        }
        poll = setTimeout(refresh, 2500);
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
    document.body.dataset.sport = video.sport;
    const owner = ['athlete', 'guardian'].includes(me.role);
    let body = `<div class="row between report-heading"><div><div class="eyebrow">${t('Sports AI report')}</div>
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
                ${me.role === 'athlete' ? btn(video.shared ? (video.network_posted ? 'Make private everywhere' : 'Make private') : 'Share with verified scouts', `share:${id}:${!video.shared}`) : ''}
                ${me.role === 'athlete' ? btn('Post to network', 'social:feed:' + id) : ''}
                ${video.network_posted && !video.shared ? btn('Remove from network', 'share:' + id + ':false') : ''}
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
    const stopLab = me.role==='athlete' ? reviewLab(video) : null;
    const cleanupPlayback = setupVideoPlayback(id, owner, video.playback);
    const player = owner ? setupCueReview(video, savedReview) : null;
    snapshotReview = player?.snapshot;
    releaseReview = () => {
        stopLab?.();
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
            <label>Position<input name="position" placeholder="Playing position"></label>
            <label>Age group<select name="age_group">${choiceOptions({'':'All ages','Under 14':'Under 14','14–17':'14–17','18–24':'18–24','25–34':'25–34','35+':'35+'})}</select></label>
            <label>Experience<select name="experience">${choiceOptions(Object.fromEntries((window.athleteSchemas?.experience||[]).map(v=>[v,v])), '')}</select></label>
            <label>Competition level<select name="competition_level">${choiceOptions(Object.fromEntries((window.athleteSchemas?.competition_level||[]).map(v=>[v,v])), '')}</select></label>
            <label>Height<select name="height">${choiceOptions({'':'Any height','150-159':'150–159 cm','160-169':'160–169 cm','170-179':'170–179 cm','180-189':'180–189 cm','190-250':'190 cm+'})}</select></label>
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
                <p class="small">${athlete.age ? esc(athlete.age)+' yrs · ' : ''}${athlete.height_cm ? esc(athlete.height_cm)+' cm · ' : ''}${esc(athlete.experience||'')}</p>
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
        <div class="panel"><div class="card"><h3>${t('Athlete profile')}</h3>
            ${athlete.profile.profile_picture ? `<img class="passport-photo" src="/api/athletes/${encodeURIComponent(athlete.profile.id)}/photo" alt="">` : ''}
            <p>${athlete.profile.age ? esc(athlete.profile.age)+' yrs · ' : ''}${athlete.profile.height_cm ? esc(athlete.profile.height_cm)+' cm · ' : ''}${athlete.profile.weight_kg ? esc(athlete.profile.weight_kg)+' kg' : ''}</p>
            <p>${esc(athlete.profile.state||athlete.profile.region)}${athlete.profile.district ? ' · '+esc(athlete.profile.district) : ''}</p>
            <p>${esc(athlete.profile.experience||'')}${athlete.profile.competition_level ? ' · '+esc(athlete.profile.competition_level) : ''}</p>
            ${athlete.profile.sport_profile ? `<p class="small">${Object.entries(athlete.profile.sport_profile).filter(([,v])=>v!==''&&v!=null).map(([k,v])=>esc(k.replaceAll('_',' '))+': '+esc(v)).join(' · ')}</p>` : ''}
            <p>${esc(athlete.profile.bio||'')}</p>
            <h3>${t('Shared recordings')}</h3>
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
    await awardReview();
    await moderation();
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
                selectedRole = 'athlete';
                await go('login');
                break;
            case 'social': await go('social-' + [id,value].filter(Boolean).join(':')); break;
            case 'report': await report(id, value ? Number(value) : undefined); break;
            case 'athlete': await athleteDetail(id); break;
            case 'seek': seekRecording(Number(id)); break;
            case 'analyse-technique':
                await api('/videos/' + id + '/technique', 'POST');
                await report(id);
                break;
            case 'share':
                if (value === 'false' && !confirm('Make this recording private and remove any network posts containing it?')) break;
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

document.addEventListener('DOMContentLoaded', async () => {
    refreshChrome();
    try {
        sports = await api('/sports');
        window.athleteSchemas = await api('/athlete/schemas');
        try { me = await api('/me'); } catch {}
        await openStartPage();
    } catch {
        root.textContent = t('Unable to reach the server. Reload to try again.');
    }
});

function openStartPage() {
    const passport = new URLSearchParams(location.search).get('passport');
    if (passport && /^[0-9a-f-]{36}$/.test(passport)) return go(me ? 'social-person:' + passport : 'login');
    const post = new URLSearchParams(location.search).get('post');
    if (post && /^[0-9a-f-]{36}$/.test(post)) return go(me ? 'social-post:' + post : 'login');
    const ids = new URLSearchParams(location.search).get('compare')?.split(',');
    if (ids?.length === 2 && ids.every(id => /^[0-9a-f-]{36}$/.test(id))) {
        return go(me ? 'compare:' + ids.join(':') : 'login');
    }
    return go(me ? (me.network_active ? 'social-feed' : 'workspace') : 'login');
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
