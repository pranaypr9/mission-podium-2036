'use strict';

const activityLabels = {running: 'Running', walking: 'Walking', cycling: 'Cycling', practice: 'Sport practice'};
const goalLabels = {technique: 'Technique', consistency: 'Consistency', endurance: 'Endurance'};
const guardianLabels = {
    pending: 'Awaiting verification', verified: 'Verified', suspended: 'Suspended',
    requested: 'Verification requested', consent_granted: 'Consent granted', consent_withdrawn: 'Consent withdrawn',
};
const jointLabels = {
    left_knee: 'Left knee', right_knee: 'Right knee', left_hip: 'Left hip', right_hip: 'Right hip',
    left_elbow: 'Left elbow', right_elbow: 'Right elbow', left_shoulder: 'Left shoulder',
    right_shoulder: 'Right shoulder', left_ankle: 'Left ankle', right_ankle: 'Right ankle',
    knee: 'Knee', hip: 'Hip', elbow: 'Elbow', shoulder: 'Shoulder', ankle: 'Ankle',
};

function choiceOptions(labels, current) {
    return Object.entries(labels).map(([value, label]) =>
        `<option value="${esc(value)}"${current === value ? ' selected' : ''}>${esc(t(label))}</option>`
    ).join('');
}

function number(value, digits = 1) {
    return new Intl.NumberFormat(locale, {maximumFractionDigits: digits}).format(value);
}

function duration(seconds, digits = 0) {
    const rounded = Number(seconds.toFixed(digits));
    const minutes = Math.floor(rounded / 60);
    const rest = (rounded % 60).toFixed(digits).padStart(digits ? 3 + digits : 2, '0');
    return `${minutes}:${rest}`;
}

function dateLabel(value) {
    const timestamp = typeof value === 'number';
    const date = timestamp ? new Date(value * 1000) : new Date(value + 'T00:00:00Z');
    return new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeZone: timestamp ? 'Asia/Kolkata' : 'UTC'}).format(date);
}

function coachMessage(plan) {
    switch (plan.focus) {
        case 'health_hold':
            return t('Your latest check-in records pain or a training restriction. Discuss training and return to sport with a qualified healthcare professional.');
        case 'review_video':
            return t('Review {joint} movement in your latest drill. Compare it with a repeat clip filmed from the same position.', {joint: t(jointLabels[plan.joint])});
        case 'record_drill':
            return t('Record a solo, full-body drill for your sport. Use a fixed camera so you can compare future recordings.');
        case 'review_pace':
            return t('Distance sessions in the last seven days · {count}', {count: number(plan.count)}) + '. ' +
                t('Compare pace only across similar activities, routes and conditions.');
        case 'record_distance':
            return t('Log time and measured distance from an existing run, walk or ride to establish a pace baseline.');
        case 'review_schedule':
            return t('Sessions in the last seven days · {count}', {count: number(plan.count)}) + '. ' +
                t('Review which days fit your training schedule.');
        default:
            return t('Log a completed session to start tracking your training routine.');
    }
}

