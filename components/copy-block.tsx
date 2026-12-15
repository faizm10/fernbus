"use client"

import { useState } from "react"

export function CopyBlock({
  label,
  code,
  hint,
}: {
  label: string
  code: string
  hint?: string
}) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="border-b border-[#d5ddd6] py-5 last:border-b-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="font-mono text-[12px] tracking-wide">{label}</p>
          {hint ? <p className="mt-1 text-sm leading-6 text-[#5c6b64]">{hint}</p> : null}
        </div>
        <button
          type="button"
          onClick={copy}
          className="shrink-0 font-mono text-[11px] tracking-wide uppercase underline-offset-2 hover:underline"
          aria-label={copied ? "Copied" : `Copy ${label}`}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="mt-3 overflow-x-auto bg-[#eef1ee] px-3 py-3 font-mono text-[12px] leading-5 whitespace-pre-wrap break-all sm:whitespace-pre sm:break-normal">
        {code}
      </pre>
    </div>
  )
}
