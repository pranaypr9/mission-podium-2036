'use strict';

const arenaTitles = {reels:'Reels', stories:'Stories', clubs:'Communities', saved:'Saved', journey:'Road to 2036',
    compete:'Challenges', map:'Talent map', matches:'Matches', deals:'Offers', fixtures:'Tournaments',
    shortlist:'Scout mode', privacy:'Privacy', tag:'Hashtag', resume:'Sports CV'};

function arenaNav(section) {
    const links = Object.entries(arenaTitles).filter(([key]) => {
        if (['tag','resume'].includes(key)) return false;
        if (key==='shortlist') return ['scout','academy'].includes(me.role);
        if (key==='journey') return me.role==='athlete';
        return key!=='deals' || ['sponsor','athlete'].includes(me.role);
    });
    return `<label class="arena-picker">Explore<select aria-label="Explore sports features"><option value="">Choose a feature</option>
        ${links.map(([key,label])=>`<option value="${key}" ${section===key?'selected':''}>${label}</option>`).join('')}<option value="person:${me.id}">Passport</option></select></label>
        <div class="arena-nav">${links.map(([key,label])=>socialLink(label,key,key===section?'primary':'ghost')).join('')}
        ${socialLink('Passport','person:'+me.id,section==='person'?'primary':'ghost')}</div>`;
}

function arenaButton(label,kind,target='',body='') {
    return `<button type="button" class="secondary" data-activity="${kind}" data-id="${esc(target)}" data-value="${esc(body)}">${esc(label)}</button>`;
}

function arenaForm(kind, target, label, hint, type='text') {
    return `<form class="stack" data-activity="${kind}" data-id="${esc(target)}">
        <label>${esc(hint)}<input type="${type}" name="body" required maxlength="600"></label>
        <button>${esc(label)}</button></form>`;
}

