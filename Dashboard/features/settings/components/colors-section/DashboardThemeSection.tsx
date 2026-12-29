"use client";

import { CircuitBoard } from "@/components/animate-ui/icons/hugeicons/circuit-board";
import { Coffee02 } from "@/components/animate-ui/icons/hugeicons/coffee-02";
import { ComputerTerminal01 } from "@/components/animate-ui/icons/hugeicons/computer-terminal-01";
import { Home03 } from "@/components/animate-ui/icons/hugeicons/home-03";
import { Info } from "@/components/animate-ui/icons/hugeicons/info";
import { Leaf } from "@/components/animate-ui/icons/hugeicons/leaf";
import { Play } from "@/components/animate-ui/icons/hugeicons/play";
import {
  DASHBOARD_THEME_OPTIONS,
  type DashboardThemeId,
  getPersonaRecommendation,
  PERSONA_PLACE_OPTIONS,
} from "@/components/motion/dashboard-themes";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { createHugeIcon } from "@/components/ui/hugeicon-factory";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { usePreferencesStore } from "@/features/iot";
import { triggerHaptic } from "@/lib/haptics";

const PERSONA_ICONS = {
  home: createHugeIcon(Home03, "House"),
  "gaming-room": createHugeIcon(Play, "Play"),
  "game-net": createHugeIcon(ComputerTerminal01, "Server"),
  workshop: createHugeIcon(CircuitBoard, "Cpu"),
  greenhouse: createHugeIcon(Leaf, "Leaf"),
  office: createHugeIcon(Coffee02, "Coffee"),
  other: createHugeIcon(Info, "Info"),
} satisfies Record<string, HugeIconComponent>;

type PersonaIconId = keyof typeof PERSONA_ICONS;

/** Whether a persona place id has a dedicated icon in this build. */
function isPersonaIconId(placeId: string): placeId is PersonaIconId {
  return placeId in PERSONA_ICONS;
}

/** The icon for a persona place; places added without their own icon fall back to the generic one. */
function readPersonaIcon(placeId: string): HugeIconComponent {
  return isPersonaIconId(placeId) ? PERSONA_ICONS[placeId] : PERSONA_ICONS.other;
}

/** Mini preview of the normal theme: soft rounded panels. */
function NormalThemePreview() {
  return (
    <span
      className="relative block h-12 w-full overflow-hidden rounded-xl border border-border-color bg-card-bg-solid"
      aria-hidden="true"
    >
      <span className="absolute bottom-3 end-3 flex gap-1.5">
        <span className="h-4 w-6 rounded-full border border-border-color bg-accent3-transparent" />
        <span className="h-4 w-6 rounded-full border border-border-color bg-accent4-transparent" />
      </span>
      <span className="absolute top-2.5 start-3 h-2.5 w-14 rounded-full bg-accent3-transparent" />
      <span className="absolute top-2.5 start-3 mt-4 h-2 w-9 rounded-full bg-accent4-transparent" />
    </span>
  );
}

/** Mini preview of the pixel theme: hard corners, checkerboard canvas, hard shadow. */
function PixelThemePreview() {
  return (
    <span
      className="relative block h-12 w-full overflow-hidden border-2 border-accent3"
      style={{
        backgroundColor: "#0d0d1a",
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E%3Crect width='2' height='2' fill='rgba(255,255,255,0.08)'/%3E%3Crect x='2' y='2' width='2' height='2' fill='rgba(255,255,255,0.08)'/%3E%3C/svg%3E\")",
        backgroundSize: "4px 4px",
      }}
      aria-hidden="true"
    >
      <span className="absolute flex bottom-2.5 start-3 flex-col gap-1.5">
        <span className="h-2 w-16 bg-accent3" />
        <span className="h-2 w-10 bg-accent4" />
      </span>
      <span
        className="absolute bottom-2.5 end-3 h-6 w-10 border-2 border-accent3 bg-[#1b1b33]"
        style={{ boxShadow: "2px 2px 0 0 rgba(0, 0, 0, 0.6)" }}
      />
    </span>
  );
}

const THEME_PREVIEW_COMPONENTS: Record<DashboardThemeId, () => React.JSX.Element> = {
  normal: NormalThemePreview,
  pixel: PixelThemePreview,
};

interface ThemeCardProps {
  id: DashboardThemeId;
  title: string;
  description: string;
  tags: readonly string[];
  isRecommended: boolean;
  isDefault?: boolean;
  selected: boolean;
  onClick: () => void;
}

