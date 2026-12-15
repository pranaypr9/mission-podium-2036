'use strict';

const INDIAN_STATES = ['Andaman and Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal'];

function profileBuilderProfile() {
    if (!me || me.role !== 'athlete') {
        root.innerHTML = workspaceHead('Your profile', 'Control the information you share.');
        return;
    }

    const schemas = window.athleteSchemas;
    const draftKey = 'mission-podium-profile-draft-' + me.id;
    let draft = {};
    try { draft = JSON.parse(localStorage.getItem(draftKey) || '{}'); } catch {}
    const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
    const data = isRecord(draft?.data) ? {...me, ...draft.data} : me;
    const profiles = isRecord(draft?.sport_profiles) ? draft.sport_profiles : me.sport_profiles;
    const sportProfiles = Object.fromEntries(Object.entries(profiles || {}).filter(([, value]) => isRecord(value)).map(([key, value]) => [key, {...value}]));
    let selectedSport = data.sport || me.sport;
    let currentStep = 1;
    let dirty = false;

    root.innerHTML = workspaceHead('Build your athlete profile', 'Complete the essentials in about 60–90 seconds.') + `
        <div class="profile-builder">
            <div class="progress-three" aria-label="Profile progress">
                <button type="button" class="step-dot active" data-step="1"><span>1</span><b>About you</b></button>
                <button type="button" class="step-dot" data-step="2"><span>2</span><b>Your sport</b></button>
                <button type="button" class="step-dot" data-step="3"><span>3</span><b>Playing profile</b></button>
            </div>
            <form id="profile-form" class="profile-form">
                <section class="profile-step" data-step-panel="1">
                    <div class="profile-photo-row">
                        ${me.profile_picture ? `<img class="profile-photo" src="/api/me/photo" alt="Athlete profile">` : `<div class="profile-photo placeholder" aria-hidden="true">${esc((me.name || 'A').slice(0, 1).toUpperCase())}</div>`}
                        <label class="photo-picker">Profile picture <span>(Optional)</span><input id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
                    </div>
                    <div class="profile-grid">
                        <label>Full name<input name="name" value="${esc(data.name || me.name)}" required maxlength="100" autocomplete="name"></label>
                        <label>Date of birth<input name="date_of_birth" type="date" value="${esc(data.date_of_birth || '')}" required></label>
                        <label>Gender <span class="optional">(Optional)</span><select name="gender">${choiceOptions({'':'Select','Female':'Female','Male':'Male','Non-binary':'Non-binary','Prefer not to say':'Prefer not to say'}, data.gender || '')}</select></label>
                        <label>Height<span class="unit-field"><input name="height_cm" type="number" min="30" max="250" step="0.1" value="${esc(data.height_cm || '')}" required><b>cm</b></span></label>
                        <label>Weight<span class="unit-field"><input name="weight_kg" type="number" min="20" max="300" step="0.1" value="${esc(data.weight_kg || '')}" required><b>kg</b></span></label>
                        <label>State<input name="state" list="state-list" value="${esc(data.state || me.region || '')}" required><datalist id="state-list">${INDIAN_STATES.map(value => `<option value="${esc(value)}"></option>`).join('')}</datalist></label>
                        <label>District<input name="district" list="district-list" value="${esc(data.district || '')}" required><datalist id="district-list"></datalist></label>
                    </div>
                </section>
                <section class="profile-step" data-step-panel="2" hidden>
                    <div class="sport-cards" role="radiogroup" aria-label="Primary sport">
                        ${sports.map(s => `<label class="sport-card ${s.name === selectedSport ? 'selected' : ''}"><input type="radio" name="sport" value="${esc(s.name)}" ${s.name === selectedSport ? 'checked' : ''}><span class="sport-card-icon">${icons[s.name] || '◆'}</span><b>${esc(s.name)}</b></label>`).join('')}
                    </div>
                    <div class="profile-grid">
                        <label>Playing experience<select name="experience" required>${choiceOptions(Object.fromEntries(schemas.experience.map(value => [value, value])), data.experience || '')}</select></label>
                        <label>Competition level<select name="competition_level" required>${choiceOptions(Object.fromEntries(schemas.competition_level.map(value => [value, value])), data.competition_level || '')}</select></label>
                    </div>
                </section>
                <section class="profile-step" data-step-panel="3" hidden>
                    <div id="sport-profile-fields"></div>
                    <label>Short biography <span class="optional">(Optional)</span><textarea name="bio" maxlength="250" rows="3">${esc(data.bio ?? me.bio ?? '')}</textarea><span class="field-help"><span id="bio-count">${(data.bio ?? me.bio ?? '').length}</span>/250</span></label>
                    <label class="check"><input type="checkbox" name="visible" ${data.visible === true ? 'checked' : ''}> Allow verified scouts to discover my profile.</label>
                </section>
                <div class="profile-actions">
                    <button type="button" id="profile-back" class="secondary" hidden>Back</button>
                    <span class="draft-status" id="draft-status"></span>
                    <button type="button" id="profile-next">Continue</button>
                    <button type="submit" id="profile-save" hidden>Save profile</button>
                </div>
            </form>
        </div>`;

    const form = document.querySelector('#profile-form');
    function collectSportData(sport) {
        const container = document.querySelector('#sport-profile-fields');
        const result = {};
        if (container?.dataset.sport !== sport) return sportProfiles[sport] || {};
        container.querySelectorAll('[name]').forEach(el => { if (el.value !== '') result[el.name] = el.value; });
        return result;
    }
    function saveDraft() {
        const dom = {};
        form.querySelectorAll('input,select,textarea').forEach(el => {
            if (!el.name || el.type === 'radio' || el.type === 'checkbox' || el.type === 'file') return;
            dom[el.name] = el.value;
        });
        dom.sport = selectedSport;
        dom.visible = Boolean(form.elements.visible?.checked);
        sportProfiles[selectedSport] = collectSportData(selectedSport);
        const status = form.querySelector('#draft-status');
        try {
            localStorage.setItem(draftKey, JSON.stringify({data: dom, sport_profiles: sportProfiles}));
            status.textContent = 'Draft saved';
        } catch {
            status.textContent = 'Draft storage unavailable. Save before leaving.';
        }
        dirty = true;
    }
    function personalBestLabel(discipline, event) {
        if (discipline === 'Jumping Events' || discipline === 'Throwing Events') return ['Personal best', 'e.g. 7.25 m'];
        if (discipline === 'Combined Events') return ['Personal best', 'e.g. 7000 points'];
        if (discipline && event) return ['Personal best', 'e.g. 10.85 s'];
        return ['Personal best', 'Optional'];
    }
    function renderSportFields(sport) {
        selectedSport = sport;
        const container = document.querySelector('#sport-profile-fields');
        container.dataset.sport = sport;
        const fields = schemas.sports[sport] || {};
        const current = sportProfiles[sport] || {};
        container.innerHTML = `<h3>${esc(sport)} profile</h3><div class="profile-grid">` + Object.entries(fields).map(([key, field]) => {
            const optional = field.optional ? ' <span class="optional">(Optional)</span>' : '';
            if (field.type === 'athletics_discipline') {
                return `<label>${esc(field.label)}${optional}<select name="${key}" required>${choiceOptions(Object.fromEntries(Object.keys(schemas.athletics_events).map(v => [v,v])), current[key] ?? '')}</select></label>`;
            }
            if (field.type === 'athletics_event') {
                const discipline = current.discipline || Object.keys(schemas.athletics_events)[0];
                return `<label>${esc(field.label)}${optional}<select name="${key}" required>${choiceOptions(Object.fromEntries((schemas.athletics_events[discipline] || []).map(v => [v,v])), current[key] ?? '')}</select></label>`;
            }
            if (field.type === 'dynamic_measure') {
                const [, placeholder] = personalBestLabel(current.discipline, current.event);
                return `<label>Personal best ${optional}<input name="${key}" value="${esc(current[key] ?? '')}" placeholder="${esc(placeholder)}"></label>`;
            }
            if (field.type === 'choice') {
                let values = field.options || [];
                if (key === 'secondary_event' && sport === 'Athletics') values = [...new Set(Object.values(schemas.athletics_events).flat())];
                return `<label>${esc(field.label)}${optional}<select name="${key}" ${field.optional ? '' : 'required'}>${choiceOptions(Object.fromEntries(values.map(v => [v,v])), current[key] ?? '')}</select></label>`;
            }
            if (field.type === 'number') {
                return `<label>${esc(field.label)}${optional}<span class="unit-field"><input name="${key}" type="number" min="${field.min ?? ''}" max="${field.max || ''}" step="0.1" value="${esc(current[key] ?? '')}" ${field.optional ? '' : 'required'}><b>${esc(field.unit || '')}</b></span></label>`;
            }
            return '';
        }).join('') + '</div>';
        const discipline = container.querySelector('[name=discipline]');
        const event = container.querySelector('[name=event]');
        if (discipline && event) {
            discipline.onchange = () => {
                sportProfiles[selectedSport] = {...collectSportData(selectedSport), discipline: discipline.value};
                current.discipline = discipline.value;
                const events = schemas.athletics_events[discipline.value] || [];
                event.innerHTML = choiceOptions(Object.fromEntries(events.map(v => [v,v])), current.event || '');
                saveDraft();
            };
            event.onchange = () => { const best = container.querySelector('[name=personal_best]'); if (best) best.placeholder = personalBestLabel(discipline.value, event.value)[1]; saveDraft(); };
        }
        container.querySelectorAll('[name]').forEach(el => el.oninput = saveDraft);
    }
    function showStep(step) {
        currentStep = step;
        form.querySelectorAll('[data-step-panel]').forEach(panel => panel.hidden = Number(panel.dataset.stepPanel) !== step);
        form.querySelectorAll('.step-dot').forEach(button => {
            const active = Number(button.dataset.step) === step;
            button.classList.toggle('active', active);
            button.classList.toggle('complete', Number(button.dataset.step) < step);
            button.setAttribute('aria-current', active ? 'step' : 'false');
        });
        document.querySelector('#profile-back').hidden = step === 1;
        document.querySelector('#profile-next').hidden = step === 3;
        document.querySelector('#profile-save').hidden = step !== 3;
        if (step === 3) renderSportFields(selectedSport);
    }
    form.querySelectorAll('[name=sport]').forEach(input => input.onchange = () => {
        selectedSport = input.value;
        form.querySelectorAll('.sport-card').forEach(card => card.classList.toggle('selected', card.querySelector('input').checked));
        saveDraft();
    });
    form.oninput = saveDraft;
    form.onchange = saveDraft;
    form.querySelector('[name=bio]').oninput = event => document.querySelector('#bio-count').textContent = event.target.value.length;
    document.querySelector('#profile-back').onclick = () => showStep(currentStep - 1);
    document.querySelector('#profile-next').onclick = () => {
        const panel = form.querySelector(`[data-step-panel="${currentStep}"]`);
        const invalid = [...panel.querySelectorAll('[required]:invalid')][0];
        if (invalid) invalid.reportValidity();
        else showStep(currentStep + 1);
    };
    form.querySelectorAll('.step-dot').forEach(button => button.onclick = () => showStep(Number(button.dataset.step)));
    window.onbeforeunload = () => dirty && form.isConnected ? '' : undefined;
    showStep(1);

    form.onsubmit = event => {
        event.preventDefault();
        sportProfiles[selectedSport] = collectSportData(selectedSport);
        const values = Object.fromEntries(new FormData(form));
        values.visible = Boolean(form.elements.visible?.checked);
        values.height_cm = values.height_cm ? Number(values.height_cm) : null;
        values.weight_kg = values.weight_kg ? Number(values.weight_kg) : null;
        values.region = values.district || values.state;
        values.bio = values.bio || '';
        values.sport_profiles = {[selectedSport]: sportProfiles[selectedSport]};
        const photo = form.querySelector('#profile-photo').files[0];
        action(form, async () => {
            const saved = await api('/me', 'PUT', values);
            if (me?.id !== saved.id) return;
            me = {...me, ...saved};
            if (photo) {
                const photoData = new FormData();
                photoData.append('file', photo);
                const updated = await api('/me/photo', 'POST', photoData);
                if (me?.id !== updated.id) return;
                me = {...me, ...updated};
            }
            try { localStorage.removeItem(draftKey); } catch { /* Storage may be unavailable. */ }
            dirty = false;
            notice('Profile saved.');
            if (form.isConnected) await go('workspace');
        });
    };
}

const basicProfile = profile;
profile = () => me.role === 'athlete' ? profileBuilderProfile() : basicProfile();