function richText(text, people) {
    return text.split(/(#[\p{L}\p{N}_]+|@[a-f0-9]{8}\b)/gu).map(token=>{
        if (/^#[\p{L}\p{N}_]+$/u.test(token)) return socialLink(token,'tag:'+token.slice(1),'net-name');
        if (/^@[a-f0-9]{8}$/.test(token)) {
            const person = Object.values(people).find(p=>p.id.startsWith(token.slice(1)));
            if (person) return socialLink('@'+person.name,'person:'+person.id,'net-name');
        }
        return esc(token);
    }).join('');
}

function arenaTools(data, name, byline, card, connections) {
    const {items,board,week,today} = data.arena;
    const {people,posts} = data;
    const self = me.id;
    const own = kind=>items.filter(x=>x.kind===kind && x.owner===self);
    const find = (kind,owner)=>items.find(x=>x.owner===owner && x.kind===kind);
    const saved = (kind,target)=>own(kind).find(x=>x.target===target);
    const toggle = (kind,target,add,remove)=>{
        const item=saved(kind,target);
        return item ? arenaButton(remove,'remove',item.id) : arenaButton(add,kind,target);
    };
    const photo = (kind,who)=>find(kind,who)?.id;
    const portrait = who => photo('portrait',who)?`<img class="net-avatar" alt="" src="/api/network/image/${photo('portrait',who)}">`:'';
    const block = html=>`<section class="social-card stack">${html}</section>`;
    const empty = msg=>`<div class="empty">${msg}</div>`;
    const scout = ['scout','academy'].includes(me.role);
    const athlete = me.role==='athlete';
    const medals = who=>posts.filter(p=>p.author===who && awards.includes(p.kind));
    const score = (who,key)=>board[who]?.[key]||0;
    const state = who=>find('map',who)?.body;
    const registered = posts.filter(p=>p.kind==='Tournament');
    const myEvents = registered.filter(p=>p.author===self || data.actions.some(a=>a.actor===self && a.post===p.id && a.kind==='apply'));
    const matches = Object.values(people).filter(p=>p.id!==self && p.sport===me.sport)
        .sort((a,b)=>Number(b.region===me.region)-Number(a.region===me.region));
    function profile(p) {
        const uid=p.id, mine=uid===self;
        const cover=photo('cover',uid);
        const badges=medals(uid).filter(x=>x.verified);
        return `<button type="button" class="pass-3d" aria-pressed="false" aria-label="Flip sports passport">
              <span class="pass-front"><img class="passport-banner" alt="" src="${cover?'/api/network/image/'+cover:esc(sportPhoto(p.sport))}">
              <span><small>${esc(p.sport)}</small><strong>${esc(p.name)}</strong></span></span>
              <span class="pass-back"><b>${badges.length} verified achievements</b>
              <span>This week &middot; ${score(uid,'days')} training days &middot; ${score(uid,'clips')} recordings</span></span>
              </button>
            <div class="row"><small>Mention @${esc(uid.slice(0,8))}</small>
            ${badges.length?'<span class="award-tag">Verified achiever</span>':''}
            ${score(uid,'days')>=3?'<span class="award-tag">Three-day club</span>':''}</div>
            ${mine?`<details><summary>Customise passport and share</summary>
                <p>These images are visible to other network members. Only upload photos you can share without minors.</p>
                ${['portrait','cover'].map(kind=>`<form data-image="${kind}" class="stack"><label>${kind==='portrait'?'Profile picture':'Cover photo'}<input type="file" required accept="image/jpeg,image/png" name="file"></label>
                <div class="row"><button>Upload</button>${photo(kind,uid)?arenaButton('Remove','remove',photo(kind,uid)):''}</div></form>`).join('')}
                <img class="passport-qr" loading="lazy" src="/api/network/qr" alt="Your network passport QR code">
                <small>Members only. A localhost link only opens on this computer.</small>
                <div class="row"><button data-passport>Copy passport link</button>${socialLink('Create sports CV','resume')}</div></details>`:
                `<div class="row">${scout && p.role==='athlete'?toggle('shortlist',uid,'Shortlist','Remove from shortlist'):''}
                ${athlete && p.role==='athlete' && connections.has(uid)?arenaButton('Challenge on training days','duel',uid,'days')+arenaButton('Challenge on skill videos','duel',uid,'clips'):''}</div>
                ${me.role==='sponsor' && p.role==='athlete'?arenaForm('offer',uid,'Send sponsorship offer','Equipment, scholarship or training support and terms'):''}
                <details><summary>Report or block</summary>${arenaForm('report',uid,'Report to admin','What happened? Include the post title or link.')}
                ${arenaButton('Block member','block',uid)}</details>`}
            ${medals(uid).length?`<h3>Trophy cabinet</h3><div class="trophies">${medals(uid).map(a=>socialLink((a.verified?'✓ ':'')+a.kind+' · '+a.body.slice(0,75),'post:'+a.id)).join('')}</div>`:''}`;
    }
    function extras(p) {
        if (p.demo) return '';
        return `<div class="row">${toggle('save',p.id,'Save','Unsave')}
            ${p.author!==self?arenaButton('Report','report',p.author,p.id):''}</div>
            ${p.kind==='Tournament'?`<strong>Match schedule · IST</strong>
            ${items.filter(x=>x.kind==='schedule' && x.target===p.id).map(x=>`<div>${esc(x.body)} ${x.owner===self?arenaButton('Remove','remove',x.id):''}</div>`).join('') || '<small>Fixtures pending</small>'}
            ${p.author===self?`<form data-activity="schedule" data-id="${p.id}" class="stack"><label>Date and time (IST)<input required name="when" type="datetime-local"></label>
            <label>Match and venue<input required name="body" maxlength="500"></label><button>Add match</button></form>`:''}`:''}`;
    }
    function proposals(kind) {
        return items.filter(x=>x.kind===kind).map(x=>{
            const sent=x.owner===self;
            const [start,metric]=x.body.split(' ');
            const current=kind==='duel' && start===week;
            return block(`<small>${sent?'Sent to':'From'} · ${esc(x.status)}</small>${byline(sent?x.target:x.owner)}
                <p>${kind==='offer'?esc(x.body):'Week of '+esc(start)+' · '+(metric==='days'?'Training days':'Completed recordings')}</p>
                ${current && x.status==='accepted'?`<strong>You ${score(self,metric)} · Opponent ${score(sent?x.target:x.owner,metric)}</strong>`:''}
                ${x.status==='pending' && (kind==='offer'||current)?`<div class="row">${sent?arenaButton('Withdraw','withdraw',x.id):arenaButton('Accept','accept',x.id)+arenaButton('Decline','decline',x.id)}</div>`:''}`);
        }).join('');
    }
    function mapView() {
        const locations = items.filter(x=>x.kind==='map');
        const rows=['..JK LA','...HP UK','..PB CH HR','..RJ DL UP ...SK ..AR','GJ ..MP .BR WB .AS NL','..MH CG JH .ML MN','DN .TS OD ..TR MZ','..KA AP','..GA TN PY','LD ..KL ...AN'];
        const keys='AN AP AR AS BR CH CG DN DL GA GJ HR HP JK JH KA KL LA LD MP MH MN ML MZ NL OD PY PB RJ SK TN TS TR UP UK WB'.split(' ');
        const tiles = rows.map(row=>`<div>${row.split(' ').map(cell=>{
            const key=cell.slice(-2);
            const region=INDIAN_STATES[keys.indexOf(key)];
            const count=locations.filter(x=>x.body===region).length;
            return '<i></i>'.repeat(cell.length-2)+`<button data-region="${esc(region)}" title="${esc(region)} · ${count}" aria-label="${esc(region)} · ${count}" class="${count?'populated':''}">${key}</button>`;
        }).join('')}</div>`).join('');
        return block(`<h3>India · state and territory view</h3><small>Schematic map. Highlighted tiles have participating members. Openings are grouped by the organiser’s region.</small>
            <div class="tile-map">${tiles}</div><label>Explore<select id="map-filter"><option value="">All India</option>${INDIAN_STATES.map(x=>`<option>${esc(x)}</option>`).join('')}</select></label>
            <div id="map-results" class="stack"></div>
            <form data-activity="map" class="stack"><label>Share your state on the map<select name="body" required><option value="">Choose a state or territory</option>${INDIAN_STATES.map(x=>`<option ${state(self)===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label>
            <button>Show me on the map</button></form>${find('map',self)?arenaButton('Leave map and rankings','remove',find('map',self).id):''}`);
    }
    function standings() {
        const sport = root.querySelector('#rank-sport').value;
        const scope = root.querySelector('#scope').value;
        const metric = root.querySelector('#metric').value;
        const list=items.filter(x=>x.kind==='league').map(x=>people[x.owner]).filter(p=>p.sport===sport &&
            (scope==='National' || (state(self) && state(p.id)===state(self) && (scope==='State' || (p.district && p.district===people[self].district)))))
            .sort((a,b)=>score(b.id,metric)-score(a.id,metric));
        root.querySelector('#standings').innerHTML=list.map(p=>`<div class="row between">${name(p.id)}<b>${score(p.id,metric)}</b></div>`).join('') ||
            empty('No ranked members here. State and district views use your shared map state and profile district.');
    }
    function screens(section,id) {
        switch(section) {
        case 'tag': return posts.filter(p=>p.body.toLowerCase().includes('#'+id.toLowerCase())).map(card).join('')||empty('No matching posts.');
        case 'saved': return posts.filter(p=>saved('save',p.id)).map(card).join('')||empty('Choose Save on a member post or opportunity.');
        case 'fixtures': return block('<h3>Your tournaments</h3>'+ (myEvents.map(p=>socialLink(p.body.slice(0,90),'post:'+p.id)).join('')||'<small>Register on a listing below.</small>')) + registered.map(card).join('');
        case 'stories': return posts.filter(p=>p.kind==='Story').map(card).join('')||empty('Publish a Story from Home. Each one expires after 24 hours.');
        case 'reels': {
            const clips=posts.filter(p=>p.video && p.kind!=='Story').sort((a,b)=>Number(b.kind==='Reel')-Number(a.kind==='Reel'));
            return clips.length?`<small>Swipe up for the next recording. Open a post for the full video.</small><div class="reel-deck">${clips.map(p=>`<article>${attachment(p)}<div>${byline(p.author)}<p>${esc(p.body.slice(0,120))}</p>${socialLink('Open post','post:'+p.id)}</div></article>`).join('')}</div>`:empty('Post a recording from Home to start the reel feed. Swipe vertically to browse.');
        }
        case 'clubs': return block('<h3>Sport communities</h3><small>Community updates are visible across the network.</small>'+sports.map(({name:s})=>`<div class="row between">${socialLink(s,'clubs:'+s)}${toggle('club',s,'Join','Leave')}</div>`).join(''))+
            posts.filter(p=>p.kind!=='Story' && (id?p.sport===id:saved('club',p.sport))).map(card).join('');
        case 'map': return mapView();
        case 'privacy': return block('<h3>Blocked members</h3>'+ (own('block').map(x=>`<div>${esc(x.body)} ${arenaButton('Unblock','remove',x.id)}</div>`).join('')||'<small>No blocked members.</small>')+'<p>Report or block a member from their network profile. A block hides activity in both directions on the social network.</p>');
        case 'matches': {
            const listings=posts.filter(p=>openings.includes(p.kind)&&p.sport===me.sport && p.author!==self);
            return block(`<h3>Matched to ${esc(me.sport)}</h3><small>Same sport, with local profiles first.</small>${matches.map(p=>byline(p.id)).join('')||'<p>No matching members yet.</p>'}`)+listings.map(card).join('');
        }
        case 'deals': return block('<h3>Sponsorship proposals</h3><p>Offers record interest and terms. No payment is collected or transferred.</p>')+proposals('offer')+
            (me.role==='sponsor'?block('<h3>Find athletes</h3>'+Object.values(people).filter(p=>p.role==='athlete').map(p=>byline(p.id)).join('')):'');
        case 'shortlist': return block('<h3>Compare shortlisted athletes</h3>'+socialLink('Find athletes','people')+
            own('shortlist').map(x=>`<div>${byline(x.target)}<p>${esc(people[x.target].position)} · ${esc(people[x.target].competition_level)} · ${medals(x.target).filter(a=>a.verified).length} verified achievements</p>
            ${posts.filter(p=>p.author===x.target && p.video && p.kind!=='Story').map(p=>attachment(p)).join('')}
            ${people[x.target].discoverable?btn('Invite to trial','athlete:'+x.target):''}${arenaButton('Remove','remove',x.id)}</div>`).join(''));
        case 'compete': return block(`<h3>Week of ${week} · IST</h3><p>Fitness challenge · log three training days. Skill challenge · complete two practice recordings. Counts track participation, not skill level.</p>
            ${athlete?`<strong>${score(self,'days')} / 3 training days · ${score(self,'clips')} / 2 clips</strong>
            <small>Joining shares your district and weekly totals with members. Head-to-head challenges share totals with your opponent once accepted.</small>
            ${!state(self)?socialLink('Choose your state to compete','map'):toggle('league','','Join rankings','Leave rankings')}`:''}
            <div class="row fields"><label>Scope<select id="scope"><option>National</option><option>State</option><option>District</option></select></label>
            <label>Sport<select id="rank-sport">${options(me.sport)}</select></label>
            <label>Rank by<select id="metric"><option value="days">Training days</option><option value="clips">Recordings</option></select></label></div><div id="standings"></div>`)+
            block('<h3>Head to head</h3><small>Open an athlete connection’s profile to challenge them for this week.</small>'+socialLink('My network','people'))+proposals('duel');
        case 'resume': return block(`<div class="cv"><h2>${esc(me.name)}</h2><p>${[me.sport,people[self].position,me.region,people[self].experience,people[self].competition_level].filter(Boolean).map(esc).join(' · ')}</p>
            <p class="cv-summary" contenteditable="true" aria-label="Edit CV introduction">${esc(me.bio || me.sport+' athlete based in '+me.region+'.')}</p><h3>Achievements</h3>${medals(self).map(p=>`<p>${p.verified?'✓ Verified':'Self-reported'} · ${esc(p.body)}</p>`).join('')}
            <h3>Coach endorsements</h3>${data.actions.filter(a=>a.kind==='endorse'&&a.recipient===self).map(a=>`<p>${esc(a.body)} · ${esc(people[a.actor].name)}</p>`).join('')}
            <img class="passport-qr" src="/api/network/qr" alt="Passport QR code"><small>Network passport · sign-in required</small></div><button hidden data-generate>Build introduction from profile and verified results</button><button data-print>Print or save PDF</button>`);
        case 'journey': {
            const logs = new Set(data.training?.sessions.map(s=>s.day));
            const day=new Date(today);
            let streak=0;
            if (!logs.has(today)) day.setUTCDate(day.getUTCDate()-1);
            while (logs.has(day.toISOString().slice(0,10))) { streak++; day.setUTCDate(day.getUTCDate()-1); }
            const goals=own('goal');
            const done=goals.filter(x=>x.status==='done').length;
            return `<div class="road-panel"><img alt="" src="${esc(sportPhoto(me.sport))}">
                <div><small>UNTIL 1 JAN 2036</small><div class="journey-clock"></div><small>TRAINING STREAK</small><strong>${streak} ${streak===1?'day':'days'}</strong>
                <p>${medals(self).length} achievements · ${done} of ${goals.length} milestones</p>
                <progress value="${done}" max="${goals.length||1}" aria-label="Milestones completed"></progress></div></div>`+block(`<h3>This week</h3><div>${score(self,'days')} training days · ${score(self,'clips')} recordings</div><div>${score(self,'days')>=3?'🏅 Consistency badge':''} ${score(self,'clips')>=2?'🏅 Practice badge':''}</div>
                <div class="row">${btn('Log training','training')}${btn('Olympic benchmarks','benchmarks')}</div>
                ${arenaForm('goal','','Add milestone','Private goal and target date')}
                ${goals.map(x=>`<div class="journey-stop ${x.status==='done'?'finished':''}">${esc(x.body)} ${x.status==='done'?'✓ Complete':arenaButton('Complete','finish',x.id)} ${arenaButton('Delete','remove',x.id)}</div>`).join('')}
                <h3>Competition history</h3>${myEvents.map(p=>socialLink(p.body.slice(0,70),'post:'+p.id)).join('') || '<small>Your tournament registrations and achievements will appear here.</small>'}`)+medals(self).map(card).join('');
        }
        }
    }
    return {profile, portrait, extras, screens, standings, state};
}

function bindArena(container, tools, data, reload) {
    root.querySelector('.arena-picker select').onchange=e=>{if(e.target.value) go('social-'+e.target.value);};
    const generate=container.querySelector('[data-generate]');
    if(generate) api('/assistant').then(info=>{generate.hidden=!info.enabled;}).catch(()=>{});
    const filter = container.querySelector('#map-filter');
    if (filter) {
        filter.onchange=()=>{
            const people=Object.values(data.people).filter(p=>tools.state(p.id) && (!filter.value||tools.state(p.id)===filter.value));
            const links=people.map(p=>socialLink(p.name+' · '+roles[p.role]+' · '+tools.state(p.id),'person:'+p.id));
            const opportunities=data.posts.filter(p=>openings.includes(p.kind)&&people.some(person=>person.id===p.author));
            container.querySelector('#map-results').innerHTML=links.join('')+opportunities.map(p=>socialLink(p.kind+' · '+p.body.slice(0,60),'post:'+p.id)).join('') || '<small>No participants in this area yet.</small>';
        };
        filter.onchange();
        container.querySelectorAll('[data-region]').forEach(b=>b.onclick=()=>{filter.value=b.dataset.region;filter.onchange();});
    }
    if (container.querySelector('#scope')) {
        container.querySelectorAll('#scope,#rank-sport,#metric').forEach(el=>el.onchange=tools.standings);
        tools.standings();
    }
    container.addEventListener('play',e=>{
        if (e.target.tagName==='VIDEO') container.querySelectorAll('video').forEach(v=>{if (v!==e.target) v.pause();});
    },true);
    bindExperience();
    journeyClock();
    const deck=container.querySelector('.reel-deck');
    if (deck) deck.querySelectorAll('video').forEach(v=>{
        v.addEventListener('timeupdate',()=>{if (v.currentTime>=30) {v.pause();v.currentTime=0;}});
    });
    if (deck) deck.onscroll=()=>deck.querySelectorAll('video').forEach(v=>{
        if (Math.abs(v.getBoundingClientRect().top-deck.getBoundingClientRect().top)>v.clientHeight*.6) v.pause();
    });
    container.addEventListener('click', async e=>{
        const button=e.target.closest('button');
        if (!button) return;
        const d=button.dataset;
        if ('generate' in d) {
            button.disabled=true;
            try {
                const result=await api('/assistant','POST',{});
                container.querySelector('.cv-summary').textContent=result.answer;
                notice('Review and edit your introduction before printing.');
            } catch(e){notice(e.message);}
            finally{button.disabled=false;}
            return;
        }
        if ('print' in d) {window.print();return;}
        if ('passport' in d) {
            const url=location.origin+'/?passport='+me.id;
            try { await navigator.clipboard.writeText(url); notice('Passport link copied.'); }
            catch {window.prompt('Members-only passport link',url);}
            return;
        }
        if (!d.activity) return;
        if (d.activity==='block'&&!confirm('Block this member and remove your network connection, offers and challenges?')) return;
        let body=d.value;
        if (d.activity==='report') {
            const reason=prompt('What should the administrator review?');
            if (!reason?.trim()) return;
            body='Post '+body+' · '+reason;
        }
        button.disabled=true;
        try {
            await net('/activity','POST',{kind:d.activity,target:d.id,body});
            if (d.activity==='block') await go('social-people');
            else if (d.activity==='report') notice('Report submitted for review.');
            else await reload();
        } catch(error){notice(error.message);}
        finally{button.disabled=false;}
    });
    container.addEventListener('submit', e=>{
        const form=e.target;
        if (!form.dataset.image && !form.dataset.activity) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        action(form,async()=>{
            const payload=new FormData(form);
            if (form.dataset.image) await net('/image/'+form.dataset.image,'POST',payload);
            else {
                const body=(payload.has('when')?payload.get('when').replace('T',' ')+' · ':'')+payload.get('body');
                await net('/activity','POST',{kind:form.dataset.activity,target:form.dataset.id,body});
                if (form.dataset.activity==='report') notice('Report submitted for review.');
            }
            await reload();
        });
    },true);
}

async function moderation() {
    const list=await net('/reports');
    if (page!=='workspace'||!list.length) return;
    root.insertAdjacentHTML('beforeend',`<section class="section stack"><h2>Network reports</h2>
    ${list.map(r=>`<article class="card"><h3>${esc(r.name)} · ${esc(r.status)}</h3><p>${esc(r.body)}</p>
        <button data-moderate="${r.id}" value="${r.suspended?'restore':'suspend'}">${r.suspended?'Restore':'Suspend'} network access</button>
        <button data-moderate="${r.id}" value="dismiss">Dismiss</button></article>`).join('')}</section>`);
    root.querySelectorAll('[data-moderate]').forEach(button=>button.onclick=async()=>{
        if (!confirm('Confirm this moderation decision?')) return;
        try {await net('/reports/'+button.dataset.moderate+'?decision='+button.value,'PUT');await go('workspace');}
        catch(e){notice(e.message);}
    });
}


setInterval(async()=>{
    const bell=nav.querySelector('[data-action="social:alerts"]');
    if (!bell || document.hidden || !me || (!me.network_active && !root.querySelector('.network'))) return;
    try {
        const {count}=await net('/unread');
        if (!bell.isConnected) return;
        bell.querySelector('b')?.remove();
        if (count) bell.insertAdjacentHTML('beforeend',`<b aria-hidden="true">${Number(count)}</b>`);
    } catch { /* Navigation rechecks the session. */ }
},10000);
