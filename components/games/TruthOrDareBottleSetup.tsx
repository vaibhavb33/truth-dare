'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Users,
  Plus,
  Edit3,
  Trash2,
  Check,
  X,
  AlertCircle,
  ShieldCheck,
  Play,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { sound } from '@/lib/audio/soundSynthesizer';
import { Player } from '@/types';
import { cn } from '@/lib/utils';
import {
  BOTTLE_MAX_NAME_LENGTH,
  BOTTLE_MAX_PLAYERS,
  BOTTLE_MIN_PLAYERS,
  BOTTLE_SEAT_COLORS,
  addBottlePlayer,
  canStartBottleGame,
  removeBottlePlayer,
  updateBottlePlayerName,
} from '@/lib/games/bottlePlayerSetup';

export interface TruthOrDareBottleSetupProps {
  players: Player[];
  onPlayersChange: (players: Player[]) => void;
  onStartGame?: () => void;
  minPlayers?: number;
  maxPlayers?: number;
  title?: string;
  subtitle?: string;
  startButtonLabel?: string;
  className?: string;
}

export function TruthOrDareBottleSetup({
  players,
  onPlayersChange,
  onStartGame,
  minPlayers = BOTTLE_MIN_PLAYERS,
  maxPlayers = BOTTLE_MAX_PLAYERS,
  title = 'Players Around the Bottle',
  subtitle = 'Add 2 to 12 players to sit in the ring before spinning.',
  startButtonLabel = 'Spin the Bottle — Start Game →',
  className,
}: TruthOrDareBottleSetupProps) {
  const [newPlayerName, setNewPlayerName] = useState('');
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const addInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!successMsg) return;
    const timer = setTimeout(() => setSuccessMsg(''), 2500);
    return () => clearTimeout(timer);
  }, [successMsg]);

  const isReadyToStart = canStartBottleGame(players, minPlayers, maxPlayers);
  const remainingNeeded = Math.max(0, minPlayers - players.length);

  const handleAddPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setShowClearConfirm(false);

    const res = addBottlePlayer(newPlayerName, players, maxPlayers);
    if (!res.success) {
      setErrorMsg(res.error || 'Could not add player.');
      sound.triggerHaptic(20);
      return;
    }

    onPlayersChange(res.players);
    setNewPlayerName('');
    setSuccessMsg(`Added ${res.player?.name} to the circle!`);
    sound.playChime();
    sound.triggerHaptic(10);
    addInputRef.current?.focus();
  };

  const handleStartEdit = (player: Player) => {
    setErrorMsg('');
    setShowClearConfirm(false);
    setEditingPlayerId(player.id);
    setEditingName(player.name);
    sound.triggerHaptic(10);
  };

  const handleSaveEdit = (playerId: string) => {
    setErrorMsg('');
    const res = updateBottlePlayerName(playerId, editingName, players);
    if (!res.success) {
      setErrorMsg(res.error || 'Invalid player name.');
      sound.triggerHaptic(20);
      return;
    }

    onPlayersChange(res.players);
    setEditingPlayerId(null);
    setEditingName('');
    setSuccessMsg('Player name updated!');
    sound.playChime();
    sound.triggerHaptic(10);
  };

  const handleCancelEdit = () => {
    setEditingPlayerId(null);
    setEditingName('');
    setErrorMsg('');
  };

  const handleRemovePlayer = (playerId: string) => {
    setErrorMsg('');
    setShowClearConfirm(false);
    if (editingPlayerId === playerId) {
      setEditingPlayerId(null);
      setEditingName('');
    }
    onPlayersChange(removeBottlePlayer(playerId, players));
    sound.triggerHaptic(15);
  };

  const handleConfirmClearAll = () => {
    setEditingPlayerId(null);
    setEditingName('');
    setErrorMsg('');
    setShowClearConfirm(false);
    onPlayersChange([]);
    setSuccessMsg('Player list cleared.');
    sound.triggerHaptic(15);
    addInputRef.current?.focus();
  };

  const handleStartClick = () => {
    if (!isReadyToStart) {
      setErrorMsg(`Please add at least ${minPlayers} valid players to start.`);
      sound.triggerHaptic(25);
      return;
    }
    setErrorMsg('');
    if (onStartGame) {
      onStartGame();
    }
  };

  return (
    <div
      data-testid="bottle-player-setup"
      className={cn(
        'w-full p-4 sm:p-6 rounded-3xl bg-surface-elevated border border-brand-500/25 shadow-elevation-2 space-y-4',
        className
      )}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-brand-400 shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-brand-300">
              {title}
            </h2>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            data-testid="bottle-player-count-badge"
            className={cn(
              'inline-flex items-center gap-1 text-[11px] font-mono px-2.5 py-1 rounded-full border',
              isReadyToStart
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            )}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isReadyToStart
                ? `${players.length} / ${maxPlayers} Ready`
                : `${players.length} / ${minPlayers} Min`}
            </span>
          </span>

          {players.length > 0 && !showClearConfirm && (
            <button
              type="button"
              data-testid="bottle-clear-all-btn"
              onClick={() => {
                setShowClearConfirm(true);
                setErrorMsg('');
                sound.triggerHaptic(10);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold text-rose-300 hover:text-white bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 transition-colors min-h-[30px]"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {/* Clear All Two-Step Confirmation */}
      {showClearConfirm && (
        <div
          data-testid="bottle-clear-confirm"
          role="region"
          aria-label="Confirm clear player list"
          className="p-3 rounded-2xl bg-rose-950/50 border border-rose-500/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 animate-fade-in"
        >
          <p className="text-xs font-semibold text-rose-200">
            Remove all {players.length} player{players.length === 1 ? '' : 's'} from the bottle ring?
          </p>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0">
            <button
              type="button"
              data-testid="bottle-cancel-clear-btn"
              onClick={() => setShowClearConfirm(false)}
              className="px-3 py-1.5 rounded-xl bg-surface-highlight hover:bg-white/10 text-slate-200 text-xs font-semibold border border-white/10 transition-colors min-h-[36px]"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="bottle-confirm-clear-btn"
              onClick={handleConfirmClearAll}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors min-h-[36px]"
            >
              Confirm Clear All
            </button>
          </div>
        </div>
      )}

      {/* Validation Error Alert */}
      {errorMsg && (
        <div
          data-testid="bottle-setup-error"
          role="alert"
          className="p-2.5 sm:p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs font-semibold flex items-center justify-between gap-2 animate-fade-in"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            aria-label="Dismiss error"
            className="p-1 text-rose-300 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Success Toast */}
      {successMsg && !errorMsg && (
        <div
          data-testid="bottle-setup-success"
          className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs font-semibold flex items-center justify-between gap-2 animate-fade-in"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            aria-label="Dismiss message"
            className="p-1 text-emerald-300 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Add Player Form */}
      <form onSubmit={handleAddPlayer} className="flex items-center gap-2">
        <input
          ref={addInputRef}
          type="text"
          data-testid="bottle-player-input"
          value={newPlayerName}
          onChange={(e) => {
            setNewPlayerName(e.target.value);
            if (errorMsg) setErrorMsg('');
          }}
          maxLength={BOTTLE_MAX_NAME_LENGTH + 4}
          placeholder={
            players.length >= maxPlayers
              ? `Max ${maxPlayers} players reached`
              : 'Enter player name (e.g. Maya)...'
          }
          disabled={players.length >= maxPlayers}
          aria-label="Player name"
          className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-canvas-base border border-white/15 text-xs sm:text-sm font-semibold text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-400 transition-colors disabled:opacity-50"
        />
        <Button
          type="submit"
          data-testid="bottle-add-player-btn"
          variant="primary"
          size="md"
          disabled={players.length >= maxPlayers}
          className="h-11 px-3.5 sm:px-5 shrink-0 text-xs sm:text-sm font-bold"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="hidden xs:inline">Add Player</span>
          <span className="xs:hidden">Add</span>
        </Button>
      </form>

      {/* Player Items List */}
      {players.length === 0 ? (
        <div
          data-testid="bottle-empty-roster"
          className="py-6 px-4 rounded-2xl bg-canvas-base/70 border border-dashed border-white/10 text-center space-y-1.5"
        >
          <p className="text-xs sm:text-sm font-bold text-slate-200">
            No players added yet
          </p>
          <p className="text-[11px] sm:text-xs text-slate-400">
            Add at least {minPlayers} players above to set up the bottle circle.
          </p>
        </div>
      ) : (
        <ul
          data-testid="bottle-player-list"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto custom-scrollbar pr-0.5"
        >
          {players.map((player, index) => {
            const isEditing = editingPlayerId === player.id;
            const seatColor =
              player.avatarColor ||
              BOTTLE_SEAT_COLORS[index % BOTTLE_SEAT_COLORS.length];

            return (
              <li
                key={player.id}
                data-testid="bottle-player-item"
                className="p-2.5 rounded-xl bg-canvas-base/85 border border-white/10 hover:border-brand-400/35 flex items-center justify-between gap-2 transition-colors min-h-[50px]"
              >
                {isEditing ? (
                  <div className="flex items-center gap-1.5 w-full">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="text"
                        autoFocus
                        data-testid="bottle-edit-input"
                        maxLength={BOTTLE_MAX_NAME_LENGTH}
                        value={editingName}
                        onChange={(e) => {
                          setEditingName(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEdit(player.id);
                          } else if (e.key === 'Escape') {
                            handleCancelEdit();
                          }
                        }}
                        aria-label={`Edit name for ${player.name}`}
                        className="w-full h-9 px-2.5 pr-11 rounded-lg bg-surface-highlight border border-brand-400 text-xs font-semibold text-white focus:outline-none"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none">
                        {editingName.length}/{BOTTLE_MAX_NAME_LENGTH}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="bottle-save-edit-btn"
                      onClick={() => handleSaveEdit(player.id)}
                      aria-label="Save player name"
                      title="Save"
                      className="h-9 px-2.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold flex items-center justify-center shrink-0"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      data-testid="bottle-cancel-edit-btn"
                      onClick={handleCancelEdit}
                      aria-label="Cancel editing"
                      title="Cancel"
                      className="h-9 px-2.5 rounded-lg bg-surface-highlight hover:bg-white/10 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-8 h-8 rounded-full flex items-center justify-center font-display font-extrabold text-xs text-white shrink-0 shadow-sm"
                        style={{ backgroundColor: seatColor }}
                        aria-hidden="true"
                      >
                        {player.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-xs sm:text-sm text-white truncate">
                          {player.name}
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          Seat #{index + 1}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid="bottle-edit-player-btn"
                        onClick={() => handleStartEdit(player)}
                        aria-label={`Edit ${player.name}`}
                        title={`Edit ${player.name}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-brand-300 hover:bg-brand-500/15 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="bottle-remove-player-btn"
                        onClick={() => handleRemovePlayer(player.id)}
                        aria-label={`Remove ${player.name}`}
                        title={`Remove ${player.name}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Minimum Players Guidance + Start Game CTA */}
      <div className="space-y-2.5 pt-1 border-t border-white/5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            {remainingNeeded > 0
              ? `Add ${remainingNeeded} more valid player${remainingNeeded === 1 ? '' : 's'} to start.`
              : `${players.length} players seated in the Spin the Bottle ring.`}
          </span>
          <span className="font-mono text-slate-500">2–{maxPlayers} Players</span>
        </div>

        {onStartGame && (
          <Button
            type="button"
            data-testid="bottle-start-game-btn"
            variant="primary"
            size="xl"
            onClick={handleStartClick}
            disabled={!isReadyToStart}
            className="w-full text-base sm:text-lg font-extrabold min-h-[52px]"
          >
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span>{startButtonLabel}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
