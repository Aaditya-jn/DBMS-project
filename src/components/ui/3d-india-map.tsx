"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { geoMercator } from 'd3-geo';
import {
  CircleHelp,
  Construction,
  MapPin,
  RotateCcw,
  Shield,
  ThumbsUp,
  Trash2,
  Waves,
  Zap,
} from 'lucide-react';
import { api } from '../../api/client';
import { cn } from '../../lib/utils';

// GeoJSON source: DataMeet India Maps (https://github.com/datameet/maps), openly licensed, simplified for 3D extrusion.
const INDIA_GEOJSON_URL = '/india-states.geojson';
const POLL_INTERVAL_MS = 12_000;
const MAP_WIDTH = 18;
const MAP_HEIGHT = 20;
const MAP_DEPTH = 0.6;
const DEFAULT_CAMERA_POS: [number, number, number] = [0, 17, 17];
const DEFAULT_CAMERA_TARGET: [number, number, number] = [0, MAP_DEPTH * 0.5, 0];

type LngLat = [number, number];
type Ring = LngLat[];
type PolygonCoords = Ring[];
type MultiPolygonCoords = PolygonCoords[];

interface GeoFeature {
  type: 'Feature';
  properties?: {
    ST_NM?: string;
    name?: string;
    [key: string]: unknown;
  };
  geometry:
  | { type: 'Polygon'; coordinates: PolygonCoords }
  | { type: 'MultiPolygon'; coordinates: MultiPolygonCoords }
  | null;
}

interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

export interface IssueMarker {
  id: number;
  title: string;
  category: string;
  location: string;
  latitude: number | string | null;
  longitude: number | string | null;
  status: string;
  priority?: string;
  upvote_count: number;
}

export interface IndiaIssueMapProps {
  className?: string;
  issues?: IssueMarker[];
  onIssueClick?: (issue: IssueMarker) => void;
  autoRotateSpeed?: number;
}

interface PlottedIssue {
  issue: IssueMarker;
  position: [number, number, number];
  isNew: boolean;
}

interface StateMeshData {
  key: string;
  name: string;
  geometry: THREE.ExtrudeGeometry;
  edgesGeometry: THREE.EdgesGeometry;
}

const STATUS_STYLE: Record<
  string,
  { hex: string; badgeBg: string; pillBg: string; dotBg: string; label: string }
> = {
  Pending: {
    hex: '#f59e0b',
    badgeBg: 'bg-amber-500 text-white border-amber-200/90',
    pillBg: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    dotBg: 'bg-[#f59e0b]',
    label: 'Pending',
  },
  'In Progress': {
    hex: '#3b82f6',
    badgeBg: 'bg-blue-500 text-white border-blue-200/90',
    pillBg: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
    dotBg: 'bg-[#3b82f6]',
    label: 'In Progress',
  },
  Resolved: {
    hex: '#10b981',
    badgeBg: 'bg-emerald-500/85 text-white border-emerald-200/80',
    pillBg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    dotBg: 'bg-[#10b981]',
    label: 'Resolved',
  },
};

function getStatusStyle(status: string) {
  return STATUS_STYLE[status] ?? STATUS_STYLE.Pending;
}

function getPriorityScale(priority?: string): { heightMult: number; iconMult: number } {
  switch ((priority || 'Medium').toLowerCase()) {
    case 'critical':
      return { heightMult: 1.38, iconMult: 1.28 };
    case 'high':
      return { heightMult: 1.18, iconMult: 1.12 };
    case 'low':
      return { heightMult: 0.78, iconMult: 0.84 };
    default:
      return { heightMult: 1.0, iconMult: 1.0 };
  }
}

type CategoryShapeKey =
  | 'Roads'
  | 'Sanitation'
  | 'Water Supply'
  | 'Electricity'
  | 'Public Safety'
  | 'Other';

function normalizeCategoryKey(category: string): CategoryShapeKey {
  if (
    category === 'Roads' ||
    category === 'Sanitation' ||
    category === 'Water Supply' ||
    category === 'Electricity' ||
    category === 'Public Safety'
  ) {
    return category;
  }
  return 'Other';
}

