'use client';

interface GameManagerProps {
    onReset: () => void;
    score: number;
}

export default function GameManager({ onReset, score }: GameManagerProps) {
    return (
        <div style={{ position: 'absolute', top: 20, right: 20, color: 'white', pointerEvents: 'none' }}>
            <h2 style={{ fontSize: '32px', margin: 0 }}>Score: {score}</h2>
            <button
                type="button"
                onClick={onReset}
                style={{
                    pointerEvents: 'auto',
                    padding: '10px 20px',
                    fontSize: '16px',
                    cursor: 'pointer',
                    marginTop: '10px'
                }}
            >
                Reset Ball
            </button>
        </div>
    );
}