function ThemeCard({
  id,
  title,
  description,
  tags,
  isRecommended,
  isDefault,
  selected,
  onClick,
}: ThemeCardProps) {
  const Preview = THEME_PREVIEW_COMPONENTS[id];

  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`تم ${title}${selected ? "؛ انتخاب‌شده" : ""}${isRecommended ? "؛ پیشنهاد موتور" : ""}`}
      onClick={onClick}
      className={`group flex min-w-0 flex-col items-stretch gap-3 rounded-xl border p-3 text-start transition-[border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
        selected
          ? "border-accent3 bg-accent3-transparent"
          : "border-border-color bg-card-bg-solid hover:bg-card-hover-bg"
      }`}
    >
      <Preview />

      <span className="flex min-w-0 items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-text-primary">{title}</span>
            {isDefault && (
              <span className="rounded-md bg-accent3-transparent px-1.5 py-0.5 text-micro font-medium text-accent3">
                پیش‌فرض
              </span>
            )}
            {isRecommended && (
              <span className="rounded-md bg-accent4-transparent px-1.5 py-0.5 text-micro font-medium text-accent4">
                پیشنهاد موتور
              </span>
            )}
          </span>
          <span className="text-xs leading-5 text-text-secondary">{description}</span>
          {tags.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {tags.map((tag) => (
                <span
                  key={`${id}-${tag}`}
                  className="rounded-md border border-border-color px-1.5 py-0.5 text-micro text-text-muted"
                >
                  {tag}
                </span>
              ))}
            </span>
          )}
        </span>
        {selected && (
          <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-accent3 text-accent3-foreground">
            <Check className="size-3.5" aria-hidden="true" />
          </span>
        )}
      </span>
    </button>
  );
}

export default function DashboardThemeSection() {
  const dashboardTheme = usePreferencesStore((state) => state.dashboardTheme);
  const personaPlace = usePreferencesStore((state) => state.personaPlace);
  const setDashboardTheme = usePreferencesStore((state) => state.setDashboardTheme);
  const setPersonaPlace = usePreferencesStore((state) => state.setPersonaPlace);

  const recommendation = getPersonaRecommendation(personaPlace);
  const differsFromRecommendation = recommendation !== null && dashboardTheme !== recommendation;
  const persona = PERSONA_PLACE_OPTIONS.find((place) => place.id === personaPlace);

  const pickTheme = (id: DashboardThemeId) => {
    if (id === dashboardTheme) return;

    setDashboardTheme(id);
    triggerHaptic("toggleOn");
  };

  const pickPersona = (id: string) => {
    if (id === personaPlace) return;

    setPersonaPlace(id);
    triggerHaptic("toggleOn");
  };

  const resetToRecommendation = () => {
    if (!recommendation) return;

    setDashboardTheme(recommendation);
    triggerHaptic("toggleOn");
  };

  return (
    <section className="space-y-fluid-xs" aria-labelledby="dashboard-theme-heading">
      <div className="space-y-1">
        <h3 className="heading-group" id="dashboard-theme-heading">
          موتور تم داشبورد
        </h3>
        <p className="text-xs leading-5 text-text-muted">
          نوع فضا را انتخاب کن تا موتور تم پیشنهادی را نمایش دهد. بعد از دیدن پیشنهاد، می‌توانی تم را
          خودت تغییر بدهی.
        </p>
      </div>

      {/* 1. موقعیت → ورودی موتور */}
      <fieldset className="space-y-2">
        <legend className="sr-only">نوع فضا</legend>
        <p className="text-xs font-medium text-text-secondary">نوع فضا</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {PERSONA_PLACE_OPTIONS.map((place) => {
            const Icon = readPersonaIcon(place.id);
            const selected = personaPlace === place.id;

            return (
              <button
                key={place.id}
                type="button"
                aria-pressed={selected}
                aria-label={`${place.title}${selected ? "؛ انتخاب‌شده" : ""}`}
                onClick={() => pickPersona(place.id)}
                className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                  selected
                    ? "border-accent3 bg-accent3-transparent text-text-primary"
                    : "border-border-color bg-card-bg-solid text-text-secondary hover:bg-card-hover-bg hover:text-text-primary"
                }`}
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span className="break-words text-xs font-medium leading-4">{place.title}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs leading-5 text-text-muted">
          با انتخاب محل، موتور به‌صورت خودکار تم مناسب همان محیط را اعمال می‌کند.
        </p>
      </fieldset>

      {/* 2. تم داشبورد → خروجی موتور */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-text-secondary">تم داشبورد</p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {DASHBOARD_THEME_OPTIONS.map((theme) => (
            <ThemeCard
              key={theme.id}
              id={theme.id}
              title={theme.title}
              description={theme.description}
              tags={theme.tags}
              {...(theme.isDefault !== undefined ? { isDefault: theme.isDefault } : {})}
              isRecommended={recommendation === theme.id && personaPlace !== ""}
              selected={dashboardTheme === theme.id}
              onClick={() => pickTheme(theme.id)}
            />
          ))}
        </div>
      </div>

      {/* 3. وضعیت موتور */}
      {personaPlace && recommendation && differsFromRecommendation && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5">
          <p className="min-w-0 flex-1 text-xs leading-5 text-text-secondary">
            تم انتخابی‌ات با پیشنهاد موتور بر اساس محل («{persona?.title}») مغایرت دارد.
          </p>
          <button
            type="button"
            onClick={resetToRecommendation}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-xs text-accent3 transition-colors hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            بازگشت به پیشنهاد موتور
          </button>
        </div>
      )}

      {!personaPlace && (
        <p className="text-xs leading-5 text-text-muted">
          برای دریافت پیشنهاد هوشمند، ابتدا محل خود را انتخاب کن؛ موتور بر اساس آن تم مناسب را
          پیشنهاد می‌دهد.
        </p>
      )}
    </section>
  );
}
