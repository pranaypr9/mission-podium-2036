'use strict';

const reactionEmoji = new Map([['Like','❤️'], ['Celebrate','🎉'], ['Support','💪'], ['Inspiring','💡']]);
function reactionLabel(kind, label = kind) {
    return `<span class="reaction-emoji" aria-hidden="true" data-emoji="${reactionEmoji.get(kind) || '❤️'}"></span>${esc(label)}`;
}

const openings = ['Trial', 'Scholarship', 'Tournament', 'Sponsorship', 'Job'];
const awards = ['Achievement', 'Medal', 'Certificate'];
const net = (path = '', method = 'GET', body) => api('/network' + path, method, body);
const socialLink = (label, destination, cls = 'secondary') => btn(label, 'social:' + destination, cls);
const netDate = timestamp => new Date(timestamp * 1000).toLocaleString(locale, {dateStyle:'medium', timeStyle:'short'});
const announcement = {mention:'mentioned you in a post',request:'sent you a connection request', connected:'accepted your request',
    follow:'followed you', comment:'commented on your post', like:'liked your post', repost:'reposted your update',
    apply:'applied for your opportunity', message:'sent you a message', endorse:'endorsed your skills'};
Object.assign(lineIcons, {
    home:'M3 11 12 3 21 11v10h-6v-7H9v7H3z',
    inbox:'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
    bell:'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 3 4 0M12 3V1',
    user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
    heart:'M12 21 3 12C-3 4 8 0 12 7 16 0 27 4 21 12z',
    repeat:'M3 11V6h16l-3-3m3 3-3 3M21 13v5H5l3 3m-3-3 3-3'
});

function networkNav() {
    const links = [['Home','social:feed','home'], ['My network','social:people','guardian'],
        ['Opportunities','social:jobs','sponsor'], ['Messages','social:messages','inbox'],
        ['Notifications','social:alerts','bell']];
    if (me.role === 'athlete') links.push(['Performance Centre','workspace','athlete']);
    else if (['scout','academy'].includes(me.role)) links.push(['Talent discovery','workspace','scout']);
    links.push(['Profile','profile','user']);
    return '<div class="net-links">' + links.map(([title, action, icon]) =>
        `<button type="button" data-action="${action}" ${page.split(':')[0] === action.replace('social:', 'social-') ? 'aria-current="page"' : ''}>
        ${symbol(icon)}${t(title)}</button>`).join('') + '</div>' + btn('Sign out','logout');
}

function attachment(p) {
    const src = '/api/network/media/' + encodeURIComponent(p.id);
    return p.photo ? `<img class="post-image" loading="lazy" alt="Photo attached by the author" src="${src}">`
        : p.video ? `<video controls playsinline preload="metadata" src="${src}"></video>` : '';
}

async function awardReview() {
    const list = await net('/awards');
    if (page !== 'workspace' || !list.length) return;
    root.insertAdjacentHTML('beforeend', `<section class="section stack"><h2>Achievement verification</h2>
        <p>Check evidence independently before verifying a claim.</p>${list.map(p => `<article class="card">
        <h3>${esc(p.name)} · ${esc(p.kind)}</h3><p>${esc(p.body)}</p>${attachment(p)}
        <button data-certify="${p.id}" data-state="${!p.verified}">${p.verified ? 'Revoke verification' : 'Verify achievement'}</button>
        </article>`).join('')}</section>`);
    root.querySelectorAll('[data-certify]').forEach(button => button.onclick = async () => {
        try {
            await net('/awards/' + button.dataset.certify + '?verified=' + button.dataset.state, 'PUT');
            await go('workspace');
        } catch (e) { notice(e.message); }
    });
}

