/** Instructions page with inline CSS animations for each feature. */

const DEMO_BOX_STYLE = {
  position: 'relative',
  width: '100%',
  aspectRatio: '16/9',
  maxWidth: 640,
  borderRadius: 12,
  overflow: 'hidden',
  background: 'rgba(0,0,0,0.5)',
  border: '1px solid rgba(255,255,255,0.12)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}

/** Select: cylinder unselected → click → selected with glow and gizmo arrows. */
function SelectAnimation() {
  return (
    <div style={DEMO_BOX_STYLE}>
      <div
        style={{
          position: 'relative',
          width: 120,
          height: 120,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Unselected cylinder (pill shape) */}
        <div
          className="demo-cylinder demo-cylinder-unselected"
          style={{
            width: 36,
            height: 56,
            borderRadius: 18,
            background: 'linear-gradient(135deg, #4a5568 0%, #2d3748 100%)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
            animation: 'select-cylinder-pulse 2.5s ease-in-out infinite',
          }}
        />
        {/* Selected state: glow + arrows (appear after "select") */}
        <div
          className="demo-selected-gizmo"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            animation: 'select-show-gizmo 2.5s ease-in-out infinite',
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: 48,
              height: 72,
              borderRadius: 24,
              boxShadow: '0 0 0 3px rgba(59, 130, 246, 0.9), 0 0 24px rgba(59, 130, 246, 0.5)',
              animation: 'select-glow 2.5s ease-in-out infinite',
            }}
          />
          {/* X arrow (red) */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              width: 0,
              height: 0,
              borderTop: '8px solid transparent',
              borderBottom: '8px solid transparent',
              borderLeft: '24px solid #ef4444',
              marginLeft: 28,
              animation: 'select-arrow 2.5s ease-in-out infinite',
            }}
          />
          {/* Y arrow (green) */}
          <div
            style={{
              position: 'absolute',
              top: '50%',
              width: 0,
              height: 0,
              borderLeft: '8px solid transparent',
              borderRight: '8px solid transparent',
              borderBottom: '24px solid #22c55e',
              marginTop: -36,
              animation: 'select-arrow 2.5s ease-in-out infinite',
              animationDelay: '0.1s',
            }}
          />
        </div>
      </div>
    </div>
  )
}

/** Translate: node with axis arrows; node moves along X (red) axis. */
function TranslateAnimation() {
  return (
    <div style={DEMO_BOX_STYLE}>
      <div
        style={{
          position: 'relative',
          width: 200,
          height: 100,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 40,
            display: 'flex',
            alignItems: 'center',
            animation: 'translate-move 2.2s ease-in-out infinite',
          }}
        >
          {/* Cylinder */}
          <div
            style={{
              width: 28,
              height: 44,
              borderRadius: 14,
              background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
              boxShadow: '0 0 0 2px rgba(255,255,255,0.3), 0 4px 12px rgba(0,0,0,0.3)',
            }}
          />
          {/* Red X arrow (direction of move) */}
          <div
            style={{
              width: 0,
              height: 0,
              marginLeft: 8,
              borderTop: '6px solid transparent',
              borderBottom: '6px solid transparent',
              borderLeft: '20px solid #ef4444',
            }}
          />
        </div>
      </div>
    </div>
  )
}