function createCategoryGeometries(): Record<CategoryShapeKey, THREE.BufferGeometry> {
  // Roads: small flattened diamond / rhombus
  const diamondShape = new THREE.Shape();
  diamondShape.moveTo(0, 0.19);
  diamondShape.lineTo(0.14, 0);
  diamondShape.lineTo(0, -0.19);
  diamondShape.lineTo(-0.14, 0);
  diamondShape.closePath();
  const roads = new THREE.ExtrudeGeometry(diamondShape, {
    depth: 0.06,
    bevelEnabled: false,
    curveSegments: 1,
  });
  roads.center();

  // Sanitation: small cube
  const sanitation = new THREE.BoxGeometry(0.24, 0.24, 0.24);

  // Water Supply: small low-poly droplet (LatheGeometry, 8 radial segments = ~80 tris)
  const dropletPts = [
    new THREE.Vector2(0, -0.15),
    new THREE.Vector2(0.105, -0.115),
    new THREE.Vector2(0.13, -0.02),
    new THREE.Vector2(0.09, 0.07),
    new THREE.Vector2(0.035, 0.15),
    new THREE.Vector2(0, 0.2),
  ];
  const waterSupply = new THREE.LatheGeometry(dropletPts, 8);
  waterSupply.center();

  // Electricity: small flattened zigzag lightning bolt
  const boltShape = new THREE.Shape();
  boltShape.moveTo(0.03, 0.2);
  boltShape.lineTo(-0.11, 0.02);
  boltShape.lineTo(-0.01, 0.02);
  boltShape.lineTo(-0.05, -0.2);
  boltShape.lineTo(0.11, -0.01);
  boltShape.lineTo(0.01, -0.01);
  boltShape.closePath();
  const electricity = new THREE.ExtrudeGeometry(boltShape, {
    depth: 0.06,
    bevelEnabled: false,
    curveSegments: 1,
  });
  electricity.center();

  // Public Safety: small flattened pentagon shield
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(-0.13, 0.16);
  shieldShape.lineTo(0.13, 0.16);
  shieldShape.lineTo(0.13, 0.0);
  shieldShape.lineTo(0, -0.18);
  shieldShape.lineTo(-0.13, 0.0);
  shieldShape.closePath();
  const publicSafety = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.06,
    bevelEnabled: false,
    curveSegments: 1,
  });
  publicSafety.center();

  // Other: default low-poly sphere (8x6 = 80 tris, < 100 tris)
  const other = new THREE.SphereGeometry(0.145, 8, 6);

  return {
    Roads: roads,
    Sanitation: sanitation,
    'Water Supply': waterSupply,
    Electricity: electricity,
    'Public Safety': publicSafety,
    Other: other,
  };
}

let cachedCategoryGeometries: Record<CategoryShapeKey, THREE.BufferGeometry> | null = null;
function getCategoryGeometry(category: string): THREE.BufferGeometry {
  if (!cachedCategoryGeometries) {
    cachedCategoryGeometries = createCategoryGeometries();
  }
  return cachedCategoryGeometries[normalizeCategoryKey(category)];
}

function CategoryIcon({ category, className }: { category: string; className?: string }) {
  switch (category) {
    case 'Roads':
      return <Construction className={className} />;
    case 'Sanitation':
      return <Trash2 className={className} />;
    case 'Water Supply':
      return <Waves className={className} />;
    case 'Electricity':
      return <Zap className={className} />;
    case 'Public Safety':
      return <Shield className={className} />;
    default:
      return <CircleHelp className={className} />;
  }
}

function parseCoord(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function formatTimeHHMM(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      document.documentElement.classList.contains('dark') ||
      window.matchMedia('(prefers-color-scheme: dark)').matches
    );
  });

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      setIsDark(document.documentElement.classList.contains('dark') || media.matches);
    };
    sync();

    media.addEventListener('change', sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => {
      media.removeEventListener('change', sync);
      observer.disconnect();
    };
  }, []);

  return isDark;
}

function buildRingPoints(
  ring: Ring,
  projection: (coords: LngLat) => [number, number] | null
): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (const coord of ring) {
    const projected = projection(coord);
    if (!projected) continue;
    const x = projected[0] - MAP_WIDTH / 2;
    const y = MAP_HEIGHT / 2 - projected[1];
    pts.push(new THREE.Vector2(x, y));
  }
  return pts;
}

function OceanBackdropPlane({ isDark }: { isDark: boolean }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 160);
      if (isDark) {
        grad.addColorStop(0, '#0f3d4f');
        grad.addColorStop(1, '#041421');
      } else {
        grad.addColorStop(0, '#8ec2d6');
        grad.addColorStop(1, '#4f86a3');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [isDark]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, 0]} receiveShadow>
      <planeGeometry args={[140, 140]} />
      <meshStandardMaterial map={texture} roughness={0.92} metalness={0.05} />
    </mesh>
  );
}

