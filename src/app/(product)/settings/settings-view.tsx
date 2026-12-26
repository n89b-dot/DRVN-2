import type { ReactNode } from "react";

import { Alert, Button, EmptyState, FieldHint, Foot, PageFrame, PageHead, SplitView, Statement, TextLink } from "@/components/ui";
import { ProfileForm } from "@/features/profile/profile-form";
import { BlockButton } from "@/features/social/block-button";
import { integratedShippingEnabled } from "@/lib/shipping/provider";

import { logout } from "@/app/(auth)/actions";

import { AgentChatPrivacy } from "./agent-chat-privacy";
import { AgentSection } from "./agent-section";
import { AnalyticsConsentForm } from "./analytics-consent-form";
import { DeleteAccount } from "./delete-account";
import { ExportAccount } from "./export-account";
import { NotificationSwitches } from "./notification-switches";
import { OfferFloorForm } from "./offer-floor-form";
import { PasswordSection } from "./password-section";
import { PaymentMethods } from "./payment-methods";
import type { Read, SettingsData } from "./settings-data";
import { SETTING_TITLES, type SettingKey } from "./settings-keys";
import { SettingsList } from "./settings-list";
import { SettingsOldHash, ShowOpenSetting } from "./settings-old-hash";
import { ShippingSection } from "./shipping-section";
import { ShopSection } from "./shop-section";

/** A read that failed: said, with nothing on the pane that could save
 *  blanks over what is stored. */
function Failed({ what }: { what: string }) {
  return (
    <EmptyState title={`We couldn't load your ${what}`}>
      It hasn&apos;t changed. Nothing here can be saved until it loads, so nothing is written over. Reload the page to try again.
    </EmptyState>
  );
}

function loaded<T>(read: Read<T>, what: string, draw: (value: T) => ReactNode): ReactNode {
  return read.ok ? draw(read.value) : <Failed what={what} />;
}

function Pane({ open, data }: { open: SettingKey; data: SettingsData }): ReactNode {
  switch (open) {
    case "account":
      return <PasswordSection currentEmail={data.profile.email} proof={data.proof} />;
    case "profile":
      // The one profile form: "Edit profile" on the Profile page opens the same one.
      return (
        <>
          {data.profile.username ? (
            <p>
              <TextLink tone="quiet" href={`/u/${data.profile.username}`}>
                See your profile as others do →
              </TextLink>
            </p>
          ) : null}
          <ProfileForm place="page" userId={data.profile.id} profile={data.profile} />
        </>
      );
    case "shipping":
      return loaded(data.fulfillment, "shipping address", (f) => (
        <ShippingSection
          integratedShipping={integratedShippingEnabled()}
          initial={
            f
              ? {
                  ship_from_name: f.ship_from_name,
                  company: f.company ?? "",
                  street1: f.street1,
                  street2: f.street2 ?? "",
                  city: f.city,
                  state: f.state ?? "",
                  postal_code: f.postal_code,
                  country: f.country,
                  phone: f.phone ?? "",
                  default_handling_days: f.default_handling_days,
                  verified: Boolean(f.address_verified_at),
                }
              : null
          }
        />
      ));
    case "offers":
      return loaded(data.offerFloor, "lowest offer", (pct) => <OfferFloorForm pct={pct} />);
    case "shop":
      return loaded(data.shop, "selling details", (shop) => <ShopSection shop={shop} />);
    case "agent":
      return data.agent ? <AgentSection initialMode={data.agent.mode} running={data.agent.running} /> : null;
    case "cards":
      return loaded(data.cards, "saved cards", (cards) => <PaymentMethods cards={cards} />);
    case "notifications":
      return loaded(data.notificationPrefs, "notification settings", (prefs) => <NotificationSwitches initial={prefs} />);
    case "analytics":
      return <AnalyticsConsentForm initialEnabled={data.analyticsEnabled} />;
    case "blocked":
      return loaded(data.blocked, "blocked members", (list) =>
        list.length ? (
          // N54: the members this member has blocked, to unblock.
          <ul className="grid gap-2">
            {list.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{b.name}</span>
                <BlockButton memberId={b.id} memberName={b.name} blocked />
              </li>
            ))}
          </ul>
        ) : (
          <FieldHint>You haven&apos;t blocked anyone. Block a member from their profile or a conversation.</FieldHint>
        ),
      );
    case "agent-chat":
      return loaded(data.agentChatMessages, "stored agent chat", (messages) => (messages ? <AgentChatPrivacy messages={messages} /> : null));
    case "data":
      return (
        <div className="grid gap-4">
          <FieldHint className="max-w-[62ch]">
            Request a private package of your account, content, both sides of your conversations and transactions, delivery
            records, and authorized evidence. Large packages resume safely and expire after seven days.
          </FieldHint>
          <ExportAccount />
        </div>
      );
    case "delete":
      return (
        <div className="grid gap-4">
          <p className="max-w-[62ch]">
            Deleting removes your profile, cars, photos and listings. If you have an order still in progress, deletion waits until
            it&apos;s settled. Records of past sales are kept without your name where the law requires it.
          </p>
          <DeleteAccount proof={data.proof} status={data.deletionStatus.ok ? data.deletionStatus.value : null} statusUnknown={!data.deletionStatus.ok} />
        </div>
      );
    case "signout":
      return (
        <form action={logout} className="grid gap-4">
          <p>Signed in as {data.profile.email}.</p>
          <div>
            <Button type="submit" variant="live">
              Sign out
            </Button>
          </div>
        </form>
      );
  }
}

/**
 * Settings (7.2): short groups, each row saying what it is set to now, and
 * the one thing open beside them. On a phone the list is /settings and each
 * thing opens on its own page with "← Settings"; at desktop widths the list
 * stays and Sign-in is open on /settings.
 */
export function SettingsView({
  data,
  open,
  show,
  notice,
}: {
  data: SettingsData;
  open: SettingKey;
  /** `list`: /settings, the list on a phone. `detail`: /settings/{key}. */
  show: "list" | "detail";
  notice?: { done: boolean; title: string; body: string } | null;
}) {
  const title = SETTING_TITLES[open];
  return (
    <PageFrame>
      {show === "list" ? <SettingsOldHash /> : <ShowOpenSetting />}
      {notice && (
        <Alert tone={notice.done ? "ok" : "default"} title={notice.title} role="status" className="mb-6">
          {notice.body}
        </Alert>
      )}
      <SplitView
        show={show}
        idleTop
        paneLabel={title}
        back={{ href: "/settings", label: "Settings" }}
        head={<PageHead task title="Settings." titleAs={show === "detail" ? "p" : "h1"} />}
        inbox={<SettingsList data={data} open={open} />}
      >
        <div className="grid gap-4">
          <Statement as={show === "detail" ? "h1" : "h2"} size="s">
            {title}
          </Statement>
          <Pane open={open} data={data} />
        </div>
      </SplitView>
      <Foot left="DRVN — settings" />
    </PageFrame>
  );
}
