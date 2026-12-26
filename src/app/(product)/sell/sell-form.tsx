"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";

import {
  ActionFooter,
  Alert,
  Badge,
  Block,
  Button,
  ChoiceGroup,
  Checkbox,
  Deck,
  Disclosure,
  DropZone,
  FieldError,
  FieldGroup,
  FieldHint,
  FieldRow,
  FormSection,
  FormSectionNav,
  HiddenField,
  Media,
  Note,
  Panel,
  PhotoAction,
  PhotoActionBar,
  photoGridClass,
  PhotoTag,
  PhotoTile,
  photoTileClass,
  Radio,
  SectionLabel,
  Statement,
  SwitchRow,
  TextArea,
  TextField,
  TextLink,
  ValidationSummary,
} from "@/components/ui";
import { carFocal } from "@/lib/cars/focal";
import { SELLER_AGENT_HINT } from "@/lib/agent/copy";
import { cx } from "@/lib/format";
import { checklistFor, GRADES, type ChecklistAnswer } from "@/lib/marketplace/grading";
import { CATEGORIES, CONDITIONS } from "@/lib/marketplace/taxonomy";
import { readCents, unreadMoney } from "@/lib/money";
import { shotListFor } from "@/lib/marketplace/photo-guide";
import { useHydrated } from "@/lib/hooks/useHydrated";
import { useUploadQueue } from "@/lib/use-upload-queue";
import { photoSize } from "@/lib/photo-shape";
import { SortableGrid, SortableItem } from "@/components/ui";
import { deleteStagedIfUnconsumed } from "@/lib/media-staging";
import { isLowConfidence } from "@/lib/mods/parse";

import { checkListingEdit, createListing, updateListing, type SellState } from "./actions";
import { editFingerprint, recoveredEditSaid, requestForEdit, settleEarlierEdits, type EditAsked, type EditCheck, type EditRequest } from "./edit-recovery";
import { agentSent, NO_WORK, refreshedEdit, type EditSnapshot, type EditWork } from "./edit-snapshot";
import { FitmentPicker, type FitmentRow } from "./fitment-picker";
import { savedListingRedirect } from "./kept-copy";
import { carTitle } from "@/lib/vehicles/label";

/** A gallery photo, in save order — index 0 is always the cover. */
/** `width` and `height`: the photo's size in pixels, saved with it so its
 *  card can show it square when it is (Tuner 5.1). */
export type GalleryImage = { url: string; alt: string | null; width?: number | null; height?: number | null };

export type ListingDraft = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  subcategory: string | null;
  condition: string | null;
  grade: string | null;
  condition_checklist: Record<string, ChecklistAnswer> | null;
  part_number: string | null;
  brand: string | null;
  part_miles: number | null;
  part_miles_unit: string | null;
  price_cents: number;
  shipping_cents: number;
  /** 0053: 'flat' | 'drvn' | 'pickup_only'. */
  shipping_mode?: "flat" | "drvn" | "pickup_only";
  weight_oz?: number | null;
  length_in?: number | null;
  width_in?: number | null;
  height_in?: number | null;
  offer_floor_cents: number | null;
  /** Show the minimum on the listing (O-3); off by default. */
  show_offer_floor?: boolean;
  allows_collection: boolean;
  location: string | null;
  compatibility_notes: string | null;
  source_car_id: string | null;
  status: string;
  /** The version this form was opened with (RR-05); a save is refused if
   *  the listing has changed since. */
  updated_at?: string;
  images: GalleryImage[];
  fitments: FitmentRow[];
  /** "Also known as" identifiers (0042) — search matches these too. */
  alt_part_numbers?: string[];
};

/** The seller agent's limits on a listing (agent_mandates, A2). */
export type ListingAgentLimits = {
  targetCents: number | null;
  style: "firm" | "balanced" | "flexible";
  acknowledged: boolean;
};

/** The most photos a listing holds (the server keeps no more). */
const MAX_PHOTOS = 12;

const AGENT_STYLE_HINT: Record<ListingAgentLimits["style"], string> = {
  firm: "Firm holds near your target and moves in small steps.",
  balanced: "Balanced gives about half the gap each round. Firm holds near your target; Flexible meets buyers sooner.",
  flexible: "Flexible meets buyers sooner and gives most of the gap each round.",
};

/**
 * One normalized initialization contract for every way a listing form starts:
 * blank, Garage/Build → Sell, an imported external listing, or (via `listing`)
 * an existing draft/edit. Values here seed the form once at mount; the form
 * and the server actions stay the single validation authority.
 */
export type SellFormInitialValues = {
  /** Where these values came from — drives contextual copy only. */
  origin: "garage" | "import";
  /** Picked up from the copy kept in this browser (6.3e): the fields below
   *  past `modConfidence` are only ever filled from it. */
  kept?: boolean;
  carId?: string;
  title?: string;
  category?: string;
  subcategory?: string;
  condition?: string;
  description?: string;
  partNumber?: string;
  brand?: string;
  /** Dollar strings ("450.00"), matching the form's money inputs. */
  price?: string;
  shipping?: string;
  allowsCollection?: boolean;
  location?: string;
  compatibilityNotes?: string;
  /** Photos already in the seller's own DRVN storage (imports re-host first). */
  images?: GalleryImage[];
  fitment?: FitmentRow[];
  modItemId?: string;
  /** Parser confidence carried from the mod line, for the guess note below —
   *  listings have no confidence column, so this never reaches the server. */
  modConfidence?: number | null;
  partMiles?: string;
  partMilesUnit?: string;
  altPartNumbers?: string;
  grade?: string;
  /** Condition checklist answers by question key ("yes", "no", "unknown"). */
  checklist?: Record<string, string>;
  shippingMode?: string;
  weightOz?: string;
  lengthIn?: string;
  widthIn?: string;
  heightIn?: string;
  /** Present when these values came from an imported listing. */
  importReview?: {
    id: string;
    /** "Facebook Marketplace", "golfmk7.com", "the listing you pasted". */
    sourceLabel: string;
    /** The imported post, for the collapsed "original listing" panel. */
    originalText?: string;
    /** Specific check-this reasons, rendered beside the fields they name. */
    issues: { field: string; message: string }[];
  };
};

type SellFormProps = {
  cars: {
    id: string;
    make?: string | null;
    model?: string | null;
    year?: number | null;
    catalog_make_id?: number | null;
    catalog_model_id?: number | null;
    cover_image_url?: string | null;
    cover_focal_x?: number | null;
    cover_focal_y?: number | null;
  }[];
  userId: string;
  /** Payouts ready? When false, publishing is gated (drafts still save) and
   *  the checklist says so up front instead of the server refusing on submit. */
  canPublish?: boolean;
  /** Present when editing an existing listing. */
  listing?: ListingDraft;
  /** A suggested price, filled in unsaved over the listing's own. Apart from
   *  `listing`, whose price is always the saved one: a newer saved price
   *  must never read as no change (third review, finding 2). */
  suggestedPriceCents?: number | null;
  /** An edit only: told whether there is work a refresh must not lose. */
  onUnsaved?: (unsaved: boolean) => void;
  /** Seed values for a fresh listing (Garage → Sell, imported listing). */
  initialValues?: SellFormInitialValues;
  /** DRVN Shipping availability (0053): the flag/provider state plus whether
   *  this seller's ship-from profile is verified. Absent = feature off. */
  drvnShipping?: { enabled: boolean; profileReady: boolean };
  /** P-9: the seller's own floor, as a percentage of the asking price.
   *  Prefills this form and nothing else. */
  defaultOfferFloorPct?: number | null;
  /** The agent beta is on (A3a): draw "Let DRVN handle offers". */
  agentBeta?: boolean;
  /** AG-7: why the agent can't be turned on right now ("Agent is off in Settings."), or null when it can. */
  agentRefusal?: string | null;
  /** The listing's seller agent as this form found it (listing_agent_snapshot),
   *  sent back with the save so the agent is changed only if it still is
   *  (review finding 5). "none" on a new listing; null when it couldn't be
   *  read, and then the form leaves the agent alone. */
  agentStamp?: string | null;
  /** This listing's live seller-agent limits, when there are some. */
  listingAgent?: ListingAgentLimits | null;
  /** Keeping unfinished work (6.3e), on a new listing only: `onWork` is
   *  handed the form about a second after the member stops, and `onSaved`
   *  is called once a save went through. */
  keep?: {
    onWork: (work: { formData: FormData; photos: GalleryImage[]; hadFloor: boolean }) => void;
    onSaved: () => void;
  };
  /** Said at the top of the form (the copy picked up). */
  notice?: ReactNode;
  /** Held disabled while a kept copy is being picked up. */
  holding?: boolean;
  /** Photos that arrive after the form is drawn (a kept copy's, loaded on a
   *  second try): added after the ones already there, twelve at most. */
  morePhotos?: GalleryImage[];
};

