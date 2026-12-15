'use strict';

const systemTheme = matchMedia('(prefers-color-scheme: dark)');
let appearance = 'system';
try { appearance = localStorage.getItem('podium-theme') || appearance; } catch {}

function applyAppearance() {
    const dark = appearance === 'dark' || (appearance === 'system' && systemTheme.matches);
    document.body.classList.toggle('night', Boolean(me && dark));
}
systemTheme.addEventListener('change', applyAppearance);

function experienceNav() {
    applyAppearance();
    if (!me) return;
    const choice = document.createElement('select');
    choice.id = 'appearance';
    choice.setAttribute('aria-label', 'Theme');
    choice.innerHTML = '<option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>';
    choice.value = appearance;
    choice.onchange = () => {
        appearance = choice.value;
        try { localStorage.setItem('podium-theme', appearance); } catch {}
        applyAppearance();
    };
    nav.append(choice);
    const dock = nav.querySelector('.net-links');
    for (const button of dock?.children || []) {
        const label = button.textContent.trim();
        button.setAttribute('aria-label',label);
        button.title = label;
    }
}

function weeklyPanel(data) {
    const panel = document.querySelector('#week-panel');
    const picker = panel.querySelector('select');
    const days = data.daily_load.slice(-7).map(row => row.day);
    const output = panel.querySelector('output');
    const graph = panel.querySelector('.week-bars');
    picker.innerHTML = '<option value="">All sports</option>' + options(me.sport);
    picker.value = '';
    picker.onchange = () => {
        const rows = data.sessions.filter(row => !picker.value || row.sport === picker.value);
        const times = days.map(day => rows.reduce((n,r) => n + (r.day === day ? r.seconds : 0),0));
        const peak = Math.max(...times,1);
        const active = times.filter(Boolean).length;
        const logged = new Set(rows.map(r=>r.day));
        const cursor = new Date(data.today);
        const back = () => cursor.setUTCDate(cursor.getUTCDate()-1);
        const trained = () => logged.has(cursor.toISOString().slice(0,10));
        if (!trained()) back();
        let streak = 0;
        while (trained()) { streak++; back(); }
        panel.querySelector('.week-total').textContent = number(times.reduce((a,b)=>a+b,0)/60) + ' min';
        panel.querySelector('.week-streak').textContent = streak + ' day streak';
        panel.querySelector('.week-ring').innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="43"/><circle cx="50" cy="50" r="43" pathLength="7" stroke-dasharray="${active} 7"/></svg>
            <b>${active}/7</b><small>Active days</small>`;
        graph.innerHTML = days.map((day,i)=>`<button type="button" aria-label="${day}, ${times[i]} seconds">
            <svg viewBox="0 0 30 88" preserveAspectRatio="none"><rect rx="5" y="${84-80*times[i]/peak}" width="30" height="${4+80*times[i]/peak}"/></svg>
            ${new Date(day).toLocaleDateString(locale,{weekday:'short',timeZone:'UTC'})}</button>`).join('');
        [...graph.children].forEach((button,i) => {
            button.onclick = () => {
                for (const b of graph.children) b.setAttribute('aria-pressed', String(button === b));
                output.textContent = days[i] + '  /  ' + duration(times[i]);
            };
        });
        graph.lastElementChild?.click();
    };
    picker.onchange();
}

function bindExperience() {
    if (!me) return;
    const hero = root.querySelector('.sport-hero');
    if (hero) {
        const upload = hero.querySelector('.upload-link');
        upload.onpointermove = e => {
            if (reducedMotion.matches || e.pointerType !== 'mouse') return;
            const box = upload.getBoundingClientRect();
            upload.style.translate = ((e.clientX-box.left-box.width/2)*.09)+'px '+((e.clientY-box.top-box.height/2)*.14)+'px';
        };
        upload.onpointerleave = () => upload.style.translate = '';
        let origin;
        hero.ontouchstart = e => { origin = e.touches.length === 1 ? e.touches[0] : null; };
        hero.ontouchend = e => {
            if (!origin || e.target.closest('button,select,a')) return;
            const dx = e.changedTouches[0].clientX-origin.clientX;
            const dy = e.changedTouches[0].clientY-origin.clientY;
            if (Math.abs(dx)>60 && Math.abs(dx)>2*Math.abs(dy)) hero.querySelector('[data-cycle="'+(dx<0?1:-1)+'"]').click();
        };
    }
    for (const pass of root.querySelectorAll('.pass-3d')) {
        pass.onpointermove = e => {
            if (reducedMotion.matches || e.pointerType !== 'mouse') return;
            const r = pass.getBoundingClientRect();
            pass.style.transform = `perspective(950px) rotateX(${(0.5-(e.clientY-r.top)/r.height)*12}deg) rotateY(${((e.clientX-r.left)/r.width-.5)*14}deg)`;
        };
        pass.onpointerleave = () => pass.style.transform = '';
        pass.onclick = () => pass.setAttribute('aria-pressed',String(pass.getAttribute('aria-pressed') !== 'true'));
    }
    const deck = root.querySelector('.reel-deck');
    if (deck && document.fullscreenEnabled) {
        const expand = document.createElement('button');
        expand.textContent = 'Full screen reels';
        expand.onclick = () => deck.requestFullscreen().catch(()=>notice('Full screen is unavailable.'));
        deck.before(expand);
    }
}

function journeyClock() {
    if (document.hidden) return;
    const clock = root.querySelector('.journey-clock');
    if (!clock) return;
    const seconds = Math.max(0,Math.floor((new Date(2036,0,1)-Date.now())/1000));
    clock.textContent = Math.floor(seconds/86400)+' days  '+[Math.floor(seconds/3600)%24, Math.floor(seconds/60)%60,seconds%60]
        .map(v=>String(v).padStart(2,'0')).join(':');
}
setInterval(journeyClock,1000);