async function trainingPage() {
    const data = await api('/training');
    if (page !== 'training') return;
    const here = data.today;
    const dayInput = `type="date" min="1900-01-01" max="${here}" value="${here}" required`;
    const plan = data.coach;
    root.innerHTML = workspaceHead('Training centre', 'Private coaching, training and recovery records.') + `
        <section class="card section" id="week-panel">
            <div class="row between"><h3>${t('Last 7 days')}</h3><select aria-label="Training sport"></select></div>
            <div class="week-content"><div><strong class="week-total"></strong><span class="week-streak"></span></div>
            <div><div class="week-bars"></div><output></output></div><div class="week-ring"></div></div>
        </section>
        <section class="card section stack">
            <div><h3>${t('AI personal coach')}</h3>
            <p class="small">${t('Your goal, pose observations and logs determine the next review task.')}</p></div>
            <form id="coach-goal" class="row">
                <label>${t('Coaching goal')}<select name="goal">${choiceOptions(goalLabels, data.goal)}</select></label>
                <button>${t('Save goal')}</button>
            </form>
            <div class="coach-message">
                <p>${esc(coachMessage(plan))}</p>
                ${plan.video_id ? btn('Review drill', `report:${plan.video_id}:${plan.seconds ?? ''}`) : ''}
            </div>
        </section>
        <div class="panel section">
            <section class="card"><h3>${t('Log a training session')}</h3>
                <form id="training-session" class="stack">
                    <label>${t('Date')}<input name="day" ${dayInput}></label>
                    <label>${t('Sport')}<select name="sport">${options(me.sport)}</select></label>
                    <label>${t('Activity')}<select name="activity">${choiceOptions(activityLabels, 'practice')}</select></label>
                    <div class="row fields">
                        <label>${t('Minutes')}<input name="minutes" type="number" min="0" max="1440" step="1" value="0" required></label>
                        <label>${t('Seconds')}<input name="seconds" type="number" min="0" max="59" step="1" value="0" required></label>
                    </div>
                    <label id="distance-field" hidden>${t('Distance (metres, optional)')}<input name="distance_m" type="number" min="1" max="1000000" step="1" disabled></label>
                    <label>${t('Perceived effort (0–10)')}<input name="rpe" type="number" min="0" max="10" step="1" required></label>
                    <p class="small">${t('0 is rest and 10 is your maximum perceived effort.')}</p>
                    <button>${t('Save session')}</button>
                </form>
            </section>
            <section class="card"><h3>${t('Injury and recovery check-in')}</h3>
                <p class="small">${t('Track symptoms and restrictions you report. A healthcare professional makes medical and return-to-sport decisions.')}</p>
                <form id="recovery-checkin" class="stack">
                    <label>${t('Date')}<input name="day" ${dayInput}></label>
                    <label>${t('Sleep (hours, optional)')}<input name="sleep_hours" type="number" min="0" max="24" step="0.1"></label>
                    <label>${t('Soreness (0–10)')}<input name="soreness" type="number" min="0" max="10" step="1" required></label>
                    <label class="check"><input name="pain" type="checkbox"> ${t('Pain or injury concern')}</label>
                    <label class="check"><input name="restricted" type="checkbox"> ${t('Training is restricted')}</label>
                    <button>${t('Save check-in')}</button>
                </form>
            </section>
        </div>
        <section class="card section">
            <h3>${t('Endurance analysis')}</h3>
            <p class="small">${t('Pace uses total timed distance for each activity. Sessions without distance contribute to duration only.')}</p>
            <label class="compact">${t('Activity')}<select id="endurance-activity">${choiceOptions({running: 'Running', walking: 'Walking', cycling: 'Cycling'}, 'running')}</select></label>
            <div id="endurance-results" class="grid section"></div>
            <h3>${t('Training load over 28 days')}</h3>
            <p class="small">${t('Load is minutes × self-reported effort, summed across sessions.')}</p>
            <div class="row">${t('Last 7 days')} <strong>${number(data.weekly_load)}</strong><span>·</span>${t('Previous 7 days')} <strong>${number(data.prior_load)}</strong></div>
            ${loadChart(data.daily_load)}
        </section>
        <div class="panel section">
            <section class="card"><h3>${t('Training history')}</h3>${history(data.sessions, sessionRow)}</section>
            <section class="card"><h3>${t('Recovery history')}</h3>${history(data.recovery, recoveryRow)}</section>
        </div>`;

    weeklyPanel(data);
    const goal = document.querySelector('#coach-goal');
    goal.onsubmit = event => {
        event.preventDefault();
        action(goal, async () => {
            await api('/training/goal', 'PUT', {goal: goal.elements.goal.value});
            await trainingPage();
        });
    };
    const session = document.querySelector('#training-session');
    session.elements.activity.onchange = () => {
        const practice = session.elements.activity.value === 'practice';
        document.querySelector('#distance-field').hidden = practice;
        session.elements.distance_m.disabled = practice;
    };
    session.onsubmit = event => {
        event.preventDefault();
        const form = Object.fromEntries(new FormData(session));
        const seconds = Number(form.minutes) * 60 + Number(form.seconds);
        if (seconds < 1 || seconds > 86400) return notice(t('Enter a duration between 1 second and 24 hours.'));
        action(session, async () => {
            await api('/training/sessions', 'POST', {
                day: form.day, sport: form.sport, activity: form.activity, seconds,
                distance_m: form.distance_m ? Number(form.distance_m) : null, rpe: Number(form.rpe),
            });
            const prior = data.sessions.filter(r=>r.activity===form.activity && r.sport===form.sport && r.distance_m===Number(form.distance_m));
            if (form.distance_m && prior.length && prior.every(r=>r.seconds>seconds)) {
                notice('Personal best! ' + duration(seconds) + ' for ' + form.distance_m + ' m');
                document.querySelector('#notice').animate([{scale:.92},{scale:1.05},{scale:1}],{duration:reducedMotion.matches?0:500});
            } else notice(t('Session saved.'));
            await trainingPage();
        });
    };
    const recovery = document.querySelector('#recovery-checkin');
    const setRecovery = () => {
        const entry = data.recovery.find(item => item.day === recovery.elements.day.value);
        recovery.elements.sleep_hours.value = entry?.sleep_hours ?? '';
        recovery.elements.soreness.value = entry?.soreness ?? '';
        recovery.elements.pain.checked = entry?.pain ?? false;
        recovery.elements.restricted.checked = entry?.restricted ?? false;
    };
    recovery.elements.day.onchange = setRecovery;
    setRecovery();
    recovery.onsubmit = event => {
        event.preventDefault();
        const form = Object.fromEntries(new FormData(recovery));
        action(recovery, async () => {
            await api('/training/recovery', 'PUT', {
                day: form.day, sleep_hours: form.sleep_hours === '' ? null : Number(form.sleep_hours),
                soreness: Number(form.soreness), pain: Boolean(form.pain), restricted: Boolean(form.restricted),
            });
            notice(t('Check-in saved.'));
            await trainingPage();
        });
    };
    const activity = document.querySelector('#endurance-activity');
    const renderEndurance = () => {
        document.querySelector('#endurance-results').innerHTML = [
            enduranceCard('Last 7 days', data.endurance.recent[activity.value]),
            enduranceCard('Previous 7 days', data.endurance.previous[activity.value]),
        ].join('');
    };
    activity.onchange = renderEndurance;
    renderEndurance();
}

