'use client';

import React, { useState, useEffect, useTransition, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Flame,
  HelpCircle,
  RotateCcw,
  SkipForward,
  CheckCircle,
  Plus,
  X,
  Volume2,
  Users,
  Settings,
  Trophy,
  Edit3,
  UserCheck,
  Sparkles,
  Check,
  Compass,
} from 'lucide-react';
import { Card3D } from '@/components/game/Card3D';
import { DareTimerRing } from '@/components/game/DareTimerRing';
import { AgeGateModal } from '@/components/game/AgeGateModal';
import { triggerConfetti } from '@/components/game/ConfettiCelebration';
import { TruthOrDareBottleSetup } from '@/components/games/TruthOrDareBottleSetup';
import { TruthOrDareBottleArena } from '@/components/games/TruthOrDareBottleArena';
import {
  addBottlePlayer,
  canStartBottleGame,
  removeBottlePlayer,
  updateBottlePlayerName,
} from '@/lib/games/bottlePlayerSetup';
import { TruthOrDarePointerStyle } from '@/lib/games/bottleSpinMath';
import { Button } from '@/components/ui/Button';
import { sound } from '@/lib/audio/soundSynthesizer';
import { speechService } from '@/lib/voice/speechService';
import { questionEngine } from '@/lib/questions/engine';
import { Question, CategoryId, Player } from '@/types';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { LanguageSelector } from '@/components/i18n/LanguageSelector';
import { setGameplayActive } from '@/lib/gameplay/gameplayState';
import {
  trackGameStarted,
  trackTruthSelected,
  trackDareSelected,
  trackRoomCreated,
  trackGameCompleted,
} from '@/lib/analytics/gtm';

function TruthOrDareInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCategory = (searchParams.get('category') as CategoryId) || 'classic-party';
  const shouldCreateRoom = searchParams.get('createRoom') === 'true';
  const { t, locale, isRTL } = useTranslation();

  // Game Setup States
  const [isPlaying, setIsPlaying] = useState(false);
  const [isHostingRoom, setIsHostingRoom] = useState(false);

  // Host Online Multiplayer Room handler
  const handleHostMultiplayer = async () => {
    setIsHostingRoom(true);
    sound.triggerHaptic(15);
    try {
      const res = await fetch('/api/rooms/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: 'truth-or-dare',
          categoryId: selectedCategory,
          hostName: players[0]?.name || 'Host',
          language: locale,
          timerSeconds,
        }),
      });
      const data = await res.json();
      if (data.success && data.roomCode) {
        trackRoomCreated({ game_type: 'truth-or-dare' });
        if (typeof window !== 'undefined') {
          const sessionPayload = JSON.stringify({
            roomId: data.roomId,
            roomCode: data.roomCode,
            playerId: data.hostPlayerId,
            sessionToken: data.sessionToken,
            playerName: players[0]?.name || 'Host',
          });
          localStorage.setItem(`playtruthndare_multiplayer_session_${data.roomCode}`, sessionPayload);
          localStorage.setItem(`asteria_multiplayer_session_${data.roomCode}`, sessionPayload);
        }
        sound.playChime();
        router.push(`/room/${data.roomCode}`);
      } else {
        setIsHostingRoom(false);
      }
    } catch {
      setIsHostingRoom(false);
    }
  };

  // If page was loaded directly with ?createRoom=true in URL, trigger room creation
  useEffect(() => {
    if (shouldCreateRoom && !isHostingRoom) {
      handleHostMultiplayer();
    }
  }, [shouldCreateRoom]);

  useEffect(() => {
    setGameplayActive(isPlaying);
    return () => {
      setGameplayActive(false);
    };
  }, [isPlaying]);
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>(initialCategory);
  const [playMode, setPlayMode] = useState<'classic' | 'bottle'>('classic');
  const [pointerStyle, setPointerStyle] = useState<TruthOrDarePointerStyle>('bottle');
  const [bottlePlayers, setBottlePlayers] = useState<Player[]>([]);
  const [timerSeconds, setTimerSeconds] = useState<number>(30);
  const [players, setPlayers] = useState<Player[]>([
    { id: 'p1', name: 'Player 1', score: 0, skips: 0 },
    { id: 'p2', name: 'Player 2', score: 0, skips: 0 },
  ]);

  // Preserve Spin the Bottle / Arrow player list, pointer style, and drawn deck history within session
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedPlayers = sessionStorage.getItem('playtruthndare_tod_bottle_players');
      if (savedPlayers) {
        const parsed = JSON.parse(savedPlayers);
        if (Array.isArray(parsed)) {
          setBottlePlayers(parsed);
        }
      }
      const savedStyle = sessionStorage.getItem('playtruthndare_tod_pointer_style');
      if (savedStyle === 'bottle' || savedStyle === 'arrow') {
        setPointerStyle(savedStyle);
      }
      const savedDrawn = sessionStorage.getItem('playtruthndare_tod_drawn_ids');
      if (savedDrawn) {
        const parsedDrawn = JSON.parse(savedDrawn);
        if (Array.isArray(parsedDrawn)) {
          setDrawnCardIds(parsedDrawn.filter((id): id is string => typeof id === 'string'));
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem('playtruthndare_tod_bottle_players', JSON.stringify(bottlePlayers));
    } catch {}
  }, [bottlePlayers]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem('playtruthndare_tod_pointer_style', pointerStyle);
    } catch {}
  }, [pointerStyle]);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [showAgeGate, setShowAgeGate] = useState(false);
  const [showManagePlayersModal, setShowManagePlayersModal] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editingPlayerNameInput, setEditingPlayerNameInput] = useState('');
  const [playerNameError, setPlayerNameError] = useState('');

  // If page was loaded directly with spicy-18 in URL query, verify age consent
  useEffect(() => {
    if (initialCategory === 'spicy-18') {
      if (typeof window !== 'undefined') {
        const isConfirmed =
          localStorage.getItem('playtruthndare_age_verified') === 'true' ||
          localStorage.getItem('asteria_age_verified') === 'true';
        if (!isConfirmed) {
          setShowAgeGate(true);
        }
      }
    }
  }, [initialCategory]);

  // Active Gameplay States
  const [activePlayerIndex, setActivePlayerIndex] = useState(0);
  const [currentCard, setCurrentCard] = useState<Question | null>(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [drawnCardIds, setDrawnCardIds] = useState<string[]>([]);
  const [isDeckExhausted, setIsDeckExhausted] = useState(false);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [categoryUnavailableNotice, setCategoryUnavailableNotice] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem('playtruthndare_tod_drawn_ids', JSON.stringify(drawnCardIds));
    } catch {}
  }, [drawnCardIds]);

  // Categories Metadata with Localized Names
  const categoriesList = [
    {
      id: 'classic-party' as CategoryId,
      name: t('categories.classicParty.name'),
      icon: '🎉',
      nsfw: false,
      count: t('categories.classicParty.count'),
    },
    {
      id: 'couples-flirty' as CategoryId,
      name: t('categories.couplesFlirty.name'),
      icon: '❤️',
      nsfw: false,
      count: t('categories.couplesFlirty.count'),
    },
    {
      id: 'teens-hangout' as CategoryId,
      name: t('categories.teensHangout.name'),
      icon: '🍕',
      nsfw: false,
      count: t('categories.teensHangout.count'),
    },
    {
      id: 'spicy-18' as CategoryId,
      name: t('categories.spicy18.name'),
      icon: '🌶️',
      nsfw: true,
      count: t('categories.spicy18.count'),
    },
    {
      id: 'family-kids' as CategoryId,
      name: t('categories.familyKids.name'),
      icon: '🌟',
      nsfw: false,
      count: t('categories.familyKids.count'),
    },
  ];

  // Handle Category Choice with Age Gate
  const handleSelectCategory = (catId: CategoryId) => {
    sound.triggerHaptic(15);
    if (catId === 'spicy-18') {
      const isConfirmed =
        localStorage.getItem('playtruthndare_age_verified') === 'true' ||
        localStorage.getItem('asteria_age_verified') === 'true';
      if (!isConfirmed) {
        setShowAgeGate(true);
        return;
      }
    }
    setSelectedCategory(catId);
  };

  const handleConfirmAge = () => {
    localStorage.setItem('playtruthndare_age_verified', 'true');
    localStorage.setItem('asteria_age_verified', 'true');
    setShowAgeGate(false);
    setSelectedCategory('spicy-18');
  };

  const activeRoster = playMode === 'bottle' ? bottlePlayers : players;
  const setActiveRoster = playMode === 'bottle' ? setBottlePlayers : setPlayers;

  // Add / Remove Players (works for both Classic and Bottle/Arrow rosters)
  const handleAddPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (playMode === 'bottle') {
      const result = addBottlePlayer(newPlayerName, bottlePlayers);
      if (result.error) {
        setPlayerNameError(result.error);
        sound.triggerHaptic(20);
        return;
      }
      setBottlePlayers(result.players);
      setNewPlayerName('');
      setPlayerNameError('');
      sound.triggerHaptic(15);
      return;
    }

    if (!newPlayerName.trim()) return;
    const newPlayer: Player = {
      id: 'p-' + Date.now(),
      name: newPlayerName.trim(),
      score: 0,
      skips: 0,
    };
    setPlayers([...players, newPlayer]);
    setNewPlayerName('');
    sound.triggerHaptic(15);
  };

  const handleRemovePlayer = (id: string) => {
    if (activeRoster.length <= 2) return;
    if (playMode === 'bottle') {
      setBottlePlayers(removeBottlePlayer(id, bottlePlayers));
    } else {
      setPlayers(players.filter((p) => p.id !== id));
    }
    sound.triggerHaptic(15);
  };

  const handleStartEditPlayer = (playerIdToEdit: string) => {
    const target = activeRoster.find((p) => p.id === playerIdToEdit);
    if (!target) return;
    setEditingPlayerId(target.id);
    setEditingPlayerNameInput(target.name);
    setPlayerNameError('');
    setShowManagePlayersModal(true);
    sound.triggerHaptic(10);
  };

  const handleSavePlayerName = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingPlayerId) return;

    if (playMode === 'bottle') {
      const result = updateBottlePlayerName(editingPlayerId, editingPlayerNameInput, bottlePlayers);
      if (result.error) {
        setPlayerNameError(result.error);
        sound.triggerHaptic(20);
        return;
      }
      setBottlePlayers(result.players);
      sound.playChime();
      sound.triggerHaptic(15);
      setEditingPlayerId(null);
      setEditingPlayerNameInput('');
      setPlayerNameError('');
      return;
    }

    const cleanName = editingPlayerNameInput.trim().replace(/\s+/g, ' ');
    if (!cleanName) {
      setPlayerNameError('Player name cannot be empty.');
      sound.triggerHaptic(20);
      return;
    }

    if (cleanName.length > 24) {
      setPlayerNameError('Player name must be 24 characters or less.');
      sound.triggerHaptic(20);
      return;
    }

    const isDuplicate = players.some(
      (p) => p.id !== editingPlayerId && p.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (isDuplicate) {
      setPlayerNameError('A player with this name already exists.');
      sound.triggerHaptic(20);
      return;
    }

    setPlayers((prev) =>
      prev.map((p) => (p.id === editingPlayerId ? { ...p, name: cleanName } : p))
    );
    sound.playChime();
    sound.triggerHaptic(15);
    setEditingPlayerId(null);
    setEditingPlayerNameInput('');
    setPlayerNameError('');
  };

  // Start Session (Classic Mode — keeps active session drawn history so questions never repeat)
  const handleStartGame = () => {
    sound.triggerHaptic(25);
    sound.playChime();
    setIsPlaying(true);
    setIsFlipped(false);
    setCurrentCard(null);
    setActivePlayerIndex(0);
    setIsDeckExhausted(false);
    setCategoryUnavailableNotice(null);
    trackGameStarted({
      game_id: 'truth-or-dare',
      game_name: 'Truth or Dare',
      mode: players.length > 1 ? 'pass_and_play' : 'solo',
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  // Start Session (Bottle / Arrow Spin Mode — keeps active session drawn history so questions never repeat)
  const handleStartBottleGame = () => {
    if (!canStartBottleGame(bottlePlayers)) return;
    sound.triggerHaptic(25);
    sound.playChime();
    setIsPlaying(true);
    setIsFlipped(false);
    setCurrentCard(null);
    setActivePlayerIndex(0);
    setIsDeckExhausted(false);
    setCategoryUnavailableNotice(null);
    trackGameStarted({
      game_id: 'truth-or-dare',
      game_name: pointerStyle === 'arrow' ? 'Truth or Dare (Arrow Spin)' : 'Truth or Dare (Spin the Bottle)',
      mode: 'pass_and_play',
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  // Pick Truth or Dare
  const handleChooseType = (type: 'truth' | 'dare', autoSpeak = false) => {
    sound.triggerHaptic(20);
    sound.playWhoosh();

    startTransition(() => {
      const { card, isExhausted } = questionEngine.drawNextCard({
        gameId: 'truth-or-dare',
        categoryId: selectedCategory,
        type,
        language: locale,
        drawnCardIds,
      });

      if (!card || isExhausted) {
        if (drawnCardIds.length === 0) {
          setCategoryUnavailableNotice(
            `No questions currently available in this category for ${locale.toUpperCase()}. Please choose another category.`
          );
        }
        setIsDeckExhausted(true);
        setShowSummaryModal(true);
        sound.playVictory();
        triggerConfetti();
        trackGameCompleted({
          game_id: 'truth-or-dare',
          rounds_played: drawnCardIds.length,
        });
        return;
      }

      setCategoryUnavailableNotice(null);
      setCurrentCard(card);
      setDrawnCardIds((prev) => (prev.includes(card.id) ? prev : [...prev, card.id]));
      setIsFlipped(true);

      if (type === 'truth') {
        trackTruthSelected({ category: selectedCategory, language: locale });
      } else {
        trackDareSelected({ category: selectedCategory, language: locale });
      }

      if (autoSpeak && card.prompt) {
        // Deliberate user action triggered via "Listen to Truth" or "Listen to Dare"
        speechService.speak({
          text: card.prompt,
          language: card.language_code || locale,
        });
      }
    });
  };

  // Complete Turn (Score Point)
  const handleCompleteTurn = () => {
    sound.triggerHaptic(20);
    sound.playChime();

    // Increment selected player score
    setActiveRoster((prev) =>
      prev.map((p, idx) => (idx === activePlayerIndex ? { ...p, score: p.score + 10 } : p))
    );

    advanceTurn();
  };

  // Skip / Veto Turn
  const handleSkipTurn = () => {
    sound.triggerHaptic(15);

    // Increment selected player skip count
    setActiveRoster((prev) =>
      prev.map((p, idx) => (idx === activePlayerIndex ? { ...p, skips: p.skips + 1 } : p))
    );

    advanceTurn();
  };

  const advanceTurn = () => {
    speechService.stop();
    setIsFlipped(false);
    setCurrentCard(null);
    if (playMode === 'classic') {
      setActivePlayerIndex((prev) => (prev + 1) % players.length);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Reshuffle / Reset Deck
  const handleResetSession = () => {
    sound.triggerHaptic(15);
    setDrawnCardIds([]);
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem('playtruthndare_tod_drawn_ids');
      } catch {}
    }
    setIsDeckExhausted(false);
    setShowSummaryModal(false);
    setIsFlipped(false);
    setCurrentCard(null);
  };

  const activePlayer = activeRoster[activePlayerIndex] || activeRoster[0] || players[0];

  return (
    <div className="w-full flex-1 flex flex-col items-center justify-start p-2.5 sm:p-4 md:p-8 max-w-4xl lg:max-w-5xl mx-auto">
      {/* Age Gate Modal */}
      <AgeGateModal
        isOpen={showAgeGate}
        onConfirm={handleConfirmAge}
        onCancel={() => setShowAgeGate(false)}
      />

      {/* =========================================================
          VIEW A: SETUP SCREEN (Before Game Starts)
         ========================================================= */}
      {!isPlaying ? (
        <div className="w-full max-w-2xl lg:max-w-3xl xl:max-w-4xl space-y-6 sm:space-y-7 my-auto py-4 sm:py-6">
          <div className="text-center space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest text-dare-400">
              Pass & Play Setup
            </span>
            <h1 className="font-display font-extrabold text-2xl sm:text-4xl md:text-5xl text-white heading-fluid-hero">
              {t('home.heroTitle')}
            </h1>
            <p className="text-xs md:text-sm text-slate-400 max-w-lg mx-auto">
              {t('home.heroSubtitle')}
            </p>
          </div>

          {/* Compact Game Setup Language Selector (Single-Row Dropdown) */}
          <div className="w-full">
            <LanguageSelector variant="gameSetup" />
          </div>

          {/* 0. Mode Selection: Classic Mode, Bottle Spin, Arrow Spin */}
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Select Game Mode:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              <button
                type="button"
                data-testid="mode-bottle-btn"
                aria-pressed={playMode === 'bottle' && pointerStyle === 'bottle'}
                onClick={() => {
                  sound.triggerHaptic(12);
                  setPlayMode('bottle');
                  setPointerStyle('bottle');
                }}
                className={`p-3.5 rounded-2xl border text-left transition-all flex items-start justify-between gap-2.5 ${
                  playMode === 'bottle' && pointerStyle === 'bottle'
                    ? 'bg-brand-500/20 border-brand-400 text-white shadow-glow-brand ring-1 ring-brand-400/40'
                    : 'bg-surface-elevated hover:bg-surface-highlight border-white/10 text-slate-300'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-truth-500/20 border border-truth-400/30 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-truth-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-display font-bold text-sm text-white">Bottle Spin</p>
                      <span className="px-1.5 py-0.5 rounded-full bg-brand-500/25 text-brand-300 text-[9px] font-extrabold uppercase">
                        New
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      Spin a glass bottle in the ring to pick who plays next.
                    </p>
                  </div>
                </div>
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                    playMode === 'bottle' && pointerStyle === 'bottle'
                      ? 'bg-brand-500 border-brand-400 text-white'
                      : 'border-slate-600'
                  }`}
                >
                  {playMode === 'bottle' && pointerStyle === 'bottle' && <Check className="w-2.5 h-2.5" />}
                </span>
              </button>

              <button
                type="button"
                data-testid="mode-arrow-btn"
                aria-pressed={playMode === 'bottle' && pointerStyle === 'arrow'}
                onClick={() => {
                  sound.triggerHaptic(12);
                  setPlayMode('bottle');
                  setPointerStyle('arrow');
                }}
                className={`p-3.5 rounded-2xl border text-left transition-all flex items-start justify-between gap-2.5 ${
                  playMode === 'bottle' && pointerStyle === 'arrow'
                    ? 'bg-brand-500/20 border-brand-400 text-white shadow-glow-brand ring-1 ring-brand-400/40'
                    : 'bg-surface-elevated hover:bg-surface-highlight border-white/10 text-slate-300'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-brand-500/20 border border-brand-400/30 flex items-center justify-center shrink-0">
                    <Compass className="w-4 h-4 text-brand-300" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm text-white">Arrow Spin</p>
                    <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      Spin a glowing arrow pointer around your player circle.
                    </p>
                  </div>
                </div>
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                    playMode === 'bottle' && pointerStyle === 'arrow'
                      ? 'bg-brand-500 border-brand-400 text-white'
                      : 'border-slate-600'
                  }`}
                >
                  {playMode === 'bottle' && pointerStyle === 'arrow' && <Check className="w-2.5 h-2.5" />}
                </span>
              </button>

              <button
                type="button"
                data-testid="mode-classic-btn"
                aria-pressed={playMode === 'classic'}
                onClick={() => {
                  sound.triggerHaptic(12);
                  setPlayMode('classic');
                }}
                className={`p-3.5 rounded-2xl border text-left transition-all flex items-start justify-between gap-2.5 ${
                  playMode === 'classic'
                    ? 'bg-brand-500/20 border-brand-400 text-white shadow-glow-brand ring-1 ring-brand-400/40'
                    : 'bg-surface-elevated hover:bg-surface-highlight border-white/10 text-slate-300'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-dare-500/20 border border-dare-400/30 flex items-center justify-center shrink-0">
                    <Flame className="w-4 h-4 text-dare-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm text-white">Classic Mode</p>
                    <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      Take sequential turns with 3D flip Truth or Dare cards.
                    </p>
                  </div>
                </div>
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                    playMode === 'classic'
                      ? 'bg-brand-500 border-brand-400 text-white'
                      : 'border-slate-600'
                  }`}
                >
                  {playMode === 'classic' && <Check className="w-2.5 h-2.5" />}
                </span>
              </button>
            </div>
          </div>

          {/* 1. Category Selection */}
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
              1. {t('game.selectCategory')}:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-2 sm:gap-2.5">
              {categoriesList.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`p-2.5 sm:p-3.5 rounded-2xl border text-left flex items-center gap-2.5 sm:gap-3 transition-all ${selectedCategory === cat.id
                    ? 'bg-brand-500/20 border-brand-400 text-white shadow-glow-brand'
                    : 'bg-surface-elevated hover:bg-surface-highlight border-white/10 text-slate-300'
                    }`}
                >
                  <span className="text-xl sm:text-2xl shrink-0">{cat.icon}</span>
                  <div className="overflow-hidden min-w-0">
                    <p className="font-bold text-xs truncate">{cat.name}</p>
                    <p className="text-[10px] text-slate-400 truncate">{cat.nsfw ? '18+ Mature' : 'All Ages'}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {playMode === 'classic' ? (
            <>
              {/* 2. Player Roster Management (Classic Mode — Preserved) */}
              <div className="space-y-3">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  2. {t('game.players')} ({players.length}):
                </label>

                {/* Chips List */}
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  {players.map((p) => (
                    <div
                      key={p.id}
                      className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-surface-highlight border border-white/10 text-xs font-semibold text-white max-w-full group hover:border-brand-500/40 transition-colors"
                    >
                      <span className="max-w-[110px] sm:max-w-[180px] truncate">{p.name}</span>
                      <button
                        type="button"
                        onClick={() => handleStartEditPlayer(p.id)}
                        className="text-slate-400 hover:text-brand-300 ml-0.5 shrink-0 p-0.5 rounded-lg hover:bg-white/5 transition-colors"
                        title={`Edit ${p.name}`}
                        aria-label={`Edit ${p.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {players.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePlayer(p.id)}
                          className="text-slate-400 hover:text-rose-400 shrink-0 p-0.5 rounded-lg hover:bg-white/5 transition-colors"
                          aria-label={`Remove ${p.name}`}
                          title={`Remove ${p.name}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Add Player Input Form */}
                <form onSubmit={handleAddPlayer} className="flex gap-1.5 sm:gap-2">
                  <input
                    type="text"
                    placeholder={t('game.playerNamePlaceholder')}
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    maxLength={20}
                    className="flex-1 min-w-0 h-10 sm:h-11 px-3 sm:px-4 rounded-xl bg-surface-elevated border border-white/10 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-400"
                  />
                  <Button type="submit" variant="secondary" size="md" className="gap-1 sm:gap-1.5 shrink-0 px-2.5 sm:px-4 text-xs font-semibold h-10 sm:h-11">
                    <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className="truncate">{t('game.addPlayer')}</span>
                  </Button>
                </form>
              </div>

              {/* 3. Dare Timer Settings */}
              <div className="space-y-3">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  3. {t('game.timerDuration')}:
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[0, 15, 30, 60].map((sec) => (
                    <button
                      key={sec}
                      onClick={() => setTimerSeconds(sec)}
                      className={`py-2.5 rounded-xl border text-xs font-bold transition-colors ${timerSeconds === sec
                        ? 'bg-brand-500 text-white border-brand-400'
                        : 'bg-surface-elevated text-slate-400 border-white/10 hover:text-white'
                        }`}
                    >
                      {sec === 0 ? 'Off' : `${sec}s`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Start CTA */}
              <div className="space-y-3 pt-1">
                <Button
                  data-testid="launch-game-btn"
                  variant="primary"
                  size="xl"
                  onClick={handleStartGame}
                  className="w-full text-lg font-bold"
                >
                  {t('game.launchGame')} →
                </Button>

                <div className="relative flex py-1 items-center">
                  <div className="flex-grow border-t border-white/10"></div>
                  <span className="flex-shrink mx-4 text-xs text-slate-500 uppercase tracking-wider">or play with remote friends</span>
                  <div className="flex-grow border-t border-white/10"></div>
                </div>

                <Button
                  variant="secondary"
                  size="lg"
                  onClick={handleHostMultiplayer}
                  disabled={isHostingRoom}
                  className="w-full font-bold"
                >
                  {isHostingRoom ? 'Creating Room...' : '🌐 Host Online Party Room →'}
                </Button>
              </div>
            </>
          ) : (
            <>
              {/* 2. Dare Timer Settings (Shared for Spin the Bottle) */}
              <div className="space-y-3">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  2. {t('game.timerDuration')}:
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[0, 15, 30, 60].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTimerSeconds(sec)}
                      className={`py-2.5 rounded-xl border text-xs font-bold transition-colors ${timerSeconds === sec
                        ? 'bg-brand-500 text-white border-brand-400'
                        : 'bg-surface-elevated text-slate-400 border-white/10 hover:text-white'
                        }`}
                    >
                      {sec === 0 ? 'Off' : `${sec}s`}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Dedicated Reusable Spin the Bottle / Arrow Player Setup */}
              <TruthOrDareBottleSetup
                players={bottlePlayers}
                onPlayersChange={setBottlePlayers}
                onStartGame={handleStartBottleGame}
                title={pointerStyle === 'arrow' ? 'Players Around the Arrow' : 'Players Around the Bottle'}
                subtitle={
                  pointerStyle === 'arrow'
                    ? 'Add 2 to 12 players to sit in the ring before spinning the arrow.'
                    : 'Add 2 to 12 players to sit in the ring before spinning the bottle.'
                }
                startButtonLabel={
                  pointerStyle === 'arrow'
                    ? 'Spin the Arrow — Start Game →'
                    : 'Spin the Bottle — Start Game →'
                }
              />
            </>
          )}
        </div>
      ) : playMode === 'bottle' ? (
        /* =========================================================
            VIEW B1: BOTTLE / ARROW SPIN INTERACTIVE ARENA
           ========================================================= */
        <TruthOrDareBottleArena
          players={bottlePlayers}
          pointerStyle={pointerStyle}
          onPointerStyleChange={setPointerStyle}
          selectedPlayerIndex={activePlayerIndex}
          onSelectPlayerIndex={setActivePlayerIndex}
          currentCard={currentCard}
          isFlipped={isFlipped}
          onChooseType={(type) => handleChooseType(type, false)}
          onListenType={(type) => handleChooseType(type, true)}
          onCompleteTurn={handleCompleteTurn}
          onSkipTurn={handleSkipTurn}
          drawnCount={drawnCardIds.length}
          onResetDeck={handleResetSession}
          onOpenEditPlayers={() => {
            setEditingPlayerId(null);
            setPlayerNameError('');
            setShowManagePlayersModal(true);
            sound.triggerHaptic(10);
          }}
          onBackToSetup={() => {
            speechService.stop();
            setIsFlipped(false);
            setCurrentCard(null);
            setIsPlaying(false);
            if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' });
          }}
          timerSeconds={timerSeconds}
          labels={{
            backToSetup: t('game.backToSetup'),
            skipQuestion: t('game.skipQuestion'),
            completedDare: t('game.completedDare'),
            revealQuestion: t('game.revealQuestion'),
            playerTurn: (name) => t('game.playerTurn', { name }),
          }}
        />
      ) : (
        /* =========================================================
            VIEW B: ACTIVE GAMEPLAY SCREEN (Distraction-Free)
           ========================================================= */
        <div className="w-full flex-1 flex flex-col items-center justify-between space-y-2 sm:space-y-4 py-0.5 sm:py-2 max-w-md mx-auto">
          {/* Header Bar: Turn & Progress Indicator */}
          <div className="w-full flex items-center justify-between text-xs font-semibold px-1 pt-0.5 sm:pt-1 gap-1.5 sm:gap-2 shrink-0">
            {/* Active Player Pill */}
            <button
              type="button"
              onClick={() => handleStartEditPlayer(activePlayer.id)}
              title="Click to edit current player name"
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 rounded-full bg-brand-500/20 border border-brand-400/40 text-brand-300 shadow-glow-brand min-w-0 flex-1 max-w-[48%] sm:max-w-[52%] hover:bg-brand-500/30 transition-colors cursor-pointer text-left group"
            >
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-400 shrink-0" />
              <span className="truncate">{t('game.playerTurn', { name: activePlayer.name })}</span>
              <Edit3 className="w-3 h-3 text-brand-400/70 group-hover:text-brand-300 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>

            {/* Score & Exit Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditingPlayerId(null);
                  setPlayerNameError('');
                  setShowManagePlayersModal(true);
                  sound.triggerHaptic(10);
                }}
                className="px-2 sm:px-2.5 py-1 rounded-lg bg-brand-500/15 hover:bg-brand-500/25 border border-brand-400/30 text-[10px] sm:text-xs text-brand-300 hover:text-white transition-colors min-h-[30px] flex items-center gap-1 font-semibold active:scale-95 shadow-sm"
                title="Edit Players"
              >
                <UserCheck className="w-3.5 h-3.5 text-brand-400 shrink-0" />
                <span>Edit Players</span>
              </button>
              <span className="text-slate-400 text-[10px] sm:text-xs font-medium px-2 py-1 rounded-lg bg-surface-elevated border border-white/5">
                Score: <strong className="text-white font-mono">{activePlayer.score}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' });
                }}
                className="px-2 sm:px-2.5 py-1 rounded-lg bg-surface-elevated hover:bg-surface-highlight border border-white/10 text-[10px] sm:text-xs text-slate-300 hover:text-white transition-colors min-h-[30px]"
              >
                {t('game.backToSetup')}
              </button>
            </div>
          </div>

          {/* Center 3D Flip Card */}
          <div className="w-full flex-1 flex flex-col items-center justify-center my-auto py-0.5">
            <Card3D
              question={currentCard}
              isFlipped={isFlipped}
              onChooseType={handleChooseType}
              onListenType={(type) => handleChooseType(type, true)}
              timerSeconds={timerSeconds}
            />
          </div>

          {/* Bottom Action Controls (Thumb Zone) */}
          <div className="w-full max-w-md space-y-2 pt-1 shrink-0">
            {isFlipped ? (
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <Button
                  variant="skip"
                  size="lg"
                  onClick={handleSkipTurn}
                  className="w-full gap-1 sm:gap-2 px-2 sm:px-4 text-xs sm:text-sm font-bold min-h-[46px] sm:min-h-[48px]"
                >
                  <SkipForward className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  <span className="truncate">{t('game.skipQuestion')}</span>
                </Button>

                <Button
                  variant="primary"
                  size="lg"
                  onClick={handleCompleteTurn}
                  className="w-full gap-1 sm:gap-2 px-2 sm:px-4 text-xs sm:text-sm font-bold min-h-[46px] sm:min-h-[48px]"
                >
                  <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 text-emerald-300" />
                  <span className="truncate">{t('game.completedDare')}</span>
                </Button>
              </div>
            ) : (
              <p className="text-center text-[11px] sm:text-xs text-slate-400 py-0.5">
                {t('game.revealQuestion')}
              </p>
            )}

            {/* Session Reset / Deck Count Bar */}
            <div className="flex items-center justify-between text-[11px] text-slate-500 px-1 pt-0.5">
              <span>{drawnCardIds.length} cards played</span>
              <button
                onClick={handleResetSession}
                className="flex items-center gap-1 hover:text-slate-300 transition-colors py-0.5 min-h-[28px]"
              >
                <RotateCcw className="w-3 h-3" /> Reshuffle Deck
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          SUMMARY MODAL: Deck Complete
         ========================================================= */}
      {showSummaryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-canvas-deep/85 backdrop-blur-md pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-in fade-in duration-200">
          <div className="w-full max-w-md p-5 sm:p-6 rounded-3xl bg-surface-elevated border border-white/10 text-center space-y-5 max-h-[calc(100dvh-2rem)] overflow-y-auto custom-scrollbar">
            <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-2xl bg-brand-500/10 border border-brand-400/30 flex items-center justify-center text-brand-400 shrink-0">
              <Trophy className="w-7 h-7 sm:w-8 sm:h-8" />
            </div>

            <div className="space-y-1">
              <h3 className="font-display font-extrabold text-xl sm:text-2xl text-white">
                {categoryUnavailableNotice ? 'Category Unavailable' : t('game.scoresTitle')}
              </h3>
              <p className="text-xs text-slate-400">
                {categoryUnavailableNotice || 'You’ve conquered all cards in this category deck without repetition!'}
              </p>
            </div>

            {/* Leaderboard Table */}
            {!categoryUnavailableNotice && (
              <div className="p-3.5 sm:p-4 rounded-2xl bg-canvas-base border border-white/5 space-y-2 text-left max-h-48 overflow-y-auto custom-scrollbar">
                <p className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Final Scores:</p>
                {activeRoster
                  .slice()
                  .sort((a, b) => b.score - a.score)
                  .map((p, idx) => (
                    <div key={p.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/5">
                      <span className="font-semibold text-white truncate max-w-[150px] sm:max-w-[200px]">
                        #{idx + 1} {p.name}
                      </span>
                      <span className="text-brand-400 font-mono font-bold shrink-0 ml-2">
                        {p.score} pts ({p.skips} skips)
                      </span>
                    </div>
                  ))}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              {!categoryUnavailableNotice && (
                <Button variant="primary" size="lg" onClick={handleResetSession} className="w-full min-h-[48px] font-bold">
                  {t('game.playAgain')}
                </Button>
              )}
              <Button
                variant={categoryUnavailableNotice ? 'primary' : 'secondary'}
                size={categoryUnavailableNotice ? 'lg' : 'md'}
                onClick={() => {
                  setShowSummaryModal(false);
                  setIsPlaying(false);
                }}
                className="w-full min-h-[44px]"
              >
                {categoryUnavailableNotice ? 'Choose Another Category' : t('game.backToSetup')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MANAGE / EDIT PLAYERS MODAL
         ========================================================= */}
      {showManagePlayersModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-canvas-deep/85 backdrop-blur-md pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-in fade-in duration-200">
          <div className="w-full max-w-md p-5 sm:p-6 rounded-3xl bg-surface-elevated border border-white/10 text-left space-y-4 max-h-[calc(100dvh-2rem)] overflow-y-auto custom-scrollbar shadow-elevation-3 relative">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-brand-500/20 text-brand-400 flex items-center justify-center border border-brand-400/30">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-base sm:text-lg text-white">
                    {editingPlayerId ? 'Edit Player Name' : 'Manage Players'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {editingPlayerId
                      ? 'Update the player name for this game session.'
                      : `${activeRoster.length} players currently in the game.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowManagePlayersModal(false);
                  setEditingPlayerId(null);
                  setPlayerNameError('');
                }}
                className="p-1 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* ERROR BANNER */}
            {playerNameError && (
              <div className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-300 text-xs font-semibold flex items-center justify-between">
                <span>{playerNameError}</span>
                <button
                  type="button"
                  onClick={() => setPlayerNameError('')}
                  className="p-0.5 text-rose-300 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* EDIT SINGLE PLAYER FORM */}
            {editingPlayerId ? (
              <form onSubmit={handleSavePlayerName} className="space-y-4 pt-1">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Player Name
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      autoFocus
                      maxLength={24}
                      value={editingPlayerNameInput}
                      onChange={(e) => {
                        setEditingPlayerNameInput(e.target.value);
                        if (playerNameError) setPlayerNameError('');
                      }}
                      placeholder="Enter player name..."
                      className="w-full h-11 px-3.5 pr-14 rounded-xl bg-canvas-base border border-white/10 text-white font-semibold text-sm placeholder:text-slate-500 focus:outline-none focus:border-brand-400 transition-colors"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-500">
                      {editingPlayerNameInput.length}/24
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => {
                      setEditingPlayerId(null);
                      setPlayerNameError('');
                    }}
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="flex-1 font-bold shadow-glow-brand"
                  >
                    Save Changes
                  </Button>
                </div>
              </form>
            ) : (
              /* PLAYER ROSTER LIST */
              <div className="space-y-3 pt-1">
                <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                  {activeRoster.map((p, idx) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-canvas-base border border-white/5 hover:border-white/10 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="w-6 h-6 rounded-lg bg-surface-highlight flex items-center justify-center text-[10px] font-mono font-bold text-slate-400 shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-bold text-white truncate">{p.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {p.score} pts • {p.skips} skips
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditPlayer(p.id)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-highlight hover:bg-brand-500/20 hover:text-brand-300 text-slate-300 text-xs font-semibold border border-white/5 transition-all"
                          title={`Edit ${p.name}`}
                        >
                          <Edit3 className="w-3 h-3 text-brand-400" />
                          <span>Edit</span>
                        </button>

                        {activeRoster.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemovePlayer(p.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                            title={`Remove ${p.name}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add new player inline */}
                <form onSubmit={handleAddPlayer} className="flex gap-2 pt-2 border-t border-white/5">
                  <input
                    type="text"
                    placeholder="Add new player..."
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    maxLength={24}
                    className="flex-1 h-10 px-3 rounded-xl bg-canvas-base border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-400"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    className="gap-1 px-3 text-xs font-semibold h-10 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </Button>
                </form>

                <div className="pt-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => setShowManagePlayersModal(false)}
                    className="w-full font-bold"
                  >
                    Done
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function TruthOrDareGameClient() {
  return (
    <Suspense
      fallback={
        <div className="w-full min-h-[680px] max-w-md mx-auto p-4 sm:p-6 rounded-3xl bg-surface-elevated/40 border border-white/5 animate-pulse space-y-6">
          <div className="space-y-2">
            <div className="h-4 w-32 bg-white/10 rounded-md" />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-16 bg-white/5 rounded-2xl" />
              <div className="h-16 bg-white/5 rounded-2xl" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-4 w-28 bg-white/10 rounded-md" />
            <div className="h-11 bg-white/5 rounded-xl" />
            <div className="h-11 bg-white/5 rounded-xl" />
          </div>
          <div className="h-12 bg-brand-500/20 rounded-2xl mt-6" />
        </div>
      }
    >
      <TruthOrDareInner />
    </Suspense>
  );
}
