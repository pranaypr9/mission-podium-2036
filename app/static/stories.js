'use strict';

// Illustrative posts never enter the member directory, database or notifications.
const sampleStories = [
    ['Aarohi Menon','Athletics','Kochi','athlete','400 m sprinter','Medal',
     'Gold in the 400 m final','I ran 55.82 seconds today. My first time under 56, and my first senior district gold. Thank you to the relay squad who stayed to cheer me down the home straight.'],
    ['Kabir Gill','Football','Chandigarh','athlete','Midfielder','Achievement',
     'First start for the senior team','After a season on the bench, I played all 90 minutes and set up our equaliser. I still have the match ball on my desk.'],
    ['Neha Kulkarni','Badminton','Pune','coach','Doubles coach','Update',
     'One drill for a faster first step','In pairs, have the feeder alternate between two corners. Watch the racket face, split step at contact and return to base after each shot. Which corner catches you late?'],
    ['Samira Khan','Boxing','Bhopal','athlete','Flyweight','Certificate',
     'Completed my first coaching course','I passed the foundation coaching assessment. Next week I get to help run the footwork station with the adult beginners at my club.'],
    ['Westline Tennis Academy','Tennis','Bengaluru','academy','Player development','Update',
     'Open practice for doubles players','Our weekend session pairs up adult players looking for a doubles partner. We’ll play short sets and rotate partners between rounds.'],
    ['Devika Singh','Weightlifting','Patiala','athlete','Weightlifter','Achievement',
     'A new personal best of 92 kg','My last clean and jerk was the one that counted. I missed it twice in training last week and made it on my final attempt at the meet.'],
    ['Arjun Bose','Wrestling','Kolkata','athlete','Freestyle wrestler','Medal',
     'Bronze at the state championships','I lost my opening bout last year. This time I won three matches and came home with my first state medal.']
];

function sampleFeed() {
    const people = {};
    const posts = sampleStories.map(([name,sport,region,role,position,kind,title,body], i) => {
        const author = 'demo-' + i;
        people[author] = {id:author, name, sport, region, role, position, demo:true};
        return {id:author, author, sport, kind, title, body, demo:true};
    });
    return {people, posts};
}

function samplePreferences() {
    const key = 'podium-demo-v1-' + me.id;
    let state = {hidden:false, actions:[]};
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        if (Array.isArray(saved?.actions)) state = saved;
    } catch {}
    function save() {
        localStorage.setItem(key, JSON.stringify(state));
    }
    return {
        ...state,
        toggle() { state.hidden = !state.hidden; save(); },
        interact(kind, target, body) {
            if (!['follow','like','comment','repost'].includes(kind)) return;
            if (kind === 'comment' && !body.trim()) throw Error('Write a comment first.');
            const index = state.actions.findIndex(a=>a.kind===kind && a.recipient===target);
            const previous = index >= 0 && kind !== 'comment' ? state.actions.splice(index,1)[0] : null;
            if (!previous || (kind==='like' && previous.body!==body)) {
                state.actions.unshift({actor:me.id,recipient:target,kind,post:target,body,created:Date.now()/1000});
            }
            save();
        }
    };
}

function storyArt(post) {
    return `<div class="story-art">
        <img src="${esc(sportPhoto(post.sport))}" alt="" loading="lazy">
        <div><span>${esc(post.sport)} · ${esc(post.kind)}</span><strong>${esc(post.title)}</strong></div>
    </div>`;
}

function trendingPosts(posts, actions) {
    const activity = new Map();
    const now = Date.now()/1000;
    for (const a of actions) {
        if (!['like','comment','repost'].includes(a.kind) || now-a.created > 604800) continue;
        if (!activity.has(a.post)) activity.set(a.post, new Set());
        activity.get(a.post).add(a.actor);
    }
    const score = p => activity.get(p.id)?.size || 0;
    return posts.filter(p=>!p.demo && score(p)).sort((a,b)=>score(b)-score(a) || b.created-a.created);
}
