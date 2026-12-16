export class Camera {
    position;
    target;
    canvasWidth;
    stageWidth;
    constructor(target, canvasWidth, stageWidth) {
        this.target = target;
        this.canvasWidth = canvasWidth;
        this.stageWidth = stageWidth;
        this.position = { x: 0, y: 0 };
    }
    update() {
        const targetX = this.target.position.x - this.canvasWidth / 3;
        this.position.x = Math.max(0, Math.min(targetX, this.stageWidth - this.canvasWidth));
    }
    getX() {
        return this.position.x;
    }
}
