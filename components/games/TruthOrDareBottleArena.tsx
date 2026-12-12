'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Player, Question } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card3D } from '@/components/game/Card3D';
import { BOTTLE_SEAT_COLORS } from '@/lib/games/bottlePlayerSetup';
import {
  computePointerSpinTarget,
  computeRadialSeatPositions,
  getSeatIndexForRotation,
  selectNextPointerWinner,
  TruthOrDarePointerStyle,
} from '@/lib/games/bottleSpinMath';
import { quinticEaseOut } from '@/lib/games/spinnerMath';
import { sound } from '@/lib/audio/soundSynthesizer';
import { CheckCircle, Edit3, RotateCcw, SkipForward, Sparkles } from 'lucide-react';

export interface TruthOrDareBottleArenaProps {
  players: Player[];
  pointerStyle: TruthOrDarePointerStyle;
  onPointerStyleChange: (style: TruthOrDarePointerStyle) => void;
  selectedPlayerIndex: number;
  onSelectPlayerIndex: (index: number) => void;
  currentCard: Question | null;
  isFlipped: boolean;
  onChooseType: (type: 'truth' | 'dare') => void;
  onListenType: (type: 'truth' | 'dare') => void;
  onCompleteTurn: () => void;
  onSkipTurn: () => void;
  drawnCount: number;
  onResetDeck: () => void;
  onOpenEditPlayers: () => void;
  onBackToSetup: () => void;
  timerSeconds: number;
  labels: {
    backToSetup: string;
    skipQuestion: string;
    completedDare: string;
    revealQuestion: string;
    playerTurn: (name: string) => string;
  };
}

type ArenaPhase = 'ready' | 'spinning' | 'landed' | 'choosing';

const SPIN_DURATION_MS = 3000;

