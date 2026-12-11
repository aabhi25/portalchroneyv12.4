import { useState, useEffect, useRef, Suspense, type ReactNode } from "react";
import { lazyPage, lazyNamed } from "@/lib/lazyPage";
import { PageLoadBoundary } from "@/components/PageLoadBoundary";
import { Switch, Route, useLocation, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { HubFrame, usesHubLayout } from "@/components/hub/HubFrame";
const HomeDashboard = lazyPage(() => import("@/pages/HomeDashboard"));
const AreaSettingsPage = lazyPage(() => import("@/pages/hub/AreaSettingsPage"));
const WhatsAppHub = lazyPage(() => import("@/components/whatsapp/WhatsAppHub"));
import type { HubAreaId } from "@/navigation/hubAreas";
const AdminProducts = lazyPage(() => import("@/pages/AdminProducts"));
const WhatsAppCampaigns = lazyPage(() => import("@/pages/WhatsAppCampaigns"));
const WhatsAppCampaignAutomationForm = lazyPage(() => import("@/pages/WhatsAppCampaignAutomationForm"));
const WhatsAppCampaignAutomationDetail = lazyPage(() => import("@/pages/WhatsAppCampaignAutomationDetail"));
const WhatsAppNewCampaign = lazyPage(() => import("@/pages/WhatsAppNewCampaign"));
const WhatsAppCampaignDetail = lazyPage(() => import("@/pages/WhatsAppCampaignDetail"));
const WhatsAppCampaignConversations = lazyPage(() => import("@/pages/WhatsAppCampaignConversations"));
const WhatsAppFlowSettings = lazyPage(() => import("@/pages/WhatsAppFlowSettings"));
const WhatsAppCampaignResults = lazyPage(() => import("@/pages/WhatsAppCampaignResults"));
const WhatsAppOptOuts = lazyPage(() => import("@/pages/WhatsAppOptOuts"));
const WhatsAppAiWorkbooks = lazyPage(() => import("@/pages/WhatsAppAiWorkbooks"));
const WhatsAppEditCampaign = lazyPage(() => import("@/pages/WhatsAppEditCampaign"));
const WhatsAppTemplates = lazyPage(() => import("@/pages/WhatsAppTemplates"));
const WhatsAppContactGroups = lazyPage(() => import("@/pages/WhatsAppContactGroups"));
import { RequireWhatsappMarketing } from "@/components/RequireWhatsappMarketing";
const WhatsAppContactGroupDetail = lazyPage(() => import("@/pages/WhatsAppContactGroupDetail"));
const AdminFaqs = lazyPage(() => import("@/pages/AdminFaqs"));
const AdminLeads = lazyPage(() => import("@/pages/AdminLeads"));
const QuestionBank = lazyPage(() => import("@/pages/QuestionBank"));
const SupportTickets = lazyPage(() => import("@/pages/support-tickets"));
const TicketDetail = lazyPage(() => import("@/pages/ticket-detail"));
const AutomationAnalytics = lazyPage(() => import("@/pages/automation-analytics"));
const About = lazyPage(() => import("@/pages/About"));
const SettingsHub = lazyPage(() => import("@/pages/SettingsHub"));
import { SETTINGS_PATHS, LEGACY_SETTINGS_REDIRECTS } from "@/pages/settings/settingsPaths";
const TrainChroney = lazyPage(() => import("@/pages/TrainChroney"));
const Insights = lazyPage(() => import("@/pages/Insights"));
const AIInsights = lazyPage(() => import("@/pages/AIInsights"));
const Conversations = lazyPage(() => import("@/pages/Conversations"));
const Calendar = lazyPage(() => import("@/pages/Calendar"));
const SuperAdmin = lazyPage(() => import("@/pages/SuperAdmin"));
const SuperAdminSettings = lazyPage(() => import("@/pages/SuperAdminSettings"));
const SuperAdminCosts = lazyPage(() => import("@/pages/SuperAdminCosts"));
const SuperAdminUsage = lazyPage(() => import("@/pages/SuperAdminUsage"));
const SuperAdminMIS = lazyPage(() => import("@/pages/SuperAdminMIS"));
const SuperAdminDemo = lazyPage(() => import("@/pages/SuperAdminDemo"));
const SuperAdminChatApis = lazyPage(() => import("@/pages/SuperAdminChatApis"));
const SuperAdminAccountGroups = lazyPage(() => import("@/pages/SuperAdminAccountGroups"));
const SuperAdminR2Settings = lazyPage(() => import("@/pages/SuperAdminR2Settings"));
const SuperAdminServerInfo = lazyPage(() => import("@/pages/SuperAdminServerInfo"));
const SuperAdminLiveLogs = lazyPage(() => import("@/pages/SuperAdminLiveLogs"));
const SuperAdminAuditLogs = lazyPage(() => import("@/pages/SuperAdminAuditLogs"));
const SuperAdminToday = lazyPage(() => import("@/pages/SuperAdminToday"));
const SuperAdminGroupPage = lazyPage(() => import("@/pages/SuperAdminGroupPage"));
const SuperAdminAgencies = lazyPage(() => import("@/pages/SuperAdminAgencies"));
const SuperAdminAgencyPage = lazyPage(() => import("@/pages/SuperAdminAgencyPage"));
// Invoices & billing load on first visit (the PDF printing pulls in react-dom/server).
const BillingInvoices = lazyPage(() => import("@/pages/billing/InvoicesListPage"));
const BillingList = lazyPage(() => import("@/pages/billing/BillingListPage"));
const BillingCompany = lazyPage(() => import("@/pages/billing/BillingCompanyPage"));
const BillingRevenue = lazyPage(() => import("@/pages/billing/RevenuePage"));
const InvoiceEditor = lazyPage(() => import("@/pages/billing/InvoiceEditorPage"));
// AI assessment pilot (Education › Assessment, super admins viewing an account) loads on first visit.
const AssessmentsHome = lazyPage(() => import("@/pages/answerChecking/AssessmentsHome"));
const AssessmentEditor = lazyPage(() => import("@/pages/answerChecking/AssessmentEditor"));
const AssessmentPage = lazyPage(() => import("@/pages/answerChecking/AssessmentPage"));
const AssessmentRules = lazyPage(() => import("@/pages/answerChecking/SettingsPage"));
const AssessmentEarlier = lazyPage(() => import("@/pages/answerChecking/EarlierPapersPage"));
const AnswerCheckDetail = lazyPage(() => import("@/pages/answerChecking/CheckDetailPage"));
const AnswerCheckPaper = lazyPage(() => import("@/pages/answerChecking/PaperDetailPage"));
const billingPage = (page: ReactNode) => <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>{page}</Suspense>;

/** Shown for the moment a page's own file is loading (pages load on demand, see lib/lazyPage). */
function PageLoading({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div className={`flex items-center justify-center ${fullScreen ? "h-screen w-screen bg-background" : "py-24"}`}>
      <div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" aria-label="Loading" />
    </div>
  );
}
const AgencyClientsPage = lazyNamed(() => import("@/pages/agency/AgencyPortal"), "AgencyClientsPage");
const AgencyClientPage = lazyNamed(() => import("@/pages/agency/AgencyPortal"), "AgencyClientPage");
const AgencyStatementPage = lazyNamed(() => import("@/pages/agency/AgencyPortal"), "AgencyStatementPage");
const AgencyTeamPage = lazyNamed(() => import("@/pages/agency/AgencyPortal"), "AgencyTeamPage");
const AgencyBrandPage = lazyNamed(() => import("@/pages/agency/AgencyPortal"), "AgencyBrandPage");
const AgencyPackagesPage = lazyNamed(() => import("@/pages/agency/AgencyPortal"), "AgencyPackagesPage");
const AgencyEmailPage = lazyNamed(() => import("@/pages/agency/AgencyPortal"), "AgencyEmailPage");
import { AgencyViewingBanner } from "@/components/agency/AgencyViewingBanner";
import { setBrand, useBrand } from "@/lib/brand";
import type { PublicBrand } from "@shared/agency";
const LiveAvatarPlatformCard = lazyNamed(() => import("@/components/LiveAvatarPlatformCard"), "LiveAvatarPlatformCard");
const GeminiPlatformKeyCard = lazyNamed(() => import("@/components/photoSearch/GeminiKeyEditor"), "GeminiPlatformKeyCard");
import { SuperAdminFrame, isSuperAdminHome } from "@/components/superadmin/SuperAdminFrame";
const PublicDemo = lazyPage(() => import("@/pages/PublicDemo"));
const PublicChat = lazyPage(() => import("@/pages/PublicChat"));
const DesignVote = lazyPage(() => import("@/pages/DesignVote"));
import Login from "@/pages/Login";
import ChangePassword from "@/pages/ChangePassword";
const ResetPassword = lazyPage(() => import("@/pages/ResetPassword"));
const Home = lazyPage(() => import("@/pages/Home"));
const EmbedChat = lazyPage(() => import("@/pages/EmbedChat"));
const GuidanceChat = lazyPage(() => import("@/pages/GuidanceChat"));
const VoiceEmbed = lazyPage(() => import("@/pages/VoiceEmbed"));
const VoiceOrbEmbed = lazyPage(() => import("@/pages/VoiceOrbEmbed"));
const ImportExcel = lazyPage(() => import("@/pages/ImportExcel"));
const Shopify = lazyPage(() => import("@/pages/Shopify"));
const WooCommerce = lazyPage(() => import("@/pages/WooCommerce"));
const DemoOrders = lazyPage(() => import("@/pages/DemoOrders"));
const ScanDocs = lazyPage(() => import("@/pages/ScanDocs"));
const UrlTraining = lazyPage(() => import("@/pages/UrlTraining"));
const ConversationJourneys = lazyPage(() => import("@/pages/ConversationJourneys"));
const GuidanceCampaigns = lazyPage(() => import("@/pages/GuidanceCampaigns"));
const EditGuidanceCampaign = lazyPage(() => import("@/pages/EditGuidanceCampaign"));
const GuidanceCampaignSettings = lazyPage(() => import("@/pages/GuidanceCampaignSettings"));
const EditProactiveGuidanceRule = lazyPage(() => import("@/pages/EditProactiveGuidanceRule"));
const SmartDiscountsHub = lazyPage(() => import("@/pages/SmartDiscountsHub"));
const UrgencyOffersSettings = lazyPage(() => import("@/pages/UrgencyOffersSettings"));
const ExitIntentSettings = lazyPage(() => import("@/pages/ExitIntentSettings"));
const IdleTimeoutSettings = lazyPage(() => import("@/pages/IdleTimeoutSettings"));
const JewelryShowcase = lazyPage(() => import("@/pages/JewelryShowcase"));
const VistaInsights = lazyPage(() => import("@/pages/VistaInsights"));
const DesignStudioRequests = lazyPage(() => import("@/pages/DesignStudioRequests"));
const DesignStudioSetup = lazyPage(() => import("@/pages/DesignStudioSetup"));
const Uploads = lazyPage(() => import("@/pages/Uploads"));
const JewelryImageGenerator = lazyPage(() => import("@/pages/JewelryImageGenerator"));
const GroupAdminDashboard = lazyPage(() => import("@/pages/GroupAdminDashboard"));
const GroupAdminInsightsHub = lazyPage(() => import("@/pages/GroupAdminInsightsHub"));
const RazorpayRizeDemo = lazyPage(() => import("@/pages/RazorpayRizeDemo"));
const WhatsApp = lazyPage(() => import("@/pages/WhatsApp"));
const WhatsAppSectionHub = lazyPage(() => import("@/pages/WhatsAppSectionHub"));
const StoreSheet = lazyPage(() => import("@/pages/StoreSheet"));
const WhatsAppAISetup = lazyPage(() => import("@/pages/WhatsAppAISetup"));
const DocumentTypeEditor = lazyPage(() => import("@/pages/DocumentTypeEditor"));
const WAInsights = lazyPage(() => import("@/pages/WAInsights"));
const InstagramConversations = lazyPage(() => import("@/pages/InstagramConversations"));
const InstagramFlows = lazyPage(() => import("@/pages/InstagramFlows"));
const InstagramInsights = lazyPage(() => import("@/pages/InstagramInsights"));
const InstagramComments = lazyPage(() => import("@/pages/InstagramComments"));
const FacebookConversations = lazyPage(() => import("@/pages/FacebookConversations"));
const FacebookFlows = lazyPage(() => import("@/pages/FacebookFlows"));
const FacebookInsights = lazyPage(() => import("@/pages/FacebookInsights"));
const FacebookComments = lazyPage(() => import("@/pages/FacebookComments"));
const TrainingHome = lazyPage(() => import("@/pages/TrainingHome"));
const MenuBuilder = lazyPage(() => import("@/pages/MenuBuilder"));
const SmartReplies = lazyPage(() => import("@/pages/SmartReplies"));
import TrainingNavTabs from "@/components/TrainingNavTabs";
// AI Calling (C)
import { RequireAiCalling } from "@/components/calling/RequireAiCalling";
import { AiCallingHost } from "@/components/calling/AiCallingHost";
const CallingCalls = lazyPage(() => import("@/pages/calling/CallingCalls"));
const CallingTry = lazyPage(() => import("@/pages/calling/CallingTry"));
const CallingSettings = lazyPage(() => import("@/pages/calling/CallingSettings"));
const CallingDoNotCall = lazyPage(() => import("@/pages/calling/CallingDoNotCall"));
const K12Content = lazyPage(() => import("@/pages/K12Content"));
const K12TopicDetail = lazyPage(() => import("@/pages/K12TopicDetail"));
const K12Guardrails = lazyPage(() => import("@/pages/K12Guardrails"));
const TopScholarAdmin = lazyPage(() => import("@/pages/TopScholarAdmin"));
const TopScholarContent = lazyPage(() => import("@/pages/TopScholarContent"));
const TopScholarWidgetTester = lazyPage(() => import("@/pages/TopScholarWidgetTester"));
const TopScholarAnalytics = lazyPage(() => import("@/pages/TopScholarAnalytics"));
const TopScholarDebug = lazyPage(() => import("@/pages/TopScholarDebug"));
const ContentSync = lazyPage(() => import("@/pages/ContentSync"));
import { isTopScholarSuperAdminView } from "@/lib/accountAccess";
const JobPortalJobs = lazyPage(() => import("@/pages/JobPortalJobs"));
const JobPortalApplicants = lazyPage(() => import("@/pages/JobPortalApplicants"));
import NotFound from "@/pages/not-found";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { UsageLimitBanner } from "@/components/UsageLimitBanner";
import type { MeResponseDto } from "@shared/dto";

/** Areas whose Settings tab is /admin/<area>/settings (see navigation/hubAreas.ts). */
const AREA_SETTINGS_IDS: HubAreaId[] = ["leads", "website", "whatsapp", "instagram", "facebook", "vista"];
const MOVED_WHATSAPP_SETTINGS: Record<string, string> = {
  "/admin/whatsapp/settings/journeys": "/admin/whatsapp-flows",
  "/admin/whatsapp/settings/keyword-replies": "/admin/whatsapp-smart-replies",
  "/admin/whatsapp/settings/journey-settings": SETTINGS_PATHS.whatsappFlowSettings,
  "/admin/whatsapp/settings/stores": "/admin/whatsapp-dealers-stores",
};

function AppContent({ currentUser }: { currentUser: MeResponseDto | null }) {
  const [location, setLocation] = useLocation();
  const [user, setUser] = useState<MeResponseDto | null>(currentUser);
  const isInitialLoad = useRef(true);
  const brand = useBrand();

  useEffect(() => {
    if (isInitialLoad.current) {
      isInitialLoad.current = false;
    }
    if (location && location !== "/" && !location.startsWith("/embed/") && !location.startsWith("/demo/") && !location.startsWith("/public-chat/")) {
      sessionStorage.setItem("lastPath", location);
    }
  }, [location]);

  useEffect(() => {
    if (currentUser) {
      setUser(currentUser);
      const isPasswordExpired = currentUser.tempPasswordExpiry && new Date(currentUser.tempPasswordExpiry) < new Date();
      if (currentUser.mustChangePassword === "true" || isPasswordExpired) {
        setLocation("/change-password");
      }
    }
  }, [currentUser, setLocation]);

  // Apple-style portal look (index.css), for logged-in business views and the super admin side, never on public pages.
  const isPublicPage = /^\/(embed|demo|public-chat|reset-password)(\/|$)/.test(location);
  const portalLook = !!user && (usesHubLayout(user) || isSuperAdminHome(user)) && !isPublicPage && location !== "/change-password";
  useEffect(() => {
    document.documentElement.classList.toggle("portal-apple", portalLook);
  }, [portalLook]);

  const handleLogin = (loggedInUser: MeResponseDto) => {
    setUser(loggedInUser);
  };

  // Public routes (no authentication required)
  if (location.startsWith("/reset-password")) {
    return <ResetPassword />;
  }

  if (location.startsWith("/embed/guidance")) {
    return <GuidanceChat />;
  }

  if (location.startsWith("/embed/voice-orb")) {
    return <VoiceOrbEmbed />;
  }

  if (location.startsWith("/embed/voice")) {
    return <VoiceEmbed />;
  }

  if (location.startsWith("/embed/chat")) {
    return <EmbedChat />;
  }

  if (location.startsWith("/demo/razorpay-rize")) {
    return <RazorpayRizeDemo />;
  }

  if (location.startsWith("/demo/")) {
    return <PublicDemo />;
  }

  if (location.startsWith("/public-chat/")) {
    return <PublicChat />;
  }

  // Design Studio "Share with family": the page family open to vote for a design.
  if (location.startsWith("/design-vote/")) {
    return <DesignVote />;
  }

  // Show login page if not authenticated
  if (!user) {
    return <Login onLogin={handleLogin} />;
  }

  // Show change password page if required
  if (location === "/change-password") {
    return <ChangePassword />;
  }

  // Check if SuperAdmin is impersonating a business account
  const isSuperAdminImpersonating = user?.role === "super_admin" && user?.activeBusinessAccountId;
  const canManageTopScholarContent = isTopScholarSuperAdminView(user);
  const isTopScholarAccount = user?.businessAccount?.isTopscholar === true;

  // Authenticated routes
  return (
    <>
      <AppSidebar user={user} />
      {/* AI Calling (C): test-mode incoming-call popup + in-call card (renders nothing unless enabled) */}
      <AiCallingHost user={user} />
      <SidebarInset>
        {/* Show impersonation banner for SuperAdmins */}
        {(user?.role === "super_admin" || user?.viewingAsBusinessUser) && <ImpersonationBanner />}
        {user?.agency?.viewingClient && <AgencyViewingBanner user={user} />}
        {/* Monthly AI limit: full details for super admins viewing as an account; business users only learn when AI replies are paused. */}
        {(user?.role !== "account_group_admin" && user?.role !== "agency_admin" && (user?.role !== "super_admin" || isSuperAdminImpersonating)) && <UsageLimitBanner showSpend={user?.role === "super_admin"} />}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4 lg:hidden sticky top-0 z-10">
          <SidebarTrigger className="-ml-1" />
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold">{brand.name}</h1>
          </div>
        </header>
        <div className="flex-1 overflow-auto">
          <HubFrame user={user}>
          <SuperAdminFrame user={user}>
          <PageLoadBoundary resetKey={location}>
          <Suspense fallback={<PageLoading />}>
          <Switch>
            <Route path="/admin/content-sync">
              {() => canManageTopScholarContent ? <ContentSync /> : <Redirect to="/" />}
            </Route>
            {user?.role === "super_admin" && !isSuperAdminImpersonating ? (
              <>
                <Route path="/">
                  {(() => {
                    if (isInitialLoad.current) {
                      const lastPath = sessionStorage.getItem("lastPath");
                      if (lastPath && lastPath.startsWith("/super-admin")) {
                        return <Redirect to={lastPath} />;
                      }
                    }
                    return <Redirect to="/super-admin" />;
                  })()}
                </Route>
                <Route path="/super-admin">{() => <SuperAdmin />}</Route>
                <Route path="/super-admin/accounts/:id/:tab?">{({ id, tab }) => <SuperAdmin key={id} accountId={id} tab={tab} />}</Route>
                <Route path="/super-admin/today" component={SuperAdminToday} />
                <Route path="/super-admin/costs" component={SuperAdminCosts} />
                <Route path="/super-admin/usage" component={SuperAdminUsage} />
                <Route path="/super-admin/mis" component={SuperAdminMIS} />
                <Route path="/super-admin/demo">{() => <SuperAdminDemo />}</Route>
                <Route path="/super-admin/ai-providers" component={SuperAdminChatApis} />
                <Route path="/super-admin/ai-providers/avatar">{() => <LiveAvatarPlatformCard />}</Route>
                <Route path="/super-admin/ai-providers/photo-search">{() => <GeminiPlatformKeyCard />}</Route>
                <Route path="/super-admin/account-groups">{() => <SuperAdminAccountGroups />}</Route>
                <Route path="/super-admin/account-groups/:groupId/:tab?">{({ groupId, tab }) => <SuperAdminGroupPage key={groupId} groupId={groupId} tab={tab} />}</Route>
                <Route path="/super-admin/agencies">{() => <SuperAdminAgencies />}</Route>
                <Route path="/super-admin/agencies/:agencyId/:tab?">{({ agencyId, tab }) => <SuperAdminAgencyPage key={agencyId} agencyId={agencyId} tab={tab} />}</Route>
                <Route path="/super-admin/billing">{() => billingPage(<BillingInvoices />)}</Route>
                <Route path="/super-admin/billing/schedule">{() => billingPage(<BillingList />)}</Route>
                <Route path="/super-admin/billing/revenue">{() => billingPage(<BillingRevenue />)}</Route>
                <Route path="/super-admin/billing/company">{() => billingPage(<BillingCompany />)}</Route>
                <Route path="/super-admin/billing/invoices/:invoiceId">{({ invoiceId }) => billingPage(<InvoiceEditor key={invoiceId} invoiceId={invoiceId} />)}</Route>
                {/* AI assessment moved into the business account (Education › Assessment). */}
                <Route path="/super-admin/answer-checking">{() => <Redirect to="/super-admin" replace />}</Route>
                <Route path="/super-admin/answer-checking/*">{() => <Redirect to="/super-admin" replace />}</Route>
                <Route path="/super-admin/settings">{() => <SuperAdminSettings section="account" />}</Route>
                <Route path="/super-admin/backups">{() => <SuperAdminSettings section="backups" />}</Route>
                <Route path="/super-admin/backups/download">{() => <SuperAdminSettings section="download" />}</Route>
                <Route path="/super-admin/backups/storage" component={SuperAdminR2Settings} />
                <Route path="/super-admin/backups/search-index">{() => <SuperAdminSettings section="index" />}</Route>
                <Route path="/super-admin/server-info" component={SuperAdminServerInfo} />
                <Route path="/super-admin/live-logs" component={SuperAdminLiveLogs} />
                {/* Old addresses: Insights and API Keys now live on each account's page. */}
                <Route path="/admin/insights">{() => <Redirect to="/super-admin" replace />}</Route>
                <Route path="/super-admin/insights">{() => <Redirect to="/super-admin" replace />}</Route>
                <Route path="/super-admin/api-keys">{() => <Redirect to="/super-admin" replace />}</Route>
                <Route path="/super-admin/google-photos">{() => <Redirect to="/super-admin" replace />}</Route>
                <Route path="/super-admin/chat-apis">{() => <Redirect to="/super-admin/ai-providers" replace />}</Route>
                <Route path="/super-admin/r2-storage">{() => <Redirect to="/super-admin/backups/storage" replace />}</Route>
                <Route path="/super-admin/audit-logs" component={SuperAdminAuditLogs} />
              </>
            ) : user?.role === "agency_admin" ? (
              <>
                <Route path="/">
                  {(() => {
                    if (isInitialLoad.current) {
                      const lastPath = sessionStorage.getItem("lastPath");
                      if (lastPath && lastPath.startsWith("/agency")) {
                        return <Redirect to={lastPath} />;
                      }
                    }
                    return <Redirect to="/agency" />;
                  })()}
                </Route>
                <Route path="/agency">{() => <AgencyClientsPage />}</Route>
                <Route path="/agency/clients/:id">{({ id }) => <AgencyClientPage key={id} clientId={id} />}</Route>
                <Route path="/agency/statement">{() => <AgencyStatementPage />}</Route>
                <Route path="/agency/team">{() => <AgencyTeamPage />}</Route>
                <Route path="/agency/brand">{() => <AgencyBrandPage />}</Route>
                <Route path="/agency/packages">{() => <AgencyPackagesPage />}</Route>
                <Route path="/agency/email">{() => <AgencyEmailPage />}</Route>
                <Route path={SETTINGS_PATHS.root}>{() => <SettingsHub user={user} />}</Route>
                <Route path={`${SETTINGS_PATHS.root}/*`}>{() => <SettingsHub user={user} />}</Route>
              </>
            ) : user?.role === "account_group_admin" ? (
              <>
                <Route path="/">
                  {(() => {
                    if (isInitialLoad.current) {
                      const lastPath = sessionStorage.getItem("lastPath");
                      if (lastPath && lastPath.startsWith("/group-admin")) {
                        return <Redirect to={lastPath} />;
                      }
                    }
                    return <Redirect to="/group-admin/leads" />;
                  })()}
                </Route>
                <Route path="/group-admin">
                  <Redirect to="/group-admin/leads" />
                </Route>
                <Route path="/group-admin/leads" component={GroupAdminDashboard} />
                <Route path="/group-admin/conversations" component={GroupAdminDashboard} />

                <Route path="/group-admin/insights" component={GroupAdminInsightsHub} />
                <Route path="/group-admin/group-analytics">
                  <Redirect to="/group-admin/insights" />
                </Route>
                <Route path={SETTINGS_PATHS.root}>{() => <SettingsHub user={user} />}</Route>
                <Route path={`${SETTINGS_PATHS.root}/*`}>{() => <SettingsHub user={user} />}</Route>
              </>
            ) : (
              <>
                <Route path="/">
                  {(() => {
                    if (isInitialLoad.current) {
                      const lastPath = sessionStorage.getItem("lastPath");
                      if (lastPath && lastPath.startsWith("/admin")) {
                        return <Redirect to={lastPath} />;
                      }
                      if (user?.businessAccount?.productTier === 'jewelry_showcase') {
                        return <Redirect to={lastPath && lastPath.startsWith("/jewelry") ? lastPath : "/jewelry-showcase"} />;
                      }
                    }
                    if (user?.businessAccount?.productTier === 'jewelry_showcase') {
                      return <Redirect to="/jewelry-showcase" />;
                    }
                    // Standard accounts land on the dashboard; K12 tutors and job portals keep their test chat.
                    return usesHubLayout(user) ? <HomeDashboard user={user} /> : <Home />;
                  })()}
                </Route>
                <Route path="/insights">
                  {() => isTopScholarAccount ? <Redirect to="/admin/topscholar/analytics" /> : <Insights />}
                </Route>
                <Route path="/ai-insights" component={AIInsights} />
                <Route path="/conversations" component={Conversations} />
                <Route path="/train-chroney">{() => <TrainChroney />}</Route>
                <Route path="/admin/k12/content">
                  {() => isTopScholarAccount ? <Redirect to="/admin/topscholar/content" /> : <K12Content />}
                </Route>
                <Route path="/admin/k12/topic/:id">
                  {() => isTopScholarAccount ? <Redirect to="/admin/topscholar/content" /> : <K12TopicDetail />}
                </Route>
                <Route path="/admin/k12/external-api">
                  <Redirect to="/admin/topscholar" />
                </Route>
                <Route path="/admin/k12/guardrails" component={K12Guardrails} />
                <Route path="/admin/topscholar" component={TopScholarAdmin} />
                <Route path="/admin/topscholar/content" component={TopScholarContent} />
                <Route path="/admin/topscholar/tester" component={TopScholarWidgetTester} />
                <Route path="/admin/topscholar/analytics" component={TopScholarAnalytics} />
                <Route path="/admin/topscholar/debug" component={TopScholarDebug} />
                {/* AI assessment: the account's users and super admins, once switched on in Settings › Features. */}
                {user?.businessAccount?.answerCheckingEnabled && (
                  <>
                    <Route path="/admin/assessment">{() => billingPage(<AssessmentsHome />)}</Route>
                    <Route path="/admin/assessment/new">{() => billingPage(<AssessmentEditor />)}</Route>
                    <Route path="/admin/assessment/rules">{() => billingPage(<AssessmentRules />)}</Route>
                    <Route path="/admin/assessment/earlier">{() => billingPage(<AssessmentEarlier />)}</Route>
                    <Route path="/admin/assessment/papers/:paperId">{({ paperId }) => billingPage(<AnswerCheckPaper key={paperId} paperId={paperId} />)}</Route>
                    <Route path="/admin/assessment/checks/:checkId">{({ checkId }) => billingPage(<AnswerCheckDetail key={checkId} checkId={checkId} />)}</Route>
                    <Route path="/admin/assessment/:assessmentId/edit">{({ assessmentId }) => billingPage(<AssessmentEditor key={assessmentId} assessmentId={assessmentId} />)}</Route>
                    <Route path="/admin/assessment/:assessmentId">{({ assessmentId }) => billingPage(<AssessmentPage key={assessmentId} assessmentId={assessmentId} />)}</Route>
                  </>
                )}
                <Route path="/admin/jobs" component={JobPortalJobs} />
                <Route path="/admin/applicants" component={JobPortalApplicants} />
                <Route path="/admin/products" component={AdminProducts} />
                <Route path="/products/import-excel" component={ImportExcel} />
                <Route path="/admin/shopify" component={Shopify} />
                <Route path="/admin/woocommerce" component={WooCommerce} />
                <Route path="/admin/demo-orders" component={DemoOrders} />
                <Route path="/admin/smart-discounts" component={SmartDiscountsHub} />
                <Route path="/admin/smart-discounts/urgency-offers" component={UrgencyOffersSettings} />
                <Route path="/admin/smart-discounts/exit-intent" component={ExitIntentSettings} />
                <Route path="/admin/smart-discounts/idle-timeout" component={IdleTimeoutSettings} />
                <Route path="/jewelry-showcase" component={JewelryShowcase} />
                <Route path="/vista-insights" component={VistaInsights} />
                <Route path="/admin/design-studio" component={DesignStudioRequests} />
                <Route path="/admin/design-studio/setup" component={DesignStudioSetup} />
                <Route path="/admin/uploads" component={Uploads} />
                <Route path="/admin/jewelry-image-generator" component={JewelryImageGenerator} />
                <Route path="/admin/faqs" component={AdminFaqs} />
                <Route path="/admin/leads">{() => <AdminLeads />}</Route>
                <Route path="/question-bank" component={QuestionBank} />
                <Route path="/conversation-journeys" component={ConversationJourneys} />
                <Route path="/guidance-campaigns/:id/settings" component={GuidanceCampaignSettings} />
                <Route path="/guidance-campaigns/:id" component={EditGuidanceCampaign} />
                <Route path="/guidance-campaigns" component={GuidanceCampaigns} />
                <Route path="/proactive-guidance/:id" component={EditProactiveGuidanceRule} />
                <Route path="/tickets/:id" component={TicketDetail} />
                <Route path="/tickets" component={SupportTickets} />
                <Route path="/automation-analytics" component={AutomationAnalytics} />
                <Route path="/admin/calendar" component={Calendar} />
                <Route path="/admin/whatsapp"><Redirect to="/admin/whatsapp/overview" /></Route>
                <Route path="/admin/whatsapp/overview">
                  {() => (
                    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 md:px-8">
                      <WhatsAppHub marketingEnabled={user?.businessAccount?.whatsappEnabled === true && user?.businessAccount?.whatsappMarketingEnabled === true} />
                    </div>
                  )}
                </Route>
                <Route path="/admin/whatsapp-hub/:sectionId" component={WhatsAppSectionHub} />
                <Route path="/admin/whatsapp-conversations">{() => <WhatsApp />}</Route>
                <Route path="/admin/whatsapp-leads">{() => <WhatsApp />}</Route>
                <Route path="/admin/whatsapp-flows">{() => <WhatsApp />}</Route>
                <Route path="/admin/whatsapp-dealers-stores" component={StoreSheet} />
                <Route path={SETTINGS_PATHS.whatsappFlowSettings} component={WhatsAppFlowSettings} />
                <Route path="/admin/whatsapp-ai-setup" component={WhatsAppAISetup} />
                <Route path="/admin/document-type-editor/:id" component={DocumentTypeEditor} />
                <Route path="/admin/document-type-editor" component={DocumentTypeEditor} />
                <Route path="/admin/whatsapp-smart-replies">{() => <SmartReplies channel="whatsapp" />}</Route>
                {/* Campaigns Home was folded into the Campaigns list (getting-started steps show there until the first send). */}
                <Route path="/admin/whatsapp-campaign-home"><Redirect to="/admin/whatsapp-campaigns" /></Route>
                <Route path="/admin/whatsapp-campaign-results">{() => <RequireWhatsappMarketing><WhatsAppCampaignResults /></RequireWhatsappMarketing>}</Route>
                {/* Plain-language aliases; the original URLs below keep working. */}
                <Route path="/admin/whatsapp-campaign-replies"><Redirect to="/admin/whatsapp-campaign-conversations" /></Route>
                <Route path="/admin/whatsapp-audiences"><Redirect to="/admin/whatsapp-contact-groups" /></Route>
                <Route path="/admin/whatsapp-opt-outs">{() => <RequireWhatsappMarketing><WhatsAppOptOuts /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-campaign-conversations">{() => <RequireWhatsappMarketing><WhatsAppCampaignConversations /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-ai-workbooks/:id">{({ id }) => <RequireWhatsappMarketing><WhatsAppAiWorkbooks id={id} /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-ai-workbooks">{() => <RequireWhatsappMarketing><WhatsAppAiWorkbooks /></RequireWhatsappMarketing>}</Route>
                 <Route path="/admin/whatsapp-campaign-automations/new">{() => <RequireWhatsappMarketing><WhatsAppCampaignAutomationForm /></RequireWhatsappMarketing>}</Route>
                 <Route path="/admin/whatsapp-campaign-automations/:id/edit">{({ id }) => <RequireWhatsappMarketing><WhatsAppCampaignAutomationForm id={id} /></RequireWhatsappMarketing>}</Route>
                 <Route path="/admin/whatsapp-campaign-automations/:id">{({ id }) => <RequireWhatsappMarketing><WhatsAppCampaignAutomationDetail id={id} /></RequireWhatsappMarketing>}</Route>
                 {/* Repeating campaigns are a view of the Campaigns list now. */}
                 <Route path="/admin/whatsapp-campaign-automations"><Redirect to="/admin/whatsapp-campaigns?view=repeating" /></Route>
                <Route path="/admin/whatsapp-campaigns/new">{() => <RequireWhatsappMarketing><WhatsAppNewCampaign /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-campaigns/:id/edit">{() => <RequireWhatsappMarketing><WhatsAppEditCampaign /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-campaigns/:id">{() => <RequireWhatsappMarketing><WhatsAppCampaignDetail /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-campaigns">{() => <RequireWhatsappMarketing><WhatsAppCampaigns /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-templates">{() => <RequireWhatsappMarketing><WhatsAppTemplates /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-contact-groups/:id">{() => <RequireWhatsappMarketing><WhatsAppContactGroupDetail /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-contact-groups">{() => <RequireWhatsappMarketing><WhatsAppContactGroups /></RequireWhatsappMarketing>}</Route>
                <Route path="/admin/whatsapp-whitelist">{() => <WhatsApp />}</Route>
                <Route path="/admin/wa-insights" component={WAInsights} />
                <Route path="/admin/training" component={TrainingHome} />
                <Route path="/admin/instagram"><Redirect to="/admin/instagram-conversations" /></Route>
                <Route path="/admin/instagram-conversations" component={InstagramConversations} />
                <Route path="/admin/instagram-flows" component={InstagramFlows} />
                {/* Instagram / Facebook › Leads use the shared Leads list (old addresses forward there). */}
                <Route path="/admin/instagram-leads"><Redirect to="/admin/instagram/leads" /></Route>
                <Route path="/admin/instagram-insights" component={InstagramInsights} />
                <Route path="/admin/instagram-comments" component={InstagramComments} />
                <Route path="/admin/instagram-smart-replies">{() => <SmartReplies channel="instagram" />}</Route>
                <Route path="/admin/facebook"><Redirect to="/admin/facebook-conversations" /></Route>
                <Route path="/admin/facebook-conversations" component={FacebookConversations} />
                <Route path="/admin/facebook-leads"><Redirect to="/admin/facebook/leads" /></Route>
                <Route path="/admin/facebook-flows" component={FacebookFlows} />
                <Route path="/admin/facebook-insights" component={FacebookInsights} />
                <Route path="/admin/facebook-comments" component={FacebookComments} />
                <Route path="/admin/facebook-smart-replies">{() => <SmartReplies channel="facebook" />}</Route>
                {/* AI Calling (C) */}
                <Route path="/admin/calling">{() => <RequireAiCalling><CallingCalls /></RequireAiCalling>}</Route>
                <Route path="/admin/calling/calls/:id">{({ id }) => <RequireAiCalling><CallingCalls callId={id} /></RequireAiCalling>}</Route>
                <Route path="/admin/calling/try">{() => <RequireAiCalling><CallingTry /></RequireAiCalling>}</Route>
                <Route path="/admin/calling/settings">{() => <RequireAiCalling><CallingSettings /></RequireAiCalling>}</Route>
                <Route path="/admin/calling/do-not-call">{() => <RequireAiCalling><CallingDoNotCall /></RequireAiCalling>}</Route>
                <Route path="/admin/about" component={About} />
                <Route path="/admin/scan-docs" component={ScanDocs} />
                <Route path="/admin/url-training" component={UrlTraining} />
                <Route path="/admin/website"><Redirect to="/conversations" /></Route>
                <Route path="/admin/website/leads">{() => <AdminLeads channel="website" />}</Route>
                <Route path="/admin/instagram/leads">{() => <AdminLeads channel="instagram" />}</Route>
                <Route path="/admin/facebook/leads">{() => <AdminLeads channel="facebook" />}</Route>
                <Route path="/admin/website/try" component={Home} />
                <Route path="/admin/menu-builder" component={MenuBuilder} />
                <Route path="/admin/smart-replies">
                  <SmartReplies channel="website" headerContent={<TrainingNavTabs />} />
                </Route>
                {/* WhatsApp settings rows that moved to the Journeys tab. Before the area Settings route, which would claim them. */}
                {Object.entries(MOVED_WHATSAPP_SETTINGS).map(([from, to]) => (
                  <Route key={from} path={from}>{() => <Redirect to={`${to}${window.location.search}`} replace />}</Route>
                ))}
                {/* Each area's own Settings tab (Phone calls keeps its page above). */}
                <Route path="/admin/:area/settings/:key?">
                  {({ area, key }) => AREA_SETTINGS_IDS.includes(area as HubAreaId)
                    ? <AreaSettingsPage areaId={area as HubAreaId} itemKey={key} user={user} />
                    : <NotFound />}
                </Route>
                {/* Old addresses redirect to where those screens live now (query string kept). Before the hub's catch-all. */}
                {Object.entries(LEGACY_SETTINGS_REDIRECTS).map(([from, to]) => (
                  <Route key={from} path={from}>{() => <Redirect to={`${to}${window.location.search}`} replace />}</Route>
                ))}
                {/* Account Settings hub: login, connected apps, AI usage. */}
                <Route path={SETTINGS_PATHS.root}>{() => <SettingsHub user={user} />}</Route>
                <Route path={`${SETTINGS_PATHS.root}/*`}>{() => <SettingsHub user={user} />}</Route>
              </>
            )}
            <Route component={NotFound} />
          </Switch>
          </Suspense>
          </PageLoadBoundary>
          </SuperAdminFrame>
          </HubFrame>
        </div>
      </SidebarInset>
    </>
  );
}

function AppWithProviders() {
  const [location] = useLocation();
  const style = {
    "--sidebar-width": "13rem",
    "--sidebar-width-icon": "4rem",
  } as React.CSSProperties;

  // Skip auth check for public routes
  const isPublicRoute = location.startsWith("/embed/chat") || location.startsWith("/reset-password") || location.startsWith("/public-chat/") || location.startsWith("/demo/") || location.startsWith("/design-vote/");

  // Check authentication status ONCE (skip for public routes)
  const { data: currentUser, isLoading: authLoading } = useQuery<MeResponseDto>({
    queryKey: ["/api/auth/me"],
    retry: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    enabled: !isPublicRoute,
  });

  // The brand to show: an agency's own web address wins; otherwise the login's (agency logins and
  // agency clients see their agency's brand anywhere), else ours.
  const { data: hostBrand } = useQuery<PublicBrand>({ queryKey: ["/api/brand"], enabled: !isPublicRoute, staleTime: Infinity, retry: false });
  useEffect(() => {
    if (isPublicRoute) return;
    setBrand(hostBrand?.isAgency ? hostBrand : currentUser?.brand ?? hostBrand ?? null);
  }, [isPublicRoute, hostBrand, currentUser]);

  // Render public routes immediately without auth check
  if (isPublicRoute) {
    if (location.startsWith("/embed/chat")) {
      return <EmbedChat />;
    }
    if (location.startsWith("/reset-password")) {
      return <ResetPassword />;
    }
    if (location.startsWith("/demo/razorpay-rize")) {
      return <RazorpayRizeDemo />;
    }
    if (location.startsWith("/demo/")) {
      return <PublicDemo />;
    }
    if (location.startsWith("/public-chat/")) {
      return <PublicChat />;
    }
    if (location.startsWith("/design-vote/")) {
      return <DesignVote />;
    }
  }

  // Show centered loading while checking auth
  if (authLoading) {
    return (
      <div className="flex items-center justify-center h-screen w-screen bg-background">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-base text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <SidebarProvider style={style} defaultOpen={true}>
        <AppContent currentUser={currentUser || null} />
        <Toaster />
      </SidebarProvider>
    </TooltipProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PageLoadBoundary>
        <Suspense fallback={<PageLoading fullScreen />}>
          <AppWithProviders />
        </Suspense>
      </PageLoadBoundary>
      <ConfirmDialogHost />
    </QueryClientProvider>
  );
}

export default App;
