"use client";

import { useEffect, useRef, useState } from "react";

interface AnimatedCounterProps {
  value: number | null;
  fallback?: string;
  className?: string;
}

/**
 * Hydration-safe numeric stat display that renders the exact initial server
 * value immediately and smoothly animates only when `value` updates later.
 */
export default function AnimatedCounter({
  value,
  fallback = "—",
  className = "",
}: AnimatedCounterProps) {
  const [displayed, setDisplayed] = useState<number | null>(value);
  const previousRef = useRef<number | null>(value);

  useEffect(() => {
    if (value === null) {
      previousRef.current = null;
      return;
    }

    const startValue = previousRef.current ?? value;
    previousRef.current = value;

    if (startValue === value) {
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      const id = requestAnimationFrame(() => setDisplayed(value));
      return () => cancelAnimationFrame(id);
    }

    let rafId = 0;
    const duration = 420;
    const startedAt = performance.now();

    const step = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = Math.round(startValue + (value - startValue) * eased);
      setDisplayed(nextVal);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  const effectiveValue = value === null ? null : (displayed ?? value);

  return (
    <span className={className}>
      {effectiveValue !== null ? String(effectiveValue) : fallback}
    </span>
  );
}
