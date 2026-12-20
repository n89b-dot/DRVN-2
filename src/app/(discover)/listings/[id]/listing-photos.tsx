import { Alert, ButtonLink, EmptyState, Gallery, partPhotoName, type GalleryPhoto } from "@/components/ui";

/**
 * The part's photos. Photos that didn't load are said, with Try again,
 * never drawn as a part with no photographs (round 9, finding 20).
 */
export function ListingPhotos({
  unread,
  images,
  title,
  again,
  partId,
}: {
  unread: boolean;
  images: GalleryPhoto[];
  title: string;
  /** The part's own address, for Try again. */
  again: string;
  /** The part: its card's photo grows into the first photo here. */
  partId: string;
}) {
  if (unread) {
    return (
      <Alert
        role="alert"
        title="This part's photos didn't load"
        after={
          <ButtonLink variant="live" href={again}>
            Try again
          </ButtonLink>
        }
      >
        This page couldn&apos;t read them just now.
      </Alert>
    );
  }
  if (images.length > 0) return <Gallery images={images} label={title} share={partPhotoName(partId)} />;
  return (
    <EmptyState icon="image" title="No photos yet" hero>
      The seller hasn&apos;t photographed this part yet. Ask them below.
    </EmptyState>
  );
}
