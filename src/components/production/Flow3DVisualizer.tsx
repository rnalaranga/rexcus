import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw, Play, Pause, Eye, GitBranch } from 'lucide-react';
import type { WoBomMaterial, WoRouteStep } from '@/pages/production/WorkOrderAdjustPage';

interface Flow3DVisualizerProps {
  materials: WoBomMaterial[];
  routes: WoRouteStep[];
  partName?: string;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string) => void;
}

const getProcessTheme = (processName: string): { hex: number; css: string; bg: string } => {
  const p = (processName || '').toLowerCase();
  if (p.includes('cut') || p.includes('saw')) return { hex: 0x06b6d4, css: '#0891b2', bg: '#ecfeff' };
  if (p.includes('lathe') || p.includes('turn')) return { hex: 0x3b82f6, css: '#2563eb', bg: '#eff6ff' };
  if (p.includes('mill')) return { hex: 0x8b5cf6, css: '#7c3aed', bg: '#f5f3ff' };
  if (p.includes('weld') || p.includes('bend') || p.includes('press')) return { hex: 0xf59e0b, css: '#d97706', bg: '#fffbeb' };
  if (p.includes('grind') || p.includes('bore') || p.includes('slot')) return { hex: 0xec4899, css: '#db2777', bg: '#fdf2f8' };
  if (p.includes('qc') || p.includes('inspect')) return { hex: 0x10b981, css: '#059669', bg: '#ecfdf5' };
  return { hex: 0x6366f1, css: '#4f46e5', bg: '#eef2ff' };
};

