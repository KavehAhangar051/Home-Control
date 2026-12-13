"use client";

import { useState } from "react";
// Source: https://microinteractions.dev/worm-dots/
import { WormDots } from "@/components/microinteractions/worm-dots";
import { ChromaticTextReveal } from "@/components/motion/chromatic-text-reveal";
import DashboardBlueprintStageshow from "@/components/stageshow/DashboardBlueprintStageshow";
import WelcomeStageshow, { type WelcomeStageScene } from "@/components/stageshow/WelcomeStageshow";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Lightbulb, Network, Workflow } from "@/components/ui/hugeicons-groups/welcome";

const OVERVIEW_SCENES = [
  {
    id: "lighting" as const,
    label: "کنترل روشنایی",
    description:
      "وضعیت هر قطعه را لحظه‌ای ببین، چراغ‌ها را روشن و خاموش کن و شدت نور دیمر را دقیق تنظیم کن.",
    Icon: Lightbulb,
  },
  {
    id: "modules" as const,
    label: "اتصال ESP32",
    description:
      "قطعات متصل به برد ESP32 را در یک فضای کاری واحد مدیریت کن و تأیید اجرای هر فرمان را دریافت کن.",
    Icon: Network,
  },
  {
    id: "automation" as const,
    label: "اتوماسیون هوشمند",
    description:
      "برای کارهای تکراری زمان‌بندی، شرط آب‌وهوا یا قانون بساز تا تجهیزات خانه خودکار عمل کنند.",
    Icon: Workflow,
  },
] as const satisfies readonly {
  readonly id: WelcomeStageScene;
  readonly label: string;
  readonly description: string;
  readonly Icon: typeof Lightbulb;
}[];

export default function WelcomePortal() {
  const [activeScene, setActiveScene] = useState<WelcomeStageScene>("lighting");

  return (
    <section className="@container mx-auto w-full max-w-5xl text-start" dir="rtl">
      <div className="bezel-shell">
        <Card className="bezel-core overflow-hidden ![--card-spacing:var(--space-fluid-md)]">
          <CardContent className="space-y-fluid-md">
            <div className="space-y-fluid-unit">
              <h2 className="heading-hero">
                <ChromaticTextReveal
                  prefix="کنترل هوشمند"
                  words={["روشنایی.", "تجهیزات.", "اتوماسیون."]}
                  startOnView={false}
                  pauseDuration={2.4}
                />
              </h2>
              <p className="text-sm leading-6 text-text-secondary">
                کارت‌ها را ورق بزن یا روی نشانگرها بکش تا پیش‌نمایش هر بخش را زنده ببینی.
              </p>
            </div>

            <div className="grid min-w-0 grid-cols-1 items-center gap-fluid-md @lg/card:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
              <div className="min-w-0">
                <WormDots
                  aria-label="بخش‌های نمای کلی سامانه"
                  onSlideChange={(index) => {
                    const next = OVERVIEW_SCENES[index];

                    if (next) setActiveScene(next.id);
                  }}
                  slideClassName="p-fluid-sm text-start"
                  slides={OVERVIEW_SCENES.map((item) => (
                    <div key={item.id} dir="rtl" className="flex flex-col gap-fluid-xs text-start">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-accent3/25 bg-accent3/10 text-accent3">
                          <item.Icon className="size-4.5" strokeWidth={2} aria-hidden="true" />
                        </span>
                        <h3 className="heading-item">{item.label}</h3>
                      </div>
                      <p className="text-sm leading-7 text-text-secondary">{item.description}</p>
                    </div>
                  ))}
                />
              </div>

              <WelcomeStageshow activeScene={activeScene} />
            </div>

            <div className="space-y-2 border-t border-border-color pt-fluid-md">
              <h3 className="heading-item">نقشهٔ فنی داشبورد</h3>
              <p className="text-sm leading-6 text-text-secondary">
                ساختار داشبورد را در چهار گام ببین و دلیل هر بخش را بررسی کن.
              </p>
              <DashboardBlueprintStageshow />
            </div>
          </CardContent>

          <CardFooter className="text-sm leading-6 text-text-secondary">
            <p>
              <span className="font-semibold text-text-primary">برای شروع:</span> از بخش «قطعات» در
              ناوبری، اولین قطعه خانه را اضافه کن.
            </p>
          </CardFooter>
        </Card>
      </div>
    </section>
  );
}