function IndiaStatesMesh({
  stateMeshes,
  isDark,
  onHoverState,
}: {
  stateMeshes: StateMeshData[];
  isDark: boolean;
  onHoverState: (updater: string | null | ((prev: string | null) => string | null)) => void;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const topColor = isDark ? '#152b52' : '#d6e3f5';
  const sideColor = isDark ? '#09152b' : '#96aed1';
  const hoverTopColor = isDark ? '#234782' : '#b7ceee';
  const hoverSideColor = isDark ? '#0f2347' : '#7a98c4';
  const baseEmissive = isDark ? '#09162e' : '#000000';
  const hoverEmissive = isDark ? '#173870' : '#1d4ed8';
  const edgeColor = isDark ? '#60a5fa' : '#3b82f6';
  const hoverEdgeColor = isDark ? '#bfdbfe' : '#1d4ed8';
  const aoColor = isDark ? '#030812' : '#475569';

  return (
    <group>
      {stateMeshes.map((state) => {
        const isHovered = hoveredKey === state.key;
        return (
          <group key={state.key}>
            {/* Soft ambient-occlusion base skirt */}
            <mesh
              geometry={state.geometry}
              position={[0, -0.05, 0.08]}
              scale={[1.006, 0.85, 1.006]}
            >
              <meshBasicMaterial
                color={aoColor}
                transparent
                opacity={isDark ? 0.48 : 0.14}
                depthWrite={false}
              />
            </mesh>
            <mesh
              geometry={state.geometry}
              receiveShadow
              castShadow
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredKey(state.key);
                onHoverState(state.name);
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredKey((prev) => (prev === state.key ? null : prev));
                onHoverState((prev) => (prev === state.name ? null : prev));
              }}
            >
              <meshStandardMaterial
                attach="material-0"
                color={isHovered ? hoverTopColor : topColor}
                emissive={isHovered ? hoverEmissive : baseEmissive}
                emissiveIntensity={isHovered ? (isDark ? 0.5 : 0.12) : isDark ? 0.22 : 0}
                metalness={isDark ? 0.32 : 0.16}
                roughness={isDark ? 0.5 : 0.62}
              />
              <meshStandardMaterial
                attach="material-1"
                color={isHovered ? hoverSideColor : sideColor}
                emissive={isHovered ? hoverEmissive : baseEmissive}
                emissiveIntensity={isHovered ? (isDark ? 0.35 : 0.08) : isDark ? 0.12 : 0}
                metalness={isDark ? 0.25 : 0.12}
                roughness={isDark ? 0.72 : 0.78}
              />
            </mesh>
            <lineSegments
              geometry={state.edgesGeometry}
              position={[0, 0.005, 0]}
              renderOrder={2}
            >
              <lineBasicMaterial
                color={isHovered ? hoverEdgeColor : edgeColor}
                transparent
                opacity={isHovered ? 1 : isDark ? 0.8 : 0.78}
                depthWrite={false}
              />
            </lineSegments>
          </group>
        );
      })}
    </group>
  );
}