function compose(recordings, selected, job) {
    const kinds = job ? openings : ['Update', 'Story', ...(me.role==='athlete'?['Reel']:[]), ...awards];
    const sport = recordings.find(v => v.id === selected)?.sport || me.sport;
    return `<details class="social-card composer" ${selected ? 'open' : ''}>
        <summary>${symbol('edit')}${job ? 'Publish an opportunity' : 'Share an update or achievement'}<span>＋</span></summary>
        <form class="stack" id="post-form">
        <div class="row fields">
            <label>Type<select name="kind">${kinds.map(k=>`<option>${k}</option>`).join('')}</select></label>
            <label>Sport<select name="sport">${options(sport)}</select></label>
        </div>
        <textarea required name="body" maxlength="3000" rows="4" placeholder="${job ? 'Title, location, eligibility and application deadline' : 'What did you work on today?'}" aria-label="Post text"></textarea>
        <small>Use #hashtags and @member codes from profiles. Stories expire after 24 hours. Choose an analysed video for a Reel.</small>
        <label>Photo · JPEG or PNG, up to 5 MB<input type="file" name="photo" accept="image/jpeg,image/png"></label>
        ${me.role === 'athlete' ? `<label>Or attach a completed recording<select name="video">
          <option value="">No recording</option>${recordings.map(v=>`<option value="${v.id}" data-sport="${esc(v.sport)}" ${selected===v.id?'selected':''}>${esc(v.title)} · ${esc(v.sport)}</option>`).join('')}</select></label>
          <button type="button" class="ghost" data-upload>Upload a new recording in Performance Centre ↗</button>` : ''}
        <p class="small">Achievements may be reviewed by administrators. Attach a photo for verification. Video posts share the recording only, without your private analysis.</p>
        <label class="check"><input name="consent" type="checkbox" required>I have permission to publish this content to all network members. No minors appear in the media.</label>
        <button>Publish to network</button></form></details>`;
}