function enduranceCard(label, data) {
    const pace = data.pace_seconds_per_km;
    return `<article class="card metriccard"><h4>${t(label)}</h4><dl class="stats">
        <div><dt>${t('Sessions with distance')}</dt><dd>${number(data.measured_sessions)} / ${number(data.sessions)}</dd></div>
        <div><dt>${t('Duration (min)')}</dt><dd>${number(data.minutes)}</dd></div>
        <div><dt>${t('Distance (km)')}</dt><dd>${number(data.distance_m / 1000, 3)}</dd></div>
        <div><dt>${t('Pace (min/km)')}</dt><dd>${pace == null ? '—' : duration(pace, 1)}</dd></div>
    </dl></article>`;
}

function loadChart(rows) {
    const max = Math.max(1, ...rows.map(row => row.load));
    return `<figure class="load-chart"><div class="load-bars">
        ${rows.map(row => `<meter min="0" max="${max}" value="${row.load}" aria-label="${esc(dateLabel(row.day))}" title="${esc(dateLabel(row.day))} · ${number(row.load)}"></meter>`).join('')}
        </div><figcaption class="row between small"><span>${esc(dateLabel(rows[0].day))}</span><span>${esc(dateLabel(rows.at(-1).day))}</span></figcaption></figure>`;
}

function history(rows, render) {
    if (!rows.length) return `<p class="empty">${t('No entries yet.')}</p>`;
    return `<ul class="entry-list">${rows.map(render).join('')}</ul>`;
}

function sessionRow(entry) {
    return `<li><div><strong>${esc(t(activityLabels[entry.activity]))} · ${esc(dateLabel(entry.day))}</strong>
        <div class="small">${esc(t(entry.sport))} · ${duration(entry.seconds)} · ${t('Effort')} ${number(entry.rpe)}/10
        ${entry.distance_m ? ` · ${number(entry.distance_m / 1000, 3)} km` : ''}</div></div>
        ${btn('Delete', 'delete-session:' + entry.id, 'ghost')}</li>`;
}

function recoveryRow(entry) {
    return `<li><div><strong>${esc(dateLabel(entry.day))}</strong>
        <div class="small">${t('Soreness')} ${number(entry.soreness)}/10
        ${entry.sleep_hours == null ? '' : ` · ${t('Sleep')} ${number(entry.sleep_hours)} h`}
        ${entry.pain ? ` · ${t('Pain reported')}` : ''}
        ${entry.restricted ? ` · ${t('Restricted training')}` : ''}</div></div>
        ${btn('Delete', 'delete-checkin:' + entry.day, 'ghost')}</li>`;
}

