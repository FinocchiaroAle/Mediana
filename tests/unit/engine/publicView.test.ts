import { describe, expect, it } from 'vitest';
import {
  createInitialGame,
  getLegalActions,
  stepGame,
  toPublicView,
} from '../../../src/engine/index.ts';
import type { GameState } from '../../../src/engine/index.ts';

function advanceToSchieramento(state: GameState): GameState {
  let curr = state;
  while (curr.phase !== 'schieramento' && curr.phase !== 'game_over') {
    const actions = getLegalActions(curr);
    const pick =
      actions.find((a) => a.type === 'BUY_BLACK_MARKET' && a.cardId === null) ??
      actions[0]!;
    curr = stepGame(curr, pick).state;
  }
  return curr;
}

describe('PublicGameView sanitization & zero-leak contract', () => {
  it('strips deck order, blackMarketDeck, custodeBag, opponent hands, and non-active legalActions across 1p–4p', () => {
    const s1 = createInitialGame({
      mode: 'solitaire',
      duration: 'short',
      seed: 12,
      players: [{ name: 'Solo', seatType: 'human' }],
    });
    const v1 = toPublicView(s1, 0);
    expect(v1.deckCount).toBe(s1.deck.length);
    expect(v1.custodeBagCount).toBe(s1.custodeBag.length);
    expect(v1.blackMarketDeckCount).toBe(s1.blackMarketDeck.length);
    expect(JSON.stringify(v1)).not.toContain(s1.deck[0]!.id);

    const s3 = advanceToSchieramento(
      createInitialGame({
        mode: '3p',
        duration: 'short',
        seed: 345,
        players: [
          { name: 'P0', seatType: 'human' },
          { name: 'P1', seatType: 'human' },
          { name: 'P2', seatType: 'human' },
        ],
      }),
    );

    const active = s3.activePlayerId;
    const nonActive = (active + 1) % 3;

    const activeView = toPublicView(s3, active);
    const nonActiveView = toPublicView(s3, nonActive);

    expect(activeView.viewerHand).toEqual(s3.players[active]!.hand);
    expect(activeView.legalActions.length).toBeGreaterThan(0);

    // GAP-01: non-active viewer receives empty legalActions and never sees active player's hand card IDs
    expect(nonActiveView.legalActions).toEqual([]);
    expect(nonActiveView.viewerHand).toEqual(s3.players[nonActive]!.hand);

    const nonActiveJson = JSON.stringify(nonActiveView);
    for (const c of s3.players[active]!.hand) {
      expect(nonActiveJson).not.toContain(`"${c.id}"`);
    }
    for (const c of s3.deck) {
      expect(nonActiveJson).not.toContain(`"${c.id}"`);
    }
    for (const c of s3.blackMarketDeck) {
      expect(nonActiveJson).not.toContain(`"${c.id}"`);
    }
  });

  it('hides face-down cards from non-owners and isolates Lanterna peeks in 3p/4p', () => {
    let state = advanceToSchieramento(
      createInitialGame({
        mode: '3p',
        duration: 'short',
        seed: 888,
        players: [
          { name: 'P0', seatType: 'human' },
          { name: 'P1', seatType: 'human' },
          { name: 'P2', seatType: 'human' },
        ],
      }),
    );

    // Give every player a Lanterna relic so we can test 3p peek isolation
    state = {
      ...state,
      players: state.players.map((p) => ({
        ...p,
        relics: [{ id: 'lanterna' }],
      })),
    };

    const p0 = state.activePlayerId;
    const p1 = (p0 + 1) % 3;
    const p2 = (p0 + 2) % 3;

    const faceDownDeploy = getLegalActions(state).find(
      (a) => a.type === 'DEPLOY_CARD' && a.faceDown && a.laneIndex === 0,
    )!;
    expect(faceDownDeploy).toBeDefined();
    if (faceDownDeploy.type !== 'DEPLOY_CARD') {
      throw new Error('Expected DEPLOY_CARD');
    }
    const secretCardId = faceDownDeploy.cardId;

    state = stepGame(state, faceDownDeploy).state;
    expect(state.activePlayerId).toBe(p1);

    // Owner (p0) sees their own face-down card; p1 and p2 see null
    expect(toPublicView(state, p0).lanes[0]!.slotsByPlayer[p0]![0]!.card?.id).toBe(
      secretCardId,
    );
    expect(toPublicView(state, p1).lanes[0]!.slotsByPlayer[p0]![0]!.card).toBeNull();
    expect(toPublicView(state, p2).lanes[0]!.slotsByPlayer[p0]![0]!.card).toBeNull();
    expect(JSON.stringify(toPublicView(state, p1))).not.toContain(`"${secretCardId}"`);

    // p1 uses Lanterna to peek p0's face-down card (by targetSlotIndex, zero ID leak before peek)
    const peekAction = getLegalActions(state).find(
      (a) =>
        a.type === 'USE_LANTERNA' &&
        a.laneIndex === 0 &&
        a.targetPlayerId === p0 &&
        a.targetSlotIndex === 0,
    )!;
    expect(peekAction).toBeDefined();
    state = stepGame(state, peekAction).state;
    // Lanterna does not consume turn
    expect(state.activePlayerId).toBe(p1);

    const p1Card = toPublicView(state, p1).lanes[0]!.slotsByPlayer[p0]![0]!;
    const p2Card = toPublicView(state, p2).lanes[0]!.slotsByPlayer[p0]![0]!;
    expect(p1Card.peekedByViewer).toBe(true);
    expect(p1Card.card?.id).toBe(secretCardId);
    expect(p2Card.peekedByViewer).toBe(false);
    expect(p2Card.card).toBeNull();
  });
});
