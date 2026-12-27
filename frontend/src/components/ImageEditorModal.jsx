import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlignCenter, AlignLeft, AlignRight, Check, Crop, FlipHorizontal, Palette,
  PenTool, RotateCcw, RotateCw, SlidersHorizontal, Smile, Sparkles, Trash2, Type,
  Undo2, Wand2, X,
} from 'lucide-react'
import { useObjectUrl } from './UI'

const FILTER_PRESETS = [
  { id: 'original', label: 'Original', css: '', tint: '' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.42) contrast(1.12) brightness(1.03)', tint: '' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.26) saturate(1.22) brightness(1.04)', tint: 'rgba(255, 165, 90, 0.08)' },
  { id: 'cool', label: 'Cool', css: 'saturate(1.08) hue-rotate(-14deg) brightness(1.02)', tint: 'rgba(80, 170, 255, 0.1)' },
  { id: 'bw', label: 'B&W', css: 'grayscale(1) contrast(1.12)', tint: '' },
  { id: 'noir', label: 'Noir', css: 'grayscale(1) contrast(1.45) brightness(0.9)', tint: 'rgba(0, 0, 0, 0.12)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(0.45) contrast(0.96) brightness(1.05) saturate(0.85)', tint: 'rgba(195, 150, 95, 0.1)' },
  { id: 'fade', label: 'Fade', css: 'contrast(0.86) brightness(1.08) saturate(0.82)', tint: 'rgba(255, 255, 255, 0.08)' },
  { id: 'drama', label: 'Drama', css: 'contrast(1.28) saturate(1.18) brightness(0.94)', tint: 'rgba(30, 15, 60, 0.12)' },
  { id: 'cyber', label: 'Cyber', css: 'saturate(1.5) contrast(1.18) hue-rotate(24deg)', tint: 'rgba(139, 108, 246, 0.12)' },
]

const STUDIO_FONTS_HREF = 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Oswald:wght@500;600;700&family=Pacifico&family=Playfair+Display:ital,wght@0,600;0,700;1,600&family=Space+Mono:wght@400;700&display=swap'

function ensureStudioFonts() {
  if (typeof document === 'undefined' || document.getElementById('sp-studio-fonts')) return
  const link = document.createElement('link')
  link.id = 'sp-studio-fonts'
  link.rel = 'stylesheet'
  link.href = STUDIO_FONTS_HREF
  document.head.appendChild(link)
}

const FONT_OPTIONS = [
  { id: 'modern', label: 'Modern', family: "'Manrope', sans-serif", weight: 800 },
  { id: 'clean', label: 'Clean', family: "'DM Sans', sans-serif", weight: 600 },
  { id: 'classic', label: 'Classic', family: "'Playfair Display', Georgia, serif", weight: 700 },
  { id: 'hand', label: 'Script', family: "'Caveat', cursive", weight: 700 },
  { id: 'poster', label: 'Poster', family: "'Oswald', sans-serif", weight: 700 },
  { id: 'mono', label: 'Mono', family: "'Space Mono', monospace", weight: 700 },
  { id: 'brush', label: 'Pacific', family: "'Pacifico', cursive", weight: 400 },
]

const TEXT_STYLES = [
  { id: 'plain', label: 'Plain' },
  { id: 'shadow', label: 'Shadow' },
  { id: 'pill', label: 'Solid Pill' },
  { id: 'glass', label: 'Glass' },
  { id: 'neon', label: 'Neon' },
]

const SWATCH_COLORS = [
  '#ffffff', '#0b0a12', '#8b6cf6', '#ec4899', '#ef4444',
  '#f59e0b', '#facc15', '#10b981', '#06b6d4', '#3b82f6',
]

const STICKER_EMOJIS = [
  '🔥', '❤️', '✨', '😂', '🎉', '😍', '💯', '🙌',
  '📸', '🎵', '🌈', '⭐', '📍', '💫', '🚀', '💜',
]

