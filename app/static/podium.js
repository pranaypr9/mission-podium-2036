'use strict';

let featuredSport = 'Tennis';
let selectedRole = 'athlete';
let showcaseTimer;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const lineIcons = {
    athlete: 'M15 4a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0 M5 10l3-4 6 2 2 4h5 M13 8l-4 6 6 2-1 6 M9 14l-3 5-4 1',
    guardian: 'M10 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M1 20v-2a6 5 0 0 1 12 0v2 M20 9a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M15 14q7-2 7 6',
    scout: 'M16 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M14 15l7 7',
    academy: 'M1 9l11-5 11 5-11 5z M6 12v5q6 5 12 0v-5 M22 10v7',
    admin: 'M12 2q4 3 9 3v6q0 7-9 11-9-4-9-11V5q5 0 9-3z',
    email: 'M21 20V4H3v16z M3 5l9 7 9-7',
    password: 'M11 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M10 13L21 2m-5 5 3 3m0-6 3 3',
    eye: 'M1 12Q12-4 23 12 12 28 1 12z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    arrow: 'M3 12h18m-7-7 7 7-7 7',
    next: 'M9 5l7 7-7 7',
    previous: 'M15 5l-7 7 7 7',
    pause: 'M9 5v14M15 5v14',
    play: 'M7 4l12 8-12 8z',
};

function symbol(name) {
    return `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="${lineIcons[name]}"/></svg>`;
}

function sportPhoto(sport, equipment = false) {
    return `/static/sports/${sport.toLowerCase()}${equipment ? '-gear' : ''}.webp`;
}

function authField(name, label, type, autocomplete, registering) {
    const secret = type === 'password';
    const hint = registering && name === 'password' ? t(label) + ' · ' + t('12 or more characters') : t(label);
    return `<div class="auth-field">
        <span class="field-icon">${symbol(secret ? 'password' : 'email')}</span>
        <input type="${type}" name="${name}" aria-label="${t(label)}" placeholder="${hint}"
            autocomplete="${autocomplete}" required maxlength="${secret ? 128 : 254}"
            minlength="${secret && registering ? 12 : 1}">
        ${secret ? `<button type="button" class="reveal" aria-label="${t('Show password')}">${symbol('eye')}</button>` : ''}
    </div>`;
}

function authForm(destination) {
    const registering = destination === 'register';
    if (registering && selectedRole === 'admin') selectedRole = 'athlete';
    const choices = Object.keys(roles).filter(role => !registering || role !== 'admin');
    root.innerHTML = `<div class="court" aria-hidden="true"></div>
        <form id="auth" class="${registering ? 'signup' : 'signin'}">
            <section class="credentials">
                <div class="auth-heading">
                    <h1>${t(registering ? 'Create your account' : 'Welcome back')}</h1>
                    ${btn(registering ? 'Sign in' : 'Sign up', registering ? 'login' : 'register', 'toggle-auth')}
                </div>
                ${registering ? `<div class="signup-fields">
                    <label>${t('Full name')}<input name="name" minlength="2" required maxlength="100" autocomplete="name"></label>
                    <label>${t('District or state')}<input name="region" minlength="2" required maxlength="100" autocomplete="address-level1"></label>
                    <label>${t('Primary sport')}<select name="sport">${options(featuredSport)}</select></label>
                </div>` : ''}
                ${authField('email', 'Email', 'email', 'email', registering)}
                ${authField('password', 'Password', 'password', registering ? 'new-password' : 'current-password', registering)}
                ${registering ? `${authField('confirmation', 'Confirm password', 'password', 'new-password', true)}
                    <label class="check"><input type="checkbox" name="adult" required>${t('I am 18 or older.')}</label>
                    <label class="check"><input type="checkbox" name="consent" required>${t('I consent to processing my account information.')}</label>
                    <p id="guardian-signup" hidden>${t('Register with your own name and email. An administrator verifies guardianship before you can create youth records.')}</p>`
                    : `<details class="recovery"><summary>${t('Forgot password?')}</summary>
                        <p>${t('Check saved passwords in your browser or contact your platform administrator for help.')}</p></details>`}
            </section>
            <section class="identity">
                <div class="equipment" aria-hidden="true"><img alt=""></div>
                <fieldset><legend>${t('Who are you?')}</legend>
                <div class="role-grid">${choices.map(role => `<label>
                    <input type="radio" name="role" value="${role}" ${role === selectedRole ? 'checked' : ''}>
                    ${symbol(role)}<span>${t(role === 'guardian' ? 'Parent / Guardian' : roles[role])}</span>
                </label>`).join('')}</div></fieldset>
            </section>
            <button type="submit">${t(registering ? 'Create account' : 'Sign in')}${symbol('arrow')}</button>
            <section class="showcase" aria-label="${t('Sports')}">
                <img alt=""><div class="slide-index"></div><h2></h2>
                <div class="row">
                    <button type="button" aria-label="${t('Previous sport')}" data-step="-1">${symbol('previous')}</button>
                    <button type="button" aria-label="${t('Next sport')}" data-step="1">${symbol('next')}</button>
                    <button type="button" id="autoplay" ${registering ? 'hidden' : ''}></button>
                </div>
            </section>
        </form>`;
    const form = document.querySelector('#auth');
    const updateRole = () => {
        selectedRole = form.elements.role.value;
        if (registering) form.querySelector('#guardian-signup').hidden = selectedRole !== 'guardian';
        form.querySelector('.toggle-auth').hidden = selectedRole === 'admin';
    };
    form.querySelectorAll('[name=role]').forEach(input => input.onchange = updateRole);
    updateRole();
    form.querySelectorAll('.reveal').forEach(button => {
        button.onclick = () => {
            const input = button.previousElementSibling;
            const reveal = input.type === 'password';
            input.type = reveal ? 'text' : 'password';
            button.setAttribute('aria-label', t(reveal ? 'Hide password' : 'Show password'));
            button.setAttribute('aria-pressed', String(reveal));
        };
    });
    setupShowcase(form, registering);
    if (registering) {
        form.oninput = () => {
            const {password, confirmation} = form.elements;
            confirmation.setCustomValidity(confirmation.value === password.value ? '' : t('Passwords must match.'));
        };
    }
    form.onsubmit = event => {
        event.preventDefault();
        const body = Object.fromEntries(new FormData(form));
        if (registering) {
            delete body.confirmation;
            body.adult = Boolean(body.adult);
            body.consent = Boolean(body.consent);
        }
        action(form, async () => {
            me = await api(registering ? '/register' : '/login', 'POST', body);
            await openStartPage();
        });
    };
}

