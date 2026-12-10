import { BrandMark } from "@ep133/ui/brand-logo";
import { Button, PlainButton } from "@ep133/ui/button";
import { Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle } from "@ep133/ui/drawer";
import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuTrigger } from "@ep133/ui/menu";
import { TabsList, TabsTab } from "@ep133/ui/tabs";
import { Toggle } from "@ep133/ui/toggle";
import {
  ActivityIcon,
  BookOpenIcon,
  CheckIcon,
  CpuIcon,
  GlobeIcon,
  GraduationCapIcon,
  Grid3x3Icon,
  HelpCircleIcon,
  LayoutGridIcon,
  ListMusicIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  ScrollTextIcon,
  SlidersHorizontalIcon,
  Volume2Icon,
  VolumeXIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { ConnectionMenu } from "@/components/shell/ConnectionMenu";
import { HoverTip } from "@/components/ui/hover-tip";
import { STORAGE_PREFIX } from "@/domain/storage";
import { LOCALE_OPTIONS } from "@/i18n";
import { useGuideStore } from "@/stores/guide-store";
import { useI18n } from "@/stores/i18n-store";
import { useLayoutStore, type ViewId } from "@/stores/layout-store";
import { useLiveAudioStore } from "@/stores/live-audio-store";
import { useStudioStore } from "@/stores/studio-store";

const COLLAPSED_STORAGE_KEY = `${STORAGE_PREFIX}sidebarCollapsed`;

const VIEW_NAV: ReadonlyArray<{ id: ViewId; icon: typeof Grid3x3Icon }> = [
  { id: "beat", icon: Grid3x3Icon },
  { id: "song", icon: ListMusicIcon },
  { id: "sounds", icon: SlidersHorizontalIcon },
  { id: "device", icon: CpuIcon },
  { id: "learn", icon: GraduationCapIcon },
];

function readInitialCollapsed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const saved = window.localStorage.getItem(COLLAPSED_STORAGE_KEY);
    if (saved === "0") return false;
    return true;
  } catch {
    return true;
  }
}

export interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

const GHOST_TOGGLE_CLASS =
  "border-transparent bg-transparent shadow-none text-te-ink-2 hover:bg-paper/75 hover:text-te-ink data-[pressed]:border-te-orange/50 data-[pressed]:bg-te-orange-soft data-[pressed]:text-te-ink data-[pressed]:shadow-none";

