'use strict';

function reviewLab(record) {
    const {result,coaching,id}=record;
    const duration=Number(result.metrics.find(m=>m.label==='Clip duration')?.value || result.samples.at(-1)?.t || 0);
    const detected=coaching?.moments || [];
    const moments=detected.map(m=>m.seconds);
    if (!moments.length && record.playback?.synchronized!==false) {
        const candidates=result.samples.filter(s=>Number.isFinite(s.motion) && s.motion>0).sort((a,b)=>b.motion-a.motion);
        for (const sample of candidates) {
            if (moments.every(t=>Math.abs(t-sample.t)>=4)) moments.push(sample.t);
            if (moments.length===3) break;
        }
    }
    const summary=detected.length?'Pose analysis selected these review moments.':'Largest frame changes, including possible camera movement.';
    const lab=document.createElement('section');
    lab.className='card coach-lab';
    lab.innerHTML=`<h3>Training studio</h3>
        <details><summary>Automatic highlights</summary>
        <p>${moments.length?summary:'No usable movement timestamps for this recording.'}</p>
        <div class="row">${moments.map(t=>`<button data-jump="${t}">Review ${t.toFixed(1)}s</button>
        ${coaching?.export?`<a class="button" download href="/api/videos/${id}/clip?start=${Math.max(0,Math.min(duration-4,t-2))}">Download highlight</a>`:''}`).join('')}</div></details>
        <details><summary>Ask about this recording</summary>
        <p>Answers use saved observations and coaching cues. Try “How did my knees move?” or “What should I review?”</p>
        <label class="check" hidden><input type="checkbox" class="local-ai">Use local AI to select a supporting observation</label>
        <div class="lab-history" aria-live="polite"></div>
        <form class="row"><input aria-label="Ask the coach" required maxlength="300" placeholder="Ask about motion, joints or camera setup"><button>Ask coach</button></form></details>
        <details class="ghost-training"><summary>Ghost training</summary>
        <p>Compare two attempts filmed from the same angle. Use the offset to line up the movements.</p>
        <div class="row"><select aria-label="Overlay recording"><option value="">Choose a previous recording</option></select>
        <label>Offset in seconds<input type="number" min="-180" max="180" value="0" step="0.1"></label></div>
        <div class="overlay-output"></div></details>`;
    root.querySelector('.report-heading').after(lab);
    lab.querySelectorAll('[data-jump]').forEach(button=>button.onclick=()=>{
        const player=root.querySelector('#report-recording');
        const seconds = Number(button.dataset.jump);
        if (detected.length) {
            player.dispatchEvent(new CustomEvent('inspect-moment', {detail: seconds}));
        } else {
            player.pause();
            player.currentTime = seconds;
        }
        player.scrollIntoView({block:'center'});
    });
    function answer(question) {
        const query=question.toLowerCase();
        const selected = root.querySelector('[data-clip][aria-pressed="true"]');
        const measured = detected.filter(moment=>moment.observation);
        if (selected) {
            const current = detected[Number(selected.dataset.clip)];
            if (current?.observation) measured.unshift(...measured.splice(measured.indexOf(current), 1));
        }
        if (/fix|improve|correct|focus|review|work on|drill/.test(query) && !/camera|lighting|setup/.test(query)) {
            const relevant = measured.find(({observation:{joint}}) =>
                (!/knee|elbow|hip|shoulder|ankle/.test(query) || query.includes(joint.split('_')[1])) &&
                (!/left|right/.test(query) || query.includes(joint.split('_')[0])));
            if (relevant) return [measuredCue(relevant),t(checksBySport[record.sport]),t(clipCues[record.sport][2])].join(' ');
        }
        const joints=Object.keys(jointLabels).filter(key=>key.includes('_')).filter(key=>query.includes(key.split('_').pop()) &&
            (!query.includes('left')||key.startsWith('left')) && (!query.includes('right')||key.startsWith('right')));
        if (joints.length) return joints.map(key=>{
            const samples=result.samples.filter(s=>Number.isFinite(s[key]));
            if(samples.length<5) return jointLabels[key]+': too few clear observations.';
            const low=samples.reduce((a,b)=>a[key]<b[key]?a:b);
            const high=samples.reduce((a,b)=>a[key]>b[key]?a:b);
            return `${jointLabels[key]} ranged from ${low[key]}° at ${low.t}s to ${high[key]}° at ${high.t}s in the camera view.`;
        }).join(' ');
        if (/camera|quality|light|guidance|recording|improve|setup/.test(query)) return result.guidance.join(' ');
        if (/time|review|moment|highlight|focus/.test(query)) return moments.length?
            summary+' Review '+moments.map(t=>t.toFixed(1)+'s').join(', ')+'.':'No reliable timestamps were found.';
        const matching=result.metrics.filter(m=>m.value!=null && m.label.toLowerCase().split(' ').some(word=>word.length>3 && query.includes(word)));
        if (matching.length||/motion|summary|stats/.test(query)) return (matching.length?matching:result.metrics.filter(m=>m.value!=null)).map(m=>m.label+' '+m.value+' '+m.unit).join(' · ');
        return 'I can answer questions about this clip’s measured angles, duration, frame changes, camera setup and review moments.';
    }
    const local=lab.querySelector('.local-ai');
    api('/assistant').then(info=>{local.parentElement.hidden=!info.enabled;}).catch(()=>{});
    lab.querySelector('form').onsubmit=async e=>{
        e.preventDefault();
        const input=e.target.querySelector('input');
        const question=input.value;
        lab.querySelector('.lab-history').insertAdjacentHTML('beforeend',`<p><b>${esc(input.value)}</b></p><p>${esc(answer(input.value))}</p>`);
        input.value='';
        if(local.checked) {
            const response=document.createElement('p');
            lab.querySelector('.lab-history').append(response);
            response.textContent='Reading the measurements…';
            try {
                const result=await api('/assistant','POST',{question,recording:id});
                response.textContent='Supporting observation · '+result.answer;
            } catch(e){response.textContent=e.message;}
        }
    };
    const panel=lab.querySelector('.ghost-training');
    const select=panel.querySelector('select');
    const offset=panel.querySelector('input');
    const output=panel.querySelector('.overlay-output');
    let frame;
    function stop() {
        cancelAnimationFrame(frame);
        output.querySelectorAll('video').forEach(v=>v.pause());
    }
    panel.ontoggle=async()=>{
        if (!panel.open) {stop();return;}
        if(select.options.length>1) return;
        try {
            const videos=(await api('/videos')).filter(v=>v.id!==id && v.status==='complete' && v.sport===record.sport);
            videos.forEach(v=>select.add(new Option(v.title,v.id)));
            if (!videos.length) output.textContent='Upload a second completed attempt in this sport to compare.';
        } catch(e){notice(e.message);}
    };
    select.onchange=()=>{
        stop();
        output.replaceChildren();
        if(!select.value) return;
        output.innerHTML=`<div class="ghost-stage"><video muted playsinline controls src="/api/videos/${id}/file"></video>
            <video muted playsinline src="/api/videos/${select.value}/file"></video></div>`;
        const [main,ghost]=output.querySelectorAll('video');
        function sync() {
            if(!Number.isFinite(ghost.duration)) return;
            const t=main.currentTime+Number(offset.value);
            if(t<0 || t>=ghost.duration || main.paused) ghost.pause();
            else if(ghost.paused) ghost.play().catch(()=>{});
            if(Math.abs(ghost.currentTime-t)>.085) ghost.currentTime=Math.max(0,Math.min(t,ghost.duration));
            ghost.playbackRate=main.playbackRate;
        }
        function animate(){sync();if(!main.paused && main.isConnected) frame=requestAnimationFrame(animate);}
        main.onplay=()=>{cancelAnimationFrame(frame);animate();};
        main.onpause=()=>{cancelAnimationFrame(frame);ghost.pause();};
        main.onseeked=ghost.onloadedmetadata=offset.oninput=sync;
    };
    return stop;
}
