"use client";

import { useParams } from "next/navigation";

import { SkeletonPdp } from "@/components/ui/skeleton";
import { partPhotoName } from "@/components/ui/shared-photo-name";

/**
 * The part's page while it loads. Its photo frame carries the part's photo
 * name, read from the address (the part's id), so a card's photo grows into
 * it at once rather than vanishing with the page it was on (round 9).
 */
export default function Loading() {
  const { id } = useParams<{ id: string }>();
  return <SkeletonPdp share={id ? partPhotoName(id) : undefined} />;
}