function SidebarContent({
  collapsed,
  onToggleCollapse,
  onNavigate,
  isMobile = false,
}: {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  isMobile?: boolean;
}) {
  const { locale, messages, isBeginner, setLocale, toggleMode } = useI18n();
  const guideOpen = useGuideStore((s) => s.open);
  const openGuide = useGuideStore((s) => s.openGuide);
  const usbListening = useLiveAudioStore((s) => s.metrics.listening);
  const toggleUsbListening = useLiveAudioStore((s) => s.toggleListening);
  const browserSound = useStudioStore((s) => s.browserSound);
  const toggleBrowserSound = useStudioStore((s) => s.toggleBrowserSound);
  const logOpen = useStudioStore((s) => s.logOpen);
  const toggleLog = useStudioStore((s) => s.toggleLog);
  const unreadLog = useStudioStore((s) => s.unreadLog);
  const editing = useLayoutStore((s) => s.editing);
  const toggleEditing = useLayoutStore((s) => s.toggleEditing);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-2">
      {/* Brand Header */}
      <div
        className={`flex items-center ${collapsed ? "flex-col gap-1.5" : "justify-between gap-2 px-1"} select-none`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <BrandMark size={26} />
          {collapsed ? null : (
            <div className="min-w-0 leading-tight">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-te-ink">
                K.O. II
              </div>
              <div className="truncate font-mono text-[8.5px] uppercase tracking-[0.11em] text-te-muted">
                koko.133studio
              </div>
            </div>
          )}
        </div>
        {isMobile ? (
          <DrawerClose aria-label={messages.sampleBank.closeAria}>
            <XIcon className="size-3.5" aria-hidden="true" />
          </DrawerClose>
        ) : onToggleCollapse ? (
          <PlainButton
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? messages.sidebar.expand : messages.sidebar.collapse}
            title={collapsed ? messages.sidebar.expand : messages.sidebar.collapse}
            className="rounded-sm border border-transparent p-1 text-te-muted hover:bg-paper/80 hover:text-te-ink cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpenIcon className="size-3.5" aria-hidden="true" />
            ) : (
              <PanelLeftCloseIcon className="size-3.5" aria-hidden="true" />
            )}
          </PlainButton>
        ) : null}
      </div>

      {/* Workspace Navigation */}
      <section className="space-y-1 border-t border-te-ink/12 pt-2.5">
        {collapsed ? null : (
          <div className="px-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-te-muted">
            {messages.sidebar.workspace}
          </div>
        )}
        <TabsList
          variant="pill"
          aria-label={messages.nav.workspaceViews}
          className="flex flex-col items-stretch gap-1 border-0 bg-transparent p-0"
        >
          {VIEW_NAV.map(({ id, icon: Icon }) => (
            <TabsTab
              key={id}
              value={id}
              title={messages.nav[id]}
              onClick={() => onNavigate?.()}
              className={
                collapsed
                  ? "w-full justify-center px-1.5 py-2"
                  : "w-full justify-start px-2.5 py-1.5 text-[11.5px]"
              }
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className={collapsed ? "sr-only" : "truncate"}>{messages.nav[id]}</span>
            </TabsTab>
          ))}
        </TabsList>
      </section>

      {/* Device & Audio */}
      <section className="space-y-1 border-t border-te-ink/12 pt-2.5">
        {collapsed ? null : (
          <div className="px-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-te-muted">
            {messages.sidebar.audioDevice}
          </div>
        )}
        <div className="flex flex-col gap-1">
          <ConnectionMenu compact={collapsed} />

          <HoverTip id="browserSound" align="start">
            <Toggle
              pressed={browserSound}
              onPressedChange={(pressed) => toggleBrowserSound(pressed)}
              aria-label={messages.topbar.browserSoundAria}
              className={`${GHOST_TOGGLE_CLASS} ${collapsed ? "w-full justify-center px-1.5" : "w-full justify-start px-2"}`}
            >
              {browserSound ? (
                <Volume2Icon className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <VolumeXIcon className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className={collapsed ? "sr-only" : "truncate"}>{messages.topbar.browserSound}</span>
            </Toggle>
          </HoverTip>

          <HoverTip id="usbAudio" align="start">
            <Toggle
              pressed={usbListening}
              onPressedChange={() => void toggleUsbListening()}
              aria-label={messages.liveStrip.listen}
              className={`${GHOST_TOGGLE_CLASS} ${collapsed ? "w-full justify-center px-1.5" : "w-full justify-start px-2"}`}
            >
              <ActivityIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? "sr-only" : "truncate"}>USB</span>
            </Toggle>
          </HoverTip>
        </div>
      </section>

      {/* Bottom Studio Tools */}
      <section className="mt-auto space-y-1 border-t border-te-ink/12 pt-2.5">
        {collapsed ? null : (
          <div className="px-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-te-muted">
            {messages.sidebar.tools}
          </div>
        )}
        <div className="flex flex-col gap-1">
          <HoverTip id="log" align="start">
            <Button
              size="sm"
              variant={logOpen ? "primary" : "ghost"}
              onClick={() => {
                toggleLog();
                onNavigate?.();
              }}
              aria-label={messages.topbar.logAria}
              className={collapsed ? "relative w-full justify-center px-1.5" : "w-full justify-between px-2"}
            >
              <span className="flex items-center gap-1.5">
                <ScrollTextIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className={collapsed ? "sr-only" : ""}>{messages.topbar.log}</span>
              </span>
              {unreadLog > 0 ? (
                <span
                  className={
                    collapsed
                      ? "absolute top-1 right-1 inline-flex size-2 rounded-full bg-te-orange"
                      : "inline-flex min-w-4 items-center justify-center rounded-full bg-te-ink px-1 font-num text-[10px] font-bold text-paper"
                  }
                >
                  {collapsed ? null : unreadLog}
                </span>
              ) : null}
            </Button>
          </HoverTip>

          <HoverTip id="layout" align="start">
            <Toggle
              pressed={editing}
              onPressedChange={() => toggleEditing()}
              aria-label={messages.topbar.layoutAria}
              className={`${GHOST_TOGGLE_CLASS} ${collapsed ? "w-full justify-center px-1.5" : "w-full justify-start px-2"}`}
            >
              <LayoutGridIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? "sr-only" : "truncate"}>{messages.topbar.layout}</span>
            </Toggle>
          </HoverTip>

          <HoverTip id="modeToggle" align="start">
            <Toggle
              pressed={isBeginner}
              onPressedChange={() => toggleMode()}
              aria-label={messages.topbar.modeAria}
              className={`${GHOST_TOGGLE_CLASS} ${collapsed ? "w-full justify-center px-1.5" : "w-full justify-start px-2"}`}
            >
              <BookOpenIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? "sr-only" : "truncate"}>
                {isBeginner ? messages.topbar.beginnerMode : messages.topbar.proMode}
              </span>
            </Toggle>
          </HoverTip>

          <div className={`flex ${collapsed ? "flex-col" : "items-center"} gap-1`}>
            <Menu>
              <MenuTrigger
                aria-label={messages.topbar.languageAria}
                className={`border-transparent bg-transparent shadow-none hover:bg-paper/75 ${
                  collapsed ? "w-full justify-center px-1.5" : "flex-1 justify-start px-2"
                }`}
              >
                <GlobeIcon className="size-3.5 shrink-0 text-te-muted" aria-hidden="true" />
                {collapsed ? null : (
                  <span className="font-mono text-[11px] font-semibold">{messages.meta.shortLabel}</span>
                )}
              </MenuTrigger>
              <MenuContent align="start">
                <MenuGroup>
                  <MenuGroupLabel>{messages.topbar.languageGroup}</MenuGroupLabel>
                  {LOCALE_OPTIONS.map((opt) => (
                    <MenuItem key={opt.id} onSelect={() => setLocale(opt.id)}>
                      <span>{opt.label}</span>
                      {locale === opt.id ? (
                        <CheckIcon className="size-3.5 text-te-orange" aria-hidden="true" />
                      ) : null}
                    </MenuItem>
                  ))}
                </MenuGroup>
              </MenuContent>
            </Menu>

            <HoverTip id="guide" align="start">
              <Button
                size="sm"
                variant={guideOpen ? "primary" : "ghost"}
                onClick={() => {
                  openGuide();
                  onNavigate?.();
                }}
                aria-label={messages.topbar.guideAria}
                className={collapsed ? "w-full justify-center px-1.5" : "px-2"}
              >
                <HelpCircleIcon className="size-3.5" aria-hidden="true" />
              </Button>
            </HoverTip>
          </div>
        </div>
      </section>
    </div>
  );
}

export function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const { messages } = useI18n();
  const [collapsed, setCollapsed] = useState(readInitialCollapsed);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(COLLAPSED_STORAGE_KEY, next ? "1" : "0");
        } catch {
          // Ignore storage restrictions.
        }
      }
      return next;
    });
  };

  return (
    <>
      <aside
        data-slot="studio-sidebar"
        className={`hidden md:flex shrink-0 flex-col border-r border-line bg-te-plate transition-[width] duration-150 ${
          collapsed ? "w-14" : "w-48"
        }`}
      >
        <SidebarContent collapsed={collapsed} onToggleCollapse={toggleCollapsed} />
      </aside>

      {mobileOpen ? (
        <Drawer
          open={mobileOpen}
          onOpenChange={(next) => {
            if (!next) onMobileClose?.();
          }}
          side="left"
        >
          <DrawerBackdrop />
          <DrawerContent aria-label={messages.nav.workspaceViews} className="w-[230px] max-w-[85vw]">
            <DrawerTitle className="sr-only">{messages.nav.workspaceViews}</DrawerTitle>
            <SidebarContent collapsed={false} onNavigate={onMobileClose} isMobile />
          </DrawerContent>
        </Drawer>
      ) : null}
    </>
  );
}
