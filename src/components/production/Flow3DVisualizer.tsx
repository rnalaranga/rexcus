import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw, Play, Pause, Eye, Sparkles } from 'lucide-react';
import type { WoBomMaterial, WoRouteStep } from '@/pages/production/WorkOrderAdjustPage';

interface Flow3DVisualizerProps {
  materials: WoBomMaterial[];
  routes: WoRouteStep[];
  partName?: string;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string) => void;
}

const getProcessColor = (processName: string): number => {
  const p = (processName || '').toLowerCase();
  if (p.includes('cut') || p.includes('saw')) return 0x06b6d4;
  if (p.includes('lathe') || p.includes('turn')) return 0x3b82f6;
  if (p.includes('mill')) return 0x8b5cf6;
  if (p.includes('weld') || p.includes('bend') || p.includes('press')) return 0xf59e0b;
  if (p.includes('grind') || p.includes('bore') || p.includes('slot')) return 0xec4899;
  if (p.includes('qc') || p.includes('inspect')) return 0x10b981;
  return 0x6366f1;
};

const createLabelSprite = (title: string, subtitle: string, borderColor: string) => {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 110;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title.slice(0, 26), canvas.width / 2, 46);

    if (subtitle) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 20px monospace';
      ctx.fillText(subtitle.slice(0, 30), canvas.width / 2, 82);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.8, 0.74, 1);
  return sprite;
};

