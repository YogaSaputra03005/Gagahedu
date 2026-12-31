import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    getSoundEnabled,
    isSpeechSupported,
    speakEnglish,
    stopPenguinVoice,
} from '../lib/speech';
import { IconPlay, IconRefresh, IconSpeaker, IllustrationPlate } from './Icons';

const TRAIN_ASSETS = {
    bg: '/images/snow-train/k1_rem_bg.webp',
    loco: '/images/snow-train/k1_rem_loco.webp',
    wagons: [
        '/images/snow-train/k1_rem_w0.webp',
        '/images/snow-train/k1_rem_w1.webp',
        '/images/snow-train/k1_rem_w2.webp',
        '/images/snow-train/k1_rem_w3.webp',
    ],
    penHappy: '/images/snow-train/k1_rem_pen_happy.webp',
    penOops: '/images/snow-train/k1_rem_pen_oops.webp',
};

const WORD_DOT_COLORS = ['#fb7185', '#38bdf8', '#34d399', '#c084fc', '#fb923c', '#facc15'];

// Exact curved wooden trestle bridge control points on k1_rem_bg.webp (mapped via 5% grid QA)
const BRIDGE_PTS = [
    { x: 0.6, y: 0.535, sc: 0.112 },
    { x: 0.668, y: 0.547, sc: 0.138 },
    { x: 0.728, y: 0.56, sc: 0.165 },
    { x: 0.744, y: 0.576, sc: 0.188 },
    { x: 0.71, y: 0.598, sc: 0.212 },
    { x: 0.642, y: 0.618, sc: 0.236 },
    { x: 0.556, y: 0.634, sc: 0.258 },
];

const FAIRY_LIGHTS = [
    [0.103, 0.505],
    [0.128, 0.52],
    [0.155, 0.528],
    [0.184, 0.53],
    [0.212, 0.53],
    [0.238, 0.527],
    [0.268, 0.556],
    [0.296, 0.556],
    [0.324, 0.554],
    [0.352, 0.55],
    [0.376, 0.546],
    [0.294, 0.42],
    [0.312, 0.402],
    [0.33, 0.422],
    [0.346, 0.448],
];

const CHALET_WINDOWS = [
    [0.118, 0.578, 0.022],
    [0.148, 0.585, 0.022],
    [0.198, 0.592, 0.032],
    [0.278, 0.588, 0.024],
    [0.338, 0.585, 0.022],
    [0.308, 0.458, 0.024],
];

function normalizeSentence(text) {
    return String(text || '')
        .trim()
        .replace(/[.?!,;:]+$/g, '')
        .replace(/\s+/g, ' ')
        .toLowerCase();
}

function splitSentenceWords(text) {
    return String(text || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
}

function shuffleList(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function sampleBridge(u) {
    const clamped = Math.max(0, Math.min(1, u));
    const n = BRIDGE_PTS.length - 1;
    const segF = clamped * n;
    const i = Math.min(n - 1, Math.floor(segF));
    const f = segF - i;
    const p0 = BRIDGE_PTS[Math.max(0, i - 1)];
    const p1 = BRIDGE_PTS[i];
    const p2 = BRIDGE_PTS[Math.min(n, i + 1)];
    const p3 = BRIDGE_PTS[Math.min(n, i + 2)];
    const catmull = (a, b, c, d, s) => {
        const s2 = s * s;
        const s3 = s2 * s;
        return (
            0.5 *
            (2 * b +
                (-a + c) * s +
                (2 * a - 5 * b + 4 * c - d) * s2 +
                (-a + 3 * b - 3 * c + d) * s3)
        );
    };
    const x = catmull(p0.x, p1.x, p2.x, p3.x, f);
    const y = catmull(p0.y, p1.y, p2.y, p3.y, f);
    const sc = catmull(p0.sc, p1.sc, p2.sc, p3.sc, f);

    const eps = 0.01;
    const evalRaw = (uu) => {
        const sf = Math.max(0, Math.min(1, uu)) * n;
        const idx = Math.min(n - 1, Math.floor(sf));
        const fr = sf - idx;
        const a = BRIDGE_PTS[Math.max(0, idx - 1)];
        const b = BRIDGE_PTS[idx];
        const c = BRIDGE_PTS[Math.min(n, idx + 1)];
        const d = BRIDGE_PTS[Math.min(n, idx + 2)];
        return {
            x: catmull(a.x, b.x, c.x, d.x, fr),
            y: catmull(a.y, b.y, c.y, d.y, fr),
        };
    };
    const q1 = evalRaw(clamped - eps);
    const q2 = evalRaw(clamped + eps);
    return { x, y, sc, dx: q2.x - q1.x, dy: q2.y - q1.y };
}

let trainAudioCtx = null;
function getTrainAudio() {
    if (typeof window === 'undefined' || !getSoundEnabled()) {
        return null;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
        return null;
    }
    if (!trainAudioCtx) {
        trainAudioCtx = new Ctx();
    }
    if (trainAudioCtx.state === 'suspended') {
        trainAudioCtx.resume().catch(() => {});
    }
    return trainAudioCtx;
}

function playTrainTone(f1, f2, dur, type, vol, delay = 0) {
    const a = getTrainAudio();
    if (!a) {
        return;
    }
    const t0 = a.currentTime + delay;
    const os = a.createOscillator();
    const g = a.createGain();
    os.type = type;
    os.frequency.setValueAtTime(f1, t0);
    if (f2 !== f1) {
        os.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t0 + dur);
    }
    g.gain.setValueAtTime(0.0008, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    os.connect(g);
    g.connect(a.destination);
    os.start(t0);
    os.stop(t0 + dur + 0.02);
}

function playTrainHiss(vol = 0.055, dur = 0.26) {
    const a = getTrainAudio();
    if (!a) {
        return;
    }
    const len = Math.max(1, Math.floor(a.sampleRate * dur));
    const buf = a.createBuffer(1, len, a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.3);
    }
    const src = a.createBufferSource();
    src.buffer = buf;
    const filt = a.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1800;
    filt.Q.value = 0.9;
    const g = a.createGain();
    g.gain.value = vol;
    src.connect(filt);
    filt.connect(g);
    g.connect(a.destination);
    src.start();
}

function playTrainSfx(kind, idx = 0) {
    if (!getSoundEnabled()) {
        return;
    }
    if (kind === 'couple') {
        playTrainTone(195, 130, 0.075, 'triangle', 0.13, 0);
        playTrainTone(520 + (idx % 6) * 85, 820 + (idx % 6) * 95, 0.11, 'sine', 0.11, 0.03);
    } else if (kind === 'detach') {
        playTrainTone(340, 210, 0.08, 'sine', 0.075);
    } else if (kind === 'bell') {
        playTrainTone(1046.5, 1046.5, 0.24, 'sine', 0.085, 0);
        playTrainTone(1318.5, 1318.5, 0.28, 'sine', 0.075, 0.16);
    } else if (kind === 'whistle') {
        [0, 0.25].forEach((d, k) => {
            const len = k === 0 ? 0.19 : 0.42;
            playTrainTone(659.25, 662, len, 'triangle', 0.11, d);
            playTrainTone(830.61, 834, len, 'sine', 0.08, d);
            playTrainTone(987.77, 990, len, 'sine', 0.055, d);
        });
    } else if (kind === 'distant_whistle') {
        playTrainTone(740, 740, 0.16, 'sine', 0.04, 0);
        playTrainTone(932, 932, 0.16, 'sine', 0.03, 0);
        playTrainTone(740, 730, 0.28, 'sine', 0.04, 0.2);
    } else if (kind === 'chug') {
        const pm = 1 + Math.min(0.2, idx * 0.04);
        playTrainTone(125 * pm, 68 * pm, 0.075, 'triangle', 0.07, 0);
        playTrainHiss(0.028, 0.07);
    } else if (kind === 'brake') {
        playTrainHiss(0.075, 0.32);
    } else if (kind === 'win_fanfare') {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
            playTrainTone(f, f * 1.02, 0.24, 'triangle', 0.11, i * 0.085)
        );
    } else if (kind === 'wrong_boing') {
        // Cute cartoon sputter + playful spring boing (never harsh!)
        playTrainTone(310, 150, 0.14, 'triangle', 0.13, 0);
        playTrainTone(190, 505, 0.18, 'sine', 0.13, 0.13);
        playTrainTone(480, 210, 0.22, 'triangle', 0.11, 0.3);
    }
}

function OutcomeStar({ lit, big, animClass }) {
    const size = big ? 34 : 26;
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={animClass} aria-hidden="true">
            <path
                d="M12 2.2L14.9 8.1L21.4 9L16.7 13.6L17.8 20.1L12 17L6.2 20.1L7.3 13.6L2.6 9L9.1 8.1L12 2.2Z"
                fill={lit ? 'url(#lpStStarGrad)' : 'rgba(148,163,184,0.34)'}
                stroke={lit ? '#fef9c3' : 'rgba(255,255,255,0.45)'}
                strokeWidth="1.2"
                strokeLinejoin="round"
            />
        </svg>
    );
}

