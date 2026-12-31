import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    getSoundEnabled,
    isSpeechSupported,
    playChime,
    playPenguinSound,
    playPenguinVoice,
    setMusicScene,
    stopPenguinVoice,
} from '../lib/speech';
import { IconPlay, IconRefresh, IconSpeaker, IconStar, IllustrationPlate } from './Icons';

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

function buildChoices(question, allUnitQuestions) {
    const answer = String(question?.english_text || '').trim();
    const rawOpts = Array.isArray(question?.options) ? question.options : [];

    if (question?.game_type === 'vocab' && rawOpts.length >= 2) {
        return shuffleList(rawOpts);
    }

    const pool = [answer];
    for (const q of allUnitQuestions) {
        const candidate = String(q.english_text || '').trim();
        if (
            candidate &&
            !pool.some((existing) => normalizeAnswer(existing) === normalizeAnswer(candidate))
        ) {
            pool.push(candidate);
        }
        if (pool.length >= 4) {
            break;
        }
    }

    const fallbacks = ['Good morning', 'My book', 'Red pencil', 'Thank you'];
    for (const fb of fallbacks) {
        if (pool.length >= 4) {
            break;
        }
        if (!pool.some((existing) => normalizeAnswer(existing) === normalizeAnswer(fb))) {
            pool.push(fb);
        }
    }

    return shuffleList(pool.slice(0, 4));
}

const MALE_VOICE_RE =
    /\b(david|mark|guy|george|ryan|steffan|christopher|eric|roger|andrew|brian|tony|davis|jason|jacob|brandon|liam|connor|male)\b/i;
const CHILD_VOICE_RE = /\b(ana|maisie)\b/i;
const BRIGHT_FEMALE_RE =
    /\b(jenny|aria|zira|hazel|sonia|samantha|ava|emma|libby|natasha|michelle|google uk english female|google us english)\b/i;

function pickCutePenguinVoice() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return { voice: null, isChild: false };
    }
    const voices = window.speechSynthesis.getVoices() || [];
    const english = voices.filter((v) => /^en(-|_|$)/i.test(v.lang));
    if (english.length === 0) {
        return { voice: null, isChild: false };
    }
    const child = english.find((v) => CHILD_VOICE_RE.test(v.name));
    if (child) {
        return { voice: child, isChild: true };
    }
    const nonMale = english.filter((v) => !MALE_VOICE_RE.test(v.name));
    const bright =
        nonMale.find((v) => /natural/i.test(v.name) && BRIGHT_FEMALE_RE.test(v.name)) ||
        nonMale.find((v) => BRIGHT_FEMALE_RE.test(v.name)) ||
        nonMale.find((v) => /female/i.test(v.name)) ||
        nonMale.find((v) => /^en[-_]US/i.test(v.lang)) ||
        nonMale[0] ||
        english[0];
    return { voice: bright || null, isChild: false };
}

/**
 * Playful penguin-character voice pronunciation scoped specifically to Kartu Suara & Latihan.
 */
function speakInPenguinVoice(text, { slow = false, force = false } = {}) {
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
    }
    if (!force && !getSoundEnabled()) {
        return;
    }
    try {
        stopPenguinVoice();
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(String(text));
        const { voice, isChild } = pickCutePenguinVoice();
        if (voice) {
            utterance.voice = voice;
            utterance.lang = voice.lang;
        } else {
            utterance.lang = 'en-US';
        }
        utterance.rate = slow ? 0.74 : 0.94;
        utterance.pitch = isChild ? 1.18 : 1.38;
        window.speechSynthesis.speak(utterance);
    } catch {
        // ignore speech synthesis runtime errors
    }
}

function stopAllStageSpeech() {
    stopPenguinVoice();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
            window.speechSynthesis.cancel();
        } catch {
            // ignore
        }
    }
}