function renderNetwork(data, section, id, recordings, trials) {
    const {alerts, seen} = data;
    data.arena ||= {items:[],board:{},week:'',today:''};
    const prefs = samplePreferences();
    const showSamples = !prefs.hidden && (section==='feed' || section==='person');
    const samples = showSamples ? sampleFeed() : {people:{}, posts:[]};
    const people = {...data.people,...samples.people};
    const posts = [...data.posts,...samples.posts];
    const actions = showSamples ? [...data.actions,...prefs.actions] : data.actions;
    async function interact(kind,target,body='') {
        if (samples.people[target]) return prefs.interact(kind,target,body);
        await net('/actions','POST',{kind,target,body});
    }
    const self = me.id;
    const members = Object.values(data.people);
    const mine = actions.filter(a => a.actor === self);
    const following = new Set(mine.filter(a=>a.kind==='follow').map(a=>a.recipient));
    const connections = new Set(actions.filter(a=>a.kind==='connected').map(a=>a.actor===self?a.recipient:a.actor));
    const requests = actions.filter(a=>a.kind==='request' && a.recipient===self);
    const pending = data.arena.items.filter(x=>x.target===self && x.status==='pending' && ['offer','duel'].includes(x.kind));
    const unread = alerts.filter(a=>a.created>seen).length+pending.length;
    const isPro = me.role !== 'athlete';
    const empty = text => `<div class="empty">${text}</div>`;
    const act = (kind, target, label, cls='secondary') => `<button type="button" class="${cls}" data-net="${kind}" data-target="${target}">${label}</button>`;
    const name = uid => `<button class="net-name" data-action="social:person:${uid}">${esc(people[uid].name)}${people[uid].verified ? '<span title="Verified professional" aria-label="Verified professional"> ✓</span>' : ''}</button>`;
    const tools = arenaTools(data,name,byline,card,connections);
    function byline(uid) {
        const p = people[uid];
        return `<div class="byline">${tools.portrait(uid)||`<span class="net-avatar">${esc(p.name.slice(0,1))}</span>`}<div>${name(uid)}${p.demo?'<span class="sample-tag">Demo</span>':''}
            <small>${esc(roles[p.role])} · ${esc(p.sport)} · ${esc(p.region)}</small></div></div>`;
    }
    function controls(uid) {
        if (people[uid].demo) return act('follow',uid,following.has(uid)?'Unfollow':'+ Follow');
        if (uid===self) return btn('Edit profile','profile');
        const requested = mine.some(a=>a.kind==='request' && a.recipient===uid);
        const incoming = requests.some(a=>a.actor===uid);
        return `<div class="row">${connections.has(uid) ? socialLink('Message','messages:'+uid,'primary') + act('disconnect',uid,'Disconnect')
            : incoming ? act('accept',uid,'Accept','primary') + act('disconnect',uid,'Decline')
            : requested ? act('disconnect',uid,'Cancel request') : act('request',uid,'Connect','primary')}
            ${act('follow',uid,following.has(uid)?'Unfollow':'+ Follow')}</div>`;
    }
    function profileCard(p) {
        const skills = actions.filter(a=>a.kind==='endorse' && a.recipient===p.id);
        return `<article class="social-card stack">${byline(p.id)}${p.demo?'':tools.profile(p)}
            ${p.demo?'<small>Fictional demo profile. Your interactions are saved only in this browser.</small>':''}
            <small>${[p.position,p.experience,p.competition_level].filter(Boolean).map(esc).join(' · ')}</small>
            ${p.bio?`<p>${esc(p.bio)}</p>`:''}
            <small>${actions.filter(a=>a.kind==='follow' && a.recipient===p.id).length} followers · ${posts.filter(post=>post.author===p.id && post.verified).length} verified achievements · ${posts.filter(post=>post.author===p.id && post.video).length} highlights</small>
            ${controls(p.id)}
            ${['scout','academy'].includes(me.role) && p.role==='athlete' && p.discoverable ? btn('View athlete passport and invite','athlete:'+p.id) : ''}
            ${skills.map(a=>`<div>${esc(a.body)} · Endorsed by ${name(a.actor)} ${a.actor===self?`<button data-revoke="${esc(a.body)}" data-target="${p.id}" class="ghost">Remove</button>`:''}</div>`).join('')}
            ${me.role==='coach' && p.role==='athlete' && connections.has(p.id) ? inlineForm('endorse',p.id,'Skill','Endorse') : ''}</article>`;
    }
    function inlineForm(kind, target, placeholder, label) {
        return `<form class="net-inline" data-kind="${kind}" data-target="${target}">
            <input required name="body" aria-label="${placeholder}" maxlength="${kind==='endorse'?80:1500}" placeholder="${placeholder}"><button>${label}</button></form>`;
    }
    function card(p) {
        const activity = actions.filter(a=>a.post===p.id);
        const has = k=>activity.some(a=>a.actor===self && a.kind===k);
        const count = k=>activity.filter(a=>a.kind===k).length;
        const opening = openings.includes(p.kind);
        const likes = activity.filter(a=>a.kind==='like');
        const reaction = likes.find(a=>a.actor===self)?.body || '';
        const shares = activity.filter(a=>a.kind==='repost');
        const comments = activity.filter(a=>a.kind==='comment').reverse();
        return `<article class="social-card post" id="post-${p.id}">
            ${shares.length?`<small>${name(shares[0].actor)} reposted this ${shares.length>1?'· '+shares.length+' reposts':''}</small>`:''}
            <div class="row between">${byline(p.author)}${p.author===self ? act('delete',p.id,opening?'Close':'Delete','ghost') : act('follow',p.author,following.has(p.author)?'Following':'+ Follow','ghost')}</div>
            <small>${awards.includes(p.kind)?'<span class="award-tag">'+esc(p.kind)+'</span>':esc(p.kind)}${p.verified?' ✓ Verified':''} · ${esc(p.sport)} · ${p.demo?'Demo story':netDate(p.created)}</small>
            <p>${richText(p.body,people)}</p>${p.demo?storyArt(p):attachment(p)}${tools.extras(p)}
            ${opening ? p.author===self ? `<details><summary>Applicants (${count('apply')})</summary>${activity.filter(a=>a.kind==='apply').map(a=>`<div>${byline(a.actor)}${controls(a.actor)}</div>`).join('')}</details>`
            : act('apply',p.id,has('apply')?(p.kind==='Tournament'?'Cancel registration':'Withdraw application'):(p.kind==='Tournament'?'Register for tournament':'Apply with network profile'),'primary') : ''}
            ${likes.length?`<small>${[...new Set(likes.map(a=>a.body||'Like'))].map(r=>reactionLabel(r)).join(' · ')} · ${likes.length} ${likes.length===1?'reaction':'reactions'}</small>`:''}
            <div class="post-tools"><div class="like-controls">${act('like',p.id,reactionLabel(reaction || 'Like', reaction || (has('like') ? 'Liked' : 'Like')) + ' ' + count('like'),has('like')?'selected':'ghost')}
            <button type="button" class="ghost" data-more aria-label="More reactions" aria-expanded="false" title="More reactions">${symbol('next')}</button></div>
            <button class="ghost" data-comments>${symbol('inbox')} Comment ${comments.length}</button>
            ${act('repost',p.id,symbol('repeat')+(has('repost')?'Undo repost':'Repost'),has('repost')?'selected':'ghost')}
            ${p.demo?'':`<button class="ghost" data-share="${p.id}">${symbol('arrow')} Share</button>`}</div>
            <div class="row reaction-list" hidden>${[...reactionEmoji.keys()].map(r=>`<button class="secondary" data-net="like" data-target="${p.id}" data-reaction="${r}">${reactionLabel(r)}</button>`).join('')}</div>
            <div class="comments" ${comments.length?'':'hidden'}>${comments.map(a=>`<p>${name(a.actor)} ${esc(a.body)}</p>`).join('')}
            ${inlineForm('comment',p.id,'Write a comment','Send')}</div></article>`;
    }
    const others = members.filter(p=>p.id!==self).sort((a,b)=>Number(b.sport===me.sport)-Number(a.sport===me.sport));
    const shortcuts = `<aside><section class="social-card stack">
        <img class="net-cover" src="${esc(sportPhoto(me.sport))}" alt="">
        ${byline(self)}
        ${socialLink('My network profile','person:'+self)}
        <div class="row between"><small>Connections</small><b>${connections.size}</b></div>
        <div class="row between"><small>Following</small><b>${data.actions.filter(a=>a.actor===self && a.kind==='follow').length}</b></div>
        <div class="row between"><small>New notifications</small><b>${unread}</b></div>
        ${['athlete','scout','academy'].includes(me.role)?btn('Trial invitations','trials'):''}
        <button class="ghost" data-leave>Pause network profile</button>
        </section></aside>`;
    const suggestions = `<aside class="net-suggestions"><section class="social-card stack">
        <h3>People to meet</h3>${others.filter(p=>!connections.has(p.id) && !following.has(p.id)).slice(0,4).map(p=>byline(p.id)).join('') || '<p>New members will appear here.</p>'}
        ${socialLink('Find people','people')}</section>
        ${showSamples?`<section class="social-card stack"><h3>Demo profiles</h3>${Object.keys(samples.people).slice(0,3).map(byline).join('')}</section>`:''}
        <section class="social-card stack"><h3>Open opportunities</h3>
        ${posts.filter(p=>openings.includes(p.kind)).slice(0,3).map(p=>socialLink(p.kind+' · '+p.sport,'post:'+p.id)).join('') || '<p>Verified organisations can publish openings here.</p>'}
        ${socialLink('Explore opportunities','jobs')}</section></aside>`;
    const titles = {...arenaTitles,feed:'Home feed',people:'My network',messages:'Messages',alerts:'Notifications',
                    jobs:'Opportunities',person:'Network profile',post:'Post'};
    let content = '';
    let filter;
    if (Object.hasOwn(arenaTitles,section)) {
        content=tools.screens(section,id);
    } else if (section==='people') {
        content = `<div class="social-card stack"><input type="search" placeholder="Search name, sport, position, region or level" aria-label="Search network">
            <div class="row fields"><label>Show<select id="group"><option>Everyone</option><option>Connections</option><option>Requests (${requests.length})</option><option>Following</option><option>Verified achievements</option><option>Video highlights</option></select></label>
            <label>Role<select id="net-role"><option value="">All roles</option>${['athlete','coach','academy','scout','sponsor'].map(k=>`<option value="${k}">${roles[k]}</option>`).join('')}</select></label></div></div>
            <div id="filtered" class="stack"></div>`;
        filter = () => {
            const group = root.querySelector('#group').selectedIndex;
            const role = root.querySelector('#net-role').value;
            const q = root.querySelector('[type=search]').value.toLowerCase().trim();
            return others.filter(p=>(!role || p.role===role) && [true,connections.has(p.id),requests.some(a=>a.actor===p.id),following.has(p.id),posts.some(post=>post.verified && post.author===p.id),posts.some(post=>post.video && post.author===p.id)][group]
                && [p.name,p.region,p.position,p.sport,p.competition_level,p.role].join(' ').toLowerCase().includes(q)).map(profileCard).join('') || empty('No members match these filters.');
        };
    } else if (section==='messages') {
        content = `<section class="social-card stack">${[...connections].map(uid=>socialLink(people[uid].name,'messages:'+uid,uid===id?'primary':'secondary')).join('') || empty('Connect with someone to start a private conversation.')}
        ${connections.has(id)?`${byline(id)}<small id="presence"></small><div class="chat" id="thread"></div>${inlineForm('message',id,'Private message','Send')}
        <form data-image="attachment" class="stack"><input type="hidden" name="peer" value="${esc(id)}"><label>Send a photo · JPEG or PNG<input type="file" required name="file" accept="image/jpeg,image/png"></label>
        <label class="check"><input type="checkbox" required>I can share this photo and no minors appear in it.</label><button>Send photo</button></form>`:''}</section>`;
    } else if (section==='alerts') {
        content = `<section class="social-card stack"><button data-seen>Mark all as read</button>
        ${pending.map(x=>socialLink(x.kind==='duel'?'New challenge':'New sponsorship offer',x.kind==='duel'?'compete':'deals')).join('')}
        ${trials.filter(tr=>tr.status==='pending').map(tr=>btn('Pending trial · '+tr.title,'trials')).join('')}
        ${alerts.map(a=>`<article class="alert ${a.created>seen?'fresh':''}">
            ${name(a.actor)} ${announcement[a.kind] || ''} <small>${netDate(a.created)}</small>
            ${a.kind==='request'? controls(a.actor) : a.kind==='message'?socialLink('Open chat','messages:'+a.actor):a.post?socialLink('View post','post:'+a.post):''}</article>`).join('') || empty('Your network activity will appear here.')}</section>`;
    } else if (section==='person') {
        content = people[id] ? profileCard(people[id]) + posts.filter(p=>p.author===id || actions.some(a=>a.post===p.id && a.actor===id && a.kind==='repost')).map(card).join('') : empty('Profile unavailable.');
    } else if (section==='post') {
        const post = posts.find(p=>p.id===id);
        content = post ? card(post) : empty('Post unavailable.');
    } else {
        const job = section==='jobs';
        const filters = job ? ['All opportunities','My applications',...openings] : ['For you','Achievements','Following','Trending','Latest'];
        content = (!job || isPro ? compose(recordings,id,job) : '') + `
            <div class="row between"><select aria-label="Filter posts" id="feed-filter" ${job?'':'hidden'}>${filters.map(f=>`<option>${f}</option>`).join('')}</select>
            ${job?'':`<div class="feed-tabs">${filters.map((f,i)=>`<button type="button" data-mode="${i}">${f}</button>`).join('')}</div>`}
            ${socialLink('Refresh',section,'ghost')}</div>
            ${job?'':`<div class="sample-setting"><small>${prefs.hidden?'Showing real members only':'Demo stories are fictional. Interactions with them stay on this device.'}</small>
                <button class="ghost" data-samples>${prefs.hidden?'Show demos':'Hide demos'}</button></div>`}
            <div id="filtered" class="stack"></div>`;
        filter = () => {
            const mode = root.querySelector('#feed-filter').value;
            root.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===mode)));
            const related = uid=>connections.has(uid)||following.has(uid);
            const shared = new Set(actions.filter(a=>a.kind==='repost' && related(a.actor)).map(a=>a.post));
            const score = p=>p.created + (related(p.author)||shared.has(p.id)?86400:0) + (p.sport===me.sport?43200:0);
            let items = posts.filter(p=>p.kind!=='Story');
            if (job) items = items.filter(p=>openings.includes(p.kind) && (mode==='All opportunities' ||
                (mode==='My applications'?mine.some(a=>a.post===p.id && a.kind==='apply'):p.kind===mode)));
            else if (mode==='Achievements') items = items.filter(p=>awards.includes(p.kind));
            else if (mode==='Following') items = items.filter(p=>related(p.author)||shared.has(p.id));
            else if (mode==='Trending') items = trendingPosts(items,actions);
            else if (mode==='Latest') items = items.filter(p=>!p.demo);
            else items.sort((a,b)=>a.demo || b.demo ? Number(!!a.demo)-Number(!!b.demo) : score(b)-score(a));
            return items.map(card).join('') || empty(job?'No openings match this selection.':mode==='Trending'?'Posts with reactions, comments or reposts this week will appear here.':'No updates here yet. Share a training milestone or find teammates.');
        };
    }
    root.innerHTML = arenaNav(section) + `<div class="network">${shortcuts}<section class="stream stack"><h1>${titles[section]}</h1>${content}</section>${suggestions}</div>`;
    const container = root.querySelector('.network');
    if (filter) {
        const refresh = () => root.querySelector('#filtered').innerHTML=filter();
        container.querySelectorAll('#feed-filter,#group,#net-role,[type=search]').forEach(el=>el.oninput=refresh);
        refresh();
    }
    const bell = nav.querySelector('[data-action="social:alerts"]');
    if (unread && bell) {
        bell.setAttribute('aria-label', 'Notifications');
        bell.insertAdjacentHTML('beforeend', `<b aria-hidden="true">${unread}</b>`);
    }
    const form = container.querySelector('#post-form');
    if (form?.elements.video) form.elements.video.onchange = () => {
        const sport = form.elements.video.selectedOptions[0].dataset.sport;
        if (sport && awards.includes(form.elements.kind.value)) form.elements.kind.value = 'Update';
        if (sport) form.elements.sport.value = sport;
    };
    if (form?.elements.video) form.elements.kind.onchange = () => {
        if (awards.includes(form.elements.kind.value)) form.elements.video.value = '';
    };
    let lastTyped=0;
    const input=container.querySelector('[data-kind=message] input');
    if(input) input.oninput=()=>{lastTyped=Date.now();};
    async function chat() {
        const thread=container.querySelector('#thread');
        if (!thread || !container.isConnected) return;
        const conversation=await net('/messages/'+id);
        if (!container.isConnected) return;
        const status=document.hidden?{}:await net('/presence/'+id+'?typing='+Boolean(input.value && Date.now()-lastTyped<3000),'PUT');
        if (!container.isConnected) return;
        container.querySelector('#presence').textContent=status.typing?'Typing…':status.online?'Online':'Away';
        const key=conversation.length+'-'+conversation.filter(m=>m.actor===self&&m.created<=status.read).length;
        if(thread.dataset.key!==key){
            thread.innerHTML=conversation.map(m=>`<p class="${m.actor===self?'sent':''}">${m.image?`<img class="post-image" alt="Shared photo" src="/api/network/image/${m.image}">`:esc(m.body)}
                <small>${netDate(m.created)} ${m.actor===self && m.created<=status.read?'· Read':''}</small></p>`).join('');
            thread.dataset.key=key;
            thread.scrollTop=thread.scrollHeight;
        }
        clearTimeout(poll);
        poll=setTimeout(()=>chat().catch(e=>notice(e.message)),2000);
    }
    chat().catch(e=>notice(e.message));
    if (section==='stories') {
        const nextExpiry = Math.min(...posts.filter(p=>p.kind==='Story').map(p=>p.created+86400));
        if(Number.isFinite(nextExpiry)) poll=setTimeout(()=>{if(container.isConnected) go(page);},Math.max(1200,nextExpiry*1000-Date.now()+100));
    }
    async function reload() {
        if (!container.isConnected) return;
        const y = window.scrollY;
        const draft = form?.parentElement.open ? new FormData(form) : null;
        const filters = [...container.querySelectorAll('#feed-filter,#group,#net-role,[type=search]')].map(el=>[el.id || 'search',el.selectedIndex ?? el.value]);
        const previousPage = page;
        await go(previousPage);
        if (page !== previousPage) return;
        const next = root.querySelector('#post-form');
        if (draft && next) {
            next.parentElement.open = true;
            for (const key of ['body','sport','kind','video']) {
                if (next.elements[key]) next.elements[key].value = draft.get(key) || '';
            }
            if (draft.get('photo')?.size) next.elements.photo.files = form.elements.photo.files;
        }
        for (const [key,value] of filters) {
            const el = root.querySelector(key==='search'?'[type=search]':'#'+key);
            if (!el) continue;
            if (key==='search') el.value=value;
            else el.selectedIndex=value;
            el.oninput();
        }
        window.scrollTo({top:y,behavior:'instant'});
    }
    bindArena(container,tools,data,reload);
    container.onsubmit = e => {
        e.preventDefault();
        const f = e.target;
        action(f, async () => {
            const payload = new FormData(f);
            if (f===form) {
                if (!payload.get('photo')?.size) payload.delete('photo');
                await net('/posts','POST',payload);
                notice('Published to the network.');
                if (container.isConnected) await go('social-'+section);
                return;
            }
            await interact(f.dataset.kind,f.dataset.target,payload.get('body'));
            if (f.dataset.kind==='message') { f.reset(); await chat(); }
            else await reload();
        });
    };
    container.onclick = async e => {
        const button = e.target.closest('button');
        if (!button || button.dataset.action || button.type==='submit' && button.form && !button.hasAttribute('data-upload')) return;
        const d = button.dataset;
        if ('mode' in d) {
            const select = container.querySelector('#feed-filter');
            select.selectedIndex = Number(d.mode);
            select.oninput();
            return;
        }
        if ('more' in d) {
            const options = button.closest('.post').querySelector('.reaction-list');
            options.hidden = !options.hidden;
            button.setAttribute('aria-expanded',String(!options.hidden));
            return;
        }
        if ('comments' in d) {
            const box = button.closest('.post').querySelector('.comments');
            box.hidden = false;
            box.querySelector('input').focus();
            return;
        }
        button.disabled = true;
        try {
            if ('share' in d) {
                const url = new URL('/', location.origin);
                url.searchParams.set('post', d.share);
                try {
                    await navigator.clipboard.writeText(url.href);
                    notice('Post link copied. Only network members can open it.');
                } catch { window.prompt('Copy this members-only link',url.href); }
                return;
            }
            if ('samples' in d) prefs.toggle();
            else if ('upload' in d) {
                await go('workspace');
                root.querySelector('#upload')?.scrollIntoView();
                return;
            } else if ('leave' in d) {
                if (!confirm('Hide your profile, activity and messages from the network until you rejoin?')) return;
                await net('/membership?active=false','PUT');
            } else if ('seen' in d) await net('/seen','PUT');
            else if (d.net==='delete') {
                if (!confirm('Remove this post and its interactions permanently?')) return;
                await net('/posts/'+d.target,'DELETE');
            } else if (d.net || d.revoke) {
                await interact(d.net || 'endorse', d.target, d.reaction==='Like' ? '' : d.revoke || d.reaction || (d.net==='like' ? mine.find(a=>a.kind==='like' && a.post===d.target)?.body : '') || '');
            } else return;
            await reload();
        } catch (error) { notice(error.message); }
        finally {button.disabled=false;}
    };
}