export default function NordicSnowTrainStage({
    unit,
    questions = [],
    isFullscreen = false,
    onCompleteSession,
    onOpenSummary,
    onBackToBrowse,
}) {
    const totalQ = Math.max(1, questions.length);

    const [roundKey, setRoundKey] = useState(0);
    const [qIdx, setQIdx] = useState(0);
    const [wordBank, setWordBank] = useState([]);
    const [placedIds, setPlacedIds] = useState([]);
    const [score, setScore] = useState(0);
    const [streak, setStreak] = useState(0);
    const [correctCount, setCorrectCount] = useState(0);
    const [paused, setPaused] = useState(false);
    const [locked, setLocked] = useState(false);
    const [wrongReveal, setWrongReveal] = useState(null); // { expected, hint }
    const [outcomeBanner, setOutcomeBanner] = useState(null); // { kind: 'WIN' | 'FAIL', stars }
    const [feedback, setFeedback] = useState({
        text: 'Ketuk balok kayu kata di bawah untuk menyambungkan gerbong kereta Penguin!',
        tone: 'neutral',
    });

    const canvasRef = useRef(null);
    const pausedRef = useRef(false);
    const answersLogRef = useRef([]);
    const scoreRef = useRef(0);
    const streakRef = useRef(0);
    const correctRef = useRef(0);
    const savedRoundRef = useRef(false);
    const qIdxRef = useRef(0);
    const placedIdsRef = useRef([]);
    const wordBankRef = useRef([]);
    const targetWordsRef = useRef([]);
    const hitBoxesRef = useRef([]);
    const lockedRef = useRef(false);

    const currentQuestion = questions[qIdx] || null;

    const targetWords = useMemo(
        () => splitSentenceWords(currentQuestion?.english_text || ''),
        [currentQuestion]
    );
    const targetCount = Math.max(1, targetWords.length);

    useEffect(() => {
        pausedRef.current = paused;
    }, [paused]);

    useEffect(() => {
        qIdxRef.current = qIdx;
    }, [qIdx]);

    useEffect(() => {
        placedIdsRef.current = placedIds;
    }, [placedIds]);

    useEffect(() => {
        wordBankRef.current = wordBank;
    }, [wordBank]);

    useEffect(() => {
        targetWordsRef.current = targetWords;
    }, [targetWords]);

    useEffect(() => {
        lockedRef.current = locked;
    }, [locked]);

    // Canvas live physics state ref (kept outside React renders for buttery 60fps!)
    const simRef = useRef({
        state: 'arrive_station', // arrive_station | idle | win_whistle | win_depart | win_bridge | win_parade | win_done | fail_oops
        stateT: 0,
        t: 0,
        stationX: 0.048,
        trainX: 1.22,
        trainVx: -0.68,
        locoPitch: 0,
        locoPitchV: 0,
        locoRecoil: 0,
        locoRecoilV: 0,
        locoSquashX: 1,
        locoSquashY: 1,
        wheelAngleBig: 0,
        wheelAngleSmall: 0,
        wheelAngleCar: 0,
        camPanX: 0,
        penHop: 0,
        penMood: 'happy',
        whistlePulse: 0.85,
        chugClock: 0,
        brakeSteamed: false,
        bridgeU: 1.03,
        wrongIdx: -1,
        isFinalAfterBridge: false,
        // Dynamic carriage arrays resized automatically per sentence word count
        cars: [], // [{ tileId, word, rollX, coupled, slack, pitch, bounceY, bounceV }]
        steam: [],
        brakeJets: [],
        chimneySmoke: [],
        sparks: [],
        confetti: [],
        snowLayers: [
            Array.from({ length: 24 }, () => ({
                x: Math.random(),
                y: Math.random(),
                r: 1.1 + Math.random() * 1.2,
                vy: 0.032 + Math.random() * 0.028,
                sway: Math.random() * 6.28,
                a: 0.44,
            })),
            Array.from({ length: 20 }, () => ({
                x: Math.random(),
                y: Math.random(),
                r: 1.9 + Math.random() * 1.4,
                vy: 0.062 + Math.random() * 0.038,
                sway: Math.random() * 6.28,
                a: 0.72,
            })),
            Array.from({ length: 12 }, () => ({
                x: Math.random(),
                y: Math.random(),
                r: 2.7 + Math.random() * 1.7,
                vy: 0.098 + Math.random() * 0.048,
                sway: Math.random() * 6.28,
                a: 0.88,
            })),
        ],
    });

    const finalizeRoundSession = useCallback(
        (finalLog, finalPts, finalCorrect) => {
            if (!savedRoundRef.current) {
                savedRoundRef.current = true;
                onCompleteSession?.({
                    log: finalLog,
                    scorePoints: finalPts,
                });
            }
            const acc = Math.round((finalCorrect / Math.max(1, totalQ)) * 100);
            const stars = acc >= 90 ? 3 : acc >= 60 ? 2 : acc >= 30 ? 1 : 0;
            const kind = acc >= 60 ? 'WIN' : 'FAIL';
            setOutcomeBanner({ kind, stars });
        },
        [onCompleteSession, totalQ]
    );

    const setupQuestion = useCallback(
        (index, withArrival = true) => {
            const q = questions[index];
            if (!q) {
                return;
            }
            const words = splitSentenceWords(q.english_text);
            const rawOpts = Array.isArray(q.options) ? q.options : [];
            const pool = rawOpts.length >= words.length ? rawOpts : words;
            const tiles = shuffleList(
                pool.map((w, idx) => ({
                    tileId: `st-${index}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                    word: String(w),
                    dot: WORD_DOT_COLORS[idx % WORD_DOT_COLORS.length],
                }))
            );

            setQIdx(index);
            setWordBank(tiles);
            setPlacedIds([]);
            setLocked(false);
            setWrongReveal(null);
            setFeedback({
                text: withArrival
                    ? 'Tuut-tuuut! Kereta Ekspres meluncur masuk ke stasiun Nordik...'
                    : 'Ketuk balok kayu kata di bawah untuk menyambungkan gerbong kereta Penguin!',
                tone: 'neutral',
            });

            const sim = simRef.current;
            sim.cars = [];
            sim.wrongIdx = -1;
            sim.penMood = 'happy';
            sim.penHop = 0;
            sim.locoPitch = 0;
            sim.locoPitchV = 0;
            sim.locoRecoil = 0;
            sim.locoRecoilV = 0;
            sim.brakeSteamed = false;
            sim.stateT = 0;
            sim.isFinalAfterBridge = false;

            if (withArrival) {
                sim.state = 'arrive_station';
                sim.trainX = 1.22;
                sim.trainVx = -0.68;
                sim.whistlePulse = 0.85;
                playTrainSfx('whistle');
            } else {
                sim.state = 'idle';
                sim.trainX = sim.stationX;
                sim.trainVx = 0;
            }
        },
        [questions]
    );

    const startFreshRound = useCallback(() => {
        stopPenguinVoice();
        savedRoundRef.current = false;
        answersLogRef.current = [];
        scoreRef.current = 0;
        streakRef.current = 0;
        correctRef.current = 0;
        setScore(0);
        setStreak(0);
        setCorrectCount(0);
        setPaused(false);
        setOutcomeBanner(null);
        setRoundKey((k) => k + 1);
        simRef.current.confetti = [];
        setupQuestion(0, true);
    }, [setupQuestion]);

    useEffect(() => {
        startFreshRound();
        return () => {
            stopPenguinVoice();
        };
    }, [unit?.id, questions.length, startFreshRound]);

    const handleAttachTile = useCallback(
        (tile) => {
            if (pausedRef.current || lockedRef.current || outcomeBanner) {
                return;
            }
            const sim = simRef.current;
            if (sim.state === 'arrive_station') {
                // Allow instant eager interaction without blocking the student!
                sim.state = 'idle';
                sim.trainX = sim.stationX;
                sim.trainVx = 0;
                sim.stateT = 0;
            }
            if (sim.state !== 'idle') {
                return;
            }
            if (placedIdsRef.current.includes(tile.tileId)) {
                return;
            }
            if (placedIdsRef.current.length >= targetWordsRef.current.length) {
                return;
            }

            const nextPlaced = [...placedIdsRef.current, tile.tileId];
            setPlacedIds(nextPlaced);
            speakEnglish(tile.word);

            // Roll new wooden carriage cleanly along the gleaming brass rail from the right!
            sim.cars.push({
                tileId: tile.tileId,
                word: tile.word,
                rollX: 220,
                coupled: false,
                slack: 0,
                pitch: -0.045,
                bounceY: 0,
                bounceV: 0,
            });

            const maxC = targetWordsRef.current.length;
            if (nextPlaced.length === maxC) {
                setFeedback({
                    text: 'Semua gerbong tersambung! Klik "Tiup Peluit & Jalan!" untuk berangkat!',
                    tone: 'info',
                });
            } else {
                setFeedback({
                    text: `Gerbong ${nextPlaced.length}/${maxC} bergulir mengait ke rel! Ketuk gerbong di rel untuk melepas.`,
                    tone: 'neutral',
                });
            }
        },
        [outcomeBanner]
    );

    const handleDetachIndex = useCallback((idx) => {
        if (pausedRef.current || lockedRef.current) {
            return;
        }
        const sim = simRef.current;
        if (sim.state !== 'idle') {
            return;
        }
        if (idx < 0 || idx >= placedIdsRef.current.length) {
            return;
        }
        const nextPlaced = placedIdsRef.current.filter((_, i) => i !== idx);
        sim.cars = sim.cars.filter((_, i) => i !== idx);
        setPlacedIds(nextPlaced);
        playTrainSfx('detach');
        setFeedback({
            text: 'Gerbong dilepas. Pilih urutan balok kayu kata yang tepat ya!',
            tone: 'neutral',
        });
    }, []);

    const handleClearPlaced = useCallback(() => {
        if (pausedRef.current || lockedRef.current) {
            return;
        }
        const sim = simRef.current;
        if (sim.state !== 'idle' || placedIdsRef.current.length === 0) {
            return;
        }
        sim.cars = [];
        setPlacedIds([]);
        playTrainSfx('detach');
        setFeedback({
            text: 'Semua gerbong dilepas. Yuk susun dari kata pertama!',
            tone: 'neutral',
        });
    }, []);

    const handleAdvanceAfterWrong = useCallback(() => {
        if (!wrongReveal) {
            return;
        }
        const nextIdx = qIdxRef.current + 1;
        if (nextIdx < questions.length) {
            setupQuestion(nextIdx, true);
        } else {
            // Final question was wrong -> smoothly celebrate completion & let student retry or view summary
            setWrongReveal(null);
            const sim = simRef.current;
            sim.state = 'win_done';
            sim.stateT = 0;
            sim.penMood = 'happy';
            sim.wrongIdx = -1;
            finalizeRoundSession(answersLogRef.current, scoreRef.current, correctRef.current);
        }
    }, [wrongReveal, questions.length, setupQuestion, finalizeRoundSession]);

    const handleCheckSentence = useCallback(() => {
        if (pausedRef.current || lockedRef.current || !currentQuestion) {
            return;
        }
        const sim = simRef.current;
        if (sim.state === 'arrive_station') {
            sim.state = 'idle';
            sim.trainX = sim.stationX;
            sim.trainVx = 0;
        }
        if (sim.state !== 'idle' || placedIdsRef.current.length === 0) {
            return;
        }

        const bankMap = new Map(wordBankRef.current.map((t) => [t.tileId, t]));
        const assembledWords = placedIdsRef.current
            .map((id) => bankMap.get(id)?.word || '')
            .filter(Boolean);
        const assembledText = assembledWords.join(' ');
        const expectedText = String(currentQuestion.english_text || '').trim();
        const isCorrect = normalizeSentence(assembledText) === normalizeSentence(expectedText);

        setLocked(true);

        const nextStreak = isCorrect ? streakRef.current + 1 : 0;
        const gained = isCorrect ? 100 + Math.min(streakRef.current * 20, 60) : 0;
        const nextScore = scoreRef.current + gained;
        const nextCorrect = correctRef.current + (isCorrect ? 1 : 0);

        streakRef.current = nextStreak;
        scoreRef.current = nextScore;
        correctRef.current = nextCorrect;
        setStreak(nextStreak);
        setScore(nextScore);
        setCorrectCount(nextCorrect);

        const logEntry = {
            q: currentQuestion.id || null,
            en: expectedText,
            id_text: currentQuestion.prompt_id,
            phonetic_hint: currentQuestion.phonetic_hint || '',
            game_type: 'sentence',
            user_answer: assembledText,
            ok: isCorrect,
        };
        answersLogRef.current = [...answersLogRef.current, logEntry];

        // Snap any still-rolling carriages directly into place before launching!
        sim.cars.forEach((c) => {
            c.rollX = 0;
            c.coupled = true;
        });

        sim.stateT = 0;
        if (isCorrect) {
            sim.state = 'win_whistle';
            sim.penMood = 'happy';
            sim.wrongIdx = -1;
            sim.whistlePulse = 1.0;
            sim.locoPitchV = 0.65;
            sim.isFinalAfterBridge = qIdxRef.current + 1 >= questions.length;
            playTrainSfx('whistle');
            setTimeout(() => {
                speakEnglish(expectedText, { force: true });
            }, 340);
            setFeedback({
                text: `TUUT-TUUUT!! "${expectedText}" — Kereta Ekspres Salju melaju!`,
                tone: 'ok',
            });
        } else {
            const expectedArr = splitSentenceWords(expectedText);
            let badIdx = assembledWords.findIndex(
                (w, i) => normalizeSentence(w) !== normalizeSentence(expectedArr[i] || '')
            );
            if (badIdx === -1) {
                badIdx = Math.max(0, assembledWords.length - 1);
            }
            sim.state = 'fail_oops';
            sim.penMood = 'oops';
            sim.wrongIdx = badIdx;
            sim.locoPitchV = -0.72;
            sim.locoRecoilV = -52;
            if (sim.cars[badIdx]) {
                sim.cars[badIdx].bounceY = -18;
                sim.cars[badIdx].bounceV = -165;
                sim.cars[badIdx].pitch = -0.22;
            }
            playTrainSfx('wrong_boing');
            setFeedback({
                text: `Whoa! Urutan gerbong belum tepat — jawaban benarnya: "${expectedText}"`,
                tone: 'wrong',
            });
            setWrongReveal({
                expected: expectedText,
                hint: currentQuestion.phonetic_hint || '',
            });
        }
    }, [currentQuestion, questions.length]);

    // Keyboard shortcuts: Esc = Pause, Backspace = undo last carriage, Enter = check or advance
    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                setPaused((p) => !p);
                return;
            }
            if (pausedRef.current || outcomeBanner) {
                return;
            }
            if (wrongReveal && e.key === 'Enter') {
                e.preventDefault();
                handleAdvanceAfterWrong();
                return;
            }
            if (e.key === 'Backspace' && placedIdsRef.current.length > 0 && !lockedRef.current) {
                e.preventDefault();
                handleDetachIndex(placedIdsRef.current.length - 1);
            } else if (e.key === 'Enter' && placedIdsRef.current.length > 0 && !lockedRef.current) {
                e.preventDefault();
                handleCheckSentence();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [outcomeBanner, wrongReveal, handleAdvanceAfterWrong, handleDetachIndex, handleCheckSentence]);

    // 60FPS Live 3D Pixar Nordic Snow Train Canvas Engine
    useEffect(() => {
        const cv = canvasRef.current;
        if (!cv) {
            return undefined;
        }
        const ctx = cv.getContext('2d');

        const imgBg = new Image();
        imgBg.src = TRAIN_ASSETS.bg;
        const imgLoco = new Image();
        imgLoco.src = TRAIN_ASSETS.loco;
        const imgWagons = TRAIN_ASSETS.wagons.map((u) => {
            const im = new Image();
            im.src = u;
            return im;
        });
        const imgPenHappy = new Image();
        imgPenHappy.src = TRAIN_ASSETS.penHappy;
        const imgPenOops = new Image();
        imgPenOops.src = TRAIN_ASSETS.penOops;

        const spawnSparks = (px, py, count, colors, speed = 130) => {
            const sim = simRef.current;
            for (let i = 0; i < count; i++) {
                const a = Math.random() * Math.PI * 2;
                const s = speed * (0.35 + Math.random() * 0.85);
                sim.sparks.push({
                    x: px,
                    y: py,
                    vx: Math.cos(a) * s,
                    vy: Math.sin(a) * s - 45,
                    col: colors[i % colors.length],
                    r: 3 + Math.random() * 4,
                    life: 0.55 + Math.random() * 0.5,
                    max: 1.0,
                    rot: Math.random() * 6,
                    snow: false,
                });
            }
        };

        const spawnBrakeJets = (x, y, dir) => {
            const sim = simRef.current;
            for (let i = 0; i < 12; i++) {
                sim.brakeJets.push({
                    x: x + (Math.random() - 0.5) * 14,
                    y: y + (Math.random() - 0.5) * 5,
                    vx: dir * (48 + Math.random() * 72),
                    vy: -(8 + Math.random() * 26),
                    r: 4 + Math.random() * 6,
                    life: 0.45 + Math.random() * 0.32,
                    max: 0.78,
                });
            }
        };

        const spawnConfetti = (W) => {
            const sim = simRef.current;
            sim.confetti = [];
            const cols = ['#fde047', '#fb7185', '#38bdf8', '#34d399', '#c084fc', '#fb923c'];
            for (let i = 0; i < 54; i++) {
                sim.confetti.push({
                    x: Math.random() * W,
                    y: -15 - Math.random() * 90,
                    vx: (Math.random() - 0.5) * 70,
                    vy: 58 + Math.random() * 88,
                    w: 6 + Math.random() * 4,
                    h: 3.5 + Math.random() * 3,
                    col: cols[i % cols.length],
                    rot: Math.random() * 6,
                    vr: (Math.random() - 0.5) * 8,
                    life: 3.8,
                });
            }
        };

        const drawStar = (cx, cy, r, rot, col) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(rot);
            ctx.fillStyle = col;
            ctx.beginPath();
            for (let i = 0; i < 5; i++) {
                const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
                const b = a + (2 * Math.PI) / 5;
                if (i === 0) {
                    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                } else {
                    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                }
                ctx.lineTo(Math.cos(b) * r * 0.44, Math.sin(b) * r * 0.44);
            }
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        };

        const drawSpinningSpokes = (cx, cy, r, ang, spokeCount, isBrass) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(ang);
            ctx.strokeStyle = isBrass ? 'rgba(69, 26, 3, 0.42)' : 'rgba(92, 38, 10, 0.36)';
            ctx.lineWidth = Math.max(1.2, r * 0.16);
            for (let i = 0; i < spokeCount; i++) {
                const a = (i * Math.PI * 2) / spokeCount;
                ctx.beginPath();
                ctx.moveTo(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22);
                ctx.lineTo(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76);
                ctx.stroke();
            }
            ctx.strokeStyle = isBrass ? 'rgba(254, 240, 138, 0.52)' : 'rgba(253, 230, 138, 0.45)';
            ctx.lineWidth = Math.max(1.0, r * 0.11);
            for (let i = 0; i < 2; i++) {
                const a = i * Math.PI + 0.25;
                ctx.beginPath();
                ctx.moveTo(Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24);
                ctx.lineTo(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74);
                ctx.stroke();
            }
            ctx.fillStyle = isBrass ? 'rgba(245, 196, 86, 0.82)' : 'rgba(217, 155, 68, 0.75)';
            ctx.beginPath();
            ctx.arc(0, 0, Math.max(1.8, r * 0.2), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        };

        const drawBridgeTrain = (toX, toY, dw, dh, uLead, carCount, t) => {
            const sim = simRef.current;
            ctx.save();
            ctx.beginPath();
            ctx.rect(toX(0.548), toY(0.42), dw * 0.31, dh * 0.26);
            ctx.clip();

            const drawPiece = (img, uPos, baseW, baseH, isLoco) => {
                if (uPos < -0.02 || uPos > 1.04) {
                    return;
                }
                const edgeFade = Math.max(0, Math.min(1, uPos / 0.08, (1.03 - uPos) / 0.08));
                if (edgeFade <= 0.01) {
                    return;
                }
                const pt = sampleBridge(uPos);
                const px = toX(pt.x);
                const py = toY(pt.y);
                const vx = -pt.dx;
                const vy = -pt.dy;
                const len = Math.hypot(vx, vy) || 1;
                const nx = vx / len;
                const ny = vy / len;

                const facingRight = vx >= 0;
                const foreshorten = Math.max(0.4, Math.abs(nx));
                const slopeAng = Math.atan2(ny, Math.abs(nx)) * (facingRight ? 1 : -1) * 0.58;
                const w = baseW * pt.sc * (dw / 1024);
                const h = baseH * pt.sc * (dw / 1024);
                const chug = Math.abs(Math.sin(t * 16 + uPos * 20)) * -1.1;

                ctx.save();
                ctx.globalAlpha = edgeFade;
                ctx.translate(px, py + chug);
                ctx.rotate(slopeAng);
                ctx.scale(facingRight ? -foreshorten : foreshorten, 1);
                ctx.fillStyle = 'rgba(30, 20, 14, 0.35)';
                ctx.beginPath();
                ctx.ellipse(0, 0, w * 0.44, 2.2, 0, 0, Math.PI * 2);
                ctx.fill();
                if (img.complete && img.naturalWidth) {
                    ctx.drawImage(img, -w * 0.5, -h + 1, w, h);
                }
                if (isLoco) {
                    const hg = ctx.createRadialGradient(
                        -w * 0.36,
                        -h * 0.68,
                        0.5,
                        -w * 0.36,
                        -h * 0.68,
                        w * 0.32
                    );
                    hg.addColorStop(0, 'rgba(254, 249, 195, 0.92)');
                    hg.addColorStop(1, 'rgba(253, 224, 71, 0)');
                    ctx.fillStyle = hg;
                    ctx.beginPath();
                    ctx.arc(-w * 0.36, -h * 0.68, w * 0.32, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();

                if (isLoco && edgeFade > 0.45 && Math.random() < 0.48) {
                    sim.steam.push({
                        x: px,
                        y: py - h * 0.95,
                        vx: -nx * 14 + (Math.random() - 0.5) * 6,
                        vy: -16 - Math.random() * 12,
                        r: 2.6 + pt.sc * 7,
                        star: Math.random() < 0.48,
                        ring: false,
                        life: 0.95,
                        max: 0.95,
                    });
                }
            };

            const visCars = Math.min(5, Math.max(1, carCount));
            const step = 0.068;
            for (let i = visCars - 1; i >= 0; i--) {
                drawPiece(imgWagons[i % imgWagons.length], uLead + step * (i + 1.25), 110, 61, false);
            }
            drawPiece(imgLoco, uLead, 200, 108, true);
            ctx.restore();
        };

        let rafId = 0;
        let last = performance.now();

        const loop = (now) => {
            const rawDt = Math.min(0.05, (now - last) / 1000);
            last = now;
            const dt = pausedRef.current ? 0 : rawDt;
            const sim = simRef.current;
            sim.t += dt;
            sim.stateT += dt;
            const t = sim.t;

            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const W = cv.clientWidth || 920;
            const H = cv.clientHeight || 540;
            if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
                cv.width = Math.round(W * dpr);
                cv.height = Math.round(H * dpr);
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            // Cover-fit math for k1_rem_bg.webp
            let dw = W;
            let dh = H;
            let ox = 0;
            let oy = 0;
            if (imgBg.complete && imgBg.naturalWidth) {
                const bgSc = Math.max(W / imgBg.naturalWidth, H / imgBg.naturalHeight) * 1.07;
                dw = imgBg.naturalWidth * bgSc;
                dh = imgBg.naturalHeight * bgSc;
                ox = (W - dw) * 0.5 + sim.camPanX;
                oy = (H - dh) * 0.66;
            }
            const toX = (nx) => ox + nx * dw;
            const toY = (ny) => oy + ny * dh;

            // Exact top edge of shiny gleaming front brass rail
            const railY = toY(0.793);

            // Dynamic responsive train sizing supporting 2 to 9+ carriages cleanly on the brass rails!
            const slotCount = Math.max(1, targetWordsRef.current.length);
            const designSpan = 202 + slotCount * 96.5 + 48;
            const trainScale = Math.min((W * 0.94) / designSpan, H / 410, 1.38);
            const locoW = 202 * trainScale;
            const locoH = locoW * (282 / 520);
            const wagW = 107 * trainScale;
            const wagH = wagW * (166 / 300);
            const wagGap = 96.5 * trainScale;
            const totalTrainPx = locoW * 0.942 + slotCount * wagGap;
            sim.stationX = Math.max(0.032, (W - totalTrainPx) * 0.5 / W);

            // Damped suspension springs
            if (dt > 0) {
                sim.locoPitchV += (-sim.locoPitch * 110 - sim.locoPitchV * 8.5) * dt;
                sim.locoPitch += sim.locoPitchV * dt;
                sim.locoRecoilV += (-sim.locoRecoil * 140 - sim.locoRecoilV * 11) * dt;
                sim.locoRecoil += sim.locoRecoilV * dt;
                sim.locoSquashX += (1 - sim.locoSquashX) * Math.min(1, dt * 10);
                sim.locoSquashY += (1 - sim.locoSquashY) * Math.min(1, dt * 10);

                sim.cars.forEach((car, i) => {
                    if (car.rollX > 0.5) {
                        const rollSpd = Math.max(250, car.rollX * 7.8);
                        car.rollX = Math.max(0, car.rollX - rollSpd * dt);
                        if (car.rollX <= 0.5 && !car.coupled) {
                            car.coupled = true;
                            car.rollX = 0;
                            car.bounceV = -95;
                            car.pitch = 0.085;
                            sim.locoRecoilV -= 36;
                            sim.locoPitchV -= 0.22;
                            sim.penHop = 0.34;
                            for (let k = 0; k < i; k++) {
                                sim.cars[k].bounceV -= 40;
                                sim.cars[k].pitch -= 0.038;
                            }
                            playTrainSfx('couple', i);
                            const wxHit = W * sim.trainX + locoW * 0.942 + i * wagGap;
                            spawnSparks(
                                wxHit + 4,
                                railY - wagH * 0.28,
                                12,
                                ['#fde047', '#ffffff', '#fbbf24', '#34d399'],
                                95
                            );
                        }
                    }
                    car.bounceV += (-car.bounceY * 185 - car.bounceV * 10.5) * dt;
                    car.bounceY += car.bounceV * dt;
                    car.pitch += (0 - car.pitch) * Math.min(1, dt * 10);
                    car.slack += (0 - car.slack) * Math.min(1, dt * 9);
                });

                if (sim.penHop > 0) {
                    sim.penHop = Math.max(0, sim.penHop - dt);
                }
                if (sim.whistlePulse > 0) {
                    sim.whistlePulse = Math.max(0, sim.whistlePulse - dt * 1.15);
                }
            }

            // State machine
            const prevTrainX = sim.trainX;
            let movingSpeed = 0;
            if (dt > 0) {
                if (sim.state === 'arrive_station') {
                    const dist = sim.trainX - sim.stationX;
                    const targetSpd = dist > 0.45 ? 0.68 : Math.max(0.065, Math.pow(Math.max(0, dist) / 0.45, 0.78) * 0.68);
                    sim.trainVx += (-targetSpd - sim.trainVx) * Math.min(1, dt * 6.5);
                    sim.trainX += sim.trainVx * dt;
                    movingSpeed = -sim.trainVx;
                    const targetCam = Math.max(-(dw - W) * 0.22, -dist * 75);
                    sim.camPanX += (targetCam - sim.camPanX) * dt * 2.5;

                    sim.chugClock += dt * (1.2 + movingSpeed * 4.8);
                    if (sim.chugClock >= 1 && dist > 0.14) {
                        sim.chugClock = 0;
                        playTrainSfx('chug', 0);
                    }

                    if (dist < 0.17 && !sim.brakeSteamed) {
                        sim.brakeSteamed = true;
                        sim.locoPitchV = -0.68;
                        sim.locoSquashX = 0.97;
                        sim.locoSquashY = 1.03;
                        playTrainSfx('brake');
                        spawnBrakeJets(W * sim.trainX + locoW * 0.36, railY - 11 * trainScale, -1);
                        spawnBrakeJets(W * sim.trainX + locoW * 0.36, railY - 11 * trainScale, 1);
                        spawnSparks(W * sim.trainX + locoW * 0.56, railY - 1, 7, ['#fde047', '#ffffff', '#fb923c'], 55);
                    }

                    if (dist <= 0.003) {
                        sim.trainX = sim.stationX;
                        sim.trainVx = 0;
                        sim.state = 'idle';
                        sim.stateT = 0;
                        sim.locoPitchV = 0.46;
                        sim.locoRecoilV = 22;
                        sim.penHop = 0.44;
                        playTrainSfx('bell');
                        setFeedback({
                            text: 'Ketuk balok kayu kata di bawah untuk menyambungkan gerbong kereta Penguin!',
                            tone: 'neutral',
                        });
                    }
                } else if (sim.state === 'win_whistle') {
                    const coil = Math.sin(Math.min(1, sim.stateT / 0.9) * Math.PI);
                    sim.locoRecoil = coil * 8.5;
                    sim.locoSquashX = 1 - coil * 0.035;
                    sim.locoSquashY = 1 + coil * 0.04;
                    const waveRate = Math.max(4.5, sim.cars.length * 1.15);
                    const waveIdx = Math.floor(sim.stateT * waveRate);
                    if (waveIdx >= 0 && waveIdx < sim.cars.length && Math.abs(sim.stateT * waveRate - waveIdx) < 0.16) {
                        sim.cars[waveIdx].bounceV = -88;
                    }
                    if (sim.stateT >= 0.96) {
                        sim.state = 'win_depart';
                        sim.stateT = 0;
                        sim.chugClock = 0;
                        sim.locoPitchV = 0.62;
                        playTrainSfx('brake');
                        spawnBrakeJets(W * sim.trainX + locoW * 0.36, railY - 11 * trainScale, 1);
                        spawnConfetti(W);
                    }
                } else if (sim.state === 'win_depart') {
                    const p = Math.min(1, sim.stateT / 1.1);
                    const speed = 0.1 + p * p * 0.9;
                    sim.trainX -= speed * dt;
                    movingSpeed = speed;
                    sim.cars.forEach((car, i) => {
                        const lag = Math.max(0, Math.min(1, (sim.stateT - i * 0.075) * 4));
                        car.slack = (1 - lag) * 7.5 + Math.sin(sim.stateT * 10 - i * 1.1) * (1.8 * speed);
                    });
                    sim.camPanX = Math.min((dw - W) * 0.42, sim.camPanX + speed * 42 * dt);
                    sim.chugClock += dt * (2.2 + speed * 5.6);
                    if (sim.chugClock >= 1) {
                        sim.chugClock = 0;
                        playTrainSfx('chug', Math.round(p * 4));
                    }

                    const exitLimit = -(totalTrainPx / W) - 0.08;
                    if (sim.trainX < exitLimit) {
                        sim.state = 'win_bridge';
                        sim.stateT = 0;
                        sim.bridgeU = 1.03;
                        playTrainSfx('distant_whistle');
                    }
                } else if (sim.state === 'win_bridge') {
                    const bridgeDur = sim.isFinalAfterBridge ? 2.1 : 1.55;
                    sim.bridgeU = 1.03 - (sim.stateT / bridgeDur) * 1.48;
                    sim.camPanX += (-(dw - W) * 0.25 - sim.camPanX) * dt * 2.0;
                    if (sim.bridgeU < 0.35 && Math.random() < 0.18) {
                        spawnSparks(
                            toX(0.74 + Math.random() * 0.14),
                            toY(0.34 + Math.random() * 0.12),
                            14,
                            ['#fde047', '#fb7185', '#38bdf8', '#34d399', '#ffffff'],
                            95
                        );
                    }
                    if (sim.stateT >= bridgeDur) {
                        if (sim.isFinalAfterBridge) {
                            sim.state = 'win_parade';
                            sim.stateT = 0;
                            sim.trainX = 1.12;
                            sim.trainVx = -0.78;
                            sim.brakeSteamed = false;
                            playTrainSfx('whistle');
                        } else {
                            // Advance smoothly to next sentence question!
                            setupQuestion(qIdxRef.current + 1, true);
                        }
                    }
                } else if (sim.state === 'win_parade') {
                    const dist = sim.trainX - sim.stationX;
                    const targetSpd = Math.min(0.88, Math.max(0.08, dist * 2.1));
                    sim.trainVx += (-targetSpd - sim.trainVx) * Math.min(1, dt * 7);
                    sim.trainX += sim.trainVx * dt;
                    movingSpeed = -sim.trainVx;
                    sim.camPanX += (0 - sim.camPanX) * dt * 2.4;
                    if (dist < 0.17 && !sim.brakeSteamed) {
                        sim.brakeSteamed = true;
                        sim.locoPitchV = -0.68;
                        playTrainSfx('brake');
                        spawnBrakeJets(W * sim.trainX + locoW * 0.36, railY - 11 * trainScale, -1);
                        spawnBrakeJets(W * sim.trainX + locoW * 0.36, railY - 11 * trainScale, 1);
                    }
                    if (dist <= 0.004) {
                        sim.trainX = sim.stationX;
                        sim.trainVx = 0;
                        sim.state = 'win_done';
                        sim.stateT = 0;
                        sim.locoPitchV = 0.48;
                        sim.penHop = 0.5;
                        playTrainSfx('win_fanfare');
                        spawnConfetti(W);
                        finalizeRoundSession(answersLogRef.current, scoreRef.current, correctRef.current);
                    }
                } else if (sim.state === 'win_done') {
                    sim.camPanX += (0 - sim.camPanX) * dt * 4;
                    if (Math.random() < 0.09) {
                        const lx = W * sim.trainX + locoW * 0.285;
                        spawnSparks(lx, railY - locoH * 0.92, 2, ['#fde047', '#ffffff', '#38bdf8', '#fb7185'], 85);
                    }
                } else if (sim.state === 'fail_oops') {
                    const decay = Math.max(0, 1 - sim.stateT / 1.5);
                    sim.locoRecoil = Math.sin(sim.stateT * 24) * 7 * decay;
                    sim.cars.forEach((car, i) => {
                        car.slack = Math.sin(sim.stateT * 24 - i * 0.7) * (i === sim.wrongIdx ? 7 : 3) * decay;
                    });
                } else {
                    sim.camPanX += (0 - sim.camPanX) * dt * 3;
                }

                // True zero-slip geometric wheel rotation
                const rolledPx = (sim.trainX - prevTrainX) * W;
                const bigR = Math.max(6, locoH * 0.13);
                const smallR = Math.max(4, locoH * 0.088);
                const carR = Math.max(4, wagH * 0.145);
                sim.wheelAngleBig += rolledPx / bigR;
                sim.wheelAngleSmall += rolledPx / smallR;
                sim.wheelAngleCar += rolledPx / carR;
            }

            // 1. NORDIC SNOW VILLAGE PANORAMA
            if (imgBg.complete && imgBg.naturalWidth) {
                ctx.drawImage(imgBg, ox, oy, dw, dh);
            }

            // 2. LIVING BACKGROUND DETAILS
            ctx.save();
            const sunPulse = 0.16 + Math.sin(t * 1.4) * 0.05;
            const sg = ctx.createRadialGradient(toX(0.92), toY(0.18), 12, toX(0.85), toY(0.24), dw * 0.45);
            sg.addColorStop(0, `rgba(255, 237, 213, ${sunPulse * 1.5})`);
            sg.addColorStop(0.5, `rgba(254, 215, 170, ${sunPulse * 0.7})`);
            sg.addColorStop(1, 'rgba(254, 215, 170, 0)');
            ctx.fillStyle = sg;
            ctx.fillRect(0, 0, W, H);
            ctx.restore();

            CHALET_WINDOWS.forEach(([wx, wy, ww], idx) => {
                const glow = 0.14 + Math.sin(t * 3.1 + idx * 1.3) * 0.07;
                const gx = toX(wx);
                const gy = toY(wy);
                const rad = Math.max(12, ww * dw * 1.15);
                const wg = ctx.createRadialGradient(gx, gy, 2, gx, gy, rad);
                wg.addColorStop(0, `rgba(254, 240, 138, ${glow})`);
                wg.addColorStop(1, 'rgba(251, 146, 60, 0)');
                ctx.fillStyle = wg;
                ctx.beginPath();
                ctx.arc(gx, gy, rad, 0, Math.PI * 2);
                ctx.fill();
            });

            FAIRY_LIGHTS.forEach(([fx, fy], idx) => {
                const tw = 0.45 + 0.55 * Math.sin(t * 4.2 + idx * 0.9);
                ctx.fillStyle = `rgba(254, 249, 195, ${0.4 + tw * 0.6})`;
                ctx.beginPath();
                ctx.arc(toX(fx), toY(fy), 1.5 + tw * 1.4, 0, Math.PI * 2);
                ctx.fill();
            });

            if (dt > 0 && Math.random() < 0.11) {
                sim.chimneySmoke.push({
                    x: toX(0.192),
                    y: toY(0.315),
                    vx: -8 - Math.random() * 10,
                    vy: -18 - Math.random() * 10,
                    r: 5 + Math.random() * 5,
                    life: 2.2,
                    max: 2.2,
                });
            }
            for (let i = sim.chimneySmoke.length - 1; i >= 0; i--) {
                const s = sim.chimneySmoke[i];
                if (dt > 0) {
                    s.x += s.vx * dt;
                    s.y += s.vy * dt;
                    s.r += 5.5 * dt;
                    s.life -= dt;
                }
                if (s.life <= 0) {
                    sim.chimneySmoke.splice(i, 1);
                    continue;
                }
                ctx.fillStyle = `rgba(255, 255, 255, ${(s.life / s.max) * 0.28})`;
                ctx.beginPath();
                ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
                ctx.fill();
            }

            // 2.5 SCENIC CURVED WOODEN TRESTLE BRIDGE CROSSING ON DEPARTURE
            if (sim.state === 'win_bridge') {
                drawBridgeTrain(toX, toY, dw, dh, sim.bridgeU, sim.cars.length, t);
            }

            // 3. DISTANT SNOW
            sim.snowLayers[0].forEach((s) => {
                if (dt > 0) {
                    s.y = (s.y + s.vy * dt) % 1;
                    s.x = (s.x + (Math.sin(t * 1.1 + s.sway) * 0.012 + movingSpeed * 0.14) * dt + 1) % 1;
                }
                ctx.fillStyle = `rgba(255,255,255,${s.a})`;
                ctx.beginPath();
                ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
                ctx.fill();
            });

            // 4. HERO FOREGROUND TRAIN ON GLEAMING BRASS RAILS
            const showHeroTrain = sim.state !== 'win_bridge';
            hitBoxesRef.current = [];
            if (showHeroTrain) {
                const locoLeft = W * sim.trainX + sim.locoRecoil;
                const railJointDip = movingSpeed > 0.03 ? Math.sin(sim.wheelAngleBig * 1.6) * 0.85 : 0;
                const idleBreathY = movingSpeed <= 0.03 ? Math.sin(t * 4.2) * 0.55 : 0;
                const chugY =
                    movingSpeed > 0.03
                        ? Math.abs(Math.sin(sim.wheelAngleBig * 1.2)) * -1.1 + railJointDip
                        : idleBreathY;
                const dynamicRock =
                    movingSpeed > 0.03 ? Math.sin(sim.wheelAngleBig * 0.85) * 0.015 : Math.sin(t * 2.1) * 0.005;
                const totalLocoPitch = sim.locoPitch + dynamicRock;
                const locoTop = railY - locoH + 2 + chugY;

                // Volumetric Golden Headlight Beam
                const hlX = locoLeft + locoW * 0.16;
                const hlY = locoTop + locoH * 0.295;
                ctx.save();
                const beamAlpha =
                    sim.state === 'win_depart' || sim.state === 'win_parade' ? 0.44 : 0.25 + Math.sin(t * 3) * 0.04;
                const bgGrad = ctx.createLinearGradient(hlX, hlY, hlX - 175 * trainScale, hlY + 35 * trainScale);
                bgGrad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
                bgGrad.addColorStop(0.55, `rgba(253, 224, 71, ${beamAlpha * 0.42})`);
                bgGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
                ctx.fillStyle = bgGrad;
                ctx.beginPath();
                ctx.moveTo(hlX, hlY - 6);
                ctx.lineTo(hlX - 175 * trainScale, hlY - 32 * trainScale);
                ctx.lineTo(hlX - 175 * trainScale, hlY + 52 * trainScale);
                ctx.lineTo(hlX, hlY + 8);
                ctx.closePath();
                ctx.fill();
                ctx.restore();

                // Contact shadows on rails
                ctx.save();
                ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
                ctx.beginPath();
                ctx.ellipse(locoLeft + locoW * 0.52, railY + 2, locoW * 0.47, 6.2, 0, 0, Math.PI * 2);
                ctx.fill();
                sim.cars.forEach((car, i) => {
                    const wx = locoLeft + locoW * 0.942 + i * wagGap + car.rollX + car.slack;
                    ctx.beginPath();
                    ctx.ellipse(wx + wagW * 0.5, railY + 2, wagW * 0.43, 5.2, 0, 0, Math.PI * 2);
                    ctx.fill();
                });
                ctx.restore();

                // Smokestack steam
                const stackX = locoLeft + locoW * 0.285;
                const stackY = locoTop + locoH * 0.05;
                const steamRate =
                    sim.state === 'win_depart' || sim.state === 'win_parade'
                        ? 0.78
                        : sim.state === 'win_whistle'
                          ? 0.62
                          : sim.state === 'fail_oops'
                            ? 0.32
                            : 0.18;
                if (dt > 0 && Math.random() < steamRate) {
                    const isDark = sim.state === 'fail_oops';
                    sim.steam.push({
                        x: stackX,
                        y: stackY,
                        vx: isDark ? (Math.random() - 0.5) * 28 : 34 + movingSpeed * 130 + Math.random() * 24,
                        vy: -(40 + Math.random() * 34),
                        r: (isDark ? 7 : 6.5) + Math.random() * 5,
                        star: !isDark && Math.random() < (sim.state.startsWith('win') ? 0.55 : 0.28),
                        ring: isDark,
                        life: 1.35,
                        max: 1.35,
                    });
                }
                if (dt > 0 && movingSpeed > 0.24 && Math.random() < 0.6) {
                    sim.sparks.push({
                        x: locoLeft + locoW * 0.08,
                        y: railY - 2,
                        vx: 30 + Math.random() * 58,
                        vy: -35 - Math.random() * 48,
                        col: '#ffffff',
                        r: 2.2 + Math.random() * 2.2,
                        life: 0.45,
                        max: 0.45,
                        rot: 0,
                        snow: true,
                    });
                }

                // Draw Dynamic N Wooden Carriages (or inviting empty dashed blueprint slots)
                const carR = Math.max(4, wagH * 0.145);
                for (let i = 0; i < slotCount; i++) {
                    const wxBase = locoLeft + locoW * 0.942 + i * wagGap;
                    const wyBase = railY - wagH + 2;
                    const car = sim.cars[i];

                    hitBoxesRef.current.push({
                        idx: i,
                        x: wxBase + 3,
                        y: wyBase,
                        w: wagW - 6,
                        h: wagH,
                    });

                    if (!car) {
                        if (sim.state === 'idle') {
                            const pulse = 0.55 + Math.sin(t * 4.2 + i * 0.9) * 0.25;
                            ctx.save();
                            ctx.fillStyle = `rgba(255, 251, 235, ${0.24 * pulse})`;
                            ctx.strokeStyle = `rgba(217, 119, 6, ${0.86 * pulse})`;
                            ctx.lineWidth = 2;
                            ctx.setLineDash([5, 4]);
                            ctx.beginPath();
                            ctx.roundRect(wxBase + 6, wyBase + 6, wagW - 12, wagH - 14, 10);
                            ctx.fill();
                            ctx.stroke();
                            ctx.setLineDash([]);
                            ctx.fillStyle = '#78350f';
                            ctx.font = `900 ${Math.max(10.5, Math.round(13 * trainScale))}px "Segoe UI", system-ui, sans-serif`;
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(`${i + 1}`, wxBase + wagW * 0.5, wyBase + wagH * 0.44);
                            ctx.restore();
                        }
                        continue;
                    }

                    const wx = wxBase + car.rollX + car.slack;
                    const isBad = sim.state === 'fail_oops' && i === sim.wrongIdx;
                    const waveRate = Math.max(4.5, sim.cars.length * 1.15);
                    const isWinPulse =
                        (sim.state === 'win_whistle' && Math.floor(sim.stateT * waveRate) === i) ||
                        sim.state === 'win_done';
                    const badWobble = isBad ? Math.sin(t * 36) * 4.2 : 0;
                    const badTilt = isBad ? Math.sin(t * 24) * 0.13 : 0;
                    const carRock = movingSpeed > 0.03 ? Math.sin(sim.wheelAngleBig * 1.0 + i * 1.3) * 0.018 : 0;
                    const wagChug =
                        movingSpeed > 0.03
                            ? Math.abs(Math.sin(sim.wheelAngleBig * 1.2 + i * 0.85)) * -1.1
                            : Math.sin(t * 4.2 + i * 0.7) * 0.45;
                    const wy = wyBase + car.bounceY + wagChug;
                    const carWheelAng = sim.wheelAngleCar - car.rollX / carR;

                    const wImg = imgWagons[i % imgWagons.length];
                    ctx.save();
                    ctx.translate(wx + wagW * 0.5 + badWobble, wy + wagH * 0.88);
                    ctx.rotate(car.pitch + carRock + badTilt);
                    ctx.translate(0, -wagH * 0.38);

                    if (isWinPulse) {
                        ctx.shadowColor = '#fde047';
                        ctx.shadowBlur = 14;
                    } else if (isBad) {
                        ctx.shadowColor = '#fb7185';
                        ctx.shadowBlur = 14;
                    }
                    if (wImg.complete && wImg.naturalWidth) {
                        ctx.drawImage(wImg, -wagW * 0.5, -wagH * 0.5, wagW, wagH);
                    }
                    ctx.shadowBlur = 0;

                    drawSpinningSpokes(-wagW * 0.265, wagH * 0.315, carR, carWheelAng, 4, false);
                    drawSpinningSpokes(wagW * 0.275, wagH * 0.315, carR, carWheelAng, 4, false);

                    // Auto-fit typography inside cream maple wooden plaque (even for long words like 'grandmother'!)
                    const maxPlaqueW = wagW * 0.53;
                    let fSize = Math.round(Math.min(19, Math.max(11, wagH * 0.29)));
                    ctx.font = `900 ${fSize}px "Segoe UI", system-ui, sans-serif`;
                    while (fSize > 9.5 && ctx.measureText(car.word).width > maxPlaqueW) {
                        fSize -= 0.8;
                        ctx.font = `900 ${fSize}px "Segoe UI", system-ui, sans-serif`;
                    }
                    ctx.fillStyle = isBad ? '#be123c' : '#451a03';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(car.word, wagW * 0.005, -wagH * 0.045);
                    ctx.restore();
                }

                // Draw 3D Maple & Brass Locomotive + Real 3D Penguin Conductor inside cab
                if (imgLoco.complete && imgLoco.naturalWidth) {
                    ctx.save();
                    const pivX = locoLeft + locoW * 0.56;
                    const pivY = railY;
                    ctx.translate(pivX, pivY);
                    ctx.rotate(totalLocoPitch);
                    const breathScale = movingSpeed <= 0.03 ? 1 + Math.sin(t * 4.2) * 0.009 : 1;
                    ctx.scale(sim.locoSquashX / breathScale, sim.locoSquashY * breathScale);
                    ctx.translate(-pivX, -pivY);

                    if (sim.state === 'win_whistle' || sim.state === 'win_done') {
                        ctx.shadowColor = '#fde047';
                        ctx.shadowBlur = 14;
                    }
                    ctx.drawImage(imgLoco, locoLeft, locoTop, locoW, locoH);
                    ctx.shadowBlur = 0;

                    const cabCx = locoLeft + locoW * 0.804;
                    const cabSillY = locoTop + locoH * 0.504;
                    const cabGlow = ctx.createRadialGradient(
                        cabCx,
                        cabSillY - 14 * trainScale,
                        3,
                        cabCx,
                        cabSillY - 14 * trainScale,
                        26 * trainScale
                    );
                    cabGlow.addColorStop(0, 'rgba(254, 240, 138, 0.54)');
                    cabGlow.addColorStop(1, 'rgba(254, 240, 138, 0)');
                    ctx.fillStyle = cabGlow;
                    ctx.beginPath();
                    ctx.arc(cabCx, cabSillY - 14 * trainScale, 26 * trainScale, 0, Math.PI * 2);
                    ctx.fill();

                    const pImg = sim.penMood === 'oops' ? imgPenOops : imgPenHappy;
                    if (pImg.complete && pImg.naturalWidth) {
                        const hopOffset = sim.penHop > 0 ? Math.sin((sim.penHop / 0.44) * Math.PI) * 10 * trainScale : 0;
                        const winBounce =
                            sim.state === 'win_done' || sim.state === 'win_whistle'
                                ? Math.abs(Math.sin(t * 7.5)) * 7.5 * trainScale
                                : 0;
                        const rideBob =
                            movingSpeed > 0.05
                                ? Math.sin(sim.wheelAngleBig * 1.2) * 2.2 * trainScale
                                : Math.sin(t * 3.4) * 1.6 * trainScale;
                        const idleSway = Math.sin(t * 3.4) * 0.065;
                        const oopsShake = sim.penMood === 'oops' ? Math.sin(t * 28) * 0.1 : 0;
                        const penH = (sim.penMood === 'oops' ? 80 : 72) * trainScale;
                        const penW = penH * (pImg.naturalWidth / pImg.naturalHeight);

                        ctx.save();
                        ctx.beginPath();
                        ctx.rect(
                            locoLeft + locoW * 0.52,
                            locoTop - 62 * trainScale,
                            locoW * 0.55,
                            cabSillY - (locoTop - 62 * trainScale)
                        );
                        ctx.clip();
                        ctx.translate(
                            cabCx,
                            cabSillY - hopOffset - winBounce + rideBob + (sim.penMood === 'oops' ? 21 : 24) * trainScale
                        );
                        ctx.rotate(idleSway + oopsShake - totalLocoPitch * 0.6);
                        ctx.drawImage(pImg, -penW * 0.5, -penH * 0.85, penW, penH);
                        ctx.restore();

                        ctx.strokeStyle = '#d4a24c';
                        ctx.lineWidth = 2.6 * trainScale;
                        ctx.lineCap = 'round';
                        ctx.beginPath();
                        ctx.moveTo(locoLeft + locoW * 0.725, cabSillY);
                        ctx.lineTo(locoLeft + locoW * 0.872, cabSillY);
                        ctx.stroke();

                        if (sim.state === 'fail_oops') {
                            for (let k = 0; k < 3; k++) {
                                const a = t * 6.5 + (k * Math.PI * 2) / 3;
                                drawStar(
                                    cabCx + Math.cos(a) * 24 * trainScale,
                                    cabSillY - 46 * trainScale + Math.sin(a) * 6,
                                    5.5 * trainScale,
                                    t * 4,
                                    k % 2 === 0 ? '#fde047' : '#fb7185'
                                );
                            }
                        }
                    }

                    // Antique-brass spinning spoked wheels + pumping brass piston rod
                    const w1x = locoLeft + locoW * 0.205;
                    const w1y = locoTop + locoH * 0.875;
                    const w1r = locoH * 0.088;
                    const w2x = locoLeft + locoW * 0.398;
                    const w2y = locoTop + locoH * 0.875;
                    const w2r = locoH * 0.088;
                    const d1x = locoLeft + locoW * 0.565;
                    const d1y = locoTop + locoH * 0.842;
                    const d1r = locoH * 0.13;
                    const d2x = locoLeft + locoW * 0.772;
                    const d2y = locoTop + locoH * 0.842;
                    const d2r = locoH * 0.13;

                    drawSpinningSpokes(w1x, w1y, w1r, sim.wheelAngleSmall, 6, true);
                    drawSpinningSpokes(w2x, w2y, w2r, sim.wheelAngleSmall, 6, true);
                    drawSpinningSpokes(d1x, d1y, d1r, sim.wheelAngleBig, 8, true);
                    drawSpinningSpokes(d2x, d2y, d2r, sim.wheelAngleBig, 8, true);

                    const cr = d1r * 0.45;
                    const cOffX = Math.cos(sim.wheelAngleBig) * cr;
                    const cOffY = Math.sin(sim.wheelAngleBig) * cr;
                    ctx.strokeStyle = 'rgba(69, 26, 3, 0.75)';
                    ctx.lineWidth = 4.2 * trainScale;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(d1x + cOffX, d1y + cOffY);
                    ctx.lineTo(d2x + cOffX, d2y + cOffY);
                    ctx.stroke();
                    ctx.strokeStyle = 'rgba(234, 186, 86, 0.92)';
                    ctx.lineWidth = 2.2 * trainScale;
                    ctx.beginPath();
                    ctx.moveTo(d1x + cOffX, d1y + cOffY);
                    ctx.lineTo(d2x + cOffX, d2y + cOffY);
                    ctx.stroke();
                    ctx.strokeStyle = 'rgba(217, 165, 70, 0.85)';
                    ctx.lineWidth = 1.8 * trainScale;
                    ctx.beginPath();
                    ctx.moveTo(locoLeft + locoW * 0.34, locoTop + locoH * 0.79);
                    ctx.lineTo(d1x + cOffX, d1y + cOffY);
                    ctx.stroke();
                    ctx.fillStyle = '#fef3c7';
                    ctx.beginPath();
                    ctx.arc(d1x + cOffX, d1y + cOffY, 2.3 * trainScale, 0, Math.PI * 2);
                    ctx.arc(d2x + cOffX, d2y + cOffY, 2.3 * trainScale, 0, Math.PI * 2);
                    ctx.fill();

                    if (sim.whistlePulse > 0.01) {
                        const whX = locoLeft + locoW * 0.618;
                        const whY = locoTop + locoH * 0.21;
                        ctx.strokeStyle = `rgba(254, 240, 138, ${sim.whistlePulse * 0.9})`;
                        ctx.lineWidth = 2.5;
                        const rr = (1 - sim.whistlePulse) * 44 * trainScale + 6;
                        ctx.beginPath();
                        ctx.arc(whX, whY, rr, 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(whX, whY, rr * 0.62, 0, Math.PI * 2);
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }

            // 5. STEAM, BRAKE JETS, PARALLAX SNOW, SPARKS & CONFETTI
            for (let i = sim.steam.length - 1; i >= 0; i--) {
                const s = sim.steam[i];
                if (dt > 0) {
                    s.x += s.vx * dt;
                    s.y += s.vy * dt;
                    s.r += 9.5 * dt;
                    s.life -= dt;
                }
                if (s.life <= 0) {
                    sim.steam.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.min(0.88, (s.life / s.max) * 0.9);
                if (s.star) {
                    drawStar(s.x, s.y, s.r * 0.65, t * 2.5 + i, '#fef08a');
                } else if (s.ring) {
                    ctx.strokeStyle = '#94a3b8';
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.ellipse(s.x, s.y, s.r * 0.85, s.r * 0.5, 0, 0, Math.PI * 2);
                    ctx.stroke();
                } else {
                    const g = ctx.createRadialGradient(s.x - s.r * 0.25, s.y - s.r * 0.25, 1, s.x, s.y, s.r);
                    g.addColorStop(0, '#ffffff');
                    g.addColorStop(0.7, '#fef9c3');
                    g.addColorStop(1, 'rgba(255,255,255,0)');
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }

            for (let i = sim.brakeJets.length - 1; i >= 0; i--) {
                const b = sim.brakeJets[i];
                if (dt > 0) {
                    b.x += b.vx * dt;
                    b.y += b.vy * dt;
                    b.vx *= 0.92;
                    b.r += 14 * dt;
                    b.life -= dt;
                }
                if (b.life <= 0) {
                    sim.brakeJets.splice(i, 1);
                    continue;
                }
                ctx.fillStyle = `rgba(255, 255, 255, ${(b.life / b.max) * 0.72})`;
                ctx.beginPath();
                ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
                ctx.fill();
            }

            for (let li = 1; li < 3; li++) {
                sim.snowLayers[li].forEach((s) => {
                    if (dt > 0) {
                        s.y = (s.y + s.vy * dt) % 1;
                        s.x = (s.x + (Math.sin(t * (1.2 + li * 0.4) + s.sway) * 0.016 + movingSpeed * 0.28 * li) * dt + 1) % 1;
                    }
                    ctx.fillStyle = `rgba(255,255,255,${s.a})`;
                    ctx.beginPath();
                    ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
                    ctx.fill();
                });
            }

            for (let i = sim.sparks.length - 1; i >= 0; i--) {
                const sp = sim.sparks[i];
                if (dt > 0) {
                    sp.x += sp.vx * dt;
                    sp.y += sp.vy * dt;
                    sp.vy += 210 * dt;
                    sp.rot += 5 * dt;
                    sp.life -= dt;
                }
                if (sp.life <= 0) {
                    sim.sparks.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.globalAlpha = Math.max(0, sp.life / sp.max);
                if (sp.snow) {
                    ctx.fillStyle = '#ffffff';
                    ctx.beginPath();
                    ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    drawStar(sp.x, sp.y, sp.r, sp.rot, sp.col);
                }
                ctx.restore();
            }

            for (let i = sim.confetti.length - 1; i >= 0; i--) {
                const c = sim.confetti[i];
                if (dt > 0) {
                    c.x += c.vx * dt;
                    c.y += c.vy * dt;
                    c.rot += c.vr * dt;
                    c.life -= dt;
                }
                if (c.life <= 0 || c.y > H + 20) {
                    sim.confetti.splice(i, 1);
                    continue;
                }
                ctx.save();
                ctx.translate(c.x, c.y);
                ctx.rotate(c.rot);
                ctx.fillStyle = c.col;
                ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
                ctx.restore();
            }

            rafId = requestAnimationFrame(loop);
        };

        rafId = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(rafId);
    }, [setupQuestion, finalizeRoundSession]);

    const handleCanvasClick = (e) => {
        if (paused || locked || outcomeBanner) {
            return;
        }
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) {
            return;
        }
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        for (const hb of hitBoxesRef.current) {
            if (mx >= hb.x && mx <= hb.x + hb.w && my >= hb.y && my <= hb.y + hb.h) {
                if (hb.idx < placedIdsRef.current.length) {
                    handleDetachIndex(hb.idx);
                }
                return;
            }
        }
    };

    const usedSet = useMemo(() => new Set(placedIds), [placedIds]);

    return (
        <div className={isFullscreen ? 'lp-fs-full w-full' : 'w-full'}>
            <svg width="0" height="0" className="absolute" aria-hidden="true">
                <defs>
                    <linearGradient id="lpStStarGrad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#fffbeb" />
                        <stop offset="45%" stopColor="#f59e0b" />
                        <stop offset="100%" stopColor="#b45309" />
                    </linearGradient>
                </defs>
            </svg>

            <div
                className={`relative w-full rounded-3xl overflow-hidden border-2 border-[#d97706]/90 bg-[#1e293b] shadow-[0_18px_46px_rgba(15,23,42,0.34)] select-none ${
                    isFullscreen ? 'min-h-[calc(100vh-106px)]' : 'min-h-[530px] sm:min-h-[580px]'
                }`}
            >
                <canvas
                    ref={canvasRef}
                    onClick={handleCanvasClick}
                    className="absolute inset-0 w-full h-full block cursor-pointer"
                />

                <div
                    className={`relative z-10 flex flex-col justify-between gap-2.5 sm:gap-3.5 p-3 sm:p-5 pointer-events-none ${
                        isFullscreen ? 'min-h-[calc(100vh-106px)]' : 'min-h-[530px] sm:min-h-[580px]'
                    }`}
                >
                    {/* ROW 1: Floating Maple-Brass HUD */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pointer-events-auto">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="lp-st-wood-pill inline-flex items-center gap-2 pl-2.5 pr-3.5 py-1 rounded-full border border-[#fde047]/80 text-[#fef9c3] text-xs sm:text-sm font-extrabold">
                                <span
                                    className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#ffffff] via-[#fde047] to-[#d97706] shadow-[0_0_8px_#fde047]"
                                    aria-hidden="true"
                                />
                                <span>Kereta Ekspres Salju</span>
                            </span>
                            <span className="lp-st-wood-pill px-3 py-1 rounded-full border border-white/25 text-white text-xs sm:text-sm font-bold tabular-nums">
                                {outcomeBanner ? `Benar ${correctCount}/${totalQ}` : `Kalimat ${qIdx + 1}/${totalQ}`}
                            </span>
                            {unit?.title && (
                                <span className="hidden md:inline-flex lp-st-wood-pill px-3 py-1 rounded-full border border-white/15 text-[#fef3c7] text-xs font-bold">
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
                            <span className="inline-flex items-center gap-1.5 pl-2 pr-3 py-1 rounded-full bg-gradient-to-b from-[#fef08a] via-[#facc15] to-[#eab308] border border-white/80 text-[#451a03] text-xs sm:text-sm font-black tabular-nums">
                                <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                        d="M12 2.2L14.9 8.1L21.4 9L16.7 13.6L17.8 20.1L12 17L6.2 20.1L7.3 13.6L2.6 9L9.1 8.1L12 2.2Z"
                                        fill="url(#lpStStarGrad)"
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
                                className="lp-st-wood-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#fde68a]/45 text-white text-xs sm:text-sm font-extrabold hover:brightness-110 cursor-pointer"
                            >
                                <span>{paused ? 'Lanjut' : 'Jeda'}</span>
                            </button>
                        </div>
                    </div>

                    {/* ROW 2: Opsi 1 — Top-Center Hero Maple Wooden Question Card */}
                    {!outcomeBanner && currentQuestion && (
                        <div className="w-full max-w-2xl mx-auto shrink-0 pointer-events-auto">
                            <div className="lp-st-sign-frame p-[2.5px] rounded-2xl shadow-[0_10px_28px_rgba(30,18,8,0.42)]">
                                <div className="rounded-[13.5px] bg-gradient-to-b from-[#fffdf7] to-[#fef3c7] border border-[#fcd34d] px-3.5 sm:px-5 py-2.5 sm:py-3 flex items-center gap-3 sm:gap-4">
                                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border-2 border-[#d97706] bg-white p-1 shrink-0 overflow-hidden shadow-xs">
                                        <IllustrationPlate
                                            name={currentQuestion.illustration_key || unit?.icon_key || 'book'}
                                            className="w-full h-full"
                                        />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="inline-block px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e] border border-[#f59e0b]/60 text-[10px] font-black uppercase tracking-wide">
                                                Susun Kalimat · {targetCount} Gerbong
                                            </span>
                                            {wrongReveal && isSpeechSupported() && (
                                                <button
                                                    type="button"
                                                    onClick={() => speakEnglish(wrongReveal.expected, { force: true })}
                                                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#eff6ff] hover:bg-[#dbeafe] border border-[#93c5fd] text-[#1d4ed8] text-[11px] font-extrabold cursor-pointer"
                                                >
                                                    <IconSpeaker className="w-3 h-3" />
                                                    <span>Dengar Jawaban</span>
                                                </button>
                                            )}
                                        </div>
                                        <h2 className="font-display text-base sm:text-xl font-bold text-[#451a03] leading-snug mt-0.5">
                                            {currentQuestion.prompt_id}
                                        </h2>
                                        <p
                                            className={`text-xs sm:text-sm font-bold leading-snug mt-0.5 ${
                                                feedback.tone === 'ok'
                                                    ? 'text-[#047857]'
                                                    : feedback.tone === 'wrong'
                                                      ? 'text-[#be123c]'
                                                      : feedback.tone === 'info'
                                                        ? 'text-[#b45309]'
                                                        : 'text-[#78350f]'
                                            }`}
                                        >
                                            {feedback.text}
                                        </p>
                                        {wrongReveal?.hint && (
                                            <p className="text-[11px] sm:text-xs font-semibold text-[#78350f]/90 mt-0.5">
                                                Petunjuk: {wrongReveal.hint}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ROW 3: Open Train Stage + Unobstructed Final Outcome Banner */}
                    <div className="relative flex-1 min-h-[175px] pointer-events-none">
                        {outcomeBanner && (
                            <div className="absolute top-2 left-0 right-0 z-30 flex justify-center px-2 pointer-events-none">
                                <div
                                    className={`lp-st-wood-pill lp-sr-card-drop pointer-events-auto rounded-2xl px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 w-full max-w-[660px] ${
                                        outcomeBanner.kind === 'WIN'
                                            ? 'border-2 border-[#fde047]'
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
                                                    ? 'TUUT-TUUUT! KERETA EKSPRES BERHASIL!'
                                                    : 'HAMPIR SAMPAI KE STASIUN!'}
                                            </div>
                                            <div className="text-sm sm:text-base font-extrabold text-white leading-snug">
                                                {outcomeBanner.kind === 'WIN'
                                                    ? 'Luar biasa! Kamu dan Penguin berhasil menyusun semua kalimat!'
                                                    : 'Kamu hebat! Yuk coba susun kereta kalimat lagi bareng Penguin!'}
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
                                            onClick={startFreshRound}
                                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border-0 border-b-[3px] text-white text-xs sm:text-sm font-black cursor-pointer whitespace-nowrap transition active:scale-95 ${
                                                outcomeBanner.kind === 'WIN'
                                                    ? 'bg-gradient-to-b from-[#fb923c] to-[#ea580c] border-b-[#9a3412] lp-sr-cta-win'
                                                    : 'bg-gradient-to-b from-[#38bdf8] to-[#2563eb] border-b-[#1e40af] lp-sr-cta-fail'
                                            }`}
                                        >
                                            <span>{outcomeBanner.kind === 'WIN' ? 'Main Lagi!' : 'Coba Lagi!'}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* ROW 4: Maple Wooden Word Tray Dock */}
                    {!outcomeBanner && (
                        <div className="w-full max-w-3xl mx-auto pointer-events-auto">
                            <div className="lp-st-tray rounded-2xl px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-center gap-2">
                                {wrongReveal ? (
                                    <button
                                        type="button"
                                        onClick={handleAdvanceAfterWrong}
                                        className="lp-st-whistle-btn inline-flex items-center gap-2 px-5 py-2 rounded-full font-display font-bold text-sm sm:text-base cursor-pointer"
                                    >
                                        <span>
                                            {qIdx + 1 < totalQ ? 'Lanjut Soal Berikutnya →' : 'Selesaikan Perjalanan →'}
                                        </span>
                                    </button>
                                ) : (
                                    <>
                                        {wordBank.map((tile) => {
                                            const isUsed = usedSet.has(tile.tileId);
                                            return (
                                                <button
                                                    key={`${roundKey}-${tile.tileId}`}
                                                    type="button"
                                                    disabled={isUsed || locked || placedIds.length >= targetCount}
                                                    onClick={() => handleAttachTile(tile)}
                                                    className={`lp-st-word-blk inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-display font-bold text-sm sm:text-base cursor-pointer transition ${
                                                        isUsed
                                                            ? 'opacity-30 scale-95 pointer-events-none'
                                                            : 'hover:-translate-y-0.5 active:translate-y-0.5'
                                                    }`}
                                                >
                                                    <span
                                                        className="w-2.5 h-2.5 rounded-full border border-white/85 shrink-0"
                                                        style={{ backgroundColor: tile.dot }}
                                                        aria-hidden="true"
                                                    />
                                                    <span>{tile.word}</span>
                                                </button>
                                            );
                                        })}

                                        <div className="flex items-center gap-1.5 pl-1">
                                            {placedIds.length > 0 && !locked && (
                                                <button
                                                    type="button"
                                                    onClick={handleClearPlaced}
                                                    title="Lepas semua gerbong"
                                                    className="px-3 py-1.5 rounded-full bg-[#451a03]/80 hover:bg-[#451a03] border border-[#fde68a]/45 text-[#fef3c7] text-xs font-extrabold cursor-pointer transition"
                                                >
                                                    Ulangi
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                disabled={locked || placedIds.length === 0}
                                                onClick={handleCheckSentence}
                                                className="lp-st-whistle-btn disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-display font-bold text-xs sm:text-sm cursor-pointer transition"
                                            >
                                                <span>Tiup Peluit &amp; Jalan!</span>
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* Pause Overlay */}
                {paused && (
                    <div className="absolute inset-0 z-40 bg-[#1a1008]/75 backdrop-blur-sm flex items-center justify-center p-4">
                        <div className="bg-white rounded-3xl border-2 border-[#fde68a] shadow-2xl p-6 max-w-sm w-full text-center space-y-4 lp-pop">
                            <div>
                                <span className="inline-block px-3 py-1 rounded-full bg-[#fef3c7] text-[#92400e] text-xs font-extrabold">
                                    Susun Kalimat · Kereta Ekspres Salju
                                </span>
                                <h3 className="font-display text-2xl font-bold text-[#16263E] mt-2">
                                    Permainan Dijeda
                                </h3>
                                <p className="text-sm text-[#43546D] mt-1">
                                    Ambil napas sebentar, lalu lanjutkan menyusun gerbong kata bersama Penguin Masinis!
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
                                    onClick={startFreshRound}
                                    className="lp-tile w-full py-2.5 rounded-xl font-display font-bold text-sm text-[#16263E] inline-flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <IconRefresh className="w-4 h-4" />
                                    <span>Ulangi Perjalanan</span>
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
