import {
  BLACK, WHITE,
  applyMove, countPieces, createInitialBoard, getValidMoves, getWinner, isGameOver,
} from './logic.js';

const HUMAN = BLACK;
const CPU = WHITE;

const boardEl = document.getElementById('board');
const statusEl = document.getElementById('status');
const blackCountEl = document.getElementById('black-count');
const whiteCountEl = document.getElementById('white-count');
const modalEl = document.getElementById('result-modal');

let board;
let current;
let cpuTimer = null;

function newGame() {
  clearTimeout(cpuTimer);
  board = createInitialBoard();
  current = HUMAN;
  modalEl.classList.add('hidden');
  render();
}

function render() {
  const validMoves = current === HUMAN ? getValidMoves(board, HUMAN) : [];
  const isValid = (r, c) => validMoves.some(m => m.row === r && m.col === c);

  boardEl.replaceChildren();
  board.forEach((rowCells, r) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'row';
    rowCells.forEach((cell, c) => {
      const cellEl = document.createElement('button');
      cellEl.type = 'button';
      cellEl.className = 'cell';
      if (cell === BLACK) cellEl.innerHTML = '<div class="piece black"></div>';
      else if (cell === WHITE) cellEl.innerHTML = '<div class="piece white"></div>';
      else if (isValid(r, c)) {
        cellEl.classList.add('valid-move');
        cellEl.innerHTML = '<div class="hint"></div>';
      }
      cellEl.addEventListener('click', () => handleHumanMove(r, c));
      rowEl.appendChild(cellEl);
    });
    boardEl.appendChild(rowEl);
  });

  const { black, white } = countPieces(board);
  blackCountEl.textContent = black;
  whiteCountEl.textContent = white;
  statusEl.innerHTML = current === HUMAN
    ? '<span>あなたのターン</span>'
    : '<span class="thinking">コンピュータが考え中...</span>';
}

function handleHumanMove(row, col) {
  if (current !== HUMAN) return;
  if (!getValidMoves(board, HUMAN).some(m => m.row === row && m.col === col)) return;
  board = applyMove(board, { player: HUMAN, row, col });
  nextTurn(CPU);
}

// player に手番を渡す。打てる手がなければパスして相手に戻す。
function nextTurn(player) {
  if (isGameOver(board)) {
    render();
    showResult();
    return;
  }
  const opponent = player === HUMAN ? CPU : HUMAN;
  current = getValidMoves(board, player).length > 0 ? player : opponent;
  render();
  if (current === CPU) scheduleCpuMove();
}

function scheduleCpuMove() {
  const thinkingTime = 1000 + Math.random() * 2000; // 1〜3秒
  cpuTimer = setTimeout(() => {
    const moves = getValidMoves(board, CPU);
    const move = moves[Math.floor(Math.random() * moves.length)];
    board = applyMove(board, { player: CPU, ...move });
    nextTurn(HUMAN);
  }, thinkingTime);
}

function showResult() {
  const { black, white } = countPieces(board);
  const winner = getWinner(board);
  document.getElementById('final-score').textContent = `黒: ${black} - 白: ${white}`;
  document.getElementById('result-text').textContent =
    winner === HUMAN ? '🎉 あなたの勝ち！ 🎉' : winner === CPU ? '😢 コンピュータの勝ち' : '引き分け';
  modalEl.classList.remove('hidden');
}

document.getElementById('new-game').addEventListener('click', newGame);
document.getElementById('play-again').addEventListener('click', newGame);

newGame();
