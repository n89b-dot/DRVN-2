import { Button, ProfileHeader } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default {
  title: "Members/ProfileHeader",
  component: ProfileHeader,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "A member with a car's cover, stats and actions",
  render: () => (
    <ProfileHeader
      initials="KN"
      name="Kaito Nakamura"
      handle="@kaito"
      tagline="Selling the parts that came off my Golf R when it went back to stock."
      location="Portland, OR"
      website={{ label: "kaito-nakamura.example.com", href: "https://kaito-nakamura.example.com" }}
      bannerUrl={PHOTO.golfRSide}
      stats={[
        { label: "Followers", value: "214" },
        { label: "Following", value: "38" },
        { label: "Cars", value: "2" },
      ]}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => {}}>Follow</Button>
          <Button variant="ghost" onClick={() => {}}>
            Store
          </Button>
        </div>
      }
    />
  ),
};

export const LongNameNoPhoto: Example = {
  name: "A long name, no avatar, no car photo, and zeros",
  render: () => (
    <ProfileHeader
      initials="AW"
      name="Aleksandra Wiśniewska-Nowakowska"
      handle="@aleksandra_wisniewska_nowakowska"
      location="Grand Rapids, MI"
      stats={[
        { label: "Followers", value: "0" },
        { label: "Following", value: "0" },
        { label: "Car", value: "1" },
      ]}
      action={<Button onClick={() => {}}>Follow</Button>}
    />
  ),
};

export const NameOnly: Example = {
  name: "Only a name and a handle",
  render: () => <ProfileHeader initials="MR" name="Marisol Reyes" handle="@marisol" />,
};
