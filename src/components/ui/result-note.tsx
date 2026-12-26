"use client";

import { AnimatePresence, motion } from "motion/react";

import { cx } from "@/lib/format";
import { springs, transitions } from "@/lib/motion";

import { Icon } from "./icons";

/**
 * How an action went, said beside its button: the error in red words
 * (`role="alert"`), or "it worked" as the green chip with a tick
 * (`role="status"`), the same chip an `ActionFooter` shows in its save row.
 * This is the look for an action that leaves you on the page (DESIGN.md,
 * "Saying it worked"); an action that takes you to another page says so in
 * an `Alert` at the top of that page instead.
 *
 * Motion gives the note presence: it rises in when a result lands and fades
 * out when the state clears, instead of popping — cause (the action) and
 * effect (the outcome) read as connected. Under reduced motion the rise is
 * dropped and only the opacity communicates the change.
 */
export function ResultNote({
  error,
  ok,
  className,
}: {
  error?: string | null;
  ok?: string | null;
  className?: string;
}) {
  const show = Boolean(error || ok);
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.p
          // Error → ok (or back) crossfades rather than morphing one chip.
          key={error ? "error" : "ok"}
          role={error ? "alert" : "status"}
          aria-live="polite"
          className={cx(error ? "field__err" : "chip chip--ok chip--said", className)}
          initial={{ opacity: 0, y: 6 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { ...springs.responsive, opacity: transitions.fast },
          }}
          exit={{ opacity: 0, transition: transitions.fast }}
        >
          {/* Tick (DESIGN.md, Movement): done, said where the work is. */}
          {!error && <Icon name="check" className="tick" />}
          {error ?? ok}
        </motion.p>
      )}
    </AnimatePresence>
  );
}
