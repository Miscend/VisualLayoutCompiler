import type { InferenceResult, LayoutCandidate, GridLayout, FlexLayout, JustifyContent } from '../types'
import { useCanvasStore } from '../canvas/useCanvasStore'

type Props = {
  result: InferenceResult
  onClose: () => void
}

const JUSTIFY_OPTIONS: JustifyContent[] = [
  'flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly',
]

function candidateLabel(c: LayoutCandidate): string {
  if (c.layout.type === 'grid') {
    const g = c.layout as GridLayout
    return `Grid ${g.columns.length}×${g.rows.length}`
  }
  const f = c.layout as FlexLayout
  return `Flex ${f.direction}${f.wrap === 'wrap' ? ' wrap' : ''}`
}

export function AmbiguityPopover({ result, onClose }: Props) {
  const { userConstraints, setConstraint, clearConstraints } = useCanvasStore()
  const candidates: LayoutCandidate[] = [result.primary, ...(result.alternate ? [result.alternate] : [])]
  const gridCandidate = candidates.find((candidate) => candidate.type === 'grid')

  const primaryIsFlex = result.primary.layout.type === 'flex'
  const primaryFlex = primaryIsFlex ? (result.primary.layout as FlexLayout) : null
  const activeJustify = userConstraints.justifyContent ?? primaryFlex?.justifyContent
  const canonicalization = gridCandidate?.debug?.canonicalization

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.4)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 12,
          padding: 24,
          width: 520,
          maxWidth: '90vw',
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 16, color: '#1e293b' }}>Layout Candidates</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: '#94a3b8' }}>
            ×
          </button>
        </div>

        {/* Candidate cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
          {candidates.map((c, i) => (
            <div
              key={i}
              style={{
                border: `2px solid ${i === 0 ? '#2563eb' : '#e2e8f0'}`,
                borderRadius: 8,
                padding: 12,
                background: i === 0 ? '#eff6ff' : '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 14, color: '#1e293b' }}>{candidateLabel(c)}</strong>
                  {i === 0 && <span style={{ fontSize: 10, color: '#2563eb', background: '#dbeafe', padding: '1px 6px', borderRadius: 8, fontWeight: 600 }}>PRIMARY</span>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 80, height: 6, background: '#e2e8f0', borderRadius: 3 }}>
                    <div style={{ width: `${Math.round(c.confidence * 100)}%`, height: '100%', background: i === 0 ? '#2563eb' : '#94a3b8', borderRadius: 3 }} />
                  </div>
                  <span style={{ fontSize: 12, color: '#64748b', minWidth: 32 }}>{Math.round(c.confidence * 100)}%</span>
                </div>
              </div>
              <pre style={{ margin: 0, fontSize: 11, fontFamily: 'monospace', color: '#475569', background: '#f1f5f9', padding: 8, borderRadius: 4, overflow: 'auto', maxHeight: 100 }}>
                {c.css}
              </pre>
            </div>
          ))}
        </div>

        {/* Layout type pin */}
        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 16, marginBottom: primaryIsFlex ? 16 : 0 }}>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#64748b' }}>Force layout type:</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => { setConstraint({ forceType: 'grid' }); onClose() }} style={actionBtn('#1e293b', '#fff')}>
              Force Grid
            </button>
            <button onClick={() => { setConstraint({ forceType: 'flex' }); onClose() }} style={actionBtn('#1e293b', '#fff')}>
              Force Flex
            </button>
            <button onClick={() => { clearConstraints(); onClose() }} style={actionBtn('#fff', '#64748b', '#e2e8f0')}>
              Reset all
            </button>
          </div>
        </div>

        {canonicalization?.weakSparse && (
          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 16, marginBottom: 16 }}>
            <p style={{ margin: '0 0 10px', fontSize: 13, color: '#64748b' }}>
              Weak sparse handling{userConstraints.canonicalization === 'literal' ? ' (pinned literal)' : ':'}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                onClick={() => setConstraint({ canonicalization: 'auto' })}
                style={actionBtn(
                  userConstraints.canonicalization !== 'literal' ? '#eff6ff' : '#fff',
                  userConstraints.canonicalization !== 'literal' ? '#1d4ed8' : '#475569',
                  '#bfdbfe',
                )}
              >
                Allow canonical rewrite
              </button>
              <button
                onClick={() => setConstraint({ canonicalization: 'literal' })}
                style={actionBtn(
                  userConstraints.canonicalization === 'literal' ? '#eff6ff' : '#fff',
                  userConstraints.canonicalization === 'literal' ? '#1d4ed8' : '#475569',
                  '#bfdbfe',
                )}
              >
                Keep literal placement
              </button>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 12, color: '#64748b', lineHeight: 1.5 }}>
              {result.primary.type === 'grid'
                ? `Active grid result: ${canonicalization.applied ? canonicalization.templateFamily : 'literal'}.`
                : `Grid alternative: ${canonicalization.applied ? canonicalization.templateFamily : 'literal'}.`}
            </p>
          </div>
        )}

        {/* Flex justify-content pin (only shown when primary is flex) */}
        {primaryIsFlex && (
          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 16 }}>
            <p style={{ margin: '0 0 10px', fontSize: 13, color: '#64748b' }}>
              Pin justify-content{userConstraints.justifyContent ? ' (pinned)' : ':'}
            </p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {JUSTIFY_OPTIONS.map((v) => (
                <button
                  key={v}
                  onClick={() => setConstraint({ justifyContent: v })}
                  style={{
                    padding: '5px 10px',
                    border: `1px solid ${activeJustify === v ? '#2563eb' : '#e2e8f0'}`,
                    borderRadius: 6,
                    background: activeJustify === v ? '#eff6ff' : '#f8fafc',
                    color: activeJustify === v ? '#1d4ed8' : '#475569',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: activeJustify === v ? 600 : 400,
                  }}
                >
                  {v}
                </button>
              ))}
              {userConstraints.justifyContent && (
                <button
                  onClick={() => setConstraint({ justifyContent: undefined })}
                  style={{ padding: '5px 10px', border: '1px solid #e2e8f0', borderRadius: 6, background: '#fff', color: '#94a3b8', cursor: 'pointer', fontSize: 12 }}
                >
                  ↺ Reset
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function actionBtn(bg: string, color: string, border?: string): React.CSSProperties {
  return {
    padding: '6px 14px',
    background: bg,
    color,
    border: border ? `1px solid ${border}` : 'none',
    borderRadius: 6,
    cursor: 'pointer',
    fontSize: 13,
  }
}
