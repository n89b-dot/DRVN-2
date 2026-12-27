"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type PointerSensorOptions,
  type TouchSensorOptions,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useCallback, useId, type PointerEvent as ReactPointerEvent, type ReactNode, type TouchEvent as ReactTouchEvent } from "react";

import { cx } from "@/lib/format";

/**
 * Implementation behind ./sortable-grid (which lazy-loads this file so
 * dnd-kit only ships to the pages that render a grid).
 *
 * SortableGrid — drag-and-drop ordering for photo strips and tile grids
 * (dnd-kit, screen-reader announcements built in). Three ways to lift a
 * cell: a mouse or a pen drags it once it has moved 8px, which keeps the
 * buttons inside a cell clickable; a finger presses and holds (a quarter of
 * a second, still within 5px), so a swipe across the photos still scrolls
 * the page; the keyboard lifts with Space or Enter and moves with the
 * arrows. A photo's menu makes the same moves for anyone who cannot drag
 * (EditablePhotos).
 *
 * Only the cell itself lifts. A press, a hold or a key on a control inside
 * it (a photo's More, a row of its menu, a description field) is that
 * control's own: Enter opens the menu, Space types a space, and a slow tap
 * on More is still a tap.
 */

const CONTROLS = "button, a[href], input, textarea, select, [role='menu'], [role='dialog']";

/** Whether a press began on a control inside the cell (or in a menu it
 *  opened, which is drawn elsewhere on the page) and not on the cell. */
export function startsOnAControl(target: EventTarget | null, cell: EventTarget | null): boolean {
  if (!(target instanceof Element) || !(cell instanceof Element)) return false;
  const control = target.closest(CONTROLS);
  return control !== null && !control.contains(cell);
}

/** A mouse or a pen. A finger is left to the touch sensor: a pointer drag
 *  on a touch screen is taken by the browser as a scroll and cancelled. */
export class MouseOrPenSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: ({ nativeEvent: event, currentTarget }: ReactPointerEvent, { onActivation }: PointerSensorOptions) => {
        if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0) return false;
        if (startsOnAControl(event.target, currentTarget)) return false;
        onActivation?.({ event });
        return true;
      },
    },
  ];
}

/** A finger, pressing and holding the cell itself. */
export class FingerSensor extends TouchSensor {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: ({ nativeEvent: event, currentTarget }: ReactTouchEvent, { onActivation }: TouchSensorOptions) => {
        if (event.touches.length > 1 || startsOnAControl(event.target, currentTarget)) return false;
        onActivation?.({ event });
        return true;
      },
    },
  ];
}

/** Press and hold: how long a finger rests before the cell lifts, and how
 *  far it may stray while it does. */
export const PRESS_AND_HOLD = { delay: 250, tolerance: 5 } as const;

export function SortableGrid({
  ids,
  onReorder,
  className,
  children,
}: {
  /** Item ids in display order. */
  ids: string[];
  /** Called with the full new order after a drop. */
  onReorder: (ids: string[]) => void;
  className?: string;
  children: ReactNode;
}) {
  // dnd-kit numbers its screen-reader description ids from a module counter,
  // which differs between the server render and hydration; a React id keeps
  // `aria-describedby` identical on both sides.
  const dndId = useId();
  const sensors = useSensors(
    useSensor(MouseOrPenSensor, { activationConstraint: { distance: 8 } }),
    useSensor(FingerSensor, { activationConstraint: PRESS_AND_HOLD }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from === -1 || to === -1) return;
    onReorder(arrayMove(ids, from, to));
  };

  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <div className={className}>{children}</div>
      </SortableContext>
    </DndContext>
  );
}

/** One draggable cell inside a SortableGrid. */
export function SortableItem({
  id,
  className,
  label,
  children,
}: {
  id: string;
  className?: string;
  /** Announced name for the draggable ("Photo 3"). */
  label?: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  // The cell is its own handle. Naming it as one is what makes the keyboard
  // lift only from the cell: without it, Enter or Space on anything inside
  // (a button, a menu row, a text field) lifted the cell instead.
  const cell = useCallback(
    (node: HTMLDivElement | null) => {
      setNodeRef(node);
      setActivatorNodeRef(node);
    },
    [setNodeRef, setActivatorNodeRef],
  );
  return (
    <div
      ref={cell}
      className={cx("sortable", className, isDragging && "sortable--lifted")}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      aria-label={label}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  );
}
