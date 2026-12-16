"use client";

import { motion, useMotionValue, useSpring, useTransform, type HTMLMotionProps } from "motion/react";
import { useRef, type ReactNode } from "react";

/** Card that tilts toward the cursor with a moving glare */
export function TiltCard({ children, className = "", max = 12 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [max, -max]), { stiffness: 220, damping: 18 });
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-max, max]), { stiffness: 220, damping: 18 });
  const gx = useTransform(x, [-0.5, 0.5], ["0%", "100%"]);
  const gy = useTransform(y, [-0.5, 0.5], ["0%", "100%"]);
  return (
    <div className="persp">
      <motion.div
        ref={ref}
        className={`relative ${className}`}
        style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
        onPointerMove={(e) => {
          const r = ref.current!.getBoundingClientRect();
          x.set((e.clientX - r.left) / r.width - 0.5);
          y.set((e.clientY - r.top) / r.height - 0.5);
        }}
        onPointerLeave={() => {
          x.set(0);
          y.set(0);
        }}
        whileHover={{ scale: 1.025 }}
      >
        {children}
        <motion.div
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 mix-blend-soft-light transition-opacity duration-300 [div:hover>&]:opacity-100"
          style={{ background: "radial-gradient(circle at var(--gx) var(--gy), rgba(255,255,255,.95), transparent 55%)", ["--gx" as string]: gx, ["--gy" as string]: gy }}
        />
      </motion.div>
    </div>
  );
}

/** Button that is pulled toward the cursor */
export function Magnetic({ children, className = "", ...rest }: { children: ReactNode; className?: string } & HTMLMotionProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(0, { stiffness: 300, damping: 15 });
  const y = useSpring(0, { stiffness: 300, damping: 15 });
  return (
    <motion.div
      ref={ref}
      className={`inline-block ${className}`}
      style={{ x, y }}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * 0.3);
        y.set((e.clientY - (r.top + r.height / 2)) * 0.4);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function Reveal({ children, delay = 0, className = "", y = 40 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, rotateX: 12 }}
      whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.8, delay, ease: [0.2, 0.8, 0.2, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function Squiggle({ className = "", color = "#FF5A36" }: { className?: string; color?: string }) {
  return (
    <svg className={className} viewBox="0 0 200 20" fill="none" preserveAspectRatio="none">
      <motion.path
        d="M2 12 Q 14 2 26 12 T 50 12 T 74 12 T 98 12 T 122 12 T 146 12 T 170 12 T 198 12"
        stroke={color}
        strokeWidth="5"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.2, delay: 0.6, ease: "easeOut" }}
      />
    </svg>
  );
}

export function Burst({ className = "", fill = "#FFD23F", size = 90 }: { className?: string; fill?: string; size?: number }) {
  const pts = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const r = i % 2 ? 34 : 48;
    return `${50 + Math.cos(a) * r},${50 + Math.sin(a) * r}`;
  }).join(" ");
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 100 100">
      <polygon points={pts} fill={fill} stroke="#17130F" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}