export const TruthOrDareBottleArena: React.FC<TruthOrDareBottleArenaProps> = ({
  players,
  pointerStyle,
  onPointerStyleChange,
  selectedPlayerIndex,
  onSelectPlayerIndex,
  currentCard,
  isFlipped,
  onChooseType,
  onListenType,
  onCompleteTurn,
  onSkipTurn,
  drawnCount,
  onResetDeck,
  onOpenEditPlayers,
  onBackToSetup,
  timerSeconds,
  labels,
}) => {
  const [phase, setPhase] = useState<ArenaPhase>('ready');
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [lastWinnerIndex, setLastWinnerIndex] = useState<number | null>(null);
  const [highlightedSeat, setHighlightedSeat] = useState<number | null>(null);

  const rafRef = useRef<number | null>(null);
  const rotationRef = useRef<number>(0);
  const landTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const seats = useMemo(() => computeRadialSeatPositions(players.length), [players.length]);
  const selectedPlayer = players[selectedPlayerIndex] || players[0];

  // Stop active animation/timers safely on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (landTimeoutRef.current) clearTimeout(landTimeoutRef.current);
    };
  }, []);

  // Clamp selectedPlayerIndex if players were removed mid-session
  useEffect(() => {
    if (selectedPlayerIndex >= players.length && players.length > 0) {
      onSelectPlayerIndex(0);
    }
  }, [players.length, selectedPlayerIndex, onSelectPlayerIndex]);

  const handleStartSpin = () => {
    if (phase === 'spinning' || players.length < 2) return;

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (landTimeoutRef.current) clearTimeout(landTimeoutRef.current);

    const targetIdx = selectNextPointerWinner(players.length, lastWinnerIndex);
    const spinPlan = computePointerSpinTarget({
      currentRotation: rotationRef.current,
      targetIndex: targetIdx,
      playerCount: players.length,
    });

    setPhase('spinning');
    setHighlightedSeat(null);
    sound.triggerHaptic(18);
    sound.playSpinStart();

    const startTime = performance.now();
    const startRot = spinPlan.startRotation;
    const deltaRot = spinPlan.targetRotation - startRot;
    let lastTickSeat = getSeatIndexForRotation(startRot, players.length);

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / SPIN_DURATION_MS);
      const eased = quinticEaseOut(progress);
      const currentAngle = startRot + deltaRot * eased;

      rotationRef.current = currentAngle;
      setRotationDeg(currentAngle);

      const currentSeat = getSeatIndexForRotation(currentAngle, players.length);
      if (currentSeat !== lastTickSeat) {
        lastTickSeat = currentSeat;
        if (progress < 0.96) {
          sound.playTick();
        }
      }

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        rotationRef.current = spinPlan.targetRotation;
        setRotationDeg(spinPlan.targetRotation);
        setLastWinnerIndex(spinPlan.targetIndex);
        setHighlightedSeat(spinPlan.targetIndex);
        onSelectPlayerIndex(spinPlan.targetIndex);
        setPhase('landed');
        sound.triggerHaptic([25, 40, 25]);
        sound.playChime();

        // Automatically advance smoothly to Truth/Dare choice if not manually cancelled/respun
        landTimeoutRef.current = setTimeout(() => {
          setPhase((prev) => (prev === 'landed' ? 'choosing' : prev));
        }, 1250);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const handleProceedToCard = () => {
    if (landTimeoutRef.current) clearTimeout(landTimeoutRef.current);
    sound.triggerHaptic(15);
    setPhase('choosing');
  };

  const handleBackToSpinner = () => {
    if (isFlipped) return;
    if (landTimeoutRef.current) clearTimeout(landTimeoutRef.current);
    setPhase('ready');
  };

  const handleAfterTurn = (action: 'complete' | 'skip') => {
    if (landTimeoutRef.current) clearTimeout(landTimeoutRef.current);
    if (action === 'complete') {
      onCompleteTurn();
    } else {
      onSkipTurn();
    }
    setPhase('ready');
  };

  const isCompactRing = players.length >= 8;

  // Phase 2: Selected Player Picks Truth or Dare Card
  if (phase === 'choosing' && selectedPlayer) {
    return (
      <div
        data-testid="bottle-card-phase"
        className="w-full flex-1 flex flex-col items-center justify-between space-y-3 sm:space-y-4 py-1 max-w-md mx-auto"
      >
        <div className="w-full flex items-center justify-between text-xs font-semibold px-1 gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenEditPlayers}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-500/20 border border-brand-400/40 text-brand-200 shadow-glow-brand min-w-0 max-w-[56%] hover:bg-brand-500/30 transition-colors"
            title="Edit Players"
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selectedPlayer.avatarColor || BOTTLE_SEAT_COLORS[0] }}
            />
            <span className="truncate">{labels.playerTurn(selectedPlayer.name)}</span>
            <Edit3 className="w-3 h-3 shrink-0 opacity-75" />
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-slate-300 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-surface-elevated border border-white/10">
              Score: <strong className="text-white font-mono">{selectedPlayer.score}</strong>
            </span>
            {!isFlipped ? (
              <button
                type="button"
                data-testid="return-to-spinner-btn"
                onClick={handleBackToSpinner}
                className="px-2.5 py-1 rounded-lg bg-surface-elevated hover:bg-surface-highlight border border-white/10 text-[11px] text-slate-200 hover:text-white transition-colors min-h-[30px]"
              >
                Re-Spin
              </button>
            ) : null}
          </div>
        </div>

        <div className="w-full flex-1 flex flex-col items-center justify-center my-auto py-0.5">
          <Card3D
            question={currentCard}
            isFlipped={isFlipped}
            onChooseType={onChooseType}
            onListenType={onListenType}
            timerSeconds={timerSeconds}
          />
        </div>

        <div className="w-full max-w-md space-y-2 pt-1 shrink-0">
          {isFlipped ? (
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              <Button
                variant="skip"
                size="lg"
                data-testid="bottle-skip-turn-btn"
                onClick={() => handleAfterTurn('skip')}
                className="w-full gap-1.5 px-3 text-xs sm:text-sm font-bold min-h-[46px] sm:min-h-[48px]"
              >
                <SkipForward className="w-4 h-4 shrink-0" />
                <span className="truncate">{labels.skipQuestion}</span>
              </Button>

              <Button
                variant="primary"
                size="lg"
                data-testid="bottle-complete-turn-btn"
                onClick={() => handleAfterTurn('complete')}
                className="w-full gap-1.5 px-3 text-xs sm:text-sm font-bold min-h-[46px] sm:min-h-[48px]"
              >
                <CheckCircle className="w-4 h-4 shrink-0 text-emerald-300" />
                <span className="truncate">{labels.completedDare}</span>
              </Button>
            </div>
          ) : (
            <p className="text-center text-xs text-slate-400 py-0.5">{labels.revealQuestion}</p>
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-500 px-1 pt-0.5">
            <span>{drawnCount} unique cards played</span>
            <button
              type="button"
              onClick={onResetDeck}
              className="flex items-center gap-1 hover:text-slate-300 transition-colors py-0.5 min-h-[28px]"
            >
              <RotateCcw className="w-3 h-3" /> Reshuffle Deck
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Phase 1: Circular Bottle / Arrow Tabletop Spinner
  return (
    <div
      data-testid="bottle-arena-stage"
      className="w-full flex-1 flex flex-col items-center justify-between space-y-4 py-2 max-w-lg mx-auto"
    >
      {/* Top Bar */}
      <div className="w-full flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-500/20 border border-brand-400/40 text-brand-200 text-xs font-bold">
          <Sparkles className="w-3.5 h-3.5 text-brand-300" />
          <span>{pointerStyle === 'bottle' ? 'Bottle Spin' : 'Arrow Spin'}</span>
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="bottle-edit-players-btn"
            onClick={onOpenEditPlayers}
            className="px-2.5 py-1.5 rounded-xl bg-brand-500/15 hover:bg-brand-500/25 border border-brand-400/30 text-xs font-semibold text-brand-200 hover:text-white transition-colors min-h-[36px] flex items-center gap-1"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Players ({players.length})</span>
          </button>
          <button
            type="button"
            data-testid="bottle-back-to-setup-btn"
            onClick={onBackToSetup}
            className="px-3 py-1.5 rounded-xl bg-surface-elevated hover:bg-surface-highlight border border-white/10 text-xs font-semibold text-slate-200 hover:text-white transition-colors min-h-[36px]"
          >
            {labels.backToSetup}
          </button>
        </div>
      </div>

      {/* Center Radial Tabletop */}
      <div className="relative w-full aspect-square max-w-[340px] sm:max-w-[420px] mx-auto select-none">
        {/* Decorative Tabletop Ring */}
        <div
          className="absolute inset-[13%] rounded-full border border-white/10 bg-surface-elevated/90 shadow-[inset_0_0_50px_rgba(139,92,246,0.16),0_18px_45px_rgba(0,0,0,0.55)]"
          aria-hidden="true"
        >
          <div className="absolute inset-4 rounded-full border border-dashed border-white/10" />
          <div className="absolute inset-[22%] rounded-full bg-canvas-base/80 border border-white/5" />
        </div>

        {/* Radial Player Seats */}
        {players.map((player, idx) => {
          const seat = seats[idx];
          if (!seat) return null;
          const isWinner = highlightedSeat === idx;
          const seatColor = player.avatarColor || BOTTLE_SEAT_COLORS[idx % BOTTLE_SEAT_COLORS.length];
          const initial = player.name.trim().charAt(0).toUpperCase() || `${idx + 1}`;

          return (
            <div
              key={player.id}
              data-testid={`bottle-seat-${idx}`}
              style={{
                left: `${seat.xPercent}%`,
                top: `${seat.yPercent}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center pointer-events-none"
            >
              <div
                className={`relative rounded-full flex items-center justify-center font-display font-extrabold text-white transition-all duration-300 shadow-md ${
                  isCompactRing
                    ? 'w-9 h-9 sm:w-11 sm:h-11 text-xs sm:text-sm'
                    : 'w-11 h-11 sm:w-14 sm:h-14 text-sm sm:text-base'
                } ${
                  isWinner
                    ? 'scale-115 ring-4 ring-truth-400 shadow-[0_0_24px_rgba(6,182,212,0.7)]'
                    : 'ring-2 ring-white/20'
                }`}
                style={{ backgroundColor: seatColor }}
              >
                {initial}
                {player.score > 0 ? (
                  <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-canvas-deep border border-brand-400/50 text-[9px] font-mono font-bold text-brand-200 leading-none">
                    {player.score}
                  </span>
                ) : null}
              </div>

              <span
                className={`mt-1 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold truncate max-w-[70px] sm:max-w-[92px] border transition-colors ${
                  isWinner
                    ? 'bg-truth-500 text-slate-950 border-truth-300 shadow-sm'
                    : 'bg-canvas-deep/90 text-slate-100 border-white/10'
                }`}
              >
                {player.name}
              </span>
            </div>
          );
        })}

        {/* Interactive Center Tap Target + Rotating Pointer (Bottle OR Arrow) */}
        <button
          type="button"
          onClick={handleStartSpin}
          disabled={phase === 'spinning'}
          aria-label={
            pointerStyle === 'bottle'
              ? 'Tap bottle to spin and select a player'
              : 'Tap arrow to spin and select a player'
          }
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[38%] h-[38%] rounded-full flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 disabled:cursor-wait z-20 group"
        >
          <div
            style={{ transform: `rotate(${rotationDeg}deg)` }}
            className="w-full h-full flex items-center justify-center will-change-transform"
          >
            {pointerStyle === 'bottle' ? (
              <svg
                data-testid="bottle-pointer-svg"
                viewBox="0 0 120 180"
                className="w-[74%] h-[94%] drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)] transition-transform group-hover:scale-105"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="todBottleGlass" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#0f766e" />
                    <stop offset="32%" stopColor="#14b8a6" />
                    <stop offset="55%" stopColor="#5eead4" stopOpacity="0.92" />
                    <stop offset="100%" stopColor="#115e59" />
                  </linearGradient>
                  <linearGradient id="todBottleLabel" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#f43f5e" />
                    <stop offset="100%" stopColor="#8b5cf6" />
                  </linearGradient>
                </defs>
                {/* Cap & cork tip pointing UP at 0 deg */}
                <rect x="48" y="6" width="24" height="12" rx="4" fill="#fbbf24" />
                <rect x="46" y="16" width="28" height="6" rx="2" fill="#f59e0b" />
                {/* Glass bottle silhouette */}
                <path
                  d="M47 22 L73 22 L74 52 C75 63 90 73 90 92 L90 154 C90 166 82 172 60 172 C38 172 30 166 30 154 L30 92 C30 73 45 63 46 52 Z"
                  fill="url(#todBottleGlass)"
                  stroke="#99f6e4"
                  strokeOpacity="0.65"
                  strokeWidth="2.5"
                />
                {/* Gloss specular highlight */}
                <path
                  d="M40 94 C40 80 48 72 50 56 L51 28"
                  fill="none"
                  stroke="#ffffff"
                  strokeOpacity="0.45"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                {/* Center party label */}
                <rect
                  x="38"
                  y="95"
                  width="44"
                  height="46"
                  rx="8"
                  fill="url(#todBottleLabel)"
                  stroke="#ffffff"
                  strokeOpacity="0.4"
                  strokeWidth="1.5"
                />
                <text
                  x="60"
                  y="115"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="11"
                  fontWeight="800"
                  letterSpacing="0.8"
                >
                  T & D
                </text>
                <circle cx="60" cy="129" r="4" fill="#ffffff" fillOpacity="0.85" />
              </svg>
            ) : (
              <svg
                data-testid="arrow-pointer-svg"
                viewBox="0 0 120 180"
                className="w-[74%] h-[94%] drop-shadow-[0_10px_18px_rgba(6,182,212,0.45)] transition-transform group-hover:scale-105"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="todArrowBeam" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#22d3ee" />
                    <stop offset="50%" stopColor="#8b5cf6" />
                    <stop offset="100%" stopColor="#f43f5e" />
                  </linearGradient>
                </defs>
                {/* Arrowhead pointing UP at 0 deg */}
                <path
                  d="M60 10 L96 58 L73 54 L73 142 L86 164 L60 152 L34 164 L47 142 L47 54 L24 58 Z"
                  fill="url(#todArrowBeam)"
                  stroke="#ffffff"
                  strokeOpacity="0.7"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
                {/* Center pivot hub */}
                <circle cx="60" cy="96" r="12" fill="#0f172a" stroke="#e2e8f0" strokeWidth="3" />
                <circle cx="60" cy="96" r="4.5" fill="#22d3ee" />
              </svg>
            )}
          </div>
        </button>
      </div>

      {/* Status / Action Area Below Circle */}
      <div className="w-full space-y-3">
        {phase === 'landed' && highlightedSeat !== null && players[highlightedSeat] ? (
          <div
            data-testid="selected-player-banner"
            className="p-4 rounded-2xl bg-brand-500/15 border border-truth-400/50 text-center space-y-3 animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="space-y-0.5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-truth-300">
                Selected Player
              </p>
              <p className="font-display font-extrabold text-xl text-white">
                {players[highlightedSeat].name}&apos;s Turn!
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="secondary"
                size="md"
                data-testid="respin-btn"
                onClick={handleStartSpin}
                className="min-h-[44px] font-bold"
              >
                Respin
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                data-testid="continue-to-card-btn"
                onClick={handleProceedToCard}
                className="min-h-[44px] font-bold"
              >
                Pick Truth / Dare →
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="primary"
            size="xl"
            data-testid="spin-pointer-btn"
            disabled={phase === 'spinning'}
            onClick={handleStartSpin}
            className="w-full min-h-[52px] font-display font-extrabold text-base tracking-wide shadow-glow-brand"
          >
            {phase === 'spinning'
              ? pointerStyle === 'bottle'
                ? 'Spinning Bottle...'
                : 'Spinning Arrow...'
              : pointerStyle === 'bottle'
                ? 'Tap or Spin the Bottle'
                : 'Tap or Spin the Arrow'}
          </Button>
        )}

        {/* Bottom Dock: Live Pointer Switcher (Bottle / Arrow) */}
        <div className="p-1.5 rounded-2xl bg-surface-elevated border border-white/10 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="dock-pointer-bottle"
            aria-pressed={pointerStyle === 'bottle'}
            disabled={phase === 'spinning'}
            onClick={() => {
              sound.triggerHaptic(10);
              onPointerStyleChange('bottle');
            }}
            className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              pointerStyle === 'bottle'
                ? 'bg-brand-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <span aria-hidden="true">🍾</span>
            <span>Bottle Spin</span>
          </button>

          <button
            type="button"
            data-testid="dock-pointer-arrow"
            aria-pressed={pointerStyle === 'arrow'}
            disabled={phase === 'spinning'}
            onClick={() => {
              sound.triggerHaptic(10);
              onPointerStyleChange('arrow');
            }}
            className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              pointerStyle === 'arrow'
                ? 'bg-brand-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <span aria-hidden="true">🎯</span>
            <span>Arrow Spin</span>
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
          <span>{drawnCount} unique cards played</span>
          <button
            type="button"
            onClick={onResetDeck}
            className="flex items-center gap-1 hover:text-slate-300 transition-colors py-0.5 min-h-[28px]"
          >
            <RotateCcw className="w-3 h-3" /> Reshuffle Deck
          </button>
        </div>
      </div>
    </div>
  );
};
