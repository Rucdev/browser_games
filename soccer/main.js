import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, VRMHumanBoneName } from '@pixiv/three-vrm';
import * as CANNON from 'cannon-es';

// ---- 定数 ----
const BALL_RADIUS = 0.2;
const BALL_START = new CANNON.Vec3(0, BALL_RADIUS, 5);
const GOAL_POS = new THREE.Vector3(0, 0, -10);
const GOAL_W = 5, GOAL_H = 2.44, GOAL_D = 2, POST = 0.1;
const KEEPER_POS = new THREE.Vector3(0, 1, -9);
const BOUNCE = 13;

// ---- DOM ----
const scoreEl = document.getElementById('score');
const goalTextEl = document.getElementById('goal-text');
const loadingEl = document.getElementById('loading');

// ---- Three.js ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 5, 10);
const controls = new OrbitControls(camera, renderer.domElement);

const sky = new Sky();
sky.scale.setScalar(450000);
sky.material.uniforms.sunPosition.value.set(100, 20, 100);
scene.add(sky);

scene.add(new THREE.AmbientLight(0xffffff, 0.5));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(10, 10, 10);
sun.castShadow = true;
sun.shadow.camera.left = sun.shadow.camera.bottom = -15;
sun.shadow.camera.right = sun.shadow.camera.top = 15;
scene.add(sun);

// ---- 物理 ----
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0) });
const groundMat = new CANNON.Material('ground');
const ballMat = new CANNON.Material('ball');
world.addContactMaterial(new CANNON.ContactMaterial(groundMat, ballMat, { friction: 0.1, restitution: 0.5 }));

// フィールド
const groundBody = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane(), material: groundMat });
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(groundBody);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({ color: 'green' }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ゴール
function addPost(x, y, z, sx, sy, sz) {
  const body = new CANNON.Body({
    type: CANNON.Body.STATIC,
    shape: new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)),
    position: new CANNON.Vec3(GOAL_POS.x + x, GOAL_POS.y + y, GOAL_POS.z + z),
  });
  world.addBody(body);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial({ color: 'white' }));
  mesh.position.copy(body.position);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
addPost(0, GOAL_H, 0, GOAL_W + POST * 2, POST, POST); // クロスバー
addPost(-GOAL_W / 2, GOAL_H / 2, 0, POST, GOAL_H, POST); // 左ポスト
addPost(GOAL_W / 2, GOAL_H / 2, 0, POST, GOAL_H, POST); // 右ポスト

const net = new THREE.Mesh(
  new THREE.BoxGeometry(GOAL_W, GOAL_H, GOAL_D),
  new THREE.MeshStandardMaterial({ color: 'white', wireframe: true, transparent: true, opacity: 0.2 }),
);
net.position.set(GOAL_POS.x, GOAL_POS.y + GOAL_H / 2, GOAL_POS.z - GOAL_D / 2);
scene.add(net);

// ゴール判定エリア（ゴールラインの内側の箱）
const goalZone = new THREE.Box3().setFromCenterAndSize(
  new THREE.Vector3(GOAL_POS.x, GOAL_POS.y + GOAL_H / 2, GOAL_POS.z - GOAL_D / 2),
  new THREE.Vector3(GOAL_W - 0.2, GOAL_H - 0.2, GOAL_D),
);

// ボール
const ballBody = new CANNON.Body({
  mass: 1,
  shape: new CANNON.Sphere(BALL_RADIUS),
  material: ballMat,
  linearDamping: 0.5,
  angularDamping: 0.5,
});
world.addBody(ballBody);

const ball = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_RADIUS, 32, 32),
  new THREE.MeshStandardMaterial({ color: 'white' }),
);
ball.add(new THREE.Mesh(
  new THREE.IcosahedronGeometry(BALL_RADIUS * 1.01, 1),
  new THREE.MeshBasicMaterial({ color: 'black', wireframe: true }),
));
ball.castShadow = ball.receiveShadow = true;
scene.add(ball);

// キーパー（左右に動くキネマティックな箱 + VRMモデル）
const keeperBody = new CANNON.Body({
  type: CANNON.Body.KINEMATIC,
  shape: new CANNON.Box(new CANNON.Vec3(0.5, 1, 0.5)),
  position: new CANNON.Vec3(KEEPER_POS.x, KEEPER_POS.y, KEEPER_POS.z),
});
world.addBody(keeperBody);
const keeper = new THREE.Group();
scene.add(keeper);

keeperBody.addEventListener('collide', (e) => {
  if (e.body !== ballBody) return;
  // キーパーからボールへの向きに弾き返す
  const n = ballBody.position.vsub(keeperBody.position);
  n.normalize();
  ballBody.velocity.set(n.x * BOUNCE, Math.abs(n.y) * BOUNCE * 0.3 + 5, Math.abs(n.z) * BOUNCE);
});

// ---- ゲーム状態 ----
let score = 0;
let goalScored = false;
let goalEffect = null;

function resetBall() {
  ballBody.position.copy(BALL_START);
  ballBody.velocity.setZero();
  ballBody.angularVelocity.setZero();
  ballBody.quaternion.set(0, 0, 0, 1);
  goalScored = false;
}
resetBall();
document.getElementById('reset').addEventListener('click', resetBall);