async function benchmarksPage() {
    const marks = await api('/benchmarks');
    if (page !== 'benchmarks') return;
    root.innerHTML = workspaceHead('Olympic benchmarking', 'Compare a measured track time with a Paris 2024 final.') + `
        <div class="panel section">
            <section class="card">
                <h3>${t('Compare your result')}</h3>
                <form id="benchmark" class="stack">
                    <label>${t('Event distance')}<select name="metres">${[100, 1500, 5000].map(n => `<option value="${n}">${number(n, 0)} m</option>`).join('')}</select></label>
                    <label>${t('Competition category')}<select name="category">${choiceOptions({men: 'Men', women: 'Women'})}</select></label>
                    <label>${t('Reference mark')}<select name="mark">${choiceOptions({gold: 'Gold', bronze: 'Bronze'})}</select></label>
                    <label>${t('Measured time (seconds)')}<input name="result_seconds" type="number" min="0.01" max="86400" step="0.01" required></label>
                    <button>${t('Compare times')}</button>
                </form>
                <p id="benchmark-result" class="coach-message" role="status" hidden></p>
            </section>
            <section class="card">
                <h3>${t('Paris 2024 reference times')}</h3>
                <p class="small">${t('Historical final results describe one competition. Olympic entry standards are set separately.')}</p>
                <div class="table-scroll"><table>
                    <thead><tr>${['Event distance', 'Category', 'Gold', 'Bronze', 'Source'].map(x => `<th scope="col">${t(x)}</th>`).join('')}</tr></thead>
                    <tbody>${marks.map(mark => `<tr><td>${number(mark.metres, 0)} m</td>
                        <td>${t(mark.category === 'men' ? 'Men' : 'Women')}</td><td>${duration(mark.gold, 2)}</td>
                        <td>${duration(mark.bronze, 2)}</td><td><a href="${esc(mark.source)}" target="_blank" rel="noopener noreferrer">World Athletics</a></td></tr>`).join('')}</tbody>
                </table></div>
            </section>
        </div>`;
    const form = document.querySelector('#benchmark');
    form.oninput = () => { document.querySelector('#benchmark-result').hidden = true; };
    form.onsubmit = event => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(form));
        action(form, async () => {
            const result = await api('/benchmarks/compare', 'POST', {
                category: fields.category, mark: fields.mark,
                metres: Number(fields.metres), result_seconds: Number(fields.result_seconds),
            });
            if (!form.isConnected || JSON.stringify(fields) !== JSON.stringify(Object.fromEntries(new FormData(form)))) return;
            const output = document.querySelector('#benchmark-result');
            const difference = result.difference_seconds;
            const comparison = difference === 0 ? t('Same time as the reference.') : t(
                difference > 0 ? '{seconds} seconds slower than the reference.' : '{seconds} seconds faster than the reference.',
                {seconds: number(Math.abs(difference), 2)}
            );
            output.textContent = comparison + ' ' + t('Reference time {time}', {time: duration(result.reference_seconds, 2)});
            output.hidden = false;
        });
    };
}

async function guardianPage(openWorkspace = false) {
    const state = await api('/guardian');
    if (!['guardian', 'workspace'].includes(page)) return;
    if (state.active && openWorkspace) return athleteWorkspace();
    root.innerHTML = workspaceHead('Guardian consent', 'Manage consent for one youth athlete in your care.', state.active) + `
        <section class="card form stack">
            <div class="row between"><h3>${t('Private youth workspace')}</h3><span class="tag">${t(guardianLabels[state.verification])}</span></div>
            <p>${t('Only the guardian can open the youth workspace. Scout discovery, sharing and trial invitations are disabled.')}</p>
            ${state.verification === 'pending' ? `<p class="notice">${t('An administrator must verify your identity and authority before you can grant consent.')}</p>` : ''}
            ${state.verification === 'suspended' ? `<p class="notice">${t('An administrator must reverify this account before you can grant consent.')}</p>` : ''}
            ${state.verification === 'verified' && !state.active ? `<form id="grant-consent" class="stack">
                <label class="check"><input type="checkbox" required> ${t('I am this athlete’s parent or legal guardian and consent to private video analysis, training and recovery records. I can withdraw consent and erase those records at any time.')}</label>
                <button>${t('Grant consent')}</button></form>` : ''}
            ${state.active ? `<form id="withdraw-consent" class="stack">
                <p class="small">${t('Withdrawing consent closes the youth workspace and removes its recordings, training and recovery records.')}</p>
                <button class="danger">${t('Withdraw consent and delete records')}</button>
            </form>` : ''}
            <h3>${t('Consent history')}</h3>
            ${history(state.history, entry => `<li><strong>${t(guardianLabels[entry.action])}</strong><span>${esc(dateLabel(entry.created))}</span></li>`)}
        </section>`;
    for (const [id, grant] of [['grant-consent', true], ['withdraw-consent', false]]) {
        const form = document.querySelector('#' + id);
        if (!form) continue;
        form.onsubmit = event => {
            event.preventDefault();
            if (!grant && !confirm(t('Withdraw consent and permanently delete all youth workspace records?'))) return;
            action(form, async () => {
                await api('/guardian/consent', 'PUT', {grant, version: state.consent_version});
                await go(grant ? 'workspace' : 'guardian');
            });
        };
    }
}

