import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  RotateCcw,
  Eye,
  TrendingUp,
  Layers,
  Play,
  Pause,
  ArrowUpRight,
  ArrowDownRight,
  Landmark,
} from 'lucide-react';
import { formatCurrency } from '@/lib/utils';

export interface Monthly3DPoint {
  label?: string;
  month?: string;
  revenue: number;
  expenses: number;
  netProfit?: number;
  cashIn?: number;
  cashOut?: number;
  isForecast?: boolean;
}

export interface Aging3DPoint {
  bucket: string;
  receivables: number;
  payables: number;
}

export interface Party3DItem {
  name: string;
  due: number;
  overdue?: number;
  count?: number;
}

export interface CashAccount3DItem {
  id?: string;
  name: string;
  balance: number;
}

interface Finance3DVisualizerProps {
  cashBalance?: number;
  totalReceivables?: number;
  totalPayables?: number;
  netProfit?: number;
  topDebtors?: Party3DItem[];
  topCreditors?: Party3DItem[];
  cashAccounts?: CashAccount3DItem[];
  monthlyData: Monthly3DPoint[];
  agingData?: Aging3DPoint[];
}

type Chart3DMode = 'ecosystem' | 'profit';

const compactAmount = (v: number) => {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `Rs.${(v / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `Rs.${(v / 1_000).toFixed(0)}k`;
  return `Rs.${Math.round(v)}`;
};

const createCleanPillSprite = (label: string, colorHex: string) => {
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 54;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label.slice(0, 20), canvas.width / 2, 34);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  );
  sprite.scale.set(1.5, 0.3, 1);
  return sprite;
};

export const Finance3DVisualizer: React.FC<Finance3DVisualizerProps> = ({
  cashBalance = 0,
  totalReceivables = 0,
  totalPayables = 0,
  topDebtors = [],
  topCreditors = [],
  cashAccounts = [],
  monthlyData,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Chart3DMode>('ecosystem');
  const [autoRotate, setAutoRotate] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [hoveredInfo, setHoveredInfo] = useState<{
    key: string;
    category: string;
    title: string;
    amount: number;
    extra?: string;
    badgeColor: string;
    x: number;
    y: number;
  } | null>(null);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const autoRotateRef = useRef(autoRotate);
  const isPlayingRef = useRef(isPlaying);
  const activeKeyRef = useRef<string | null>(activeKey);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) controlsRef.current.autoRotate = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    activeKeyRef.current = activeKey;
  }, [activeKey]);

  const resetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(0, 5.6, 12.2);
      controlsRef.current.target.set(0, 1.1, 0);
      controlsRef.current.update();
    }
  };

  const debtorsList: Party3DItem[] =
    topDebtors.length > 0
      ? topDebtors.slice(0, 5)
      : [{ name: 'All Customer Invoices', due: totalReceivables, count: 1 }];

  const cashList: CashAccount3DItem[] =
    cashAccounts.length > 0
      ? cashAccounts.slice(0, 4)
      : [{ name: 'Main Cash & Bank', balance: cashBalance }];

  const creditorsList: Party3DItem[] =
    topCreditors.length > 0
      ? topCreditors.slice(0, 5)
      : [{ name: 'All Supplier Bills', due: totalPayables, count: 1 }];

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 400;

    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 5.6, 12.2);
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
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 6.5;
    controls.maxDistance = 22;
    controls.target.set(0, 1.1, 0);
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 0.5;
    controlsRef.current = controls;

    // Soft Architectural Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 0.95);
    hemiLight.position.set(0, 15, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(7, 14, 9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.55);
    rimLight.position.set(-9, 7, -6);
    scene.add(rimLight);

    // Shadow-receiving invisible floor plane
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.ShadowMaterial({ opacity: 0.12 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const clickableMeshes: THREE.Mesh[] = [];
    const pillarRegistry: {
      key: string;
      mesh: THREE.Mesh;
      capRing?: THREE.Mesh;
      tubeMat?: THREE.MeshBasicMaterial;
      targetH: number;
      baseEmissive: number;
    }[] = [];
    const particles: { mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; t: number; speed: number }[] = [];
    const rotatingRings: THREE.Mesh[] = [];

    if (mode === 'ecosystem') {
      // ── ARCHITECTURAL CENTRAL DAIS (LIQUID CASH HUB) ──
      const daisOuter = new THREE.Mesh(
        new THREE.CylinderGeometry(2.25, 2.45, 0.18, 64),
        new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          roughness: 0.25,
          metalness: 0.05,
          clearcoat: 0.6,
        })
      );
      daisOuter.position.set(0, 0.09, 0);
      daisOuter.receiveShadow = true;
      scene.add(daisOuter);

      // Emerald halo ring around center dais
      const haloRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.38, 0.035, 12, 64),
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x10b981,
          emissiveIntensity: 0.35,
          roughness: 0.2,
        })
      );
      haloRing.rotation.x = Math.PI / 2;
      haloRing.position.set(0, 0.19, 0);
      scene.add(haloRing);
      rotatingRings.push(haloRing);

      // Subtle Left & Right Arc Floor Pads
      const leftPad = new THREE.Mesh(
        new THREE.CylinderGeometry(2.35, 2.45, 0.1, 48),
        new THREE.MeshStandardMaterial({ color: 0xeff6ff, roughness: 0.4, transparent: true, opacity: 0.7 })
      );
      leftPad.position.set(-5.0, 0.05, 0);
      leftPad.receiveShadow = true;
      scene.add(leftPad);

      const rightPad = new THREE.Mesh(
        new THREE.CylinderGeometry(2.35, 2.45, 0.1, 48),
        new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.4, transparent: true, opacity: 0.7 })
      );
      rightPad.position.set(5.0, 0.05, 0);
      rightPad.receiveShadow = true;
      scene.add(rightPad);

      const globalMax = Math.max(
        ...debtorsList.map((d) => Math.abs(Number(d.due || 0))),
        ...cashList.map((c) => Math.abs(Number(c.balance || 0))),
        ...creditorsList.map((c) => Math.abs(Number(c.due || 0))),
        1
      );

      const centerHub = new THREE.Vector3(0, 1.35, 0);

      // ── CENTER: Liquid Cash Crystal Pillars ──
      const cCount = cashList.length;
      cashList.forEach((acc, idx) => {
        const key = `cash-${idx}`;
        const angle = cCount === 1 ? 0 : (idx / cCount) * Math.PI * 2 + Math.PI / 4;
        const r = cCount === 1 ? 0 : 0.95;
        const cx = Math.cos(angle) * r;
        const cz = Math.sin(angle) * r;
        const val = Number(acc.balance || 0);
        const h = Math.max(0.55, (Math.abs(val) / globalMax) * 3.5);

        const mat = new THREE.MeshPhysicalMaterial({
          color: 0x10b981,
          emissive: 0x059669,
          emissiveIntensity: 0.12,
          roughness: 0.18,
          metalness: 0.12,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
        });
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 1, 32), mat);
        mesh.position.set(cx, 0.18, cz);
        mesh.scale.y = 0.01;
        mesh.castShadow = true;
        mesh.userData = {
          key,
          category: 'Liquid Cash & Bank',
          title: acc.name,
          amount: val,
          extra: 'Available liquid balance',
          badgeColor: 'text-emerald-600 dark:text-emerald-400',
        };
        scene.add(mesh);
        clickableMeshes.push(mesh);

        const capRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.44, 0.03, 10, 32),
          new THREE.MeshBasicMaterial({ color: 0x34d399 })
        );
        capRing.rotation.x = Math.PI / 2;
        capRing.position.set(cx, 0.2, cz);
        scene.add(capRing);

        pillarRegistry.push({ key, mesh, capRing, targetH: h, baseEmissive: 0.12 });
      });

      // ── LEFT ARC: Top Receivables (Customers Owe Us) ──
      const dCount = debtorsList.length;
      debtorsList.forEach((d, idx) => {
        const key = `ar-${idx}`;
        const spread = dCount === 1 ? 0 : (idx / (dCount - 1) - 0.5) * Math.PI * 0.85;
        const x = -5.0 - Math.cos(spread) * 1.15;
        const z = Math.sin(spread) * 1.65;
        const val = Number(d.due || 0);
        const h = Math.max(0.4, (Math.abs(val) / globalMax) * 3.5);

        const mat = new THREE.MeshPhysicalMaterial({
          color: 0x3b82f6,
          emissive: 0x2563eb,
          emissiveIntensity: 0.1,
          roughness: 0.2,
          metalness: 0.1,
          clearcoat: 0.8,
        });
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 1, 28), mat);
        mesh.position.set(x, 0.1, z);
        mesh.scale.y = 0.01;
        mesh.castShadow = true;
        mesh.userData = {
          key,
          category: 'Top Receivable (Money Coming In)',
          title: d.name,
          amount: val,
          extra: d.overdue ? `Overdue: ${formatCurrency(d.overdue, true)}` : `${d.count || 1} unpaid invoice(s)`,
          badgeColor: 'text-blue-600 dark:text-blue-400',
        };
        scene.add(mesh);
        clickableMeshes.push(mesh);

        const capRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.38, 0.028, 10, 28),
          new THREE.MeshBasicMaterial({ color: 0x60a5fa })
        );
        capRing.rotation.x = Math.PI / 2;
        capRing.position.set(x, 0.12, z);
        scene.add(capRing);

        // Luminous Blue Flow Ribbon -> Center Hub
        const fromPt = new THREE.Vector3(x, Math.max(h * 0.78, 0.5), z);
        const midPt = new THREE.Vector3((x + 0) / 2, Math.max(h, 1.9) + 0.9, z * 0.45);
        const curve = new THREE.CatmullRomCurve3([fromPt, midPt, centerHub.clone()]);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: 0x3b82f6,
          transparent: true,
          opacity: 0.24,
        });
        scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.028, 8, false), tubeMat));

        const pearl = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0x2563eb })
        );
        scene.add(pearl);
        particles.push({ mesh: pearl, curve, t: (idx * 0.21) % 1, speed: 0.0045 });

        pillarRegistry.push({ key, mesh, capRing, tubeMat, targetH: h, baseEmissive: 0.1 });
      });

      // ── RIGHT ARC: Top Payables (Suppliers We Need to Pay) ──
      const pCount = creditorsList.length;
      creditorsList.forEach((c, idx) => {
        const key = `ap-${idx}`;
        const spread = pCount === 1 ? 0 : (idx / (pCount - 1) - 0.5) * Math.PI * 0.85;
        const x = 5.0 + Math.cos(spread) * 1.15;
        const z = Math.sin(spread) * 1.65;
        const val = Number(c.due || 0);
        const h = Math.max(0.4, (Math.abs(val) / globalMax) * 3.5);

        const mat = new THREE.MeshPhysicalMaterial({
          color: 0xf59e0b,
          emissive: 0xd97706,
          emissiveIntensity: 0.1,
          roughness: 0.2,
          metalness: 0.1,
          clearcoat: 0.8,
        });
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 1, 28), mat);
        mesh.position.set(x, 0.1, z);
        mesh.scale.y = 0.01;
        mesh.castShadow = true;
        mesh.userData = {
          key,
          category: 'Top Payable (Money Going Out)',
          title: c.name,
          amount: val,
          extra: c.overdue ? `Overdue: ${formatCurrency(c.overdue, true)}` : `${c.count || 1} unpaid bill(s)`,
          badgeColor: 'text-amber-600 dark:text-amber-400',
        };
        scene.add(mesh);
        clickableMeshes.push(mesh);

        const capRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.38, 0.028, 10, 28),
          new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
        );
        capRing.rotation.x = Math.PI / 2;
        capRing.position.set(x, 0.12, z);
        scene.add(capRing);

        // Luminous Amber Flow Ribbon: Center Hub -> Supplier
        const toPt = new THREE.Vector3(x, Math.max(h * 0.78, 0.5), z);
        const midPt = new THREE.Vector3((0 + x) / 2, Math.max(h, 1.9) + 0.9, z * 0.45);
        const curve = new THREE.CatmullRomCurve3([centerHub.clone(), midPt, toPt]);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.24,
        });
        scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.028, 8, false), tubeMat));

        const pearl = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xd97706 })
        );
        scene.add(pearl);
        particles.push({ mesh: pearl, curve, t: (idx * 0.25) % 1, speed: 0.0045 });

        pillarRegistry.push({ key, mesh, capRing, tubeMat, targetH: h, baseEmissive: 0.1 });
      });

      // Only 3 Clean Minimal Zone Titles (zero clutter!)
      const lblIn = createCleanPillSprite('RECEIVABLES (IN)', '#3b82f6');
      lblIn.position.set(-5.0, 0.25, 2.55);
      scene.add(lblIn);

      const lblCash = createCleanPillSprite('LIQUID CASH HUB', '#10b981');
      lblCash.position.set(0, 0.3, 2.75);
      scene.add(lblCash);

      const lblOut = createCleanPillSprite('PAYABLES (OUT)', '#f59e0b');
      lblOut.position.set(5.0, 0.25, 2.55);
      scene.add(lblOut);
    } else {
      // ── MODE 2: MONTHLY SALES vs EXPENSES & 3-MONTH AI FORECAST (3D) ──
      const basePlate = new THREE.Mesh(
        new THREE.BoxGeometry(15.5, 0.14, 4.2),
        new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.3, clearcoat: 0.4 })
      );
      basePlate.position.set(0, 0.07, 0);
      basePlate.receiveShadow = true;
      scene.add(basePlate);

      const items = (monthlyData.slice(-9).length > 0
        ? monthlyData.slice(-9)
        : [{ label: 'Current', revenue: 0, expenses: 0 }]
      ).map((m) => {
        const a = Number(m.revenue || 0);
        const b = Number(m.expenses || 0);
        const net = Number(m.netProfit !== undefined ? m.netProfit : a - b);
        return {
          title: String(m.label || m.month || 'Month'),
          valA: a,
          valB: b,
          net,
          isForecast: Boolean(m.isForecast),
        };
      });

      const maxVal = Math.max(...items.flatMap((it) => [Math.abs(it.valA), Math.abs(it.valB)]), 1);
      const spacing = Math.min(1.85, 13.5 / Math.max(items.length, 1));
      const startX = -((items.length - 1) * spacing) / 2;
      const trendPoints: THREE.Vector3[] = [];

      const firstForecastIdx = items.findIndex((it) => it.isForecast);
      if (firstForecastIdx >= 0) {
        const fStartX = startX + firstForecastIdx * spacing - spacing * 0.48;
        const fEndX = startX + (items.length - 1) * spacing + spacing * 0.48;
        const fWidth = Math.max(1.4, fEndX - fStartX);
        const fCenterX = (fStartX + fEndX) / 2;

        const fZone = new THREE.Mesh(
          new THREE.BoxGeometry(fWidth, 0.04, 3.9),
          new THREE.MeshStandardMaterial({ color: 0x6366f1, transparent: true, opacity: 0.14 })
        );
        fZone.position.set(fCenterX, 0.16, 0);
        scene.add(fZone);

        const fLbl = createCleanPillSprite('3-MONTH FORECAST →', '#6366f1');
        fLbl.position.set(fCenterX, 4.15, -0.4);
        scene.add(fLbl);
      }

      items.forEach((it, idx) => {
        const x = startX + idx * spacing;
        const hA = Math.max(0.22, (it.valA / maxVal) * 3.4);
        const hB = Math.max(0.22, (it.valB / maxVal) * 3.4);

        const meshA = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.26, 1, 24),
          new THREE.MeshPhysicalMaterial({
            color: it.isForecast ? 0x6366f1 : 0x10b981,
            roughness: 0.22,
            clearcoat: 0.7,
          })
        );
        meshA.position.set(x - 0.28, 0.14, 0);
        meshA.scale.y = 0.01;
        meshA.castShadow = true;
        meshA.userData = {
          key: `m-a-${idx}`,
          category: it.isForecast ? 'Forecasted Sales (Money In)' : 'Monthly Sales (Money In)',
          title: it.title,
          amount: it.valA,
          extra: `Net Profit: ${formatCurrency(it.net, true)}`,
          badgeColor: 'text-emerald-600',
        };
        scene.add(meshA);
        clickableMeshes.push(meshA);
        pillarRegistry.push({ key: `m-a-${idx}`, mesh: meshA, targetH: hA, baseEmissive: 0 });

        const meshB = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.26, 1, 24),
          new THREE.MeshPhysicalMaterial({
            color: it.isForecast ? 0xa855f7 : 0xf43f5e,
            roughness: 0.22,
            clearcoat: 0.7,
          })
        );
        meshB.position.set(x + 0.28, 0.14, 0);
        meshB.scale.y = 0.01;
        meshB.castShadow = true;
        meshB.userData = {
          key: `m-b-${idx}`,
          category: it.isForecast ? 'Forecasted Expenses (Money Out)' : 'Monthly Expenses (Money Out)',
          title: it.title,
          amount: it.valB,
          extra: `Net Profit: ${formatCurrency(it.net, true)}`,
          badgeColor: 'text-rose-600',
        };
        scene.add(meshB);
        clickableMeshes.push(meshB);
        pillarRegistry.push({ key: `m-b-${idx}`, mesh: meshB, targetH: hB, baseEmissive: 0 });

        const mLbl = createCleanPillSprite(it.title, it.isForecast ? '#6366f1' : '#94a3b8');
        mLbl.scale.set(1.1, 0.22, 1);
        mLbl.position.set(x, 0.24, 1.45);
        scene.add(mLbl);

        trendPoints.push(new THREE.Vector3(x, Math.max(hA, hB) + 0.65, 0));
      });

      if (trendPoints.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(trendPoints);
        scene.add(
          new THREE.Mesh(
            new THREE.TubeGeometry(curve, 36, 0.035, 8, false),
            new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.2 })
          )
        );
      }
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes);
      if (hits.length > 0) {
        const d = hits[0].object.userData;
        renderer.domElement.style.cursor = 'pointer';
        setActiveKey(d.key);
        setHoveredInfo({
          key: d.key,
          category: d.category,
          title: d.title,
          amount: d.amount,
          extra: d.extra,
          badgeColor: d.badgeColor,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredInfo(null);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 400;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);

      const curActive = activeKeyRef.current;

      pillarRegistry.forEach((p) => {
        const isHighlighted = curActive === p.key;
        const targetHeight = isHighlighted ? p.targetH * 1.07 : p.targetH;
        p.mesh.scale.y = THREE.MathUtils.lerp(p.mesh.scale.y, targetHeight, 0.1);
        const baseOffset = p.key.startsWith('cash-') ? 0.18 : 0.1;
        p.mesh.position.y = baseOffset + p.mesh.scale.y / 2;

        if (p.capRing) {
          p.capRing.position.y = baseOffset + p.mesh.scale.y + 0.02;
        }
        const mat = p.mesh.material as THREE.MeshPhysicalMaterial;
        if (mat && mat.emissiveIntensity !== undefined) {
          mat.emissiveIntensity = THREE.MathUtils.lerp(
            mat.emissiveIntensity,
            isHighlighted ? 0.55 : p.baseEmissive,
            0.12
          );
        }
        if (p.tubeMat) {
          p.tubeMat.opacity = THREE.MathUtils.lerp(
            p.tubeMat.opacity,
            isHighlighted ? 0.85 : curActive ? 0.12 : 0.28,
            0.12
          );
        }
      });

      rotatingRings.forEach((r) => {
        r.rotation.z += 0.004;
      });

      if (isPlayingRef.current) {
        particles.forEach((pt) => {
          pt.t = (pt.t + pt.speed) % 1;
          pt.curve.getPointAt(pt.t, pt.mesh.position);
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
      controls.dispose();
      renderer.dispose();
    };
  }, [cashBalance, totalReceivables, totalPayables, topDebtors, topCreditors, cashAccounts, monthlyData, mode]);

  const netPosition = cashBalance + totalReceivables - totalPayables;

  return (
    <div className="w-full rounded-2xl overflow-hidden border border-theme-subtle bg-gradient-to-b from-surface via-surface2/25 to-surface shadow-sm select-none">
      {/* Top Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-theme-subtle bg-surface/90 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('ecosystem');
              setActiveKey(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'ecosystem'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-surface2/70 text-secondary hover:text-primary'
            }`}
          >
            <Layers size={13} />
            All-in-One 3D Cash Flow Hub
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('profit');
              setActiveKey(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'profit'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-surface2/70 text-secondary hover:text-primary'
            }`}
          >
            <TrendingUp size={13} />
            3D Monthly Sales &amp; Forecast
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="p-1.5 rounded-lg bg-surface hover:bg-surface2 border border-theme-subtle text-secondary transition-colors"
            title={isPlaying ? 'Pause Flow' : 'Play Flow'}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button
            type="button"
            onClick={() => setAutoRotate((r) => !r)}
            className={`p-1.5 rounded-lg border transition-colors ${
              autoRotate
                ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-600 dark:text-indigo-400'
                : 'bg-surface hover:bg-surface2 border-theme-subtle text-secondary'
            }`}
            title="Auto-Rotate"
          >
            <Eye size={14} />
          </button>
          <button
            type="button"
            onClick={resetCamera}
            className="p-1.5 rounded-lg bg-surface hover:bg-surface2 border border-theme-subtle text-secondary transition-colors"
            title="Reset Camera"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* Main Layout: Linked Left Panel (Receivables) | Center 3D Canvas | Linked Right Panel (Payables) */}
      <div className="grid grid-cols-1 xl:grid-cols-12">
        {mode === 'ecosystem' && (
          <div className="xl:col-span-3 p-3.5 border-b xl:border-b-0 xl:border-r border-theme-subtle bg-surface/60 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1">
                <ArrowUpRight size={13} /> Top Receivables (In)
              </span>
              <span className="text-xs font-mono font-black text-primary">
                {compactAmount(totalReceivables)}
              </span>
            </div>
            <div className="space-y-1.5">
              {debtorsList.map((d, idx) => {
                const k = `ar-${idx}`;
                const isAct = activeKey === k;
                return (
                  <div
                    key={k}
                    onMouseEnter={() => setActiveKey(k)}
                    onMouseLeave={() => setActiveKey(null)}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition-all ${
                      isAct
                        ? 'bg-blue-500/15 border-blue-500 shadow-xs translate-x-0.5'
                        : 'bg-surface border-theme-subtle hover:border-blue-400/60'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-primary truncate">{d.name}</div>
                      <div className="text-[10px] text-muted">{d.count || 1} invoice(s)</div>
                    </div>
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400 shrink-0">
                      {compactAmount(d.due)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Center 3D Stage */}
        <div className={`${mode === 'ecosystem' ? 'xl:col-span-6' : 'xl:col-span-12'} relative h-[400px]`}>
          <div ref={mountRef} className="w-full h-full" />

          {/* Clean Executive Summary Dock at Bottom of 3D Stage */}
          {mode === 'ecosystem' && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-3 px-4 py-2 rounded-2xl bg-surface/90 border border-theme-subtle shadow-lg backdrop-blur-md text-xs whitespace-nowrap">
              <div className="flex items-center gap-1.5">
                <Landmark size={13} className="text-emerald-500" />
                <span className="text-muted">Liquid Cash:</span>
                <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                  {compactAmount(cashBalance)}
                </strong>
              </div>
              <span className="text-theme-subtle">|</span>
              <div className="flex items-center gap-1.5">
                <span className="text-muted">Net Position:</span>
                <strong
                  className={`font-mono ${
                    netPosition >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {compactAmount(netPosition)}
                </strong>
              </div>
            </div>
          )}

          {/* Hover Tooltip */}
          {hoveredInfo && (
            <div
              style={{
                left: Math.min(hoveredInfo.x + 16, 420),
                top: Math.max(hoveredInfo.y - 16, 12),
              }}
              className="absolute z-20 pointer-events-none px-3.5 py-2.5 rounded-xl bg-surface/95 border border-theme-subtle shadow-2xl backdrop-blur-md min-w-[210px]"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                {hoveredInfo.category}
              </div>
              <div className="text-xs font-black text-primary border-b border-theme-subtle pb-1 mb-1">
                {hoveredInfo.title}
              </div>
              <div className={`text-sm font-mono font-black ${hoveredInfo.badgeColor}`}>
                {formatCurrency(hoveredInfo.amount, true)}
              </div>
              {hoveredInfo.extra && (
                <div className="text-[10.5px] text-secondary mt-0.5">{hoveredInfo.extra}</div>
              )}
            </div>
          )}
        </div>

        {/* Linked Right Panel (Payables) */}
        {mode === 'ecosystem' && (
          <div className="xl:col-span-3 p-3.5 border-t xl:border-t-0 xl:border-l border-theme-subtle bg-surface/60 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <ArrowDownRight size={13} /> Top Payables (Out)
              </span>
              <span className="text-xs font-mono font-black text-primary">
                {compactAmount(totalPayables)}
              </span>
            </div>
            <div className="space-y-1.5">
              {creditorsList.map((c, idx) => {
                const k = `ap-${idx}`;
                const isAct = activeKey === k;
                return (
                  <div
                    key={k}
                    onMouseEnter={() => setActiveKey(k)}
                    onMouseLeave={() => setActiveKey(null)}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition-all ${
                      isAct
                        ? 'bg-amber-500/15 border-amber-500 shadow-xs -translate-x-0.5'
                        : 'bg-surface border-theme-subtle hover:border-amber-400/60'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-primary truncate">{c.name}</div>
                      <div className="text-[10px] text-muted">{c.count || 1} bill(s)</div>
                    </div>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400 shrink-0">
                      {compactAmount(c.due)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Liquid Cash Accounts Mini Strip */}
            <div className="pt-2.5 mt-2 border-t border-theme-subtle space-y-1">
              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Liquid Cash Accounts (Center)
              </div>
              {cashList.map((acc, idx) => {
                const k = `cash-${idx}`;
                const isAct = activeKey === k;
                return (
                  <div
                    key={k}
                    onMouseEnter={() => setActiveKey(k)}
                    onMouseLeave={() => setActiveKey(null)}
                    className={`flex items-center justify-between px-2 py-1 rounded-lg text-[11px] cursor-pointer transition-colors ${
                      isAct ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold' : 'text-secondary hover:bg-surface2/60'
                    }`}
                  >
                    <span className="truncate pr-2">{acc.name}</span>
                    <span className="font-mono font-bold shrink-0">{compactAmount(acc.balance)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
