"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowDown, ArrowUp, ArrowUpRight } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Footer } from "./footer";
import { Gallery, type Photo } from "./gallery";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

export interface IntroPhoto {
  id: string;
  galleryIndex: number;
  src: string;
  auraSrc?: string;
  width: number;
  height: number;
  alt: string;
}

/* ------------------------------------------------------------------------ */
/* Geometry presets for Phase 2 convergence & Phase 3 diagonal fan-out      */
/* ------------------------------------------------------------------------ */

/**
 * 9 portrait entry vectors from outside all four viewport edges with varied
 * depth scale (0.75–1.15), Z offset, and subtle rotation.
 */
const CONVERGE_ORIGINS = [
  { xVw: -0.64, yVh: -0.5, z: 95, scale: 1.12, rotation: -14 },
  { xVw: -0.06, yVh: -0.66, z: -85, scale: 0.78, rotation: 6 },
  { xVw: 0.64, yVh: -0.48, z: 115, scale: 1.15, rotation: 13 },
  { xVw: -0.7, yVh: 0.04, z: -65, scale: 0.84, rotation: -9 },
  { xVw: 0.58, yVh: -0.6, z: 130, scale: 1.14, rotation: -7 },
  { xVw: 0.7, yVh: -0.05, z: -90, scale: 0.76, rotation: 10 },
  { xVw: -0.62, yVh: 0.54, z: 85, scale: 1.08, rotation: 11 },
  { xVw: 0.08, yVh: 0.68, z: -75, scale: 0.8, rotation: -7 },
  { xVw: 0.62, yVh: 0.52, z: 105, scale: 1.1, rotation: -12 },
] as const;

interface FanSpec {
  id: string;
  wing: "ul" | "lr";
  tier: 1 | 2 | 3;
  zIndex: number;
  parallaxStrength: number;
  desktop: { x: number; y: number; rotation: number; scale: number };
}

/**
 * 6 diagonal fanned plates ordered inner -> outer symmetrically across
 * upper-left and lower-right wings. Rendered on desktop (>= 768px) only.
 */
const FAN_SPECS: readonly FanSpec[] = [
  {
    id: "ul-1",
    wing: "ul",
    tier: 1,
    zIndex: 6,
    parallaxStrength: 24,
    desktop: { x: -268, y: -88, rotation: -16, scale: 0.96 },
  },
  {
    id: "lr-1",
    wing: "lr",
    tier: 1,
    zIndex: 6,
    parallaxStrength: 24,
    desktop: { x: 268, y: 88, rotation: 16, scale: 0.96 },
  },
  {
    id: "ul-2",
    wing: "ul",
    tier: 2,
    zIndex: 5,
    parallaxStrength: 17,
    desktop: { x: -420, y: -168, rotation: -26, scale: 0.9 },
  },
  {
    id: "lr-2",
    wing: "lr",
    tier: 2,
    zIndex: 5,
    parallaxStrength: 17,
    desktop: { x: 420, y: 168, rotation: 26, scale: 0.9 },
  },
  {
    id: "ul-3",
    wing: "ul",
    tier: 3,
    zIndex: 4,
    parallaxStrength: 10,
    desktop: { x: -552, y: -232, rotation: -36, scale: 0.84 },
  },
  {
    id: "lr-3",
    wing: "lr",
    tier: 3,
    zIndex: 4,
    parallaxStrength: 10,
    desktop: { x: 552, y: 232, rotation: 36, scale: 0.84 },
  },
];

function getFanPose(spec: FanSpec, viewportWidth: number) {
  if (viewportWidth < 768) return null;
  const ds = Math.min(1, Math.max(0.74, viewportWidth / 1440));
  return {
    x: Math.round(spec.desktop.x * ds),
    y: Math.round(spec.desktop.y * ds),
    rotation: spec.desktop.rotation,
    scale: spec.desktop.scale,
  };
}

function preloadUrls(urls: string[], capMs: number): Promise<void> {
  if (urls.length === 0) return Promise.resolve();
  const unique = Array.from(new Set(urls));
  const loads = unique.map(
    (src) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (typeof img.decode === "function") {
            img.decode().catch(() => undefined).finally(resolve);
          } else {
            resolve();
          }
        };
        img.onerror = () => resolve();
        img.src = src;
      }),
  );

  return Promise.race([
    Promise.all(loads).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, capMs)),
  ]);
}