export const Flow3DVisualizer: React.FC<Flow3DVisualizerProps> = ({
  materials,
  routes,
  partName = 'Finished Part',
  selectedStepId,
  onSelectStep,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [hoveredLabel, setHoveredLabel] = useState<{
    title: string;
    subtitle: string;
    x: number;
    y: number;
  } | null>(null);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const autoRotateRef = useRef(autoRotate);
  const isPlayingRef = useRef(isPlaying);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) controlsRef.current.autoRotate = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const resetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(0, 6.5, 14.5);
      controlsRef.current.target.set(0, 0.6, 0);
      controlsRef.current.update();
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090e1a);
    scene.fog = new THREE.FogExp2(0x090e1a, 0.02);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    camera.position.set(0, 6.5, 14.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 5;
    controls.maxDistance = 28;
    controls.target.set(0, 0.6, 0);
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 0.8;
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.3);
    dirLight.position.set(8, 15, 10);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const gridHelper = new THREE.GridHelper(36, 36, 0x1e293b, 0x0f172a);
    gridHelper.position.y = -0.8;
    scene.add(gridHelper);

    const clickableMeshes: THREE.Mesh[] = [];
    const flowCurves: { curve: THREE.CatmullRomCurve3; color: number }[] = [];
    const stepPositions = new Map<number, THREE.Vector3>();
    const matPositions = new Map<string, THREE.Vector3>();

    const totalCols = Math.max(routes.length + 2, 3);
    const colSpacing = Math.min(3.8, 19 / Math.max(totalCols - 1, 1));
    const startX = -((totalCols - 1) * colSpacing) / 2;

    // 1. Materials Column
    const matCount = Math.max(materials.length, 1);
    const matSpacing = 2.2;
    const matStartZ = -((matCount - 1) * matSpacing) / 2;

    materials.forEach((mat, idx) => {
      const pos = new THREE.Vector3(startX, 0, matStartZ + idx * matSpacing);
      matPositions.set(mat.matNumber, pos);

      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.5, 0.8, 6),
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x059669,
          emissiveIntensity: 0.25,
          metalness: 0.4,
          roughness: 0.25,
        })
      );
      mesh.position.copy(pos);
      mesh.userData = {
        title: `${mat.matNumber}: ${mat.material || 'Material'}`,
        subtitle: `${mat.qty} ${mat.unit}${mat.spec ? ` • ${mat.spec}` : ''}`,
      };
      scene.add(mesh);
      clickableMeshes.push(mesh);

      const label = createLabelSprite(
        `${mat.matNumber}: ${mat.material || 'Material'}`,
        `${mat.qty} ${mat.unit}`,
        '#10b981'
      );
      label.position.set(pos.x, pos.y + 1.05, pos.z);
      scene.add(label);
    });

    // 2. Route Steps
    routes.forEach((step, idx) => {
      const x = startX + (idx + 1) * colSpacing;
      const z = 0;
      const pos = new THREE.Vector3(x, 0.1, z);
      stepPositions.set(step.stepNo, pos);

      const color = getProcessColor(step.processName);
      const isSelected = selectedStepId === step.id;

      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.9, 1.1),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: isSelected ? 0.6 : 0.22,
          metalness: 0.35,
          roughness: 0.25,
        })
      );
      mesh.position.copy(pos);
      mesh.userData = {
        stepId: step.id,
        title: `Step ${step.stepNo}: ${step.processName}`,
        subtitle: `${step.durationValue} ${step.durationUnit}`,
      };
      scene.add(mesh);
      clickableMeshes.push(mesh);

      const label = createLabelSprite(
        `Step ${step.stepNo}: ${step.processName}`,
        `${step.durationValue} ${step.durationUnit}`,
        `#${color.toString(16).padStart(6, '0')}`
      );
      label.position.set(pos.x, pos.y + 1.15, pos.z);
      scene.add(label);

      (step.materialRefs || []).forEach((ref) => {
        const mPos = matPositions.get(ref);
        if (mPos) {
          const mid = new THREE.Vector3((mPos.x + pos.x) / 2, 1.1, (mPos.z + pos.z) / 2);
          flowCurves.push({ curve: new THREE.CatmullRomCurve3([mPos.clone(), mid, pos.clone()]), color: 0x10b981 });
        }
      });

      if (idx > 0) {
        const prevPos = stepPositions.get(routes[idx - 1].stepNo);
        if (prevPos) {
          const mid = new THREE.Vector3((prevPos.x + pos.x) / 2, 0.8, 0);
          flowCurves.push({ curve: new THREE.CatmullRomCurve3([prevPos.clone(), mid, pos.clone()]), color });
        }
      }
    });

    // 3. Finished Part
    const endX = startX + (routes.length + 1) * colSpacing;
    const endPos = new THREE.Vector3(endX, 0.15, 0);
    const endMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.65, 0),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.35,
        metalness: 0.6,
        roughness: 0.2,
      })
    );
    endMesh.position.copy(endPos);
    endMesh.userData = {
      title: `Finished: ${partName}`,
      subtitle: `${routes.length} Steps • ${materials.length} Materials`,
    };
    scene.add(endMesh);
    clickableMeshes.push(endMesh);

    const endLabel = createLabelSprite(`OUTPUT: ${partName}`, `${routes.length} Steps`, '#f59e0b');
    endLabel.position.set(endPos.x, endPos.y + 1.15, endPos.z);
    scene.add(endLabel);

    if (routes.length > 0) {
      const lastPos = stepPositions.get(routes[routes.length - 1].stepNo);
      if (lastPos) {
        const mid = new THREE.Vector3((lastPos.x + endPos.x) / 2, 0.9, 0);
        flowCurves.push({ curve: new THREE.CatmullRomCurve3([lastPos.clone(), mid, endPos.clone()]), color: 0xf59e0b });
      }
    }

    // Tubes & Particles
    const particles: { mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; t: number }[] = [];
    flowCurves.forEach(({ curve, color }, idx) => {
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.04, 8, false),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45 })
      );
      scene.add(tube);

      for (let p = 0; p < 2; p++) {
        const pMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        scene.add(pMesh);
        particles.push({ mesh: pMesh, curve, t: (p * 0.5 + idx * 0.15) % 1 });
      }
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes);
      if (hits.length > 0) {
        const hit = hits[0].object;
        renderer.domElement.style.cursor = 'pointer';
        setHoveredLabel({
          title: hit.userData.title || '',
          subtitle: hit.userData.subtitle || '',
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredLabel(null);
      }
    };

    const onClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes);
      if (hits.length > 0 && hits[0].object.userData?.stepId && onSelectStep) {
        onSelectStep(hits[0].object.userData.stepId);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('click', onClick);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (isPlayingRef.current) {
        endMesh.rotation.y += 0.01;
        particles.forEach((p) => {
          p.t = (p.t + 0.005) % 1;
          p.curve.getPointAt(p.t, p.mesh.position);
        });
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      controls.dispose();
      renderer.dispose();
    };
  }, [materials, routes, partName, selectedStepId, onSelectStep]);

  return (
    <div className="relative w-full h-[360px] rounded-xl overflow-hidden border border-slate-800 bg-[#090e1a] select-none">
      <div ref={mountRef} className="w-full h-full" />

      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 pointer-events-none">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/85 border border-slate-700/70 text-[10px] font-bold text-slate-200 backdrop-blur-sm">
          <Sparkles size={11} className="text-cyan-400" />
          3D Manufacturing Flow
        </span>
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setIsPlaying((p) => !p)}
          className="p-1.5 rounded-lg bg-slate-900/85 hover:bg-slate-800 border border-slate-700/70 text-slate-200 transition-colors"
          title={isPlaying ? 'Pause Flow' : 'Play Flow'}
        >
          {isPlaying ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate((r) => !r)}
          className={`p-1.5 rounded-lg border transition-colors ${
            autoRotate
              ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
              : 'bg-slate-900/85 hover:bg-slate-800 border-slate-700/70 text-slate-200'
          }`}
          title="Toggle Auto-Rotate"
        >
          <Eye size={13} />
        </button>
        <button
          type="button"
          onClick={resetCamera}
          className="p-1.5 rounded-lg bg-slate-900/85 hover:bg-slate-800 border border-slate-700/70 text-slate-200 transition-colors"
          title="Reset 3D Camera"
        >
          <RotateCcw size={13} />
        </button>
      </div>

      {hoveredLabel && (
        <div
          style={{
            left: Math.min(hoveredLabel.x + 14, 560),
            top: Math.max(hoveredLabel.y - 12, 12),
          }}
          className="absolute z-20 pointer-events-none px-3 py-2 rounded-lg bg-slate-950/95 border border-slate-700 shadow-xl backdrop-blur-md"
        >
          <div className="text-xs font-bold text-white">{hoveredLabel.title}</div>
          {hoveredLabel.subtitle && (
            <div className="text-[10.5px] text-slate-300 font-mono mt-0.5">{hoveredLabel.subtitle}</div>
          )}
        </div>
      )}
    </div>
  );
};
