"use client";

import { useEffect, useState, type CSSProperties } from "react";

import { cx } from "@/lib/format";
import { durations } from "@/lib/motion";

/**
 * RollingFigure — DESIGN.md, Movement, Roll: a count as a word in a
 * sentence ("4 parts for your 2019 Toyota Supra"), whose digits roll from
 * what it was to what it is, units first. It takes the size and colour of
 * the words around it and each digit is as wide as itself, so nothing is
 * laid out around how big the number is (the drawing's `T.figure`).
 *
 * The digits are the element's own text, inline, so the sentence's text
 * is the words exactly. While it rolls, the stylesheet draws a strip of 0
 * to 9 over each digit, which is never read out; once the last digit has
 * rolled the strips go and it is plain text again, so what a screen reader
 * hears is "12", never "1 2".
 *
 * It rolls once, as it is drawn, when given `from` (the figure it was, or 0
 * when the sentence had none); without `from` it is drawn still. A Readout
 * is the large figure for a price; this is the small one for a count. With
 * reduce motion on it is a cut.
 */
export function RollingFigure({
  value,
  text,
  from,
  className,
}: {
  /** The figure, a whole number. */
  value: number;
  /** As written in the sentence, when not just the figure ("99+"). Its
   *  digits are the ones that roll; anything else stands still. */
  text?: string;
  /** What it was: it rolls from here as it is drawn. Leave out to draw it still. */
  from?: number | null;
  /** Layout only. */
  className?: string;
}) {
  const said = text ?? Math.max(0, Math.round(value)).toLocaleString("en-US");
  const digits = said.replace(/\D/g, "");
  const was = rolledFrom(from, digits.length);
  // Rolls once, as it is drawn; plain text once the first digit (the last
  // to turn, units first) has arrived.
  // Only digits roll: a figure written with none (or none of 0 to 9) is still.
  const [rolling, setRolling] = useState(() => digits.length > 0 && was !== null && was !== digits);
  // However the roll ends, it ends: if its last digit's end never comes (an
  // animation cancelled, a tab put away), it is plain text a moment after.
  useEffect(() => {
    if (!rolling) return;
    const longest = (durations.roll + durations.rollStep * digits.length) * 1000;
    const stop = setTimeout(() => setRolling(false), longest + 250);
    return () => clearTimeout(stop);
  }, [rolling, digits.length]);
  // Each character, and for a digit which of the figure's digits it is.
  const chars = said.split("").map((char, index) => ({ char, index, at: /\d/.test(char) ? said.slice(0, index).replace(/\D/g, "").length : -1 }));
  return (
    <span
      className={cx("rollfig", rolling && "is-rolling", className)}
      onAnimationEnd={(event) => {
        if (event.animationName === "rollfig-roll" && (event.target as HTMLElement).dataset.first !== undefined) setRolling(false);
      }}
    >
      {chars.map(({ char, index, at }) => {
        if (at < 0) return <span key={index}>{char}</span>;
        return (
          <span
            key={index}
            className="rollfig__d"
            data-first={at === 0 ? "" : undefined}
            style={
              {
                "--d": Number(char),
                "--from": was ? Number(was.charAt(at)) : Number(char),
                // Units first: each column a step after the one to its right.
                "--i": digits.length - 1 - at,
              } as CSSProperties
            }
          >
            {char}
          </span>
        );
      })}
    </span>
  );
}

/** The digits it rolls from, one for each of the figure's, right-aligned:
 *  a shorter figure is padded with zeros, a longer one keeps its last
 *  digits (12 to 4 rolls the units, from 2). Null when it does not roll. */
export function rolledFrom(from: number | null | undefined, length: number): string | null {
  if (from === null || from === undefined || !Number.isFinite(from) || length < 1) return null;
  return String(Math.max(0, Math.round(from))).padStart(length, "0").slice(-length);
}
