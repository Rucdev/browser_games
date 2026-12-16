export class InputManager {
    keys = new Set();
    pressedThisFrame = new Set();
    currentInput = {
        jump: false,
        attack: false,
        dodge: false
    };
    constructor() {
        this.setupEventListeners();
    }
    setupEventListeners() {
        document.addEventListener('keydown', (e) => {
            console.log(`Key down: ${e.code}`);
            if (!this.keys.has(e.code)) {
                this.pressedThisFrame.add(e.code);
            }
            this.keys.add(e.code);
        });
        document.addEventListener('keyup', (e) => {
            this.keys.delete(e.code);
        });
    }
    update() {
        this.currentInput.jump = this.pressedThisFrame.has('Space');
        this.currentInput.attack = this.pressedThisFrame.has('KeyJ');
        this.currentInput.dodge = this.pressedThisFrame.has('KeyK');
        this.pressedThisFrame.clear();
    }
    getInput() {
        return { ...this.currentInput };
    }
    isKeyPressed(key) {
        return this.keys.has(key);
    }
}
