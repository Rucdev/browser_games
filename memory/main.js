'use strict';

// ゲームに使用する8種類の絵文字（これを2枚ずつ配置）
const EMOJIS = ['🍎', '🍊', '🍋', '🍌', '🍇', '🍓', '🍒', '🍑'];

const boardEl = document.getElementById('board');
const pairsEl = document.getElementById('pairs');
const movesEl = document.getElementById('moves');
const timeEl = document.getElementById('time');
const modalEl = document.getElementById('win-modal');
const winMessageEl = document.getElementById('win-message');

let cards = [];      // { emoji, matched, el }
let flipped = [];    // 現在めくられているカードのインデックス（最大2枚）
let matchedPairs = 0;
let moves = 0;
let time = 0;
let canFlip = true;
let timerId = null;

document.getElementById('total-pairs').textContent = EMOJIS.length;

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function updateInfo() {
  pairsEl.textContent = matchedPairs;
  movesEl.textContent = moves;
  timeEl.textContent = time;
}

function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

function startTimer() {
  if (timerId) return;
  timerId = setInterval(() => {
    time++;
    updateInfo();
  }, 1000);
}

function initGame() {
  stopTimer();
  flipped = [];
  matchedPairs = 0;
  moves = 0;
  time = 0;
  canFlip = true;
  modalEl.classList.add('hidden');
  boardEl.replaceChildren();

  cards = shuffle([...EMOJIS, ...EMOJIS]).map((emoji, index) => {
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `<div class="card-front">?</div><div class="card-back">${emoji}</div>`;
    el.addEventListener('click', () => handleCardClick(index));
    boardEl.appendChild(el);
    return { emoji, matched: false, el };
  });

  updateInfo();
}

function handleCardClick(index) {
  const card = cards[index];
  if (!canFlip || card.matched || flipped.includes(index) || flipped.length >= 2) return;

  // 最初のカードをめくった時にタイマーを開始
  startTimer();

  card.el.classList.add('flipped');
  flipped.push(index);

  if (flipped.length === 2) checkMatch();
}

function checkMatch() {
  const [a, b] = flipped.map(i => cards[i]);
  canFlip = false;
  moves++;
  updateInfo();

  if (a.emoji === b.emoji) {
    setTimeout(() => {
      a.matched = b.matched = true;
      a.el.classList.add('matched');
      b.el.classList.add('matched');
      flipped = [];
      matchedPairs++;
      canFlip = true;
      updateInfo();

      if (matchedPairs === EMOJIS.length) {
        stopTimer();
        winMessageEl.textContent = `${moves}手で${time}秒でクリア！`;
        modalEl.classList.remove('hidden');
      }
    }, 500);
  } else {
    setTimeout(() => {
      a.el.classList.remove('flipped');
      b.el.classList.remove('flipped');
      flipped = [];
      canFlip = true;
    }, 1000);
  }
}

document.getElementById('new-game').addEventListener('click', initGame);
document.getElementById('play-again').addEventListener('click', initGame);

initGame();
