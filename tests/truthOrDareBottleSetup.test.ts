import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Player } from '@/types';
import {
  BOTTLE_MAX_NAME_LENGTH,
  BOTTLE_MAX_PLAYERS,
  BOTTLE_MIN_PLAYERS,
  addBottlePlayer,
  canStartBottleGame,
  normalizeBottlePlayerName,
  removeBottlePlayer,
  updateBottlePlayerName,
  validateBottlePlayerName,
} from '@/lib/games/bottlePlayerSetup';
import { TruthOrDareBottleSetup } from '@/components/games/TruthOrDareBottleSetup';

describe('Task 3: Spin the Bottle Player Setup Logic & Component', () => {
  // -------------------------------------------------------------------------
  // 1. PURE VALIDATION & ROSTER HELPERS
  // -------------------------------------------------------------------------
  describe('Pure Player Validation & Roster Helpers', () => {
    it('rejects blank, empty, and whitespace-only names', () => {
      const existing: Player[] = [{ id: '1', name: 'Alex', score: 0, skips: 0 }];
      expect(validateBottlePlayerName('', existing).valid).toBe(false);
      expect(validateBottlePlayerName('   ', existing).valid).toBe(false);
      expect(validateBottlePlayerName('\t\n', existing).valid).toBe(false);
      expect(validateBottlePlayerName('<b>   </b>', existing).valid).toBe(false);
    });

    it('normalizes extra internal whitespace and strips HTML tags', () => {
      expect(normalizeBottlePlayerName('  Alex   Rivera  ')).toBe('Alex Rivera');
      expect(normalizeBottlePlayerName('<script>alert(1)</script>Maya')).toBe('alert(1)Maya');
    });

    it('rejects duplicate player names case-insensitively and preserves self-name on edit', () => {
      const existing: Player[] = [
        { id: '1', name: 'Alex', score: 0, skips: 0 },
        { id: '2', name: 'Maya', score: 0, skips: 0 },
      ];

      expect(validateBottlePlayerName('alex', existing).valid).toBe(false);
      expect(validateBottlePlayerName('  MAYA ', existing).valid).toBe(false);
      // Editing player 1 to keep "Alex" or "ALEX" is valid
      expect(validateBottlePlayerName('ALEX', existing, '1').valid).toBe(true);
      // Editing player 1 to collide with player 2 ("Maya") is rejected
      expect(validateBottlePlayerName('maya', existing, '1').valid).toBe(false);
    });

    it('enforces maximum reasonable name length (24 characters)', () => {
      const existing: Player[] = [];
      const exact = 'A'.repeat(BOTTLE_MAX_NAME_LENGTH);
      const tooLong = 'A'.repeat(BOTTLE_MAX_NAME_LENGTH + 1);

      expect(validateBottlePlayerName(exact, existing).valid).toBe(true);
      expect(validateBottlePlayerName(tooLong, existing).valid).toBe(false);
    });

    it('enforces minimum 2 players and maximum 12 players', () => {
      expect(canStartBottleGame([])).toBe(false);
      expect(canStartBottleGame([{ id: '1', name: 'Alex' }])).toBe(false);
      expect(
        canStartBottleGame([
          { id: '1', name: 'Alex' },
          { id: '2', name: 'Maya' },
        ])
      ).toBe(true);

      let roster: Player[] = [];
      for (let i = 1; i <= BOTTLE_MAX_PLAYERS; i++) {
        const res = addBottlePlayer(`Player ${i}`, roster);
        expect(res.success).toBe(true);
        roster = res.players;
      }
      expect(roster.length).toBe(BOTTLE_MAX_PLAYERS);

      const overflow = addBottlePlayer('Player 13', roster);
      expect(overflow.success).toBe(false);
      expect(overflow.error).toContain(`Maximum ${BOTTLE_MAX_PLAYERS}`);
    });

    it('adds, edits, and removes players cleanly', () => {
      let roster: Player[] = [];
      const add1 = addBottlePlayer('Alex', roster);
      roster = add1.players;
      const add2 = addBottlePlayer('Maya', roster);
      roster = add2.players;
      expect(roster.map((p) => p.name)).toEqual(['Alex', 'Maya']);

      const editRes = updateBottlePlayerName(roster[0].id, 'Alexander', roster);
      expect(editRes.success).toBe(true);
      roster = editRes.players;
      expect(roster.map((p) => p.name)).toEqual(['Alexander', 'Maya']);

      roster = removeBottlePlayer(roster[1].id, roster);
      expect(roster.map((p) => p.name)).toEqual(['Alexander']);
      expect(canStartBottleGame(roster, BOTTLE_MIN_PLAYERS)).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // 2. INTERACTIVE COMPONENT BEHAVIOR (jsdom + @testing-library/react)
  // -------------------------------------------------------------------------
  describe('TruthOrDareBottleSetup Component', () => {
    function ControlledHarness({ initial = [] as Player[], onStart = () => {} }) {
      const [players, setPlayers] = React.useState<Player[]>(initial);
      return React.createElement(TruthOrDareBottleSetup, {
        players,
        onPlayersChange: setPlayers,
        onStartGame: onStart,
      });
    }

    beforeEach(() => {
      document.body.innerHTML = '';
    });

    it('adds valid players, prevents blank and duplicate entries, and enables Start Game at 2+ players', () => {
      let started = false;
      render(
        React.createElement(ControlledHarness, {
          onStart: () => {
            started = true;
          },
        })
      );

      const input = screen.getByTestId('bottle-player-input') as HTMLInputElement;
      const addBtn = screen.getByTestId('bottle-add-player-btn');
      const startBtn = screen.getByTestId('bottle-start-game-btn') as HTMLButtonElement;

      // Initially 0 players -> Start Game disabled
      expect(startBtn.disabled).toBe(true);

      // Try blank whitespace submit
      fireEvent.change(input, { target: { value: '   ' } });
      fireEvent.click(addBtn);
      expect(screen.getByTestId('bottle-setup-error').textContent).toContain('valid player name');

      // Add Player 1 ("Alex")
      fireEvent.change(input, { target: { value: 'Alex' } });
      fireEvent.click(addBtn);
      expect(screen.getAllByTestId('bottle-player-item')).toHaveLength(1);
      // Still disabled with 1 player
      expect(startBtn.disabled).toBe(true);

      // Try duplicate ("alex")
      fireEvent.change(input, { target: { value: 'alex' } });
      fireEvent.click(addBtn);
      expect(screen.getByTestId('bottle-setup-error').textContent).toContain('already in the player list');
      expect(screen.getAllByTestId('bottle-player-item')).toHaveLength(1);

      // Add Player 2 ("Maya")
      fireEvent.change(input, { target: { value: 'Maya' } });
      fireEvent.click(addBtn);
      expect(screen.getAllByTestId('bottle-player-item')).toHaveLength(2);
      expect(startBtn.disabled).toBe(false);

      fireEvent.click(startBtn);
      expect(started).toBe(true);
    });

    it('supports inline editing and removing players with validation', () => {
      render(
        React.createElement(ControlledHarness, {
          initial: [
            { id: 'bp-1', name: 'Alex', score: 0, skips: 0 },
            { id: 'bp-2', name: 'Maya', score: 0, skips: 0 },
          ],
        })
      );

      const editBtns = screen.getAllByTestId('bottle-edit-player-btn');
      fireEvent.click(editBtns[0]);

      const editInput = screen.getByTestId('bottle-edit-input') as HTMLInputElement;
      // Try colliding with Maya
      fireEvent.change(editInput, { target: { value: 'Maya' } });
      fireEvent.click(screen.getByTestId('bottle-save-edit-btn'));
      expect(screen.getByTestId('bottle-setup-error').textContent).toContain('already in the player list');

      // Save valid rename
      fireEvent.change(editInput, { target: { value: 'Jordan' } });
      fireEvent.click(screen.getByTestId('bottle-save-edit-btn'));
      expect(screen.getByText('Jordan')).toBeTruthy();

      // Remove Maya -> drops to 1 player -> Start Game becomes disabled again
      const removeBtns = screen.getAllByTestId('bottle-remove-player-btn');
      fireEvent.click(removeBtns[1]);
      expect(screen.getAllByTestId('bottle-player-item')).toHaveLength(1);
      expect((screen.getByTestId('bottle-start-game-btn') as HTMLButtonElement).disabled).toBe(true);
    });

    it('provides Clear All with two-step confirmation before emptying roster', () => {
      render(
        React.createElement(ControlledHarness, {
          initial: [
            { id: 'bp-1', name: 'Alex', score: 0, skips: 0 },
            { id: 'bp-2', name: 'Maya', score: 0, skips: 0 },
            { id: 'bp-3', name: 'Jordan', score: 0, skips: 0 },
          ],
        })
      );

      // Click Clear All -> shows confirmation dialog without deleting yet
      fireEvent.click(screen.getByTestId('bottle-clear-all-btn'));
      expect(screen.getByTestId('bottle-clear-confirm')).toBeTruthy();
      expect(screen.getAllByTestId('bottle-player-item')).toHaveLength(3);

      // Cancel preserves roster
      fireEvent.click(screen.getByTestId('bottle-cancel-clear-btn'));
      expect(screen.queryByTestId('bottle-clear-confirm')).toBeNull();
      expect(screen.getAllByTestId('bottle-player-item')).toHaveLength(3);

      // Confirm Clear All empties list
      fireEvent.click(screen.getByTestId('bottle-clear-all-btn'));
      fireEvent.click(screen.getByTestId('bottle-confirm-clear-btn'));
      expect(screen.queryAllByTestId('bottle-player-item')).toHaveLength(0);
      expect(screen.getByTestId('bottle-empty-roster')).toBeTruthy();
      expect((screen.getByTestId('bottle-start-game-btn') as HTMLButtonElement).disabled).toBe(true);
    });
  });
});
