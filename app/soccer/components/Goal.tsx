'use client';

import type { RefObject } from 'react';
import { useBox } from '@react-three/cannon';
import type { Mesh } from 'three';

function GoalPost({ position, args }: { position: [number, number, number], args: [number, number, number] }) {
    const [ref] = useBox(() => ({ type: 'Static', position, args }));
    return (
        <mesh ref={ref as RefObject<Mesh>} castShadow receiveShadow>
            <boxGeometry args={args} />
            <meshStandardMaterial color="white" />
        </mesh>
    );
}

interface GoalProps {
    position: [number, number, number];
    onGoal?: () => void;
}

export default function Goal({ position, onGoal }: GoalProps) {
    const width = 5;
    const height = 2.44;
    const depth = 2;
    const thickness = 0.1;

    // ゴール判定用のトリガー（ワールド座標で指定）
    useBox(() => ({
        type: 'Static',
        // グループのpositionを考慮してワールド座標で指定
        position: [position[0], position[1] + height / 2, position[2] - depth],
        args: [width - 0.2, height - 0.2, 0.5],
        isTrigger: true,
        onCollide: () => {
            if (onGoal) {
                onGoal();
            }
        }
    }));

    return (
        <group position={position}>
            {/* Top Bar */}
            <GoalPost position={[0, height, 0]} args={[width + thickness * 2, thickness, thickness]} />
            {/* Left Post */}
            <GoalPost position={[-width / 2, height / 2, 0]} args={[thickness, height, thickness]} />
            {/* Right Post */}
            <GoalPost position={[width / 2, height / 2, 0]} args={[thickness, height, thickness]} />

            {/* Net (Visual only for now, or simple planes) */}
            <mesh position={[0, height / 2, -depth / 2]}>
                <boxGeometry args={[width, height, depth]} />
                <meshStandardMaterial color="white" wireframe opacity={0.2} transparent />
            </mesh>

            {/* Goal trigger (visible for debugging) */}
            {/* refはuseBoxが管理するので、描画用は別のmeshで */}
            <mesh position={[0, height / 2, -depth]}>
                <boxGeometry args={[width - 0.2, height - 0.2, 0.5]} />
                <meshStandardMaterial color="red" transparent opacity={0.3} />
            </mesh>
        </group>
    );
}