function IssuePin({
  plotted,
  onPinClick,
}: {
  plotted: PlottedIssue;
  onPinClick: (issue: IssueMarker, position: [number, number, number]) => void;
}) {
  const { issue, position, isNew } = plotted;
  const [hovered, setHovered] = useState(false);
  const liftGroupRef = useRef<THREE.Group>(null);
  const springScaleRef = useRef(1);
  const springScaleVelRef = useRef(0);
  const springYRef = useRef(0);
  const springYVelRef = useRef(0);
  const coreMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const glowMeshRef = useRef<THREE.Mesh>(null);
  const glowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const baseRingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);
  const pulseElapsedRef = useRef(0);

  useEffect(() => {
    if (isNew) {
      pulseElapsedRef.current = 0;
      if (pulseRingRef.current) {
        pulseRingRef.current.visible = true;
      }
    }
  }, [isNew]);

  const isResolved = issue.status === 'Resolved';
  const style = getStatusStyle(issue.status);
  const categoryKey = normalizeCategoryKey(issue.category);
  const iconGeometry = useMemo(() => getCategoryGeometry(issue.category), [issue.category]);
  const { heightMult, iconMult } = getPriorityScale(issue.priority);
  const stemHeight = (isResolved ? 0.44 : 0.68) * heightMult;
  const iconScale = (isResolved ? 0.78 : 1.02) * iconMult;
  const baseRingRadius = (isResolved ? 0.135 : 0.17) * (0.9 + iconMult * 0.1);
  const sphereRadius = (isResolved ? 0.11 : 0.15) * iconMult;
  const phase = (issue.id % 11) * 0.7;

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);

    if (liftGroupRef.current) {
      // Damped harmonic spring for snappy hover bounce
      const targetScale = hovered ? 1.28 : 1;
      const scaleForce = (targetScale - springScaleRef.current) * 240 - 14 * springScaleVelRef.current;
      springScaleVelRef.current += scaleForce * dt;
      springScaleRef.current += springScaleVelRef.current * dt;
      liftGroupRef.current.scale.setScalar(Math.max(0.5, springScaleRef.current));

      const targetY = hovered ? 0.24 : 0;
      const yForce = (targetY - springYRef.current) * 220 - 16 * springYVelRef.current;
      springYVelRef.current += yForce * dt;
      springYRef.current += springYVelRef.current * dt;
      liftGroupRef.current.position.y = Math.max(-0.04, springYRef.current);
    }

    // Soft pulsing glow on the pin icon & outer halo
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + phase);
    if (coreMatRef.current) {
      const baseIntensity = isResolved ? 0.45 : 0.95;
      const targetIntensity = hovered ? 2.1 : baseIntensity + pulse * (isResolved ? 0.2 : 0.45);
      coreMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        coreMatRef.current.emissiveIntensity,
        targetIntensity,
        Math.min(1, dt * 14)
      );
    }
    if (glowMeshRef.current && glowMatRef.current) {
      const haloScale = (hovered ? 1.85 : 1.45) + pulse * (isResolved ? 0.12 : 0.3);
      glowMeshRef.current.scale.setScalar(haloScale);
      glowMatRef.current.opacity = hovered ? 0.48 : (isResolved ? 0.14 : 0.22) + pulse * 0.14;
    }
    if (baseRingMatRef.current) {
      const baseAlpha = isResolved ? 0.32 : 0.52;
      const slowPulse = 0.5 + 0.5 * Math.sin(t * 1.8 + phase);
      baseRingMatRef.current.opacity = hovered ? 0.95 : baseAlpha + slowPulse * 0.24;
      baseRingMatRef.current.emissiveIntensity = hovered ? 1.55 : 0.65 + slowPulse * 0.35;
    }

    if (pulseRingRef.current && isNew) {
      if (pulseElapsedRef.current < 1.5) {
        pulseElapsedRef.current += dt;
        const p = Math.min(1, pulseElapsedRef.current / 1.5);
        const ease = 1 - Math.pow(1 - p, 2);
        const s = 0.7 + ease * 2.5;
        pulseRingRef.current.visible = true;
        pulseRingRef.current.scale.set(s, s, 1);
        const mat = pulseRingRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - p) * 0.85;
      } else {
        pulseRingRef.current.visible = false;
      }
    }
  });

  const handleEnter = () => {
    setHovered(true);
    document.body.style.cursor = 'pointer';
  };

  const handleLeave = () => {
    setHovered(false);
    document.body.style.cursor = 'auto';
  };

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  return (
    <group position={position}>
      {/* Grounded flattened torus ring at the map surface */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.02, 0]}
        scale={[1, 1, 0.35]}
      >
        <torusGeometry args={[baseRingRadius, 0.02, 8, 24]} />
        <meshStandardMaterial
          ref={baseRingMatRef}
          color={style.hex}
          emissive={style.hex}
          emissiveIntensity={0.8}
          transparent
          opacity={isResolved ? 0.4 : 0.68}
        />
      </mesh>

      {/* Subtle center anchor disc inside the base ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <circleGeometry args={[baseRingRadius * 0.45, 16]} />
        <meshBasicMaterial color={style.hex} transparent opacity={isResolved ? 0.3 : 0.55} />
      </mesh>

      {/* Pulse ring when newly added since last poll */}
      {isNew && (
        <mesh ref={pulseRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[0.12, 0.22, 32]} />
          <meshBasicMaterial color={style.hex} transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>
      )}

      <group ref={liftGroupRef}>
        {/* Thin vertical line/stem from map surface up to sphere */}
        <mesh position={[0, stemHeight / 2, 0]}>
          <cylinderGeometry args={[0.016, 0.016, stemHeight, 8]} />
          <meshStandardMaterial
            color={style.hex}
            emissive={style.hex}
            emissiveIntensity={hovered ? 1.4 : isResolved ? 0.4 : 0.8}
            transparent
            opacity={isResolved && !hovered ? 0.68 : 0.95}
          />
        </mesh>

        {/* Soft pulsing glow halo */}
        <mesh ref={glowMeshRef} position={[0, stemHeight, 0]}>
          <sphereGeometry args={[sphereRadius, 16, 16]} />
          <meshBasicMaterial
            ref={glowMatRef}
            color={style.hex}
            transparent
            opacity={isResolved ? 0.18 : 0.28}
            depthWrite={false}
          />
        </mesh>

        {/* Category-specific 3D pin icon */}
        <mesh
          geometry={iconGeometry}
          position={[0, stemHeight, 0]}
          scale={iconScale}
          rotation={categoryKey === 'Sanitation' ? [0.3, 0.65, 0] : [0, 0, 0]}
          onPointerOver={(e) => {
            e.stopPropagation();
            handleEnter();
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            handleLeave();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onPinClick(issue, position);
          }}
        >
          <meshStandardMaterial
            ref={coreMatRef}
            color={style.hex}
            emissive={style.hex}
            emissiveIntensity={isResolved ? 0.45 : 0.95}
            roughness={0.22}
            metalness={0.18}
            transparent
            opacity={isResolved && !hovered ? 0.78 : 1}
          />
        </mesh>

        {/* Invisible slightly larger hit sphere for effortless hover/tap */}
        <mesh
          position={[0, stemHeight, 0]}
          onPointerOver={(e) => {
            e.stopPropagation();
            handleEnter();
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            handleLeave();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onPinClick(issue, position);
          }}
        >
          <sphereGeometry args={[sphereRadius * 1.9, 12, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* CivicFix-styled tooltip card shown on hover */}
        {hovered && (
          <Html
            position={[0, stemHeight + 0.36, 0]}
            center
            zIndexRange={[60, 40]}
            style={{ pointerEvents: 'none' }}
          >
            <div
              className={cn(
                'pointer-events-none w-60 rounded-[14px] border p-3.5 shadow-[0_14px_28px_rgba(32,42,54,0.14)] backdrop-blur-md select-none',
                'border-[#e7e3d9] bg-[#fbfaf6]/95 text-[#28362f]',
                'dark:border-slate-700/80 dark:bg-slate-900/95 dark:text-slate-100'
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold',
                    style.pillBg
                  )}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full', style.dotBg)} />
                  {issue.status}
                </span>
                <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#edf1e8] px-2 py-0.5 text-[10px] font-bold text-[#4a7054] dark:bg-slate-800 dark:text-emerald-300">
                  <ThumbsUp className="h-3 w-3" />
                  {issue.upvote_count}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border',
                    style.badgeBg
                  )}
                >
                  <CategoryIcon category={issue.category} className="h-3 w-3" />
                </span>
                <p className="line-clamp-2 text-xs font-bold leading-snug text-[#283d30] dark:text-slate-100">
                  {issue.title}
                </p>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#ebe8df] pt-2 text-[10px] text-[#7d887d] dark:border-slate-800 dark:text-slate-400">
                <span className="flex min-w-0 items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0 text-[#929c90] dark:text-slate-500" />
                  <span className="truncate">{issue.location}</span>
                </span>
                <span className="shrink-0 font-semibold text-[#5e6d60] dark:text-slate-300">
                  {issue.category}
                </span>
              </div>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}

