"use client";

import { MotionConfig, motion } from "motion/react";

/**
 * Remounts on every navigation: the route's content fades in and rises 4px in
 * 180ms. Children that use <StaggerItem> follow 40ms apart. `reducedMotion="user"`
 * switches all of it off for people who ask the OS for less motion.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial="hidden"
        animate="show"
        variants={{ hidden: { opacity: 0, y: 4 }, show: { opacity: 1, y: 0, transition: { duration: 0.18, ease: [0.2, 0.8, 0.2, 1], staggerChildren: 0.04 } } }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}