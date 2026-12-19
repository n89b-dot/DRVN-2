"use client";

import { useLayoutEffect, useRef } from "react";

import { cameBack } from "@/lib/motion/arrive";
import { lessMovement } from "@/lib/motion/less-movement";

/**
 * Develop (DESIGN.md, Movement): the one large photo at the head of a page
 * fades in from 3% larger, as a print comes up. The movement is the class
 * `develops` (10-unlayered-motion.css), so it is in the server's own page
 * and a photo already here starts with it.
 *
 * A photo that is still on its way would spend it on an empty box: it is
 * held clear (its grey block shows) and develops when it lands. A Back or
 * Forward is still, and so is a photo whose signed link was renewed: the
 * key is the photo's address without its signature, so only another photo
 * is drawn afresh. With "reduce motion" on it is a plain cut.
 */
export function useDevelop(src: string | null, develops: boolean) {
  const ref = useRef<HTMLImageElement>(null);
  const photo = develops && src ? src.split("?")[0] : undefined;
  useLayoutEffect(() => {
    const img = ref.current;
    if (!photo || !img || lessMovement()) return;
    if (cameBack()) {
      img.dataset.develop = "still";
      return;
    }
    if (img.complete) return;
    img.dataset.develop = "held";
    // Landed or failed, nothing stays hidden.
    const go = () => delete img.dataset.develop;
    img.addEventListener("load", go, { once: true });
    img.addEventListener("error", go, { once: true });
    return () => {
      img.removeEventListener("load", go);
      img.removeEventListener("error", go);
      go();
    };
  }, [photo]);
  return { ref, key: photo, className: photo ? "develops" : undefined };
}
