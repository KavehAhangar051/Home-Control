"use client";

import { useState } from "react";
import { AutoHeight, Effect, Effects } from "@/components/animate-ui/primitives/effects";
import WelcomeStageshow, { type WelcomeStageScene } from "@/components/stageshow/WelcomeStageshow";
import { Button } from "@/components/ui/button";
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
  const current = OVERVIEW_SCENES.find((item) => item.id === activeScene) ?? OVERVIEW_SCENES[0];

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
                  نمای کلی سامانه
                </h2>
                <p className="text-sm leading-6 text-text-secondary">
                  هر بخش را انتخاب کن تا شیوه کار داشبورد را در پیش‌نمایش زنده ببینی.
                </p>
              </div>

              <div
                key="welcome-grid"
                className="grid min-w-0 grid-cols-1 items-start gap-4 @lg/card:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] sm:gap-5"
              >
                <div className="flex min-w-0 flex-col gap-3">
                  <fieldset className="m-0 flex min-w-0 gap-2 overflow-x-auto border-0 p-0 pb-1 @lg/card:flex-col @lg/card:overflow-visible @lg/card:pb-0">
                    <legend className="sr-only">بخش‌های نمای کلی</legend>
                    {OVERVIEW_SCENES.map((item) => {
                      const isActive = item.id === activeScene;

                      return (
                        <Button
                          key={item.id}
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-pressed={isActive}
                          onClick={() => setActiveScene(item.id)}
                          className="min-h-11 shrink-0 justify-start gap-2.5 px-3.5 text-sm aria-pressed:border-accent3 aria-pressed:bg-accent3/10 aria-pressed:text-text-primary @lg/card:w-full"
                        >
                          <item.Icon
                            className="size-4 shrink-0"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                          {item.label}
                        </Button>
                      );
                    })}
                  </fieldset>

                  <AutoHeight deps={[current.id]}>
                    <div className="rounded-xl border border-border-color/80 bg-secondary/25 p-3.5 text-sm leading-7 text-text-secondary">
                      <p>{current.description}</p>
                    </div>
                  </AutoHeight>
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
