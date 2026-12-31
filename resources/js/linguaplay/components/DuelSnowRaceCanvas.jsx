import React, { useEffect, useRef } from 'react';

const STUMBLE_DURATION = 1.55;

function dampFactor(rate, dt) {
    return 1 - Math.exp(-rate * dt);
}

function lerp(a, b, f) {
    return a + (b - a) * f;
}

function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) {
            h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        } else if (max === g) {
            h = ((b - r) / d + 2) / 6;
        } else {
            h = ((r - g) / d + 4) / 6;
        }
    }
    return [h * 360, s, l];
}

function hslToRgb(h, s, l) {
    h = (((h % 360) + 360) % 360) / 360;
    if (s === 0) {
        const v = Math.round(l * 255);
        return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (u) => {
        if (u < 0) {
            u += 1;
        }
        if (u > 1) {
            u -= 1;
        }
        if (u < 1 / 6) {
            return p + (q - p) * 6 * u;
        }
        if (u < 1 / 2) {
            return q;
        }
        if (u < 2 / 3) {
            return p + (q - p) * (2 / 3 - u) * 6;
        }
        return p;
    };
    return [
        Math.round(hue2rgb(h + 1 / 3) * 255),
        Math.round(hue2rgb(h) * 255),
        Math.round(hue2rgb(h - 1 / 3) * 255),
    ];
}

function buildMintPenguin(img) {
    const oc = document.createElement('canvas');
    oc.width = img.width;
    oc.height = img.height;
    const octx = oc.getContext('2d');
    octx.drawImage(img, 0, 0);
    const id = octx.getImageData(0, 0, oc.width, oc.height);
    const d = id.data;
    const W = oc.width;
    const H = oc.height;

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            if (d[i + 3] < 20) {
                continue;
            }
            const nx = x / W;
            const ny = y / H;
            // Preserve authentic orange beak and feet
            const inBeak = nx > 0.41 && nx < 0.65 && ny > 0.28 && ny < 0.44;
            const inFeet = ny > 0.88;
            if (inBeak || inFeet) {
                continue;
            }
            const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
            if (s > 0.28 && ((h >= 0 && h <= 65) || h >= 342)) {
                const targetH = h > 36 && h <= 65 ? 156 : 162;
                const [nr, ng, nb] = hslToRgb(
                    targetH,
                    Math.min(0.84, s * 0.96),
                    Math.min(0.76, l * 1.02)
                );
                d[i] = nr;
                d[i + 1] = ng;
                d[i + 2] = nb;
            }
        }
    }
    octx.putImageData(id, 0, 0);
    return oc;
}

function buildSeamlessVillageStrip(img) {
    const cropW = Math.floor(img.width * 0.78);
    const oc = document.createElement('canvas');
    oc.width = cropW * 2;
    oc.height = img.height;
    const octx = oc.getContext('2d');
    octx.drawImage(img, 0, 0, cropW, img.height, 0, 0, cropW, img.height);
    octx.save();
    octx.translate(cropW * 2, 0);
    octx.scale(-1, 1);
    octx.drawImage(img, 0, 0, cropW, img.height, 0, 0, cropW, img.height);
    octx.restore();
    return oc;
}

function makeRacerMotion(initialPhaseOffset) {
    return {
        phase: initialPhaseOffset,
        scarfPhase: initialPhaseOffset,
        offsetX: 0,
        hop: 0,
        scaleX: 1,
        scaleY: 1,
        bodyTilt: 0.04,
        headTilt: 0,
        headBobY: 0,
        sledTilt: 0,
        sledOffsetX: 0,
        spinAngle: 0,
        windAmp: 1.1,
        tailLen: 18,
        blinkTimer: 1.5 + Math.random() * 2.0,
        blinkAmount: 0,
        stumbleAge: 0,
        stumbleLanded: false,
    };
}

/**
 * Interactive 60fps 2-lane snowy village penguin race canvas (v6 expressive engine).
 *
 * Props:
 * - raceId: increments to reset race & replay 3-2-1-MULAI! countdown
 * - orangeProg: 0..100 (left player / bottom lane)
 * - mintProg: 0..100 (right player / top lane)
 * - orangeName / mintName: labels shown in victory banner
 * - winnerSide: null | 'left' | 'right' | 'draw'
 * - actionEvent: { id: number, side: 'left' | 'right', type: 'boost' | 'stumble', points?: number }
 * - onCountdownStep: optional (step: 3 | 2 | 1 | 'go') => void
 * - onRaceStart: optional () => void
 */
