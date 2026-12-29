"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { m, type Variants } from "motion/react";

type WifiOff01Props = IconProps<keyof typeof animations>;

const animations = {
  default: {
    dot: {},
    arc1: {},
    arc2: {},
    arc3: {},
    arc4: {},
    arc5: {},
    slash: {},
    group: {
      initial: { x: 0 },
      animate: {
        x: [0, -0.6, 0.6, -0.6, 0.6, 0],
        transition: { duration: 0.6, ease: "easeInOut" },
      },
    },
  } satisfies Record<string, Variants>,
  off: {
    dot: {},
    arc1: {},
    arc2: {},
    arc3: {},
    arc4: {},
    arc5: {},
    slash: {
      initial: { pathLength: 1, opacity: 1 },
      animate: {
        pathLength: [0, 1],
        opacity: [0, 1],
        transition: { duration: 0.6, ease: "easeInOut" },
      },
    },
    group: {},
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: WifiOff01Props) {
  const { controls } = useAnimateIconContext();
  const variants = getVariants(animations);

  return (
    <m.svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      {...props}
    >
      <m.g {...(variants["group"] !== undefined ? { variants: variants["group"] } : {})} initial="initial" {...(controls !== undefined ? { animate: controls } : {})}>
        <m.circle
          cx={12}
          cy={18}
          r={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(variants["dot"] !== undefined ? { variants: variants["dot"] } : {})}
          initial="initial"
          {...(controls !== undefined ? { animate: controls } : {})}
        />
        <m.path
          d="M8.5 14.5C9.62137 13.3944 10.9643 12.887 12.5 13.0212"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(variants["arc1"] !== undefined ? { variants: variants["arc1"] } : {})}
          initial="initial"
          {...(controls !== undefined ? { animate: controls } : {})}
        />
        <m.path
          d="M18.5 11.5C17.0073 10.1794 15.2848 9.27433 13.5 9.00012"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(variants["arc2"] !== undefined ? { variants: variants["arc2"] } : {})}
          initial="initial"
          {...(controls !== undefined ? { animate: controls } : {})}
        />
        <m.path
          d="M5.5 11.4999C6.59299 10.5891 7.778 9.91296 9 9.49989"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(variants["arc3"] !== undefined ? { variants: variants["arc3"] } : {})}
          initial="initial"
          {...(controls !== undefined ? { animate: controls } : {})}
        />
        <m.path
          d="M22 8.49989C18.0717 5.18273 13.7362 3.92879 9.5 4.73808"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(variants["arc4"] !== undefined ? { variants: variants["arc4"] } : {})}
          initial="initial"
          {...(controls !== undefined ? { animate: controls } : {})}
        />
        <m.path
          d="M2 8.5C3.22409 7.46632 4.5 6.5 5.5 6"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(variants["arc5"] !== undefined ? { variants: variants["arc5"] } : {})}
          initial="initial"
          {...(controls !== undefined ? { animate: controls } : {})}
        />
        <m.path
          d="M2 2L22 22"
          strokeLinecap="round"
          {...(variants["slash"] !== undefined ? { variants: variants["slash"] } : {})}
          initial="initial"
          {...(controls !== undefined ? { animate: controls } : {})}
        />
      </m.g>
    </m.svg>
  );
}

function WifiOff01(props: WifiOff01Props) {
  return <IconWrapper icon={IconComponent} {...props} />;
}

export { WifiOff01, type WifiOff01Props };
