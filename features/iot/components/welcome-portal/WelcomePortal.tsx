"use client";

import { useState } from "react";
import { Effect, Effects } from "@/components/animate-ui/primitives/effects";
// Source: https://microinteractions.dev/worm-dots/
import { WormDots } from "@/components/microinteractions";
import { ChromaticTextReveal } from "@/components/motion/chromatic-text-reveal";
import { TextReveal } from "@/components/motion/text-reveal";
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
    <section
      className="@container mx-auto w-full max-w-5xl px-3 py-5 text-right sm:px-5 sm:py-8"
      dir="rtl"
    >
      <div className="bezel-shell">
        <Card className="bezel-core overflow-hidden">
          <CardContent className="space-y-5 px-5 pb-6 sm:px-8 sm:pb-8">
            <Effects
              fade
              slide={{ direction: "up", offset: 12 }}
              blur={{ initialBlur: 5 }}
              holdDelay={80}
            >
              <div key="welcome-header" className="space-y-1">
                <h2 className="text-fluid-lg font-bold tracking-tight text-balance text-text-primary">
                  <ChromaticTextReveal
                    prefix="کنترل هوشمند"
                    words={["روشنایی.", "تجهیزات.", "اتوماسیون."]}
                    startOnView={false}
                    pauseDuration={1.6}
                  />
                </h2>
                <TextReveal
                  as="p"
                  text="کارت‌ها را ورق بزن یا روی نشانگرها بکش تا پیش‌نمایش هر بخش را زنده ببینی."
                  delay={0.12}
                  stagger={0.03}
                  blur={4}
                  yOffset="20%"
                  className="text-sm leading-6 text-text-secondary"
                />
              </div>

              <div
                key="welcome-grid"
                className="grid min-w-0 grid-cols-1 items-center gap-4 @lg/card:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] sm:gap-5"
              >
                <div className="min-w-0">
                  <WormDots
                    aria-label="بخش‌های نمای کلی سامانه"
                    onSlideChange={(index) => {
                      const next = OVERVIEW_SCENES[index];

                      if (next) setActiveScene(next.id);
                    }}
                    slideClassName="p-4 sm:p-5 text-right"
                    slides={OVERVIEW_SCENES.map((item) => (
                      <div key={item.id} dir="rtl" className="flex flex-col gap-3 text-right">
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-accent3/25 bg-accent3/10 text-accent3">
                            <item.Icon className="size-4.5" strokeWidth={2} aria-hidden="true" />
                          </span>
                          <h3 className="text-sm font-bold text-text-primary">{item.label}</h3>
                        </div>
                        <p className="text-sm leading-7 text-text-secondary">{item.description}</p>
                      </div>
                    ))}
                  />
                </div>

                <WelcomeStageshow activeScene={activeScene} />
              </div>
            </Effects>
          </CardContent>

          <Effect
            fade
            slide={{ direction: "up", offset: 12 }}
            blur={{ initialBlur: 5 }}
            delay={160}
          >
            <CardFooter className="text-sm leading-6 text-text-secondary">
              <p>
                <span className="font-semibold text-text-primary">برای شروع:</span> از بخش «قطعات»
                در ناوبری، اولین قطعه خانه را اضافه کن.
              </p>
            </CardFooter>
          </Effect>
        </Card>
      </div>
    </section>
  );
}