/**
 * The listing form. Editing, it holds one read of the listing and its agent
 * (EditSnapshot) and decides what a refresh of the page does to it
 * (refreshedEdit): the fields, their version and the agent's stamp are
 * replaced together or not at all.
 */
export function SellForm({ onUnsaved, ...props }: SellFormProps) {
  const { listing, agentStamp = "none", listingAgent = null } = props;
  const read: EditSnapshot | null = listing ? { listing, agentStamp, listingAgent } : null;
  const [shown, setShown] = useState(read);
  const [work, setWork] = useState<EditWork>(NO_WORK);
  // Each copy of the form drawn: a new one starts from the snapshot shown.
  const [drawn, setDrawn] = useState<{ copy: number; said?: SellState }>({ copy: 0 });
  const unsaved = work.edited || work.busy || work.unsettled;
  useEffect(() => onUnsaved?.(unsaved), [unsaved, onUnsaved]);
  if (!read || !shown) return <SellFormFields {...props} />;

  const replace = (said?: SellState) => {
    setShown(read);
    setWork(NO_WORK);
    setDrawn({ copy: drawn.copy + 1, said });
  };
  const next = refreshedEdit(shown, read, work);
  if (next === "adopt") {
    setShown({ ...read, agentStamp: read.agentStamp ?? work.saved?.agentStamp ?? shown.agentStamp });
  } else if (next === "replace") {
    // Redrawn because of its own save (its agent step found other settings):
    // what that save said is still said.
    const { saved } = work;
    replace(saved && saved.version === read.listing.updated_at ? saved.said : undefined);
  }

  return (
    <SellFormFields
      key={drawn.copy}
      {...props}
      {...shown}
      said={drawn.said}
      onWork={(change) =>
        setWork((was) => ((Object.keys(change) as (keyof EditWork)[]).every((key) => was[key] === change[key]) ? was : { ...was, ...change }))
      }
      onReload={next === "moved" ? () => replace() : undefined}
    />
  );
}

