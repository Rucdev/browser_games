import { playSound } from './sound.js';

const displayEl = document.getElementById('display');

let display = '0';
let firstOperand = null;
let operator = null;
let waitingForSecond = false;

function calculate(a, b, op) {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return a / b;
    default: return b;
  }
}

function inputDigit(digit) {
  if (waitingForSecond) {
    display = digit;
    waitingForSecond = false;
  } else {
    display = display === '0' ? digit : display + digit;
  }
}

function inputDecimal() {
  if (waitingForSecond) {
    display = '0.';
    waitingForSecond = false;
  } else if (!display.includes('.')) {
    display += '.';
  }
}

function clear() {
  display = '0';
  firstOperand = null;
  operator = null;
  waitingForSecond = false;
}

function performOperation(nextOp) {
  const value = parseFloat(display);
  if (firstOperand === null) {
    firstOperand = value;
  } else if (operator && !waitingForSecond) {
    firstOperand = calculate(firstOperand, value, operator);
    display = String(firstOperand);
  }
  operator = nextOp;
  waitingForSecond = true;
}

function equals() {
  if (!operator || firstOperand === null) return;
  display = String(calculate(firstOperand, parseFloat(display), operator));
  firstOperand = null;
  operator = null;
  waitingForSecond = true;
}

const ACTIONS = {
  clear,
  decimal: inputDecimal,
  equals,
  negate: () => { display = String(-parseFloat(display)); },
  percent: () => { display = String(parseFloat(display) / 100); },
};

document.querySelector('.keypad').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const { digit, op, action } = btn.dataset;

  if (digit !== undefined) {
    playSound('digit');
    inputDigit(digit);
  } else if (op) {
    playSound('operator');
    performOperation(op);
  } else if (action) {
    playSound(action === 'clear' ? 'clear' : action === 'equals' ? 'equals' : 'operator');
    ACTIONS[action]();
  }
  displayEl.textContent = display;
});
