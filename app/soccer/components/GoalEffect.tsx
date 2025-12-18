'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Points } from 'three';

export default function GoalEffect() {
    const particlesRef = useRef<Points>(null);
    const particleCount = 100;

    // パーティクルの初期位置を生成
    const positions = new Float32Array(particleCount * 3);
    const velocities = useRef<Float32Array>(new Float32Array(particleCount * 3));

    for (let i = 0; i < particleCount; i++) {
        // ゴール付近から発生
        positions[i * 3] = (Math.random() - 0.5) * 4;
        positions[i * 3 + 1] = Math.random() * 2 + 1;
        positions[i * 3 + 2] = -10;

        // ランダムな速度
        velocities.current[i * 3] = (Math.random() - 0.5) * 0.2;
        velocities.current[i * 3 + 1] = Math.random() * 0.15 + 0.05;
        velocities.current[i * 3 + 2] = Math.random() * 0.1;
    }

    useFrame(() => {
        if (particlesRef.current) {
            const posArray = particlesRef.current.geometry.attributes.position.array as Float32Array;
            for (let i = 0; i < particleCount; i++) {
                posArray[i * 3] += velocities.current[i * 3];
                posArray[i * 3 + 1] += velocities.current[i * 3 + 1];
                posArray[i * 3 + 2] += velocities.current[i * 3 + 2];

                // 重力効果
                velocities.current[i * 3 + 1] -= 0.002;
            }
            particlesRef.current.geometry.attributes.position.needsUpdate = true;
        }
    });

    return (
        <points ref={particlesRef}>
            <bufferGeometry>
                <bufferAttribute
                    attach="attributes-position"
                    args={[positions, 3]}
                />
            </bufferGeometry>
            <pointsMaterial
                size={0.15}
                color="#FFD700"
                transparent
                opacity={0.8}
            />
        </points>
    );
}