interface CameraFlight {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
  onArrive?: () => void;
}

function IndiaMapScene({
  stateMeshes,
  plottedIssues,
  isDark,
  autoRotateSpeed,
  resetSignal,
  onHoverState,
  onSelectIssue,
}: {
  stateMeshes: StateMeshData[];
  plottedIssues: PlottedIssue[];
  isDark: boolean;
  autoRotateSpeed: number;
  resetSignal: number;
  onHoverState: (updater: string | null | ((prev: string | null) => string | null)) => void;
  onSelectIssue: (issue: IssueMarker) => void;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const flightRef = useRef<CameraFlight | null>(null);

  useEffect(() => {
    if (resetSignal === 0) return;
    const currentTarget = controlsRef.current
      ? controlsRef.current.target.clone()
      : new THREE.Vector3(...DEFAULT_CAMERA_TARGET);

    flightRef.current = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...DEFAULT_CAMERA_POS),
      startTarget: currentTarget,
      endTarget: new THREE.Vector3(...DEFAULT_CAMERA_TARGET),
      elapsed: 0,
      duration: 0.7,
    };
  }, [resetSignal, camera]);

  const handlePinClick = useCallback(
    (issue: IssueMarker, pinPos: [number, number, number]) => {
      const targetVec = new THREE.Vector3(pinPos[0], pinPos[1] + 0.45, pinPos[2]);
      const destPos = new THREE.Vector3(pinPos[0], pinPos[1] + 5.6, pinPos[2] + 6.4);
      const currentTarget = controlsRef.current
        ? controlsRef.current.target.clone()
        : new THREE.Vector3(0, MAP_DEPTH * 0.5, 0);

      flightRef.current = {
        startPos: camera.position.clone(),
        endPos: destPos,
        startTarget: currentTarget,
        endTarget: targetVec,
        elapsed: 0,
        duration: 0.8,
        onArrive: () => onSelectIssue(issue),
      };
    },
    [camera, onSelectIssue]
  );

  useFrame((_state, delta) => {
    const flight = flightRef.current;
    if (!flight) return;

    flight.elapsed = Math.min(flight.duration, flight.elapsed + delta);
    const rawT = flight.elapsed / flight.duration;
    // Smooth cubic ease-in-out
    const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

    camera.position.lerpVectors(flight.startPos, flight.endPos, ease);
    if (controlsRef.current) {
      controlsRef.current.target.lerpVectors(flight.startTarget, flight.endTarget, ease);
      controlsRef.current.update();
    } else {
      camera.lookAt(flight.endTarget);
    }

    if (rawT >= 1) {
      const cb = flight.onArrive;
      flightRef.current = null;
      cb?.();
    }
  });

  return (
    <>
      <color attach="background" args={[isDark ? '#041421' : '#4f86a3']} />
      <ambientLight
        intensity={isDark ? 0.55 : 0.72}
        color={isDark ? '#b8d4f5' : '#f8fafc'}
      />
      <directionalLight
        position={[14, 20, 12]}
        intensity={isDark ? 1.55 : 1.35}
        color={isDark ? '#e0f2fe' : '#fffbeb'}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={60}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />

      <OceanBackdropPlane isDark={isDark} />

      <IndiaStatesMesh
        stateMeshes={stateMeshes}
        isDark={isDark}
        onHoverState={onHoverState}
      />

      {plottedIssues.map((plotted) => (
        <IssuePin key={plotted.issue.id} plotted={plotted} onPinClick={handlePinClick} />
      ))}

      <OrbitControls
        ref={controlsRef}
        target={DEFAULT_CAMERA_TARGET}
        enableRotate
        enableZoom
        enablePan={false}
        enableDamping
        dampingFactor={0.07}
        minDistance={6}
        maxDistance={36}
        minPolarAngle={0.18}
        maxPolarAngle={Math.PI / 2 - 0.12}
        autoRotate={autoRotateSpeed > 0}
        autoRotateSpeed={autoRotateSpeed}
        onStart={() => {
          flightRef.current = null;
        }}
      />
    </>
  );
}