export default function SoundStickerStage({
    unit,
    isFullscreen = false,
    onCompleteInteractive,
    onBackToBrowse,
}) {
    const questions = useMemo(() => (Array.isArray(unit?.questions) ? unit.questions : []), [unit]);

    const [stepIdx, setStepIdx] = useState(0);
    const [stageMode, setStageMode] = useState('mystery'); // 'mystery' | 'choral' | 'quiz' | 'done'
    const [audioPhase, setAudioPhase] = useState('idle'); // 'idle' | 'listen' | 'repeat' | 'ready'
    const [audioLabel, setAudioLabel] = useState('Suara Penguin Aktif');
    const [choralPct, setChoralPct] = useState(10);
    const [collectedIndices, setCollectedIndices] = useState(() => new Set());
    const [flyingToAlbum, setFlyingToAlbum] = useState(false);
    const [popKey, setPopKey] = useState(0);
    const [wrongChoice, setWrongChoice] = useState('');
    const [correctPicked, setCorrectPicked] = useState(false);
    const [videoBlockedSound, setVideoBlockedSound] = useState(false);

    const stageBoxRef = useRef(null);
    const ringCanvasRef = useRef(null);
    const penguinCanvasRef = useRef(null);
    const confettiCanvasRef = useRef(null);
    const celebVideoRef = useRef(null);

    const animStateRef = useRef({
        stageMode: 'mystery',
        audioPhase: 'idle',
        coachMode: 'idle', // 'idle' | 'speak' | 'repeat' | 'happy'
        coachTimer: 0,
        sparkles: [],
        confetti: [],
        t: 0,
    });

    const timersRef = useRef([]);
    const registerTimer = (fn, ms) => {
        const id = window.setTimeout(fn, ms);
        timersRef.current.push(id);
        return id;
    };
    const clearTimers = () => {
        timersRef.current.forEach((id) => window.clearTimeout(id));
        timersRef.current = [];
    };

    // Keep ref synced with React state for 60fps canvas rendering
    useEffect(() => {
        animStateRef.current.stageMode = stageMode;
        animStateRef.current.audioPhase = audioPhase;
    }, [stageMode, audioPhase]);

    // Reset when unit changes
    useEffect(() => {
        clearTimers();
        stopAllStageSpeech();
        setStepIdx(0);
        setStageMode('mystery');
        setAudioPhase('idle');
        setAudioLabel('Suara Penguin Aktif');
        setChoralPct(10);
        setCollectedIndices(new Set());
        setFlyingToAlbum(false);
        setWrongChoice('');
        setCorrectPicked(false);
        setVideoBlockedSound(false);
        animStateRef.current.confetti = [];
        return () => {
            clearTimers();
            stopAllStageSpeech();
        };
    }, [unit?.id]);

    const currentItem = questions[stepIdx] || null;
    const quizChoices = useMemo(() => {
        if (!currentItem) {
            return [];
        }
        return buildChoices(currentItem, questions);
    }, [currentItem, questions]);

    const triggerSparkles = () => {
        const cols = ['#facc15', '#fb923c', '#34d399', '#e879f9', '#38bdf8'];
        const list = animStateRef.current.sparkles;
        for (let i = 0; i < 22; i++) {
            const a = (i / 22) * Math.PI * 2 + Math.random() * 0.2;
            const spd = 1.8 + Math.random() * 2.8;
            list.push({
                x: 88,
                y: 88,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd,
                r: 2.4 + Math.random() * 2.4,
                color: cols[i % cols.length],
                life: 1,
            });
        }
    };

    const spawnConfettiWave = (count = 55) => {
        const box = stageBoxRef.current;
        const cw = box ? Math.max(300, box.clientWidth) : 640;
        const palette = ['#facc15', '#fb923c', '#34d399', '#38bdf8', '#f43f5e', '#c084fc'];
        const list = animStateRef.current.confetti;
        for (let i = 0; i < count; i++) {
            list.push({
                x: Math.random() * cw,
                y: -12 - Math.random() * 70,
                vx: (Math.random() - 0.5) * 2.2,
                vy: 1.4 + Math.random() * 2.5,
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * 0.22,
                w: 5.5 + Math.random() * 4.5,
                h: 3 + Math.random() * 2.5,
                color: palette[i % palette.length],
                life: 2.4 + Math.random() * 1.6,
            });
        }
    };

    // Start Choral 2-phase timeline: 1. Listen to Penguin -> 2. Repeat Together!
    const startChoralPlayback = (item, slow = false) => {
        if (!item) {
            return;
        }
        clearTimers();
        setStageMode('choral');
        setAudioPhase('listen');
        setChoralPct(14);
        setAudioLabel(slow ? 'Nada Penguin Pelan (0.75x)' : 'Nada Imut Penguin (1x)');
        animStateRef.current.coachMode = 'speak';
        animStateRef.current.coachTimer = slow ? 2.0 : 1.45;

        speakInPenguinVoice(item.english_text, { slow, force: true });

        const listenMs = Math.min(2600, Math.max(1250, String(item.english_text || '').length * (slow ? 115 : 85)));
        const repeatMs = 2100;

        // Smooth progress steps during Listen phase
        registerTimer(() => setChoralPct(34), Math.round(listenMs * 0.45));
        registerTimer(() => setChoralPct(50), Math.round(listenMs * 0.92));

        // Phase 2: Repeat Together!
        registerTimer(() => {
            setAudioPhase('repeat');
            setChoralPct(56);
            playChime('tap');
            animStateRef.current.coachMode = 'repeat';
            animStateRef.current.coachTimer = 2.0;
        }, listenMs);

        registerTimer(() => setChoralPct(80), listenMs + Math.round(repeatMs * 0.5));

        registerTimer(() => {
            setAudioPhase('ready');
            setChoralPct(100);
        }, listenMs + repeatMs);
    };

    const handleOpenMystery = () => {
        if (!currentItem) {
            return;
        }
        playPenguinSound('greet');
        setPopKey((k) => k + 1);
        triggerSparkles();
        setStageMode('choral');
        registerTimer(() => {
            startChoralPlayback(currentItem, false);
        }, 180);
    };

    const handleTapPenguinCoach = () => {
        animStateRef.current.coachMode = 'speak';
        animStateRef.current.coachTimer = 2.6;
        setAudioLabel('Suara Asli: "Yuk belajar!"');
        playPenguinSound('greet');
        registerTimer(() => {
            playPenguinVoice('invite', { force: true });
        }, 150);
    };

    const playCelebrationVideo = (forceUnmuted = false) => {
        const video = celebVideoRef.current;
        if (!video) {
            return;
        }
        stopAllStageSpeech();
        const shouldUseSound = forceUnmuted || getSoundEnabled();
        video.muted = !shouldUseSound;
        video.currentTime = 0;
        if (shouldUseSound) {
            setMusicScene('none');
        }
        const p = video.play();
        if (p && typeof p.catch === 'function') {
            p.catch(() => {
                // Fallback to muted playback if browser blocks unmuted autoplay
                video.muted = true;
                setVideoBlockedSound(true);
                video.play().catch(() => {});
            });
        }
    };

    const enterGrandCelebration = () => {
        clearTimers();
        stopAllStageSpeech();
        setStageMode('done');
        setAudioPhase('idle');
        setFlyingToAlbum(false);
        setVideoBlockedSound(false);
        spawnConfettiWave(70);
        onCompleteInteractive?.(questions);
    };

    // Start the user's celebration video as soon as we enter 'done'
    useEffect(() => {
        if (stageMode !== 'done') {
            return;
        }
        const id = window.setTimeout(() => {
            playCelebrationVideo(false);
        }, 120);
        return () => {
            window.clearTimeout(id);
            setMusicScene('play');
        };
    }, [stageMode]);

    const handleQuizPick = (choice) => {
        if (!currentItem || correctPicked) {
            return;
        }
        const isCorrect = normalizeAnswer(choice) === normalizeAnswer(currentItem.english_text);

        if (!isCorrect) {
            setWrongChoice(choice);
            animStateRef.current.coachMode = 'speak';
            animStateRef.current.coachTimer = 1.9;
            setAudioLabel('Penguin: "Kamu pasti bisa!"');
            playPenguinSound('encourage');
            registerTimer(() => {
                playPenguinVoice('encourage', { force: true });
            }, 150);
            registerTimer(() => setWrongChoice(''), 420);
            return;
        }

        // Correct answer -> happy squeak + penguin word + fly sticker to album!
        clearTimers();
        setCorrectPicked(true);
        setWrongChoice('');
        animStateRef.current.coachMode = 'happy';
        animStateRef.current.coachTimer = 1.6;
        playPenguinSound('happy');
        playChime('correct');
        triggerSparkles();
        registerTimer(() => {
            speakInPenguinVoice(currentItem.english_text, { slow: false, force: false });
        }, 160);

        setFlyingToAlbum(true);

        registerTimer(() => {
            const nextCollected = new Set(collectedIndices);
            nextCollected.add(stepIdx);
            setCollectedIndices(nextCollected);
            setFlyingToAlbum(false);
            setCorrectPicked(false);

            if (nextCollected.size >= questions.length) {
                enterGrandCelebration();
            } else {
                // Find next uncollected card
                let nextIdx = -1;
                for (let offset = 1; offset <= questions.length; offset++) {
                    const candidate = (stepIdx + offset) % questions.length;
                    if (!nextCollected.has(candidate)) {
                        nextIdx = candidate;
                        break;
                    }
                }
                setStepIdx(nextIdx >= 0 ? nextIdx : (stepIdx + 1) % questions.length);
                setStageMode('mystery');
                setAudioPhase('idle');
                setChoralPct(10);
            }
        }, 560);
    };

    const handleRestartAll = () => {
        clearTimers();
        stopAllStageSpeech();
        setMusicScene('play');
        setStepIdx(0);
        setStageMode('mystery');
        setAudioPhase('idle');
        setAudioLabel('Suara Penguin Aktif');
        setChoralPct(10);
        setCollectedIndices(new Set());
        setFlyingToAlbum(false);
        setWrongChoice('');
        setCorrectPicked(false);
        setVideoBlockedSound(false);
        animStateRef.current.confetti = [];
    };

    const jumpToCard = (targetIdx) => {
        clearTimers();
        stopAllStageSpeech();
        setStepIdx(targetIdx);
        setStageMode(collectedIndices.has(targetIdx) ? 'choral' : 'mystery');
        setAudioPhase('idle');
        setChoralPct(10);
        setWrongChoice('');
        setCorrectPicked(false);
        setFlyingToAlbum(false);
    };

    // 60fps Canvas Loop for Radial Audio Spectrum + Expressive Penguin Coach + Confetti Overlay
    useEffect(() => {
        let cancelled = false;
        let rafId = 0;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const pImg = new Image();
        let pReady = false;
        pImg.onload = () => {
            pReady = true;
        };
        pImg.src = '/images/penguin-mascot.png';

        const ringCanvas = ringCanvasRef.current;
        const rctx = ringCanvas ? ringCanvas.getContext('2d') : null;
        if (ringCanvas && rctx) {
            ringCanvas.width = 176 * dpr;
            ringCanvas.height = 176 * dpr;
            rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        const pCanvas = penguinCanvasRef.current;
        const pctx = pCanvas ? pCanvas.getContext('2d') : null;
        if (pCanvas && pctx) {
            pCanvas.width = 86 * dpr;
            pCanvas.height = 106 * dpr;
            pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        const resizeConfetti = () => {
            const box = stageBoxRef.current;
            const cCanvas = confettiCanvasRef.current;
            if (!box || !cCanvas) {
                return;
            }
            const cctx = cCanvas.getContext('2d');
            if (!cctx) {
                return;
            }
            const w = Math.max(280, Math.floor(box.clientWidth));
            const h = Math.max(200, Math.floor(box.clientHeight));
            cCanvas.width = w * dpr;
            cCanvas.height = h * dpr;
            cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        resizeConfetti();
        window.addEventListener('resize', resizeConfetti);

        let pPhase = 0;
        let lastTs = performance.now();

        const loop = (now) => {
            if (cancelled) {
                return;
            }
            const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
            lastTs = now;
            const st = animStateRef.current;
            st.t += dt;

            if (st.coachTimer > 0) {
                st.coachTimer -= dt;
                if (st.coachTimer <= 0) {
                    st.coachMode = 'idle';
                }
            }

            // 1. Radial Audio Spectrum Ring (when active stage is shown)
            if (rctx && st.stageMode !== 'done') {
                rctx.clearRect(0, 0, 176, 176);
                const bars = 26;
                const cx = 88;
                const cy = 88;
                const rInner = 58;
                const active = st.audioPhase === 'listen' || st.audioPhase === 'repeat';

                for (let i = 0; i < bars; i++) {
                    const ang = (i / bars) * Math.PI * 2 + st.t * (active ? 0.95 : 0.25);
                    const amp = active
                        ? 8 + Math.abs(Math.sin(st.t * 9.5 + i * 0.7)) * 17
                        : st.stageMode === 'mystery'
                          ? 4.5 + Math.abs(Math.sin(st.t * 3.0 + i * 0.6)) * 6.5
                          : 3.5 + Math.abs(Math.sin(st.t * 2.2 + i * 0.5)) * 4.5;
                    const x1 = cx + Math.cos(ang) * rInner;
                    const y1 = cy + Math.sin(ang) * rInner;
                    const x2 = cx + Math.cos(ang) * (rInner + amp);
                    const y2 = cy + Math.sin(ang) * (rInner + amp);
                    rctx.strokeStyle =
                        st.audioPhase === 'repeat'
                            ? '#34d399'
                            : st.audioPhase === 'listen'
                              ? '#fb923c'
                              : st.stageMode === 'mystery'
                                ? '#c084fc'
                                : '#60a5fa';
                    rctx.lineWidth = 3.4;
                    rctx.lineCap = 'round';
                    rctx.beginPath();
                    rctx.moveTo(x1, y1);
                    rctx.lineTo(x2, y2);
                    rctx.stroke();
                }

                for (let i = st.sparkles.length - 1; i >= 0; i--) {
                    const sp = st.sparkles[i];
                    sp.x += sp.vx;
                    sp.y += sp.vy;
                    sp.life -= 0.028;
                    if (sp.life <= 0) {
                        st.sparkles.splice(i, 1);
                        continue;
                    }
                    rctx.save();
                    rctx.globalAlpha = Math.max(0, sp.life);
                    rctx.fillStyle = sp.color;
                    rctx.beginPath();
                    rctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
                    rctx.fill();
                    rctx.restore();
                }
            }

            // 2. Expressive Penguin Coach Canvas
            if (pctx && st.stageMode !== 'done') {
                pctx.clearRect(0, 0, 86, 106);
                const freq =
                    st.coachMode === 'happy'
                        ? 8.5
                        : st.coachMode === 'speak' || st.coachMode === 'repeat'
                          ? 7.5
                          : 3.2;
                pPhase += freq * dt;
                const hop =
                    st.coachMode === 'happy'
                        ? -Math.abs(Math.sin(pPhase)) * 12
                        : -Math.abs(Math.sin(pPhase)) * (st.coachMode === 'idle' ? 1.8 : 5);
                const tilt = Math.sin(pPhase * 0.5) * (st.coachMode === 'idle' ? 0.04 : 0.11);

                if (pReady) {
                    const sh = 82;
                    const sw = sh * (pImg.width / pImg.height);
                    pctx.save();
                    pctx.translate(43, 98 + hop);
                    pctx.rotate(tilt);
                    pctx.drawImage(pImg, -sw * 0.5, -sh, sw, sh);
                    pctx.restore();
                }

                if (st.coachMode === 'speak' || st.coachMode === 'repeat') {
                    pctx.font = 'bold 14px system-ui, sans-serif';
                    pctx.fillStyle = st.coachMode === 'repeat' ? '#34d399' : '#facc15';
                    pctx.fillText('♪', 6 + Math.sin(st.t * 4) * 3, 22 - ((st.t * 16) % 12));
                }
            }

            // 3. Full-Stage Confetti Overlay (Celebration Mode!)
            const cCanvas = confettiCanvasRef.current;
            if (cCanvas) {
                const cctx = cCanvas.getContext('2d');
                if (cctx) {
                    const cw = cCanvas.width / dpr;
                    const ch = cCanvas.height / dpr;
                    cctx.clearRect(0, 0, cw, ch);

                    if (st.stageMode === 'done' && Math.random() < 0.16) {
                        spawnConfettiWave(2);
                    }

                    for (let i = st.confetti.length - 1; i >= 0; i--) {
                        const cf = st.confetti[i];
                        cf.x += cf.vx + Math.sin(st.t * 3 + i) * 0.35;
                        cf.y += cf.vy;
                        cf.rot += cf.vrot;
                        cf.life -= dt;
                        if (cf.life <= 0 || cf.y > ch + 20) {
                            st.confetti.splice(i, 1);
                            continue;
                        }
                        cctx.save();
                        cctx.globalAlpha = Math.min(1, cf.life);
                        cctx.translate(cf.x, cf.y);
                        cctx.rotate(cf.rot);
                        cctx.fillStyle = cf.color;
                        cctx.fillRect(-cf.w * 0.5, -cf.h * 0.5, cf.w, cf.h);
                        cctx.restore();
                    }
                }
            }

            rafId = window.requestAnimationFrame(loop);
        };

        rafId = window.requestAnimationFrame(loop);

        return () => {
            cancelled = true;
            if (rafId) {
                window.cancelAnimationFrame(rafId);
            }
            window.removeEventListener('resize', resizeConfetti);
        };
    }, [stageMode]);

    if (questions.length === 0) {
        return (
            <div
                className={`${
                    isFullscreen ? 'w-full max-w-none' : 'max-w-xl mx-auto'
                } lp-sheet rounded-3xl p-8 text-center`}
            >
                <p className="font-display text-xl font-bold text-[#16263E]">
                    Belum ada kartu suara di topik ini.
                </p>
                <button
                    type="button"
                    onClick={onBackToBrowse}
                    className="mt-4 lp-btn-ink px-5 py-2.5 rounded-xl font-bold text-sm cursor-pointer"
                >
                    Kembali ke Daftar Topik
                </button>
            </div>
        );
    }

    const collectedCount = collectedIndices.size;

    return (
        <div
            className={`${isFullscreen ? 'w-full max-w-none' : 'max-w-4xl mx-auto'} space-y-4 lp-pop`}
        >
            {/* Top Progress & Mode Bar */}
            <div className="lp-sheet rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                    <span className="px-3 py-1 rounded-full bg-[#F3E8FF] border border-[#D8B4FE] text-xs font-extrabold text-[#7E22CE]">
                        {stageMode === 'done'
                            ? 'Album Stiker Penuh!'
                            : stageMode === 'mystery'
                              ? 'Tahap 1: Buka Stiker Kejutan'
                              : stageMode === 'choral'
                                ? 'Tahap 2: Dengar & Ucapkan Bersama'
                                : 'Tahap 3: Cek & Koleksi Stiker'}
                    </span>
                    <span className="font-display font-bold text-base text-[#16263E]">
                        {unit?.title}
                    </span>
                    <span className="text-xs font-extrabold text-[#64748B] tabular-nums">
                        · Kartu {stepIdx + 1} / {questions.length}
                    </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                    {questions.map((_, idx) => {
                        const isDone = collectedIndices.has(idx);
                        const isCurrent = idx === stepIdx && stageMode !== 'done';
                        return (
                            <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                    playChime('tap');
                                    jumpToCard(idx);
                                }}
                                title={`Pindah ke kartu ${idx + 1}`}
                                className={`h-3 rounded-full transition-all cursor-pointer ${
                                    isDone
                                        ? 'w-7 bg-[#FACC15] ring-2 ring-[#EAB308]/40'
                                        : isCurrent
                                          ? 'w-8 bg-[#EE724D]'
                                          : 'w-5 bg-[#E5DEC9] hover:bg-[#D2C7AD]'
                                }`}
                            />
                        );
                    })}
                </div>
            </div>

            {/* Main Combined Sound Stage + Mystery Sticker Arena + Grand Celebration Video */}
            <div
                ref={stageBoxRef}
                className="relative rounded-3xl border-2 border-[#334155] bg-gradient-to-br from-[#0F172A] via-[#172A45] to-[#1E1B4B] text-white p-5 sm:p-7 shadow-[0_18px_40px_rgba(15,23,42,0.28)] space-y-5 overflow-hidden"
            >
                <canvas
                    ref={confettiCanvasRef}
                    className="pointer-events-none absolute inset-0 w-full h-full z-20"
                />

                {stageMode === 'done' ? (
                    /* GRAND CELEBRATION VIEW WITH USER'S PENGUIN CELEBRATION VIDEO */
                    <div className="relative z-10 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-6 items-center py-2">
                        <div className="mx-auto flex flex-col items-center gap-2">
                            <div className="relative w-[205px] sm:w-[225px] aspect-[9/16] rounded-3xl overflow-hidden border-[3px] border-[#FACC15] shadow-[0_0_34px_rgba(250,204,21,0.38)] bg-[#FBF6E9]">
                                <video
                                    ref={celebVideoRef}
                                    src="/video/kartu-suara-selamat.mp4"
                                    playsInline
                                    onEnded={() => setMusicScene('play')}
                                    className="w-full h-full object-cover"
                                />
                            </div>
                            {videoBlockedSound && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setVideoBlockedSound(false);
                                        playCelebrationVideo(true);
                                    }}
                                    className="px-3 py-1 rounded-full bg-[#FACC15] text-[#16263E] text-xs font-extrabold shadow cursor-pointer"
                                >
                                    🔊 Nyalakan Suara Video
                                </button>
                            )}
                        </div>

                        <div className="text-center md:text-left space-y-4">
                            <div className="flex flex-wrap items-center justify-center md:justify-start gap-3">
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#FACC15] text-[#16263E] text-xs font-black shadow">
                                    <IconStar className="w-4 h-4 text-[#B45309]" filled />
                                    <span>ALBUM STIKER PENUH!</span>
                                </span>
                                <div className="flex items-center gap-1 text-2xl leading-none text-[#FACC15] drop-shadow">
                                    <span className="lp-ss-star-1 inline-block">★</span>
                                    <span className="lp-ss-star-2 inline-block text-3xl">★</span>
                                    <span className="lp-ss-star-3 inline-block">★</span>
                                </div>
                            </div>

                            <div>
                                <h2 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight">
                                    Selamat! Kamu Hebat Sekali!
                                </h2>
                                <p className="text-base font-bold text-[#FDE047] mt-1.5">
                                    Tetap ditingkatkan ya! Semua {questions.length} stiker kosakata pada topik{' '}
                                    <span className="underline decoration-[#FACC15]">{unit?.title}</span> berhasil kamu
                                    buka, lafalkan, dan koleksi.
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        spawnConfettiWave(60);
                                        playCelebrationVideo(true);
                                    }}
                                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#16263E] font-display font-bold text-sm shadow cursor-pointer transition"
                                >
                                    <IconSpeaker className="w-4 h-4" />
                                    <span>Putar Ulang Ucapan Selamat</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleRestartAll}
                                    className="lp-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-display font-bold text-sm cursor-pointer"
                                >
                                    <IconRefresh className="w-4 h-4" />
                                    <span>Ulangi dari Awal</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={onBackToBrowse}
                                    className="px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-display font-bold text-sm cursor-pointer transition"
                                >
                                    Pilih Topik Lain
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    /* ACTIVE SOUND STAGE + MYSTERY STICKER DISC */
                    currentItem && (
                        <div className="relative z-10 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-6 items-center">
                            {/* Left: 26-Bar Radial Audio Spectrum Ring + Mystery/Revealed Sticker Disc */}
                            <div className="relative mx-auto w-[176px] h-[176px] grid place-items-center shrink-0">
                                <canvas
                                    ref={ringCanvasRef}
                                    className="absolute inset-0 w-full h-full pointer-events-none"
                                />

                                {stageMode === 'mystery' ? (
                                    <button
                                        type="button"
                                        onClick={handleOpenMystery}
                                        aria-label="Ketuk untuk membuka stiker kejutan"
                                        className="relative overflow-hidden w-[108px] h-[108px] rounded-full border-[3px] border-[#E9D5FF] bg-gradient-to-br from-[#7E22CE] via-[#A855F7] to-[#EC4899] shadow-[0_0_28px_rgba(168,85,247,0.58)] grid place-items-center cursor-pointer transition hover:scale-105"
                                    >
                                        <span className="lp-ss-shimmer pointer-events-none absolute inset-y-0 w-10 bg-white/40 blur-[1px]" />
                                        <span className="relative z-10 text-center leading-tight">
                                            <span className="block font-display text-4xl font-black text-white drop-shadow">
                                                ?
                                            </span>
                                            <span className="block text-[11px] font-extrabold text-[#FEF08A] uppercase tracking-wide">
                                                Ketuk!
                                            </span>
                                        </span>
                                    </button>
                                ) : (
                                    <div
                                        key={`disc-${stepIdx}-${popKey}`}
                                        className={`relative w-[108px] h-[108px] rounded-full border-[3px] border-[#FACC15] bg-white p-1.5 shadow-[0_0_28px_rgba(250,204,21,0.45)] overflow-hidden ${
                                            flyingToAlbum ? 'lp-ss-fly' : 'lp-ss-pop'
                                        }`}
                                    >
                                        <IllustrationPlate
                                            name={currentItem.illustration_key || unit?.icon_key || 'book'}
                                            className="w-full h-full !rounded-full !border-0 !shadow-none"
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Right: Dynamic Stage Content */}
                            <div className="min-w-0 space-y-4">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span
                                                className="px-3 py-0.5 rounded-full text-xs font-extrabold text-white"
                                                style={{
                                                    backgroundColor:
                                                        stageMode === 'mystery'
                                                            ? '#9333EA'
                                                            : stageMode === 'quiz'
                                                              ? '#059669'
                                                              : audioPhase === 'repeat'
                                                                ? '#10B981'
                                                                : audioPhase === 'ready'
                                                                  ? '#CA8A04'
                                                                  : '#EA580C',
                                                }}
                                            >
                                                {stageMode === 'mystery'
                                                    ? `Stiker Misteri #${stepIdx + 1}`
                                                    : stageMode === 'quiz'
                                                      ? 'Cek & Koleksi Stiker'
                                                      : audioPhase === 'repeat'
                                                        ? '2. Ucapkan Bersama!'
                                                        : audioPhase === 'ready'
                                                          ? 'Keren! Siap Koleksi'
                                                          : '1. Dengar Suara Penguin'}
                                            </span>

                                            <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-[#FDE047] text-xs font-bold">
                                                {audioLabel}
                                            </span>

                                            {stageMode === 'choral' && currentItem.phonetic_hint && (
                                                <span className="text-xs font-bold text-[#93C5FD]">
                                                    {currentItem.phonetic_hint}
                                                </span>
                                            )}
                                        </div>

                                        <div className="mt-2">
                                            {stageMode === 'mystery' ? (
                                                <>
                                                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                                                        Siap Buka Stiker Kejutan?
                                                    </h2>
                                                    <p className="text-sm font-semibold text-[#FDE047] mt-1">
                                                        Ketuk piringan misteri (?) di kiri untuk melihat gambar &amp;
                                                        mendengar suara karakter Penguin!
                                                    </p>
                                                </>
                                            ) : stageMode === 'choral' ? (
                                                <>
                                                    <h2 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight">
                                                        {currentItem.english_text}
                                                    </h2>
                                                    <p className="text-sm sm:text-base font-bold text-[#FDE047] mt-1">
                                                        {currentItem.prompt_id}
                                                    </p>
                                                </>
                                            ) : (
                                                <>
                                                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                                                        {currentItem.prompt_id}
                                                    </h2>
                                                    <p className="text-sm font-semibold text-[#93C5FD] mt-1">
                                                        Pilih Bahasa Inggris yang tepat untuk memasukkan stiker ini ke
                                                        Album!
                                                    </p>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    {/* Clickable Expressive Penguin Character Coach */}
                                    <button
                                        type="button"
                                        onClick={handleTapPenguinCoach}
                                        title="Ketuk Penguin untuk mendengarkan sapaan suara aslinya!"
                                        className="w-[86px] h-[106px] shrink-0 bg-transparent border-0 p-0 cursor-pointer hover:scale-105 transition"
                                    >
                                        <canvas ref={penguinCanvasRef} className="w-full h-full block" />
                                    </button>
                                </div>

                                {stageMode === 'mystery' && (
                                    <div className="rounded-2xl bg-white/10 border border-white/15 p-4 flex flex-wrap items-center justify-between gap-3">
                                        <span className="text-xs sm:text-sm font-semibold text-white/90">
                                            Ketuk Penguin di kanan untuk sapaan, atau buka stiker untuk mulai belajar!
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleOpenMystery}
                                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#A855F7] hover:bg-[#9333EA] text-white font-display font-bold text-sm shadow cursor-pointer transition"
                                        >
                                            <IconPlay className="w-4 h-4" />
                                            <span>Buka Stiker Kejutan</span>
                                        </button>
                                    </div>
                                )}

                                {stageMode === 'choral' && (
                                    <div className="rounded-2xl bg-white/10 border border-white/15 p-4 space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-xs sm:text-sm font-bold text-[#FEF08A]">
                                                {audioPhase === 'listen'
                                                    ? `Dengarkan Penguin melafalkan "${currentItem.english_text}"...`
                                                    : audioPhase === 'repeat'
                                                      ? `Ayo ucapkan bersama-sama: "${currentItem.english_text}"!`
                                                      : 'Siap menguji ingatanmu dan mengoleksi stikernya?'}
                                            </span>

                                            <div className="flex flex-wrap items-center gap-2">
                                                {isSpeechSupported() && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => startChoralPlayback(currentItem, false)}
                                                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EA580C] hover:bg-[#D4512F] text-white text-xs font-extrabold cursor-pointer transition"
                                                        >
                                                            <IconSpeaker className="w-3.5 h-3.5" />
                                                            <span>Penguin 1x</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => startChoralPlayback(currentItem, true)}
                                                            className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold cursor-pointer transition"
                                                        >
                                                            Pelan 0.75x
                                                        </button>
                                                    </>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        playChime('tap');
                                                        clearTimers();
                                                        setStageMode('quiz');
                                                        setAudioPhase('idle');
                                                        setWrongChoice('');
                                                        setCorrectPicked(false);
                                                    }}
                                                    className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white font-display font-bold text-xs sm:text-sm shadow cursor-pointer transition"
                                                >
                                                    Cek &amp; Simpan Stiker →
                                                </button>
                                            </div>
                                        </div>

                                        <div className="h-2.5 rounded-full bg-white/15 overflow-hidden">
                                            <div
                                                className="h-full rounded-full bg-gradient-to-r from-[#F97316] via-[#FACC15] to-[#10B981] transition-all duration-300"
                                                style={{ width: `${choralPct}%` }}
                                            />
                                        </div>
                                        <div className="flex justify-between text-xs font-bold text-white/75">
                                            <span>1. Dengar Suara Penguin</span>
                                            <span>2. Ucapkan Bersama!</span>
                                        </div>
                                    </div>
                                )}

                                {stageMode === 'quiz' && (
                                    <div className="rounded-2xl bg-white/10 border border-white/15 p-4 space-y-3">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            {quizChoices.map((choice, idx) => {
                                                const isAnswer =
                                                    normalizeAnswer(choice) ===
                                                    normalizeAnswer(currentItem.english_text);
                                                const isWrong = wrongChoice === choice;
                                                return (
                                                    <button
                                                        key={`${choice}-${idx}`}
                                                        type="button"
                                                        disabled={correctPicked}
                                                        onClick={() => handleQuizPick(choice)}
                                                        className={`text-left px-4 py-3 rounded-2xl border-2 font-display font-bold text-base sm:text-lg cursor-pointer transition ${
                                                            correctPicked && isAnswer
                                                                ? 'bg-[#10B981] border-[#6EE7B7] text-white scale-[1.01]'
                                                                : isWrong
                                                                  ? 'lp-ss-shake bg-[#FECDD3] border-[#FB7185] text-[#9F1239]'
                                                                  : 'bg-white border-white/80 text-[#16263E] hover:border-[#FACC15]'
                                                        }`}
                                                    >
                                                        {choice}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                                            <span className={wrongChoice ? 'text-[#FDA4AF]' : 'text-[#FEF08A]'}>
                                                {correctPicked
                                                    ? `Hebat! "${currentItem.english_text}" masuk ke Album Stiker!`
                                                    : wrongChoice
                                                      ? 'Penguin: "Kamu pasti bisa!" Coba pilih sekali lagi ya!'
                                                      : 'Ketuk jawaban Bahasa Inggris yang paling tepat.'}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    playChime('tap');
                                                    setStageMode('choral');
                                                    startChoralPlayback(currentItem, false);
                                                }}
                                                className="text-[#93C5FD] hover:text-white cursor-pointer"
                                            >
                                                ← Dengar Ulang Suara
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )
                )}

                {/* Bottom Sticker Collection Album Shelf */}
                <div className="relative z-10 rounded-2xl bg-white/10 border border-white/15 px-4 py-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#FEF08A]">
                            <IconStar className="w-4 h-4 text-[#FACC15]" filled />
                            <span>
                                Album Stiker ({collectedCount} / {questions.length})
                            </span>
                        </div>
                        <span className="text-xs font-semibold text-white/75">
                            Ketuk stiker yang sudah terkumpul untuk mendengar suara Penguin lagi
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {questions.map((q, idx) => {
                            const hasIt = collectedIndices.has(idx);
                            if (!hasIt) {
                                return (
                                    <button
                                        key={q.id || idx}
                                        type="button"
                                        onClick={() => {
                                            playChime('tap');
                                            jumpToCard(idx);
                                        }}
                                        className={`px-3 py-1.5 rounded-xl border border-dashed text-xs font-bold cursor-pointer transition ${
                                            idx === stepIdx && stageMode !== 'done'
                                                ? 'border-[#FACC15] text-[#FEF08A] bg-white/10'
                                                : 'border-white/30 text-white/55 hover:border-white/60'
                                        }`}
                                    >
                                        Stiker {idx + 1}
                                    </button>
                                );
                            }
                            return (
                                <button
                                    key={q.id || idx}
                                    type="button"
                                    onClick={() => {
                                        playPenguinSound('happy');
                                        animStateRef.current.coachMode = 'speak';
                                        animStateRef.current.coachTimer = 1.2;
                                        registerTimer(() => {
                                            speakInPenguinVoice(q.english_text, { slow: false, force: true });
                                        }, 120);
                                    }}
                                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#FEF08A] text-[#16263E] border border-[#FACC15] text-xs font-extrabold shadow-xs hover:scale-105 cursor-pointer transition"
                                >
                                    <span className="w-6 h-6 rounded-full overflow-hidden shrink-0">
                                        <IllustrationPlate
                                            name={q.illustration_key || unit?.icon_key || 'book'}
                                            className="w-full h-full !rounded-full !border-0 !shadow-none"
                                        />
                                    </span>
                                    <span className="max-w-[140px] truncate">{q.english_text}</span>
                                    <IconSpeaker className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}
