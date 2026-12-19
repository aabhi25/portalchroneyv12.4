import type { MeResponseDto } from "@shared/dto";
import Settings from "@/pages/Settings";
import WidgetSettings, { type WidgetSettingsTab } from "@/pages/WidgetSettings";
import OtpSettings from "@/pages/OtpSettings";
import CategorySettings from "@/pages/CategorySettings";
import WhatsApp from "@/pages/WhatsApp";
import WhatsAppAISetup from "@/pages/WhatsAppAISetup";
import InstagramSettings from "@/pages/InstagramSettings";
import InstagramLeads from "@/pages/InstagramLeads";
import InstagramCommentSettings from "@/pages/InstagramCommentSettings";
import FacebookSettings from "@/pages/FacebookSettings";
import FacebookCommentSettings from "@/pages/FacebookCommentSettings";
import VisualSearchSettings from "@/pages/VisualSearchSettings";
import DataRetentionSettings from "@/pages/settings/DataRetentionSettings";
import { VideoCallSettingsPage } from "@/components/VideoCallSettingsCard";
import type { HubAreaId } from "@/navigation/hubAreas";

const widget = (tab: WidgetSettingsTab) => () => <WidgetSettings initialTab={tab} />;

/**
 * The screen each in-area settings item shows (items with an `href` in hubAreas.ts open their
 * own page instead). These are the same screens the old Settings hub embedded.
 */
const SCREENS: Partial<Record<`${HubAreaId}/${string}`, (user: MeResponseDto | null) => JSX.Element>> = {
  "leads/export": () => <Settings section="lead-privacy" embedded />,
  "leads/auto-delete": (user) => <DataRetentionSettings user={user} />,

  "website/appearance": widget("appearance"),
  "website/avatar": widget("avatar"),
  "website/voice": widget("voice"),
  "website/video-call": () => <VideoCallSettingsPage />,
  "website/behaviour": widget("behavior"),
  "website/starters": widget("starters"),
  "website/shopping": widget("shopping"),
  "website/popups": widget("popups"),
  "website/install": widget("embed"),
  "website/verification": () => <OtpSettings embedded />,
  "website/categories": () => <CategorySettings embedded />,

  "whatsapp/connection": () => <WhatsApp embeddedPage="config" />,
  "whatsapp/ai-replies": () => <WhatsAppAISetup />,
  "whatsapp/lead-capture": () => <WhatsApp embeddedPage="lead-capture-settings" />,

  "instagram/connection": () => <InstagramSettings embedded />,
  "instagram/comments": () => <InstagramCommentSettings embedded />,
  "instagram/lead-capture": () => <InstagramLeads embeddedPage="lead-capture-settings" />,

  "facebook/connection": () => <FacebookSettings embedded />,
  "facebook/comments": () => <FacebookCommentSettings embedded />,

  "vista/look": () => <Settings section="vista-look" embedded />,
  "vista/visual-search": () => <VisualSearchSettings embedded />,
};

/** Settings that were renamed or merged: their old addresses open the new one. */
const MOVED: Partial<Record<`${HubAreaId}/${string}`, string>> = {
  "website/nudges": "popups",
  "website/message-nudges": "popups",
  // In Training › Instructions › Lead Training (a full address leaves the area).
  "website/lead-capture": "/train-chroney?tab=lead-training",
};

export function movedSettingKey(area: HubAreaId, key: string): string | undefined {
  return MOVED[`${area}/${key}`];
}

export function hubSettingsScreen(area: HubAreaId, key: string): ((user: MeResponseDto | null) => JSX.Element) | undefined {
  return SCREENS[`${area}/${key}`];
}
