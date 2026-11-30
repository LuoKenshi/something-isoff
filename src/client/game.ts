import { createGame } from './createGame.ts';

document.addEventListener('DOMContentLoaded', () => {
  const parent = document.getElementById('game-container');
  if (parent) createGame(parent);
});