function SellFormFields({
  cars,
  userId,
  listing,
  suggestedPriceCents,
  initialValues,
  canPublish = true,
  drvnShipping,
  defaultOfferFloorPct,
  agentBeta = false,
  agentRefusal = null,
  agentStamp = "none",
  listingAgent,
  keep,
  notice,
  holding = false,
  morePhotos,
  said,
  onWork,
  onReload,
}: Omit<SellFormProps, "onUnsaved"> & {
  /** What the form this one replaced last said. */
  said?: SellState;
  /** An edit's work, as it happens (EditWork). */
  onWork?: (change: Partial<EditWork>) => void;
  /** The listing changed under unsaved work: nothing is saved until this is pressed. */
  onReload?: () => void;
}) {
  const prefill = initialValues;
  const importReview = initialValues?.importReview;
  /** The import's specific "check this" note for a field, if any. */
  const issueFor = (field: string): string | undefined =>
    importReview?.issues.find((issue) => issue.field === field)?.message;
  const isEdit = Boolean(listing);
  /** A draft being edited: Save draft keeps it one, Publish saves what is
   *  typed and then puts it on the market. */
  const editingDraft = isEdit && listing?.status === "draft";
  const router = useRouter();
  const [state, setState] = useState<SellState>(said ? { ok: said.ok, error: said.error } : {});
  const [pending, setPending] = useState(false);
  // Which button is saving: Save draft says so itself; Publish stays as it is.
  const [draftPending, setDraftPending] = useState(false);
  const submitting = useRef(false);
  // The save runs inside this transition so a redirect the action throws
  // (createListing redirects on every success) is rethrown into Next's
  // RedirectBoundary, which already handles it. Rethrown from a plain
  // handler, it became an unhandled rejection that Next followed a second
  // time, while the first navigation was still in flight.
  const [, startSubmit] = useTransition();
  // Controlled values must not replace input entered before hydration: React
  // resets a controlled field to its state when it hydrates, so a price typed
  // while the page was still loading snapped back to the saved one. The form
  // stays disabled until it's live, as the sign-in form does.
  const ready = useHydrated();
  const [sourceCarId, setSourceCarId] = useState(listing?.source_car_id ?? prefill?.carId ?? "");
  const [category, setCategory] = useState(listing?.category ?? prefill?.category ?? "");
  const [subcategory, setSubcategory] = useState(
    listing?.subcategory ?? prefill?.subcategory ?? ""
  );
  const [condition, setCondition] = useState(listing?.condition ?? prefill?.condition ?? "used");
  // The title stays uncontrolled; this copy only sharpens the shot list.
  const [titleText, setTitleText] = useState(listing?.title ?? prefill?.title ?? "");
  const [images, setImages] = useState<GalleryImage[]>(listing?.images ?? prefill?.images ?? []);
  // Photos handed in after the first draw join the gallery once each.
  const [morePhotosSeen, setMorePhotosSeen] = useState(morePhotos);
  if (morePhotos !== morePhotosSeen) {
    setMorePhotosSeen(morePhotos);
    const more = morePhotos ?? [];
    if (more.length) setImages((current) => [...current, ...more.filter((photo) => !current.some((had) => had.url === photo.url))].slice(0, MAX_PHOTOS));
  }
  const [shippingMode, setShippingMode] = useState<"flat" | "drvn" | "pickup_only">(
    listing?.shipping_mode ??
      (prefill?.shippingMode === "drvn" || prefill?.shippingMode === "pickup_only" ? prefill.shippingMode : "flat")
  );
  /** Said when a drop or a choice brought more photos than there is room for. */
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  /** The photo whose alt-text field is open (one at a time). */
  const [editingAlt, setEditingAlt] = useState<string | null>(null);
  // Kept for the lifetime of this form so a retry after a lost Server Action
  // response addresses the same listing creation request.
  const creationRequestId = useRef<string | null>(null);
  // R2-01: an edit keeps its request id until its outcome is known. The same
  // draft resubmitted reuses it, so a retry after a lost answer replays the
  // committed save instead of tripping the version check; a changed draft is
  // a new edit and gets a new id. `unconfirmed`: it was sent and its outcome
  // is still unknown.
  const editRequest = useRef<EditRequest | null>(null);
  // Requests that were still unconfirmed when a changed draft replaced them.
  // One of them may have committed and moved the listing's version on, so
  // they are asked about before the next save is called a conflict — the
  // seller's own save is never reported to them as somebody else's.
  const earlierEdits = useRef<string[]>([]);
  // Counts what the member changes. A save that turns out to have gone
  // through covers only what was in the form when it was sent: anything
  // changed since is still unsaved (third review, finding 1).
  const edits = useRef(0);
  function edited() {
    edits.current += 1;
    onWork?.({ edited: true });
  }

  const subcategories = CATEGORIES.find((c) => c.slug === category)?.subcategories ?? [];
  const money = (cents: number | null | undefined) =>
    cents === null || cents === undefined ? "" : (cents / 100).toFixed(2);

  // Completeness + validation-summary state. Price/shipping are lifted from
  // uncontrolled defaultValue inputs so the checklist and readiness note can
  // read them live, without re-plumbing the rest of the form.
  const [grade, setGrade] = useState(listing?.grade ?? prefill?.grade ?? "");
  // The seller attested this disclosure when the listing was saved with its
  // grade, so an edit that leaves grade and checklist alone doesn't ask
  // again — changing a price used to fail on a checkbox two sections away.
  // Touching the grade or any checklist answer clears it (below).
  const [attestAccurate, setAttestAccurate] = useState(Boolean(listing?.grade));
  const [price, setPrice] = useState(listing ? money(suggestedPriceCents ?? listing.price_cents) : prefill?.price ?? "");
  // P-9: a seller default, applied to the FORM only. The listing keeps its
  // own offer_floor_cents, so changing the setting later never alters what
  // a live listing already accepts — that would be a silent repricing.
  const suggestedFloorAt = (asking: string) => {
    const askingCents = readCents(asking);
    return defaultOfferFloorPct && askingCents ? money(Math.round((askingCents * defaultOfferFloorPct) / 100)) : "";
  };
  // "Let DRVN handle offers" (A3a). While it's on, the minimum and its
  // show toggle move into the agent block: one number, the listing's own.
  const [agentOn, setAgentOn] = useState(Boolean(listingAgent));
  // Controlled, because the field moves between the price row and the agent
  // block when the agent is toggled; a remount would drop what was typed.
  const [floor, setFloor] = useState(() => money(listing?.offer_floor_cents) || suggestedFloorAt(price));
  // The default floor follows the asking price until the seller types in the
  // minimum, or clears it (round 9, finding 17): a new listing starts with
  // no price, so a floor worked out once was always empty.
  const floorChosen = useRef(Boolean(listing?.offer_floor_cents));
  const chooseFloor = (value: string) => {
    floorChosen.current = true;
    setFloor(value);
  };
  const changePrice = (value: string) => {
    setPrice(value);
    if (!floorChosen.current) setFloor(suggestedFloorAt(value));
  };
  const [showFloor, setShowFloor] = useState(listing?.show_offer_floor ?? false);
  // What the agent aims for, the asking price until the seller says otherwise.
  const [agentTarget, setAgentTarget] = useState(() => money(listingAgent?.targetCents) || (listingAgent ? price : ""));
  const [agentAck, setAgentAck] = useState(listingAgent?.acknowledged ?? false);
  const turnAgent = (on: boolean) => {
    setAgentOn(on);
    if (on && !agentTarget) setAgentTarget(price);
  };
  const [agentStyle, setAgentStyle] = useState<ListingAgentLimits["style"]>(listingAgent?.style ?? "balanced");
  const [shipping, setShipping] = useState(
    listing ? money(listing.shipping_cents ?? 0) : prefill?.shipping ?? money(0)
  );
  const [fitmentCount, setFitmentCount] = useState(
    listing?.fitments?.length ?? prefill?.fitment?.length ?? 0
  );
  // The fitment notes stay uncontrolled; this copy only tells the band
  // whether Fitment is filled in.
  const [notesText, setNotesText] = useState(listing?.compatibility_notes ?? prefill?.compatibilityNotes ?? "");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const usedNeedsGrade = condition !== "new";
  // M-5/W-2: the photo is the unit of the product — a public listing needs
  // at least one. Drafts are exempt; so is editing a listing that isn't live.
  const publishesNow = !isEdit || listing?.status === "active";

  // Keeping unfinished work (6.3e), on a new listing only. The form is read
  // about a second after the member stops: after a change or a click inside
  // it, or a photo arriving or leaving. Everything is read from the form
  // itself, so nothing from an earlier render goes stale. Never while a save
  // is on its way, and the lowest offer's amount is never handed over.
  const formEl = useRef<HTMLFormElement | null>(null);
  const workTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function cancelWork() {
    if (workTimer.current) clearTimeout(workTimer.current);
    workTimer.current = null;
  }
  function noteWork(form?: HTMLFormElement) {
    if (isEdit || !keep) return;
    if (form) formEl.current = form;
    if (!formEl.current) return;
    cancelWork();
    workTimer.current = setTimeout(() => {
      workTimer.current = null;
      const el = formEl.current;
      if (!el || submitting.current) return;
      const formData = new FormData(el);
      let photos: GalleryImage[] = [];
      try {
        const parsed: unknown = JSON.parse(String(formData.get("image_urls") ?? "[]"));
        if (Array.isArray(parsed)) photos = parsed as GalleryImage[];
      } catch {
        photos = [];
      }
      const floorTyped = String(formData.get("offer_floor") ?? "").trim();
      const hadFloor = floorTyped !== "" && floorTyped !== suggestedFloorAt(String(formData.get("price") ?? ""));
      keep.onWork({ formData, photos, hadFloor });
    }, 1000);
  }
  const latestNoteWork = useRef(noteWork);
  useEffect(() => {
    latestNoteWork.current = noteWork;
  });
  // Photos and fitment rows change without an event on the form.
  useEffect(() => {
    latestNoteWork.current();
  }, [images, fitmentCount]);
  useEffect(() => cancelWork, []);

  /** Mirrors the server's hard checks that a submitter can see before the
   *  round-trip — anything the server alone can validate (ownership, rate
   *  limits) stays server-side and still surfaces via state.error. */
  function validate(formData: FormData): Record<string, string> {
    const errors: Record<string, string> = {};
    const asDraft = formData.get("save_draft") !== null;
    const publishing = formData.get("publish") !== null;
    if ((publishesNow || publishing) && !asDraft && images.length === 0) {
      errors.photos = "Add at least one photo — a listing goes public with its picture.";
    }
    const title = String(formData.get("title") ?? "").trim();
    if (!title) errors.title = "Title is required.";
    else if (title.length > 140) errors.title = "Keep the title under 140 characters.";

    const categoryValue = String(formData.get("category") ?? "");
    if (!categoryValue) errors.category = "Pick a category.";

    const priceRaw = String(formData.get("price") ?? "").trim();
    // Read as the server reads it ("$1,250", "1,250.50"); text that isn't an
    // amount is told why.
    if (readCents(priceRaw) === null) {
      errors.price = unreadMoney("Enter a valid price.", priceRaw);
    }

    if (usedNeedsGrade && grade && !attestAccurate) {
      errors.attest_accurate = "Confirm the condition disclosure is accurate before publishing.";
    }

    if (String(formData.get("shipping_mode") ?? "") === "drvn") {
      const dims: [string, string][] = [
        ["weight_oz", "packed weight"],
        ["length_in", "length"],
        ["width_in", "width"],
        ["height_in", "height"],
      ];
      for (const [field, label] of dims) {
        const value = Number(String(formData.get(field) ?? "").trim());
        if (!Number.isFinite(value) || value <= 0) errors[field] = `Enter the ${label}.`;
      }
    }

    return errors;
  }

  const fieldLabels: Record<string, string> = {
    photos: "Photos",
    title: "Title",
    category: "Category",
    price: "Asking price",
    attest_accurate: "Condition disclosure confirmation",
    weight_oz: "Packed weight",
    length_in: "Length",
    width_in: "Width",
    height_in: "Height",
  };
  const fieldAnchors: Record<string, string> = {
    photos: "sell-photos",
    title: "sell-title",
    category: "sell-category",
    price: "sell-price",
    attest_accurate: "sell-attest",
    weight_oz: "sell-weight",
    length_in: "sell-length",
    width_in: "sell-width",
    height_in: "sell-height",
  };

  /** A photo the member added, moved, described or removed. Measuring one
   *  (below) changes nothing they did, so it doesn't come through here. */
  function changeImages(change: (current: GalleryImage[]) => GalleryImage[]) {
    edited();
    setImages(change);
  }

  // Upload queue (§S1): instant local previews, per-image status, retry —
  // three at a time, form editing uninterrupted. §S4 normalization included.
  const queue = useUploadQueue({
    bucket: "listing-images",
    pathPrefix: userId,
    maxBytes: 10 * 1024 * 1024,
    onUploaded: ({ url, width, height }) => {
      changeImages((u) => (u.some((img) => img.url === url) ? u : [...u, { url, alt: null, ...photoSize(width, height) }]));
    },
  });

  // Every photo is saved with its size (Tuner 5.1). An upload brings its own;
  // one that came without (an imported listing's, a photo from the agent's
  // chat, a photo saved before sizes were kept) is measured here, once, from
  // the stored photo itself.
  const measured = useRef(new Set<string>());
  useEffect(() => {
    for (const img of images) {
      if (img.width != null || measured.current.has(img.url)) continue;
      measured.current.add(img.url);
      const probe = new Image();
      probe.onload = () => {
        const size = photoSize(probe.naturalWidth, probe.naturalHeight);
        if (!size) return;
        setImages((current) => current.map((c) => (c.url === img.url && c.width == null ? { ...c, ...size } : c)));
      };
      probe.src = img.url;
    }
  }, [images]);
  const uploading = queue.uploading;
  const pendingUploads = queue.items.filter((item) => item.status !== "done");

  /** A listing holds 12 photos. More than there is room for: the first
   *  that fit are taken, and the seller is told, rather than every one
   *  uploading and the server quietly keeping 12. */
  function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    const room = Math.max(0, MAX_PHOTOS - images.length - pendingUploads.length);
    const taken = Array.from(files).slice(0, room);
    setPhotoNote(taken.length < files.length ? "A listing takes up to 12 photos." : null);
    if (taken.length) {
      edited();
      queue.addFiles(taken);
    }
  }

  /** Reorder is a swap with a neighbour; moving index 0 changes the cover. */
  function moveImage(index: number, direction: -1 | 1) {
    changeImages((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  /** Promotes a photo straight to index 0 — the cover slot. */
  function makeCover(index: number) {
    changeImages((current) => {
      if (index <= 0 || index >= current.length) return current;
      const next = [...current];
      const [chosen] = next.splice(index, 1);
      next.unshift(chosen);
      return next;
    });
  }

  function removeImage(index: number) {
    // Best-effort storage cleanup for a photo backed out of before saving.
    // The server only deletes when the upload is still staged, unconsumed
    // and unreferenced, so an already-published URL is never touched.
    const removed = images[index];
    if (removed) void deleteStagedIfUnconsumed(removed.url).catch(() => {});
    changeImages((current) => current.filter((_, i) => i !== index));
  }

  function updateAlt(index: number, alt: string) {
    changeImages((current) => current.map((img, i) => (i === index ? { ...img, alt } : img)));
  }

  const errorEntries = Object.entries(fieldErrors);

  // "0.00" is the blank default, not a decision — only a real price (or a
  // non-flat mode) counts as shipping decided, matching the "$0 shipping"
  // line in Before you publish.
  const shippingDecided = shippingMode !== "flat" || (readCents(shipping) ?? 0) > 0;
  const priceSet = (readCents(price) ?? 0) > 0;
  // The band over the form: a section's name turns black once it is in.
  const sections = [
    { id: "sell-sec-photos", label: "Photos", done: images.length > 0 },
    {
      id: "sell-sec-part",
      label: "The part",
      done: Boolean(titleText.trim()) && Boolean(category) && (!usedNeedsGrade || Boolean(grade)),
    },
    { id: "sell-sec-source", label: "Where it came from", done: Boolean(sourceCarId) },
    { id: "sell-sec-fitment", label: "Fitment", done: fitmentCount > 0 || Boolean(notesText.trim()) },
    { id: "sell-sec-price", label: "Price, shipping & location", done: priceSet && shippingDecided },
  ];
  const sourceCar = cars.find((car) => car.id === sourceCarId);

  // Before you publish (a new listing only). Blockers first: money needs
  // somewhere to go, and a public listing needs its picture. Then advice.
  const showChecklist = !isEdit;
  const checklist: { key: string; need: boolean; done: boolean; text: string; fix?: { href: string; label: string } }[] = [
    ...(canPublish
      ? []
      : [{ key: "payouts", need: true, done: false, text: "Payouts aren't set up — required to publish.", fix: { href: "/payouts", label: "Set up payouts →" } }]),
    images.length
      ? { key: "photos", need: true, done: true, text: `${images.length} ${images.length === 1 ? "photo" : "photos"} added.` }
      : { key: "photos", need: true, done: false, text: "No photos yet — add at least one to publish.", fix: { href: "#sell-photos", label: "Add photos →" } },
    ...(usedNeedsGrade
      ? [grade
          ? { key: "grade", need: false, done: true, text: "Graded, with its condition said." }
          : { key: "grade", need: false, done: false, text: "No grade set for a used part — buyers weight this heavily." }]
      : []),
    shippingDecided
      ? { key: "shipping", need: false, done: true, text: "Shipping decided." }
      : { key: "shipping", need: false, done: false, text: "Shipping is $0 — confirm that's intentional, not just unset." },
    ...(cars.length
      ? [sourceCar
          ? { key: "source", need: false, done: true, text: `From your ${carTitle(sourceCar)}.` }
          : { key: "source", need: false, done: false, text: "No source car linked." }]
      : []),
  ];

  const publishBlocked = !isEdit && !canPublish;
  const commitLabel = pending && !draftPending
    ? isEdit && !editingDraft
      ? "Saving…"
      : "Publishing…"
    : isEdit && !editingDraft
      ? "Save changes"
      : "Publish";
  /** The one submit, in the floating bar at every width. */
  const commitButton = (
    // Gated publish stays focusable (a `disabled` button vanishes from the
    // tab order, so its checklist reference would never be announced) —
    // aria-disabled + a guarded click instead.
    <Button
      type="submit"
      variant="live"
      name={editingDraft ? "publish" : undefined}
      value={editingDraft ? "1" : undefined}
      disabled={pending || uploading}
      aria-disabled={publishBlocked ? true : undefined}
      aria-describedby={publishBlocked ? "publish-blocked-note publish-checklist" : undefined}
      onClick={(e) => {
        if (publishBlocked) e.preventDefault();
      }}
      className={publishBlocked ? "opacity-55 cursor-not-allowed" : undefined}
    >
      {commitLabel}
    </Button>
  );

  /** Read-only: did this request commit? */
  async function checkEdit(requestId: string): Promise<EditCheck> {
    if (!listing) return { outcome: "unavailable" };
    try {
      return await checkListingEdit(listing.id, requestId, agentBeta);
    } catch (error) {
      unstable_rethrow(error);
      return { outcome: "unavailable" };
    }
  }

  /** An edit whose answer was lost: ask, read-only, whether it committed,
   *  and then what is in place: live or not, the agent's limits or not
   *  (round 9, finding 11). The draft stays in the form whatever the answer.
   *  `sentAt` is the count of edits the save was sent with. */
  async function reconcileEdit(asked: EditAsked, sent: ReturnType<typeof agentSent>, sentAt: number) {
    const request = editRequest.current;
    if (!listing || !request) return;
    request.unconfirmed = true;
    const check = await checkEdit(request.id);
    if (check.outcome === "saved") {
      // It started from the same version as any earlier request, so none of
      // those can commit now.
      editRequest.current = null;
      earlierEdits.current = [];
      const said = recoveredEditSaid(asked, check);
      setState({ ...said, version: check.version, outcome: "saved" });
      onWork?.({ edited: edits.current !== sentAt, saved: { version: check.version, agent: sent, said } });
      // Live: the page is read again and shows it on the market.
      if (asked.publishing && check.live) router.refresh();
    } else {
      setState((previous) => ({
        version: previous.version,
        agentStamp: previous.agentStamp,
        outcome: "unknown",
        error:
          check.outcome === "not_found"
            ? "We couldn’t confirm that save went through. Your changes are still here — save again; it won’t be applied twice."
            : "We still can’t confirm whether that saved. Your changes are still here — save again to retry safely; it won’t be applied twice.",
      }));
    }
  }

  /** An earlier save turned out to have committed: this edit starts from the
   *  version it produced. A request the server already refused isn't reused. */
  function expectVersion(formData: FormData, version: string, refused: boolean) {
    earlierEdits.current = [];
    formData.set("expected_updated_at", version);
    editRequest.current = {
      id: refused || !editRequest.current ? crypto.randomUUID() : editRequest.current.id,
      fingerprint: editFingerprint(formData),
      unconfirmed: false,
    };
    formData.set("request_id", editRequest.current.id);
    setState((previous) => ({ ...previous, version }));
  }

  /** Sends an edit. While earlier saves from this form are unconfirmed, a
   *  stale version may be the seller's own doing: if one of them committed,
   *  the edit goes against the version it produced. Anyone else's change
   *  since then is still a conflict — the server's check is the same. */
  async function saveEdit(formData: FormData): Promise<SellState> {
    if (earlierEdits.current.length) {
      const earlier = await settleEarlierEdits(earlierEdits.current, checkEdit);
      if (earlier.outcome === "unknown") return EARLIER_EDIT_UNCONFIRMED;
      if (earlier.outcome === "saved") expectVersion(formData, earlier.version, false);
    }
    const next = await updateListing({}, formData);
    if (next.outcome !== "conflict" || !earlierEdits.current.length) return next;
    // No record of an earlier save a moment ago isn't proof it couldn't still
    // land. Refused as stale, ask again before blaming another tab.
    const earlier = await settleEarlierEdits(earlierEdits.current, checkEdit);
    if (earlier.outcome === "unknown") return EARLIER_EDIT_UNCONFIRMED;
    if (earlier.outcome === "none") {
      // The listing moved on and it wasn't one of ours; now none of them can.
      earlierEdits.current = [];
      return next;
    }
    expectVersion(formData, earlier.version, true);
    return updateListing({}, formData);
  }

  return (
    <Deck
      as="form"
      noValidate
      onChange={(event) => {
        edited();
        noteWork(event.currentTarget);
      }}
      onClick={(event) => noteWork(event.currentTarget)}
      onSubmit={(event) => {
        event.preventDefault();
        // Reload is the only way on while the listing has changed under this work.
        if (submitting.current || onReload) return;
        const formData = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        const errors = validate(formData);
        if (Object.keys(errors).length) {
          setFieldErrors(errors);
          // Submitting from the pinned bar leaves the summary off-screen —
          // take the reader to the first field that needs them.
          const first = Object.keys(fieldAnchors).find((key) => errors[key]);
          if (first) {
            requestAnimationFrame(() => {
              const target = document.getElementById(fieldAnchors[first]);
              target?.scrollIntoView({ block: "center" });
              target?.focus({ preventScroll: true });
            });
          }
          return;
        }
        setFieldErrors({});
        // Publishing a draft is the save and then, in the same request, the
        // listing made live at the version that save wrote (round 9, finding
        // 10). The edit's identity is Save draft's, so the button's own field
        // goes before it is worked out and "publish" is set after.
        const publishing = editingDraft && formData.get("publish") !== null;
        formData.delete("publish");
        const asked: EditAsked = {
          publishing,
          agent: formData.get("agent_present") !== "1" ? null : formData.get("agent_on") === "on" ? "on" : "off",
        };
        if (!isEdit) {
          creationRequestId.current ??= crypto.randomUUID();
          formData.set("request_id", creationRequestId.current);
        } else {
          const { request, earlier } = requestForEdit(editRequest.current, formData, () => crypto.randomUUID());
          if (earlier) earlierEdits.current.push(earlier);
          editRequest.current = request;
          formData.set("request_id", request.id);
        }
        if (publishing) formData.set("publish", "1");
        const sent = agentSent(formData);
        const sentAt = edits.current;
        submitting.current = true;
        setPending(true);
        onWork?.({ busy: true, edited: false });
        setDraftPending(formData.get("save_draft") !== null || (editingDraft && !publishing));
        // Keep the last saved version and the agent it left: the next save expects them.
        setState((previous) => ({ version: previous.version, agentStamp: previous.agentStamp }));
        startSubmit(async () => {
          try {
            const next = await (isEdit ? saveEdit(formData) : createListing({}, formData));
            if (isEdit && next.outcome === "saved") {
              editRequest.current = null;
              earlierEdits.current = [];
              if (next.version) {
                onWork?.({ saved: { version: next.version, agentStamp: next.agentStamp, agent: sent, said: { ok: next.ok, error: next.error } } });
              }
            } else {
              // Nothing is saved yet, so it is still the member's work to keep.
              onWork?.({ edited: true });
            }
            // Refused as stale: this request didn't commit and never can.
            if (isEdit && next.outcome === "conflict") editRequest.current = null;
            if (publishing && next.outcome === "saved") {
              setState((previous) => ({ ...next, version: next.version ?? previous.version, agentStamp: next.agentStamp ?? previous.agentStamp }));
              // Live: the page is read again and shows it on the market.
              if (!next.error) router.refresh();
              return;
            }
            setState((previous) => ({
              ...next,
              version: next.version ?? previous.version,
              agentStamp: next.agentStamp ?? previous.agentStamp,
              // Said with the save's own reason, so no one wonders whether it went live.
              error: publishing && next.error && next.outcome !== "unknown" ? `${next.error} Nothing was published.` : next.error,
            }));
            if (isEdit && next.outcome === "unknown") await reconcileEdit(asked, sent, sentAt);
          } catch (error) {
            if (!isEdit && keep && savedListingRedirect(error)) {
              cancelWork();
              keep.onSaved();
            }
            unstable_rethrow(error);
            if (isEdit) {
              onWork?.({ edited: true });
              setState((previous) => ({ version: previous.version, agentStamp: previous.agentStamp, ...UNCONFIRMED_EDIT }));
              await reconcileEdit(asked, sent, sentAt);
            } else {
              setState({ error: "Couldn’t confirm the save. Your draft is still here; try again." });
            }
          } finally {
            submitting.current = false;
            setPending(false);
            onWork?.({ busy: false, unsettled: Boolean(editRequest.current?.unconfirmed) || earlierEdits.current.length > 0 });
          }
        });
      }}
      className="!pb-0"
    >
      <fieldset disabled={!ready || holding} className="contents">
        <HiddenField name="image_urls" value={JSON.stringify(images)} />
        {listing && <HiddenField name="id" value={listing.id} />}
        {listing?.updated_at && (
          <HiddenField name="expected_updated_at" value={latestVersion(listing.updated_at, state.version)} />
        )}
        {prefill?.modItemId && (
          <HiddenField name="mod_item_id" value={prefill.modItemId} />
        )}
        {importReview && <HiddenField name="import_id" value={importReview.id} />}

        {/* R-audit-sell: the one blocker no field can fix is said first, with
            its fix, before the seller fills anything in — not discovered in
            the checklist above the Publish button. */}
        {publishBlocked && (
          <Alert tone="live" ico="!" title="Set up payouts to publish">
            A sale needs somewhere to send your money, so publishing waits until payouts are on.
            You can fill this in and save it as a draft now.{" "}
            <TextLink href="/payouts">
              Set up payouts →
            </TextLink>
          </Alert>
        )}

        {notice}

        {importReview && (
          <Block role="status" className="!mb-0">
            <SectionLabel as="p" variant="heading">
              Imported from {importReview.sourceLabel} — check the details before publishing.
            </SectionLabel>
            {importReview.issues.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-label text-ink-3">
                {importReview.issues.map((issue) => (
                  <li key={`${issue.field}-${issue.message}`}>{issue.message}</li>
                ))}
              </ul>
            )}
            {importReview.originalText && (
              <Disclosure className="mt-2" summary="Your original listing — nothing was lost">
                <p className="mt-1 whitespace-pre-wrap text-label text-ink-3">
                  {importReview.originalText}
                </p>
              </Disclosure>
            )}
          </Block>
        )}

        <ValidationSummary
          entries={errorEntries.map(([field, message]) => ({
            anchor: fieldAnchors[field] ?? field,
            label: fieldLabels[field] ?? field,
            message,
          }))}
        />

        {/* The sections as a band: a name turns black when its part of the
            listing is in, and the needle stands under the one on screen. */}
        <FormSectionNav sections={sections} />

        {/* A new listing has Before you publish beside the form from 901px,
            and under it on a phone; an edit is the form alone. */}
        <div
          className={
            showChecklist
              ? "grid min-w-0 items-start gap-2 min-[901px]:grid-cols-[minmax(0,1fr)_clamp(300px,31%,380px)] min-[901px]:gap-3"
              : "min-w-0"
          }
        >
        <div className="grid min-w-0 gap-2 min-[901px]:gap-3">
        {/* Photos lead (M-5/W-2): the photo is what a buyer sees first on every
            card, and a public listing needs one. */}
        <FormSection
          id="sell-sec-photos"
          step={1}
          title="Photos"
          hint={
            issueFor("photos") ??
            "Up to 12. The first is the cover — drag to reorder (or use the arrows), ★ makes a photo the cover."
          }
        >
          <div id="sell-photos" tabIndex={-1} className="flex flex-col gap-3">
            {(images.length > 0 || pendingUploads.length > 0) && (
              <SortableGrid
                ids={images.map((img) => img.url)}
                onReorder={(urls) => {
                  const byUrl = new Map(images.map((img) => [img.url, img]));
                  changeImages(() => urls.flatMap((url) => (byUrl.has(url) ? [byUrl.get(url)!] : [])));
                }}
                className={photoGridClass({ editing: true, coverFirst: true }, "!mt-0 m-0 list-none p-0")}
              >
                {images.map((img, index) => (
                  <SortableItem
                    key={img.url}
                    id={img.url}
                    label={`Photo ${index + 1}`}
                    className={photoTileClass(true)}
                  >
                    <Media
                      src={img.url}
                      alt={img.alt || `Photo ${index + 1}`}
                      className="h-full w-full"
                      role="thumb"
                    />
                    {index === 0 && (
                      <PhotoTag aria-hidden="true">Cover</PhotoTag>
                    )}
                    {/* The garage gallery's control bars: reorder + cover on
                        top, describe + remove below. Visible on hover/focus,
                        always on touch. */}
                    <PhotoActionBar>
                      <PhotoActionBar row="group">
                        <PhotoAction inBar onClick={() => moveImage(index, -1)} disabled={index === 0} aria-label={`Move photo ${index + 1} earlier`}>
                          ←
                        </PhotoAction>
                        <PhotoAction inBar onClick={() => moveImage(index, 1)} disabled={index === images.length - 1} aria-label={`Move photo ${index + 1} later`}>
                          →
                        </PhotoAction>
                      </PhotoActionBar>
                      <PhotoAction inBar onClick={() => makeCover(index)} disabled={index === 0} aria-label={index === 0 ? `Photo ${index + 1} is the cover` : `Set photo ${index + 1} as cover`}>
                        ★
                      </PhotoAction>
                    </PhotoActionBar>
                    <PhotoActionBar row="second">
                      <PhotoAction inBar onClick={() => setEditingAlt(editingAlt === img.url ? null : img.url)} aria-label={`Describe photo ${index + 1}`} aria-expanded={editingAlt === img.url}>
                        ✎
                      </PhotoAction>
                      <PhotoAction inBar onClick={() => {
                          if (editingAlt === img.url) setEditingAlt(null);
                          removeImage(index);
                        }} aria-label={`Remove photo ${index + 1}`}>
                        ✕
                      </PhotoAction>
                    </PhotoActionBar>
                  </SortableItem>
                ))}
                {pendingUploads.map((item) => (
                  <PhotoTile key={item.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.previewUrl} alt="" className="h-full w-full object-cover opacity-75" />
                    <PhotoTag>{item.status === "failed" ? "Failed" : "Uploading…"}</PhotoTag>
                  </PhotoTile>
                ))}
              </SortableGrid>
            )}

            {/* Failed uploads say why, with their own retry — beside the grid
                rather than squeezed under a 100px tile. */}
            {pendingUploads
              .filter((item) => item.status === "failed")
              .map((item) => (
                <FieldError key={item.id} className="flex-wrap">
                  <span>{item.error}</span>
                  {item.retryable && (
                    <TextLink onClick={() => queue.retry(item.id)}>
                      Retry
                    </TextLink>
                  )}
                  <TextLink onClick={() => queue.remove(item.id)}>
                    Remove
                  </TextLink>
                </FieldError>
              ))}

            {editingAlt !== null &&
              (() => {
                const index = images.findIndex((img) => img.url === editingAlt);
                if (index < 0) return null;
                return (
                  <TextField
                    id="sell-photo-alt"
                    label={`Describe photo ${index + 1}`}
                    optional
                    value={images[index].alt ?? ""}
                    onChange={(e) => updateAlt(index, e.target.value)}
                    maxLength={200}
                    placeholder="e.g. Both calipers, dust boots intact"
                    hint="Read aloud to buyers using a screen reader."
                    className="max-w-none"
                  />
                );
              })()}

            {images.length + pendingUploads.length < MAX_PHOTOS && (
              <DropZone
                onFiles={handleFiles}
                busy={uploading}
                title={images.length ? "Add more photos" : "Add photos"}
                body={
                  images.length
                    ? `${images.length} of ${MAX_PHOTOS} added. Show the actual part, from a few angles.`
                    : "Show the actual part, from a few angles."
                }
              />
            )}
            {/* Suggested shots: a prompt, never a requirement — one photo
                still publishes. Generic until the part type is known. */}
            <FieldHint className="!mt-0" aria-live="polite">
              <SectionLabel>
                {subcategory ? "Shots buyers look for" : "Good first shots"}
              </SectionLabel>{" "}
              {shotListFor(subcategory || null, titleText).join(" · ")}
            </FieldHint>
            {photoNote && <FieldHint className="!mt-0" aria-live="polite">{photoNote}</FieldHint>}
            {fieldErrors.photos && (
              <FieldError aria-live="polite">
                {fieldErrors.photos}
              </FieldError>
            )}
          </div>
        </FormSection>

        <FormSection id="sell-sec-part" step={2} title="The part" hint="What you're releasing.">
          <TextField
            id="sell-title"
            name="title"
            label="Title"
            maxLength={140}
            defaultValue={listing?.title ?? prefill?.title ?? ""}
            onChange={(e) => setTitleText(e.target.value)}
            placeholder="e.g. 034 High-Flow Downpipe for B9 S4"
            className="max-w-none"
            error={fieldErrors.title}
            hint={issueFor("title") ?? "Clear titles sell faster — brand, model, then the car it fits."}
          />
          {/* The six categories as tiles, each shape over its name; the part
              types as pills once a category is chosen (it posts nothing until
              then, as the disabled select did). */}
          <ChoiceGroup
            id="sell-category"
            name="category"
            legend="Category"
            look="tiles"
            options={CATEGORIES.map((c) => ({ value: c.slug, label: c.label, shape: c.slug }))}
            value={category}
            onChange={(next) => { setCategory(next); setSubcategory(""); }}
            error={fieldErrors.category}
            hint={
              issueFor("category") ??
              (!listing &&
              prefill?.modConfidence !== undefined &&
              prefill?.modConfidence !== null &&
              isLowConfidence(prefill.modConfidence)
                ? "Guessed from a low-confidence parse of the build line — check it."
                : undefined)
            }
          />
          {subcategories.length > 0 && (
            <ChoiceGroup
              key={category}
              deal
              id="sell-subcategory"
              name="subcategory"
              legend="Part type"
              optional
              options={[
                { value: "", label: "Not sure — keep in the main category" },
                ...subcategories.map((sub) => ({ value: sub.slug, label: sub.label })),
              ]}
              value={subcategory}
              onChange={setSubcategory}
            />
          )}
          <ChoiceGroup
            id="sell-condition"
            name="condition"
            legend="Condition"
            options={CONDITIONS.map((c) => ({ value: c.value, label: c.label }))}
            value={condition}
            onChange={setCondition}
            hint={issueFor("condition")}
          />
            <TextField
              id="sell-brand"
              name="brand"
              label="Brand"
              optional
              maxLength={120}
              defaultValue={listing?.brand ?? prefill?.brand ?? ""}
              placeholder="e.g. Öhlins"
              className="max-w-none"
              hint="Who made it. Buyers filter by this more than anything else."
            />
          <TextField
            id="sell-part_number"
            name="part_number"
            label="Part number"
            optional
            maxLength={120}
            defaultValue={listing?.part_number ?? prefill?.partNumber ?? ""}
            placeholder="e.g. CP9660-2S4"
            className="max-w-none"
            hint={issueFor("part_number") ?? "What a buyer cross-references. Seller-entered, not verified."}
          />
          {/* M-7. Used parts only: on a new part it would be a contradiction
              rather than a detail, and a zero would read as a claim. */}
          {condition !== "new" && (
            <FieldRow>
              <TextField
                id="sell-part_miles"
                name="part_miles"
                label="Miles on this part"
                optional
                type="number"
                min={0}
                max={2000000}
                inputMode="numeric"
                defaultValue={listing?.part_miles ?? prefill?.partMiles ?? ""}
                placeholder="e.g. 18000"
                className="max-w-none"
                hint="How far it has been driven. A condition grade can't answer that."
              />
              <ChoiceGroup
                id="sell-part_miles_unit"
                name="part_miles_unit"
                legend="Unit"
                look="segmented"
                options={[
                  { value: "mi", label: "Miles" },
                  { value: "km", label: "Kilometres" },
                ]}
                defaultValue={(listing?.part_miles_unit ?? prefill?.partMilesUnit) === "km" ? "km" : "mi"}
              />
            </FieldRow>
          )}
          <TextField
            id="sell-alt_part_numbers"
            name="alt_part_numbers"
            label="Other numbers it's known by"
            optional
            maxLength={240}
            defaultValue={listing?.alt_part_numbers?.join(", ") ?? prefill?.altPartNumbers ?? ""}
            placeholder="OEM, superseded or equivalent numbers — comma-separated"
            className="max-w-none"
            hint="Buyers searching any of these find the listing."
          />
          {/* Grade + checklist: dispute prevention (0024). Only for used parts —
              "new" already says everything a grade would. The checklist follows
              the category, so a turbo gets asked about shaft play and a wheel
              about curb rash; every answer renders on the listing and freezes
              onto the order as the contract. */}
          {condition !== "new" && (
            <>
              <ChoiceGroup
                id="sell-grade"
                name="grade"
                legend="Grade — how honest sellers price"
                // Pills, "Not graded" first; the chosen grade's meaning is the
                // line under them, so it is read as it is chosen (the order
                // keeps the grade as the contract).
                options={[
                  { value: "", label: "Not graded" },
                  ...GRADES.map((g) => ({ value: g.value, label: g.label })),
                ]}
                hint={GRADES.find((g) => g.value === grade)?.meaning ?? "Choose a grade and what it means shows here."}
                value={grade}
                onChange={(next) => {
                  setGrade(next);
                  setAttestAccurate(false);
                }}
              />
              {category && (
                <FieldGroup
                  legend="Condition checklist — each answer shows on the listing"
                  hint={'Answer what you know — honest "not sure" beats a wrong yes. These are part of the sale record if there\'s ever a dispute.'}
                >
                  <div
                    className="flex flex-col"
                    onChange={() => setAttestAccurate(false)}
                  >
                    {checklistFor(category, subcategory || null).map((q) => (
                      // Question, then its three answers directly beneath — at
                      // desktop width a right-aligned group sat ~600px from the
                      // question it answered.
                      <div
                        key={q.key}
                        className="flex flex-col border-b border-[color:var(--rule-soft)] pb-1 pt-3 last:border-b-0"
                      >
                        <span className="text-body">{q.label}</span>
                        <span className="flex flex-wrap gap-x-6" role="radiogroup" aria-label={q.label}>
                          {(["yes", "no", "unknown"] as const).map((answer) => (
                            <Radio
                              key={answer}
                              name={`chk_${q.key}`}
                              value={answer}
                              label={answer === "unknown" ? "Not sure" : answer === "yes" ? "Yes" : "No"}
                              defaultChecked={(listing?.condition_checklist?.[q.key] ?? prefill?.checklist?.[q.key]) === answer}
                            />
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                </FieldGroup>
              )}
              {grade && (
                <Checkbox
                  id="sell-attest"
                  name="attest_accurate"
                  checked={attestAccurate}
                  onChange={(e) => setAttestAccurate(e.target.checked)}
                  label="I confirm this condition disclosure is accurate."
                  error={fieldErrors.attest_accurate}
                />
              )}
            </>
          )}
          <TextArea
            id="sell-description"
            name="description"
            label="Description"
            rows={4}
            maxLength={8000}
            defaultValue={listing?.description ?? prefill?.description ?? ""}
            placeholder="What is it, why is it coming off, anything a buyer should know."
            className="!max-w-none"
          />
        </FormSection>

        <FormSection
          id="sell-sec-source"
          step={3}
          title="Where it came from"
          hint="Optional — linking a car in your garage attaches its build to the listing."
        >
          {/* One row per choice, each car with its own photo and its full
              name. Past six cars (seven choices, with "Bought spare") the
              rest fold away; the chosen one stays. */}
          <ChoiceGroup
            id="sell-source_car"
            name="source_car_id"
            legend="Source car"
            look="rows"
            fold={7}
            foldSummary={(hidden) => `${hidden} more ${hidden === 1 ? "car" : "cars"}`}
            options={[
              { value: "", label: "Bought spare / never fitted — no car behind it" },
              ...cars.map((car) => ({ value: car.id, label: `From my ${carTitle(car)}`, photo: car.cover_image_url ?? null, focal: carFocal(car) })),
            ]}
            value={sourceCarId}
            onChange={setSourceCarId}
            hint={
              prefill?.modItemId
                ? "Off a mod line — the listing shows on that line in your Garage."
                : undefined
            }
          />
        </FormSection>

        <FormSection
          id="sell-sec-fitment"
          step={4}
          title="Fitment"
          hint="What it fits. Seller-stated, shown as informational. Never a guarantee."
        >
          <FitmentPicker
            initial={listing?.fitments ?? prefill?.fitment ?? []}
            suggestion={(() => {
              // Passive inference from the chosen source car (brief §G): a
              // one-tap chip, never an unexplained transformation.
              const car = cars.find((c) => c.id === sourceCarId);
              return car?.make && car?.model
                ? {
                    make: car.make,
                    model: car.model,
                    year: car.year ?? null,
                    catalog_make_id: car.catalog_make_id,
                    catalog_model_id: car.catalog_model_id,
                    label: [car.year, car.make, car.model].filter(Boolean).join(" "),
                  }
                : null;
            })()}
            onCountChange={(count) => {
              // Told once as it draws, with the count it was given.
              if (count !== fitmentCount) edited();
              setFitmentCount(count);
            }}
          />
          {issueFor("fitment") && <Note>{issueFor("fitment")}</Note>}
          <TextArea
            id="sell-compatibility_notes"
            name="compatibility_notes"
            label="Notes — anything the rows can't say"
            optional
            rows={3}
            maxLength={2000}
            defaultValue={listing?.compatibility_notes ?? prefill?.compatibilityNotes ?? ""}
            onChange={(e) => setNotesText(e.target.value)}
            placeholder='e.g. "Needs the OEM bracket from a facelift car. Verify for RS5."'
            className="!max-w-none"
          />
        </FormSection>

        <FormSection id="sell-sec-price" step={5} title="Price, shipping & location">
          <TextField
            id="sell-price"
            name="price"
            label="Asking price"
            inputMode="decimal"
            value={price}
            onChange={(e) => changePrice(e.target.value)}
            placeholder="0"
            money
            className="max-w-none"
            error={fieldErrors.price}
            hint={issueFor("price")}
          />
          {!agentOn && (
            <div className="flex flex-col gap-4">
                <TextField
                  id="sell-offer_floor"
                  name="offer_floor"
                  label={agentOn ? "Minimum — your walk-away price" : "Lowest offer you'd read"}
                  optional={!agentOn}
                  inputMode="decimal"
                  value={floor}
                onChange={(e) => chooseFloor(e.target.value)}
                  placeholder=""
                  prefix="$"
                  hint={
                    issueFor("offers") ??
                    (agentOn ? "Offers below this are declined automatically. Required while your agent is on." : null) ??
                    (defaultOfferFloorPct && !listing
                      ? `Offers below this are declined automatically, and buyers never see this amount. Prefilled at your ${defaultOfferFloorPct}% default.`
                      : 'Offers below this are declined automatically, and buyers never see this amount.')
                  }
                />
                <SwitchRow
                  id="sell-show_offer_floor"
                  name="show_offer_floor"
                  checked={showFloor}
                  onChange={(e) => setShowFloor(e.target.checked)}
                  label={agentOn ? "Show my minimum on the listing" : "Show this minimum on the listing"}
                  hint="Off by default. When it's on, buyers see “offers accepted from” this amount."
                />
            </div>
          )}
          {agentBeta && agentStamp === null && (
            // An agent that couldn't be read is never taken to be off: no
            // switch, so this save leaves it exactly as it is.
            <FieldHint>We couldn&apos;t read your agent&apos;s settings, so this save leaves them as they are. Reload the page to change them.</FieldHint>
          )}
          {agentBeta && agentStamp !== null && (
            <div className="agentblock">
              <HiddenField name="agent_present" value="1" />
              <HiddenField name="agent_stamp" value={state.agentStamp ?? agentStamp} />
              <div className="flex flex-wrap items-center gap-3">
                <Checkbox
                  id="sell-agent_on"
                  name="agent_on"
                  checked={agentOn}
                  disabled={Boolean(agentRefusal) && !agentOn}
                  onChange={(e) => turnAgent(e.target.checked)}
                  label="Let DRVN handle offers"
                />
                <Badge>Beta</Badge>
              </div>
              {agentRefusal && !agentOn ? (
                // AG-7: the member turned their agent down in Settings; the box stays off here.
                <FieldHint className="!mt-0">
                  {agentRefusal}{" "}
                  <TextLink href="/settings/agent">
                    Change it →
                  </TextLink>
                </FieldHint>
              ) : (
                <FieldHint className="!mt-0">{SELLER_AGENT_HINT}</FieldHint>
              )}
              {agentOn && (
                <>
                  <FieldRow>
                    <TextField
                      id="sell-offer_floor"
                      name="offer_floor"
                      label={agentOn ? "Minimum — your walk-away price" : "Lowest offer you'd read"}
                      optional={!agentOn}
                      inputMode="decimal"
                      value={floor}
                onChange={(e) => chooseFloor(e.target.value)}
                      placeholder=""
                      prefix="$"
                      hint={
                        issueFor("offers") ??
                        (agentOn ? "Offers below this are declined automatically. Required while your agent is on." : null) ??
                        (defaultOfferFloorPct && !listing
                          ? `Offers below this are declined automatically, and buyers never see this amount. Prefilled at your ${defaultOfferFloorPct}% default.`
                          : 'Offers below this are declined automatically, and buyers never see this amount.')
                      }
                    />
                    <TextField
                      id="sell-agent_target"
                      name="agent_target"
                      label="Target"
                      inputMode="decimal"
                      value={agentTarget}
                      onChange={(e) => setAgentTarget(e.target.value)}
                      prefix="$"
                      hint="What your agent aims for. Starts at your asking price."
                    />
                  </FieldRow>
                  <Checkbox
                    id="sell-show_offer_floor"
                    name="show_offer_floor"
                    checked={showFloor}
                onChange={(e) => setShowFloor(e.target.checked)}
                    label={agentOn ? "Show my minimum on the listing" : "Show this minimum on the listing"}
                    hint="Off by default. When it's on, buyers see “offers accepted from” this amount."
                  />
                  <FieldGroup legend="Style" hint={AGENT_STYLE_HINT[agentStyle]}>
                    <span className="flex flex-wrap gap-x-4" role="radiogroup" aria-label="Style">
                      {(["firm", "balanced", "flexible"] as const).map((style) => (
                        <Radio
                          key={style}
                          name="agent_style"
                          value={style}
                          label={style.charAt(0).toUpperCase() + style.slice(1)}
                          checked={agentStyle === style}
                          onChange={() => setAgentStyle(style)}
                        />
                      ))}
                    </span>
                  </FieldGroup>
                  <div className="agentblock__ack">
                    <Checkbox
                      id="sell-agent_ack"
                      name="agent_ack"
                      checked={agentAck}
                      onChange={(e) => setAgentAck(e.target.checked)}
                      label="I understand my agent's counters are binding offers to sell at that price, within these limits."
                      hint="Asked once for this listing. Counters already sent stay binding if you change limits or turn it off."
                    />
                  </div>
                </>
              )}
            </div>
          )}
          {/* The detail of each way lives in the hint under the pills. */}
          <ChoiceGroup
            id="sell-shipping-mode"
            name="shipping_mode"
            legend="How it ships"
            options={[
              { value: "flat", label: "Flat rate" },
              ...(drvnShipping?.enabled ? [{ value: "drvn", label: "DRVN Shipping" }] : []),
              { value: "pickup_only", label: "Local pickup only" },
            ]}
            value={shippingMode}
            onChange={(next) => setShippingMode(next as "flat" | "drvn" | "pickup_only")}
            hint={
              shippingMode === "drvn"
                ? drvnShipping && !drvnShipping.profileReady
                  ? "Needs your verified ship-from address — Settings → Shipping."
                  : "Buyers see live carrier rates at checkout; the label comes back to you on the order."
                : shippingMode === "pickup_only"
                  ? "No shipping — buyers collect in person."
                  : "You set the price and send it yourself."
            }
          />
          {shippingMode === "flat" && (
            <TextField
              id="sell-shipping"
              name="shipping"
              label="Shipping — flat rate"
              inputMode="decimal"
              value={shipping}
              onChange={(e) => setShipping(e.target.value)}
              placeholder="0"
              prefix="$"
              hint={issueFor("shipping") ?? "Leave at 0 for free shipping."}
            />
          )}
          {shippingMode === "drvn" && (
            <div className="grid gap-3 sm:grid-cols-4">
              <TextField
                id="sell-weight"
                name="weight_oz"
                label="Packed weight (oz)"
                inputMode="decimal"
                defaultValue={listing?.weight_oz != null ? String(listing.weight_oz) : prefill?.weightOz ?? ""}
                placeholder="0"
                error={fieldErrors.weight_oz}
                fieldClassName="!mb-0"
              />
              <TextField
                id="sell-length"
                name="length_in"
                label="Length (in)"
                inputMode="decimal"
                defaultValue={listing?.length_in != null ? String(listing.length_in) : prefill?.lengthIn ?? ""}
                placeholder="0"
                error={fieldErrors.length_in}
                fieldClassName="!mb-0"
              />
              <TextField
                id="sell-width"
                name="width_in"
                label="Width (in)"
                inputMode="decimal"
                defaultValue={listing?.width_in != null ? String(listing.width_in) : prefill?.widthIn ?? ""}
                placeholder="0"
                error={fieldErrors.width_in}
                fieldClassName="!mb-0"
              />
              <TextField
                id="sell-height"
                name="height_in"
                label="Height (in)"
                inputMode="decimal"
                defaultValue={listing?.height_in != null ? String(listing.height_in) : prefill?.heightIn ?? ""}
                placeholder="0"
                error={fieldErrors.height_in}
                fieldClassName="!mb-0"
              />
              <FieldHint className="sm:col-span-4 !mt-0">
                Measure the part boxed, as it will ship. Buyers see carrier rates
                calculated from this at checkout.
              </FieldHint>
            </div>
          )}
          <TextField
            id="sell-location"
            name="location"
            label="Location"
            optional
            defaultValue={listing?.location ?? prefill?.location ?? ""}
            placeholder="City, state"
            className="max-w-none"
          />
          {shippingMode === "pickup_only" ? (
            // Pickup-only implies collection; the server sets it regardless.
            <Checkbox checked readOnly disabled label="Buyers collect in person (pickup-only listing)" />
          ) : (
            <Checkbox
              name="allows_collection"
              defaultChecked={listing?.allows_collection ?? prefill?.allowsCollection ?? false}
              label="Buyers may collect in person"
            />
          )}
        </FormSection>

        </div>

        {showChecklist && (
          // What the page ends on, beside the form while it is filled in:
          // the page's one black panel. Blockers are said in the panel's
          // ink, advice in its grey, and each line says in words whether it
          // is done; the mark beside it is for the eye.
          <Panel
            as="aside"
            id="publish-checklist"
            aria-labelledby="publish-checklist-h"
            className="grid gap-3 min-[901px]:sticky min-[901px]:top-[148px] [@media(max-height:560px)]:static"
          >
            <Statement as="h2" size="s" id="publish-checklist-h">
              Before <strong>you publish.</strong>
            </Statement>
            <FieldHint className="!mt-0">
              {!canPublish || images.length === 0
                ? "A draft needs a title, category and price — publishing unlocks once the bold items are done."
                : "These are nudges, not blockers — you can still publish or save a draft as-is."}
            </FieldHint>
            <ul className="mt-1 grid gap-3">
              {checklist.map((line) => (
                <li
                  key={line.key}
                  className={cx(
                    "flex items-start gap-3 text-small leading-snug",
                    line.need || line.done ? "text-panel-ink" : "text-panel-tone",
                    line.need && !line.done && "font-semibold",
                  )}
                >
                  <span aria-hidden="true" className="w-4 flex-none text-center">
                    {line.done ? "✓" : "○"}
                  </span>
                  <span>
                    {line.text}
                    {line.fix && (
                      <>
                        {" "}
                        <TextLink href={line.fix.href}>{line.fix.label}</TextLink>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        </div>

        {/* The one commit, floating at the foot of the screen while the form
            is on it: what state the listing is in, and the two things to do
            with it. Beside the panel it keeps to the form's column. */}
        <ActionFooter
          floating
          label={isEdit ? "Save listing" : "Publish listing"}
          aux={
            onReload
              ? "Not saved"
              : isEdit
                ? editSaid(listing?.status)
                : publishBlocked
                  ? "Payouts needed to publish"
                  : "Draft, not public yet"
          }
          auxLine={
            isEdit ? undefined : publishBlocked ? (
              // Said beside the greyed-out button itself, not only in the
              // checklist it points at (R-audit-sell).
              <span id="publish-blocked-note">
                Publish is off until payouts are set up.{" "}
                <TextLink href="/payouts">Set up payouts →</TextLink> Save draft keeps your work.
              </span>
            ) : (
              "Free to list. 10% when it sells. Paid two days after delivery."
            )
          }
          status={
            onReload
              ? { kind: "error", message: LISTING_MOVED }
              : state.error
                ? {
                    kind: "error",
                    message: state.needsOnboarding ? (
                      <>
                        {state.error} <TextLink href="/payouts">Set up payouts →</TextLink>
                      </>
                    ) : (
                      state.error
                    ),
                  }
                : state.ok
                  ? { kind: "ok", message: state.ok }
                  : null
          }
          className={showChecklist ? "min-[901px]:mr-[calc(clamp(300px,31%,380px)+12px)]" : undefined}
        >
          {onReload && (
            <Button type="button" variant="live" onClick={onReload}>
              Reload latest listing
            </Button>
          )}
          {!onReload && (!isEdit || editingDraft) && (
            <Button
              type="submit"
              // A draft being edited saves as it is: only a new listing asks
              // the server to keep it a draft.
              name={isEdit ? undefined : "save_draft"}
              value={isEdit ? undefined : "1"}
              disabled={pending || uploading}
            >
              {pending && draftPending ? "Saving…" : "Save draft"}
            </Button>
          )}
          {!onReload && commitButton}
        </ActionFooter>
      </fieldset>
    </Deck>
  );
}

/** What saving does, said once beside the button, true for the listing's
 *  state: only a live listing changes on the market when it is saved. */
export function editSaid(status: string | undefined): string {
  switch (status) {
    case "active":
      return "Changes show on the market as soon as you save.";
    case "draft":
      return "Saving keeps it a draft. Publishing puts it on the market.";
    case "paused":
      return "It's paused: changes show when it's back on the market.";
    case "archived":
      return "It's withdrawn: changes show if you relist it.";
    default:
      return "Changes are saved to this listing.";
  }
}

/** Second review, finding 3: unsaved work is kept, and not saved over a change. */
const LISTING_MOVED = "This listing changed since you opened it, so it can't be saved from here. Reload it to carry on. Your unsaved changes will be lost.";

const UNCONFIRMED_EDIT: SellState = {
  error: "We couldn’t confirm the save. Checking its status…",
  outcome: "unknown",
};

/** Nothing was applied by this save: an earlier one may have been, and the
 *  listing can't be called changed by someone else until that is known. */
const EARLIER_EDIT_UNCONFIRMED: SellState = {
  error:
    "We can’t yet confirm whether your earlier save went through, so this one wasn’t applied. Your changes are still here — save again in a moment.",
  outcome: "rejected",
};

/** The newer of the version this form was drawn or last adopted with and the
 *  one its last save returned: the next save expects it. A refresh reaches
 *  the first only through refreshedEdit, with the values it describes. */
function latestVersion(rendered: string, saved: string | undefined): string {
  if (!saved) return rendered;
  return Date.parse(saved) >= Date.parse(rendered) ? saved : rendered;
}