function setupShowcase(form, registering) {
    const names = ['Tennis', ...sports.map(s => s.name).filter(name => name !== 'Tennis')];
    const stage = form.querySelector('.showcase');
    const gear = form.querySelector('.equipment');
    const auto = form.querySelector('#autoplay');
    const backdrop = root.querySelector('.court');
    function show(sport) {
        featuredSport = sport;
        document.body.dataset.sport = sport;
        if (registering) form.elements.sport.value = sport;
        const image = new Image();
        image.alt = '';
        image.src = sportPhoto(sport);
        stage.querySelector('img').replaceWith(image);
        const equipment = gear.querySelector('img');
        equipment.src = sportPhoto(sport, true);
        if (!reducedMotion.matches) {
            equipment.animate([
                {opacity: .2, transform: 'translateY(12px) rotate(-9deg) scale(.93)'},
                {opacity: 1, transform: 'none'},
            ], {duration: 550, easing: 'ease-out'});
        }
        backdrop.replaceChildren();
        if (sport !== 'Tennis') backdrop.append(image.cloneNode());
        stage.querySelector('h2').textContent = t(sport);
        stage.querySelector('.slide-index').textContent = [names.indexOf(sport) + 1, names.length]
            .map(value => String(value).padStart(2, '0')).join(' / ');
    }
    function step(delta) {
        show(names[(names.indexOf(featuredSport) + delta + names.length) % names.length]);
    }
    function autoplay(on) {
        clearInterval(showcaseTimer);
        auto.innerHTML = symbol(on ? 'pause' : 'play');
        auto.setAttribute('aria-label', t(on ? 'Pause slideshow' : 'Play slideshow'));
        showcaseTimer = on ? setInterval(() => {
            if (!document.hidden && !form.querySelector('.credentials:focus-within')) step(1);
        }, 9000) : null;
    }
    stage.querySelectorAll('[data-step]').forEach(button => {
        button.onclick = () => {
            autoplay(false);
            step(Number(button.dataset.step));
        };
    });
    if (registering) form.elements.sport.onchange = event => show(event.target.value);
    auto.onclick = () => autoplay(!showcaseTimer);
    show(featuredSport);
    autoplay(!registering && !reducedMotion.matches);
    gear.onpointermove = event => {
        if (reducedMotion.matches) return;
        const rect = gear.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - .5;
        const y = (event.clientY - rect.top) / rect.height - .5;
        gear.querySelector('img').style.transform = `perspective(650px) translate(${x * 30}px,${y * 18}px) rotateY(${x * 34}deg) rotateZ(${x * 24}deg)`;
    };
    gear.onpointerleave = () => gear.querySelector('img').style.transform = '';
}

function sportHero() {
    return `<section class="sport-hero">
        <img alt="">
        <select id="hero-sport" aria-label="${t('Primary sport')}">${options(me.sport)}</select>
        <h1></h1>
        <a class="upload-link" href="#upload">${t('Upload video')}${symbol('arrow')}</a>
        <div class="hero-links">
            ${btn('Training', 'training')}<a href="#video-list">${t('My recordings')}</a>
        </div>
        <div class="latest"></div>
    </section>`;
}

function updateSportHero(sport, list) {
    const hero = root.querySelector('.sport-hero');
    document.body.dataset.sport = sport;
    hero.querySelector('h1').textContent = t(sport);
    const image = new Image();
    image.alt = '';
    image.src = sportPhoto(sport);
    hero.querySelector('img').replaceWith(image);
    hero.querySelector('select').value = sport;
    updateLatestRecording(sport, list);
}

function updateLatestRecording(sport, list) {
    const recent = list.find(video => video.sport === sport && video.status === 'complete');
    root.querySelector('.latest').innerHTML = recent
        ? `<button type="button" data-action="report:${esc(recent.id)}">
            <span>${t('Watch and improve')}<strong>${esc(recent.title)}</strong></span>${symbol('arrow')}</button>`
        : '';
}
