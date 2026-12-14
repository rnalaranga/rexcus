import React, { useEffect, useRef, useState, useCallback } from 'react'
import { Truck, CheckCircle2, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'

const API_URL = import.meta.env.VITE_API_URL || '/api'
const SEEN_KEY = 'rex_seen_dispatch_alerts'

interface DispatchAlertItem {
  id: string
  title: string
  message: string
  link?: string
  recipientUser?: string | null
  recipientRole?: string | null
  senderUser?: string | null
  createdAt?: string
}

function playPopSound() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    // Crisp two-tone pop chime
    const osc1 = ctx.createOscillator()
    const gain1 = ctx.createGain()
    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(587.33, now) // D5
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.08) // A5
    gain1.gain.setValueAtTime(0.001, now)
    gain1.gain.exponentialRampToValueAtTime(0.18, now + 0.02)
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
    osc1.connect(gain1)
    gain1.connect(ctx.destination)
    osc1.start(now)
    osc1.stop(now + 0.17)

    const osc2 = ctx.createOscillator()
    const gain2 = ctx.createGain()
    osc2.type = 'triangle'
    osc2.frequency.setValueAtTime(1046.5, now + 0.07) // C6
    gain2.gain.setValueAtTime(0.001, now + 0.07)
    gain2.gain.exponentialRampToValueAtTime(0.12, now + 0.09)
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.25)
    osc2.connect(gain2)
    gain2.connect(ctx.destination)
    osc2.start(now + 0.07)
    osc2.stop(now + 0.26)

    setTimeout(() => {
      ctx.close().catch(() => {})
    }, 400)
  } catch {
    // Ignore audio context errors if browser blocks autoplay before user gesture
  }
}

export const DispatchAlertOverlay: React.FC = () => {
  const { user, can } = useAuth()
  const [activeAlert, setActiveAlert] = useState<DispatchAlertItem | null>(null)
  const sinceRef = useRef<string>(new Date().toISOString())
  const seenIdsRef = useRef<Set<string>>(new Set())
  const timerRef = useRef<number | null>(null)

  // Load seen IDs from sessionStorage so page navigation doesn't replay old alerts
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SEEN_KEY)
      if (saved) {
        const arr = JSON.parse(saved)
        if (Array.isArray(arr)) seenIdsRef.current = new Set(arr)
      }
    } catch {}
  }, [])

  const isAdmin = Boolean(
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase().includes('admin') ||
    user?.permissions?.includes('*') ||
    user?.permissions?.includes('admin')
  )
  const isFinance = Boolean(
    isAdmin ||
    can('finance.invoices.create') ||
    user?.role === 'finance_manager' ||
    user?.role === 'finance' ||
    user?.role === 'accountant' ||
    user?.roleName?.toLowerCase().includes('finance')
  )

  const shouldReceiveAlert = useCallback(
    (alert: DispatchAlertItem) => {
      if (!user) return false
      if (isAdmin || isFinance) return true
      if (alert.recipientUser) {
        const target = String(alert.recipientUser).trim().toLowerCase()
        const uName = String(user.name || '').trim().toLowerCase()
        const uUsername = String(user.username || '').trim().toLowerCase()
        const uId = String(user.id || '').trim().toLowerCase()
        if (target === uName || target === uUsername || target === uId) {
          return true
        }
      }
      return false
    },
    [user, isAdmin, isFinance]
  )

  const dismissAlert = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setActiveAlert(null)
  }, [])

  const showAlert = useCallback((alert: DispatchAlertItem) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
    }
    setActiveAlert(alert)
    playPopSound()
    timerRef.current = window.setTimeout(() => {
      setActiveAlert(null)
      timerRef.current = null
    }, 3000)
  }, [])

  useEffect(() => {
    if (!user) return

    const poll = async () => {
      try {
        const res = await fetch(`${API_URL}/notifications/dispatch-alerts?since=${encodeURIComponent(sinceRef.current)}`)
        if (!res.ok) return
        const rows: DispatchAlertItem[] = await res.json()
        if (!Array.isArray(rows) || rows.length === 0) return

        const fresh = rows.filter(r => r.id && !seenIdsRef.current.has(r.id) && shouldReceiveAlert(r))
        if (fresh.length > 0) {
          fresh.forEach(r => seenIdsRef.current.add(r.id))
          try {
            const trimmed = Array.from(seenIdsRef.current).slice(-50)
            sessionStorage.setItem(SEEN_KEY, JSON.stringify(trimmed))
          } catch {}
          // Show the latest dispatch alert
          showAlert(fresh[0])
        }
      } catch {
        // Ignore transient network errors
      }
    }

    const interval = window.setInterval(poll, 4000)
    return () => {
      window.clearInterval(interval)
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [user, shouldReceiveAlert, showAlert])

  if (!activeAlert) return null

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center pointer-events-none px-4">
      <div
        role="alert"
        className="pointer-events-auto w-full max-w-md rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-emerald-500/40 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
      >
        <div className="p-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400">
              <Truck className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" /> Dispatch Alert
                </span>
                <button
                  type="button"
                  onClick={dismissAlert}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5 leading-snug">
                {activeAlert.title}
              </h3>
              <p className="text-xs text-slate-700 dark:text-slate-300 mt-1.5 leading-relaxed">
                {activeAlert.message}
              </p>
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={dismissAlert}
              className="px-5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>

        {/* 3-second auto-dismiss indicator */}
        <div className="h-1 w-full bg-emerald-500/20">
          <div
            className="h-full bg-emerald-500"
            style={{ animation: 'dispatchAlertCountdown 3s linear forwards' }}
          />
        </div>
        <style>{`
          @keyframes dispatchAlertCountdown {
            from { width: 100%; }
            to { width: 0%; }
          }
        `}</style>
      </div>
    </div>
  )
}
