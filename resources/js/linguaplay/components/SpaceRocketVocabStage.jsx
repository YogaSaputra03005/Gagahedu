import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    getSoundEnabled,
    isSpeechSupported,
    playPenguinVoice,
    speakEnglish,
    stopPenguinVoice,
} from '../lib/speech';
import { IconPlay, IconRefresh, IconSpeaker, IllustrationPlate } from './Icons';

const ASSETS = {
    spaceBg: '/images/space-vocab/aaa_space_flight_bg.webp',
    moonBg: '/images/space-vocab/aaa_moon_landing_bg.webp',
    meadowBg: '/images/space-vocab/aaa_earth_meadow_bg.webp',
    heroRocket: '/images/space-vocab/hero_rocket_3d.webp',
    emptyRocket: '/images/space-vocab/empty_rocket_3d.webp',
    fallPenguin: '/images/space-vocab/penguin_fall_3d.webp',
    chutePenguin: '/images/space-vocab/penguin_chute_3d.webp',
    sadPenguin: '/images/space-vocab/penguin_sad_3d.webp',
    planetPink: '/images/space-vocab/planet_pink.webp',
    planetMint: '/images/space-vocab/planet_mint.webp',
    planetGold: '/images/space-vocab/planet_gold.webp',
    planetPurple: '/images/space-vocab/planet_purple.webp',
    iconMoon: '/images/space-vocab/icon_moon.webp',
    iconSpace: '/images/space-vocab/icon_space.webp',
    iconClouds: '/images/space-vocab/icon_clouds.webp',
    iconEarth: '/images/space-vocab/icon_earth.webp',
};

const PLANET_THEMES = [
    {
        letter: 'A',
        img: ASSETS.planetPink,
        bg: '#ec4899',
        border: '#f9a8d4',
        lip: '#db2777',
        glow: 'rgba(244,114,182,0.55)',
        anim: 'lp-sr-orbit-a',
        delay: 40,
        side: 'left',
    },
    {
        letter: 'B',
        img: ASSETS.planetMint,
        bg: '#10b981',
        border: '#6ee7b7',
        lip: '#059669',
        glow: 'rgba(52,211,153,0.55)',
        anim: 'lp-sr-orbit-b',
        delay: 130,
        side: 'left',
    },
    {
        letter: 'C',
        img: ASSETS.planetGold,
        bg: '#f59e0b',
        border: '#fcd34d',
        lip: '#d97706',
        glow: 'rgba(251,191,36,0.58)',
        anim: 'lp-sr-orbit-b',
        delay: 90,
        side: 'right',
    },
    {
        letter: 'D',
        img: ASSETS.planetPurple,
        bg: '#8b5cf6',
        border: '#c4b5fd',
        lip: '#7c3aed',
        glow: 'rgba(167,139,250,0.55)',
        anim: 'lp-sr-orbit-a',
        delay: 180,
        side: 'right',
    },
];

function normalizeAnswer(text) {
    return String(text || '')
        .trim()
        .replace(/[.?!,;:]+$/g, '')
        .replace(/\s+/g, ' ')
        .toLowerCase();
}

function shuffleList(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function buildVocabChoices(question, allQuestions) {
    const answer = String(question?.english_text || '').trim();
    const rawOpts = Array.isArray(question?.options) ? question.options : [];
    const uniqueRaw = [];
    for (const opt of rawOpts) {
        const clean = String(opt || '').trim();
        if (clean && !uniqueRaw.some((x) => normalizeAnswer(x) === normalizeAnswer(clean))) {
            uniqueRaw.push(clean);
        }
    }
    if (uniqueRaw.length >= 2) {
        if (answer && !uniqueRaw.some((x) => normalizeAnswer(x) === normalizeAnswer(answer))) {
            uniqueRaw[0] = answer;
        }
        return shuffleList(uniqueRaw.slice(0, 4));
    }

    const pool = answer ? [answer] : [];
    for (const q of allQuestions) {
        const cand = String(q?.english_text || '').trim();
        if (cand && !pool.some((x) => normalizeAnswer(x) === normalizeAnswer(cand))) {
            pool.push(cand);
        }
        if (pool.length >= 4) {
            break;
        }
    }
    const fallbacks = ['Apple', 'Book', 'Cat', 'Bicycle'];
    for (const fb of fallbacks) {
        if (pool.length >= 4) {
            break;
        }
        if (!pool.some((x) => normalizeAnswer(x) === normalizeAnswer(fb))) {
            pool.push(fb);
        }
    }
    return shuffleList(pool.slice(0, 4));
}

function easeOutCubic(x) {
    return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
}

function easeInOutQuad(x) {
    const t = Math.max(0, Math.min(1, x));
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOutBack(x) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const t = Math.max(0, Math.min(1, x));
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

let sfxCtx = null;
function getSfxCtx() {
    if (typeof window === 'undefined' || !getSoundEnabled()) {
        return null;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
        return null;
    }
    if (!sfxCtx) {
        sfxCtx = new Ctx();
    }
    if (sfxCtx.state === 'suspended') {
        sfxCtx.resume().catch(() => {});
    }
    return sfxCtx;
}

function playSpaceSfx(kind) {
    const ctx = getSfxCtx();
    if (!ctx) {
        return;
    }
    const now = ctx.currentTime;
    const tone = (f1, f2, off, dur, pk = 0.06, type = 'sine') => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f1, now + off);
        o.frequency.exponentialRampToValueAtTime(f2, now + off + dur);
        g.gain.setValueAtTime(0.0001, now + off);
        g.gain.exponentialRampToValueAtTime(pk, now + off + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + off + dur);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + off);
        o.stop(now + off + dur + 0.02);
    };

    if (kind === 'boost') {
        tone(340, 880, 0, 0.22, 0.06);
        tone(587, 1046, 0.09, 0.2, 0.07);
        tone(880, 1318, 0.19, 0.24, 0.065);
    } else if (kind === 'sputter') {
        // Cute playful cartoon "bloop -> boing-wobble -> poof!" notification
        tone(480, 340, 0.0, 0.11, 0.085, 'sine');
        tone(960, 680, 0.0, 0.07, 0.028, 'triangle');
        const o = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(325, now + 0.11);
        o.frequency.exponentialRampToValueAtTime(185, now + 0.37);
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(22, now + 0.11);
        lg.gain.setValueAtTime(26, now + 0.11);
        lfo.connect(lg);
        lg.connect(o.frequency);
        g.gain.setValueAtTime(0.0001, now + 0.11);
        g.gain.exponentialRampToValueAtTime(0.095, now + 0.13);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.39);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + 0.11);
        lfo.start(now + 0.11);
        o.stop(now + 0.41);
        lfo.stop(now + 0.41);

        const nBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.15), ctx.sampleRate);
        const nd = nBuf.getChannelData(0);
        for (let i = 0; i < nd.length; i++) {
            nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length);
        }
        const ns = ctx.createBufferSource();
        const nf = ctx.createBiquadFilter();
        const ng = ctx.createGain();
        ns.buffer = nBuf;
        nf.type = 'bandpass';
        nf.frequency.setValueAtTime(720, now + 0.25);
        nf.Q.value = 1.6;
        ng.gain.setValueAtTime(0.06, now + 0.25);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
        ns.connect(nf);
        nf.connect(ng);
        ng.connect(ctx.destination);
        ns.start(now + 0.25);
    } else if (kind === 'touchdown') {
        tone(170, 68, 0, 0.22, 0.09, 'triangle');
        tone(523, 784, 0.14, 0.2, 0.055);
    } else if (kind === 'flag') {
        tone(440, 659, 0, 0.14, 0.06);
        tone(659, 880, 0.11, 0.18, 0.065);
        tone(880, 1046, 0.22, 0.24, 0.07);
    } else if (kind === 'beep') {
        tone(640, 640, 0, 0.11, 0.055);
    } else if (kind === 'blastoff') {
        tone(140, 520, 0, 0.45, 0.08, 'sawtooth');
        tone(440, 1180, 0.12, 0.38, 0.065);
    } else if (kind === 'malfunction') {
        tone(220, 120, 0, 0.14, 0.065, 'sawtooth');
        tone(195, 95, 0.18, 0.16, 0.065, 'triangle');
        tone(280, 110, 0.42, 0.18, 0.06, 'sawtooth');
    } else if (kind === 'eject') {
        tone(240, 680, 0, 0.16, 0.075);
        tone(520, 260, 0.18, 0.25, 0.055, 'triangle');
    } else if (kind === 'chute') {
        tone(240, 760, 0, 0.15, 0.08);
        tone(580, 480, 0.14, 0.16, 0.05, 'triangle');
    } else if (kind === 'thump') {
        tone(145, 58, 0, 0.18, 0.085, 'triangle');
    } else if (kind === 'sadSigh') {
        // Gentle cute cartoon "wah-wah-waaah" melodic sigh
        tone(392, 370, 0.0, 0.22, 0.065, 'triangle');
        tone(370, 349, 0.23, 0.22, 0.065, 'triangle');
        const o = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(349, now + 0.46);
        o.frequency.exponentialRampToValueAtTime(294, now + 0.96);
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(6.5, now + 0.46);
        lg.gain.setValueAtTime(6, now + 0.46);
        lfo.connect(lg);
        lg.connect(o.frequency);
        g.gain.setValueAtTime(0.0001, now + 0.46);
        g.gain.exponentialRampToValueAtTime(0.07, now + 0.5);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + 0.46);
        lfo.start(now + 0.46);
        o.stop(now + 1.0);
        lfo.stop(now + 1.0);
    } else if (kind === 'prep') {
        tone(340, 620, 0, 0.16, 0.05);
    } else {
        tone(620, 740, 0, 0.08, 0.04);
    }
}

function OutcomeStar({ lit, big, animClass }) {
    const sz = big ? 30 : 23;
    return (
        <svg
            className={animClass}
            width={sz}
            height={sz}
            style={{
                margin: big ? '0 -2px -2px' : undefined,
                filter: lit ? 'drop-shadow(0 2px 6px rgba(250,204,21,0.85))' : undefined,
                opacity: lit ? 1 : 0.5,
            }}
            viewBox="0 0 24 24"
            aria-hidden="true"
        >
            <path
                d="M12 2.2L14.9 8.1L21.4 9L16.7 13.6L17.8 20.1L12 17L6.2 20.1L7.3 13.6L2.6 9L9.1 8.1L12 2.2Z"
                fill={lit ? 'url(#lpSrStarGrad)' : 'rgba(148,163,184,0.35)'}
                stroke={lit ? '#ffffff' : '#cbd5e1'}
                strokeWidth="1.25"
                strokeLinejoin="round"
            />
        </svg>
    );
}

