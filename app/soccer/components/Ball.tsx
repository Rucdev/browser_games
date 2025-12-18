'use client';

import { useEffect } from 'react';
import { type PublicApi, useSphere } from '@react-three/cannon';
import type { ThreeEvent } from '@react-three/fiber';
import type { Mesh } from 'three';

interface BallProps {
    position: [number, number, number];
    onApiReady?: (api: PublicApi) => void;
}

export default function Ball({ position, onApiReady }: BallProps) {
    const [ref, api] = useSphere(() => ({
        mass: 1,
        position,
        args: [0.2],
        linearDamping: 0.5,
        angularDamping: 0.5
    }));

    useEffect(() => {
        if (onApiReady) {
            onApiReady(api);
        }
    }, [api, onApiReady]);

    const shoot = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        api.applyImpulse(
            [(Math.random() - 0.5) * 5, 5 + Math.random() * 5, -15],
            [0, 0, 0]
        );
    };

    const handlePointerOver = () => {
        document.body.style.cursor = 'pointer';
    };

    const handlePointerOut = () => {
        document.body.style.cursor = 'auto';
    };

    return (
        // biome-ignore lint/a11y/noStaticElementInteractions: Three.js mesh is interactive
        <mesh
            ref={ref as React.RefObject<Mesh>}
            castShadow
            receiveShadow
            onClick={shoot}
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
        >
            <sphereGeometry args={[0.2, 32, 32]} />
            <meshStandardMaterial color="white" />
            <meshStandardMaterial color="black" wireframe />
        </mesh>
    );
}
