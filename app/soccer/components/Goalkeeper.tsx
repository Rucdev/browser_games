'use client';

import React, { useEffect } from 'react';
import { useBox } from '@react-three/cannon';
import { useFrame, useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, VRMHumanBoneName, type VRMSpringBoneJoint } from '@pixiv/three-vrm';
import { type Object3D, MathUtils } from 'three';

interface GoalkeeperProps {
    position: [number, number, number];
    onBallCollision?: (normal: [number, number, number]) => void;
}

export default function Goalkeeper({ position, onBallCollision }: GoalkeeperProps) {
    const [ref, api] = useBox(() => ({
        mass: 10,
        position,
        args: [1, 2, 1],
        fixedRotation: true,
        linearDamping: 0.9,
        onCollide: (e) => {
            // ボールとの衝突を検出
            const contact = e.contact;
            if (contact && onBallCollision) {
                // 衝突の法線ベクトルをコールバックに渡す
                const normal = contact.ni;
                onBallCollision([normal[0], normal[1], normal[2]]);
            }
        }
    }));

    const gltf = useLoader(GLTFLoader, '/soccer/assets/AliciaSolid.vrm', (loader) => {
        loader.register((parser) => {
            return new VRMLoaderPlugin(parser);
        });
    });

    useEffect(() => {
        if (gltf && gltf.userData.vrm) {
            VRMUtils.removeUnnecessaryVertices(gltf.scene);
            VRMUtils.combineSkeletons(gltf.scene);
            gltf.scene.traverse((obj: Object3D) => {
                obj.frustumCulled = false;
            });

            // スプリングボーン（揺れもの）の調整
            const vrm = gltf.userData.vrm;
            if (vrm.springBoneManager) {
                const springBoneManager = vrm.springBoneManager;

                // 全てのスプリングボーンジョイントを調整
                springBoneManager.joints.forEach((joint: VRMSpringBoneJoint) => {
                    // stiffness: 硬さ (0-1, 高いほど硬い)
                    joint.settings.stiffness = 0.2;

                    // gravityPower: 重力の強さ (0-1)
                    joint.settings.gravityPower = 0.3;

                    // dragForce: 抵抗力 (0-1, 高いほど動きが鈍くなる)
                    joint.settings.dragForce = 0.4;

                    // hitRadius: 当たり判定の半径
                    // joint.settings.hitRadius = 0.02;
                });

                // 特定のスプリングボーングループを調整する場合
                // springBoneManager.springBoneGroupList.forEach((group: any) => {
                //     console.log('Spring bone group:', group);
                // });
            }
        }
    }, [gltf]);

    useFrame(({ clock }) => {
        // Simple movement: move left and right using sine wave
        const t = clock.getElapsedTime();
        const x = Math.sin(t * 2) * 1.5; // Move between -1.5 and 1.5
        api.position.set(x, position[1], position[2]);
        api.velocity.set(0, 0, 0); // Reset velocity to prevent drifting

        // Update VRM animation
        if (gltf && gltf.userData.vrm) {
            const vrm = gltf.userData.vrm;
            vrm.update(clock.getDelta());

            // Apply pose (force every frame to ensure it persists)
            const humanoid = vrm.humanoid;
            if (humanoid) {
                const setBoneRotation = (boneName: string, x: number, y: number, z: number) => {
                    const node = humanoid.getRawBoneNode(boneName);
                    if (node) {
                        node.rotation.set(
                            MathUtils.degToRad(x),
                            MathUtils.degToRad(y),
                            MathUtils.degToRad(z)
                        );
                    }
                };

                // Crouching goalkeeper stance (中腰ポーズ)

                // Spine - lean forward (前傾)
                setBoneRotation(VRMHumanBoneName.Spine, 0, 0, 0);
                setBoneRotation(VRMHumanBoneName.Chest, 0, 0, 0);

                // Hips - tilt forward slightly
                setBoneRotation(VRMHumanBoneName.Hips, 5, 0, 0);

                // Arms - ready position, slightly forward and out
                setBoneRotation(VRMHumanBoneName.LeftUpperArm, 30, 0, 45);
                setBoneRotation(VRMHumanBoneName.RightUpperArm, 30, 0, -45);
                setBoneRotation(VRMHumanBoneName.LeftLowerArm, -30, 0, 0);
                setBoneRotation(VRMHumanBoneName.RightLowerArm, -30, 0, 0);

                // Legs - deep bend for crouching (膝を深く曲げる)
                setBoneRotation(VRMHumanBoneName.LeftUpperLeg, -10, 0, 5);
                setBoneRotation(VRMHumanBoneName.RightUpperLeg, -10, 0, -5);
                setBoneRotation(VRMHumanBoneName.LeftLowerLeg, 10, 0, 0);
                setBoneRotation(VRMHumanBoneName.RightLowerLeg, 10, 0, 0);
            }
        }
    });

    return (
        <group ref={ref as any}>
            <primitive
                object={gltf.scene}
                position={[0, -1, 0]}
                rotation={[0, Math.PI, 0]}
            />
        </group>
    );
}
