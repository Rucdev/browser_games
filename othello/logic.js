// オセロのゲームロジック（DOMに依存しない純粋関数）
// セルの値: 0 = 空, 1 = 黒, 2 = 白

export const BOARD_SIZE = 8;
export const BLACK = 1;
export const WHITE = 2;

const DIRECTIONS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

const inBounds = (r, c) => r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;

export function createInitialBoard() {
  const board = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(0));
  board[3][3] = WHITE;
  board[3][4] = BLACK;
  board[4][3] = BLACK;
  board[4][4] = WHITE;
  return board;
}

// (row, col) に player が置いたときにひっくり返る駒の一覧
export function getPiecesToFlip(board, row, col, player) {
  if (!inBounds(row, col) || board[row][col] !== 0) return [];
  const opponent = player === BLACK ? WHITE : BLACK;
  const result = [];

  for (const [dr, dc] of DIRECTIONS) {
    const line = [];
    let r = row + dr;
    let c = col + dc;
    while (inBounds(r, c) && board[r][c] === opponent) {
      line.push({ row: r, col: c });
      r += dr;
      c += dc;
    }
    if (line.length > 0 && inBounds(r, c) && board[r][c] === player) {
      result.push(...line);
    }
  }
  return result;
}

export function isValidMove(board, row, col, player) {
  return getPiecesToFlip(board, row, col, player).length > 0;
}

export function getValidMoves(board, player) {
  const moves = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (isValidMove(board, row, col, player)) moves.push({ row, col });
    }
  }
  return moves;
}

// 新しい盤面を返す（元の盤面は変更しない）
export function applyMove(board, { player, row, col }) {
  const next = board.map(r => [...r]);
  const flips = getPiecesToFlip(board, row, col, player);
  if (flips.length === 0) return next;
  next[row][col] = player;
  for (const p of flips) next[p.row][p.col] = player;
  return next;
}

export function countPieces(board) {
  let black = 0;
  let white = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell === BLACK) black++;
      else if (cell === WHITE) white++;
    }
  }
  return { black, white };
}

export function isGameOver(board) {
  return getValidMoves(board, BLACK).length === 0 && getValidMoves(board, WHITE).length === 0;
}

// 1 = 黒の勝ち, 2 = 白の勝ち, 0 = 引き分け
export function getWinner(board) {
  const { black, white } = countPieces(board);
  if (black > white) return BLACK;
  if (white > black) return WHITE;
  return 0;
}