const BG_GRADIENTS = [
  { id: 'pulse', label: 'Pulse', css: 'linear-gradient(145deg, #8b6cf6 0%, #5a3cc4 55%, #2a1868 100%)', from: '#8b6cf6', to: '#2a1868' },
  { id: 'sunset', label: 'Sunset', css: 'linear-gradient(145deg, #ff7e5f 0%, #feb47b 100%)', from: '#ff7e5f', to: '#feb47b' },
  { id: 'ocean', label: 'Ocean', css: 'linear-gradient(145deg, #06b6d4 0%, #2563eb 100%)', from: '#06b6d4', to: '#2563eb' },
  { id: 'aurora', label: 'Aurora', css: 'linear-gradient(145deg, #10b981 0%, #0ea5e9 55%, #6366f1 100%)', from: '#10b981', to: '#6366f1' },
  { id: 'rose', label: 'Rose', css: 'linear-gradient(145deg, #f43f5e 0%, #a855f7 100%)', from: '#f43f5e', to: '#a855f7' },
  { id: 'gold', label: 'Gold', css: 'linear-gradient(145deg, #f59e0b 0%, #d946ef 100%)', from: '#f59e0b', to: '#d946ef' },
  { id: 'noir', label: 'Obsidian', css: 'linear-gradient(145deg, #1f1f29 0%, #000000 100%)', from: '#1f1f29', to: '#000000' },
  { id: 'soft', label: 'Lavender', css: 'linear-gradient(145deg, #ede9fe 0%, #c4b5fd 100%)', from: '#ede9fe', to: '#c4b5fd' },
]

const ASPECT_OPTIONS = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '9:16', label: '9:16 Story', ratio: 9 / 16 },
  { id: '4:5', label: '4:5 Post', ratio: 4 / 5 },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '16:9', label: '16:9 Wide', ratio: 16 / 9 },
]

const DEFAULT_ADJ = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
  blur: 0,
  vignette: 0,
  rotate: 0,
  flipH: false,
}

function buildFilterString(filterId, adj) {
  const preset = FILTER_PRESETS.find((f) => f.id === filterId)
  const parts = []
  if (preset?.css) parts.push(preset.css)
  if (adj.brightness !== 100) parts.push(`brightness(${(adj.brightness / 100).toFixed(2)})`)
  if (adj.contrast !== 100) parts.push(`contrast(${(adj.contrast / 100).toFixed(2)})`)
  if (adj.saturation !== 100) parts.push(`saturate(${(adj.saturation / 100).toFixed(2)})`)
  if (adj.warmth > 0) parts.push(`sepia(${(adj.warmth / 100).toFixed(2)})`)
  if (adj.warmth < 0) parts.push(`hue-rotate(${Math.round(adj.warmth * 0.4)}deg)`)
  if (adj.blur > 0) parts.push(`blur(${adj.blur}px)`)
  return parts.join(' ') || 'none'
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
}

