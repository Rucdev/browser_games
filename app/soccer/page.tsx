'use client';

import React, { Suspense, useRef, useCallback, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Physics, type PublicApi } from '@react-three/cannon';
import { OrbitControls } from '@react-three/drei';
import Scene from './components/Scene';
import Field from './components/Field';
import Goal from './components/Goal';
import Ball from './components/Ball';
import Goalkeeper from './components/Goalkeeper';
import GameManager from './components/GameManager';
import GoalEffect from './components/GoalEffect';

export default function SoccerPage() {
    const [ballId, setBallId] = React.useState(0);
    const [score, setScore] = useState(0);
    const [showGoalEffect, setShowGoalEffect] = useState(false);
    const ballApiRef = useRef<PublicApi | null>(null);
    const goalScoredRef = useRef(false);

    const reset = () => {
        setBallId(prev => prev + 1);
        goalScoredRef.current = false;
    };

    const handleBallApiReady = useCallback((api: PublicApi) => {
        ballApiRef.current = api;
    }, []);

    const handleBallCollision = useCallback((normal: [number, number, number]) => {
        if (ballApiRef.current) {
            // 反対方向に弾き返す
            const bounceStrength = 13;
            ballApiRef.current.velocity.set(
                -normal[0] * bounceStrength,
                Math.abs(normal[1]) * bounceStrength * 0.3 + 5,
                -normal[2] * bounceStrength
            );
        }
    }, []);

    const handleGoal = useCallback(() => {
        // 二重判定を防ぐ
        if (goalScoredRef.current) return;
        goalScoredRef.current = true;

        setScore(prev => prev + 1);
        setShowGoalEffect(true);

        // エフェクトを3秒後に非表示
        setTimeout(() => {
            setShowGoalEffect(false);
        }, 3000);
    }, []);

    return (
        <div style={{ width: '100vw', height: '100vh' }}>
            <Canvas shadows camera={{ position: [0, 5, 10], fov: 50 }}>
                <Suspense fallback={null}>
                    <Physics gravity={[0, -9.81, 0]}>
                        <Scene />
                        <Field />
                        <Goal position={[0, 0, -10]} onGoal={handleGoal} />
                        <Ball key={ballId} position={[0, 0.2, 5]} onApiReady={handleBallApiReady} />
                        <Goalkeeper position={[0, 1, -9]} onBallCollision={handleBallCollision} />
                    </Physics>

                    {showGoalEffect && <GoalEffect />}
                    <OrbitControls />
                </Suspense>
            </Canvas>
            <GameManager onReset={reset} score={score} />

            {/* ゴール時のオーバーレイ */}
            {showGoalEffect && (
                <div style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    fontSize: '80px',
                    fontWeight: 'bold',
                    color: '#FFD700',
                    textShadow: '0 0 20px #FFD700, 0 0 40px #FFA500',
                    animation: 'pulse 0.5s ease-in-out infinite alternate',
                    pointerEvents: 'none'
                }}>
                    GOAL!
                </div>
            )}

            <div style={{ position: 'absolute', top: 20, left: 20, color: 'white', pointerEvents: 'none' }}>
                <h1>PK Game</h1>
                <p>Click the ball to shoot!</p>
            </div>

            <style>{`
                @keyframes pulse {
                    from { transform: translate(-50%, -50%) scale(1); }
                    to { transform: translate(-50%, -50%) scale(1.1); }
                }
            `}</style>
        </div>
    );
}
