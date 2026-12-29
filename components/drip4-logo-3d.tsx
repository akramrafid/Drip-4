"use client";

import * as React from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { DRIP4_INNER_4_PATH, DRIP4_OUTER_D_PATH } from "@/components/drip4-mark";

export interface Drip4Logo3DProps {
  /** Compact horizontal variant for mobile drawer header. */
  compact?: boolean;
  /** Enable continuous 3D rotation + interactive pointer tilt. */
  interactive?: boolean;
  className?: string;
}

/**
 * 12 tightly-packed depth slices forming a seamless solid metallic block
 * from z = -4.8px to z = +4.0px so even steep 360° angles show continuous
 * brushed-titanium sidewalls with zero gaps.
 */
const EXTRUSION_SLICES = [
  { z: -4.8, colorVar: "var(--d4-m-edge-6, #101116)" },
  { z: -4.0, colorVar: "var(--d4-m-edge-5, #1a1c22)" },
  { z: -3.2, colorVar: "var(--d4-m-edge-4, #2c2f38)" },
  { z: -2.4, colorVar: "var(--d4-m-edge-3, #434754)" },
  { z: -1.6, colorVar: "var(--d4-m-edge-2, #606575)" },
  { z: -0.8, colorVar: "var(--d4-m-edge-1, #868c9c)" },
  { z: 0.0, colorVar: "var(--d4-m-edge-0, #b2b8c7)" },
  { z: 0.8, colorVar: "var(--d4-m-edge-1, #868c9c)" },
  { z: 1.6, colorVar: "var(--d4-m-edge-2, #606575)" },
  { z: 2.4, colorVar: "var(--d4-m-edge-3, #434754)" },
  { z: 3.2, colorVar: "var(--d4-m-edge-4, #2c2f38)" },
  { z: 4.0, colorVar: "var(--d4-m-edge-5, #1a1c22)" },
] as const;

/**
 * Original DRIP 4 vertical stacked emblem brought to life as a continuously
 * animated, solid 3D machined obsidian-chrome monolith floating free of any box.
 */