export default function SpaceRocketVocabStage({
    unit,
    questions = [],
    isFullscreen = false,
    onCompleteSession = null,
    onOpenSummary = null,
    onBackToBrowse = null,
}) {
    const totalQ = Math.max(1, questions.length);
    const [qIdx, setQIdx] = useState(0);
    const [roundKey, setRoundKey] = useState(0);
    const [score, setScore] = useState(0);
    const [streak, setStreak] = useState(0);
    const [correctCount, setCorrectCount] = useState(0);
    const [altTarget, setAltTarget] = useState(0);
    const [phase, setPhase] = useState('IDLE'); // IDLE | BOOST | SPUTTER | LANDING | FAILING | RELAUNCH
    const [locked, setLocked] = useState(false);
    const [paused, setPaused] = useState(false);
    const [feedback, setFeedback] = useState({
        text: 'Ketuk planet jawaban yang tepat — tekan ikon speaker di tiap planet!',
        tone: 'neutral',
    });
    const [cutsceneNote, setCutsceneNote] = useState('');
    const [outcomeBanner, setOutcomeBanner] = useState(null); // null | { kind: 'WIN' | 'FAIL', stars: number }
    const [pickedChoice, setPickedChoice] = useState(null);
    const [speakingOpt, setSpeakingOpt] = useState('');
    const [animatePop, setAnimatePop] = useState(true);

    const arenaRef = useRef(null);
    const canvasRef = useRef(null);
    const corridorRef = useRef(null);
    const planetRefs = useRef({});
    const nextTimerRef = useRef(null);
    const answersLogRef = useRef([]);
    const scoreRef = useRef(0);
    const correctRef = useRef(0);
    const sessionSavedRef = useRef(false);
    const pausedRef = useRef(false);

    const animRef = useRef({
        phase: 'IDLE',
        relaunchFrom: 'MOON',
        altTarget: 0,
        alt: 0,
        phaseTimer: 0,
        seqT: 0,
        t: 0,
        fired: {},
        flashAlpha: 0,
        beam: null,
        shockwaves: [],
        exhaustSparks: [],
        smoke: [],
        dust: [],
        sparks: [],
        debris: [],
        poof: [],
        grassDust: [],
        farSmoke: [],
        sighPuffs: [],
        fireworks: [],
        confetti: [],
        popups: [],
        blink: 0,
        blinkT: 1.8,
        stars: Array.from({ length: 48 }, (_, i) => ({
            x: Math.random(),
            y: Math.random(),
            r: 0.9 + Math.random() * 1.6,
            diamond: i % 3 === 0,
            tw: Math.random() * 6.28,
        })),
        passClouds: Array.from({ length: 7 }, (_, i) => ({
            x: (i * 0.16 + 0.06) % 1,
            y: (i * 0.22 + 0.15) % 1,
            s: 24 + (i % 3) * 14,
        })),
        fireflies: Array.from({ length: 16 }, (_, i) => ({
            x: 0.06 + ((i * 0.062) % 0.88),
            y: 0.56 + (i % 4) * 0.08,
            ph: i * 1.3,
            r: 1.8 + (i % 3) * 0.7,
        })),
    });

    const currentQuestion = questions[qIdx] || questions[0] || null;

    const choices = useMemo(() => {
        if (!currentQuestion) {
            return [];
        }
        return buildVocabChoices(currentQuestion, questions);
    }, [currentQuestion, questions, roundKey]);

    useEffect(() => {
        pausedRef.current = paused;
        if (paused && typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
        }
    }, [paused]);

    const clearPendingNext = useCallback(() => {
        if (nextTimerRef.current) {
            clearTimeout(nextTimerRef.current);
            nextTimerRef.current = null;
        }
    }, []);

    const clearParticles = useCallback(() => {
        const st = animRef.current;
        st.smoke.length = 0;
        st.dust.length = 0;
        st.sparks.length = 0;
        st.debris.length = 0;
        st.poof.length = 0;
        st.grassDust.length = 0;
        st.farSmoke.length = 0;
        st.sighPuffs.length = 0;
        st.fireworks.length = 0;
        st.confetti.length = 0;
    }, []);

    const getRocketCenter = useCallback(() => {
        const arenaEl = arenaRef.current;
        const corrEl = corridorRef.current;
        const st = animRef.current;
        if (
            arenaEl &&
            corrEl &&
            st.phase !== 'LANDING' &&
            st.phase !== 'FAILING' &&
            st.phase !== 'RELAUNCH'
        ) {
            const ar = arenaEl.getBoundingClientRect();
            const cr = corrEl.getBoundingClientRect();
            if (cr.width > 10 && cr.height > 10) {
                return {
                    x: cr.left - ar.left + cr.width * 0.5,
                    y: cr.top - ar.top + cr.height * 0.5,
                };
            }
        }
        const cw = arenaEl ? arenaEl.clientWidth : 800;
        const ch = arenaEl ? arenaEl.clientHeight : 540;
        return { x: cw * 0.5, y: ch * 0.62 };
    }, []);

    const recordCompletedRoundOnce = useCallback(() => {
        if (sessionSavedRef.current) {
            return;
        }
        sessionSavedRef.current = true;
        onCompleteSession?.({
            log: [...answersLogRef.current],
            scorePoints: scoreRef.current,
        });
    }, [onCompleteSession]);

    const startMoonLandingCutscene = useCallback(() => {
        clearPendingNext();
        stopPenguinVoice();
        clearParticles();
        recordCompletedRoundOnce();
        const st = animRef.current;
        st.relaunchFrom = 'MOON';
        st.altTarget = 100;
        st.phase = 'LANDING';
        st.seqT = 0;
        st.fired = {};
        setAltTarget(100);
        setPhase('LANDING');
        setLocked(false);
        setOutcomeBanner(null);
        setCutsceneNote('Misi Berhasil! Rem retro menyala & kaki pendaratan emas terbuka!');
    }, [clearPendingNext, clearParticles, recordCompletedRoundOnce]);

    const startFailParachuteCutscene = useCallback(() => {
        clearPendingNext();
        stopPenguinVoice();
        clearParticles();
        recordCompletedRoundOnce();
        const st = animRef.current;
        st.relaunchFrom = 'MEADOW';
        st.phase = 'FAILING';
        st.seqT = 0;
        st.fired = {};
        setPhase('FAILING');
        setLocked(false);
        setOutcomeBanner(null);
        setCutsceneNote('Waduh! Roket bergetar & percikan listrik — Penguin bersiap memakai parasut...');
        playSpaceSfx('malfunction');
    }, [clearPendingNext, clearParticles, recordCompletedRoundOnce]);

    const finishRelaunchToMission = useCallback(() => {
        clearPendingNext();
        clearParticles();
        const st = animRef.current;
        st.phase = 'IDLE';
        st.altTarget = 0;
        st.alt = 0;
        st.seqT = 0;
        st.fired = {};
        answersLogRef.current = [];
        scoreRef.current = 0;
        correctRef.current = 0;
        sessionSavedRef.current = false;

        setQIdx(0);
        setRoundKey((k) => k + 1);
        setScore(0);
        setStreak(0);
        setCorrectCount(0);
        setAltTarget(0);
        setPhase('IDLE');
        setLocked(false);
        setPickedChoice(null);
        setOutcomeBanner(null);
        setAnimatePop(true);
        setFeedback({
            text: 'Misi baru dimulai! Ketuk planet jawaban yang tepat!',
            tone: 'neutral',
        });
        playSpaceSfx('tap');
    }, [clearPendingNext, clearParticles]);

    const startRelaunchCutscene = useCallback(() => {
        clearPendingNext();
        stopPenguinVoice();
        clearParticles();
        const st = animRef.current;
        if (st.phase === 'FAILING') {
            st.relaunchFrom = 'MEADOW';
        } else if (st.phase === 'LANDING') {
            st.relaunchFrom = 'MOON';
        } else {
            st.relaunchFrom = 'MEADOW';
        }
        st.phase = 'RELAUNCH';
        st.seqT = 0;
        st.fired = {};
        st.altTarget = 0;

        setPaused(false);
        setPhase('RELAUNCH');
        setLocked(true);
        setAltTarget(0);
        setOutcomeBanner(null);
        setCutsceneNote(
            st.relaunchFrom === 'MEADOW'
                ? 'Roket siap kembali! Hitung mundur 3 · 2 · 1 dari Bumi...'
                : 'Persiapan Terbang Lagi — hitung mundur 3 · 2 · 1 dimulai...'
        );
        playSpaceSfx('prep');
    }, [clearPendingNext, clearParticles]);

    const handlePickPlanet = useCallback(
        (opt) => {
            if (
                pausedRef.current ||
                locked ||
                !currentQuestion ||
                phase === 'LANDING' ||
                phase === 'FAILING' ||
                phase === 'RELAUNCH'
            ) {
                return;
            }
            const ok = normalizeAnswer(opt) === normalizeAnswer(currentQuestion.english_text);
            const rc = getRocketCenter();
            const st = animRef.current;

            setLocked(true);
            setPickedChoice({ opt, ok });

            const entry = {
                q: currentQuestion.id || null,
                en: currentQuestion.english_text,
                id_text: currentQuestion.prompt_id,
                phonetic_hint: currentQuestion.phonetic_hint || '',
                game_type: currentQuestion.game_type || 'vocab',
                user_answer: opt,
                ok,
            };
            answersLogRef.current = [...answersLogRef.current, entry];

            if (ok) {
                const nextCorrect = correctRef.current + 1;
                correctRef.current = nextCorrect;
                const nextStreak = streak + 1;
                const pts = 100 + Math.min(streak * 20, 60);
                const nextScore = scoreRef.current + pts;
                scoreRef.current = nextScore;
                const nextAlt = Math.min(100, Math.round((nextCorrect / totalQ) * 100));

                setCorrectCount(nextCorrect);
                setStreak(nextStreak);
                setScore(nextScore);
                setAltTarget(nextAlt);
                setPhase('BOOST');

                st.phase = 'BOOST';
                st.phaseTimer = 1.15;
                st.flashAlpha = 0.22;
                st.altTarget = nextAlt;

                const wrapEl = planetRefs.current[opt];
                const arenaEl = arenaRef.current;
                if (wrapEl && arenaEl) {
                    const pr = wrapEl.getBoundingClientRect();
                    const ar = arenaEl.getBoundingClientRect();
                    const sx = pr.left - ar.left + pr.width * 0.5;
                    const sy = pr.top - ar.top + pr.height * 0.5;
                    st.beam = {
                        sx,
                        sy,
                        cx: (sx + rc.x) * 0.5,
                        cy: Math.min(sy, rc.y) - 38,
                        life: 0.62,
                        maxLife: 0.62,
                    };
                }

                st.shockwaves.push({ x: rc.x, y: rc.y, r: 22, maxR: 102, life: 0.55, col: '#fef08a' });
                st.shockwaves.push({ x: rc.x, y: rc.y, r: 12, maxR: 74, life: 0.45, col: '#38bdf8' });
                st.popups.push({
                    x: rc.x,
                    y: Math.max(106, rc.y - 56),
                    txt: `TURBO! +${pts} ★`,
                    col: '#059669',
                    life: 1.25,
                });
                for (let i = 0; i < 14; i++) {
                    st.smoke.push({
                        x: rc.x - 42 + (Math.random() - 0.5) * 16,
                        y: rc.y + 26 + (Math.random() - 0.5) * 12,
                        vx: -1.8 - Math.random() * 1.4,
                        vy: 1.1 + Math.random() * 1.2,
                        r: 6 + Math.random() * 8,
                        c: ['#e0f2fe', '#fff', '#bae6fd'][i % 3],
                        life: 0.95 + Math.random() * 0.45,
                    });
                }

                setFeedback({
                    text: `Benar! "${currentQuestion.english_text}" mengisi energi bintang — roket melesat naik!`,
                    tone: 'ok',
                });
                playSpaceSfx('boost');
                speakEnglish(currentQuestion.english_text);
            } else {
                setStreak(0);
                setPhase('SPUTTER');
                st.phase = 'SPUTTER';
                st.phaseTimer = 1.35;

                const cols = ['#f472b6', '#fde047', '#c084fc', '#e2e8f0'];
                for (let i = 0; i < 20; i++) {
                    st.smoke.push({
                        x: rc.x - 46 + (Math.random() - 0.5) * 16,
                        y: rc.y + 26 + (Math.random() - 0.5) * 12,
                        vx: -1.8 - Math.random() * 2.6,
                        vy: 1.1 + Math.random() * 2.2,
                        r: 6 + Math.random() * 8,
                        c: cols[i % cols.length],
                        life: 0.95 + Math.random() * 0.45,
                    });
                }
                st.popups.push({
                    x: rc.x,
                    y: Math.max(106, rc.y - 56),
                    txt: 'PUT-PUT-PUFF!',
                    col: '#e11d48',
                    life: 1.2,
                });
                setFeedback({
                    text: `Belum pas — jawaban benar: "${currentQuestion.english_text}". Lanjut soal berikutnya!`,
                    tone: 'wrong',
                });
                playSpaceSfx('sputter');
            }

            clearPendingNext();
            const delayMs = ok ? 1200 : 1500;
            const targetNextIdx = qIdx + 1;
            nextTimerRef.current = setTimeout(() => {
                nextTimerRef.current = null;
                if (pausedRef.current) {
                    return;
                }
                if (targetNextIdx >= totalQ) {
                    const pct = Math.round((correctRef.current / totalQ) * 100);
                    if (pct >= 70) {
                        startMoonLandingCutscene();
                    } else {
                        startFailParachuteCutscene();
                    }
                } else {
                    animRef.current.phase = 'IDLE';
                    setQIdx(targetNextIdx);
                    setPhase('IDLE');
                    setLocked(false);
                    setPickedChoice(null);
                    setAnimatePop(true);
                    setFeedback({
                        text: 'Ketuk planet jawaban yang tepat — tekan ikon speaker di tiap planet!',
                        tone: 'neutral',
                    });
                }
            }, delayMs);
        },
        [
            clearPendingNext,
            currentQuestion,
            getRocketCenter,
            locked,
            phase,
            qIdx,
            startFailParachuteCutscene,
            startMoonLandingCutscene,
            streak,
            totalQ,
        ]
    );

    // Resume pending auto-advance cleanly if unpaused right after answering
    useEffect(() => {
        if (!paused && locked && (phase === 'BOOST' || phase === 'SPUTTER') && !nextTimerRef.current) {
            const targetNextIdx = qIdx + 1;
            nextTimerRef.current = setTimeout(() => {
                nextTimerRef.current = null;
                if (pausedRef.current) {
                    return;
                }
                if (targetNextIdx >= totalQ) {
                    const pct = Math.round((correctRef.current / totalQ) * 100);
                    if (pct >= 70) {
                        startMoonLandingCutscene();
                    } else {
                        startFailParachuteCutscene();
                    }
                } else {
                    animRef.current.phase = 'IDLE';
                    setQIdx(targetNextIdx);
                    setPhase('IDLE');
                    setLocked(false);
                    setPickedChoice(null);
                    setAnimatePop(true);
                    setFeedback({
                        text: 'Ketuk planet jawaban yang tepat — tekan ikon speaker di tiap planet!',
                        tone: 'neutral',
                    });
                }
            }, 650);
        }
    }, [locked, paused, phase, qIdx, startFailParachuteCutscene, startMoonLandingCutscene, totalQ]);

    // Keyboard shortcuts: Esc to pause/resume, 1-4 to pick planets A-D
    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                setPaused((prev) => !prev);
                return;
            }
            if (pausedRef.current || locked || phase !== 'IDLE') {
                return;
            }
            const idx = ['1', '2', '3', '4'].indexOf(e.key);
            if (idx !== -1 && choices[idx]) {
                e.preventDefault();
                handlePickPlanet(choices[idx]);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [choices, handlePickPlanet, locked, phase]);

    // Cleanup timers & voice on unmount
    useEffect(() => {
        return () => {
            clearPendingNext();
            stopPenguinVoice();
        };
    }, [clearPendingNext]);

    // Main 60fps AAA 3D Pixar Space / Moon / Earth Meadow Canvas Loop
    useEffect(() => {
        const canvas = canvasRef.current;
        const arena = arenaRef.current;
        if (!canvas || !arena) {
            return undefined;
        }
        const ctx = canvas.getContext('2d');
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let w = 800;
        let h = 540;
        let rafId = 0;

        const imgs = {};
        const ready = {};
        Object.entries({
            spaceBg: ASSETS.spaceBg,
            moonBg: ASSETS.moonBg,
            meadowBg: ASSETS.meadowBg,
            rocket: ASSETS.heroRocket,
            emptyRk: ASSETS.emptyRocket,
            fallPg: ASSETS.fallPenguin,
            chutePg: ASSETS.chutePenguin,
            sadPg: ASSETS.sadPenguin,
        }).forEach(([key, src]) => {
            const im = new Image();
            im.onload = () => {
                ready[key] = true;
            };
            im.src = src;
            imgs[key] = im;
        });

        const resize = () => {
            const r = arena.getBoundingClientRect();
            w = Math.max(300, Math.floor(r.width));
            h = Math.max(340, Math.floor(r.height));
            canvas.width = w * dpr;
            canvas.height = h * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
        };
        resize();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
        if (ro) {
            ro.observe(arena);
        }
        window.addEventListener('resize', resize);

        const drawCoverImage = (img, panX = 0.5, panY = 0.5, zoomMul = 1.0, alpha = 1.0) => {
            const sc = Math.max(w / img.width, h / img.height) * zoomMul;
            const dw = img.width * sc;
            const dh = img.height * sc;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.drawImage(img, (w - dw) * panX, (h - dh) * panY, dw, dh);
            ctx.restore();
        };

        const drawDiamondStar = (cx, cy, r, col) => {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 2.2);
            ctx.quadraticCurveTo(cx, cy, cx + r * 2.2, cy);
            ctx.quadraticCurveTo(cx, cy, cx, cy + r * 2.2);
            ctx.quadraticCurveTo(cx, cy, cx - r * 2.2, cy);
            ctx.quadraticCurveTo(cx, cy, cx, cy - r * 2.2);
            ctx.closePath();
            ctx.fill();
        };

        const drawStarShape = (cx, cy, r, col) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.fillStyle = col;
            ctx.beginPath();
            for (let i = 0; i < 5; i++) {
                const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
                if (i === 0) {
                    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                } else {
                    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                }
            }
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        };

        const drawLightningArc = (x1, y1, x2, y2, col = '#38bdf8') => {
            ctx.save();
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            ctx.shadowColor = col;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            for (let i = 1; i < 4; i++) {
                const f = i / 4;
                ctx.lineTo(
                    x1 + (x2 - x1) * f + (Math.random() - 0.5) * 14,
                    y1 + (y2 - y1) * f + (Math.random() - 0.5) * 14
                );
            }
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.restore();
        };

        const spawnDustRing = (cx, cy, count = 18, col = '#fef9c3') => {
            const st = animRef.current;
            for (let i = 0; i < count; i++) {
                const d = i % 2 === 0 ? -1 : 1;
                st.dust.push({
                    x: cx + (Math.random() - 0.5) * 26,
                    y: cy + (Math.random() - 0.5) * 6,
                    vx: d * (1.2 + Math.random() * 3.2),
                    vy: -0.4 - Math.random() * 1.5,
                    r: 4 + Math.random() * 6.5,
                    c: i % 3 === 0 ? col : '#e2e8f0',
                    life: 0.72 + Math.random() * 0.42,
                });
            }
        };

        const spawnMalfunctionSparks = (cx, cy, count = 9) => {
            const st = animRef.current;
            const spCols = ['#fef08a', '#38bdf8', '#fb7185', '#fff'];
            for (let i = 0; i < count; i++) {
                const a = Math.random() * Math.PI * 2;
                const spd = 2.4 + Math.random() * 3.4;
                st.sparks.push({
                    x: cx + (Math.random() - 0.5) * 34,
                    y: cy + (Math.random() - 0.5) * 26,
                    vx: Math.cos(a) * spd,
                    vy: Math.sin(a) * spd,
                    c: spCols[i % spCols.length],
                    life: 0.44 + Math.random() * 0.26,
                });
            }
        };

        const spawnDebris = (cx, cy, kind) => {
            animRef.current.debris.push({
                kind,
                x: cx + (Math.random() - 0.5) * 28,
                y: cy + (Math.random() - 0.5) * 18,
                vx: (Math.random() - 0.5) * 3.6,
                vy: -2.5 - Math.random() * 2,
                rot: Math.random() * 6,
                vrot: (Math.random() - 0.5) * 0.28,
                life: 1.5,
            });
        };

        const spawnPoof = (cx, cy, count = 20) => {
            const st = animRef.current;
            for (let i = 0; i < count; i++) {
                const a = (i / count) * Math.PI * 2 + Math.random() * 0.25;
                const spd = 1.4 + Math.random() * 2.8;
                st.poof.push({
                    x: cx + Math.cos(a) * 10,
                    y: cy + Math.sin(a) * 10,
                    vx: Math.cos(a) * spd,
                    vy: Math.sin(a) * spd,
                    r: 10 + Math.random() * 13,
                    c: i % 3 === 0 ? '#fef9c3' : '#fff',
                    life: 0.6 + Math.random() * 0.26,
                });
            }
        };

        const spawnGrassDust = (cx, cy) => {
            const st = animRef.current;
            for (let i = 0; i < 16; i++) {
                const d = i % 2 === 0 ? -1 : 1;
                st.grassDust.push({
                    x: cx + (Math.random() - 0.5) * 22,
                    y: cy,
                    vx: d * (1 + Math.random() * 2.6),
                    vy: -0.6 - Math.random() * 1.7,
                    r: 3.5 + Math.random() * 4.8,
                    c: i % 3 === 0 ? '#bbf7d0' : '#fef9c3',
                    life: 0.68 + Math.random() * 0.3,
                });
            }
        };

        const spawnSighPuff = (x, y) => {
            const st = animRef.current;
            for (let i = 0; i < 5; i++) {
                st.sighPuffs.push({
                    x: x + i * 3,
                    y: y + i * 1.4,
                    vx: 0.45 + Math.random() * 0.35,
                    vy: -0.25 - Math.random() * 0.25,
                    r: 3.2 + i * 1.4,
                    life: 0.98 + i * 0.12,
                });
            }
        };

        const spawnFirework = (fx, fy) => {
            const st = animRef.current;
            const cols = ['#fef08a', '#fb7185', '#38bdf8', '#c084fc', '#34d399', '#fb923c'];
            const col = cols[Math.floor(Math.random() * cols.length)];
            for (let i = 0; i < 18; i++) {
                const a = (i / 18) * Math.PI * 2 + Math.random() * 0.15;
                const spd = 1.3 + Math.random() * 2.3;
                st.fireworks.push({
                    x: fx,
                    y: fy,
                    vx: Math.cos(a) * spd,
                    vy: Math.sin(a) * spd,
                    r: 1.7 + Math.random() * 1.7,
                    c: i % 3 === 0 ? '#fff' : col,
                    life: 0.78 + Math.random() * 0.42,
                });
            }
        };

        const spawnConfetti = (count = 48) => {
            const st = animRef.current;
            const cols = ['#facc15', '#fb7185', '#34d399', '#38bdf8', '#c084fc', '#fb923c'];
            for (let i = 0; i < count; i++) {
                st.confetti.push({
                    x: Math.random() * w,
                    y: -10 - Math.random() * 50,
                    vx: (Math.random() - 0.5) * 2,
                    vy: 1.2 + Math.random() * 2.1,
                    rot: Math.random() * 6,
                    vrot: (Math.random() - 0.5) * 0.22,
                    w: 5.5 + Math.random() * 4,
                    h: 3 + Math.random() * 2,
                    c: cols[i % cols.length],
                    life: 2.3 + Math.random() * 1.3,
                });
            }
        };

        const drawGoldenFlag = (fx, fy, dropP, unfurlP) => {
            if (dropP <= 0) {
                return;
            }
            const st = animRef.current;
            const py = fy + (1 - easeOutBack(dropP)) * -74;
            ctx.save();
            ctx.fillStyle = 'rgba(15,23,42,0.28)';
            ctx.beginPath();
            ctx.ellipse(fx + 2, fy + 2, 11 * Math.min(1, dropP), 3.8, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(fx, py - 62, 4.4, 62);
            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.arc(fx + 2.2, py - 64, 5.2, 0, Math.PI * 2);
            ctx.fill();
            const uw = Math.max(0.05, easeOutCubic(unfurlP)) * 58;
            const wave = Math.sin(st.t * 6.4) * 3.5 * unfurlP;
            const flG = ctx.createLinearGradient(fx + 4, py - 60, fx + 4 + uw, py - 28);
            flG.addColorStop(0, '#fb923c');
            flG.addColorStop(0.55, '#ea580c');
            flG.addColorStop(1, '#f59e0b');
            ctx.fillStyle = flG;
            ctx.beginPath();
            ctx.moveTo(fx + 4, py - 60);
            ctx.quadraticCurveTo(fx + 4 + uw * 0.5, py - 65 + wave, fx + 4 + uw, py - 57 - wave);
            ctx.lineTo(fx + 4 + uw, py - 29 - wave);
            ctx.quadraticCurveTo(fx + 4 + uw * 0.5, py - 37 + wave, fx + 4, py - 32);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(254,240,138,0.8)';
            ctx.lineWidth = 1.3;
            ctx.stroke();
            if (unfurlP > 0.45) {
                ctx.globalAlpha = Math.min(1, (unfurlP - 0.45) * 2);
                drawStarShape(fx + 4 + uw * 0.48, py - 45 + wave * 0.25, 8.8, '#fef08a');
            }
            ctx.restore();
        };

        const drawNozzleExhaust = (rx, ry, rkSize, rTilt, intensity) => {
            if (intensity <= 0.02) {
                return;
            }
            const st = animRef.current;
            const lx = (0.178 - 0.5) * rkSize;
            const ly = (0.728 - 0.5) * rkSize;
            const flLen = (48 + intensity * 60 + Math.sin(st.t * 48) * 10) * (rkSize / 156);
            const flW = (14 + intensity * 14) * (rkSize / 156);
            ctx.save();
            ctx.translate(rx, ry);
            ctx.rotate(rTilt);
            ctx.translate(lx, ly);
            ctx.rotate(2.548);
            const ribG = ctx.createLinearGradient(0, 0, flLen * 1.45, 0);
            ribG.addColorStop(0, `rgba(56,189,248,${0.75 * intensity})`);
            ribG.addColorStop(0.55, `rgba(147,197,253,${0.36 * intensity})`);
            ribG.addColorStop(1, 'rgba(192,132,252,0)');
            ctx.strokeStyle = ribG;
            ctx.lineWidth = flW * 0.92;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(4, 0);
            ctx.quadraticCurveTo(flLen * 0.72, -7 + Math.sin(st.t * 14) * 4, flLen * 1.46, -19);
            ctx.stroke();
            const aura = ctx.createRadialGradient(flLen * 0.3, 0, 4, flLen * 0.35, 0, flLen * 0.88);
            aura.addColorStop(0, `rgba(253,224,71,${0.64 * intensity})`);
            aura.addColorStop(1, 'rgba(56,189,248,0)');
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(flLen * 0.35, 0, flLen * 0.88, 0, Math.PI * 2);
            ctx.fill();
            const fg = ctx.createLinearGradient(0, 0, flLen, 0);
            fg.addColorStop(0, '#fff');
            fg.addColorStop(0.3, '#fef08a');
            fg.addColorStop(0.7, '#fb923c');
            fg.addColorStop(1, 'rgba(244,63,94,0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.moveTo(-4, -flW * 0.72);
            ctx.quadraticCurveTo(flLen * 1.15, 0, -4, flW * 0.72);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#fffbeb';
            ctx.beginPath();
            ctx.moveTo(-2, -flW * 0.36);
            ctx.quadraticCurveTo(flLen * 0.62, 0, -2, flW * 0.36);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        };

        const drawActiveParachute = (pgX, pgFootY, pgH, openProg, swayAngle) => {
            if (openProg <= 0.02) {
                return;
            }
            const sc = easeOutBack(Math.min(1, openProg));
            const pgW = ready.chutePg ? pgH * (imgs.chutePg.width / imgs.chutePg.height) : pgH * 0.63;
            const cordLen = pgH * 0.66 * sc;
            const rad = pgH * 0.38 * sc;
            ctx.save();
            ctx.translate(pgX, pgFootY - pgH * 0.52);
            ctx.rotate(swayAngle);
            const canopyY = -cordLen;
            ctx.fillStyle = 'rgba(30,41,59,0.52)';
            ctx.beginPath();
            ctx.ellipse(0, canopyY + 7, rad * 0.96, 10 * sc, 0, 0, Math.PI * 2);
            ctx.fill();
            const leftSh = -pgW * 0.24;
            const rightSh = pgW * 0.29;
            ctx.strokeStyle = 'rgba(241,245,249,0.92)';
            ctx.lineWidth = 1.45;
            [-0.94, -0.58, -0.2, 0.2, 0.58, 0.94].forEach((f, idx) => {
                const hx = rad * f;
                const hy = canopyY + 6 + (idx % 2 === 0 ? 1 : -1) * 2;
                ctx.beginPath();
                ctx.moveTo(idx < 3 ? leftSh : rightSh, 0);
                ctx.lineTo(hx, hy);
                ctx.stroke();
                ctx.fillStyle = '#fde047';
                ctx.beginPath();
                ctx.arc(hx, hy, 2.1 * sc, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.save();
            ctx.beginPath();
            ctx.arc(0, canopyY + 6, rad, Math.PI, 0, false);
            for (let i = 4; i >= 0; i--) {
                const x1 = -rad + ((i + 1) / 5) * rad * 2;
                const x0 = -rad + (i / 5) * rad * 2;
                ctx.quadraticCurveTo((x0 + x1) * 0.5, canopyY + 12 * sc, x0, canopyY + 6);
            }
            ctx.closePath();
            ctx.clip();
            const cols = [
                ['#fda4af', '#f43f5e', '#9f1239'],
                ['#fffbeb', '#fde68a', '#d97706'],
                ['#bae6fd', '#38bdf8', '#0369a1'],
                ['#fef08a', '#fbbf24', '#b45309'],
                ['#e9d5ff', '#a855f7', '#6b21a8'],
            ];
            const pw = (rad * 2) / 5;
            cols.forEach(([c1, c2, c3], i) => {
                const px = -rad + i * pw;
                const pg = ctx.createLinearGradient(px, canopyY - rad, px + pw, canopyY + 14);
                pg.addColorStop(0, c1);
                pg.addColorStop(0.55, c2);
                pg.addColorStop(1, c3);
                ctx.fillStyle = pg;
                ctx.fillRect(px - 1, canopyY - rad - 2, pw + 2, rad + 24);
            });
            ctx.strokeStyle = 'rgba(255,255,255,0.55)';
            ctx.lineWidth = 1.3;
            [-0.6, -0.2, 0.2, 0.6].forEach((f) => {
                ctx.beginPath();
                ctx.moveTo(0, canopyY - rad + 4);
                ctx.quadraticCurveTo(rad * f * 1.15, canopyY - rad * 0.35, rad * f, canopyY + 9);
                ctx.stroke();
            });
            const domeG = ctx.createRadialGradient(-rad * 0.32, canopyY - rad * 0.55, 4, 0, canopyY - rad * 0.2, rad * 1.1);
            domeG.addColorStop(0, 'rgba(255,255,255,0.52)');
            domeG.addColorStop(0.55, 'rgba(255,255,255,0.04)');
            domeG.addColorStop(1, 'rgba(15,23,42,0.28)');
            ctx.fillStyle = domeG;
            ctx.fillRect(-rad, canopyY - rad - 2, rad * 2, rad + 24);
            ctx.restore();
            ctx.strokeStyle = 'rgba(255,255,255,0.9)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, canopyY + 6, rad, Math.PI, 0, false);
            ctx.stroke();
            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.ellipse(0, canopyY - rad + 7, 8 * sc, 3.6 * sc, 0, 0, Math.PI * 2);
            ctx.fill();
            drawStarShape(0, canopyY - rad * 0.42, 7.4 * sc, '#fff');
            ctx.restore();
        };

        const drawDeflatingParachute = (pgX, groundY, deflateProg) => {
            const p = easeOutCubic(Math.min(1, deflateProg));
            const cx = pgX - 24 - p * 54;
            const cy = groundY - 68 + p * 62;
            const rx = 46 - p * 3;
            const ry = 42 * (1 - p * 0.72);
            ctx.save();
            ctx.strokeStyle = 'rgba(241,245,249,0.78)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(pgX - 14, groundY - 36);
            ctx.quadraticCurveTo(pgX - 36, groundY - 2, cx + rx * 0.55, cy + ry * 0.35);
            ctx.moveTo(pgX - 18, groundY - 32);
            ctx.quadraticCurveTo(pgX - 44, groundY + 3, cx + rx * 0.14, cy + ry * 0.38);
            ctx.stroke();
            ctx.fillStyle = `rgba(20,55,25,${0.32 * p})`;
            ctx.beginPath();
            ctx.ellipse(cx, groundY + 5, rx * 0.95, 7.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(-0.16 * p);
            ctx.beginPath();
            ctx.ellipse(0, 0, rx, Math.max(11, ry), 0, Math.PI, 0, false);
            ctx.quadraticCurveTo(rx * 0.5, Math.max(5, ry * 0.38), 0, Math.max(3, ry * 0.25));
            ctx.quadraticCurveTo(-rx * 0.5, Math.max(5, ry * 0.38), -rx, 0);
            ctx.closePath();
            ctx.clip();
            const cols = ['#fb7185', '#fef3c7', '#38bdf8', '#fde047', '#c084fc'];
            const sw = (rx * 2) / 5;
            cols.forEach((col, i) => {
                ctx.fillStyle = col;
                ctx.fillRect(-rx + i * sw, -ry - 4, sw + 1, ry * 2 + 14);
            });
            ctx.strokeStyle = 'rgba(15,23,42,0.16)';
            ctx.lineWidth = 2;
            [-18, 4, 20].forEach((fx) => {
                ctx.beginPath();
                ctx.moveTo(fx, -ry);
                ctx.quadraticCurveTo(fx + 5, -ry * 0.2, fx - 3, ry * 0.3);
                ctx.stroke();
            });
            const shG = ctx.createLinearGradient(0, -ry, 0, ry * 0.5);
            shG.addColorStop(0, 'rgba(255,255,255,0.42)');
            shG.addColorStop(1, 'rgba(15,23,42,0.25)');
            ctx.fillStyle = shG;
            ctx.fillRect(-rx, -ry - 4, rx * 2, ry * 2 + 14);
            ctx.restore();
            ctx.restore();
        };

        const drawAuthentic3DFallPenguin = (px, footY, targetH, tilt, sqX, sqY) => {
            if (!ready.fallPg) {
                return;
            }
            const st = animRef.current;
            const pw = targetH * (imgs.fallPg.width / imgs.fallPg.height);
            const ph = targetH;
            ctx.save();
            ctx.translate(px, footY - ph * 0.5);
            ctx.rotate(tilt);
            ctx.scale(sqX, sqY);
            ctx.drawImage(imgs.fallPg, -pw * 0.5, -ph * 0.5, pw, ph);
            const pulse = 0.55 + 0.45 * Math.sin(st.t * 28);
            ctx.strokeStyle = `rgba(255,255,255,${0.55 * pulse})`;
            ctx.lineWidth = 2.0;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(-pw * 0.42, -ph * 0.04, pw * 0.14, Math.PI * 0.85, Math.PI * 1.45);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(pw * 0.4, -ph * 0.1, pw * 0.14, -Math.PI * 0.45, Math.PI * 0.15);
            ctx.stroke();
            const swP = (st.t * 2.6) % 1;
            [
                [-0.36, -0.34, -1],
                [0.34, -0.36, 1],
            ].forEach(([ox, oy, dir]) => {
                const dx = ox * pw + dir * swP * 12;
                const dy = oy * ph - swP * 10;
                ctx.save();
                ctx.globalAlpha = (1 - swP) * 0.85;
                ctx.fillStyle = '#bae6fd';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 0.9;
                ctx.beginPath();
                ctx.ellipse(dx, dy, 2.4, 3.8, dir * 0.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            });
            ctx.restore();
        };

        const drawAuthentic3DChutePenguin = (px, footY, targetH, tilt, sqX, sqY, squeezeEyes, blinkAmt) => {
            if (!ready.chutePg) {
                return;
            }
            const pw = targetH * (imgs.chutePg.width / imgs.chutePg.height);
            const ph = targetH;
            ctx.save();
            ctx.translate(px, footY - ph * 0.52);
            ctx.rotate(tilt);
            ctx.scale(sqX, sqY);
            const x0 = -pw * 0.5;
            const y0 = -ph * 0.48;
            ctx.drawImage(imgs.chutePg, x0, y0, pw, ph);

            const lx = x0 + pw * 0.405;
            const ly = y0 + ph * 0.312;
            const rx = x0 + pw * 0.695;
            const ry = y0 + ph * 0.285;
            const erx = pw * 0.074;
            const ery = ph * 0.048;

            if (squeezeEyes) {
                [
                    [lx, ly, erx, ery, 1],
                    [rx, ry, erx * 0.94, ery * 0.96, -1],
                ].forEach(([ex, ey, rx_, ry_, dir]) => {
                    ctx.fillStyle = '#f5f2ed';
                    ctx.beginPath();
                    ctx.ellipse(ex, ey, rx_ * 1.18, ry_ * 1.18, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#1e293b';
                    ctx.lineWidth = Math.max(2.0, pw * 0.028);
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(ex - dir * rx_ * 0.72, ey - ry_ * 0.52);
                    ctx.lineTo(ex + dir * rx_ * 0.52, ey);
                    ctx.lineTo(ex - dir * rx_ * 0.72, ey + ry_ * 0.52);
                    ctx.stroke();
                });
            } else if (blinkAmt > 0.05) {
                [
                    [lx, ly, erx, ery],
                    [rx, ry, erx * 0.94, ery * 0.96],
                ].forEach(([ex, ey, rx_, ry_]) => {
                    ctx.fillStyle = '#f5f2ed';
                    ctx.beginPath();
                    ctx.ellipse(ex, ey - ry_ * (1 - blinkAmt), rx_ * 1.15, ry_ * 1.16 * blinkAmt, 0, 0, Math.PI * 2);
                    ctx.fill();
                });
            }
            ctx.restore();
        };

        const drawAuthentic3DSadPenguin = (px, footY, targetH, tilt, sqX, sqY, blinkAmt, tearP) => {
            if (!ready.sadPg) {
                return;
            }
            const pw = targetH * (imgs.sadPg.width / imgs.sadPg.height);
            const ph = targetH;
            ctx.fillStyle = 'rgba(18, 46, 22, 0.38)';
            ctx.beginPath();
            ctx.ellipse(px, footY + 1, pw * 0.38 * sqX, 7.5, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.save();
            ctx.translate(px, footY);
            ctx.rotate(tilt);
            ctx.scale(sqX, sqY);
            const x0 = -pw * 0.5;
            const y0 = -ph;
            ctx.drawImage(imgs.sadPg, x0, y0, pw, ph);

            const lx = x0 + pw * 0.405;
            const ly = y0 + ph * 0.312;
            const rx = x0 + pw * 0.715;
            const ry = y0 + ph * 0.288;
            const erx = pw * 0.072;
            const ery = ph * 0.048;

            if (blinkAmt > 0.05) {
                [
                    [lx, ly, erx, ery],
                    [rx, ry, erx * 0.94, ery * 0.96],
                ].forEach(([ex, ey, rx_, ry_]) => {
                    ctx.fillStyle = '#f5f2ed';
                    ctx.beginPath();
                    ctx.ellipse(ex, ey - ry_ * (1 - blinkAmt), rx_ * 1.15, ry_ * 1.16 * blinkAmt, 0, 0, Math.PI * 2);
                    ctx.fill();
                    if (blinkAmt > 0.72) {
                        ctx.strokeStyle = '#1e293b';
                        ctx.lineWidth = Math.max(1.8, pw * 0.025);
                        ctx.lineCap = 'round';
                        ctx.beginPath();
                        ctx.arc(ex, ey + ry_ * 0.1, rx_ * 0.72, 0.14 * Math.PI, 0.86 * Math.PI);
                        ctx.stroke();
                    }
                });
            }

            if (tearP >= 0 && tearP < 1) {
                const grow = Math.min(1, tearP / 0.32);
                const fall = Math.max(0, (tearP - 0.32) / 0.68);
                const alpha = fall > 0.75 ? Math.max(0, 1 - (fall - 0.75) / 0.25) : 0.95;
                const tx = x0 + pw * 0.345 - fall * 2.5;
                const ty = y0 + ph * 0.352 + fall * (ph * 0.095);
                const tr = (2.6 + 1.4 * grow) * (ph / 130);
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.fillStyle = '#bae6fd';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.0;
                ctx.beginPath();
                ctx.moveTo(tx, ty - tr * 1.35);
                ctx.quadraticCurveTo(tx + tr, ty + tr * 0.2, tx, ty + tr);
                ctx.quadraticCurveTo(tx - tr, ty + tr * 0.2, tx, ty - tr * 1.35);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            }
            ctx.restore();
        };

        let lastTs = performance.now();
        const loop = (now) => {
            const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
            lastTs = now;
            const dt = pausedRef.current ? 0 : rawDt;
            const st = animRef.current;
            st.t += dt;

            if (st.phaseTimer > 0) {
                st.phaseTimer -= dt;
                if (st.phaseTimer <= 0 && st.phase === 'SPUTTER') {
                    st.phase = 'IDLE';
                }
            }
            if (st.flashAlpha > 0) {
                st.flashAlpha = Math.max(0, st.flashAlpha - dt * 0.85);
            }

            st.blinkT -= dt;
            if (st.blinkT <= 0) {
                const el = -st.blinkT;
                if (el < 0.22) {
                    st.blink = Math.sin((el / 0.22) * Math.PI);
                } else {
                    st.blink = 0;
                    st.blinkT = 2.2 + Math.random() * 1.8;
                }
            } else {
                st.blink = 0;
            }

            st.alt += (st.altTarget - st.alt) * (1 - Math.exp(-3.4 * dt));
            const fClimb = Math.min(1, st.alt / 100);
            const rkSize = w < 460 ? 116 : Math.min(208, Math.max(150, w * 0.20));

            if (st.phase === 'FAILING') {
                st.seqT += dt;
                const s = st.seqT;
                const sadPgH = w < 460 ? 112 : Math.min(176, h * 0.34);
                let meadowFade = 0;
                if (s > 2.25) {
                    meadowFade = easeInOutQuad((s - 2.25) / 1.45);
                }

                if (ready.spaceBg && meadowFade < 0.99) {
                    drawCoverImage(imgs.spaceBg, 0.68, 0.25 + meadowFade * 0.55, 1.06, 1.0);
                }
                if (ready.meadowBg && meadowFade > 0.01) {
                    drawCoverImage(imgs.meadowBg, 0.5, 0.62, 1.04 - meadowFade * 0.03, meadowFade);
                }

                // Distant crashed empty rocket smoothly tucked into shaded meadow grass
                if (meadowFade > 0.65 && ready.emptyRk) {
                    const rAlpha = (meadowFade - 0.65) / 0.35;
                    const crX = w * 0.2;
                    const crY = h * 0.62;
                    ctx.save();
                    ctx.globalAlpha = rAlpha;
                    ctx.save();
                    ctx.translate(crX, crY);
                    ctx.rotate(2.35);
                    const crSz = Math.min(84, w * 0.1);
                    ctx.drawImage(imgs.emptyRk, -crSz * 0.5, -crSz * 0.5, crSz, crSz);
                    ctx.restore();
                    if (Math.sin(st.t * 9) > 0.88) {
                        drawLightningArc(crX - 8, crY - 10, crX + 8, crY - 22, '#38bdf8');
                    }
                    const shG = ctx.createRadialGradient(crX - 2, crY + 22, 4, crX - 2, crY + 22, 26);
                    shG.addColorStop(0, 'rgba(20, 44, 18, 0.50)');
                    shG.addColorStop(1, 'rgba(20, 44, 18, 0)');
                    ctx.fillStyle = shG;
                    ctx.beginPath();
                    ctx.ellipse(crX - 2, crY + 22, 26, 9, 0, 0, Math.PI * 2);
                    ctx.fill();
                    const mG = ctx.createRadialGradient(crX - 4, crY + 10, 3, crX - 2, crY + 16, 22);
                    mG.addColorStop(0, 'rgba(138, 168, 76, 0.92)');
                    mG.addColorStop(0.55, 'rgba(79, 114, 52, 0.88)');
                    mG.addColorStop(1, 'rgba(42, 68, 34, 0)');
                    ctx.fillStyle = mG;
                    ctx.beginPath();
                    ctx.ellipse(crX - 2, crY + 16, 24, 12, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(166, 194, 92, 0.85)';
                    ctx.lineWidth = 1.6;
                    ctx.lineCap = 'round';
                    [
                        [-14, 18, -18, 8],
                        [-8, 17, -10, 7],
                        [-1, 16, 0, 6],
                        [6, 17, 9, 8],
                        [12, 18, 16, 10],
                    ].forEach(([x1, y1, x2, y2]) => {
                        ctx.beginPath();
                        ctx.moveTo(crX + x1, crY + y1);
                        ctx.quadraticCurveTo(crX + (x1 + x2) * 0.5, crY + y2 + 4, crX + x2, crY + y2);
                        ctx.stroke();
                    });
                    ctx.restore();

                    if (dt > 0 && Math.random() < 0.13) {
                        st.farSmoke.push({
                            x: crX - 10,
                            y: crY - 18,
                            vx: -0.2 + Math.random() * 0.4,
                            vy: -0.65 - Math.random() * 0.4,
                            r: 4.5,
                            life: 1.5,
                        });
                    }
                    for (let i = st.farSmoke.length - 1; i >= 0; i--) {
                        const fs = st.farSmoke[i];
                        if (dt > 0) {
                            fs.x += fs.vx + Math.sin(st.t * 3 + i) * 0.2;
                            fs.y += fs.vy;
                            fs.r += 0.08;
                            fs.life -= 0.016;
                        }
                        if (fs.life <= 0) {
                            st.farSmoke.splice(i, 1);
                            continue;
                        }
                        ctx.save();
                        ctx.globalAlpha = Math.min(0.45, fs.life * 0.35) * rAlpha;
                        ctx.fillStyle = '#e2e8f0';
                        ctx.beginPath();
                        ctx.arc(fs.x, fs.y, fs.r, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    }
                }

                if (s >= 1.5 && s < 2.28) {
                    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
                    ctx.lineWidth = 1.8;
                    ctx.lineCap = 'round';
                    for (let i = 0; i < 8; i++) {
                        const lx = w * (0.14 + i * 0.11);
                        const ly = (1 - ((st.t * 2.2 + i * 0.19) % 1)) * (h + 40) - 20;
                        ctx.beginPath();
                        ctx.moveTo(lx, ly);
                        ctx.lineTo(lx, ly + 28);
                        ctx.stroke();
                    }
                }
                if (s > 1.65 && s < 3.65) {
                    const cSpd = s < 2.25 ? 0.95 : 0.42;
                    const cAlpha =
                        s < 2.0
                            ? ((s - 1.65) / 0.35) * 0.58
                            : s > 3.15
                              ? Math.max(0, ((3.65 - s) / 0.5) * 0.58)
                              : 0.58;
                    st.passClouds.forEach((cl) => {
                        cl.y = (cl.y - cSpd * dt + 1.2) % 1.2;
                        const cx = cl.x * w;
                        const cy = (cl.y - 0.1) * h;
                        const cs = cl.s;
                        ctx.save();
                        ctx.globalAlpha = cAlpha;
                        ctx.fillStyle = '#fff';
                        ctx.beginPath();
                        ctx.arc(cx, cy, cs, 0, Math.PI * 2);
                        ctx.arc(cx - cs * 0.8, cy + 4, cs * 0.72, 0, Math.PI * 2);
                        ctx.arc(cx + cs * 0.8, cy + 4, cs * 0.75, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    });
                }

                const groundFootY = h * 0.82;
                if (s < 1.45) {
                    const p = s / 1.45;
                    const shake = 4.5 + p * 8.0;
                    const rx = w * 0.5 + Math.sin(st.t * 56) * shake;
                    const ry = h * 0.46 + Math.cos(st.t * 48) * shake * 0.7;
                    const rTilt = Math.sin(st.t * 22) * (0.1 + p * 0.14);
                    if (dt > 0 && Math.random() < 0.55) {
                        st.smoke.push({
                            x: rx - 46,
                            y: ry + 24,
                            vx: -2.2 - Math.random() * 1.8,
                            vy: 1 + Math.random() * 1.6,
                            r: 8 + Math.random() * 9,
                            c: Math.random() < 0.45 ? '#64748b' : '#cbd5e1',
                            life: 0.95,
                        });
                    }
                    if (s > 0.25 && !st.fired.d1) {
                        st.fired.d1 = true;
                        spawnMalfunctionSparks(rx, ry, 9);
                        spawnDebris(rx + 18, ry + 14, 'gear');
                    }
                    if (s > 0.65 && !st.fired.d2) {
                        st.fired.d2 = true;
                        spawnMalfunctionSparks(rx - 14, ry + 8, 9);
                        spawnDebris(rx - 12, ry + 22, 'spring');
                    }
                    if (s > 1.05 && !st.fired.d3) {
                        st.fired.d3 = true;
                        spawnMalfunctionSparks(rx + 10, ry - 4, 10);
                        spawnDebris(rx + 4, ry + 24, 'bolt');
                    }
                    ctx.save();
                    ctx.translate(rx, ry);
                    ctx.rotate(rTilt);
                    const wf = 0.5 + 0.5 * Math.sin(st.t * 28);
                    const wg = ctx.createRadialGradient(0, 0, 14, 0, 0, rkSize * 0.66);
                    wg.addColorStop(0, `rgba(244,63,94,${0.42 * wf})`);
                    wg.addColorStop(1, 'rgba(244,63,94,0)');
                    ctx.fillStyle = wg;
                    ctx.beginPath();
                    ctx.arc(0, 0, rkSize * 0.66, 0, Math.PI * 2);
                    ctx.fill();
                    if (ready.rocket) {
                        ctx.drawImage(imgs.rocket, -rkSize * 0.5, -rkSize * 0.5, rkSize, rkSize);
                        const lx = (0.496 - 0.5) * rkSize;
                        const ly = (0.258 - 0.5) * rkSize;
                        const rx2 = (0.628 - 0.5) * rkSize;
                        const ry2 = (0.232 - 0.5) * rkSize;
                        const erx = 0.033 * rkSize;
                        const ery = 0.035 * rkSize;
                        [
                            [lx, ly, erx],
                            [rx2, ry2, erx * 0.94],
                        ].forEach(([ex, ey, r]) => {
                            ctx.fillStyle = '#f3f1ee';
                            ctx.beginPath();
                            ctx.ellipse(ex, ey, r * 1.16, ery * 1.16, 0, 0, Math.PI * 2);
                            ctx.fill();
                            ctx.fillStyle = '#fff';
                            ctx.strokeStyle = '#1e293b';
                            ctx.lineWidth = 1.6;
                            ctx.beginPath();
                            ctx.arc(ex, ey, r * 1.06, 0, Math.PI * 2);
                            ctx.fill();
                            ctx.stroke();
                            ctx.fillStyle = '#0f172a';
                            ctx.beginPath();
                            ctx.arc(ex, ey, r * 0.34, 0, Math.PI * 2);
                            ctx.fill();
                        });
                        if (Math.sin(st.t * 34) > -0.1) {
                            drawLightningArc(-14, 16, 26, 4, '#38bdf8');
                            if (p > 0.45) {
                                drawLightningArc(-28, 22, 6, 30, '#fde047');
                            }
                        }
                    }
                    ctx.restore();
                } else {
                    if (!st.fired.eject) {
                        st.fired.eject = true;
                        playSpaceSfx('eject');
                        spawnPoof(w * 0.5, h * 0.44, 20);
                        spawnMalfunctionSparks(w * 0.48, h * 0.48, 12);
                        spawnDebris(w * 0.46, h * 0.46, 'gear');
                        setCutsceneNote('POOF! Penguin terlempar dari roket — parasut 3D segera mengembang!');
                    }
                    const es = s - 1.45;
                    if (es < 1.35 && ready.emptyRk) {
                        const ep = es / 1.35;
                        const erx = w * 0.5 - ep * w * 0.46;
                        const ery = h * 0.48 + ep * ep * h * 0.62;
                        if (dt > 0 && Math.random() < 0.65) {
                            st.smoke.push({
                                x: erx,
                                y: ery,
                                vx: (Math.random() - 0.5) * 1.2,
                                vy: -0.8 - Math.random() * 0.8,
                                r: 7 + Math.random() * 7,
                                c: '#cbd5e1',
                                life: 0.78,
                            });
                        }
                        ctx.save();
                        ctx.translate(erx, ery);
                        ctx.rotate(-0.15 - ep * 2.4);
                        ctx.scale(1 - ep * 0.45, 1 - ep * 0.45);
                        ctx.drawImage(imgs.emptyRk, -rkSize * 0.5, -rkSize * 0.5, rkSize, rkSize);
                        ctx.restore();
                    }

                    if (s < 2.25) {
                        const fp = (s - 1.45) / 0.8;
                        const curH = sadPgH * (0.86 + 0.06 * fp);
                        const pgX = w * (0.5 + 0.03 * fp);
                        const pgFootY = h * 0.56 - Math.sin(fp * Math.PI) * 28 + fp * fp * 30;
                        const flail = Math.sin(st.t * 17) * 0.21;
                        const sqX = 1 + Math.sin(st.t * 24) * 0.055;
                        const sqY = 1 - Math.sin(st.t * 24) * 0.055;
                        drawAuthentic3DFallPenguin(pgX, pgFootY, curH, flail, sqX, sqY);
                    } else if (s < 3.85) {
                        if (!st.fired.chute) {
                            st.fired.chute = true;
                            playSpaceSfx('chute');
                            setCutsceneNote(
                                'POP! Parasut 3D mengembang — Penguin turun perlahan menuju padang rumput...'
                            );
                        }
                        const cp = (s - 2.25) / 1.6;
                        const curH = sadPgH * (0.92 + 0.08 * easeOutCubic(cp));
                        const sway = Math.sin(cp * Math.PI * 3) * 0.19 * (1 - cp * 0.62);
                        const pgX = w * 0.53 + Math.sin(cp * Math.PI * 3) * 24 * (1 - cp * 0.62);
                        const startFootY = h * 0.64;
                        const yankLift = Math.sin(Math.min(1, cp * 4.5) * Math.PI) * 16;
                        const pgFootY = startFootY + (groundFootY - startFootY) * easeInOutQuad(cp) - yankLift;
                        const yankStretch = cp < 0.22 ? Math.sin((cp / 0.22) * Math.PI) * 0.1 : 0;
                        drawActiveParachute(pgX, pgFootY, curH, Math.min(1, cp * 3.8), sway);
                        drawAuthentic3DChutePenguin(
                            pgX,
                            pgFootY,
                            curH,
                            sway * 0.9,
                            1 - yankStretch * 0.6,
                            1 + yankStretch,
                            cp < 0.18,
                            st.blink
                        );
                    } else if (s < 4.65) {
                        if (!st.fired.land) {
                            st.fired.land = true;
                            playSpaceSfx('thump');
                            spawnGrassDust(w * 0.53, groundFootY);
                            setCutsceneNote('Penguin mendarat selamat di padang rumput & parasut mengempis...');
                        }
                        const lp = (s - 3.85) / 0.8;
                        const bounce = Math.exp(-5.8 * lp) * Math.sin(lp * Math.PI * 2.4);
                        const sqX = 1 + Math.max(0, bounce) * 0.12;
                        const sqY = 1 - Math.max(0, bounce) * 0.11;
                        drawDeflatingParachute(w * 0.53, groundFootY, lp);
                        drawAuthentic3DSadPenguin(
                            w * 0.53,
                            groundFootY,
                            sadPgH,
                            bounce * 0.05,
                            sqX,
                            sqY,
                            lp < 0.28 ? 1.0 : st.blink,
                            -1
                        );
                    } else {
                        if (!st.fired.sad) {
                            st.fired.sad = true;
                            playSpaceSfx('sadSigh');
                            const pct = Math.round((correctRef.current / totalQ) * 100);
                            setOutcomeBanner({ kind: 'FAIL', stars: pct >= 25 ? 1 : 0 });
                            setCutsceneNote('Istirahat sebentar — klik "Coba Lagi!" untuk meluncur ke misi baru!');
                        }
                        const stSad = s - 4.65;
                        const cyc = stSad % 4.8;
                        const cycIdx = Math.floor(stSad / 4.8);
                        const pgX = w * 0.53;
                        let sighBreath = Math.sin(stSad * 2.1) * 0.02;
                        let sadTilt = Math.sin(stSad * 1.4) * 0.032;
                        if (cyc > 1.4 && cyc < 2.8) {
                            const sp = (cyc - 1.4) / 1.4;
                            const inh =
                                sp < 0.35
                                    ? Math.sin((sp / 0.35) * Math.PI * 0.5)
                                    : Math.cos(((sp - 0.35) / 0.65) * Math.PI * 0.5);
                            sighBreath = inh * 0.044 - (sp > 0.35 ? 0.024 : 0);
                            sadTilt = sp < 0.35 ? 0.03 : -0.055;
                            if (sp > 0.44 && !st.fired['sg' + cycIdx]) {
                                st.fired['sg' + cycIdx] = true;
                                spawnSighPuff(pgX + sadPgH * 0.08, groundFootY - sadPgH * 0.64);
                            }
                        }
                        const sqY = 0.99 + sighBreath;
                        const sqX = 1.01 - sighBreath * 0.8;
                        const tearP = cyc > 2.4 ? Math.min(0.99, (cyc - 2.4) / 2.2) : -1;
                        drawDeflatingParachute(pgX, groundFootY, 1.0);
                        drawAuthentic3DSadPenguin(pgX, groundFootY, sadPgH, sadTilt, sqX, sqY, st.blink, tearP);
                    }
                }

                if (meadowFade > 0.4) {
                    st.fireflies.forEach((ff) => {
                        const fx = ff.x * w + Math.sin(st.t * 1.4 + ff.ph) * 15;
                        const fy = ff.y * h + Math.cos(st.t * 1.8 + ff.ph) * 10;
                        const ga = (0.3 + 0.6 * Math.sin(st.t * 3.6 + ff.ph)) * meadowFade;
                        if (ga > 0.05) {
                            const fg = ctx.createRadialGradient(fx, fy, 0.5, fx, fy, ff.r * 5);
                            fg.addColorStop(0, `rgba(254,240,138,${ga})`);
                            fg.addColorStop(1, 'rgba(254,240,138,0)');
                            ctx.fillStyle = fg;
                            ctx.beginPath();
                            ctx.arc(fx, fy, ff.r * 5, 0, Math.PI * 2);
                            ctx.fill();
                        }
                    });
                }
            } else {
                const rc = getRocketCenter();
                const rcx = rc.x;
                const rcy = rc.y;
                let moonFade = 0;
                let meadowRelaunchFade = 0;
                let starWarp = st.phase === 'BOOST' ? 1.5 : 0.06;
                let rx = rcx;
                let ry = rcy;
                let rTilt = 0;
                let squashX = 1;
                let squashY = 1;
                let exhaustPower = 0.55;
                let strutsDeploy = 0;
                let canopyScan = 0;
                let victoryCrown = 0;
                let flagDrop = 0;
                let flagUnfurl = 0;
                let countdownTxt = '';
                let countdownProg = 0;
                let eyeMood = 'NORMAL';

                const moonGroundY = h * 0.77;
                const landY = moonGroundY - rkSize * 0.3;

                if (st.phase === 'LANDING') {
                    st.seqT += dt;
                    const s = st.seqT;
                    const landX = w * 0.48;
                    if (s < 1.25) {
                        const p = easeOutCubic(s / 1.25);
                        moonFade = p;
                        strutsDeploy = Math.max(0, Math.min(1, (s - 0.45) / 0.6));
                        rx = w * (0.34 + 0.14 * p);
                        ry = h * 0.22 + (landY - h * 0.22) * p;
                        rTilt = 0.06 - 0.28 * p;
                        exhaustPower = 0.95 - 0.35 * p;
                        starWarp = 0.4 * (1 - p);
                        if (dt > 0 && s > 0.6 && Math.random() < 0.45) {
                            spawnDustRing(rx - 26, moonGroundY, 2, '#fef9c3');
                        }
                    } else if (s < 1.95) {
                        if (!st.fired.touch) {
                            st.fired.touch = true;
                            playSpaceSfx('touchdown');
                            spawnDustRing(landX, moonGroundY, 24, '#fef08a');
                            st.shockwaves.push({ x: landX, y: moonGroundY, r: 16, maxR: 118, life: 0.6, col: '#fef08a' });
                            setCutsceneNote('Sentuhan empuk di permukaan Bulan!');
                        }
                        const lp = (s - 1.25) / 0.7;
                        const dampV = Math.exp(-5.5 * lp) * Math.sin(lp * Math.PI * 3.2);
                        moonFade = 1;
                        strutsDeploy = 1;
                        eyeMood = 'HAPPY';
                        rx = landX;
                        ry = landY + dampV * 7;
                        rTilt = -0.22 + dampV * 0.04;
                        squashX = 1 + Math.max(0, dampV) * 0.09;
                        squashY = 1 - Math.max(0, dampV) * 0.08;
                        exhaustPower = Math.max(0, 0.35 * (1 - lp * 2.2));
                    } else if (s < 2.95) {
                        if (!st.fired.flag) {
                            st.fired.flag = true;
                            playSpaceSfx('flag');
                            spawnDustRing(w * 0.66, moonGroundY + 4, 18, '#fde047');
                            st.shockwaves.push({
                                x: w * 0.66,
                                y: moonGroundY + 4,
                                r: 8,
                                maxR: 64,
                                life: 0.55,
                                col: '#fb923c',
                            });
                            setCutsceneNote('Bendera emas LinguaPlay menancap & berkibar!');
                        }
                        const fp = (s - 1.95) / 1.0;
                        moonFade = 1;
                        strutsDeploy = 1;
                        eyeMood = 'HAPPY';
                        victoryCrown = Math.min(1, fp * 1.4);
                        rx = landX;
                        ry = landY - Math.abs(Math.sin(fp * Math.PI * 2)) * 7;
                        rTilt = -0.22 + Math.sin(fp * Math.PI * 2) * 0.035;
                        exhaustPower = 0;
                        flagDrop = Math.min(1, (s - 1.95) / 0.42);
                        flagUnfurl = Math.max(0, Math.min(1, (s - 2.2) / 0.52));
                    } else {
                        if (!st.fired.celeb) {
                            st.fired.celeb = true;
                            st.flashAlpha = 0.25;
                            playPenguinVoice('celebrate');
                            spawnConfetti(54);
                            spawnFirework(w * 0.24, h * 0.36);
                            spawnFirework(w * 0.79, h * 0.34);
                            const pct = Math.round((correctRef.current / totalQ) * 100);
                            setOutcomeBanner({ kind: 'WIN', stars: pct >= 90 ? 3 : 2 });
                            setCutsceneNote('Hebat! Kamu dan Penguin berhasil mendarat di Bulan — klik "Terbang Lagi!"');
                        }
                        moonFade = 1;
                        strutsDeploy = 1;
                        eyeMood = 'HAPPY';
                        victoryCrown = 1;
                        rx = landX;
                        ry = landY - Math.abs(Math.sin(st.t * 3)) * 5;
                        rTilt = -0.22 + Math.sin(st.t * 3) * 0.03;
                        exhaustPower = 0;
                        flagDrop = 1;
                        flagUnfurl = 1;
                        if (dt > 0 && Math.random() < 0.034) {
                            spawnFirework(w * (0.16 + Math.random() * 0.68), h * (0.28 + Math.random() * 0.2));
                        }
                        if (dt > 0 && Math.random() < 0.14) {
                            spawnConfetti(2);
                        }
                    }
                } else if (st.phase === 'RELAUNCH') {
                    st.seqT += dt;
                    const s = st.seqT;
                    const landX = w * 0.48;
                    const fromMeadow = st.relaunchFrom === 'MEADOW';
                    if (s < 0.7) {
                        const p = Math.min(1, s / 0.7);
                        if (fromMeadow) {
                            meadowRelaunchFade = 1;
                        } else {
                            moonFade = 1;
                        }
                        strutsDeploy = fromMeadow ? 0 : Math.max(0, 1 - p * 1.15);
                        canopyScan = p;
                        flagDrop = fromMeadow ? 0 : 1;
                        flagUnfurl = fromMeadow ? 0 : 1;
                        eyeMood = 'HAPPY';
                        rx = landX;
                        ry = landY - p * 4;
                        rTilt = -0.22 + p * 0.1;
                        exhaustPower = p * 0.35;
                    } else if (s < 2.2) {
                        const cs = s - 0.7;
                        const step = Math.min(2, Math.floor(cs / 0.5));
                        countdownTxt = String(3 - step);
                        countdownProg = (cs % 0.5) / 0.5;
                        if (!st.fired['cd' + step]) {
                            st.fired['cd' + step] = true;
                            playSpaceSfx('beep');
                            setCutsceneNote(`Hitung mundur ${3 - step}... Mesin turbo menyala penuh!`);
                        }
                        if (fromMeadow) {
                            meadowRelaunchFade = 1;
                        } else {
                            moonFade = 1;
                        }
                        strutsDeploy = 0;
                        flagDrop = fromMeadow ? 0 : 1;
                        flagUnfurl = fromMeadow ? 0 : 1;
                        eyeMood = 'HAPPY';
                        const rb = 1.6 + cs * 3.0;
                        rx = landX + Math.sin(st.t * 58) * rb;
                        ry = landY - 4 + Math.cos(st.t * 52) * rb * 0.65;
                        rTilt = -0.12 + (cs / 1.5) * 0.08;
                        exhaustPower = 0.48 + (cs / 1.5) * 0.88;
                        if (dt > 0 && Math.random() < 0.55) {
                            spawnDustRing(rx - 30, moonGroundY, 2, fromMeadow ? '#bbf7d0' : '#fde047');
                        }
                    } else if (s < 3.25) {
                        const bp = (s - 2.2) / 1.05;
                        if (!st.fired.blast) {
                            st.fired.blast = true;
                            st.flashAlpha = 0.25;
                            playSpaceSfx('blastoff');
                            spawnDustRing(landX - 10, moonGroundY, 26, fromMeadow ? '#bbf7d0' : '#fef08a');
                            st.shockwaves.push({ x: landX, y: h * 0.58, r: 20, maxR: 155, life: 0.65, col: '#fef08a' });
                            st.shockwaves.push({ x: landX, y: h * 0.58, r: 12, maxR: 112, life: 0.55, col: '#38bdf8' });
                            setCutsceneNote('MELUNCUR!! Turbo aktif — 4 Planet Kosakata segera mengorbit!');
                        }
                        countdownTxt = bp < 0.5 ? 'MELUNCUR!' : '';
                        countdownProg = Math.min(1, bp / 0.5);
                        const fadeOut = Math.max(0, 1 - easeOutCubic(bp * 1.18));
                        if (fromMeadow) {
                            meadowRelaunchFade = fadeOut;
                        } else {
                            moonFade = fadeOut;
                        }
                        flagDrop = !fromMeadow && moonFade > 0.08 ? 1 : 0;
                        flagUnfurl = fromMeadow ? 0 : 1;
                        eyeMood = 'HAPPY';
                        exhaustPower = 1.48;
                        starWarp = 1.95;
                        const arc = Math.sin(bp * Math.PI);
                        rx = landX + (w * 0.52 - landX) * easeOutCubic(bp) + arc * 36;
                        ry = landY + (h * 0.6 - landY) * easeOutCubic(bp) - arc * 52;
                        rTilt = -0.04;
                    } else {
                        finishRelaunchToMission();
                    }
                } else {
                    const isB = st.phase === 'BOOST';
                    const isS = st.phase === 'SPUTTER';
                    const sg = isB ? 14 : 0;
                    rx = rcx + (isS ? Math.sin(st.t * 32) * 7 : sg * 0.65);
                    ry = rcy + Math.sin(st.t * 3.5) * 5 - sg * 0.55;
                    rTilt = isS ? Math.sin(st.t * 17) * 0.16 : Math.sin(st.t * 2) * 0.045 - (isB ? 0.06 : 0);
                    exhaustPower = isS ? 0 : isB ? 1.25 : 0.52;
                    eyeMood = isB ? 'HAPPY' : isS ? 'SPUTTER' : 'NORMAL';
                }

                const surfaceFade = Math.max(moonFade, meadowRelaunchFade);
                if (ready.spaceBg && surfaceFade < 0.99) {
                    const bgC = Math.max(fClimb, moonFade);
                    drawCoverImage(imgs.spaceBg, 0.64 + bgC * 0.1, 0.86 - bgC * 0.68, 1.05 + bgC * 0.14, 1.0);
                }
                if (ready.moonBg && moonFade > 0.01) {
                    drawCoverImage(imgs.moonBg, 0.5, 0.72, 1.02, moonFade);
                }
                if (ready.meadowBg && meadowRelaunchFade > 0.01) {
                    drawCoverImage(imgs.meadowBg, 0.5, 0.62, 1.01, meadowRelaunchFade);
                }

                st.stars.forEach((s) => {
                    s.x = (s.x - starWarp * 0.68 * dt + 1) % 1;
                    s.y = (s.y + starWarp * 0.5 * dt) % 1;
                    const tw = 0.42 + Math.sin(st.t * 4.4 + s.tw) * 0.48;
                    if (s.diamond) {
                        drawDiamondStar(s.x * w, s.y * h, s.r * 1.45, `rgba(254,249,195,${0.86 * tw})`);
                    } else {
                        ctx.fillStyle = `rgba(255,255,255,${0.74 * tw})`;
                        ctx.beginPath();
                        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
                        ctx.fill();
                    }
                });
                if (starWarp > 0.8) {
                    ctx.strokeStyle = 'rgba(254,249,195,0.52)';
                    ctx.lineWidth = 2.2;
                    ctx.lineCap = 'round';
                    for (let i = 0; i < 10; i++) {
                        const ph = (st.t * 2 + i * 0.12) % 1;
                        const sx = w * (0.22 + ((i * 0.18) % 0.68)) - ph * 190;
                        const sy = h * (0.08 + ((i * 0.18) % 0.55)) + ph * 128;
                        ctx.beginPath();
                        ctx.moveTo(sx, sy);
                        ctx.lineTo(sx - 36, sy + 24);
                        ctx.stroke();
                    }
                }

                if (flagDrop > 0 && moonFade > 0.05) {
                    drawGoldenFlag(w * 0.66, moonGroundY + 4, flagDrop, flagUnfurl);
                }

                if (st.beam && st.beam.life > 0) {
                    st.beam.life -= dt;
                    const prog = 1 - Math.max(0, st.beam.life / st.beam.maxLife);
                    const alpha = Math.max(0, st.beam.life / st.beam.maxLife);
                    const tx = rcx;
                    const ty = rcy;
                    ctx.save();
                    ctx.globalAlpha = alpha;
                    const bg = ctx.createLinearGradient(st.beam.sx, st.beam.sy, tx, ty);
                    bg.addColorStop(0, '#fde047');
                    bg.addColorStop(0.5, '#f472b6');
                    bg.addColorStop(1, '#38bdf8');
                    ctx.strokeStyle = bg;
                    ctx.lineWidth = 7.5 * alpha;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(st.beam.sx, st.beam.sy);
                    ctx.quadraticCurveTo(st.beam.cx, st.beam.cy, tx, ty);
                    ctx.stroke();
                    const u = 1 - prog;
                    drawStarShape(
                        u * u * st.beam.sx + 2 * u * prog * st.beam.cx + prog * prog * tx,
                        u * u * st.beam.sy + 2 * u * prog * st.beam.cy + prog * prog * ty,
                        13,
                        '#fef08a'
                    );
                    ctx.restore();
                }

                for (let i = st.shockwaves.length - 1; i >= 0; i--) {
                    const sw = st.shockwaves[i];
                    sw.life -= dt;
                    sw.r += (sw.maxR - sw.r) * (1 - Math.exp(-8 * dt));
                    if (sw.life <= 0) {
                        st.shockwaves.splice(i, 1);
                        continue;
                    }
                    ctx.save();
                    ctx.globalAlpha = Math.min(0.88, sw.life * 1.5);
                    ctx.strokeStyle = sw.col;
                    ctx.lineWidth = 3.2;
                    ctx.beginPath();
                    ctx.ellipse(sw.x, sw.y, sw.r, sw.r * (moonFade > 0.5 ? 0.48 : 1), 0, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.restore();
                }

                if (dt > 0 && exhaustPower > 0.15 && Math.random() < Math.min(0.95, 0.45 + exhaustPower * 0.4)) {
                    const lx = (0.178 - 0.5) * rkSize;
                    const ly = (0.728 - 0.5) * rkSize;
                    const cR = Math.cos(rTilt);
                    const sR = Math.sin(rTilt);
                    const spd = 2.1 + exhaustPower * 1.8;
                    st.exhaustSparks.push({
                        x: rx + lx * cR - ly * sR + (Math.random() - 0.5) * 12,
                        y: ry + lx * sR + ly * cR + (Math.random() - 0.5) * 12,
                        vx: -0.82 * spd + (Math.random() - 0.5) * 1.1,
                        vy: 0.55 * spd + (Math.random() - 0.5) * 1,
                        r: 1.5 + Math.random() * 2.4,
                        c: Math.random() < 0.45 ? '#fef08a' : Math.random() < 0.5 ? '#38bdf8' : '#f9a8d4',
                        life: 0.58 + Math.random() * 0.38,
                    });
                }
                for (let i = st.exhaustSparks.length - 1; i >= 0; i--) {
                    const sp = st.exhaustSparks[i];
                    if (dt > 0) {
                        sp.x += sp.vx;
                        sp.y += sp.vy - (0.68 - sp.life) * 0.85;
                        sp.life -= dt;
                    }
                    if (sp.life <= 0) {
                        st.exhaustSparks.splice(i, 1);
                        continue;
                    }
                    ctx.save();
                    ctx.globalAlpha = Math.min(1, sp.life * 1.6);
                    drawDiamondStar(sp.x, sp.y, sp.r, sp.c);
                    ctx.restore();
                }

                drawNozzleExhaust(rx, ry, rkSize, rTilt, exhaustPower);

                ctx.save();
                ctx.translate(rx, ry);
                ctx.scale(squashX, squashY);
                if (moonFade > 0.35) {
                    const shS = Math.max(0.25, 1 - Math.max(0, moonGroundY - (ry + rkSize * 0.3)) / 150);
                    ctx.fillStyle = `rgba(15,23,42,${0.3 * shS * moonFade})`;
                    ctx.beginPath();
                    ctx.ellipse(0, moonGroundY - ry + 4, 46 * shS, 9.5 * shS, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
                if (strutsDeploy > 0.02) {
                    const sp = easeOutCubic(strutsDeploy);
                    ctx.strokeStyle = '#94a3b8';
                    ctx.lineWidth = 4;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(-21, 22);
                    ctx.lineTo(-33 * sp, 22 + 28 * sp);
                    ctx.moveTo(21, 18);
                    ctx.lineTo(35 * sp, 18 + 32 * sp);
                    ctx.stroke();
                    ctx.fillStyle = '#facc15';
                    ctx.strokeStyle = '#b45309';
                    ctx.lineWidth = 1.3;
                    ctx.beginPath();
                    ctx.ellipse(-33 * sp, 22 + 29 * sp, 8.5 * sp, 3.6 * sp, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.ellipse(35 * sp, 18 + 33 * sp, 8.5 * sp, 3.6 * sp, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                }
                ctx.rotate(rTilt);
                if (ready.rocket) {
                    ctx.drawImage(imgs.rocket, -rkSize * 0.5, -rkSize * 0.5, rkSize, rkSize);
                    const lx = (0.496 - 0.5) * rkSize;
                    const ly = (0.258 - 0.5) * rkSize;
                    const rx2 = (0.628 - 0.5) * rkSize;
                    const ry2 = (0.232 - 0.5) * rkSize;
                    const erx = 0.033 * rkSize;
                    const ery = 0.035 * rkSize;
                    if (eyeMood === 'HAPPY') {
                        ctx.fillStyle = '#f3f1ee';
                        ctx.beginPath();
                        ctx.ellipse(lx, ly, erx * 1.18, ery * 1.18, 0, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.beginPath();
                        ctx.ellipse(rx2, ry2, erx * 1.12, ery * 1.15, 0, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.strokeStyle = '#1e293b';
                        ctx.lineWidth = Math.max(2, rkSize * 0.017);
                        ctx.lineCap = 'round';
                        [
                            [lx, ly, erx],
                            [rx2, ry2, erx * 0.92],
                        ].forEach(([ex, ey, r]) => {
                            ctx.beginPath();
                            ctx.arc(ex, ey + r * 0.35, r * 0.88, Math.PI * 1.12, Math.PI * 1.88);
                            ctx.stroke();
                        });
                    } else if (eyeMood === 'SPUTTER') {
                        [
                            [lx, ly, erx],
                            [rx2, ry2, erx * 0.94],
                        ].forEach(([ex, ey, r]) => {
                            ctx.fillStyle = '#f3f1ee';
                            ctx.beginPath();
                            ctx.ellipse(ex, ey, r * 1.16, ery * 1.16, 0, 0, Math.PI * 2);
                            ctx.fill();
                            ctx.fillStyle = '#fff';
                            ctx.strokeStyle = '#1e293b';
                            ctx.lineWidth = 1.6;
                            ctx.beginPath();
                            ctx.arc(ex, ey, r * 1.06, 0, Math.PI * 2);
                            ctx.fill();
                            ctx.stroke();
                            ctx.fillStyle = '#0f172a';
                            ctx.beginPath();
                            ctx.arc(ex, ey, r * 0.34, 0, Math.PI * 2);
                            ctx.fill();
                        });
                        for (let k = 0; k < 3; k++) {
                            const a = st.t * 6.5 + k * 2.09;
                            drawStarShape(Math.cos(a) * rkSize * 0.24, -rkSize * 0.44 + Math.sin(a) * 7, 5.5, '#fde047');
                        }
                    } else if (st.blink > 0.05) {
                        ctx.fillStyle = '#f3f1ee';
                        ctx.beginPath();
                        ctx.ellipse(lx, ly - ery * (1 - st.blink), erx * 1.15, ery * 1.18 * st.blink, 0, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.beginPath();
                        ctx.ellipse(rx2, ry2 - ery * (1 - st.blink), erx * 1.08, ery * 1.12 * st.blink, 0, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    if (victoryCrown > 0.05) {
                        ctx.save();
                        ctx.globalAlpha = victoryCrown;
                        for (let k = 0; k < 4; k++) {
                            const a = st.t * 2.8 + k * Math.PI * 0.5;
                            drawDiamondStar(
                                Math.cos(a) * rkSize * 0.28,
                                -rkSize * 0.41 + Math.sin(a) * 8,
                                2.7,
                                k % 2 === 0 ? '#fef08a' : '#38bdf8'
                            );
                        }
                        ctx.restore();
                    }
                    if (canopyScan > 0 && canopyScan < 1) {
                        ctx.save();
                        ctx.globalAlpha = Math.sin(canopyScan * Math.PI) * 0.85;
                        ctx.strokeStyle = '#38bdf8';
                        ctx.lineWidth = 3.2;
                        ctx.beginPath();
                        ctx.arc(rkSize * 0.01, -rkSize * 0.22, rkSize * (0.21 + canopyScan * 0.14), 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.restore();
                    }
                }
                ctx.restore();

                if (st.flashAlpha > 0) {
                    const fl = ctx.createRadialGradient(rx, ry, 14, rx, ry, w * 0.6);
                    fl.addColorStop(0, `rgba(254,249,195,${st.flashAlpha})`);
                    fl.addColorStop(1, 'rgba(254,249,195,0)');
                    ctx.fillStyle = fl;
                    ctx.fillRect(0, 0, w, h);
                }
                if (countdownTxt) {
                    const sc = 0.55 + easeOutBack(Math.min(1, countdownProg * 1.9)) * 0.65;
                    const al = countdownProg > 0.78 ? Math.max(0, 1 - (countdownProg - 0.78) / 0.22) : 1;
                    const isG = countdownTxt === 'MELUNCUR!';
                    ctx.save();
                    ctx.globalAlpha = al;
                    ctx.translate(w * 0.52, h * 0.24);
                    ctx.scale(sc, sc);
                    ctx.font = isG ? '900 36px system-ui' : '900 58px system-ui';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.lineWidth = isG ? 8 : 10;
                    ctx.strokeStyle = isG ? '#ea580c' : '#1e3a8a';
                    ctx.strokeText(countdownTxt, 0, 0);
                    const tg = ctx.createLinearGradient(0, -24, 0, 24);
                    tg.addColorStop(0, '#fffbeb');
                    tg.addColorStop(0.55, '#fde047');
                    tg.addColorStop(1, '#f97316');
                    ctx.fillStyle = tg;
                    ctx.fillText(countdownTxt, 0, 0);
                    ctx.restore();
                }
            }

            // Global Particles
            for (let i = st.smoke.length - 1; i >= 0; i--) {
                const sm = st.smoke[i];
                if (dt > 0) {
                    sm.x += sm.vx;
                    sm.y += sm.vy;
                    sm.r += 0.17;
                    sm.life -= dt;
                }
                if (sm.life <= 0) {
                    st.smoke.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(0.86, sm.life);
                ctx.fillStyle = sm.c;
                ctx.beginPath();
                ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            for (let i = st.dust.length - 1; i >= 0; i--) {
                const d = st.dust[i];
                if (dt > 0) {
                    d.x += d.vx;
                    d.y += d.vy;
                    d.vx *= 0.96;
                    d.r += 0.15;
                    d.life -= dt;
                }
                if (d.life <= 0) {
                    st.dust.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(0.85, d.life);
                ctx.fillStyle = d.c;
                ctx.beginPath();
                ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            for (let i = st.sparks.length - 1; i >= 0; i--) {
                const sp = st.sparks[i];
                if (dt > 0) {
                    sp.x += sp.vx;
                    sp.y += sp.vy;
                    sp.vy += 0.08;
                    sp.life -= dt;
                }
                if (sp.life <= 0) {
                    st.sparks.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(1, sp.life * 2);
                drawDiamondStar(sp.x, sp.y, 2.8, sp.c);
                ctx.restore();
            }
            for (let i = st.debris.length - 1; i >= 0; i--) {
                const b = st.debris[i];
                if (dt > 0) {
                    b.x += b.vx;
                    b.y += b.vy;
                    b.vy += 0.15;
                    b.rot += b.vrot;
                    b.life -= dt;
                }
                if (b.life <= 0) {
                    st.debris.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(1, b.life);
                ctx.translate(b.x, b.y);
                ctx.rotate(b.rot);
                if (b.kind === 'gear') {
                    ctx.fillStyle = '#f59e0b';
                    ctx.strokeStyle = '#92400e';
                    ctx.lineWidth = 1.1;
                    for (let t = 0; t < 6; t++) {
                        ctx.rotate(Math.PI / 3);
                        ctx.fillRect(-2, -8, 4, 3);
                    }
                    ctx.beginPath();
                    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillStyle = '#1e293b';
                    ctx.beginPath();
                    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
                    ctx.fill();
                } else if (b.kind === 'spring') {
                    ctx.strokeStyle = '#e2e8f0';
                    ctx.lineWidth = 1.8;
                    ctx.beginPath();
                    ctx.moveTo(-7, -3);
                    ctx.lineTo(-3, 4);
                    ctx.lineTo(1, -4);
                    ctx.lineTo(5, 4);
                    ctx.lineTo(8, -2);
                    ctx.stroke();
                } else {
                    ctx.fillStyle = '#cbd5e1';
                    ctx.strokeStyle = '#475569';
                    ctx.lineWidth = 1;
                    ctx.fillRect(-4.5, -2.2, 9, 4.4);
                    ctx.strokeRect(-4.5, -2.2, 9, 4.4);
                    ctx.fillRect(-2.2, -5.5, 4.4, 3.3);
                }
                ctx.restore();
            }
            for (let i = st.poof.length - 1; i >= 0; i--) {
                const pf = st.poof[i];
                if (dt > 0) {
                    pf.x += pf.vx;
                    pf.y += pf.vy;
                    pf.vx *= 0.94;
                    pf.vy *= 0.94;
                    pf.r += 0.25;
                    pf.life -= dt;
                }
                if (pf.life <= 0) {
                    st.poof.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(0.95, pf.life * 1.6);
                ctx.fillStyle = pf.c;
                ctx.beginPath();
                ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            for (let i = st.grassDust.length - 1; i >= 0; i--) {
                const gd = st.grassDust[i];
                if (dt > 0) {
                    gd.x += gd.vx;
                    gd.y += gd.vy;
                    gd.vx *= 0.95;
                    gd.life -= dt;
                }
                if (gd.life <= 0) {
                    st.grassDust.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(0.85, gd.life);
                ctx.fillStyle = gd.c;
                ctx.beginPath();
                ctx.arc(gd.x, gd.y, gd.r, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            for (let i = st.sighPuffs.length - 1; i >= 0; i--) {
                const sf = st.sighPuffs[i];
                if (dt > 0) {
                    sf.x += sf.vx;
                    sf.y += sf.vy;
                    sf.r += 0.08;
                    sf.life -= dt;
                }
                if (sf.life <= 0) {
                    st.sighPuffs.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(0.55, sf.life * 0.55);
                ctx.fillStyle = '#e0f2fe';
                ctx.beginPath();
                ctx.arc(sf.x, sf.y, sf.r, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            for (let i = st.fireworks.length - 1; i >= 0; i--) {
                const fw = st.fireworks[i];
                if (dt > 0) {
                    fw.x += fw.vx;
                    fw.y += fw.vy;
                    fw.vy += 0.03;
                    fw.vx *= 0.985;
                    fw.life -= dt;
                }
                if (fw.life <= 0) {
                    st.fireworks.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(1, fw.life * 1.3);
                drawDiamondStar(fw.x, fw.y, fw.r, fw.c);
                ctx.restore();
            }
            for (let i = st.confetti.length - 1; i >= 0; i--) {
                const cf = st.confetti[i];
                if (dt > 0) {
                    cf.x += cf.vx + Math.sin(st.t * 3 + i) * 0.3;
                    cf.y += cf.vy;
                    cf.rot += cf.vrot;
                    cf.life -= dt;
                }
                if (cf.life <= 0 || cf.y > h + 16) {
                    st.confetti.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(1, cf.life);
                ctx.translate(cf.x, cf.y);
                ctx.rotate(cf.rot);
                ctx.fillStyle = cf.c;
                ctx.fillRect(-cf.w * 0.5, -cf.h * 0.5, cf.w, cf.h);
                ctx.restore();
            }
            for (let i = st.popups.length - 1; i >= 0; i--) {
                const f = st.popups[i];
                if (dt > 0) {
                    f.y -= 0.45;
                    f.life -= dt;
                }
                if (f.life <= 0) {
                    st.popups.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(1, f.life * 1.3);
                ctx.font = '900 13px system-ui';
                const tw = ctx.measureText(f.txt).width;
                ctx.fillStyle = f.col;
                ctx.beginPath();
                ctx.roundRect(f.x - tw * 0.5 - 12, f.y - 12, tw + 24, 24, 12);
                ctx.fill();
                ctx.strokeStyle = 'rgba(255,255,255,0.9)';
                ctx.lineWidth = 1.8;
                ctx.stroke();
                ctx.fillStyle = '#fff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(f.txt, f.x, f.y);
                ctx.restore();
            }

            rafId = requestAnimationFrame(loop);
        };

        rafId = requestAnimationFrame(loop);
        return () => {
            cancelAnimationFrame(rafId);
            if (ro) {
                ro.disconnect();
            }
            window.removeEventListener('resize', resize);
        };
    }, [finishRelaunchToMission, getRocketCenter, totalQ]);

    const inCutscene = phase === 'LANDING' || phase === 'FAILING' || phase === 'RELAUNCH';
    const zoneMeta = useMemo(() => {
        if (phase === 'FAILING') {
            return { icon: ASSETS.iconEarth, label: 'Roket Bermasalah!' };
        }
        if (phase === 'RELAUNCH') {
            return { icon: ASSETS.iconSpace, label: 'Meluncur ke Misi Baru!' };
        }
        if (altTarget >= 98 || phase === 'LANDING') {
            return { icon: ASSETS.iconMoon, label: 'Mendarat di Bulan!' };
        }
        if (altTarget >= 55) {
            return { icon: ASSETS.iconSpace, label: 'Galaksi Bintang' };
        }
        if (altTarget >= 25) {
            return { icon: ASSETS.iconClouds, label: 'Menembus Awan' };
        }
        return { icon: ASSETS.iconEarth, label: 'Landasan Bumi' };
    }, [altTarget, phase]);

    const stepBadgeText =
        phase === 'LANDING' || phase === 'FAILING'
            ? `Benar ${correctCount}/${totalQ}`
            : phase === 'RELAUNCH'
              ? 'Misi Baru'
              : `Soal ${qIdx + 1}/${totalQ}`;

    const leftChoices = choices.slice(0, 2);
    const rightChoices = choices.slice(2, 4);

    const renderPlanetButton = (opt, themeIdx) => {
        const pt = PLANET_THEMES[themeIdx % PLANET_THEMES.length];
        const isRightChoice =
            currentQuestion && normalizeAnswer(opt) === normalizeAnswer(currentQuestion.english_text);
        const isPicked = pickedChoice?.opt === opt;
        const isRightSide = pt.side === 'right';
        let statusClass = '';
        if (pickedChoice) {
            if (isRightChoice) {
                statusClass = 'lp-sr-correct';
            } else if (isPicked && !pickedChoice.ok) {
                statusClass = 'lp-sr-wrong';
            }
        }

        return (
            <div
                key={`${roundKey}-${qIdx}-${opt}`}
                ref={(el) => {
                    planetRefs.current[opt] = el;
                }}
                className={`${animatePop ? 'lp-sr-enter' : ''} ${statusClass}`}
                style={animatePop ? { animationDelay: `${pt.delay}ms` } : undefined}
            >
                <div className={`${pt.anim} transition-transform duration-200 hover:-translate-y-1 hover:scale-105 active:scale-95`}>
                    <div
                        role="button"
                        tabIndex={locked ? -1 : 0}
                        aria-disabled={locked}
                        onClick={() => handlePickPlanet(opt)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handlePickPlanet(opt);
                            }
                        }}
                        className={`flex flex-col sm:flex-row items-center gap-0 sm:gap-1.5 cursor-pointer select-none ${
                            isRightSide ? '' : 'sm:flex-row-reverse'
                        } ${locked ? 'cursor-default' : ''}`}
                    >
                        <img
                            src={pt.img}
                            alt={`Planet ${pt.letter}`}
                            className="w-16 sm:w-24 lg:w-28 h-auto object-contain shrink-0 pointer-events-none"
                            style={{ filter: `drop-shadow(0 6px 16px ${pt.glow})` }}
                        />
                        <span
                            className="relative z-10 -mt-2.5 sm:mt-0 inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-white/95 px-2.5 py-1.5 shadow-[0_8px_20px_rgba(10,14,38,0.45)]"
                            style={{
                                border: `2px solid ${pt.border}`,
                                borderBottomWidth: '4px',
                                borderBottomColor: pt.lip,
                            }}
                        >
                            <span
                                className="w-5 h-5 sm:w-6 sm:h-6 rounded-full text-white text-[11px] sm:text-xs font-black grid place-items-center shrink-0"
                                style={{ backgroundColor: pt.bg }}
                            >
                                {pt.letter}
                            </span>
                            <span className="font-display font-bold text-sm sm:text-base lg:text-lg text-[#0f172a] whitespace-nowrap">
                                {opt}
                            </span>
                            {isSpeechSupported() && (
                                <button
                                    type="button"
                                    title={`Dengar pelafalan ${opt}`}
                                    aria-label={`Dengar pelafalan ${opt}`}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        playSpaceSfx('tap');
                                        setSpeakingOpt(opt);
                                        speakEnglish(opt, { force: true });
                                        setFeedback({
                                            text: `Mendengarkan pelafalan: "${opt}" ♪`,
                                            tone: 'info',
                                        });
                                        setTimeout(() => setSpeakingOpt(''), 700);
                                    }}
                                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-gradient-to-b from-[#eff6ff] to-[#dbeafe] border border-[#93c5fd] text-[#2563eb] grid place-items-center shrink-0 cursor-pointer hover:brightness-95 transition ${
                                        speakingOpt === opt ? 'scale-110 ring-2 ring-[#60a5fa]' : ''
                                    }`}
                                >
                                    <IconSpeaker className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </span>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className={isFullscreen ? 'lp-fs-full w-full' : 'w-full'}>
            {/* Shared SVG Star Gradient Definition */}
            <svg width="0" height="0" className="absolute" aria-hidden="true">
                <defs>
                    <linearGradient id="lpSrStarGrad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#fffbeb" />
                        <stop offset="45%" stopColor="#f59e0b" />
                        <stop offset="100%" stopColor="#b45309" />
                    </linearGradient>
                </defs>
            </svg>

            <div
                ref={arenaRef}
                className={`relative w-full rounded-3xl overflow-hidden border-2 border-[#a78bfa]/80 bg-[#12163b] shadow-[0_18px_46px_rgba(10,14,42,0.36)] select-none ${
                    isFullscreen ? 'min-h-[calc(100vh-106px)]' : 'min-h-[520px] sm:min-h-[570px]'
                }`}
            >
                <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />

                <div
                    className={`relative z-10 flex flex-col justify-between gap-2.5 sm:gap-3.5 p-3 sm:p-5 ${
                        isFullscreen ? 'min-h-[calc(100vh-106px)]' : 'min-h-[520px] sm:min-h-[570px]'
                    }`}
                >
                    {/* ROW 1: Floating Glass HUD */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="lp-sr-glass inline-flex items-center gap-1.5 pl-2 pr-3 py-1 rounded-full border border-white/25 text-[#fef08a] text-xs sm:text-sm font-extrabold">
                                <img src={zoneMeta.icon} alt="" className="w-4 h-4 object-contain" />
                                <span>{zoneMeta.label}</span>
                            </span>
                            <span className="lp-sr-glass px-3 py-1 rounded-full border border-white/20 text-white text-xs sm:text-sm font-bold tabular-nums">
                                {stepBadgeText}
                            </span>
                            {unit?.title && (
                                <span className="hidden md:inline-flex lp-sr-glass px-3 py-1 rounded-full border border-white/15 text-[#cbd5e1] text-xs font-bold">
                                    {unit.title}
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            {streak >= 2 && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#f97316] to-[#ef4444] border border-white/45 text-white text-xs sm:text-sm font-black tabular-nums lp-pop">
                                    <span>{streak}x</span>
                                </span>
                            )}
                            <span className="inline-flex items-center gap-1.5 pl-2 pr-3 py-1 rounded-full bg-gradient-to-b from-[#fef08a] via-[#facc15] to-[#eab308] border border-white/80 text-[#16263e] text-xs sm:text-sm font-black tabular-nums">
                                <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                        d="M12 2.2L14.9 8.1L21.4 9L16.7 13.6L17.8 20.1L12 17L6.2 20.1L7.3 13.6L2.6 9L9.1 8.1L12 2.2Z"
                                        fill="url(#lpSrStarGrad)"
                                        stroke="#ffffff"
                                        strokeWidth="1.2"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                                <span>{score}</span>
                            </span>
                            <button
                                type="button"
                                onClick={() => setPaused((p) => !p)}
                                title="Jeda permainan (Esc)"
                                className="lp-sr-glass inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-white/30 text-white text-xs sm:text-sm font-extrabold hover:brightness-110 cursor-pointer"
                            >
                                <span>{paused ? 'Lanjut' : 'Jeda'}</span>
                            </button>
                        </div>
                    </div>

                    {/* ROW 2: Opsi 1 — Top-Center Hero Question Card (Hides cleanly during Cutscenes!) */}
                    {!inCutscene && currentQuestion && (
                        <div className="w-full max-w-2xl mx-auto shrink-0">
                            <div className="lp-sr-aurora p-[2.5px] rounded-2xl shadow-[0_10px_28px_rgba(10,14,38,0.45)]">
                                <div className="rounded-[13.5px] bg-white/98 px-3.5 sm:px-5 py-2.5 sm:py-3 flex items-center gap-3 sm:gap-4">
                                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border-2 border-[#f59e0b]/90 bg-gradient-to-b from-[#fffbeb] to-[#fef3c7] p-1 shrink-0 overflow-hidden">
                                        <IllustrationPlate
                                            name={currentQuestion.illustration_key || unit?.icon_key || 'book'}
                                            className="w-full h-full"
                                        />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <span className="inline-block px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e] border border-[#fcd34d] text-[10px] font-black uppercase tracking-wide">
                                            Soal Kosakata
                                        </span>
                                        <h2 className="font-display text-lg sm:text-2xl font-bold text-[#0f172a] leading-snug mt-0.5 truncate">
                                            {currentQuestion.prompt_id}
                                        </h2>
                                        <p
                                            className={`text-xs sm:text-sm font-bold leading-snug mt-0.5 truncate ${
                                                feedback.tone === 'ok'
                                                    ? 'text-[#047857]'
                                                    : feedback.tone === 'wrong'
                                                      ? 'text-[#be123c]'
                                                      : feedback.tone === 'info'
                                                        ? 'text-[#1d4ed8]'
                                                        : 'text-[#475569]'
                                            }`}
                                        >
                                            {feedback.text}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ROW 3: 4-Track Playfield + Unobstructed Top Outcome Banner */}
                    <div
                        className={`relative flex-1 grid items-center gap-2 sm:gap-3 ${
                            inCutscene
                                ? 'grid-cols-1'
                                : 'grid-cols-[48px_1fr_92px_1fr] sm:grid-cols-[84px_1fr_196px_1fr] lg:grid-cols-[90px_1fr_240px_1fr]'
                        }`}
                    >
                        {!inCutscene && (
                            <>
                                {/* Left Telemetry Gauge */}
                                <div className="lp-sr-glass h-full max-h-[340px] flex items-center gap-1.5 sm:gap-2 px-1.5 sm:px-2 py-2.5 sm:py-3 rounded-2xl border border-white/25">
                                    <div className="relative h-full w-3 rounded-full bg-gradient-to-b from-white/25 to-[#bae6fd]/15 border border-white/35 shrink-0">
                                        <span className="absolute left-1/2 -translate-x-1/2 bottom-1/3 w-2.5 h-0.5 bg-white/55 rounded-full" />
                                        <span className="absolute left-1/2 -translate-x-1/2 bottom-2/3 w-2.5 h-0.5 bg-white/55 rounded-full" />
                                        <div
                                            className="absolute bottom-0 left-[1px] right-[1px] rounded-full bg-gradient-to-t from-[#a78bfa] via-[#38bdf8] to-[#fde047] shadow-[0_0_12px_rgba(56,189,248,0.85)] transition-all duration-700"
                                            style={{ height: `${Math.max(14, altTarget)}%` }}
                                        />
                                        <span
                                            className="absolute left-1/2 -translate-x-1/2 w-6 h-6 transition-all duration-700"
                                            style={{
                                                bottom: `${Math.min(84, Math.max(4, altTarget - 4))}%`,
                                                filter: 'drop-shadow(0 2px 6px rgba(250,204,21,0.95))',
                                            }}
                                            aria-hidden="true"
                                        >
                                            <svg viewBox="0 0 28 28" width="24" height="24">
                                                <path d="M12 22L14 27L16 22Z" fill="#facc15" />
                                                <path d="M9 15L5 20L9.5 19Z" fill="#ef4444" />
                                                <path d="M19 15L23 20L18.5 19Z" fill="#ef4444" />
                                                <path
                                                    d="M14 2C17.5 6 19 11 18.2 19.5H9.8C9 11 10.5 6 14 2Z"
                                                    fill="#f8fafc"
                                                    stroke="#1e293b"
                                                    strokeWidth="1"
                                                />
                                                <path
                                                    d="M14 2C16.2 4.6 17.5 7.2 18 9.2H10C10.5 7.2 11.8 4.6 14 2Z"
                                                    fill="#ef4444"
                                                />
                                                <circle cx="14" cy="13.2" r="2.6" fill="#38bdf8" stroke="#facc15" strokeWidth="1.2" />
                                            </svg>
                                        </span>
                                    </div>
                                    <div className="hidden sm:flex flex-col items-center justify-between h-full flex-1 py-0.5">
                                        <div className="flex flex-col items-center leading-none">
                                            <img src={ASSETS.iconMoon} alt="Bulan" className="w-6 h-6 object-contain" />
                                            <span className="text-[10px] font-extrabold text-[#fef08a] mt-0.5">Bulan</span>
                                        </div>
                                        <div className="flex flex-col items-center leading-none">
                                            <img src={ASSETS.iconSpace} alt="Galaksi" className="w-6 h-6 object-contain" />
                                            <span className="text-[10px] font-extrabold text-[#e0e7ff] mt-0.5">Galaksi</span>
                                        </div>
                                        <div className="flex flex-col items-center leading-none">
                                            <img src={ASSETS.iconClouds} alt="Awan" className="w-6 h-6 object-contain" />
                                            <span className="text-[10px] font-extrabold text-[#e0f2fe] mt-0.5">Awan</span>
                                        </div>
                                        <div className="flex flex-col items-center leading-none">
                                            <img src={ASSETS.iconEarth} alt="Bumi" className="w-6 h-6 object-contain" />
                                            <span className="text-[10px] font-extrabold text-[#bae6fd] mt-0.5">Bumi</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Left Planets (A & B) */}
                                <div className="flex flex-col justify-evenly items-end gap-3 h-full py-1">
                                    {leftChoices.map((opt, i) => renderPlanetButton(opt, i))}
                                </div>

                                {/* Center Open Rocket Corridor */}
                                <div ref={corridorRef} className="h-full pointer-events-none" />

                                {/* Right Planets (C & D) */}
                                <div className="flex flex-col justify-evenly items-start gap-3 h-full pt-3 pb-1">
                                    {rightChoices.map((opt, i) => renderPlanetButton(opt, i + 2))}
                                </div>
                            </>
                        )}

                        {/* Unobstructed Top Outcome Banner */}
                        {outcomeBanner && (
                            <div className="absolute top-1 left-0 right-0 z-30 flex justify-center px-2 pointer-events-none">
                                <div
                                    className={`lp-sr-glass lp-sr-card-drop pointer-events-auto rounded-2xl px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 w-full max-w-[660px] ${
                                        outcomeBanner.kind === 'WIN'
                                            ? 'border-2 border-[#facc15]'
                                            : 'border-2 border-[#7dd3fc]'
                                    }`}
                                >
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <div className="flex items-end gap-0.5 shrink-0">
                                            <OutcomeStar lit={outcomeBanner.stars >= 1} big={false} animClass="lp-ss-star-1" />
                                            <OutcomeStar lit={outcomeBanner.stars >= 2} big={true} animClass="lp-ss-star-2" />
                                            <OutcomeStar lit={outcomeBanner.stars >= 3} big={false} animClass="lp-ss-star-3" />
                                        </div>
                                        <div className="min-w-0">
                                            <div
                                                className="text-xs font-black tracking-wide uppercase"
                                                style={{ color: outcomeBanner.kind === 'WIN' ? '#fef08a' : '#fde68a' }}
                                            >
                                                {outcomeBanner.kind === 'WIN'
                                                    ? 'HEBAT, KAMU SAMPAI BULAN!'
                                                    : 'HAMPIR SAMPAI KE BULAN!'}
                                            </div>
                                            <div className="text-sm sm:text-base font-extrabold text-white leading-snug">
                                                {outcomeBanner.kind === 'WIN'
                                                    ? 'Luar biasa! Kamu dan Penguin berhasil menaklukkan misi!'
                                                    : 'Kamu hebat! Yuk coba lagi bareng Penguin!'}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        {onOpenSummary && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    onOpenSummary({
                                                        log: [...answersLogRef.current],
                                                        scorePoints: scoreRef.current,
                                                    })
                                                }
                                                className="px-3 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/35 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap transition"
                                            >
                                                Lihat Hasil
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={startRelaunchCutscene}
                                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border-0 border-b-[3px] text-white text-xs sm:text-sm font-black cursor-pointer whitespace-nowrap transition active:scale-95 ${
                                                outcomeBanner.kind === 'WIN'
                                                    ? 'bg-gradient-to-b from-[#fb923c] to-[#ea580c] border-b-[#9a3412] lp-sr-cta-win'
                                                    : 'bg-gradient-to-b from-[#38bdf8] to-[#2563eb] border-b-[#1e40af] lp-sr-cta-fail'
                                            }`}
                                        >
                                            <span>{outcomeBanner.kind === 'WIN' ? 'Terbang Lagi!' : 'Coba Lagi!'}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Bottom Sleek Cutscene Caption Pill */}
                    {inCutscene && cutsceneNote && (
                        <div className="lp-sr-glass self-center max-w-xl px-4 py-1.5 rounded-full border border-white/25 text-white text-xs sm:text-sm font-extrabold text-center truncate">
                            {cutsceneNote}
                        </div>
                    )}
                </div>

                {/* Pause Overlay */}
                {paused && (
                    <div className="absolute inset-0 z-40 bg-[#0b1026]/75 backdrop-blur-sm flex items-center justify-center p-4">
                        <div className="bg-white rounded-3xl border-2 border-[#e2e8f0] shadow-2xl p-6 max-w-sm w-full text-center space-y-4 lp-pop">
                            <div>
                                <span className="inline-block px-3 py-1 rounded-full bg-[#ede9fe] text-[#5b21b6] text-xs font-extrabold">
                                    Tebak Kosakata
                                </span>
                                <h3 className="font-display text-2xl font-bold text-[#16263E] mt-2">
                                    Permainan Dijeda
                                </h3>
                                <p className="text-sm text-[#43546D] mt-1">
                                    Ambil napas sebentar, lalu lanjutkan petualangan roket bersama Penguin!
                                </p>
                            </div>
                            <div className="flex flex-col gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setPaused(false)}
                                    className="lp-btn-primary w-full py-3 rounded-xl font-display font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <IconPlay className="w-4 h-4" />
                                    <span>Lanjutkan</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={startRelaunchCutscene}
                                    className="lp-tile w-full py-2.5 rounded-xl font-display font-bold text-sm text-[#16263E] inline-flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <IconRefresh className="w-4 h-4" />
                                    <span>Ulangi Misi</span>
                                </button>
                                {onBackToBrowse && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPaused(false);
                                            onBackToBrowse();
                                        }}
                                        className="text-xs font-extrabold text-[#64748B] hover:text-[#16263E] py-1 cursor-pointer"
                                    >
                                        Kembali ke Pilih Topik
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