/* ------------------------------------------------------------------------ */
/* Section 1 — Full-Screen Interactive 3D Monolith Hero                     */
/* ------------------------------------------------------------------------ */

interface HeroIntroProps {
  photos: IntroPhoto[];
  hasGallery: boolean;
  onOpenPhoto: (galleryIndex: number) => void;
}

export function HeroIntro({
  photos,
  hasGallery,
  onOpenPhoto,
}: HeroIntroProps) {
  const stageRef = useRef<HTMLElement>(null);
  const monolithStageRef = useRef<HTMLDivElement>(null);
  const monolithTiltRef = useRef<HTMLDivElement>(null);
  const monolithSheenRef = useRef<HTMLDivElement>(null);
  const monolithRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const fanSlotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const fanScrollRefs = useRef<(HTMLDivElement | null)[]>([]);
  const fanParallaxRefs = useRef<(HTMLDivElement | null)[]>([]);
  const revealRefs = useRef<(HTMLElement | null)[]>([]);
  const skipBtnRef = useRef<HTMLButtonElement>(null);
  const settledCueRefs = useRef<(HTMLElement | null)[]>([]);

  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const skipFnRef = useRef<() => void>(() => {});
  const settledRef = useRef(false);
  const [settled, setSettled] = useState(false);

  // First 6 prioritized portraits power the 6 featured fanned plates;
  // next 9 power the 3×3 monolith grid.
  const fannedPhotos = photos.slice(0, 6);
  const gridPhotos = photos.slice(6, 15);

  const applySettledFanLayout = useCallback(() => {
    const vw = window.innerWidth;
    FAN_SPECS.forEach((spec, idx) => {
      const slot = fanSlotRefs.current[idx];
      if (!slot) return;
      const pose = getFanPose(spec, vw);
      if (!pose) {
        gsap.set(slot, { opacity: 0, pointerEvents: "none" });
        return;
      }
      gsap.set(slot, {
        x: pose.x,
        y: pose.y,
        rotation: pose.rotation,
        scale: pose.scale,
        opacity: 1,
        pointerEvents: "auto",
      });
    });
  }, []);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const monolith = monolithRef.current;
    if (!stage || !monolith) return;

    const root = document.documentElement;
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const timedOut = root.dataset.intro === "timeout";

    settledRef.current = false;

    const tiles = tileRefs.current.filter(
      (el): el is HTMLButtonElement => el !== null,
    );
    const fanSlots = fanSlotRefs.current.filter(
      (el): el is HTMLDivElement => el !== null,
    );
    const fanParallaxNodes = fanParallaxRefs.current.filter(
      (el): el is HTMLDivElement => el !== null,
    );
    const reveals = revealRefs.current.filter(
      (el): el is HTMLElement => el !== null,
    );
    const settledCues = settledCueRefs.current.filter(
      (el): el is HTMLElement => el !== null,
    );

    const ctx = gsap.context(() => {
      // Reset any prior parallax offsets on replay.
      gsap.set(fanParallaxNodes, { x: 0, y: 0 });

      if (prefersReduced || timedOut) {
        delete root.dataset.intro;
        gsap.set(monolith, { y: 0, scale: 1, rotateY: 0, opacity: 1 });
        gsap.set(tiles, {
          x: 0,
          y: 0,
          z: 0,
          scale: 1,
          rotation: 0,
          opacity: 1,
        });
        gsap.set(reveals, { opacity: 1, y: 0 });
        applySettledFanLayout();
        if (skipBtnRef.current) {
          gsap.set(skipBtnRef.current, { opacity: 0, pointerEvents: "none" });
        }
        gsap.set(settledCues, { opacity: 1, y: 0, pointerEvents: "auto" });
        settledRef.current = true;
        setSettled(true);
        return;
      }

      setSettled(false);
      root.dataset.intro = "active";

      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // Kick off parallel preload of all 15 w_480 portraits immediately so they
      // decode during Phase 1 (0.0s – 1.2s) before Phase 2 convergence begins.
      void preloadUrls(
        photos.map((p) => p.src),
        1200,
      );

      // Set initial states cleanly before first frame.
      gsap.set(monolith, {
        y: vh * 1.1,
        scale: 0.88,
        rotateY: 180,
        opacity: 1,
        force3D: true,
      });

      tiles.forEach((tile, idx) => {
        const origin = CONVERGE_ORIGINS[idx % CONVERGE_ORIGINS.length];
        gsap.set(tile, {
          x: Math.round(origin.xVw * vw),
          y: Math.round(origin.yVh * vh),
          z: origin.z,
          scale: origin.scale,
          rotation: origin.rotation,
          opacity: 0,
          force3D: true,
        });
      });

      gsap.set(reveals, { opacity: 0, y: 12 });

      fanSlots.forEach((slot) => {
        gsap.set(slot, {
          x: 0,
          y: 0,
          rotation: 0,
          scale: 0.72,
          opacity: 0,
          pointerEvents: "none",
          force3D: true,
        });
      });

      if (skipBtnRef.current) {
        gsap.set(skipBtnRef.current, { opacity: 1, pointerEvents: "auto" });
      }
      gsap.set(settledCues, { opacity: 0, y: 8, pointerEvents: "none" });

      const finishSequence = () => {
        if (settledRef.current) return;
        delete root.dataset.intro;
        settledRef.current = true;
        setSettled(true);
      };

      const tl = gsap.timeline({
        defaults: { overwrite: "auto" },
        onComplete: finishSequence,
      });

      // Phase 1 (0.0s – 1.5s): Monolith rise from below + 180° 3D flip.
      tl.to(
        monolith,
        {
          y: 0,
          scale: 1,
          rotateY: 0,
          duration: 1.5,
          ease: "power3.out",
        },
        0,
      );

      // Phase 2 (1.2s – 2.9s): 9 portrait photos converge from all four edges into 3×3 grid.
      tl.to(
        tiles,
        {
          opacity: 1,
          duration: 0.28,
          stagger: 0.05,
          ease: "power2.out",
        },
        1.2,
      );
      tl.to(
        tiles,
        {
          x: 0,
          y: 0,
          z: 0,
          scale: 1,
          rotation: 0,
          duration: 1.3,
          stagger: 0.05,
          ease: "power3.inOut",
        },
        1.2,
      );

      // Phase 3 (2.9s – 4.5s): Brand reveal + diagonal 6-plate fan-out.
      tl.to(
        reveals,
        {
          opacity: 1,
          y: 0,
          duration: 0.78,
          stagger: 0.08,
          ease: "power2.out",
        },
        2.9,
      );

      let visibleFanOrder = 0;
      FAN_SPECS.forEach((spec, idx) => {
        const slot = fanSlotRefs.current[idx];
        if (!slot) return;
        const pose = getFanPose(spec, vw);
        if (!pose) return;

        tl.to(
          slot,
          {
            x: pose.x,
            y: pose.y,
            rotation: pose.rotation,
            scale: pose.scale,
            opacity: 1,
            pointerEvents: "auto",
            duration: 1.25,
            ease: "power3.out",
          },
          2.9 + visibleFanOrder * 0.07,
        );
        visibleFanOrder += 1;
      });

      // Fade out Skip and reveal bottom Scroll cue + quiet Portfolio link.
      if (skipBtnRef.current) {
        tl.to(
          skipBtnRef.current,
          {
            opacity: 0,
            pointerEvents: "none",
            duration: 0.35,
            ease: "power2.out",
          },
          4.0,
        );
      }

      tl.to(
        settledCues,
        {
          opacity: 1,
          y: 0,
          pointerEvents: "auto",
          duration: 0.45,
          ease: "power2.out",
        },
        4.05,
      );

      tlRef.current = tl;

      skipFnRef.current = () => {
        if (settledRef.current) return;
        tl.progress(1);
        finishSequence();
      };
    }, stage);

    // Hard safety net so backgrounded tabs can never stay scroll-locked.
    const safetyTimer = window.setTimeout(() => {
      if (!settledRef.current) {
        skipFnRef.current();
      }
    }, 6500);

    const onKeyDown = (e: KeyboardEvent) => {
      if (settledRef.current) return;
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        skipFnRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(safetyTimer);
      window.removeEventListener("keydown", onKeyDown);
      skipFnRef.current = () => {};
      tlRef.current = null;
      ctx.revert();
      delete root.dataset.intro;
    };
  }, [applySettledFanLayout, photos]);

  // Keep diagonal fan positions responsive on resize once settled.
  useEffect(() => {
    if (!settled) return;
    const onResize = () => applySettledFanLayout();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [applySettledFanLayout, settled]);

  // Post-intro desktop cursor parallax on fanned cards + subtle 3D glass tilt & sheen on monolith.
  useEffect(() => {
    if (!settled) return;
    const stage = stageRef.current;
    if (!stage) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const desktopPointer = window.matchMedia(
      "(pointer: fine) and (min-width: 768px)",
    );
    if (prefersReduced || !desktopPointer.matches) return;

    const movers = FAN_SPECS.map((spec, idx) => {
      const node = fanParallaxRefs.current[idx];
      if (!node) return null;
      return {
        strength: spec.parallaxStrength,
        xTo: gsap.quickTo(node, "x", { duration: 0.65, ease: "power3.out" }),
        yTo: gsap.quickTo(node, "y", { duration: 0.65, ease: "power3.out" }),
      };
    }).filter(
      (
        item,
      ): item is {
        strength: number;
        xTo: gsap.QuickToFunc;
        yTo: gsap.QuickToFunc;
      } => item !== null,
    );

    const monolithTilt = monolithTiltRef.current;
    const monolithSheen = monolithSheenRef.current;

    const tiltXTo = monolithTilt
      ? gsap.quickTo(monolithTilt, "rotationX", {
          duration: 0.72,
          ease: "power3.out",
        })
      : null;
    const tiltYTo = monolithTilt
      ? gsap.quickTo(monolithTilt, "rotationY", {
          duration: 0.72,
          ease: "power3.out",
        })
      : null;
    const sheenXTo = monolithSheen
      ? gsap.quickTo(monolithSheen, "x", {
          duration: 0.55,
          ease: "power3.out",
        })
      : null;
    const sheenYTo = monolithSheen
      ? gsap.quickTo(monolithSheen, "y", {
          duration: 0.55,
          ease: "power3.out",
        })
      : null;
    const sheenOpacityTo = monolithSheen
      ? gsap.quickTo(monolithSheen, "opacity", {
          duration: 0.45,
          ease: "power2.out",
        })
      : null;

    const onMouseMove = (e: MouseEvent) => {
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;

      for (const mover of movers) {
        mover.xTo(nx * mover.strength);
        mover.yTo(ny * mover.strength * 0.72);
      }

      tiltYTo?.(nx * 4.2);
      tiltXTo?.(-ny * 3.4);
      sheenXTo?.(nx * 145);
      sheenYTo?.(ny * 225);
      sheenOpacityTo?.(1);
    };

    const onMouseLeave = () => {
      for (const mover of movers) {
        mover.xTo(0);
        mover.yTo(0);
      }
      tiltYTo?.(0);
      tiltXTo?.(0);
      sheenXTo?.(0);
      sheenYTo?.(0);
      sheenOpacityTo?.(0);
    };

    stage.addEventListener("mousemove", onMouseMove, { passive: true });
    stage.addEventListener("mouseleave", onMouseLeave);
    return () => {
      stage.removeEventListener("mousemove", onMouseMove);
      stage.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [settled]);

  // Scroll-linked editorial handoff from Hero into Gallery Row 1.
  useEffect(() => {
    if (!settled) return;
    const stage = stageRef.current;
    const monolithStage = monolithStageRef.current;
    if (!stage || !monolithStage) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      const scrollTl = gsap.timeline({
        scrollTrigger: {
          trigger: stage,
          start: "top top",
          end: "bottom top",
          scrub: 0.35,
          invalidateOnRefresh: true,
        },
      });

      scrollTl.to(
        monolithStage,
        {
          scale: 0.94,
          y: -36,
          opacity: 0.45,
          ease: "none",
          duration: 1,
        },
        0,
      );

      FAN_SPECS.forEach((spec, idx) => {
        const scrollNode = fanScrollRefs.current[idx];
        if (!scrollNode) return;
        const dir = spec.wing === "ul" ? -1 : 1;
        scrollTl.to(
          scrollNode,
          {
            x: dir * (44 + spec.tier * 22),
            y: dir * (24 + spec.tier * 14),
            opacity: 0.35,
            ease: "none",
            duration: 1,
          },
          0,
        );
      });

      const scrollCue = settledCueRefs.current[1];
      if (scrollCue) {
        scrollTl.to(
          scrollCue,
          {
            opacity: 0,
            y: -8,
            ease: "none",
            duration: 0.24,
          },
          0,
        );
      }
    }, stage);

    return () => ctx.revert();
  }, [settled]);

  const handleStageClick = () => {
    if (!settledRef.current) {
      skipFnRef.current();
    }
  };

  const handleScrollToGallery = () => {
    const target = document.getElementById("gallery");
    if (!target) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <section
      ref={stageRef}
      className="hero-stage"
      aria-label="Thamaraimanalan M photography showcase"
      data-settled={settled || undefined}
      onClick={handleStageClick}
    >
      {/* Centered soft slate-charcoal radial glow */}
      <div className="hero-radial-glow" aria-hidden="true" />

      {/* Quiet top-right website link revealed after Phase 3 */}
      <a
        ref={(el) => {
          settledCueRefs.current[0] = el;
        }}
        href="https://thamarai.dev"
        target="_blank"
        rel="noreferrer"
        className="hero-site-link hero-animated"
        tabIndex={settled ? 0 : -1}
        onClick={(e) => e.stopPropagation()}
      >
        <span>thamarai.dev</span>
        <ArrowUpRight
          className="site-link-icon"
          size={13}
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </a>

      {/* 3D Perspective Stage */}
      <div className="hero-perspective">
        {/* 6 Diagonal Fanned Featured Portrait Plates (strictly behind monolith) */}
        <div className="hero-fan-layer" aria-label="Featured photographs">
          {FAN_SPECS.map((spec, idx) => {
            const photo = fannedPhotos[idx];
            return (
              <div
                key={spec.id}
                ref={(el) => {
                  fanSlotRefs.current[idx] = el;
                }}
                className="hero-fan-slot hero-animated"
                style={{ zIndex: spec.zIndex }}
              >
                <div
                  ref={(el) => {
                    fanScrollRefs.current[idx] = el;
                  }}
                  className="hero-fan-scroll"
                >
                  <div
                    ref={(el) => {
                      fanParallaxRefs.current[idx] = el;
                    }}
                    className="hero-fan-parallax"
                  >
                    {photo ? (
                      <button
                        type="button"
                        className="hero-fan-card"
                        tabIndex={settled ? 0 : -1}
                        aria-label={`Open featured photograph ${idx + 1} in viewer`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!settledRef.current) {
                            skipFnRef.current();
                            return;
                          }
                          onOpenPhoto(photo.galleryIndex);
                        }}
                      >
                        <img
                          src={photo.src}
                          alt={photo.alt || "Featured photograph"}
                          width={photo.width}
                          height={photo.height}
                          loading="eager"
                          fetchPriority="high"
                          decoding="async"
                        />
                      </button>
                    ) : (
                      <div className="hero-fan-card hero-fan-placeholder" aria-hidden="true" />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dedicated 3D perspective stage for centerpiece monolith (strictly above fanned cards) */}
        <div ref={monolithStageRef} className="hero-monolith-stage">
          <div ref={monolithTiltRef} className="hero-monolith-tilt">
            <div
              ref={monolithRef}
              className="hero-monolith hero-animated"
              onClick={(e) => {
                if (settledRef.current) e.stopPropagation();
              }}
            >
              {/* Back face (visible during initial 180° flip) */}
              <div className="monolith-face monolith-back" aria-hidden="true">
                <span className="monolith-monogram">M</span>
              </div>

              {/* Front face */}
              <div className="monolith-face monolith-front">
                <div className="monolith-glass" aria-hidden="true">
                  <div ref={monolithSheenRef} className="monolith-sheen" />
                </div>

            <header className="monolith-header">
              <h1
                ref={(el) => {
                  revealRefs.current[0] = el;
                }}
                className="monolith-title"
              >
                Thamaraimanalan M
              </h1>
            </header>

            <div className="monolith-grid-shell">
              <div className="monolith-grid">
                {Array.from({ length: 9 }).map((_, idx) => {
                  const photo = gridPhotos[idx];
                  return (
                    <button
                      key={photo ? `tile-${idx}-${photo.id}` : `tile-empty-${idx}`}
                      ref={(el) => {
                        tileRefs.current[idx] = el;
                      }}
                      type="button"
                      className="monolith-tile"
                      tabIndex={settled && photo ? 0 : -1}
                      disabled={!photo}
                      aria-label={
                        photo
                          ? `Open showcase photograph ${idx + 1} in viewer`
                          : undefined
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!settledRef.current) {
                          skipFnRef.current();
                          return;
                        }
                        if (photo) onOpenPhoto(photo.galleryIndex);
                      }}
                    >
                      {photo ? (
                        <img
                          src={photo.src}
                          alt={photo.alt || "Photograph"}
                          width={photo.width}
                          height={photo.height}
                          loading="eager"
                          fetchPriority="high"
                          decoding="async"
                        />
                      ) : (
                        <span className="monolith-tile-empty" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div
                ref={(el) => {
                  revealRefs.current[1] = el;
                }}
                className="monolith-inner-vignette"
                aria-hidden="true"
              />
            </div>

            <div
              ref={(el) => {
                revealRefs.current[2] = el;
              }}
              className="monolith-bottom-fade"
            >
              <p className="monolith-tagline">
                Pictures I
                <br />
                <em className="monolith-tagline-em">liked so much</em>
              </p>
            </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Instant Skip escape hatch (active during intro sequence) */}
      <button
        ref={skipBtnRef}
        type="button"
        className="hero-skip hero-animated"
        tabIndex={settled ? -1 : 0}
        aria-hidden={settled}
        onClick={(e) => {
          e.stopPropagation();
          skipFnRef.current();
        }}
      >
        Skip
      </button>

      {/* Bottom Scroll cue (revealed after Phase 3 settles) */}
      {hasGallery && (
        <button
          ref={(el) => {
            settledCueRefs.current[1] = el;
          }}
          type="button"
          className="hero-scroll-cue hero-animated"
          tabIndex={settled ? 0 : -1}
          aria-hidden={!settled}
          onClick={(e) => {
            e.stopPropagation();
            handleScrollToGallery();
          }}
        >
          <span>Scroll</span>
          <ArrowDown size={13} strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------------ */
/* Unified Client Showcase Shell (Hero + Pure Gallery + Lightbox + Footer)  */
/* ------------------------------------------------------------------------ */

interface PhotographyShowcaseProps {
  photos: Photo[];
  heroPhotos: IntroPhoto[];
  copyrightYear: number;
}

export function PhotographyShowcase({
  photos,
  heroPhotos,
  copyrightYear,
}: PhotographyShowcaseProps) {
  const [lightboxIndex, setLightboxIndex] = useState(-1);

  return (
    <div id="top" className="site-shell">
      <main>
        <HeroIntro
          photos={heroPhotos}
          hasGallery={photos.length > 0}
          onOpenPhoto={setLightboxIndex}
        />

        {photos.length > 0 ? (
          <Gallery
            photos={photos}
            lightboxIndex={lightboxIndex}
            onLightboxIndexChange={setLightboxIndex}
          />
        ) : (
          <section className="state-cell" id="gallery" role="status">
            <p className="state-label">00 // Archive empty</p>
            <p className="state-copy">
              No photographs could be loaded from the archive. Check the
              Cloudinary credentials and the <code>portfolio</code> folder, then
              reload this page.
            </p>
          </section>
        )}
      </main>

      <Footer copyrightYear={copyrightYear} />
      <BackToTop />
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Floating back-to-top control                                             */
/* ------------------------------------------------------------------------ */

function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => {
      const y = window.scrollY || document.documentElement.scrollTop;
      setVisible(y > Math.max(420, window.innerHeight * 0.7));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <button
      type="button"
      className="back-to-top"
      data-visible={visible || undefined}
      aria-label="Back to top"
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      onClick={() => {
        const reduce = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      }}
    >
      <ArrowUp size={18} strokeWidth={1.5} aria-hidden="true" />
    </button>
  );
}