async function guardianAdminPage() {
    const accounts = await api('/admin/guardians');
    if (page !== 'guardian-admin') return;
    root.innerHTML = workspaceHead('Guardian verification', 'Confirm the adult’s identity and legal authority before approving access.') + `
        <div class="stack">${accounts.map(account => `<article class="card">
            <div class="row between"><h3>${esc(account.name)}</h3><span class="tag">${t(guardianLabels[account.verification])}</span></div>
            <p>${esc(account.email)}</p>
            <form class="guardian-review stack" data-owner="${esc(account.id)}" data-verified="${account.verification !== 'verified'}">
                <label>${t('Verification case reference')}<input name="reference" required minlength="3" maxlength="150"></label>
                <p class="small">${t('Use the reference from your offline review. Keep identity documents and child details out of this field.')}</p>
                <button>${t(account.verification === 'verified' ? 'Suspend access and delete records' : 'Mark guardian verified')}</button>
            </form>
        </article>`).join('') || `<p class="empty">${t('No guardian accounts yet.')}</p>`}</div>`;
    for (const form of document.querySelectorAll('.guardian-review')) {
        form.onsubmit = event => {
            event.preventDefault();
            const verified = form.dataset.verified === 'true';
            if (!confirm(t(verified ? 'Confirm you independently verified this guardian?' : 'Suspend access and permanently delete youth workspace records?'))) return;
            action(form, async () => {
                await api('/admin/guardians/' + form.dataset.owner, 'PUT', {verified, reference: form.elements.reference.value});
                await guardianAdminPage();
            });
        };
    }
}

function biomechanicsSection(biomechanics) {
    if (!biomechanics) return '';
    const joints = Object.entries(biomechanics.joints);
    if (!joints.length) return `<section class="card section"><h3>${t('Scientific biomechanics')}</h3>
        <p>${t('This recording has too few visible joint samples for a biomechanics summary.')}</p></section>`;
    const angles = stats => `${number(stats.p10)}° / ${number(stats.median)}° / ${number(stats.p90)}°`;
    const paired = Object.entries(biomechanics.paired);
    return `<section class="card section stack">
        <div><h3>${t('Scientific biomechanics')}</h3>
        <p class="small">${t('Joint angles are summarized as the 10th percentile, median and 90th percentile. 3D estimates come from a single-camera model.')}</p>
        <p class="small">${t('Sample interval {seconds}s · {minimum} observations required per joint · landmark threshold {threshold}', {
            seconds: number(biomechanics.sample_interval_seconds, 3), minimum: number(biomechanics.minimum_samples),
            threshold: number(biomechanics.landmark_threshold),
        })}</p></div>
        <div class="table-scroll"><table>
            <thead><tr>${['Joint', 'Image-plane angles', 'Estimated 3D angles', 'Observations'].map(x => `<th scope="col">${t(x)}</th>`).join('')}</tr></thead>
            <tbody>${joints.map(([joint, stats]) => `<tr><th scope="row">${t(jointLabels[joint])}</th>
                <td>${angles(stats)}</td><td>${stats.estimated_3d ? angles(stats.estimated_3d) : '—'}</td>
                <td>${number(stats.samples)} · ${number(stats.coverage_pct)}%</td></tr>`).join('')}</tbody>
        </table></div>
        ${paired.length ? `<div><h3>${t('Left and right angle differences')}</h3>
            <p class="small">${t('Median absolute difference from matching frames. Camera angle and the drill can affect differences.')}</p>
            <dl class="stats">${paired.map(([joint, stats]) => `<div><dt>${t(jointLabels[joint])}</dt><dd>${number(stats.median)}° · ${number(stats.samples)} ${t('frames')}</dd></div>`).join('')}</dl></div>` : ''}
        ${biomechanics.review_moments.length ? `<div><h3>${t('AI-assisted review moments')}</h3>
            <p class="small">${t('These timestamps mark large observed changes in projected joint angles.')}</p>
            <div class="row">${biomechanics.review_moments.map(moment => btn(
                `${number(moment.seconds, 2)} s · ${t(jointLabels[moment.joint])} · Δ${number(moment.change_degrees)}°`,
                'seek:' + moment.seconds
            )).join('')}</div></div>` : ''}
    </section>`;
}

function seekRecording(seconds, scroll = true) {
    const video = document.querySelector('#report-recording');
    if (!video || !Number.isFinite(seconds)) return;
    const seek = () => { video.currentTime = Math.min(seconds, video.duration); };
    if (video.readyState >= 1) seek();
    else video.addEventListener('loadedmetadata', seek, {once: true});
    if (scroll) video.scrollIntoView({block: 'center'});
}
