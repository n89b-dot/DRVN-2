import { Button, ProfileHeader } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default {
  title: "Members/ProfileHeader",
  component: ProfileHeader,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "A member, as a visitor sees them: Follow, Share and the hint",
  render: () => (
    <ProfileHeader
      name="Kaito Nakamura"
      handle="@kaitosgarage"
      details={["Yokohama, JP", "Member since 2026"]}
      tagline="SR20 lifer. If it doesn't rev to 8k I'm not interested."
      links={[{ label: "kaito-nakamura.example.com", href: "https://kaito-nakamura.example.com" }]}
      carPhotoUrl={PHOTO.golfRSide}
      action={
        <>
          <Button variant="live" onClick={() => {}}>
            Follow
          </Button>
          <Button variant="ghost" onClick={() => {}}>
            Share
          </Button>
        </>
      }
      hint="Follow Kaito and their new parts show up on your Home."
      facts={[
        { n: "★ 4.9", label: "from 12 reviews" },
        { n: 2, label: "sold" },
        { n: 214, label: "followers" },
        { n: 38, label: "following" },
        { n: 2, label: "cars" },
      ]}
    />
  ),
};

export const Owner: Example = {
  name: "Your own profile: Edit profile, Share and View public, and a bio",
  render: () => (
    <ProfileHeader
      name="Marisol Vega"
      handle="@apexmarisol"
      details={["Austin, TX"]}
      tagline="Tenths at COTA. The M3 eats consumables so I don't have to."
      bio="Track days most months. I sell what comes off the cars when it's replaced, with the miles it did."
      carPhotoUrl={PHOTO.golfRSide}
      action={
        <>
          <Button variant="ghost" onClick={() => {}}>
            Edit profile
          </Button>
          <Button variant="ghost" onClick={() => {}}>
            Share
          </Button>
          <Button variant="ghost" onClick={() => {}}>
            View public
          </Button>
        </>
      }
      facts={[
        { n: 1, label: "sold" },
        { n: 0, label: "followers" },
        { n: 2, label: "following" },
      ]}
    />
  ),
};

export const LongNameNoPhoto: Example = {
  name: "A long name, no avatar, no car photo, and zeros left out",
  render: () => (
    <ProfileHeader
      name="Aleksandra Wiśniewska-Nowakowska"
      handle="@aleksandra_wisniewska_nowakowska"
      details={["Grand Rapids, MI"]}
      action={
        <Button variant="live" onClick={() => {}}>
          Follow
        </Button>
      }
      facts={[
        { n: 0, label: "followers" },
        { n: 0, label: "following" },
        { n: 1, label: "car" },
      ]}
    />
  ),
};

export const NameOnly: Example = {
  name: "Only a name and a handle",
  render: () => <ProfileHeader name="Marisol Reyes" handle="@marisol" />,
};
