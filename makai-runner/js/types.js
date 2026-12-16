export var GameState;
(function (GameState) {
    GameState["MENU"] = "menu";
    GameState["DIFFICULTY_SELECT"] = "difficulty_select";
    GameState["STAGE_SELECT"] = "stage_select";
    GameState["PLAYING"] = "playing";
    GameState["GAME_OVER"] = "game_over";
    GameState["RESULT"] = "result";
})(GameState || (GameState = {}));
export var Difficulty;
(function (Difficulty) {
    Difficulty["EASY"] = "easy";
    Difficulty["NORMAL"] = "normal";
    Difficulty["HARD"] = "hard";
})(Difficulty || (Difficulty = {}));