export function IndiaIssueMap({
  className,
  issues,
  onIssueClick,
  autoRotateSpeed = 0,
}: IndiaIssueMapProps) {
  const navigate = useNavigate();
  const isDark = useIsDarkMode();

  const [geoJson, setGeoJson] = useState<GeoFeatureCollection | null>(null);
  const [geoLoading, setGeoLoading] = useState(true);
  const [geoError, setGeoError] = useState(false);

  const [fetchedIssues, setFetchedIssues] = useState<IssueMarker[]>([]);
  const [issuesLoading, setIssuesLoading] = useState(issues === undefined);
  const [issuesError, setIssuesError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [newIssueIds, setNewIssueIds] = useState<Set<number>>(new Set());
  const [hoveredState, setHoveredState] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  const seenIdsRef = useRef<Set<number>>(new Set());
  const initializedRef = useRef(false);
  const pulseTimeoutsRef = useRef<number[]>([]);

  const trackNewIssues = useCallback((items: IssueMarker[]) => {
    if (!initializedRef.current) {
      seenIdsRef.current = new Set(items.map((i) => i.id));
      initializedRef.current = true;
      return;
    }

    const added: number[] = [];
    for (const item of items) {
      if (!seenIdsRef.current.has(item.id)) {
        seenIdsRef.current.add(item.id);
        added.push(item.id);
      }
    }

    if (added.length > 0) {
      setNewIssueIds((prev) => {
        const next = new Set(prev);
        for (const id of added) next.add(id);
        return next;
      });
      const timer = window.setTimeout(() => {
        setNewIssueIds((prev) => {
          const next = new Set(prev);
          for (const id of added) next.delete(id);
          return next;
        });
      }, 1700);
      pulseTimeoutsRef.current.push(timer);
    }
  }, []);

  useEffect(() => {
    return () => {
      for (const t of pulseTimeoutsRef.current) window.clearTimeout(t);
    };
  }, []);

  // Load India states GeoJSON once
  useEffect(() => {
    const controller = new AbortController();
    setGeoLoading(true);
    setGeoError(false);

    fetch(INDIA_GEOJSON_URL, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load map');
        return res.json() as Promise<GeoFeatureCollection>;
      })
      .then((data) => {
        setGeoJson(data);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setGeoError(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setGeoLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const loadIssues = useCallback(
    async (isPoll: boolean, cancelledRef?: { current: boolean }) => {
      try {
        const res = await api.issues();
        if (cancelledRef?.current) return;
        setFetchedIssues(res.items);
        setIssuesError(null);
        trackNewIssues(res.items);
        setLastUpdated(new Date());
      } catch (err) {
        if (cancelledRef?.current) return;
        if (!isPoll) {
          setFetchedIssues([]);
          const msg =
            err instanceof Error && err.message.includes('VITE_API_URL')
              ? err.message
              : "Couldn't load reports. Check your connection or try again.";
          setIssuesError(msg);
        }
      } finally {
        if (!isPoll && !cancelledRef?.current) {
          setIssuesLoading(false);
        }
      }
    },
    [trackNewIssues]
  );

  const handleRetryIssues = useCallback(() => {
    setIssuesError(null);
    setIssuesLoading(true);
    void loadIssues(false);
  }, [loadIssues]);

  // Self-fetch + 12s live polling when `issues` prop is not provided
  useEffect(() => {
    if (issues !== undefined) {
      setIssuesLoading(false);
      setIssuesError(null);
      trackNewIssues(issues);
      setLastUpdated(new Date());
      return;
    }

    const cancelledRef = { current: false };
    void loadIssues(false, cancelledRef);
    const intervalId = window.setInterval(() => {
      void loadIssues(true, cancelledRef);
    }, POLL_INTERVAL_MS);

    return () => {
      cancelledRef.current = true;
      window.clearInterval(intervalId);
    };
  }, [issues, loadIssues, trackNewIssues]);

  const activeIssues = issues ?? fetchedIssues;

  // Build Mercator projection & extruded Three.js geometries
  const { projection, stateMeshes } = useMemo(() => {
    if (!geoJson) {
      return { projection: null, stateMeshes: [] as StateMeshData[] };
    }

    const proj = geoMercator().fitSize([MAP_WIDTH, MAP_HEIGHT], geoJson as never);
    const meshes: StateMeshData[] = [];

    geoJson.features.forEach((feature, idx) => {
      if (!feature.geometry) return;
      const polygons: PolygonCoords[] =
        feature.geometry.type === 'Polygon'
          ? [feature.geometry.coordinates]
          : feature.geometry.coordinates;

      const shapes: THREE.Shape[] = [];
      for (const poly of polygons) {
        if (!poly.length) continue;
        const outerPts = buildRingPoints(poly[0], proj);
        if (outerPts.length < 3) continue;

        const shape = new THREE.Shape(outerPts);
        for (let h = 1; h < poly.length; h++) {
          const holePts = buildRingPoints(poly[h], proj);
          if (holePts.length >= 3) {
            shape.holes.push(new THREE.Path(holePts));
          }
        }
        shapes.push(shape);
      }

      if (!shapes.length) return;

      const geometry = new THREE.ExtrudeGeometry(shapes, {
        depth: MAP_DEPTH,
        bevelEnabled: false,
        curveSegments: 2,
      });
      geometry.rotateX(-Math.PI / 2);

      const edgesGeometry = new THREE.EdgesGeometry(geometry, 20);
      const name = String(feature.properties?.ST_NM ?? feature.properties?.name ?? `State ${idx + 1}`);

      meshes.push({
        key: `${name}-${idx}`,
        name,
        geometry,
        edgesGeometry,
      });
    });

    return { projection: proj, stateMeshes: meshes };
  }, [geoJson]);

  // Dispose Three.js geometries on change/unmount
  useEffect(() => {
    return () => {
      for (const m of stateMeshes) {
        m.geometry.dispose();
        m.edgesGeometry.dispose();
      }
    };
  }, [stateMeshes]);

  // Project issue coordinates onto the 3D map
  const plottedIssues = useMemo<PlottedIssue[]>(() => {
    if (!projection) return [];
    const seenCoords = new Map<string, number>();
    const results: PlottedIssue[] = [];

    for (const issue of activeIssues) {
      const lat = parseCoord(issue.latitude);
      const lng = parseCoord(issue.longitude);
      if (lat === null || lng === null) continue;

      const projected = projection([lng, lat]);
      if (!projected) continue;

      let x = projected[0] - MAP_WIDTH / 2;
      let z = projected[1] - MAP_HEIGHT / 2;

      // Deterministic small spiral offset if multiple issues share identical coordinates
      const bucket = `${x.toFixed(2)},${z.toFixed(2)}`;
      const count = seenCoords.get(bucket) ?? 0;
      seenCoords.set(bucket, count + 1);
      if (count > 0) {
        const angle = count * 2.39996;
        const radius = 0.22 * Math.sqrt(count);
        x += Math.cos(angle) * radius;
        z += Math.sin(angle) * radius;
      }

      results.push({
        issue,
        position: [x, MAP_DEPTH, z],
        isNew: newIssueIds.has(issue.id),
      });
    }

    return results;
  }, [activeIssues, projection, newIssueIds]);

  const statusCounts = useMemo(() => {
    let pending = 0;
    let inProgress = 0;
    let resolved = 0;
    for (const { issue } of plottedIssues) {
      if (issue.status === 'Resolved') resolved += 1;
      else if (issue.status === 'In Progress') inProgress += 1;
      else pending += 1;
    }
    return { pending, inProgress, resolved };
  }, [plottedIssues]);

  const handleSelectIssue = useCallback(
    (issue: IssueMarker) => {
      if (onIssueClick) {
        onIssueClick(issue);
      } else {
        navigate(`/issues/${issue.id}`);
      }
    },
    [navigate, onIssueClick]
  );

  const isLoading = geoLoading || issuesLoading;
  const unplottedCount = Math.max(0, activeIssues.length - plottedIssues.length);

  return (
    <div className={cn('relative w-full', className)}>
      <div
        className={cn(
          'relative w-full h-[clamp(360px,70vh,720px)] overflow-hidden rounded-2xl border shadow-sm transition-colors',
          'border-slate-200/90 bg-[#eaf0f8]',
          'dark:border-slate-800/90 dark:bg-[#060c1a]'
        )}
      >
        {/* Top-left corner overlay: plotted vs total count + hovered state */}
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 sm:left-4 sm:top-4">
          <div
            className={cn(
              'rounded-xl border px-3 py-1.5 text-xs font-medium backdrop-blur-md shadow-sm',
              'border-slate-200/80 bg-white/80 text-slate-700',
              'dark:border-slate-700/70 dark:bg-slate-900/75 dark:text-slate-200'
            )}
          >
            <span className="font-semibold text-slate-900 dark:text-white">
              {plottedIssues.length}
            </span>{' '}
            of{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              {activeIssues.length}
            </span>{' '}
            plotted
            {unplottedCount > 0 && (
              <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                ({unplottedCount} no coords)
              </span>
            )}
          </div>

          {hoveredState && (
            <div
              className={cn(
                'rounded-xl border px-2.5 py-1.5 text-xs font-medium backdrop-blur-md shadow-sm',
                'border-blue-200/80 bg-white/85 text-slate-800',
                'dark:border-blue-500/30 dark:bg-slate-900/80 dark:text-blue-200'
              )}
            >
              {hoveredState}
            </div>
          )}
        </div>

        {/* Top-right corner overlay: live polling status + reset view */}
        <div className="pointer-events-none absolute right-3 top-3 z-10 flex items-center gap-2 sm:right-4 sm:top-4">
          <button
            type="button"
            onClick={() => setResetSignal((s) => s + 1)}
            title="Reset map camera view"
            className={cn(
              'pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium backdrop-blur-md shadow-sm transition',
              'border-slate-200/80 bg-white/80 text-slate-700 hover:bg-white',
              'dark:border-slate-700/70 dark:bg-slate-900/75 dark:text-slate-200 dark:hover:bg-slate-800'
            )}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset view</span>
          </button>

          <div
            className={cn(
              'inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium backdrop-blur-md shadow-sm',
              'border-slate-200/80 bg-white/80 text-slate-700',
              'dark:border-slate-700/70 dark:bg-slate-900/75 dark:text-slate-200'
            )}
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>
              {lastUpdated ? `Live · updated ${formatTimeHHMM(lastUpdated)}` : 'Live · syncing…'}
            </span>
          </div>
        </div>

        {/* Loading / Error / Empty state overlays */}
        {isLoading ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div
              className={cn(
                'rounded-xl border px-4 py-2.5 text-sm font-medium backdrop-blur-md shadow-md',
                'border-slate-200/80 bg-white/85 text-slate-700',
                'dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-200'
              )}
            >
              Loading map…
            </div>
          </div>
        ) : geoError ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div
              className={cn(
                'rounded-xl border px-4 py-2.5 text-sm font-medium backdrop-blur-md shadow-md',
                'border-rose-200/80 bg-white/90 text-rose-700',
                'dark:border-rose-800/80 dark:bg-slate-900/90 dark:text-rose-300'
              )}
            >
              Unable to load map geometry
            </div>
          </div>
        ) : issuesError ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-4">
            <div
              className={cn(
                'pointer-events-auto flex flex-col items-center gap-2.5 rounded-xl border px-4 py-3 text-center text-xs font-medium backdrop-blur-md shadow-md',
                'border-amber-200/90 bg-white/90 text-slate-800',
                'dark:border-amber-500/30 dark:bg-slate-900/90 dark:text-slate-100'
              )}
            >
              <span>{issuesError}</span>
              <button
                type="button"
                onClick={handleRetryIssues}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                Retry
              </button>
            </div>
          </div>
        ) : (
          plottedIssues.length === 0 && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-4">
              <div
                className={cn(
                  'rounded-xl border px-4 py-2 text-xs font-medium backdrop-blur-md shadow-sm',
                  'border-slate-200/80 bg-white/85 text-slate-600',
                  'dark:border-slate-700/70 dark:bg-slate-900/80 dark:text-slate-300'
                )}
              >
                No issues with a location yet
              </div>
            </div>
          )
        )}

        <div className="absolute inset-0">
          <Canvas
            shadows="soft"
            className="h-full w-full touch-none"
            dpr={[1, 2]}
            camera={{ position: DEFAULT_CAMERA_POS, fov: 42, near: 0.1, far: 200 }}
          >
            <IndiaMapScene
              stateMeshes={stateMeshes}
              plottedIssues={plottedIssues}
              isDark={isDark}
              autoRotateSpeed={autoRotateSpeed}
              resetSignal={resetSignal}
              onHoverState={setHoveredState}
              onSelectIssue={handleSelectIssue}
            />
          </Canvas>
        </div>
      </div>

      {/* Glass legend: below canvas on mobile (<640px), bottom-left overlay on desktop */}
      <div
        className={cn(
          'z-10 mt-3 flex flex-wrap items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs backdrop-blur-md shadow-sm',
          'sm:mt-0 sm:absolute sm:bottom-4 sm:left-4',
          'border-slate-200/80 bg-white/85 text-slate-700',
          'dark:border-slate-700/70 dark:bg-slate-900/80 dark:text-slate-200'
        )}
      >
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
          <span>Pending</span>
          <span className="font-semibold text-slate-900 dark:text-white">{statusCounts.pending}</span>
        </div>
        <span className="h-3 w-px bg-slate-300/80 dark:bg-slate-700" />
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#3b82f6]" />
          <span>In Progress</span>
          <span className="font-semibold text-slate-900 dark:text-white">{statusCounts.inProgress}</span>
        </div>
        <span className="h-3 w-px bg-slate-300/80 dark:bg-slate-700" />
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#10b981]" />
          <span>Resolved</span>
          <span className="font-semibold text-slate-900 dark:text-white">{statusCounts.resolved}</span>
        </div>
      </div>
    </div>
  );
}

export default IndiaIssueMap;
