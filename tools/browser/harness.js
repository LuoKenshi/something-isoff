import { createGame } from '/src/client/createGame.ts';
import '/src/client/game.css';
window.game = createGame(document.getElementById('game-container'));