/** Rotate: node with circular ring; node rotates. */
function RotateAnimation() {
  return (
    <div style={DEMO_BOX_STYLE}>
      <div
        style={{
          position: 'relative',
          width: 140,
          height: 140,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Axis ring */}
        <div
          style={{
            position: 'absolute',
            width: 90,
            height: 90,
            borderRadius: '50%',
            border: '2px solid rgba(34, 197, 94, 0.8)',
            animation: 'rotate-ring 3s linear infinite',
          }}
        />
        {/* Inner cylinder that rotates */}
        <div
          style={{
            width: 32,
            height: 50,
            borderRadius: 16,
            background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
            animation: 'rotate-cylinder 3s ease-in-out infinite',
          }}
        />
      </div>
    </div>
  )
}

/** Place on segment: segment line with endpoints; node moves and snaps to endpoint. */
function PlaceSegmentAnimation() {
  return (
    <div style={DEMO_BOX_STYLE}>
      <div
        style={{
          position: 'relative',
          width: 220,
          height: 100,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Segment line */}
        <div
          style={{
            position: 'absolute',
            width: 160,
            height: 2,
            background: 'rgba(255,255,255,0.25)',
            borderRadius: 1,
          }}
        />
        {/* Endpoint A (left) */}
        <div
          style={{
            position: 'absolute',
            left: 30,
            width: 12,
            height: 12,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.4)',
            border: '2px solid rgba(255,255,255,0.6)',
          }}
        />
        {/* Endpoint B (right) */}
        <div
          style={{
            position: 'absolute',
            right: 30,
            width: 12,
            height: 12,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.4)',
            border: '2px solid rgba(255,255,255,0.6)',
          }}
        />
        {/* Node that moves and snaps */}
        <div
          style={{
            position: 'absolute',
            left: 50,
            top: '50%',
            marginTop: -22,
            animation: 'place-segment-snap 2.8s ease-in-out infinite',
          }}
        >
          <div
            style={{
              width: 28,
              height: 44,
              borderRadius: 14,
              background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
              boxShadow: '0 0 0 2px rgba(59, 130, 246, 0.8), 0 4px 12px rgba(0,0,0,0.3)',
            }}
          />
        </div>
      </div>
    </div>
  )
}

const FEATURES = [
  {
    id: 'select',
    title: 'Select',
    description:
      'Click a node (cylinder) in the scene to select it. The selected node shows translate handles and rotation rings so you can move and rotate it.',
    Animation: SelectAnimation,
  },
  {
    id: 'translate',
    title: 'Translate',
    description:
      'Drag the colored arrows on the translate gizmo to move the selected node along the X (red), Y (green), or Z (blue) axis.',
    Animation: TranslateAnimation,
  },
  {
    id: 'rotate',
    title: 'Rotate',
    description:
      'Use the circular axis rings around the selected node to rotate it. Drag a ring to rotate around that axis.',
    Animation: RotateAnimation,
  },
  {
    id: 'place-segment',
    title: 'Placing on a segment',
    description:
      'When a structure is selected, nodes snap to segment positions. Move a node near a segment endpoint to snap it into place and build the structure.',
    Animation: PlaceSegmentAnimation,
  },
]

export function InstructionsPage() {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflow: 'auto',
        background: 'rgba(0,0,0,0.85)',
        color: 'rgba(255,255,255,0.95)',
        paddingTop: 72,
        paddingLeft: 48,
        paddingRight: 32,
        paddingBottom: 32,
      }}
    >
      <div
        style={{
          width: 'fit-content',
          minHeight: 'calc(100vh - 56px)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-start',
          alignItems: 'center',
        }}
      >
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8, width: '100%' }}>Instructions</h1>
        <p style={{ color: 'rgba(255,255,255,0.7)', marginBottom: 32, width: '100%' }}>
          Learn how to select nodes, translate and rotate them, and place them on structure segments.
        </p>

        {FEATURES.map(({ id, title, description, Animation }) => (
          <section
            key={id}
            style={{
              alignSelf: 'stretch',
              marginBottom: 40,
              maxWidth: 720,
            }}
          >
            <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>{title}</h2>
            <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14, marginBottom: 12, lineHeight: 1.5 }}>
              {description}
            </p>
            <Animation />
          </section>
        ))}
        <footer
          style={{
            alignSelf: 'stretch',
            minHeight: 96,
            borderTop: '1px solid rgba(255,255,255,0.1)',
          }}
        />
      </div>
    </div>
  )
}
