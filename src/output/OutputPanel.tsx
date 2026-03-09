import { useState, useRef, useCallback } from 'react'
import { Highlight, themes } from 'prism-react-renderer'
import type { InferenceResult, Item, BreakpointSnapshot, GridLayout } from '../types'
import { AmbiguityPopover } from './AmbiguityPopover'
import { LivePreview } from './LivePreview'
import { generateResponsiveCSS } from '../inference/responsive'
import { useCanvasStore } from '../canvas/useCanvasStore'

type Tab = 'preview' | 'css' | 'responsive'

type Props = {
  result: InferenceResult | null
  items: Item[]
  breakpoints: BreakpointSnapshot[]
  onCaptureBreakpoint: () => void
}

export function OutputPanel({ result, items, breakpoints, onCaptureBreakpoint }: Props) {
  const { clearBreakpoints, userConstraints, clearConstraints } = useCanvasStore()
  const [showAmbiguity, setShowAmbiguity] = useState(false)
  const [fittedZoom, setFittedZoom] = useState(true)
  const [previewAreaSize, setPreviewAreaSize] = useState({ width: 0, height: 0 })
  const [previewContentSize, setPreviewContentSize] = useState({ width: 0, height: 0 })
  const previewAreaRoRef = useRef<ResizeObserver | null>(null)
  const previewContentRoRef = useRef<ResizeObserver | null>(null)

  // Callback ref: reattaches the ResizeObserver every time the node mounts.
  // The preview viewport is conditionally rendered behind activeTab === 'preview',
  // so switching tabs unmounts and remounts it — a plain useEffect([], []) would
  // observe the initial node and then never update after remount.
  const previewAreaRef = useCallback((el: HTMLDivElement | null) => {
    if (previewAreaRoRef.current) {
      previewAreaRoRef.current.disconnect()
      previewAreaRoRef.current = null
    }
    if (!el) return
    const ro = new ResizeObserver(() =>
      setPreviewAreaSize({ width: el.clientWidth, height: el.clientHeight })
    )
    ro.observe(el)
    previewAreaRoRef.current = ro
  }, [])

  const previewContentRef = useCallback((el: HTMLDivElement | null) => {
    if (previewContentRoRef.current) {
      previewContentRoRef.current.disconnect()
      previewContentRoRef.current = null
    }
    if (!el) {
      setPreviewContentSize({ width: 0, height: 0 })
      return
    }

    const updateSize = () =>
      setPreviewContentSize({
        width: Math.max(el.offsetWidth, el.scrollWidth),
        height: Math.max(el.offsetHeight, el.scrollHeight),
      })

    const ro = new ResizeObserver(updateSize)
    ro.observe(el)
    updateSize()
    previewContentRoRef.current = ro
  }, [])

  // Summarise active overrides for the status banner
  const activeOverrides: string[] = []
  if (userConstraints.forceType) activeOverrides.push(`type:${userConstraints.forceType}`)
  if (userConstraints.justifyContent) activeOverrides.push(`justify:${userConstraints.justifyContent}`)
  if (userConstraints.canonicalization === 'literal') activeOverrides.push('canonical:literal')
  if (userConstraints.spans && Object.keys(userConstraints.spans).length > 0)
    activeOverrides.push(`spans(${Object.keys(userConstraints.spans).length})`)
  if (userConstraints.sizing && Object.keys(userConstraints.sizing).length > 0)
    activeOverrides.push(`sizing(${Object.keys(userConstraints.sizing).length})`)
  const [activeTab, setActiveTab] = useState<Tab>('preview')

  if (!result || result.occupancy.length === 0) {
    return (
      <div style={panelStyle}>
        <div style={{ padding: 24, color: '#94a3b8', fontSize: 14 }}>
          Place items on the canvas to see inferred CSS
        </div>
      </div>
    )
  }

  const { primary, alternate, warnings } = result
  const gridCandidate = primary.type === 'grid'
    ? primary
    : alternate?.type === 'grid'
      ? alternate
      : undefined
  const isAmbiguous = alternate && alternate.confidence > 0.3
  const confidencePct = Math.round(primary.confidence * 100)
  const isUnmappable = !userConstraints.forceType && confidencePct < 25
  const responsiveCSS = generateResponsiveCSS(breakpoints)
  const canonicalization = gridCandidate?.debug?.canonicalization

  const tabs: { id: Tab; label: string }[] = [
    { id: 'preview', label: 'Preview' },
    { id: 'css', label: 'CSS' },
    { id: 'responsive', label: `Responsive${breakpoints.length > 0 ? ` (${breakpoints.length})` : ''}` },
  ]

  return (
    <div style={panelStyle}>
      {/* Header */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <span
          style={{
            background: primary.type === 'grid' ? '#1d4ed8' : '#7c3aed',
            color: '#fff',
            fontSize: 11,
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 4,
            textTransform: 'uppercase',
            letterSpacing: 1,
          }}
        >
          {primary.type}
        </span>

        <span style={{ fontSize: 12, color: '#64748b' }}>
          {confidencePct}% confident
        </span>

        {isAmbiguous && (
          <button
            onClick={() => setShowAmbiguity(true)}
            style={{
              marginLeft: 'auto',
              padding: '4px 10px',
              background: '#fef3c7',
              color: '#92400e',
              border: '1px solid #fbbf24',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Ambiguous — see alternatives
          </button>
        )}
      </div>

      {/* Active overrides banner */}
      {activeOverrides.length > 0 && (
        <div style={{ padding: '6px 16px', background: '#ede9fe', borderBottom: '1px solid #c4b5fd', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: '#6d28d9', fontWeight: 600 }}>Overrides:</span>
          {activeOverrides.map((o) => (
            <span key={o} style={{ fontSize: 11, color: '#7c3aed', background: '#ddd6fe', padding: '1px 6px', borderRadius: 8 }}>{o}</span>
          ))}
          <button onClick={clearConstraints} style={{ marginLeft: 'auto', fontSize: 11, color: '#7c3aed', background: 'none', border: 'none', cursor: 'pointer' }}>
            Clear all
          </button>
        </div>
      )}

      {/* Low-confidence nudge */}
      {isUnmappable && (
        <div style={{ padding: '10px 16px', background: '#f0f9ff', borderBottom: '1px solid #bae6fd' }}>
          <div style={{ fontSize: 12, color: '#0c4a6e', fontWeight: 600, marginBottom: 3 }}>
            Composition doesn't map to a CSS layout model
          </div>
          <div style={{ fontSize: 11, color: '#075985', lineHeight: 1.5 }}>
            No consistent row or column alignment detected. Neither grid nor flex can reproduce this arrangement without absolute positioning. Try aligning items to shared rows or columns to get a clean layout output.
          </div>
        </div>
      )}

      {canonicalization?.weakSparse && (
        <div style={{ padding: '10px 16px', background: canonicalization.applied ? '#ecfdf5' : '#f8fafc', borderBottom: '1px solid #d1fae5' }}>
          <div style={{ fontSize: 12, color: canonicalization.applied ? '#166534' : '#334155', fontWeight: 600, marginBottom: 3 }}>
            {gridCandidate?.type === 'grid' && primary.type === 'grid'
              ? (
                canonicalization.applied
                  ? `Weak sparse shape canonicalized as ${canonicalization.templateFamily}`
                  : 'Weak sparse shape kept literal'
              )
              : (
                canonicalization.applied
                  ? `Alternate grid canonicalizes as ${canonicalization.templateFamily}`
                  : 'Alternate grid keeps the literal sparse placement'
              )}
          </div>
          <div style={{ fontSize: 11, color: canonicalization.applied ? '#166534' : '#475569', lineHeight: 1.5 }}>
            {canonicalization.reasons[0] ?? 'The solver compared literal occupancy with canonical templates.'}
          </div>
        </div>
      )}

      {/* Warnings */}
      {warnings.length > 0 && (
        <div style={{ padding: '8px 16px', background: '#fff7ed', borderBottom: '1px solid #fed7aa' }}>
          {warnings.map((w, i) => (
            <div key={i} style={{ fontSize: 12, color: '#9a3412', marginBottom: i < warnings.length - 1 ? 4 : 0 }}>
              ⚠ {w}
            </div>
          ))}
        </div>
      )}

      {/* Tab bar */}
      <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0' }}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              flex: 1,
              padding: '8px 4px',
              background: activeTab === tab.id ? '#f8fafc' : '#fff',
              border: 'none',
              borderBottom: activeTab === tab.id ? '2px solid #2563eb' : '2px solid transparent',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: activeTab === tab.id ? 600 : 400,
              color: activeTab === tab.id ? '#2563eb' : '#64748b',
              whiteSpace: 'nowrap',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: activeTab === 'preview' && fittedZoom ? 'hidden' : 'auto' }}>
        {activeTab === 'preview' && (
          <div style={{ padding: 16, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10, flexShrink: 0 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#64748b', cursor: 'pointer', userSelect: 'none' }}>
                <input
                  type="checkbox"
                  checked={fittedZoom}
                  onChange={(e) => setFittedZoom(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                Fit to panel
              </label>
            </div>
            {/* Preview viewport — flex:1 so it fills remaining height */}
            <div ref={previewAreaRef} style={{ flex: 1, position: 'relative', minHeight: 0, overflow: fittedZoom ? 'hidden' : 'auto' }}>
              {fittedZoom && items.length > 0 && previewAreaSize.width > 0 && previewAreaSize.height > 0 ? (() => {
                if (primary.layout.type === 'grid') {
                  const gl = primary.layout as GridLayout
                  const naturalW = gl.columns.reduce((s, c) => s + (c.unit === 'fr' ? 100 * c.size : c.size), 0)
                    + gl.gapX * Math.max(0, gl.columns.length - 1)
                  const naturalH = gl.rows.reduce((s, r) => s + (r.unit === 'fr' ? 80 * r.size : r.size), 0)
                    + gl.gapY * Math.max(0, gl.rows.length - 1)
                  const scale = Math.min(
                    1,
                    previewAreaSize.width / Math.max(naturalW, 1),
                    previewAreaSize.height / Math.max(naturalH, 1),
                  )
                  return (
                    <div style={{ position: 'absolute', top: 0, left: 0, width: naturalW, transformOrigin: 'top left', transform: `scale(${scale})` }}>
                      <LivePreview candidate={primary} items={items} />
                    </div>
                  )
                }

                const naturalW = Math.max(previewContentSize.width || previewAreaSize.width, 1)
                const naturalH = Math.max(previewContentSize.height, 1)
                const scale = Math.min(1, previewAreaSize.width / naturalW, previewAreaSize.height / naturalH)

                return (
                  <div
                    ref={previewContentRef}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      // Keep fitted flex previews under the same width constraint as normal preview
                      // so flex-wrap chooses the same line breaks before scaling.
                      width: '100%',
                      transformOrigin: 'top left',
                      transform: `scale(${scale})`,
                    }}
                  >
                    <LivePreview candidate={primary} items={items} />
                  </div>
                )
              })() : (
                <LivePreview candidate={primary} items={items} />
              )}
            </div>
          </div>
        )}

        {activeTab === 'css' && (
          <Highlight theme={themes.nightOwl} code={primary.css} language="css">
            {({ className, style, tokens, getLineProps, getTokenProps }) => (
              <pre
                className={className}
                style={{ ...style, margin: 0, padding: 16, fontSize: 12, lineHeight: 1.6, fontFamily: "'JetBrains Mono', 'Fira Code', monospace", minHeight: '100%' }}
              >
                {tokens.map((line, i) => (
                  <div key={i} {...getLineProps({ line })}>
                    {line.map((token, key) => <span key={key} {...getTokenProps({ token })} />)}
                  </div>
                ))}
              </pre>
            )}
          </Highlight>
        )}

        {activeTab === 'responsive' && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            {/* Breakpoint list */}
            {breakpoints.length > 0 ? (
              <>
                <div style={{ padding: '8px 12px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {[...breakpoints]
                    .sort((a, b) => a.width - b.width || a.orientation.localeCompare(b.orientation))
                    .map((bp) => (
                    <span
                      key={`${bp.width}-${bp.orientation}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '2px 8px',
                        borderRadius: 12,
                        background: bp.capturedManually ? '#ede9fe' : '#eff6ff',
                        color: bp.capturedManually ? '#7c3aed' : '#1d4ed8',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      {bp.width}px
                      <span style={{ fontSize: 10, opacity: 0.7 }}>{bp.orientation[0].toUpperCase()}</span>
                    </span>
                  ))}
                  <button onClick={clearBreakpoints} style={{ marginLeft: 'auto', fontSize: 11, color: '#94a3b8', background: 'none', border: 'none', cursor: 'pointer' }}>
                    Clear all
                  </button>
                </div>
                <Highlight theme={themes.nightOwl} code={responsiveCSS} language="css">
                  {({ className, style, tokens, getLineProps, getTokenProps }) => (
                    <pre
                      className={className}
                      style={{ ...style, flex: 1, margin: 0, padding: 16, fontSize: 11, lineHeight: 1.6, fontFamily: "'JetBrains Mono', 'Fira Code', monospace" }}
                    >
                      {tokens.map((line, i) => (
                        <div key={i} {...getLineProps({ line })}>
                          {line.map((token, key) => <span key={key} {...getTokenProps({ token })} />)}
                        </div>
                      ))}
                    </pre>
                  )}
                </Highlight>
              </>
            ) : (
              <div style={{ padding: 24, color: '#94a3b8', fontSize: 13 }}>
                Resize the canvas to capture breakpoints. A snapshot is recorded automatically when layout structure or orientation changes.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer actions */}
      <div style={{ padding: '8px 16px', borderTop: '1px solid #e2e8f0', display: 'flex', gap: 8 }}>
        <button
          onClick={() => {
            const text = activeTab === 'responsive' ? responsiveCSS : primary.css
            navigator.clipboard?.writeText(text)
          }}
          style={footerBtn}
        >
          Copy {activeTab === 'responsive' ? 'Responsive' : ''} CSS
        </button>
        <button onClick={() => { onCaptureBreakpoint(); setActiveTab('responsive') }} style={footerBtn}>
          + Capture breakpoint
        </button>
      </div>

      {showAmbiguity && (
        <AmbiguityPopover result={result} onClose={() => setShowAmbiguity(false)} />
      )}
    </div>
  )
}

const panelStyle: React.CSSProperties = {
  width: 360,
  minWidth: 320,
  display: 'flex',
  flexDirection: 'column',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  background: '#fff',
  overflow: 'hidden',
  height: '100%',
}

const footerBtn: React.CSSProperties = {
  padding: '6px 12px',
  background: '#f1f5f9',
  border: '1px solid #e2e8f0',
  borderRadius: 6,
  cursor: 'pointer',
  fontSize: 11,
  color: '#475569',
}