const createFlowCardTexture = (
  badge: string,
  title: string,
  subtitle: string,
  footer: string,
  accentCss: string,
  tintBg: string,
  isSelected = false
) => {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Card background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle tinted top header bar
    ctx.fillStyle = tintBg;
    ctx.fillRect(0, 0, canvas.width, 86);

    // Accent top stripe
    ctx.fillStyle = isSelected ? '#f59e0b' : accentCss;
    ctx.fillRect(0, 0, canvas.width, 14);

    // Outer border
    ctx.strokeStyle = isSelected ? '#f59e0b' : accentCss;
    ctx.lineWidth = isSelected ? 12 : 6;
    ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

    // Badge text
    ctx.fillStyle = accentCss;
    ctx.font = 'bold 26px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(badge.toUpperCase().slice(0, 26), 28, 60);

    // Main title
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px Inter, system-ui, sans-serif';
    ctx.fillText(title.slice(0, 22), 28, 150);
    if (title.length > 22) {
      ctx.fillText(title.slice(22, 44), 28, 192);
    }

    // Subtitle
    if (subtitle) {
      ctx.fillStyle = '#475569';
      ctx.font = '600 24px monospace';
      ctx.fillText(subtitle.slice(0, 30), 28, 240);
    }

    // Footer pill
    if (footer) {
      ctx.fillStyle = '#64748b';
      ctx.font = '600 21px Inter, system-ui, sans-serif';
      ctx.fillText(footer.slice(0, 34), 28, 286);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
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
    badge: string;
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
      cameraRef.current.position.set(0, 7.2, 13.5);
      controlsRef.current.target.set(0, 0.3, 0);
      controlsRef.current.update();
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 860;
    const height = container.clientHeight || 390;

    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 7.2, 13.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 5.5;
    controls.maxDistance = 28;
    controls.target.set(0, 0.3, 0);
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 0.55;
    controlsRef.current = controls;

    // Bright Studio Lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(8, 16, 10);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.5);
    fillLight.position.set(-10, 8, -8);
    scene.add(fillLight);

    // Soft Shadow-Receiving Floor
    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(44, 24),
      new THREE.ShadowMaterial({ opacity: 0.1 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = -0.35;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    const clickableMeshes: THREE.Mesh[] = [];
    const flowPaths: { curve: THREE.CatmullRomCurve3; color: number }[] = [];
    const stepPositions = new Map<number, THREE.Vector3>();
    const matPositions = new Map<string, THREE.Vector3>();

    const totalCols = Math.max(routes.length + 2, 3);
    const colSpacing = Math.min(3.5, 19.5 / Math.max(totalCols - 1, 1));
    const startX = -((totalCols - 1) * colSpacing) / 2;

    const create3DFlowCard = (
      pos: THREE.Vector3,
      w: number,
      h: number,
      d: number,
      texture: THREE.CanvasTexture,
      sideColor: number,
      userData: any
    ) => {
      const sideMat = new THREE.MeshPhysicalMaterial({
        color: sideColor,
        roughness: 0.3,
        metalness: 0.08,
        clearcoat: 0.4,
      });
      const faceMat = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.35,
        metalness: 0.02,
      });
      // BoxGeometry material order: +x, -x, +y (top), -y, +z (front), -z
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, d, h),
        [sideMat, sideMat, faceMat, sideMat, sideMat, sideMat]
      );
      mesh.position.copy(pos);
      mesh.rotation.x = 0.22; // Slight ergonomic tilt toward viewer like an architectural flowchart board
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = userData;
      scene.add(mesh);
      clickableMeshes.push(mesh);
      return mesh;
    };

    const addArrowConnector = (from: THREE.Vector3, to: THREE.Vector3, colorHex: number, arcLift = 0.55) => {
      const mid = new THREE.Vector3(
        (from.x + to.x) / 2,
        Math.max(from.y, to.y) + arcLift,
        (from.z + to.z) / 2
      );
      const curve = new THREE.CatmullRomCurve3([from.clone(), mid, to.clone()]);
      flowPaths.push({ curve, color: colorHex });

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.045, 8, false),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: 0.3,
          transparent: true,
          opacity: 0.72,
        })
      );
      scene.add(tube);

      // 3D Arrowhead Cone at the end of the curve
      const endTangent = curve.getTangent(0.98).normalize();
      const arrowPos = curve.getPoint(0.95);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.34, 12),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.25 })
      );
      cone.position.copy(arrowPos);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), endTangent);
      scene.add(cone);
    };

    // 1. LEFT COLUMN: BOM Material Flowchart Input Cards
    const matCount = Math.max(materials.length, 1);
    const matSpacing = 1.95;
    const matStartZ = -((matCount - 1) * matSpacing) / 2;

    materials.forEach((mat, idx) => {
      const pos = new THREE.Vector3(startX, 0.15, matStartZ + idx * matSpacing);
      matPositions.set(mat.matNumber, pos);

      const tex = createFlowCardTexture(
        `INPUT • ${mat.matNumber}`,
        mat.material || 'Material',
        `${mat.qty} ${mat.unit}`,
        mat.spec || 'BOM Raw Material',
        '#10b981',
        '#ecfdf5'
      );
      create3DFlowCard(pos, 2.25, 1.4, 0.18, tex, 0x10b981, {
        badge: `BOM Input • ${mat.matNumber}`,
        title: mat.material || 'Material',
        subtitle: `${mat.qty} ${mat.unit}${mat.spec ? ` • ${mat.spec}` : ''}`,
      });
    });

    // 2. MIDDLE SEQUENCE: Route Step Flowchart Cards
    routes.forEach((step, idx) => {
      const x = startX + (idx + 1) * colSpacing;
      const z = 0;
      const pos = new THREE.Vector3(x, 0.25, z);
      stepPositions.set(step.stepNo, pos);

      const theme = getProcessTheme(step.processName);
      const isSelected = selectedStepId === step.id;

      const tex = createFlowCardTexture(
        `STEP ${step.stepNo}`,
        step.processName || 'Process Step',
        `Time: ${step.durationValue} ${step.durationUnit}`,
        step.materialRefs?.length ? `Uses: ${step.materialRefs.join(', ')}` : 'Sequential Operation',
        theme.css,
        theme.bg,
        isSelected
      );
      create3DFlowCard(pos, 2.4, 1.5, 0.22, tex, isSelected ? 0xf59e0b : theme.hex, {
        stepId: step.id,
        badge: `Process Step ${step.stepNo}`,
        title: step.processName,
        subtitle: `${step.durationValue} ${step.durationUnit}${step.materialRefs?.length ? ` • Uses ${step.materialRefs.join(', ')}` : ''}`,
      });

      // Connect Materials -> Step
      (step.materialRefs || []).forEach((ref) => {
        const mPos = matPositions.get(ref);
        if (mPos) {
          addArrowConnector(
            new THREE.Vector3(mPos.x + 1.15, mPos.y, mPos.z),
            new THREE.Vector3(pos.x - 1.25, pos.y, pos.z),
            0x10b981,
            0.55
          );
        }
      });

      // Connect Previous Step -> Current Step
      if (idx > 0) {
        const prevPos = stepPositions.get(routes[idx - 1].stepNo);
        if (prevPos) {
          addArrowConnector(
            new THREE.Vector3(prevPos.x + 1.22, prevPos.y, prevPos.z),
            new THREE.Vector3(pos.x - 1.25, pos.y, pos.z),
            theme.hex,
            0.35
          );
        }
      }
    });

    // 3. RIGHT END: Finished Output Flowchart Card
    const endX = startX + (routes.length + 1) * colSpacing;
    const endPos = new THREE.Vector3(endX, 0.25, 0);
    const endTex = createFlowCardTexture(
      'FINAL OUTPUT',
      partName,
      `${routes.length} Route Step(s)`,
      `${materials.length} BOM Material(s) Ready`,
      '#059669',
      '#ecfdf5'
    );
    create3DFlowCard(endPos, 2.45, 1.55, 0.24, endTex, 0x059669, {
      badge: 'Finished Output',
      title: partName,
      subtitle: `${routes.length} Steps • ${materials.length} Materials`,
    });

    if (routes.length > 0) {
      const lastPos = stepPositions.get(routes[routes.length - 1].stepNo);
      if (lastPos) {
        addArrowConnector(
          new THREE.Vector3(lastPos.x + 1.22, lastPos.y, lastPos.z),
          new THREE.Vector3(endPos.x - 1.28, endPos.y, endPos.z),
          0x059669,
          0.35
        );
      }
    }

    // Animated Flow Pearls along Flowchart Arrows
    const particles: { mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; t: number }[] = [];
    flowPaths.forEach(({ curve, color }, idx) => {
      const pMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.095, 12, 12),
        new THREE.MeshBasicMaterial({ color })
      );
      scene.add(pMesh);
      particles.push({ mesh: pMesh, curve, t: (idx * 0.21) % 1 });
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
          badge: hit.userData.badge || '',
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
      const w = container.clientWidth || 860;
      const h = container.clientHeight || 390;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (isPlayingRef.current) {
        particles.forEach((p) => {
          p.t = (p.t + 0.0055) % 1;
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
    <div className="relative w-full h-[390px] rounded-2xl overflow-hidden border border-theme-subtle bg-gradient-to-b from-surface via-surface2/30 to-surface shadow-xs select-none">
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-Left Light HUD Legend */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 pointer-events-none">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface/95 border border-theme-subtle text-[11px] font-bold text-primary shadow-xs">
          <GitBranch size={12} className="text-rex-500" />
          3D Production Route Flowchart
        </span>
        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
          Materials ({materials.length})
        </span>
        <span className="px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/30 text-[10.5px] font-bold text-blue-700 dark:text-blue-300">
          Process Steps ({routes.length})
        </span>
      </div>

      {/* Top-Right Controls */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setIsPlaying((p) => !p)}
          className="p-1.5 rounded-lg bg-surface/95 hover:bg-surface2 border border-theme-subtle text-secondary transition-colors shadow-xs"
          title={isPlaying ? 'Pause Flow Animation' : 'Play Flow Animation'}
        >
          {isPlaying ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate((r) => !r)}
          className={`p-1.5 rounded-lg border transition-colors shadow-xs ${
            autoRotate
              ? 'bg-rex-500/15 border-rex-500/40 text-rex-600 dark:text-rex-400'
              : 'bg-surface/95 hover:bg-surface2 border-theme-subtle text-secondary'
          }`}
          title="Toggle Auto-Rotate"
        >
          <Eye size={13} />
        </button>
        <button
          type="button"
          onClick={resetCamera}
          className="p-1.5 rounded-lg bg-surface/95 hover:bg-surface2 border border-theme-subtle text-secondary transition-colors shadow-xs"
          title="Reset Camera"
        >
          <RotateCcw size={13} />
        </button>
      </div>

      <div className="absolute bottom-2.5 left-3.5 text-[11px] text-muted pointer-events-none">
        Drag to tilt/rotate 3D flowchart • Scroll to zoom • Click any step card to select
      </div>

      {hoveredLabel && (
        <div
          style={{
            left: Math.min(hoveredLabel.x + 14, 560),
            top: Math.max(hoveredLabel.y - 12, 12),
          }}
          className="absolute z-20 pointer-events-none px-3.5 py-2.5 rounded-xl bg-surface/95 border border-theme-subtle shadow-xl backdrop-blur-md"
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{hoveredLabel.badge}</div>
          <div className="text-xs font-black text-primary mt-0.5">{hoveredLabel.title}</div>
          {hoveredLabel.subtitle && (
            <div className="text-[11px] text-secondary font-mono mt-0.5">{hoveredLabel.subtitle}</div>
          )}
        </div>
      )}
    </div>
  );
};
