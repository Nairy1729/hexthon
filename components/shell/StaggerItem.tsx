"use client";

import { motion } from "motion/react";

/** A child of the route template's stagger: fades in 40ms after the one before it. */
export function StaggerItem({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={{ hidden: { opacity: 0, y: 4 }, show: { opacity: 1, y: 0, transition: { duration: 0.18, ease: [0.2, 0.8, 0.2, 1] } } }}
    >
      {children}
    </motion.div>
  );
}