function onGoal() {
  if (goalScored) return;
  goalScored = true;
  score++;
  scoreEl.textContent = score;
  goalTextEl.classList.remove('hidden');
  spawnGoalEffect();
  setTimeout(() => {
    goalTextEl.classList.add('hidden');
    removeGoalEffect();
  }, 3000);
}

// ゴール時のパーティクル
function spawnGoalEffect() {
  removeGoalEffect();
  const count = 100;
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 4;
    positions[i * 3 + 1] = Math.random() * 2 + 1;
    positions[i * 3 + 2] = GOAL_POS.z;
    velocities[i * 3] = (Math.random() - 0.5) * 0.2;
    velocities[i * 3 + 1] = Math.random() * 0.15 + 0.05;
    velocities[i * 3 + 2] = Math.random() * 0.1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.15, color: '#FFD700', transparent: true, opacity: 0.8,
  }));
  scene.add(points);
  goalEffect = { points, velocities };
}

function removeGoalEffect() {
  if (!goalEffect) return;
  scene.remove(goalEffect.points);
  goalEffect.points.geometry.dispose();
  goalEffect.points.material.dispose();
  goalEffect = null;
}

function updateGoalEffect() {
  if (!goalEffect) return;
  const { points, velocities } = goalEffect;
  const pos = points.geometry.attributes.position.array;
  for (let i = 0; i < velocities.length; i += 3) {
    pos[i] += velocities[i];
    pos[i + 1] += velocities[i + 1];
    pos[i + 2] += velocities[i + 2];
    velocities[i + 1] -= 0.002; // 重力
  }
  points.geometry.attributes.position.needsUpdate = true;
}

// ---- シュート（ボールをクリック） ----
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function hitBall(event) {
  pointer.set((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObject(ball, true).length > 0;
}

renderer.domElement.addEventListener('click', (event) => {
  if (!hitBall(event)) return;
  ballBody.applyImpulse(new CANNON.Vec3((Math.random() - 0.5) * 5, 5 + Math.random() * 5, -15));
});
renderer.domElement.addEventListener('pointermove', (event) => {
  renderer.domElement.style.cursor = hitBall(event) ? 'pointer' : 'auto';
});

// ---- VRM キーパー ----
let vrm = null;
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));
loader.load('./assets/AliciaSolid.vrm', (gltf) => {
  vrm = gltf.userData.vrm;
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  vrm.scene.traverse((obj) => { obj.frustumCulled = false; obj.castShadow = true; });

  // スプリングボーン（揺れもの）の調整
  vrm.springBoneManager?.joints.forEach((joint) => {
    joint.settings.stiffness = 0.2;   // 硬さ
    joint.settings.gravityPower = 0.3; // 重力
    joint.settings.dragForce = 0.4;   // 抵抗
  });

  vrm.scene.position.set(0, -1, 0);
  vrm.scene.rotation.y = Math.PI;
  keeper.add(vrm.scene);
  loadingEl.remove();
}, undefined, (err) => {
  console.error(err);
  loadingEl.textContent = 'モデルの読み込みに失敗しました';
});

// キーパーの構え（中腰）
const POSE = [
  [VRMHumanBoneName.Spine, 0, 0, 0],
  [VRMHumanBoneName.Chest, 0, 0, 0],
  [VRMHumanBoneName.Hips, 5, 0, 0],
  [VRMHumanBoneName.LeftUpperArm, 30, 0, 45],
  [VRMHumanBoneName.RightUpperArm, 30, 0, -45],
  [VRMHumanBoneName.LeftLowerArm, -30, 0, 0],
  [VRMHumanBoneName.RightLowerArm, -30, 0, 0],
  [VRMHumanBoneName.LeftUpperLeg, -10, 0, 5],
  [VRMHumanBoneName.RightUpperLeg, -10, 0, -5],
  [VRMHumanBoneName.LeftLowerLeg, 10, 0, 0],
  [VRMHumanBoneName.RightLowerLeg, 10, 0, 0],
];
const deg = THREE.MathUtils.degToRad;

function applyPose() {
  for (const [bone, x, y, z] of POSE) {
    vrm.humanoid.getRawBoneNode(bone)?.rotation.set(deg(x), deg(y), deg(z));
  }
}

// ---- ループ ----
let last = performance.now();
let t = 0;

function animate(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  t += dt;

  // キーパーを左右に動かす（キネマティックなので速度で動かすとボールとの衝突が自然になる）
  const targetX = Math.sin(t * 2) * 1.5;
  keeperBody.velocity.set((targetX - keeperBody.position.x) / Math.max(dt, 1e-3), 0, 0);

  world.step(1 / 60, dt, 3);

  ball.position.copy(ballBody.position);
  ball.quaternion.copy(ballBody.quaternion);
  keeper.position.copy(keeperBody.position);

  if (!goalScored && goalZone.containsPoint(ball.position)) onGoal();
  updateGoalEffect();

  if (vrm) {
    vrm.update(dt);
    applyPose();
  }

  controls.update();
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
