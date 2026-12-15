'use strict';

let stopBackdrop;
function sportsBackdrop(signedIn) {
    if (!signedIn) {
        stopBackdrop?.();
        stopBackdrop = null;
        return;
    }
    if (stopBackdrop) return;
    const scene = document.querySelector('.track-light');
    const canvas = document.createElement('canvas');
    canvas.className = 'sports-tunnel';
    const ctx = canvas.getContext('2d', {alpha:false});
    if (!ctx) return;
    const toggle = document.createElement('button');
    toggle.id = 'background-motion';
    toggle.type = 'button';
    const words = [
        'sprint', 'power', 'rally', 'focus', 'stride', 'tempo', 'serve', 'speed',
        'agility', 'balance', 'relay', 'finish', 'drive', 'lift', 'pace', 'pivot',
        'volley', 'recovery', 'stamina', 'podium', 'endurance', 'rhythm', 'footwork', 'timing',
        'swing', 'precision', 'smash', 'strength', 'dribble', 'strike', 'pass', 'cadence',
    ];
    let elapsed = 0, last = 0, request = 0;
    let paused = scene.classList.contains('still');
    // Project the actual outlines once per word, then move the whole
    // cross-section. Local coordinates run from -1 to 1 around the centre.
    const paths = new Map();
    function lettering(word, face) {
        const key = face + word;
        if (paths.has(key)) return paths.get(key);
        const path = new Path2D();
        const glyphs = [...word].map(c => podiumOutlines[c]);
        const width = glyphs.reduce((sum,[advance]) => sum + advance,0);
        let start = 0;
        const sign = face % 2 ? 1 : -1;
        function project(x,y) {
            const u = (start+x)/width - .5;
            const v = (y-285)/1000;
            if (face < 2) {
                const depth = .75 + sign*u*.397;
                return [sign*depth, -v*.71*depth];
            }
            const depth = .75 - sign*v*.28;
            return [u*1.18*depth, sign*depth];
        }
        for (const [advance, commands] of glyphs) {
            for (const [op,x,y,cx,cy] of commands) {
                if (op===0) path.moveTo(...project(x,y));
                else if (op===1) path.lineTo(...project(x,y));
                else if (op===2) path.quadraticCurveTo(...project(x,y),...project(cx,cy));
                else path.closePath();
            }
            start += advance;
        }
        paths.set(key,path);
        return path;
    }

    const panel = new Path2D('M1 -1 L1 1 L.5 .5 L.5 -.5 Z');
    const half = new Path2D('M1 -1 L1 0 L.5 0 L.5 -.5 Z');
    function paint() {
        const night = document.body.classList.contains('night');
        const dark = night ? '#121315' : '#d3d1cb';
        const pale = night ? '#393a3c' : '#f9f8f4';
        const onDark = night ? '#a3a29e' : '#fffefa';
        const onLight = night ? '#111214' : '#858581';
        const w = canvas.width/2, h = canvas.height/2;
        const phase = elapsed/9000;
        const index = Math.floor(phase);
        ctx.setTransform(1,0,0,1,0,0);
        ctx.fillStyle = night ? '#121315' : '#f3f2ee';
        ctx.fillRect(0,0,canvas.width,canvas.height);

        for (let layer=0; layer<4; layer++) {
            const scale = 2 ** (phase-index-layer);
            const even = (index+layer)%2===0;
            // Fade only at the distant vanishing point, never during word changes.
            ctx.globalAlpha = Math.min(1,Math.max(0,(scale-.125)*5));
            ctx.setTransform(w*scale,0,0,h*scale,w,h);
            for (let side=0; side<4; side++) {
                const light = (side>=2) === even;
                ctx.fillStyle = light ? pale : dark;
                ctx.fill(panel);
                if (side%2) {
                    ctx.fillStyle = light ? dark : pale;
                    ctx.fill(half);
                }
                ctx.rotate(Math.PI/2);
            }
            // Remap the near plane's local depth interval [.5, 1] to
            // [.5, 1/scale] so its text exits as a unit at the frame edge.
            const span = Math.min(1,2/scale-1);
            if (span < .09) continue;
            for (let face=0; face<4; face++) {
                ctx.save();
                const sign = face%2 ? 1 : -1;
                const offset = sign*(1-span)/2;
                const height = Math.min(1,.24+span);
                if (face<2) ctx.transform(span,0,0,height,offset,0);
                else ctx.transform(height,0,0,span,0,offset);
                ctx.globalAlpha *= Math.min(1,(span-.09)/.16);
                const step = Math.floor(elapsed/5200 + face*.23);
                const word = words[(step*7 + face*5) % words.length];
                const type = lettering(word,face);
                const leftInk = even ? onLight : onDark;
                const rightInk = even ? onDark : onLight;
                if (face<2) {
                    ctx.fillStyle = face===0 ? leftInk : rightInk;
                } else {
                    const split = ctx.createLinearGradient(-1,0,1,0);
                    split.addColorStop(.5, rightInk);
                    split.addColorStop(.5, leftInk);
                    ctx.fillStyle = split;
                }
                ctx.fill(type);
                ctx.restore();
            }
        }
        ctx.globalAlpha = 1;
    }

    function frame(now) {
        const delta = now-last;
        if (delta >= 1000/24) {
            elapsed += Math.min(100,delta);
            last = now;
            paint();
        }
        request = requestAnimationFrame(frame);
    }
    function sync() {
        cancelAnimationFrame(request);
        toggle.textContent = paused ? 'Resume background motion' : 'Pause background motion';
        if (document.hidden) return;
        paint();
        if (paused || reducedMotion.matches) return;
        last = performance.now();
        request = requestAnimationFrame(frame);
    }
    function resize() {
        const scale = Math.min(devicePixelRatio,2048/innerWidth,1400/innerHeight);
        canvas.width = Math.round(innerWidth*scale);
        canvas.height = Math.round(innerHeight*scale);
        sync();
    }
    toggle.onclick = () => {
        paused = !paused;
        scene.classList.toggle('still',paused);
        sync();
    };
    const theme = new MutationObserver(sync);
    theme.observe(document.body,{attributes:true,attributeFilter:['class']});
    reducedMotion.addEventListener('change',sync);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('resize',resize);
    resize();
    scene.append(canvas);
    document.querySelector('footer').append(toggle);
    stopBackdrop = () => {
        cancelAnimationFrame(request);
        theme.disconnect();
        reducedMotion.removeEventListener('change',sync);
        document.removeEventListener('visibilitychange',sync);
        window.removeEventListener('resize',resize);
        canvas.remove();
        toggle.remove();
    };
}
