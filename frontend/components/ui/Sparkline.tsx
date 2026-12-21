"use client";
import { chartColors } from "@/lib/chartColors";
import { useEffect, useRef } from "react";

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  maxOverride?: number;
}

export function sparklineY(
  value: number,
  max: number,
  height: number,
  pad = 2,
): number {
  return height - pad - (value / max) * (height - pad * 2);
}

function buildPath(
  data: number[],
  width: number,
  height: number,
  maxOverride?: number,
): string {
  if (data.length < 2) return "";
  const max = maxOverride ?? Math.max(...data, 1);
  const points = data.map((v, i) => ({
    x: (i / (data.length - 1)) * width,
    y: sparklineY(v, max, height),
  }));
  let d = `M ${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cpx = (prev.x + curr.x) / 2;
    d += ` C ${cpx},${prev.y} ${cpx},${curr.y} ${curr.x},${curr.y}`;
  }
  return d;
}

export function Sparkline({
  data,
  width = 80,
  height = 24,
  color = chartColors.cyan,
  maxOverride,
}: SparklineProps) {
  const gRef = useRef<SVGGElement>(null);
  const prevLen = useRef(data.length);

  useEffect(() => {
    const g = gRef.current;
    if (!g || data.length <= prevLen.current) {
      prevLen.current = data.length;
      return;
    }
    const step = data.length > 1 ? width / (data.length - 1) : 0;
    prevLen.current = data.length;

    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !g.animate
    )
      return;
    const motion = g.animate(
      [{ transform: `translateX(${step}px)` }, { transform: "translateX(0)" }],
      { duration: 350, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
    );
    return () => motion.cancel();
  }, [data.length, width]);

  if (data.length < 2) return <svg width="100%" height={height} />;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      style={{ display: "block", overflow: "hidden" }}
    >
      <g ref={gRef}>
        <path
          d={buildPath(data, width, height, maxOverride)}
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.85}
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </svg>
  );
}
