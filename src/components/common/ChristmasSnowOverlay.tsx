import React, { useEffect, useRef } from 'react'

interface Snowflake {
  x: number
  y: number
  r: number
  vy: number
  vx: number
  swayOffset: number
  opacity: number
}

/**
 * Active during Christmas season (December 1–27).
 * Automatically turns off starting December 28.
 */
export function isChristmasSeason(date: Date = new Date()): boolean {
  return date.getMonth() === 11 && date.getDate() < 28
}

/**
 * Lightweight, non-blocking Christmas snowfall & bottom snow-drift overlay.
 * Hidden automatically when printing documents (`print:hidden`) and respects
 * `prefers-reduced-motion`.
 */
export const ChristmasSnowOverlay: React.FC = () => {
  const showSnow = isChristmasSeason()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    document.documentElement.classList.toggle('christmas-season', showSnow)
    if (!showSnow) return
    const canvas = canvasRef.current
    if (!canvas) return

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = (canvas.width = window.innerWidth)
    let height = (canvas.height = window.innerHeight)

    const FLAKE_COUNT = Math.min(55, Math.max(28, Math.floor(width / 28)))
    const flakes: Snowflake[] = Array.from({ length: FLAKE_COUNT }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.4 + Math.random() * 2.6,
      vy: 0.45 + Math.random() * 0.9,
      vx: -0.25 + Math.random() * 0.5,
      swayOffset: Math.random() * Math.PI * 2,
      opacity: 0.35 + Math.random() * 0.5,
    }))

    const handleResize = () => {
      if (!canvas) return
      width = canvas.width = window.innerWidth
      height = canvas.height = window.innerHeight
    }
    window.addEventListener('resize', handleResize)

    let animId = 0
    let tick = 0

    const render = () => {
      tick += 0.015
      ctx.clearRect(0, 0, width, height)

      const isDark = document.documentElement.classList.contains('dark')

      for (const f of flakes) {
        f.y += f.vy
        f.x += f.vx + Math.sin(tick + f.swayOffset) * 0.3

        if (f.y > height + 6) {
          f.y = -6
          f.x = Math.random() * width
        }
        if (f.x > width + 6) f.x = -6
        if (f.x < -6) f.x = width + 6

        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fillStyle = isDark
          ? `rgba(255, 255, 255, ${f.opacity})`
          : `rgba(186, 220, 255, ${Math.min(0.85, f.opacity + 0.15)})`
        ctx.fill()
      }

      animId = requestAnimationFrame(render)
    }

    animId = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(animId)
      window.removeEventListener('resize', handleResize)
    }
  }, [showSnow])

  if (!showSnow) return null

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[9990] overflow-hidden print:hidden"
    >
      {/* Gentle falling snowflakes */}
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Bottom accumulated snow layer */}
      <div className="absolute bottom-0 left-0 right-0 h-7 sm:h-9 pointer-events-none select-none">
        <svg
          viewBox="0 0 1440 72"
          preserveAspectRatio="none"
          className="w-full h-full block drop-shadow-[0_-2px_6px_rgba(148,197,255,0.35)] dark:drop-shadow-[0_-2px_8px_rgba(255,255,255,0.22)]"
        >
          <defs>
            <linearGradient id="rexSnowBack" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e2f1ff" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#f8fbff" stopOpacity="0.8" />
            </linearGradient>
            <linearGradient id="rexSnowFront" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#eef6ff" stopOpacity="0.98" />
            </linearGradient>
          </defs>
          {/* Back snow drift */}
          <path
            d="M0,44 C140,22 280,52 440,34 C600,16 740,48 920,30 C1100,12 1280,46 1440,28 L1440,72 L0,72 Z"
            fill="url(#rexSnowBack)"
          />
          {/* Front snow drift */}
          <path
            d="M0,52 C180,34 320,62 520,46 C720,30 880,60 1080,42 C1240,28 1340,54 1440,44 L1440,72 L0,72 Z"
            fill="url(#rexSnowFront)"
          />
        </svg>
      </div>
    </div>
  )
}