export function Drip4Logo3D({
  compact = false,
  interactive = true,
  className = "",
}: Drip4Logo3DProps) {
  const uid = React.useId().replace(/:/g, "");
  const prefersReducedMotion = useReducedMotion();
  const canAnimate = interactive && !prefersReducedMotion;

  const hoverRx = useMotionValue(0);
  const hoverRy = useMotionValue(0);
  const hoverScale = useMotionValue(1);

  const springCfg = { stiffness: 200, damping: 20, mass: 0.55 };
  const rx = useSpring(hoverRx, springCfg);
  const ry = useSpring(hoverRy, springCfg);
  const sc = useSpring(hoverScale, { stiffness: 260, damping: 22 });

  const interactiveTransform = useTransform(
    [rx, ry, sc],
    ([x, y, s]: number[]) =>
      `rotateX(${x.toFixed(2)}deg) rotateY(${y.toFixed(2)}deg) scale(${s.toFixed(3)})`,
  );

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLSpanElement>) => {
      if (!canAnimate || event.pointerType !== "mouse") return;
      const rect = event.currentTarget.getBoundingClientRect();
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      hoverRx.set(-ny * 22);
      hoverRy.set(nx * 28);
      hoverScale.set(1.06);
    },
    [canAnimate, hoverRx, hoverRy, hoverScale],
  );

  const handlePointerLeave = React.useCallback(() => {
    if (!canAnimate) return;
    hoverRx.set(0);
    hoverRy.set(0);
    hoverScale.set(1);
  }, [canAnimate, hoverRx, hoverRy, hoverScale]);

  const markBox = compact ? "size-[26px]" : "size-[32px] sm:size-[36px]";

  const renderMachinedFace = (zPx: number, suffix: string) => (
    <svg
      aria-hidden="true"
      viewBox="0 0 94 94"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ transform: `translateZ(${zPx}px)` }}
      className="d4-orig3d-slice size-full"
    >
      <defs>
        <linearGradient
          id={`${uid}-face-${suffix}`}
          x1="4"
          y1="0"
          x2="90"
          y2="94"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--d4-m-face-top, #32353f)" />
          <stop offset="48%" stopColor="var(--d4-m-face-mid, #121317)" />
          <stop offset="100%" stopColor="var(--d4-m-face-bot, #040406)" />
        </linearGradient>
        <linearGradient
          id={`${uid}-rim-${suffix}`}
          x1="0"
          y1="0"
          x2="94"
          y2="94"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--d4-m-rim-hi, rgba(255,255,255,0.78))" />
          <stop offset="45%" stopColor="rgba(255,255,255,0.2)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.04)" />
        </linearGradient>
        <clipPath id={`${uid}-clip-${suffix}`}>
          <path d={DRIP4_OUTER_D_PATH} />
          <path d={DRIP4_INNER_4_PATH} />
        </clipPath>
      </defs>

      <path d={DRIP4_OUTER_D_PATH} fill={`url(#${uid}-face-${suffix})`} />
      <path d={DRIP4_INNER_4_PATH} fill={`url(#${uid}-face-${suffix})`} />

      {/* Crisp diagonal machined chrome specular highlights clipped to D4 */}
      <g clipPath={`url(#${uid}-clip-${suffix})`}>
        <polygon points="-14,18 58,-14 78,6 2,38" fill="rgba(255,255,255,0.28)" />
        <polygon points="12,50 92,16 98,25 16,58" fill="rgba(255,255,255,0.12)" />
      </g>

      {/* Chamfered top-left chrome bevel stroke */}
      <path
        d={DRIP4_OUTER_D_PATH}
        stroke={`url(#${uid}-rim-${suffix})`}
        strokeWidth="2.3"
        strokeLinejoin="miter"
      />
      <path
        d={DRIP4_INNER_4_PATH}
        stroke={`url(#${uid}-rim-${suffix})`}
        strokeWidth="2.3"
        strokeLinejoin="miter"
      />
    </svg>
  );

  if (compact) {
    return (
      <span className={`d4-orig3d-scene !flex-row !gap-2.5 ${className}`}>
        <span className={`d4-orig3d-stage ${markBox} shrink-0`}>
          <span className="d4-orig3d-static">
            {renderMachinedFace(-5.2, "cb")}
            {EXTRUSION_SLICES.map((slice, idx) => (
              <svg
                key={idx}
                aria-hidden="true"
                viewBox="0 0 94 94"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={{ transform: `translateZ(${slice.z}px)` }}
                className="d4-orig3d-slice size-full"
              >
                <path d={DRIP4_OUTER_D_PATH} fill={slice.colorVar} />
                <path d={DRIP4_INNER_4_PATH} fill={slice.colorVar} />
              </svg>
            ))}
            {renderMachinedFace(4.8, "cf")}
          </span>
        </span>
        <span className="d4-orig3d-wordmark !pl-0 !text-[11px] !tracking-[0.26em]">
          DRIP 4
        </span>
      </span>
    );
  }

  return (
    <span
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`d4-orig3d-scene ${className}`}
    >
      {/* Free-floating 3D animated original D4 monolith */}
      <span className={`d4-orig3d-stage ${markBox}`}>
        <motion.span
          style={canAnimate ? { transform: interactiveTransform } : undefined}
          className="d4-orig3d-interactive size-full"
        >
          <span className={canAnimate ? "d4-orig3d-rotor" : "d4-orig3d-static"}>
            {/* Rear machined chrome-obsidian face (flush with extrusion silhouette during 360° spin) */}
            {renderMachinedFace(-5.2, "back")}

            {/* 12 solid brushed-titanium metallic sidewall extrusion layers */}
            {EXTRUSION_SLICES.map((slice, idx) => (
              <svg
                key={idx}
                aria-hidden="true"
                viewBox="0 0 94 94"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={{ transform: `translateZ(${slice.z}px)` }}
                className="d4-orig3d-slice size-full"
              >
                <path d={DRIP4_OUTER_D_PATH} fill={slice.colorVar} />
                <path d={DRIP4_INNER_4_PATH} fill={slice.colorVar} />
              </svg>
            ))}

            {/* Front machined satin-obsidian bevel face */}
            {renderMachinedFace(4.8, "front")}
          </span>
        </motion.span>
      </span>

      {/* Subtle levitation ground shadow */}
      <span aria-hidden="true" className="d4-orig3d-floor-shadow -mt-1" />

      {/* Original stacked DRIP 4 wordmark directly beneath the 3D monolith */}
      <span className="d4-orig3d-wordmark">DRIP 4</span>
    </span>
  );
}