export default function DuelSnowRaceCanvas({
    raceId = 1,
    orangeProg = 0,
    mintProg = 0,
    orangeName = 'Tim Oranye',
    mintName = 'Tim Mint',
    winnerSide = null,
    actionEvent = null,
    paused = false,
    isFullscreen = false,
    onCountdownStep = null,
    onRaceStart = null,
}) {
    const containerRef = useRef(null);
    const canvasRef = useRef(null);

    const callbacksRef = useRef({ onCountdownStep, onRaceStart });
    callbacksRef.current = { onCountdownStep, onRaceStart };

    const namesRef = useRef({ orangeName, mintName });
    namesRef.current = { orangeName, mintName };

    const pausedRef = useRef(paused);
    pausedRef.current = paused;

    const simRef = useRef({
        phase: 'COUNTDOWN', // 'COUNTDOWN' | 'RACING' | 'FINISHED'
        countdownVal: 3,
        lastAnnouncedStep: null,
        countdownElapsed: 0,
        goBannerTimer: 0,
        winner: null, // 'orange' | 'mint' | 'draw' | null
        orangeProg: 0,
        mintProg: 0,
        orangeDisplay: 0,
        mintDisplay: 0,
        orangeAnim: 'READY',
        mintAnim: 'READY',
        orangeTimer: 0,
        mintTimer: 0,
        orangeMotion: makeRacerMotion(0),
        mintMotion: makeRacerMotion(1.7),
        camScroll: 0,
        worldSpeed: 0,
        targetSpeed: 0,
        finishReveal: 0,
        tapeSnapped: false,
        tapeSnapTime: 0,
        icePatches: [],
        particles: [],
        confetti: [],
        floatTexts: [],
        snowflakes: Array.from({ length: 26 }, () => ({
            x: Math.random(),
            y: Math.random() * 0.88,
            r: 1.1 + Math.random() * 1.8,
            vy: 0.0014 + Math.random() * 0.0022,
        })),
        t: 0,
        w: 640,
        h: 274,
    });

    // Reset full race + Start 3-2-1 countdown whenever raceId changes
    useEffect(() => {
        const s = simRef.current;
        s.phase = 'COUNTDOWN';
        s.countdownVal = 3;
        s.lastAnnouncedStep = null;
        s.countdownElapsed = 0;
        s.goBannerTimer = 0;
        s.winner = null;
        s.orangeProg = 0;
        s.mintProg = 0;
        s.orangeDisplay = 0;
        s.mintDisplay = 0;
        s.orangeAnim = 'READY';
        s.mintAnim = 'READY';
        s.orangeTimer = 0;
        s.mintTimer = 0;
        s.orangeMotion = makeRacerMotion(0);
        s.mintMotion = makeRacerMotion(1.7);
        s.camScroll = 0;
        s.worldSpeed = 0;
        s.targetSpeed = 0;
        s.finishReveal = 0;
        s.tapeSnapped = false;
        s.tapeSnapTime = 0;
        s.icePatches.length = 0;
        s.particles.length = 0;
        s.confetti.length = 0;
        s.floatTexts.length = 0;
    }, [raceId]);

    // Sync target progress values
    useEffect(() => {
        const s = simRef.current;
        s.orangeProg = Math.max(0, Math.min(100, orangeProg));
        s.mintProg = Math.max(0, Math.min(100, mintProg));
    }, [orangeProg, mintProg]);

    // Sync finish / winner state
    useEffect(() => {
        if (!winnerSide) {
            return;
        }
        const s = simRef.current;
        s.phase = 'FINISHED';
        s.winner = winnerSide === 'left' ? 'orange' : winnerSide === 'right' ? 'mint' : 'draw';
        s.tapeSnapped = true;
        s.tapeSnapTime = s.t;
        s.orangeTimer = 0;
        s.mintTimer = 0;
        s.finishReveal = Math.max(s.finishReveal, 0.85);

        const palette = ['#f97316', '#facc15', '#10b981', '#38bdf8', '#f43f5e', '#a855f7'];
        const spawnConfetti = (ox, oy, count) => {
            for (let i = 0; i < count; i++) {
                const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.2;
                const spd = 2.2 + Math.random() * 4.4;
                s.confetti.push({
                    x: ox + (Math.random() - 0.5) * 48,
                    y: oy - 12 + (Math.random() - 0.5) * 24,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd - 1.2,
                    rot: Math.random() * Math.PI * 2,
                    vrot: (Math.random() - 0.5) * 0.25,
                    w: 4.5 + Math.random() * 4,
                    h: 2.5 + Math.random() * 2.5,
                    color: palette[i % palette.length],
                    life: 1.0 + Math.random() * 0.8,
                });
            }
        };

        if (s.winner === 'orange') {
            s.orangeProg = 100;
            s.mintProg = Math.min(s.mintProg, 68);
            s.orangeAnim = 'WIN';
            s.mintAnim = 'LOSE';
            spawnConfetti(s.w * 0.82, s.h * 0.815 - 28, 52);
        } else if (s.winner === 'mint') {
            s.mintProg = 100;
            s.orangeProg = Math.min(s.orangeProg, 68);
            s.mintAnim = 'WIN';
            s.orangeAnim = 'LOSE';
            spawnConfetti(s.w * 0.82, s.h * 0.595 - 28, 52);
        } else {
            s.orangeProg = 98;
            s.mintProg = 98;
            s.orangeAnim = 'WIN';
            s.mintAnim = 'WIN';
            spawnConfetti(s.w * 0.82, s.h * 0.68, 56);
        }
    }, [winnerSide]);

    // Trigger boost / stumble comic animations from parent game events
    useEffect(() => {
        if (!actionEvent || !actionEvent.id) {
            return;
        }
        const s = simRef.current;
        if (s.phase === 'FINISHED') {
            return;
        }
        if (s.phase === 'COUNTDOWN') {
            s.phase = 'RACING';
            s.orangeAnim = 'RACING';
            s.mintAnim = 'RACING';
            s.worldSpeed = 82;
        }

        const isOrange = actionEvent.side === 'left';
        const startX = s.w * 0.17;
        const finishX = s.w * 0.855;
        const prog = isOrange ? s.orangeDisplay : s.mintDisplay;
        const px = startX + (finishX - startX) * (Math.max(0, Math.min(100, prog)) / 100);
        const py = isOrange ? s.h * 0.815 : s.h * 0.595;

        if (actionEvent.type === 'boost') {
            const color = isOrange ? '#f97316' : '#10b981';
            for (let i = 0; i < 18; i++) {
                const ang = Math.PI * 0.7 + (Math.random() - 0.5) * 1.5;
                const spd = 2.0 + Math.random() * 3.6;
                s.particles.push({
                    x: px - 12,
                    y: py - 10 + (Math.random() - 0.5) * 16,
                    vx: Math.cos(ang) * spd - 2.0,
                    vy: Math.sin(ang) * spd - 0.8,
                    life: 1,
                    size: 2.3 + Math.random() * 3,
                    kind: i % 3 === 0 ? 'star' : 'dot',
                    color: i % 2 === 0 ? color : '#facc15',
                });
            }
            s.floatTexts.push({
                x: px + 6,
                y: py - 44,
                text: `+${actionEvent.points || 100}!`,
                color,
                life: 1,
            });
            s.worldSpeed = 245;

            if (isOrange) {
                s.orangeAnim = 'BOOST';
                s.orangeTimer = 1.25;
            } else {
                s.mintAnim = 'BOOST';
                s.mintTimer = 1.25;
            }
        } else if (actionEvent.type === 'stumble') {
            s.icePatches.push({
                worldX: s.camScroll + px + 6,
                lane: isOrange ? 'orange' : 'mint',
                life: 3.4,
            });
            s.floatTexts.push({
                x: px + 8,
                y: py - 56,
                text: 'WOOOA!!',
                color: '#0284c7',
                life: 1.0,
            });
            for (let i = 0; i < 8; i++) {
                const ang = -Math.PI + Math.random() * Math.PI;
                const spd = 1.6 + Math.random() * 3.2;
                s.particles.push({
                    x: px + (Math.random() - 0.5) * 18,
                    y: py - 2,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd - 1.4,
                    life: 0.9 + Math.random() * 0.3,
                    size: 3.2 + Math.random() * 4.2,
                    kind: 'snowball',
                    color: i % 3 === 0 ? '#bae6fd' : '#ffffff',
                });
            }

            if (isOrange) {
                s.orangeAnim = 'STUMBLE';
                s.orangeTimer = STUMBLE_DURATION;
                s.orangeMotion.stumbleAge = 0;
                s.orangeMotion.stumbleLanded = false;
            } else {
                s.mintAnim = 'STUMBLE';
                s.mintTimer = STUMBLE_DURATION;
                s.mintMotion.stumbleAge = 0;
                s.mintMotion.stumbleLanded = false;
            }
        }
    }, [actionEvent]);

    // Main animation loop & image loader
    useEffect(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) {
            return;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            return;
        }

        let cancelled = false;
        let rafId = 0;

        const orangeImg = new Image();
        const trackBg = new Image();
        let mintCanvas = null;
        let loopTileCanvas = null;
        let spritesReady = false;
        let bgReady = false;

        orangeImg.onload = () => {
            if (cancelled) {
                return;
            }
            mintCanvas = buildMintPenguin(orangeImg);
            spritesReady = true;
        };
        trackBg.onload = () => {
            if (cancelled) {
                return;
            }
            loopTileCanvas = buildSeamlessVillageStrip(trackBg);
            bgReady = true;
        };
        orangeImg.src = '/images/penguin-mascot.png';
        trackBg.src = '/images/duel-village-track.jpg';

        const resize = () => {
            const rect = container.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = Math.max(280, Math.floor(rect.width));
            const h = Math.max(170, Math.floor(rect.height));
            simRef.current.w = w;
            simRef.current.h = h;
            canvas.width = w * dpr;
            canvas.height = h * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
        };

        resize();
        let resizeObserver = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(resize);
            resizeObserver.observe(container);
        } else {
            window.addEventListener('resize', resize);
        }

        const penguinScreenX = (prog) => {
            const { w } = simRef.current;
            const startX = w * 0.17;
            const finishX = w * 0.855;
            const clamped = Math.max(0, Math.min(100, prog));
            return startX + (finishX - startX) * (clamped / 100);
        };

        const mintLaneY = () => simRef.current.h * 0.595;
        const orangeLaneY = () => simRef.current.h * 0.815;

        const drawStar = (cx, cy, r, color) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.fillStyle = color;
            ctx.beginPath();
            for (let i = 0; i < 5; i++) {
                const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
                const px = Math.cos(a) * r;
                const py = Math.sin(a) * r;
                if (i === 0) {
                    ctx.moveTo(px, py);
                } else {
                    ctx.lineTo(px, py);
                }
            }
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        };

        const spawnSnowSplash = (x, y, count) => {
            const s = simRef.current;
            for (let i = 0; i < count; i++) {
                const ang = -Math.PI + Math.random() * Math.PI;
                const spd = 1.6 + Math.random() * 3.2;
                s.particles.push({
                    x: x + (Math.random() - 0.5) * 18,
                    y: y - 2,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd - 1.4,
                    life: 0.9 + Math.random() * 0.3,
                    size: 3.2 + Math.random() * 4.2,
                    kind: 'snowball',
                    color: i % 3 === 0 ? '#bae6fd' : '#ffffff',
                });
            }
        };

        const spawnSnowPuff = (x, y, speedFactor) => {
            simRef.current.particles.push({
                x: x - 18,
                y: y + 1 + (Math.random() - 0.5) * 4,
                vx: -(1.5 * speedFactor) - Math.random() * 1.0,
                vy: -0.35 - Math.random() * 0.55,
                life: 0.65,
                size: speedFactor > 1.5 ? 3.4 : 2.0,
                kind: 'dot',
                color: '#ffffff',
            });
        };

        const spawnConfettiMini = (originX, originY, count) => {
            const palette = ['#f97316', '#facc15', '#10b981', '#38bdf8', '#f43f5e', '#a855f7'];
            for (let i = 0; i < count; i++) {
                const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.2;
                const spd = 2.2 + Math.random() * 4.2;
                simRef.current.confetti.push({
                    x: originX + (Math.random() - 0.5) * 44,
                    y: originY - 12 + (Math.random() - 0.5) * 24,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd - 1.2,
                    rot: Math.random() * Math.PI * 2,
                    vrot: (Math.random() - 0.5) * 0.25,
                    w: 4.5 + Math.random() * 4,
                    h: 2.5 + Math.random() * 2.5,
                    color: palette[i % palette.length],
                    life: 1.0 + Math.random() * 0.8,
                });
            }
        };

        const drawStartGate = () => {
            const s = simRef.current;
            const { w, h } = s;
            const baseStartX = w * 0.27;
            const startX = baseStartX - s.camScroll;
            if (startX < -95) {
                return;
            }

            const scale = Math.max(0.7, h / 215);
            const topLaneTop = h * 0.49;
            const bottomLaneBot = h * 0.86;

            ctx.save();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.beginPath();
            ctx.moveTo(startX - 7 * scale, topLaneTop);
            ctx.lineTo(startX + 4 * scale, topLaneTop);
            ctx.lineTo(startX + 12 * scale, bottomLaneBot);
            ctx.lineTo(startX + 1 * scale, bottomLaneBot);
            ctx.closePath();
            ctx.fill();

            const dashes = 8;
            for (let i = 0; i < dashes; i++) {
                const f0 = i / dashes;
                const f1 = (i + 0.55) / dashes;
                const y0 = topLaneTop + (bottomLaneBot - topLaneTop) * f0;
                const y1 = topLaneTop + (bottomLaneBot - topLaneTop) * f1;
                const x0 = startX - 5 * scale + 8 * scale * f0;
                const x1 = startX - 5 * scale + 8 * scale * f1;
                ctx.fillStyle = i % 2 === 0 ? '#0ea5e9' : '#f59e0b';
                ctx.beginPath();
                ctx.moveTo(x0, y0);
                ctx.lineTo(x0 + 7 * scale, y0);
                ctx.lineTo(x1 + 7 * scale, y1);
                ctx.lineTo(x1, y1);
                ctx.closePath();
                ctx.fill();
            }

            const drawWoodPost = (px, py, ph) => {
                ctx.fillStyle = 'rgba(30, 58, 95, 0.22)';
                ctx.beginPath();
                ctx.ellipse(px, py + 2 * scale, 10 * scale, 3 * scale, 0, 0, Math.PI * 2);
                ctx.fill();
                const grad = ctx.createLinearGradient(px - 5 * scale, 0, px + 5 * scale, 0);
                grad.addColorStop(0, '#9a5b32');
                grad.addColorStop(0.5, '#c9824d');
                grad.addColorStop(1, '#7c4421');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.roundRect(px - 5 * scale, py - ph, 10 * scale, ph, 3 * scale);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.ellipse(px, py - ph + 1 * scale, 6.8 * scale, 4.2 * scale, 0, 0, Math.PI * 2);
                ctx.fill();
            };

            const backPostX = startX - 4 * scale;
            const backPostY = h * 0.5;
            drawWoodPost(backPostX, backPostY, 54 * scale);

            const bx = backPostX + 4 * scale;
            const by = backPostY - 46 * scale;
            ctx.fillStyle = '#7c3f1d';
            ctx.beginPath();
            ctx.roundRect(bx, by, 54 * scale, 19 * scale, 5 * scale);
            ctx.fill();
            ctx.fillStyle = '#fef3c7';
            ctx.beginPath();
            ctx.roundRect(bx + 2 * scale, by + 2 * scale, 50 * scale, 15 * scale, 3.5 * scale);
            ctx.fill();
            ctx.font = `900 ${Math.round(10.5 * scale)}px system-ui, sans-serif`;
            ctx.fillStyle = '#0f766e';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('START', bx + 27 * scale, by + 10 * scale);

            drawWoodPost(startX + 10 * scale, h * 0.87, 36 * scale);
            ctx.restore();
        };

        const drawIcePatches = (dt) => {
            const s = simRef.current;
            const sc = Math.max(0.7, s.h / 215);
            for (let i = s.icePatches.length - 1; i >= 0; i--) {
                const p = s.icePatches[i];
                p.life -= dt;
                const sx = p.worldX - s.camScroll;
                if (p.life <= 0 || sx < -60) {
                    s.icePatches.splice(i, 1);
                    continue;
                }
                const py = p.lane === 'orange' ? orangeLaneY() + 2 * sc : mintLaneY() + 2 * sc;
                ctx.save();
                ctx.globalAlpha = Math.min(0.88, p.life);
                ctx.fillStyle = '#7dd3fc';
                ctx.strokeStyle = '#e0f2fe';
                ctx.lineWidth = 1.8 * sc;
                ctx.beginPath();
                ctx.ellipse(sx, py, 26 * sc, 6.5 * sc, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
                ctx.lineWidth = 1.6 * sc;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(sx - 11 * sc, py - 2 * sc);
                ctx.lineTo(sx - 3 * sc, py + 2 * sc);
                ctx.moveTo(sx + 2 * sc, py - 2.5 * sc);
                ctx.lineTo(sx + 9 * sc, py + 1.5 * sc);
                ctx.stroke();
                ctx.restore();
            }
        };

        const drawScrollingBackground = (dt) => {
            const s = simRef.current;
            const { w, h, t } = s;
            if (!bgReady || !loopTileCanvas) {
                ctx.fillStyle = '#f7ead9';
                ctx.fillRect(0, 0, w, h);
                return;
            }

            const scale = h / loopTileCanvas.height;
            const tileW = loopTileCanvas.width * scale;
            const scrollPx = ((s.camScroll % tileW) + tileW) % tileW;

            let drawX = -scrollPx;
            while (drawX < w) {
                ctx.drawImage(loopTileCanvas, drawX, 0, tileW + 1, h);
                drawX += tileW;
            }

            drawStartGate();
            drawIcePatches(dt);

            const lead = Math.max(s.orangeDisplay, s.mintDisplay);
            const targetReveal =
                s.phase === 'FINISHED' ? 1 : lead >= 70 ? Math.min(1, (lead - 70) / 26) : 0;
            s.finishReveal = lerp(s.finishReveal, targetReveal, dampFactor(6.5, dt));

            if (s.finishReveal > 0.01) {
                const archSrcX = Math.floor(trackBg.width * 0.78);
                const archSrcW = trackBg.width - archSrcX;
                const archDrawW = archSrcW * (h / trackBg.height);
                const archX = w - archDrawW * s.finishReveal;

                ctx.save();
                ctx.drawImage(trackBg, archSrcX, 0, archSrcW, trackBg.height, archX, 0, archDrawW + 2, h);

                const pulse = 0.25 + Math.sin(t * 3.5) * 0.08;
                const lanternX = archX + archDrawW * 0.76;
                const lanternY = h * 0.7;
                const lg = ctx.createRadialGradient(lanternX, lanternY, 2, lanternX, lanternY, w * 0.055);
                lg.addColorStop(0, `rgba(254, 215, 102, ${pulse + 0.22})`);
                lg.addColorStop(1, 'rgba(254, 215, 102, 0)');
                ctx.fillStyle = lg;
                ctx.beginPath();
                ctx.arc(lanternX, lanternY, w * 0.055, 0, Math.PI * 2);
                ctx.fill();

                if (s.tapeSnapped) {
                    const dtSnap = Math.min(1, (t - s.tapeSnapTime) * 2.2);
                    const wave = Math.sin(t * 7.5) * 5.5;
                    const postTopX = archX + archDrawW * 0.34;
                    const postTopY = h * 0.56;
                    const postBotX = archX + archDrawW * 0.78;
                    const postBotY = h * 0.78;

                    ctx.strokeStyle =
                        s.winner === 'orange' ? '#f97316' : s.winner === 'mint' ? '#10b981' : '#facc15';
                    ctx.lineWidth = 3.5;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(postTopX, postTopY);
                    ctx.quadraticCurveTo(
                        postTopX + 16 * dtSnap,
                        postTopY - 8 + wave,
                        postTopX + 34 * dtSnap,
                        postTopY + 4 - wave * 0.6
                    );
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(postBotX, postBotY);
                    ctx.quadraticCurveTo(
                        postBotX + 12 * dtSnap,
                        postBotY - 12 - wave,
                        postBotX + 26 * dtSnap,
                        postBotY - 2 + wave * 0.5
                    );
                    ctx.stroke();
                }
                ctx.restore();
            }

            const speedBoostRatio = Math.max(0, (s.worldSpeed - 95) / 145);
            if (speedBoostRatio > 0.05) {
                ctx.save();
                ctx.strokeStyle = `rgba(255, 255, 255, ${0.42 * speedBoostRatio})`;
                ctx.lineWidth = 2;
                ctx.lineCap = 'round';
                for (let i = 0; i < 6; i++) {
                    const sy = i < 3 ? h * 0.51 + i * (h * 0.045) : h * 0.72 + (i - 3) * (h * 0.045);
                    const sx = w - ((s.camScroll * 1.9 + i * 117) % (w + 90)) + 45;
                    ctx.beginPath();
                    ctx.moveTo(sx, sy);
                    ctx.lineTo(sx - (22 + 34 * speedBoostRatio), sy);
                    ctx.stroke();
                }
                ctx.restore();
            }

            const snowWind = 0.0005 + (s.worldSpeed / 82) * 0.002;
            s.snowflakes.forEach((sf) => {
                if (dt > 0) {
                    sf.y = (sf.y + sf.vy) % 0.92;
                    sf.x = (sf.x - snowWind + 1) % 1;
                }
                ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
                ctx.beginPath();
                ctx.arc(sf.x * w, sf.y * h, sf.r, 0, Math.PI * 2);
                ctx.fill();
            });
        };

        const drawCrown = (cx, cy, sc) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.fillStyle = '#facc15';
            ctx.strokeStyle = '#b45309';
            ctx.lineWidth = 1.6 * sc;
            ctx.beginPath();
            ctx.moveTo(-11 * sc, 5 * sc);
            ctx.lineTo(-13 * sc, -6 * sc);
            ctx.lineTo(-5 * sc, 0);
            ctx.lineTo(0, -10 * sc);
            ctx.lineTo(5 * sc, 0);
            ctx.lineTo(13 * sc, -6 * sc);
            ctx.lineTo(11 * sc, 5 * sc);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(0, 1.5 * sc, 1.9 * sc, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(-6.5 * sc, 2 * sc, 1.4 * sc, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(6.5 * sc, 2 * sc, 1.4 * sc, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        };

        const drawSweatDrop = (cx, cy, sc, phase) => {
            const dropY = cy + phase * 14 * sc;
            const alpha = phase < 0.8 ? 0.92 : (1 - phase) * 4.5;
            ctx.save();
            ctx.globalAlpha = Math.max(0, alpha);
            ctx.translate(cx, dropY);
            ctx.fillStyle = '#38bdf8';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.2 * sc;
            ctx.beginPath();
            ctx.moveTo(0, -5 * sc);
            ctx.quadraticCurveTo(4.2 * sc, 1 * sc, 0, 4.5 * sc);
            ctx.quadraticCurveTo(-4.2 * sc, 1 * sc, 0, -5 * sc);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        };

        const drawFaceExpression = (sw, sh, mode, motion) => {
            const { t } = simRef.current;
            const leftEyeX = -sw * 0.5 + sw * 0.375;
            const leftEyeY = -sh + sh * 0.305;
            const rightEyeX = -sw * 0.5 + sw * 0.648;
            const rightEyeY = -sh + sh * 0.285;
            const erx = sw * 0.088;
            const ery = sh * 0.068;

            const maskEyesWithCream = () => {
                ctx.fillStyle = '#f6f4ef';
                ctx.beginPath();
                ctx.ellipse(leftEyeX, leftEyeY, erx * 1.12, ery * 1.14, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.ellipse(rightEyeX, rightEyeY, erx * 1.12, ery * 1.14, 0, 0, Math.PI * 2);
                ctx.fill();
            };

            if (mode === 'STUMBLE') {
                maskEyesWithCream();
                if (motion.stumbleAge < 0.32) {
                    [
                        [leftEyeX, leftEyeY],
                        [rightEyeX, rightEyeY],
                    ].forEach(([ex, ey]) => {
                        ctx.fillStyle = '#ffffff';
                        ctx.strokeStyle = '#1e293b';
                        ctx.lineWidth = Math.max(1.2, sw * 0.032);
                        ctx.beginPath();
                        ctx.arc(ex, ey, erx * 1.02, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();
                        ctx.fillStyle = '#0f172a';
                        ctx.beginPath();
                        ctx.arc(ex, ey, erx * 0.32, 0, Math.PI * 2);
                        ctx.fill();
                    });
                } else {
                    const spinDir = t * 9.5;
                    [
                        [leftEyeX, leftEyeY, 1],
                        [rightEyeX, rightEyeY, -1],
                    ].forEach(([ex, ey, dir]) => {
                        ctx.save();
                        ctx.translate(ex, ey);
                        ctx.rotate(spinDir * dir);
                        ctx.strokeStyle = '#1e293b';
                        ctx.lineWidth = Math.max(1.3, sw * 0.035);
                        ctx.lineCap = 'round';
                        ctx.beginPath();
                        for (let a = 0; a <= Math.PI * 3.6; a += 0.35) {
                            const r = (a / (Math.PI * 3.6)) * erx * 0.95;
                            const px = Math.cos(a) * r;
                            const py = Math.sin(a) * r;
                            if (a === 0) {
                                ctx.moveTo(px, py);
                            } else {
                                ctx.lineTo(px, py);
                            }
                        }
                        ctx.stroke();
                        ctx.restore();
                    });
                }
                return;
            }

            if (mode === 'WIN') {
                maskEyesWithCream();
                ctx.strokeStyle = '#1e293b';
                ctx.lineWidth = Math.max(1.6, sw * 0.046);
                ctx.lineCap = 'round';
                [
                    [leftEyeX, leftEyeY],
                    [rightEyeX, rightEyeY],
                ].forEach(([ex, ey]) => {
                    ctx.beginPath();
                    ctx.arc(ex, ey + ery * 0.25, erx * 0.82, Math.PI * 1.12, Math.PI * 1.88);
                    ctx.stroke();
                });
                ctx.fillStyle = 'rgba(251, 113, 133, 0.35)';
                ctx.beginPath();
                ctx.ellipse(leftEyeX - erx * 0.3, leftEyeY + ery * 1.25, erx * 0.95, ery * 0.55, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.ellipse(rightEyeX + erx * 0.3, rightEyeY + ery * 1.25, erx * 0.95, ery * 0.55, 0, 0, Math.PI * 2);
                ctx.fill();
                return;
            }

            if (mode === 'LOSE') {
                maskEyesWithCream();
                ctx.strokeStyle = '#334155';
                ctx.lineWidth = Math.max(1.5, sw * 0.042);
                ctx.lineCap = 'round';
                [
                    [leftEyeX, leftEyeY],
                    [rightEyeX, rightEyeY],
                ].forEach(([ex, ey]) => {
                    ctx.beginPath();
                    ctx.arc(ex, ey - ery * 0.1, erx * 0.78, Math.PI * 0.14, Math.PI * 0.86);
                    ctx.stroke();
                });
                ctx.lineWidth = Math.max(1.3, sw * 0.036);
                ctx.beginPath();
                ctx.moveTo(leftEyeX - erx * 0.8, leftEyeY - ery * 0.8);
                ctx.lineTo(leftEyeX + erx * 0.5, leftEyeY - ery * 1.25);
                ctx.moveTo(rightEyeX + erx * 0.8, rightEyeY - ery * 0.8);
                ctx.lineTo(rightEyeX - erx * 0.5, rightEyeY - ery * 1.25);
                ctx.stroke();
                return;
            }

            if (mode === 'BOOST') {
                ctx.strokeStyle = '#1e293b';
                ctx.lineWidth = Math.max(1.8, sw * 0.048);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(leftEyeX - erx * 0.75, leftEyeY - ery * 1.05);
                ctx.lineTo(leftEyeX + erx * 0.85, leftEyeY - ery * 0.45);
                ctx.moveTo(rightEyeX + erx * 0.75, rightEyeY - ery * 1.05);
                ctx.lineTo(rightEyeX - erx * 0.85, rightEyeY - ery * 0.45);
                ctx.stroke();
                drawStar(leftEyeX - erx * 0.15, leftEyeY - ery * 0.1, erx * 0.52, '#fef08a');
                drawStar(rightEyeX - erx * 0.15, rightEyeY - ery * 0.1, erx * 0.52, '#fef08a');
                return;
            }

            if (motion.blinkAmount > 0.05) {
                const lidH = ery * 2.1 * motion.blinkAmount;
                ctx.fillStyle = '#f6f4ef';
                ctx.beginPath();
                ctx.rect(leftEyeX - erx * 1.1, leftEyeY - ery * 1.15, erx * 2.2, lidH);
                ctx.fill();
                ctx.beginPath();
                ctx.rect(rightEyeX - erx * 1.1, rightEyeY - ery * 1.15, erx * 2.2, lidH);
                ctx.fill();
                if (motion.blinkAmount > 0.65) {
                    ctx.strokeStyle = '#1e293b';
                    ctx.lineWidth = Math.max(1.3, sw * 0.036);
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(leftEyeX - erx * 0.75, leftEyeY + ery * 0.2);
                    ctx.quadraticCurveTo(leftEyeX, leftEyeY + ery * 0.55, leftEyeX + erx * 0.75, leftEyeY + ery * 0.2);
                    ctx.moveTo(rightEyeX - erx * 0.75, rightEyeY + ery * 0.2);
                    ctx.quadraticCurveTo(
                        rightEyeX,
                        rightEyeY + ery * 0.55,
                        rightEyeX + erx * 0.75,
                        rightEyeY + ery * 0.2
                    );
                    ctx.stroke();
                }
            }
        };

        const updateRacerMotion = (motion, mode, scale, dt, team) => {
            const s = simRef.current;
            const speedMult = Math.max(0.25, Math.min(1.8, s.worldSpeed / 82));

            motion.blinkTimer -= dt;
            if (motion.blinkTimer <= 0) {
                const blinkDur = 0.16;
                const elapsed = -motion.blinkTimer;
                if (elapsed < blinkDur) {
                    motion.blinkAmount = Math.sin((elapsed / blinkDur) * Math.PI);
                } else {
                    motion.blinkAmount = 0;
                    motion.blinkTimer = 2.0 + Math.random() * 2.4;
                }
            } else {
                motion.blinkAmount = 0;
            }

            let bodyFreq = 6.2;
            let scarfFreq = 9.0;
            if (mode === 'READY') {
                bodyFreq = 4.6;
                scarfFreq = 3.2;
            } else if (mode === 'BOOST') {
                bodyFreq = 12.5;
                scarfFreq = 16.0;
            } else if (mode === 'STUMBLE') {
                bodyFreq = 9.0;
                scarfFreq = 8.0;
            } else if (mode === 'WIN') {
                bodyFreq = 6.6;
                scarfFreq = 7.5;
            } else if (mode === 'LOSE') {
                bodyFreq = 2.4;
                scarfFreq = 2.4;
            } else {
                bodyFreq = 6.0 + speedMult * 2.2;
                scarfFreq = 7.0 + speedMult * 4.5;
            }

            motion.phase += bodyFreq * dt;
            motion.scarfPhase += scarfFreq * dt;

            let targetOffsetX = 0;
            let targetHop = 0;
            let targetScaleX = 1;
            let targetScaleY = 1;
            let targetBodyTilt = 0.05;
            let targetHeadTilt = 0;
            let targetHeadBobY = 0;
            let targetSledTilt = 0;
            let targetSledOffsetX = 0;
            let targetSpin = 0;
            let targetWindAmp = 3.2;
            let targetTailLen = 28 + 4 * speedMult;

            if (mode === 'READY') {
                const b = Math.sin(motion.phase);
                targetHop = -Math.max(0, b) * 2.8 * scale;
                targetScaleX = 1 + b * 0.028;
                targetScaleY = 1 - b * 0.028;
                targetBodyTilt = 0.04;
                targetHeadTilt = Math.sin(motion.phase * 0.5) * 0.13;
                targetHeadBobY = -Math.max(0, Math.sin(motion.phase - 0.4)) * 1.8 * scale;
                targetWindAmp = 1.0;
                targetTailLen = 17;
            } else if (mode === 'WIN') {
                const j = Math.abs(Math.sin(motion.phase));
                targetHop = -j * 17 * scale;
                targetScaleX = 1.08 - j * 0.14;
                targetScaleY = 0.92 + j * 0.14;
                targetBodyTilt = Math.sin(motion.phase) * 0.12;
                targetHeadTilt = Math.sin(motion.phase - 0.45) * 0.18;
                targetHeadBobY = -j * 2.5 * scale;
                targetWindAmp = 2.6;
                targetTailLen = 24;
            } else if (mode === 'LOSE') {
                const sigh = Math.sin(motion.phase);
                targetHop = 1.5 * scale;
                targetScaleX = 1.05 + sigh * 0.02;
                targetScaleY = 0.9 - sigh * 0.02;
                targetBodyTilt = -0.07 + sigh * 0.02;
                targetHeadTilt = -0.18 + sigh * 0.04;
                targetHeadBobY = 2.4 * scale + sigh * 0.8 * scale;
                targetWindAmp = 0.7;
                targetTailLen = 15;
            } else if (mode === 'BOOST') {
                const sinVal = Math.sin(motion.phase);
                targetOffsetX = 10;
                targetHop = -Math.abs(sinVal) * 6.5 * scale;
                targetScaleX = 1.07 + sinVal * 0.035;
                targetScaleY = 0.93 - sinVal * 0.035;
                targetBodyTilt = 0.18;
                targetHeadTilt = -0.07 + sinVal * 0.04;
                targetHeadBobY = -1.5 * scale;
                targetSledTilt = -0.04;
                targetWindAmp = 4.4;
                targetTailLen = 37;
            } else if (mode === 'STUMBLE') {
                motion.stumbleAge += dt;
                const a = motion.stumbleAge;

                if (a < 0.32) {
                    const p = a / 0.32;
                    targetOffsetX = -4 * p;
                    targetHop = -Math.sin(p * Math.PI * 0.5) * 6 * scale;
                    targetBodyTilt = -0.45 * p;
                    targetHeadTilt = -0.25 * p;
                    targetSledTilt = -0.32 * p;
                    targetSledOffsetX = 11 * p * scale;
                    targetScaleX = 0.92;
                    targetScaleY = 1.1;
                    targetSpin = 0;
                } else if (a < 0.98) {
                    const p = (a - 0.32) / 0.66;
                    const arc = Math.sin(p * Math.PI);
                    targetOffsetX = -4 - 14 * p;
                    targetHop = -arc * 34 * scale;
                    targetSpin = -p * Math.PI * 2;
                    targetBodyTilt = 0;
                    targetHeadTilt = Math.sin(p * Math.PI * 2) * 0.2;
                    targetSledTilt = Math.sin(p * Math.PI * 3) * 0.22;
                    targetSledOffsetX = 11 * (1 - p) * scale;
                    targetScaleX = 1.0 + arc * 0.08;
                    targetScaleY = 1.0 - arc * 0.06;
                } else {
                    const p = Math.min(1, (a - 0.98) / (STUMBLE_DURATION - 0.98));
                    if (!motion.stumbleLanded) {
                        motion.stumbleLanded = true;
                        const px = penguinScreenX(team === 'orange' ? s.orangeDisplay : s.mintDisplay) - 16;
                        const py = team === 'orange' ? orangeLaneY() : mintLaneY();
                        spawnSnowSplash(px, py, 14);
                        s.floatTexts.push({ x: px, y: py - 46, text: 'PLUK!', color: '#f97316', life: 0.95 });
                    }
                    const squish = Math.exp(-p * 6);
                    targetOffsetX = -18 * (1 - p * 0.4);
                    targetHop = squish * 4 * scale;
                    targetScaleX = 1 + squish * 0.24;
                    targetScaleY = 1 - squish * 0.22;
                    targetBodyTilt = Math.sin(p * Math.PI * 4) * 0.14 * (1 - p);
                    targetHeadTilt = Math.sin(p * Math.PI * 6) * 0.28 * (1 - p * 0.5);
                    targetSpin = -Math.PI * 2;
                }
                targetWindAmp = 2.0;
                targetTailLen = 22;
            } else {
                const sinVal = Math.sin(motion.phase);
                const sLag = Math.sin(motion.phase - 0.6);
                targetHop = -Math.abs(sinVal) * 2.4 * scale;
                targetScaleX = 1 + sinVal * 0.024;
                targetScaleY = 1 - sinVal * 0.024;
                targetBodyTilt = 0.075 + Math.sin(motion.phase * 0.5) * 0.045;
                targetHeadTilt = -0.02 + sLag * 0.075;
                targetHeadBobY = sLag * 1.4 * scale;
            }

            const fPos = dampFactor(11, dt);
            const fBody = dampFactor(mode === 'STUMBLE' ? 18 : 14, dt);
            motion.offsetX = lerp(motion.offsetX, targetOffsetX, fPos);
            motion.hop = lerp(motion.hop, targetHop, fBody);
            motion.scaleX = lerp(motion.scaleX, targetScaleX, fBody);
            motion.scaleY = lerp(motion.scaleY, targetScaleY, fBody);
            motion.bodyTilt = lerp(motion.bodyTilt, targetBodyTilt, fBody);
            motion.headTilt = lerp(motion.headTilt, targetHeadTilt, fBody);
            motion.headBobY = lerp(motion.headBobY, targetHeadBobY, fBody);
            motion.sledTilt = lerp(motion.sledTilt, targetSledTilt, fBody);
            motion.sledOffsetX = lerp(motion.sledOffsetX, targetSledOffsetX, fBody);
            if (mode === 'STUMBLE') {
                motion.spinAngle = lerp(motion.spinAngle, targetSpin, dampFactor(24, dt));
            } else {
                motion.spinAngle = 0;
            }
            motion.windAmp = lerp(motion.windAmp, targetWindAmp, fPos);
            motion.tailLen = lerp(motion.tailLen, targetTailLen, fPos);
        };

        const drawPenguinOnTrack = (baseX, groundY, scale, team, mode, motion, dt = 0.016) => {
            const s = simRef.current;
            const { t } = s;
            const isOrange = team === 'orange';
            const isBoost = mode === 'BOOST';
            const isStumble = mode === 'STUMBLE';
            const isWin = mode === 'WIN';
            const isLose = mode === 'LOSE';

            const x = baseX + motion.offsetX;
            const speedMult = Math.max(0.25, s.worldSpeed / 82);

            if (dt > 0 && (mode === 'RACING' || isBoost) && s.worldSpeed > 15 && Math.random() < (isBoost ? 0.62 : 0.2)) {
                spawnSnowPuff(x, groundY, isBoost ? 2.4 : speedMult);
            }

            ctx.save();
            ctx.translate(x, groundY);

            const shadowShrink = Math.max(0.45, Math.min(1.08, 1 + motion.hop / (42 * scale)));
            ctx.fillStyle = 'rgba(22, 38, 62, 0.23)';
            ctx.beginPath();
            ctx.ellipse(
                0,
                2 * scale,
                (isBoost ? 26 : 21) * scale * shadowShrink,
                4.4 * scale * shadowShrink,
                0,
                0,
                Math.PI * 2
            );
            ctx.fill();

            if (isWin) {
                const glow = ctx.createRadialGradient(0, -28 * scale + motion.hop, 4, 0, -28 * scale + motion.hop, 44 * scale);
                glow.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
                glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
                ctx.fillStyle = glow;
                ctx.beginPath();
                ctx.arc(0, -28 * scale + motion.hop, 44 * scale, 0, Math.PI * 2);
                ctx.fill();
            }

            if (isBoost) {
                const aura = ctx.createRadialGradient(-6 * scale, -22 * scale, 3, -6 * scale, -22 * scale, 38 * scale);
                aura.addColorStop(0, isOrange ? 'rgba(251, 146, 60, 0.64)' : 'rgba(52, 211, 153, 0.64)');
                aura.addColorStop(1, 'rgba(255, 255, 255, 0)');
                ctx.fillStyle = aura;
                ctx.beginPath();
                ctx.arc(-6 * scale, -22 * scale, 38 * scale, 0, Math.PI * 2);
                ctx.fill();

                ctx.strokeStyle = isOrange ? '#f97316' : '#10b981';
                ctx.lineWidth = 2.4 * scale;
                ctx.lineCap = 'round';
                for (let i = 0; i < 3; i++) {
                    const sx = (-26 - ((s.camScroll * 0.9 + i * 14) % 24)) * scale;
                    const sy = (-28 + i * 10) * scale;
                    ctx.beginPath();
                    ctx.moveTo(sx, sy);
                    ctx.lineTo(sx - 20 * scale, sy);
                    ctx.stroke();
                }
            }

            // Sled board
            const sledY = isStumble ? Math.min(0, motion.hop * 0.16) : motion.hop;
            ctx.save();
            ctx.translate(motion.sledOffsetX, sledY);
            ctx.rotate(isStumble ? motion.sledTilt : motion.bodyTilt * 0.65);
            ctx.fillStyle = isOrange ? '#ea580c' : '#059669';
            ctx.beginPath();
            ctx.roundRect(-22 * scale, -5.5 * scale, 45 * scale, 7.5 * scale, 3.8 * scale);
            ctx.fill();
            ctx.fillStyle = isOrange ? '#fde047' : '#a7f3d0';
            ctx.beginPath();
            ctx.roundRect(-18 * scale, -3.4 * scale, 34 * scale, 2.5 * scale, 1.5 * scale);
            ctx.fill();
            ctx.strokeStyle = isOrange ? '#c2410c' : '#047857';
            ctx.lineWidth = 2.5 * scale;
            ctx.beginPath();
            ctx.arc(22 * scale, -4.5 * scale, 5.0 * scale, 0, Math.PI * 0.55);
            ctx.stroke();
            ctx.restore();

            // Scarf tail
            const sprite = isOrange ? orangeImg : mintCanvas || orangeImg;
            const sh = 54 * scale;
            const sw = sprite && spritesReady ? sh * (sprite.width / sprite.height) : 39 * scale;
            const neckY = -sh * 0.51;

            if (!isStumble || motion.stumbleAge >= 0.98 || motion.stumbleAge < 0.32) {
                const ribbon = isOrange ? '#facc15' : '#34d399';
                const wave = Math.sin(motion.scarfPhase) * motion.windAmp * scale;
                ctx.strokeStyle = ribbon;
                ctx.lineWidth = 4.0 * scale;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(-10 * scale, neckY + motion.hop);
                ctx.quadraticCurveTo(
                    -19 * scale,
                    neckY - 2 * scale + motion.hop + wave,
                    -motion.tailLen * scale,
                    neckY + (isLose ? 6 : -2) * scale + motion.hop - wave * 0.5
                );
                ctx.stroke();
            }

            // Articulated 2-part penguin
            ctx.save();
            ctx.translate(0, motion.hop);

            if (Math.abs(motion.spinAngle) > 0.01) {
                ctx.translate(0, -sh * 0.52);
                ctx.rotate(motion.spinAngle);
                ctx.translate(0, sh * 0.52);
            }

            ctx.rotate(motion.bodyTilt);
            ctx.scale(motion.scaleX, motion.scaleY);

            if (spritesReady && sprite) {
                const splitFrac = 0.49;
                const srcSplitY = Math.floor(sprite.height * splitFrac);
                const destSplitY = -sh * (1 - splitFrac);

                ctx.drawImage(
                    sprite,
                    0,
                    srcSplitY - 2,
                    sprite.width,
                    sprite.height - (srcSplitY - 2),
                    -sw * 0.5,
                    destSplitY - 1,
                    sw,
                    sh * (1 - splitFrac) + 1
                );

                ctx.save();
                ctx.translate(0, destSplitY + motion.headBobY);
                ctx.rotate(motion.headTilt);
                ctx.translate(0, -destSplitY);

                ctx.drawImage(
                    sprite,
                    0,
                    0,
                    sprite.width,
                    srcSplitY + 3,
                    -sw * 0.5,
                    -sh,
                    sw,
                    sh * splitFrac + 1.5
                );

                drawFaceExpression(sw, sh, mode, motion);

                if (isWin) {
                    drawCrown(0, -sh - 5 * scale, scale * 0.96);
                }

                ctx.restore();
            }

            if (isWin) {
                for (let i = 0; i < 3; i++) {
                    const a = t * 4.2 + (i * Math.PI * 2) / 3;
                    drawStar(
                        Math.cos(a) * 26 * scale,
                        -32 * scale + Math.sin(a) * 11 * scale,
                        4.0 * scale,
                        i % 2 === 0 ? '#facc15' : '#ffffff'
                    );
                }
            }

            ctx.restore();

            if (isStumble && motion.stumbleAge >= 0.55) {
                const starY = groundY + motion.hop - sh - 2 * scale;
                ctx.save();
                ctx.translate(x, starY);
                ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
                ctx.lineWidth = 1.3 * scale;
                ctx.beginPath();
                ctx.ellipse(0, 0, 18 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
                ctx.stroke();
                for (let i = 0; i < 3; i++) {
                    const a = t * 7.2 + (i * Math.PI * 2) / 3;
                    drawStar(
                        Math.cos(a) * 18 * scale,
                        Math.sin(a) * 4.5 * scale,
                        3.8 * scale,
                        i === 0 ? '#fde047' : '#fb923c'
                    );
                }
                ctx.restore();
            }

            ctx.restore();

            if (isLose) {
                const dropPhase = (t * 0.85) % 1;
                drawSweatDrop(x + 17 * scale, groundY - 44 * scale, scale, dropPhase);

                ctx.save();
                const tagW = 68 * scale;
                const tagH = 17 * scale;
                const tagX = x - tagW * 0.5;
                const tagY = groundY - 70 * scale;
                ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
                ctx.strokeStyle = '#94a3b8';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.roundRect(tagX, tagY, tagW, tagH, 8 * scale);
                ctx.fill();
                ctx.stroke();
                ctx.font = `700 ${Math.round(9.5 * scale)}px system-ui, sans-serif`;
                ctx.fillStyle = '#475569';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('Semangat!', x, tagY + tagH * 0.52);
                ctx.restore();
            }
        };

        const drawCenterOverlays = () => {
            const s = simRef.current;
            const { w, h, t } = s;
            const sc = Math.max(0.78, Math.min(1.18, h / 215));

            if (s.phase === 'COUNTDOWN') {
                const frac = s.countdownElapsed % 0.85;
                const pop = 1 + Math.max(0, 0.34 - frac * 1.2);
                const label = String(s.countdownVal);
                const badgeColor =
                    s.countdownVal === 3 ? '#f97316' : s.countdownVal === 2 ? '#eab308' : '#10b981';

                ctx.save();
                ctx.translate(w * 0.5, h * 0.34);
                ctx.scale(pop, pop);

                ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
                ctx.beginPath();
                ctx.arc(0, 0, 29 * sc, 0, Math.PI * 2);
                ctx.fill();
                ctx.lineWidth = 3.5 * sc;
                ctx.strokeStyle = badgeColor;
                ctx.stroke();

                ctx.font = `900 ${Math.round(30 * sc)}px system-ui, sans-serif`;
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, 0, 2 * sc);
                ctx.restore();

                ctx.save();
                ctx.font = `800 ${Math.round(11 * sc)}px system-ui, sans-serif`;
                const sub = 'BERSIAP DI GARIS START!';
                const sw = ctx.measureText(sub).width + 20 * sc;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
                ctx.beginPath();
                ctx.roundRect(w * 0.5 - sw * 0.5, h * 0.56, sw, 20 * sc, 10 * sc);
                ctx.fill();
                ctx.fillStyle = '#fef08a';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(sub, w * 0.5, h * 0.56 + 10.5 * sc);
                ctx.restore();
            }

            if (s.goBannerTimer > 0) {
                const alpha = Math.min(1, s.goBannerTimer * 2);
                const pop = 1 + (1 - Math.min(1, s.goBannerTimer)) * 0.16;
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.translate(w * 0.5, h * 0.34);
                ctx.scale(pop, pop);
                ctx.fillStyle = '#10b981';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 3 * sc;
                ctx.beginPath();
                ctx.roundRect(-64 * sc, -20 * sc, 128 * sc, 40 * sc, 20 * sc);
                ctx.fill();
                ctx.stroke();
                ctx.font = `900 ${Math.round(22 * sc)}px system-ui, sans-serif`;
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('MULAI!', 0, 1 * sc);
                ctx.restore();
            }

            if (s.phase === 'FINISHED' && s.winner) {
                const rawName =
                    s.winner === 'orange'
                        ? namesRef.current.orangeName
                        : s.winner === 'mint'
                          ? namesRef.current.mintName
                          : 'PERTANDINGAN SERI';
                const shortName = rawName.length > 22 ? `${rawName.slice(0, 20)}…` : rawName;
                const bannerText =
                    s.winner === 'draw' ? 'SERI! SAMA HEBAT!' : `${shortName.toUpperCase()} JUARA!`;
                const bgMain =
                    s.winner === 'orange' ? '#ea580c' : s.winner === 'mint' ? '#059669' : '#16263E';
                const bob = Math.sin(t * 4.0) * 2.2 * sc;

                ctx.save();
                ctx.translate(w * 0.5, h * 0.21 + bob);
                ctx.font = `900 ${Math.round(13.5 * sc)}px system-ui, sans-serif`;
                const bw = Math.min(w - 24, ctx.measureText(bannerText).width + 44 * sc);
                const bh = 30 * sc;

                ctx.fillStyle = bgMain;
                ctx.strokeStyle = '#fef08a';
                ctx.lineWidth = 2.6 * sc;
                ctx.beginPath();
                ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 15 * sc);
                ctx.fill();
                ctx.stroke();

                drawStar(-bw * 0.5 + 14 * sc, 0, 5.5 * sc, '#fde047');
                drawStar(bw * 0.5 - 14 * sc, 0, 5.5 * sc, '#fde047');

                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(bannerText, 0, 1 * sc);
                ctx.restore();
            }
        };

        let lastTs = performance.now();
        const loop = (now) => {
            if (cancelled) {
                return;
            }
            const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
            lastTs = now;
            const dt = pausedRef.current ? 0 : rawDt;
            const s = simRef.current;

            if (dt === 0) {
                drawScrollingBackground(0);
                const baseScale = Math.max(0.75, Math.min(1.12, s.h / 212));
                drawPenguinOnTrack(
                    penguinScreenX(s.mintDisplay),
                    mintLaneY(),
                    baseScale * 0.91,
                    'mint',
                    s.mintAnim,
                    s.mintMotion,
                    0
                );
                drawPenguinOnTrack(
                    penguinScreenX(s.orangeDisplay),
                    orangeLaneY(),
                    baseScale * 1.0,
                    'orange',
                    s.orangeAnim,
                    s.orangeMotion,
                    0
                );
                drawCenterOverlays();
                rafId = window.requestAnimationFrame(loop);
                return;
            }

            s.t += dt;

            if (s.phase === 'COUNTDOWN') {
                s.countdownElapsed += dt;
                const step = Math.floor(s.countdownElapsed / 0.85);
                if (step < 3) {
                    const num = 3 - step;
                    s.countdownVal = num;
                    if (s.lastAnnouncedStep !== num) {
                        s.lastAnnouncedStep = num;
                        callbacksRef.current.onCountdownStep?.(num);
                    }
                } else {
                    s.phase = 'RACING';
                    s.goBannerTimer = 0.85;
                    s.orangeAnim = 'RACING';
                    s.mintAnim = 'RACING';
                    s.worldSpeed = 135;
                    spawnSnowPuff(penguinScreenX(0), orangeLaneY(), 2.2);
                    spawnSnowPuff(penguinScreenX(0), mintLaneY(), 2.2);
                    if (s.lastAnnouncedStep !== 'go') {
                        s.lastAnnouncedStep = 'go';
                        callbacksRef.current.onCountdownStep?.('go');
                        callbacksRef.current.onRaceStart?.();
                    }
                }
            }

            if (s.goBannerTimer > 0) {
                s.goBannerTimer = Math.max(0, s.goBannerTimer - dt);
            }

            if (s.phase === 'RACING') {
                if (s.orangeTimer > 0) {
                    s.orangeTimer -= dt;
                    if (s.orangeTimer <= 0) {
                        s.orangeAnim = 'RACING';
                    }
                }
                if (s.mintTimer > 0) {
                    s.mintTimer -= dt;
                    if (s.mintTimer <= 0) {
                        s.mintAnim = 'RACING';
                    }
                }
            }

            if (s.phase === 'COUNTDOWN') {
                s.targetSpeed = 0;
                s.worldSpeed = 0;
            } else if (s.phase === 'FINISHED') {
                s.targetSpeed = 0;
                s.worldSpeed = lerp(s.worldSpeed, 0, dampFactor(7.5, dt));
                if (Math.random() < 0.08) {
                    const wy =
                        s.winner === 'orange'
                            ? orangeLaneY()
                            : s.winner === 'mint'
                              ? mintLaneY()
                              : s.h * 0.68;
                    spawnConfettiMini(penguinScreenX(100) - 10, wy - 36, 5);
                }
            } else {
                const anyBoost = s.orangeAnim === 'BOOST' || s.mintAnim === 'BOOST';
                const bothStumble = s.orangeAnim === 'STUMBLE' && s.mintAnim === 'STUMBLE';
                if (anyBoost) {
                    s.targetSpeed = 230;
                } else if (bothStumble) {
                    s.targetSpeed = 30;
                } else {
                    s.targetSpeed = 82;
                }
                s.worldSpeed = lerp(s.worldSpeed, s.targetSpeed, dampFactor(5.5, dt));
            }

            s.camScroll += s.worldSpeed * dt;

            drawScrollingBackground(dt);

            const progDamp = dampFactor(6.5, dt);
            s.orangeDisplay = lerp(s.orangeDisplay, s.orangeProg, progDamp);
            s.mintDisplay = lerp(s.mintDisplay, s.mintProg, progDamp);

            const baseScale = Math.max(0.75, Math.min(1.12, s.h / 212));
            updateRacerMotion(s.mintMotion, s.mintAnim, baseScale * 0.91, dt, 'mint');
            updateRacerMotion(s.orangeMotion, s.orangeAnim, baseScale * 1.0, dt, 'orange');

            drawPenguinOnTrack(
                penguinScreenX(s.mintDisplay),
                mintLaneY(),
                baseScale * 0.91,
                'mint',
                s.mintAnim,
                s.mintMotion
            );
            drawPenguinOnTrack(
                penguinScreenX(s.orangeDisplay),
                orangeLaneY(),
                baseScale * 1.0,
                'orange',
                s.orangeAnim,
                s.orangeMotion
            );

            for (let i = s.particles.length - 1; i >= 0; i--) {
                const p = s.particles[i];
                p.x += p.vx;
                p.y += p.vy;
                if (p.kind === 'snowball') {
                    p.vy += 0.14;
                }
                p.life -= 0.03;
                if (p.life <= 0) {
                    s.particles.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
                if (p.kind === 'star') {
                    drawStar(p.x, p.y, p.size * 1.3, p.color);
                } else {
                    ctx.fillStyle = p.color;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }

            for (let i = s.confetti.length - 1; i >= 0; i--) {
                const c = s.confetti[i];
                c.x += c.vx;
                c.y += c.vy;
                c.vy += 0.09;
                c.vx *= 0.985;
                c.rot += c.vrot;
                c.life -= 0.012;
                if (c.life <= 0 || c.y > s.h + 20) {
                    s.confetti.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(1, c.life);
                ctx.translate(c.x, c.y);
                ctx.rotate(c.rot);
                ctx.fillStyle = c.color;
                ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
                ctx.restore();
            }

            for (let i = s.floatTexts.length - 1; i >= 0; i--) {
                const f = s.floatTexts[i];
                f.y -= 0.75;
                f.life -= 0.022;
                if (f.life <= 0) {
                    s.floatTexts.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.2));
                ctx.font = '900 13px system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillStyle = '#ffffff';
                ctx.strokeStyle = f.color;
                ctx.lineWidth = 3.5;
                ctx.strokeText(f.text, f.x, f.y);
                ctx.fillText(f.text, f.x, f.y);
                ctx.restore();
            }

            drawCenterOverlays();

            rafId = window.requestAnimationFrame(loop);
        };

        rafId = window.requestAnimationFrame(loop);

        return () => {
            cancelled = true;
            if (rafId) {
                window.cancelAnimationFrame(rafId);
            }
            if (resizeObserver) {
                resizeObserver.disconnect();
            } else {
                window.removeEventListener('resize', resize);
            }
        };
    }, []);

    return (
        <div
            ref={containerRef}
            className={`relative w-full aspect-[640/274] rounded-2xl overflow-hidden border-2 border-[#E3DAC6] bg-[#F7EAD9] shadow-inner ${
                isFullscreen ? 'min-h-[240px] max-h-[46vh]' : 'min-h-[190px] max-h-[300px]'
            }`}
        >
            <canvas ref={canvasRef} className="w-full h-full block" />
        </div>
    );
}
