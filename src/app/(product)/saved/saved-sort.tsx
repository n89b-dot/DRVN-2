"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";

import { PlainSelect } from "@/components/ui";

/** Saved parts' sort, beside their search: Newest, or the lowest price first. */
export function SavedSort({ value, hrefFor }: { value: "newest" | "price"; hrefFor: Record<"newest" | "price", string> }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const id = useId();
  return (
    <span className="flex items-center gap-2">
      <label htmlFor={id} className="text-label text-ink-3">
        Sort
      </label>
      <PlainSelect
        id={id}
        value={value}
        className="sortsel"
        aria-busy={pending}
        onChange={(event) => {
          const next = event.currentTarget.value === "price" ? "price" : "newest";
          startTransition(() => router.push(hrefFor[next]));
        }}
      >
        <option value="newest">Newest</option>
        <option value="price">Price: low to high</option>
      </PlainSelect>
      {pending && <span role="status" className="sr-only">Updating parts…</span>}
    </span>
  );
}