async function networkPage(route) {
    const destination = page;
    const [section,id] = route.split(':');
    if (me.role!=='athlete' && !me.verified) {
        root.innerHTML = '<section class="social-card form"><h2>Verification pending</h2><p>An administrator must verify your professional account before you can join.</p></section>';
        return;
    }
    const data = await net();
    if (destination!==page) return;
    if (!data.active) {
        root.innerHTML = `<section class="social-card join">
            <img class="net-cover" src="${esc(sportPhoto(me.sport))}" alt="">
            <h1>Join the sports network</h1>
            <p>Find teammates, meet verified coaches and discover opportunities.</p>
            <p>Members will see your name, role, sport, region, biography, playing position, experience, competition level, follows and posts. Only connections can message you.</p>
            <p>Your recordings and reports stay private to their existing audiences. Choose individual recordings to publish. Pausing hides your activity until you rejoin.</p>
            <button id="join-network">Join with my adult profile</button></section>`;
        root.querySelector('#join-network').onclick=async()=>{
            try { await net('/membership?active=true','PUT'); await go(destination); }
            catch (e) { notice(e.message); }
        };
        return;
    }
    if (section==='journey' && me.role==='athlete') data.training=await api('/training');
    const recordings = section==='feed' && me.role==='athlete' ? await api('/videos') : [];
    const trials = section==='alerts' && ['scout','academy','athlete'].includes(me.role) ? await api('/trials') : [];
    if (destination===page) renderNetwork(data, section, id, recordings.filter(v=>v.status==='complete'), trials);
}
