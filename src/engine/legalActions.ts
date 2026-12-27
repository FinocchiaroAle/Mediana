import {
  MAX_HAND_SIZE,
  MAX_OPEN_BET,
  MAX_RAISE_AMOUNT,
  MAX_SLOTS_DEFAULT,
  MAX_SLOTS_STRETTOIA,
  getDeployCost,
} from './constants.ts';
import { canPlayerOpenLane, getHighestBet } from './betting.ts';
import type { Card, GameAction, GameState, PlayerState } from './types.ts';

function sortCandidatesCanonical(cards: readonly Card[]): readonly Card[] {
  return cards.slice().sort((a, b) => {
    const ka = a.kind === 'standard' ? 0 : 1;
    const kb = b.kind === 'standard' ? 0 : 1;
    if (ka !== kb) {
      return ka - kb;
    }
    if (a.value !== b.value) {
      return a.value - b.value;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function buildDualUseOptions(
  hand: readonly Card[],
  excludeCardId: string | null,
  amountDue: number,
  playerVex: number,
): readonly (readonly string[])[] {
  const candidates = sortCandidatesCanonical(
    excludeCardId === null ? hand : hand.filter((c) => c.id !== excludeCardId),
  );
  const minRequired = Math.max(0, amountDue - playerVex);
  const maxAllowed = Math.min(amountDue, candidates.length);
  if (minRequired > maxAllowed) {
    return [];
  }
  const options: (readonly string[])[] = [];
  for (let k = minRequired; k <= maxAllowed; k++) {
    options.push(candidates.slice(0, k).map((c) => c.id));
  }
  return options;
}

function buildExcessDiscardCombinations(
  hand: readonly Card[],
  excess: number,
): readonly (readonly string[])[] {
  if (excess <= 0) {
    return [];
  }
  if (excess === 1) {
    return hand.map((c) => [c.id]);
  }
  if (excess >= hand.length) {
    return [hand.map((c) => c.id)];
  }

  const seen = new Set<string>();
  const results: (readonly string[])[] = [];
  const pushSet = (cards: readonly Card[]): void => {
    if (cards.length !== excess) {
      return;
    }
    const ids = cards.map((c) => c.id).sort();
    const key = ids.join('|');
    if (!seen.has(key)) {
      seen.add(key);
      results.push(ids);
    }
  };

  const ascValue = sortCandidatesCanonical(hand);
  const descValue = ascValue.slice().reverse();
  const standardFirstAsc = hand.slice().sort((a, b) => {
    const ka = a.kind === 'standard' ? 0 : 1;
    const kb = b.kind === 'standard' ? 0 : 1;
    if (ka !== kb) {
      return ka - kb;
    }
    if (a.value !== b.value) {
      return a.value - b.value;
    }
    return a.id < b.id ? -1 : 1;
  });
  const byCostDesc = hand.slice().sort((a, b) => {
    const ca = getDeployCost(a);
    const cb = getDeployCost(b);
    if (ca !== cb) {
      return cb - ca;
    }
    return b.value - a.value;
  });

  pushSet(ascValue.slice(0, excess));
  pushSet(descValue.slice(0, excess));
  pushSet(standardFirstAsc.slice(0, excess));
  pushSet(byCostDesc.slice(0, excess));

  for (let start = 0; start <= ascValue.length - excess && results.length < 16; start++) {
    pushSet(ascValue.slice(start, start + excess));
  }
  for (let i = 0; i < hand.length && results.length < 16; i++) {
    const picked = ascValue.filter((_, idx) => idx !== i).slice(0, excess);
    pushSet(picked);
  }

  return results;
}

function appendLanternaActions(
  state: GameState,
  player: PlayerState,
  out: GameAction[],
): void {
  if (state.mode === 'solitaire' || player.usedLanternaThisOra) {
    return;
  }
  if (!player.relics.some((r) => r.id === 'lanterna')) {
    return;
  }
  for (const lane of state.lanes) {
    for (const opp of state.players) {
      if (opp.id === player.id) {
        continue;
      }
      const slots = lane.slotsByPlayer[opp.id] ?? [];
      for (let slotIdx = 0; slotIdx < slots.length; slotIdx++) {
        const pc = slots[slotIdx];
        if (pc !== undefined && pc.faceDown && !pc.peekedBy.includes(player.id)) {
          out.push({
            type: 'USE_LANTERNA',
            playerId: player.id,
            laneIndex: lane.index,
            targetPlayerId: opp.id,
            targetSlotIndex: slotIdx,
          });
        }
      }
    }
  }
}

export function getLegalActions(state: GameState): readonly GameAction[] {
  if (state.phase === 'game_over' || state.phase === 'alba' || state.phase === 'rivelazione') {
    return [];
  }

  const player = state.players.find((p) => p.id === state.activePlayerId);
  if (player === undefined) {
    return [];
  }

  const actions: GameAction[] = [];

  switch (state.phase) {
    case 'relic_draft': {
      const owned = new Set(player.relics.map((r) => r.id));
      for (const relicId of state.relicOffers) {
        if (owned.has(relicId)) {
          continue;
        }
        if (relicId === 'corona') {
          for (let laneIndex = 0; laneIndex < state.laneCount; laneIndex++) {
            actions.push({
              type: 'PICK_RELIC',
              playerId: player.id,
              relicId,
              coronaLane: laneIndex,
            });
          }
        } else {
          actions.push({
            type: 'PICK_RELIC',
            playerId: player.id,
            relicId,
          });
        }
      }
      return actions;
    }

    case 'draft': {
      for (const card of state.draftMarket) {
        actions.push({
          type: 'DRAFT_PICK',
          playerId: player.id,
          cardId: card.id,
        });
      }
      return actions;
    }

    case 'discard_excess': {
      const excess = player.hand.length - MAX_HAND_SIZE;
      const combos = buildExcessDiscardCombinations(player.hand, excess);
      for (const cardIds of combos) {
        actions.push({
          type: 'DISCARD_EXCESS',
          playerId: player.id,
          cardIds,
        });
      }
      return actions;
    }

    case 'mercato_nero': {
      actions.push({
        type: 'BUY_BLACK_MARKET',
        playerId: player.id,
        cardId: null,
      });
      for (const card of state.blackMarketOffers) {
        if (player.vex >= card.marketCost) {
          actions.push({
            type: 'BUY_BLACK_MARKET',
            playerId: player.id,
            cardId: card.id,
          });
        }
      }
      return actions;
    }

    case 'schieramento': {
      if (player.passedSchieramento) {
        return [];
      }

      appendLanternaActions(state, player, actions);

      if (
        state.mode !== 'solitaire' &&
        !player.usedScambioThisOra &&
        player.relics.some((r) => r.id === 'scambio')
      ) {
        for (const lane of state.lanes) {
          const ownSlots = (lane.slotsByPlayer[player.id] ?? []).filter((s) => !s.faceDown);
          if (ownSlots.length === 0) {
            continue;
          }
          for (const opp of state.players) {
            if (opp.id === player.id) {
              continue;
            }
            const oppSlots = (lane.slotsByPlayer[opp.id] ?? []).filter((s) => !s.faceDown);
            for (const ownPc of ownSlots) {
              for (const oppPc of oppSlots) {
                actions.push({
                  type: 'USE_SCAMBIO',
                  playerId: player.id,
                  laneIndex: lane.index,
                  ownCardId: ownPc.card.id,
                  targetPlayerId: opp.id,
                  targetCardId: oppPc.card.id,
                });
              }
            }
          }
        }
      }

      for (const lane of state.lanes) {
        const maxSlots =
          lane.currentLaw === 'strettoia' ? MAX_SLOTS_STRETTOIA : MAX_SLOTS_DEFAULT;
        const currentCount = lane.slotsByPlayer[player.id]?.length ?? 0;
        if (currentCount >= maxSlots) {
          continue;
        }
        for (const card of player.hand) {
          const cost = getDeployCost(card);
          const dualUseOptions = buildDualUseOptions(
            player.hand,
            card.id,
            cost,
            player.vex,
          );
          if (dualUseOptions.length === 0) {
            continue;
          }
          const isJoker = card.kind === 'jolly_eco' || card.kind === 'jolly_ladro';
          for (const dualUseDiscardIds of dualUseOptions) {
            actions.push({
              type: 'DEPLOY_CARD',
              playerId: player.id,
              laneIndex: lane.index,
              cardId: card.id,
              faceDown: false,
              dualUseDiscardIds,
            });
            if (!player.usedFaceDownThisOra && !isJoker) {
              actions.push({
                type: 'DEPLOY_CARD',
                playerId: player.id,
                laneIndex: lane.index,
                cardId: card.id,
                faceDown: true,
                dualUseDiscardIds,
              });
            }
          }
        }
      }

      actions.push({
        type: 'PASS_SCHIERAMENTO',
        playerId: player.id,
      });
      return actions;
    }

    case 'scommesse': {
      appendLanternaActions(state, player, actions);

      if (state.bettingSubPhase === 'outer') {
        const sortedHand = sortCandidatesCanonical(player.hand);
        for (const lane of state.lanes) {
          if (!canPlayerOpenLane(state, player.id, lane.index)) {
            continue;
          }
          for (let amount = 1; amount <= MAX_OPEN_BET; amount++) {
            const duOptions = buildDualUseOptions(
              player.hand,
              null,
              amount,
              player.vex,
            );
            for (const dualUseDiscardIds of duOptions) {
              actions.push({
                type: 'BET_OPEN',
                playerId: player.id,
                laneIndex: lane.index,
                amount,
                allIn: false,
                dualUseDiscardIds,
              });
            }
          }
          if (player.vex >= 1) {
            actions.push({
              type: 'BET_OPEN',
              playerId: player.id,
              laneIndex: lane.index,
              amount: player.vex,
              allIn: true,
              dualUseDiscardIds: [],
            });
          } else if (sortedHand[0] !== undefined) {
            actions.push({
              type: 'BET_OPEN',
              playerId: player.id,
              laneIndex: lane.index,
              amount: 1,
              allIn: true,
              dualUseDiscardIds: [sortedHand[0].id],
            });
          }
        }

        actions.push({
          type: 'BET_PASS',
          playerId: player.id,
        });
        return actions;
      }

      const laneIndex = state.contestedLaneIndex;
      const lane = laneIndex !== null ? state.lanes[laneIndex] : undefined;
      if (lane === undefined) {
        return actions;
      }

      const highestBet = getHighestBet(lane);
      const myBet = lane.betsByPlayer[player.id] ?? 0;
      const toCall = Math.max(0, highestBet - myBet);
      const totalAvail = player.vex + player.hand.length;
      const sortedHand = sortCandidatesCanonical(player.hand);

      if (totalAvail >= toCall && (toCall > 0 || totalAvail >= 0)) {
        const duOptions = buildDualUseOptions(player.hand, null, toCall, player.vex);
        for (const dualUseDiscardIds of duOptions) {
          actions.push({
            type: 'BET_CALL',
            playerId: player.id,
            laneIndex: lane.index,
            dualUseDiscardIds,
          });
        }
      } else if (totalAvail >= 1) {
        const minDualUse = player.vex >= 1 ? 0 : 1;
        const maxDualUse = Math.min(
          sortedHand.length,
          Math.max(0, toCall - player.vex - 1),
        );
        for (let k = minDualUse; k <= maxDualUse; k++) {
          actions.push({
            type: 'BET_CALL',
            playerId: player.id,
            laneIndex: lane.index,
            dualUseDiscardIds: sortedHand.slice(0, k).map((c) => c.id),
          });
        }
      }

      if (lane.raiseCount === 0) {
        const otherNonAllInExists = state.players.some(
          (p) =>
            p.id !== player.id &&
            (lane.slotsByPlayer[p.id]?.length ?? 0) >= 1 &&
            !lane.foldedPlayers.includes(p.id) &&
            !lane.allInPlayers.includes(p.id) &&
            p.vex + p.hand.length > 0,
        );
        if (otherNonAllInExists) {
          for (let raiseBy = 1; raiseBy <= MAX_RAISE_AMOUNT; raiseBy++) {
            const needed = toCall + raiseBy;
            const duOptions = buildDualUseOptions(player.hand, null, needed, player.vex);
            for (const dualUseDiscardIds of duOptions) {
              actions.push({
                type: 'BET_RAISE',
                playerId: player.id,
                laneIndex: lane.index,
                raiseBy,
                allIn: false,
                dualUseDiscardIds,
              });
            }
          }
          if (player.vex > toCall) {
            actions.push({
              type: 'BET_RAISE',
              playerId: player.id,
              laneIndex: lane.index,
              raiseBy: player.vex - toCall,
              allIn: true,
              dualUseDiscardIds: [],
            });
          } else if (totalAvail > toCall) {
            const needCards = toCall + 1 - player.vex;
            const du = sortedHand.slice(0, needCards).map((c) => c.id);
            actions.push({
              type: 'BET_RAISE',
              playerId: player.id,
              laneIndex: lane.index,
              raiseBy: 1,
              allIn: true,
              dualUseDiscardIds: du,
            });
          }
        }
      }

      actions.push({
        type: 'BET_FOLD',
        playerId: player.id,
        laneIndex: lane.index,
      });
      return actions;
    }

    case 'raddoppio_choice': {
      if (state.pendingRaddoppio !== null) {
        actions.push({
          type: 'CHOOSE_RADDOPPIO',
          playerId: player.id,
          laneIndex: state.pendingRaddoppio.laneIndex,
          leaveOnLane: false,
        });
        actions.push({
          type: 'CHOOSE_RADDOPPIO',
          playerId: player.id,
          laneIndex: state.pendingRaddoppio.laneIndex,
          leaveOnLane: true,
        });
      }
      return actions;
    }
  }
}