export function ImageEditorModal({
  open,
  file = null,
  mode = 'post', // 'post' | 'story'
  title,
  onClose,
  onDone,
}) {
  const stageRef = useRef(null)
  const imageRef = useRef(null)
  const drawCanvasRef = useRef(null)
  const dragStateRef = useRef(null)
  const drawingStrokeRef = useRef(null)

  const sourceUrl = useObjectUrl(file)
  const [imgSize, setImgSize] = useState({ w: 1080, h: 1350 })
  const [tab, setTab] = useState('filters') // filters | adjust | text | stickers | draw | frame
  const [filterId, setFilterId] = useState('original')
  const [adj, setAdj] = useState(DEFAULT_ADJ)
  const [aspectId, setAspectId] = useState(mode === 'story' ? '9:16' : (file ? 'original' : '4:5'))
  const [fitMode, setFitMode] = useState('cover') // cover | contain
  const [bgId, setBgId] = useState('pulse')

  const [layers, setLayers] = useState([])
  const [selectedId, setSelectedId] = useState(null)

  const [strokes, setStrokes] = useState([])
  const [brushColor, setBrushColor] = useState('#ffffff')
  const [brushSize, setBrushSize] = useState(6)

  const [exporting, setExporting] = useState(false)

  // Reset editor state cleanly and lazy-load decorative fonts when opening.
  useEffect(() => {
    if (!open) return
    ensureStudioFonts()
    setTab(file ? 'filters' : 'text')
    setFilterId('original')
    setAdj(DEFAULT_ADJ)
    setAspectId(mode === 'story' ? '9:16' : (file ? 'original' : '4:5'))
    setFitMode('cover')
    setBgId('pulse')
    setStrokes([])
    setBrushColor('#ffffff')
    setBrushSize(6)
    setExporting(false)
    if (!file) {
      const starter = {
        id: createId('txt'),
        kind: 'text',
        text: mode === 'story' ? 'Your story ✨' : 'Share your moment',
        x: 50,
        y: 50,
        fontId: 'modern',
        size: 40,
        color: '#ffffff',
        style: 'shadow',
        align: 'center',
      }
      setLayers([starter])
      setSelectedId(starter.id)
    } else {
      setLayers([])
      setSelectedId(null)
    }
  }, [open, file, mode])

  useEffect(() => {
    if (!open || !sourceUrl) return
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      imageRef.current = img
      setImgSize({ w: img.naturalWidth || 1080, h: img.naturalHeight || 1080 })
    }
    img.src = sourceUrl
  }, [open, sourceUrl])

  const selectedLayer = useMemo(() => layers.find((l) => l.id === selectedId) || null, [layers, selectedId])
  const filterCss = useMemo(() => buildFilterString(filterId, adj), [filterId, adj])
  const activeFilter = useMemo(() => FILTER_PRESETS.find((f) => f.id === filterId), [filterId])
  const activeBg = useMemo(() => BG_GRADIENTS.find((g) => g.id === bgId) || BG_GRADIENTS[0], [bgId])

  const stageRatio = useMemo(() => {
    const preset = ASPECT_OPTIONS.find((a) => a.id === aspectId)
    if (preset?.ratio) return preset.ratio
    const rotated = Math.abs(adj.rotate) % 180 === 90
    const rawW = rotated ? imgSize.h : imgSize.w
    const rawH = rotated ? imgSize.w : imgSize.h
    return rawW && rawH ? Math.max(0.48, Math.min(2.0, rawW / rawH)) : 4 / 5
  }, [aspectId, adj.rotate, imgSize])

  // Keep drawing overlay canvas crisp and synced with strokes.
  const redrawOverlay = useCallback((liveStroke = null) => {
    const canvas = drawCanvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const targetW = Math.max(1, Math.round(rect.width * dpr))
    const targetH = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const list = liveStroke ? [...strokes, liveStroke] : strokes
    for (const stroke of list) {
      if (!stroke.points.length) continue
      ctx.save()
      ctx.strokeStyle = stroke.color
      ctx.lineWidth = (stroke.size / 420) * canvas.width
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      stroke.points.forEach(([px, py], idx) => {
        const x = (px / 100) * canvas.width
        const y = (py / 100) * canvas.height
        if (idx === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      if (stroke.points.length === 1) {
        const x = (stroke.points[0][0] / 100) * canvas.width
        const y = (stroke.points[0][1] / 100) * canvas.height
        ctx.lineTo(x + 0.1, y + 0.1)
      }
      ctx.stroke()
      ctx.restore()
    }
  }, [strokes])

  useEffect(() => {
    if (!open) return
    redrawOverlay()
  }, [open, strokes, stageRatio, redrawOverlay])

  if (!open) return null

  const updateLayer = (id, patch) => {
    setLayers((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const addTextLayer = () => {
    const next = {
      id: createId('txt'),
      kind: 'text',
      text: 'Tap to edit',
      x: 50,
      y: 44 + ((layers.length % 4) * 6),
      fontId: 'modern',
      size: 36,
      color: '#ffffff',
      style: 'shadow',
      align: 'center',
    }
    setLayers((prev) => [...prev, next])
    setSelectedId(next.id)
    setTab('text')
  }

  const addSticker = (emoji) => {
    const next = {
      id: createId('stk'),
      kind: 'sticker',
      emoji,
      x: 50 + (((layers.length % 3) - 1) * 10),
      y: 50,
      size: 56,
    }
    setLayers((prev) => [...prev, next])
    setSelectedId(next.id)
  }

  const deleteSelected = () => {
    if (!selectedId) return
    setLayers((prev) => prev.filter((l) => l.id !== selectedId))
    setSelectedId(null)
  }

  const resetAll = () => {
    setFilterId('original')
    setAdj(DEFAULT_ADJ)
    setStrokes([])
    setLayers(file ? [] : [{
      id: createId('txt'),
      kind: 'text',
      text: mode === 'story' ? 'Your story ✨' : 'Share your moment',
      x: 50,
      y: 50,
      fontId: 'modern',
      size: 40,
      color: '#ffffff',
      style: 'shadow',
      align: 'center',
    }])
    setSelectedId(null)
  }

  // Drag layers on stage.
  const startLayerDrag = (event, layer) => {
    if (tab === 'draw') return
    event.stopPropagation()
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    setSelectedId(layer.id)
    setTab(layer.kind === 'sticker' ? 'stickers' : 'text')
    dragStateRef.current = {
      id: layer.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: layer.x,
      originY: layer.y,
      w: rect.width,
      h: rect.height,
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const moveLayerDrag = (event) => {
    const d = dragStateRef.current
    if (!d) return
    const dx = ((event.clientX - d.startX) / Math.max(1, d.w)) * 100
    const dy = ((event.clientY - d.startY) / Math.max(1, d.h)) * 100
    const nx = Math.max(6, Math.min(94, d.originX + dx))
    const ny = Math.max(6, Math.min(94, d.originY + dy))
    updateLayer(d.id, { x: nx, y: ny })
  }

  const endLayerDrag = () => {
    dragStateRef.current = null
  }

  // Freehand drawing handlers.
  const pointPercent = (event) => {
    const stage = stageRef.current
    if (!stage) return [50, 50]
    const rect = stage.getBoundingClientRect()
    return [
      Math.max(0, Math.min(100, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100)),
      Math.max(0, Math.min(100, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 100)),
    ]
  }

  const startStroke = (event) => {
    if (tab !== 'draw') return
    event.stopPropagation()
    const pt = pointPercent(event)
    drawingStrokeRef.current = { color: brushColor, size: brushSize, points: [pt] }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    redrawOverlay(drawingStrokeRef.current)
  }

  const moveStroke = (event) => {
    if (tab !== 'draw' || !drawingStrokeRef.current) return
    const pt = pointPercent(event)
    drawingStrokeRef.current = {
      ...drawingStrokeRef.current,
      points: [...drawingStrokeRef.current.points, pt],
    }
    redrawOverlay(drawingStrokeRef.current)
  }

  const endStroke = () => {
    if (!drawingStrokeRef.current) return
    const finished = drawingStrokeRef.current
    drawingStrokeRef.current = null
    setStrokes((prev) => [...prev, finished])
  }

  const exportImage = async () => {
    if (exporting) return
    setExporting(true)
    try {
      if (document.fonts?.ready) {
        await document.fonts.ready.catch(() => {})
      }
      const maxEdge = mode === 'story' ? 1440 : 1280
      let outW; let outH
      if (stageRatio >= 1) {
        outW = maxEdge
        outH = Math.round(maxEdge / stageRatio)
      } else {
        outH = maxEdge
        outW = Math.round(maxEdge * stageRatio)
      }
      const canvas = document.createElement('canvas')
      canvas.width = outW
      canvas.height = outH
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not initialize image canvas.')

      // 1. Background gradient (used for text stories or contain mode letterboxing).
      ctx.save()
      if (!file && filterCss !== 'none') ctx.filter = filterCss
      const grad = ctx.createLinearGradient(0, 0, outW, outH)
      grad.addColorStop(0, activeBg.from)
      grad.addColorStop(1, activeBg.to)
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, outW, outH)
      ctx.restore()

      // 2. Source image with filter, rotate, flip, and crop/fit.
      const img = imageRef.current
      if (file && img && img.naturalWidth > 0) {
        ctx.save()
        ctx.filter = filterCss
        ctx.translate(outW / 2, outH / 2)
        ctx.rotate((adj.rotate * Math.PI) / 180)
        if (adj.flipH) ctx.scale(-1, 1)

        const rotated = Math.abs(adj.rotate) % 180 === 90
        const availW = rotated ? outH : outW
        const availH = rotated ? outW : outH
        const imgAspect = img.naturalWidth / img.naturalHeight
        const boxAspect = availW / availH
        let drawW; let drawH
        if ((fitMode === 'cover' && imgAspect > boxAspect) || (fitMode === 'contain' && imgAspect < boxAspect)) {
          drawH = availH
          drawW = availH * imgAspect
        } else {
          drawW = availW
          drawH = availW / imgAspect
        }
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH)
        ctx.restore()
      }

      // 3. Optional color tint from filter preset.
      if (activeFilter?.tint) {
        ctx.fillStyle = activeFilter.tint
        ctx.fillRect(0, 0, outW, outH)
      }

      // 4. Optional vignette.
      if (adj.vignette > 0) {
        const vig = ctx.createRadialGradient(
          outW / 2, outH / 2, Math.min(outW, outH) * 0.25,
          outW / 2, outH / 2, Math.max(outW, outH) * 0.72,
        )
        vig.addColorStop(0, 'rgba(0,0,0,0)')
        vig.addColorStop(1, `rgba(0,0,0,${(adj.vignette / 100 * 0.78).toFixed(2)})`)
        ctx.fillStyle = vig
        ctx.fillRect(0, 0, outW, outH)
      }

      // 5. Freehand drawing strokes.
      for (const stroke of strokes) {
        if (!stroke.points.length) continue
        ctx.save()
        ctx.strokeStyle = stroke.color
        ctx.lineWidth = (stroke.size / 420) * outW
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        stroke.points.forEach(([px, py], idx) => {
          const x = (px / 100) * outW
          const y = (py / 100) * outH
          if (idx === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        })
        if (stroke.points.length === 1) {
          const x = (stroke.points[0][0] / 100) * outW
          const y = (stroke.points[0][1] / 100) * outH
          ctx.lineTo(x + 0.1, y + 0.1)
        }
        ctx.stroke()
        ctx.restore()
      }

      // 6. Text & Sticker layers scaled proportionally to output canvas.
      const scale = outW / 380
      for (const layer of layers) {
        const cx = (layer.x / 100) * outW
        const cy = (layer.y / 100) * outH
        if (layer.kind === 'sticker') {
          ctx.save()
          ctx.font = `${Math.round(layer.size * scale)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(layer.emoji, cx, cy)
          ctx.restore()
        } else if (layer.kind === 'text' && layer.text.trim()) {
          const fontMeta = FONT_OPTIONS.find((f) => f.id === layer.fontId) || FONT_OPTIONS[0]
          const fontSize = Math.round(layer.size * scale * 0.78)
          const lineHeight = fontSize * 1.24
          const lines = layer.text.split('\n')
          ctx.save()
          ctx.font = `${fontMeta.weight} ${fontSize}px ${fontMeta.family}`
          ctx.textBaseline = 'middle'
          ctx.textAlign = layer.align || 'center'

          const widths = lines.map((line) => ctx.measureText(line).width)
          const maxLineW = Math.max(...widths, fontSize)
          const totalH = lines.length * lineHeight
          const padX = fontSize * 0.52
          const padY = fontSize * 0.28

          let anchorX = cx
          let rectX = cx - maxLineW / 2 - padX
          if (layer.align === 'left') {
            anchorX = cx - maxLineW / 2
            rectX = anchorX - padX
          } else if (layer.align === 'right') {
            anchorX = cx + maxLineW / 2
            rectX = anchorX - maxLineW - padX
          }

          if (layer.style === 'pill' || layer.style === 'glass') {
            ctx.fillStyle = layer.style === 'pill' ? layer.color : 'rgba(15, 14, 22, 0.56)'
            drawRoundedRect(ctx, rectX, cy - totalH / 2 - padY, maxLineW + padX * 2, totalH + padY * 2, fontSize * 0.42)
            ctx.fill()
            ctx.fillStyle = layer.style === 'pill'
              ? (layer.color === '#ffffff' || layer.color === '#facc15' ? '#0b0a12' : '#ffffff')
              : layer.color
          } else {
            if (layer.style === 'shadow') {
              ctx.shadowColor = 'rgba(0, 0, 0, 0.72)'
              ctx.shadowBlur = fontSize * 0.34
              ctx.shadowOffsetY = fontSize * 0.08
            } else if (layer.style === 'neon') {
              ctx.shadowColor = layer.color
              ctx.shadowBlur = fontSize * 0.58
            }
            ctx.fillStyle = layer.color
          }

          lines.forEach((line, idx) => {
            const ly = cy - totalH / 2 + lineHeight * (idx + 0.5)
            ctx.fillText(line, anchorX, ly)
          })
          ctx.restore()
        }
      }

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
      if (!blob) throw new Error('Could not export image.')
      const baseName = file?.name?.replace(/\.[^.]+$/, '') || `socialpulse-${mode}`
      const editedFile = new File([blob], `${baseName}-edited.jpg`, { type: 'image/jpeg' })
      onDone?.(editedFile)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="editor-backdrop" role="dialog" aria-modal="true" aria-label="Image Studio Editor">
      <div className="editor-shell">
        <header className="editor-topbar">
          <button type="button" className="camera-icon-btn" onClick={onClose} aria-label="Cancel editing">
            <X size={20} />
          </button>
          <strong>{title || (mode === 'story' ? 'Story Studio' : 'Photo Studio')}</strong>
          <div className="editor-top-actions">
            <button type="button" className="camera-icon-btn" onClick={resetAll} aria-label="Reset edits" title="Reset edits">
              <RotateCcw size={17} />
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={exportImage} disabled={exporting}>
              {exporting ? <><span className="btn-spinner" /> Saving…</> : <><Check size={15} /> Done</>}
            </button>
          </div>
        </header>

        <div className="editor-stage-wrap" onClick={() => setSelectedId(null)}>
          <div
            ref={stageRef}
            className={`editor-stage${tab === 'draw' ? ' is-drawing' : ''}`}
            style={{ aspectRatio: String(stageRatio) }}
            onPointerDown={startStroke}
            onPointerMove={moveStroke}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
          >
            <div
              className="editor-bg-layer"
              style={{ background: activeBg.css, filter: !file ? filterCss : 'none' }}
            />
            {file && sourceUrl && (
              <img
                src={sourceUrl}
                alt="Editing preview"
                draggable={false}
                className="editor-image"
                style={{
                  filter: filterCss,
                  objectFit: fitMode,
                  transform: `rotate(${adj.rotate}deg) scaleX(${adj.flipH ? -1 : 1})`,
                }}
              />
            )}

            {activeFilter?.tint && (
              <div className="editor-tint" style={{ background: activeFilter.tint }} />
            )}

            {adj.vignette > 0 && (
              <div
                className="editor-vignette"
                style={{ background: `radial-gradient(circle, transparent 38%, rgba(0,0,0,${(adj.vignette / 100) * 0.78}) 100%)` }}
              />
            )}

            <canvas ref={drawCanvasRef} className="editor-draw-canvas" />

            {layers.map((layer) => {
              const isSelected = layer.id === selectedId
              if (layer.kind === 'sticker') {
                return (
                  <button
                    key={layer.id}
                    type="button"
                    className={`editor-layer editor-sticker${isSelected ? ' is-selected' : ''}`}
                    style={{ left: `${layer.x}%`, top: `${layer.y}%`, fontSize: `${layer.size}px` }}
                    onPointerDown={(e) => startLayerDrag(e, layer)}
                    onPointerMove={moveLayerDrag}
                    onPointerUp={endLayerDrag}
                    onClick={(e) => { e.stopPropagation(); setSelectedId(layer.id) }}
                  >
                    {layer.emoji}
                  </button>
                )
              }
              const fontMeta = FONT_OPTIONS.find((f) => f.id === layer.fontId) || FONT_OPTIONS[0]
              const isSolidPill = layer.style === 'pill'
              const isGlassPill = layer.style === 'glass'
              const textColor = isSolidPill
                ? (layer.color === '#ffffff' || layer.color === '#facc15' ? '#0b0a12' : '#ffffff')
                : layer.color
              return (
                <div
                  key={layer.id}
                  role="button"
                  tabIndex={0}
                  className={`editor-layer editor-text${isSelected ? ' is-selected' : ''}`}
                  style={{
                    left: `${layer.x}%`,
                    top: `${layer.y}%`,
                    fontFamily: fontMeta.family,
                    fontWeight: fontMeta.weight,
                    fontSize: `${Math.round(layer.size * 0.78)}px`,
                    color: textColor,
                    textAlign: layer.align || 'center',
                    background: isSolidPill ? layer.color : isGlassPill ? 'rgba(15, 14, 22, 0.56)' : 'transparent',
                    padding: isSolidPill || isGlassPill ? '0.28em 0.52em' : '0.1em 0.2em',
                    borderRadius: isSolidPill || isGlassPill ? '0.42em' : 0,
                    backdropFilter: isGlassPill ? 'blur(8px)' : 'none',
                    textShadow: layer.style === 'shadow'
                      ? '0 3px 14px rgba(0, 0, 0, 0.72)'
                      : layer.style === 'neon'
                        ? `0 0 18px ${layer.color}, 0 0 34px ${layer.color}`
                        : 'none',
                  }}
                  onPointerDown={(e) => startLayerDrag(e, layer)}
                  onPointerMove={moveLayerDrag}
                  onPointerUp={endLayerDrag}
                  onClick={(e) => { e.stopPropagation(); setSelectedId(layer.id); setTab('text') }}
                >
                  {layer.text || 'Tap to edit'}
                </div>
              )
            })}
          </div>
        </div>

        <section className="editor-panel">
          {tab === 'filters' && (
            <div className="editor-strip" role="list" aria-label="Filters">
              {FILTER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`editor-filter-chip${filterId === preset.id ? ' is-active' : ''}`}
                  onClick={() => setFilterId(preset.id)}
                >
                  <span
                    className="editor-filter-thumb"
                    style={{
                      background: file && sourceUrl ? `url(${sourceUrl}) center/cover` : activeBg.css,
                      filter: preset.css || 'none',
                    }}
                  />
                  <small>{preset.label}</small>
                </button>
              ))}
            </div>
          )}

          {tab === 'adjust' && (
            <div className="editor-sliders">
              <div className="editor-quick-row">
                <button type="button" className="editor-mini-btn" onClick={() => setAdj((a) => ({ ...a, rotate: (a.rotate + 90) % 360 }))}>
                  <RotateCw size={14} /> Rotate 90°
                </button>
                <button type="button" className={`editor-mini-btn${adj.flipH ? ' is-active' : ''}`} onClick={() => setAdj((a) => ({ ...a, flipH: !a.flipH }))}>
                  <FlipHorizontal size={14} /> Flip
                </button>
                <button type="button" className="editor-mini-btn" onClick={() => setAdj(DEFAULT_ADJ)}>
                  <RotateCcw size={14} /> Reset
                </button>
              </div>
              <label className="editor-slider-row"><span>Brightness</span><input type="range" min={50} max={150} value={adj.brightness} onChange={(e) => setAdj((a) => ({ ...a, brightness: Number(e.target.value) }))} /><b>{adj.brightness}%</b></label>
              <label className="editor-slider-row"><span>Contrast</span><input type="range" min={50} max={160} value={adj.contrast} onChange={(e) => setAdj((a) => ({ ...a, contrast: Number(e.target.value) }))} /><b>{adj.contrast}%</b></label>
              <label className="editor-slider-row"><span>Saturation</span><input type="range" min={0} max={200} value={adj.saturation} onChange={(e) => setAdj((a) => ({ ...a, saturation: Number(e.target.value) }))} /><b>{adj.saturation}%</b></label>
              <label className="editor-slider-row"><span>Warmth</span><input type="range" min={-50} max={60} value={adj.warmth} onChange={(e) => setAdj((a) => ({ ...a, warmth: Number(e.target.value) }))} /><b>{adj.warmth}</b></label>
              <label className="editor-slider-row"><span>Blur</span><input type="range" min={0} max={10} step={0.5} value={adj.blur} onChange={(e) => setAdj((a) => ({ ...a, blur: Number(e.target.value) }))} /><b>{adj.blur}px</b></label>
              <label className="editor-slider-row"><span>Vignette</span><input type="range" min={0} max={100} value={adj.vignette} onChange={(e) => setAdj((a) => ({ ...a, vignette: Number(e.target.value) }))} /><b>{adj.vignette}%</b></label>
            </div>
          )}

          {tab === 'text' && (
            <div className="editor-text-panel">
              <div className="editor-quick-row">
                <button type="button" className="btn btn-primary btn-sm" onClick={addTextLayer}>
                  <Type size={14} /> Add text
                </button>
                {selectedLayer?.kind === 'text' && (
                  <>
                    <div className="editor-align-group">
                      {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([align, Icon]) => (
                        <button
                          key={align}
                          type="button"
                          className={`editor-mini-btn${selectedLayer.align === align ? ' is-active' : ''}`}
                          onClick={() => updateLayer(selectedLayer.id, { align })}
                          aria-label={`Align ${align}`}
                        >
                          <Icon size={14} />
                        </button>
                      ))}
                    </div>
                    <button type="button" className="editor-mini-btn danger" onClick={deleteSelected} aria-label="Delete text layer">
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>

              {selectedLayer?.kind === 'text' ? (
                <>
                  <textarea
                    className="editor-text-input"
                    rows={2}
                    maxLength={140}
                    value={selectedLayer.text}
                    onChange={(e) => updateLayer(selectedLayer.id, { text: e.target.value })}
                    placeholder="Type your message…"
                  />
                  <div className="editor-pill-row" role="list" aria-label="Font styles">
                    {FONT_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`editor-font-chip${selectedLayer.fontId === f.id ? ' is-active' : ''}`}
                        style={{ fontFamily: f.family, fontWeight: f.weight }}
                        onClick={() => updateLayer(selectedLayer.id, { fontId: f.id })}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="editor-pill-row" role="list" aria-label="Text effects">
                    {TEXT_STYLES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={`editor-mini-btn${selectedLayer.style === s.id ? ' is-active' : ''}`}
                        onClick={() => updateLayer(selectedLayer.id, { style: s.id })}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <div className="editor-swatch-row">
                    {SWATCH_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className={`editor-swatch${selectedLayer.color === hex ? ' is-active' : ''}`}
                        style={{ background: hex }}
                        onClick={() => updateLayer(selectedLayer.id, { color: hex })}
                        aria-label={`Text color ${hex}`}
                      />
                    ))}
                  </div>
                  <label className="editor-slider-row">
                    <span>Size</span>
                    <input type="range" min={18} max={84} value={selectedLayer.size} onChange={(e) => updateLayer(selectedLayer.id, { size: Number(e.target.value) })} />
                    <b>{selectedLayer.size}</b>
                  </label>
                </>
              ) : (
                <p className="editor-hint">Tap <strong>Add text</strong> or tap any text on the canvas to change its font, style, and color. Drag text to reposition.</p>
              )}
            </div>
          )}

          {tab === 'stickers' && (
            <div className="editor-stickers-panel">
              <div className="editor-sticker-grid">
                {STICKER_EMOJIS.map((emoji) => (
                  <button key={emoji} type="button" className="editor-sticker-btn" onClick={() => addSticker(emoji)}>
                    {emoji}
                  </button>
                ))}
              </div>
              {selectedLayer?.kind === 'sticker' && (
                <div className="editor-quick-row">
                  <label className="editor-slider-row" style={{ flex: 1 }}>
                    <span>Size</span>
                    <input type="range" min={26} max={120} value={selectedLayer.size} onChange={(e) => updateLayer(selectedLayer.id, { size: Number(e.target.value) })} />
                    <b>{selectedLayer.size}</b>
                  </label>
                  <button type="button" className="editor-mini-btn danger" onClick={deleteSelected} aria-label="Remove sticker">
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'draw' && (
            <div className="editor-draw-panel">
              <div className="editor-quick-row">
                <span className="editor-hint" style={{ margin: 0 }}>Draw directly on the image</span>
                <button type="button" className="editor-mini-btn" disabled={!strokes.length} onClick={() => setStrokes((prev) => prev.slice(0, -1))}>
                  <Undo2 size={14} /> Undo
                </button>
                <button type="button" className="editor-mini-btn danger" disabled={!strokes.length} onClick={() => setStrokes([])}>
                  <Trash2 size={14} /> Clear
                </button>
              </div>
              <div className="editor-swatch-row">
                {SWATCH_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`editor-swatch${brushColor === hex ? ' is-active' : ''}`}
                    style={{ background: hex }}
                    onClick={() => setBrushColor(hex)}
                    aria-label={`Brush color ${hex}`}
                  />
                ))}
              </div>
              <label className="editor-slider-row">
                <span>Brush</span>
                <input type="range" min={2} max={22} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} />
                <b>{brushSize}px</b>
              </label>
            </div>
          )}

          {tab === 'frame' && (
            <div className="editor-frame-panel">
              <div className="editor-pill-row">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`editor-mini-btn${aspectId === opt.id ? ' is-active' : ''}`}
                    onClick={() => setAspectId(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
                {file && (
                  <button
                    type="button"
                    className="editor-mini-btn"
                    onClick={() => setFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))}
                  >
                    {fitMode === 'cover' ? 'Mode: Fill' : 'Mode: Fit'}
                  </button>
                )}
              </div>
              <div className="editor-swatch-row" aria-label="Background gradients">
                {BG_GRADIENTS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    className={`editor-grad-swatch${bgId === bg.id ? ' is-active' : ''}`}
                    style={{ background: bg.css }}
                    onClick={() => setBgId(bg.id)}
                    title={bg.label}
                    aria-label={`${bg.label} background`}
                  />
                ))}
              </div>
            </div>
          )}

          <nav className="editor-tabs" aria-label="Editor tools">
            {[
              ['filters', 'Filters', Wand2],
              ['adjust', 'Adjust', SlidersHorizontal],
              ['text', 'Text', Type],
              ['stickers', 'Stickers', Smile],
              ['draw', 'Draw', PenTool],
              ['frame', file ? 'Frame' : 'BG', file ? Crop : Palette],
            ].map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                className={`editor-tab${tab === id ? ' is-active' : ''}`}
                onClick={() => setTab(id)}
              >
                <Icon size={17} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </section>

        {!file && (
          <div className="editor-bg-badge" aria-hidden="true">
            <Sparkles size={12} /> Text &amp; Gradient Canvas
          </div>
        )}
      </div>
    </div>
  )
}
