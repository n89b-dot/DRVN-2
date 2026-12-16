import { ConversationHead } from "@/components/commerce";
import { Icon, Menu, TextLink } from "@/components/ui";

import { MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/ConversationHead", component: ConversationHead } satisfies ExampleMeta;

export const Default: Example = {
  name: "The person, their handle and the deals with you, and their profile on the right",
  render: () => (
    <div className="max-w-[640px]">
      <ConversationHead
        name={MEMBERS.kaito.name}
        avatar={MEMBERS.kaito.avatar_url}
        sub="@kaito · 3 deals with you · 1 open"
        end={<TextLink href="#kaito">Profile</TextLink>}
      />
    </div>
  ),
};

export const More: Example = {
  name: "One More on the right: Profile, Report and Block",
  render: () => (
    <div className="max-w-[640px]">
      <ConversationHead
        name={MEMBERS.marisol.name}
        avatar={MEMBERS.marisol.avatar_url}
        sub="@marisol · 1 deal with you"
        end={
          <Menu
            label={`More about ${MEMBERS.marisol.name}`}
            opener={<Icon name="more" />}
            round
            form="actions"
            items={[
              { key: "profile", label: "Profile", href: "#marisol" },
              { key: "report", label: "Report", onSelect: () => {} },
              { key: "block", label: "Block", onSelect: () => {} },
            ]}
          />
        }
      />
    </div>
  ),
};

export const LongName: Example = {
  name: "A long name, a name only, on a phone",
  render: () => (
    <div className="max-w-[360px]">
      <ConversationHead level="h2" name="Alessandra Montgomery-Fitzwilliam of the Northern Track Day Club" />
    </div>
  ),
};
