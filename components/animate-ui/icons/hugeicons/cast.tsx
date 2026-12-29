"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { m, type Variants } from "motion/react";

type CastProps = IconProps<keyof typeof animations>;

const animations = {
  default: {
    path1: {
      initial: { opacity: 1, scale: 1 },
      animate: {
        opacity: [1, 0.25, 1],
        scale: [1, 0.85, 1],
        transition: {
          duration: 0.5,
          ease: "easeInOut",
          delay: 0,
        },
      },
    },
    path2: {
      initial: { opacity: 1, scale: 1 },
      animate: {
        opacity: [1, 0.25, 1],
        scale: [1, 0.85, 1],
        transition: {
          duration: 0.5,
          ease: "easeInOut",
          delay: 0.15,
        },
      },
    },
    path3: {
      initial: { opacity: 1, scale: 1 },
      animate: {
        opacity: [1, 0.25, 1],
        scale: [1, 0.85, 1],
        transition: {
          duration: 0.5,
          ease: "easeInOut",
          delay: 0.3,
        },
      },
    },
    path4: {},
  } satisfies Record<string, Variants>,
  blink: {
    path1: {
      initial: { opacity: 1, scale: 1 },
      animate: {
        opacity: 0,
        scale: 0,
        transition: {
          opacity: {
            duration: 0.2,
            ease: "easeInOut",
            repeat: 1,
            repeatType: "reverse",
            repeatDelay: 0.2,
            delay: 0,
          },
          scale: {
            duration: 0.2,
            ease: "easeInOut",
            repeat: 1,
            repeatType: "reverse",
            repeatDelay: 0.2,
            delay: 0,
          },
        },
      },
    },
    path2: {
      initial: { opacity: 1, scale: 1 },
      animate: {
        opacity: 0,
        scale: 0,
        transition: {
          opacity: {
            duration: 0.2,
            ease: "easeInOut",
            repeat: 1,
            repeatType: "reverse",
            repeatDelay: 0.2,
            delay: 0.2,
          },
          scale: {
            duration: 0.2,
            ease: "easeInOut",
            repeat: 1,
            repeatType: "reverse",
            repeatDelay: 0.2,
            delay: 0.2,
          },
        },
      },
    },
    path3: {
      initial: { opacity: 1, scale: 1 },
      animate: {
        opacity: 0,
        scale: 0,
        transition: {
          opacity: {
            duration: 0.2,
            ease: "easeInOut",
            repeat: 1,
            repeatType: "reverse",
            repeatDelay: 0.2,
            delay: 0.4,
          },
          scale: {
            duration: 0.2,
            ease: "easeInOut",
            repeat: 1,
            repeatType: "reverse",
            repeatDelay: 0.2,
            delay: 0.4,
          },
        },
      },
    },
    path4: {},
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: CastProps) {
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
      <m.path
        d="M3.25 20.625V20.75M3.5 20.75C3.5 20.8881 3.38807 21 3.25 21C3.11193 21 3 20.8881 3 20.75C3 20.6119 3.11193 20.5 3.25 20.5C3.38807 20.5 3.5 20.6119 3.5 20.75Z"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...(variants["path1"] !== undefined ? { variants: variants["path1"] } : {})}
        initial="initial"
        {...(controls !== undefined ? { animate: controls } : {})}
      />
      <m.path
        d="M3 16C5.76142 16 8 18.2386 8 21"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...(variants["path2"] !== undefined ? { variants: variants["path2"] } : {})}
        initial="initial"
        {...(controls !== undefined ? { animate: controls } : {})}
      />
      <m.path
        d="M3 12C7.97056 12 12 16.0294 12 21"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...(variants["path3"] !== undefined ? { variants: variants["path3"] } : {})}
        initial="initial"
        {...(controls !== undefined ? { animate: controls } : {})}
      />
      <m.path
        d="M3 8C3 7.07069 3 6.60603 3.07686 6.21964C3.39249 4.63288 4.63288 3.39249 6.21964 3.07686C6.60603 3 7.07069 3 8 3L13 3C16.7712 3 18.6569 3 19.8284 4.17157C21 5.34315 21 7.22876 21 11L21 16C21 16.9293 21 17.394 20.9231 17.7804C20.6075 19.3671 19.3671 20.6075 17.7804 20.9231C17.394 21 16.9293 21 16 21"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...(variants["path4"] !== undefined ? { variants: variants["path4"] } : {})}
        initial="initial"
        {...(controls !== undefined ? { animate: controls } : {})}
      />
    </m.svg>
  );
}

function Cast(props: CastProps) {
  return <IconWrapper icon={IconComponent} {...props} />;
}

export { Cast, Cast as CastIcon, type CastProps, type CastProps as CastIconProps };
