import { AccountRowList, type AccountRowAccount } from "@/components/commerce";
import { Button } from "@/components/ui";

import { LONG_CAR_NAME, MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/AccountRowList", component: AccountRowList } satisfies ExampleMeta;

const SELLERS: AccountRowAccount[] = [
  {
    id: "member-kaito",
    username: MEMBERS.kaito.username,
    display_name: MEMBERS.kaito.name,
    avatar_url: null,
    headline: "Parts off a 2019 Volkswagen Golf R",
  },
  {
    id: "member-marisol",
    username: MEMBERS.marisol.username,
    display_name: MEMBERS.marisol.name,
    avatar_url: null,
    profile_type: "shop",
    headline: "Wheels and tyres, Austin, TX",
  },
  {
    id: "member-tommy",
    username: MEMBERS.tommy.username,
    display_name: MEMBERS.tommy.name,
    avatar_url: null,
    headline: `Parts off a ${LONG_CAR_NAME}`,
  },
];

export const Default: Example = {
  name: "Sellers to follow",
  render: () => (
    <div className="max-w-[460px]">
      <AccountRowList
        accounts={SELLERS}
        action={(account) => (
          <Button variant="ghost" onClick={() => {}} aria-label={`Follow ${account.display_name}`}>
            Follow
          </Button>
        )}
      />
    </div>
  ),
};

export const Plain: Example = {
  name: "No action; one with only a username, one with a meta line",
  render: () => (
    <div className="max-w-[460px]">
      <AccountRowList
        accounts={[
          { id: "member-quiet", username: "rotary_ryo", display_name: null, avatar_url: null },
          { ...SELLERS[0], meta: "Selling since March 2026" },
        ]}
      />
    </div>
  ),
};

export const LongHandle: Example = {
  name: "A long handle ends before the button, on a phone",
  render: () => (
    <div className="max-w-[358px]">
      <AccountRowList
        accounts={[
          { id: "member-long", username: "kumarisgarage1797474296809", display_name: "Kumari Silva", avatar_url: null, profile_type: "shop" },
          { id: "member-long-2", username: "lenatts1797474296809", display_name: "Lena Park", avatar_url: null },
        ]}
        action={(account) => (
          // As Saved draws a seller already followed: a quiet Following, on.
          <Button variant="ghost" onClick={() => {}} aria-pressed aria-label={`Following ${account.display_name}`}>
            Following
          </Button>
        )}
      />
    </div>
  ),
};
