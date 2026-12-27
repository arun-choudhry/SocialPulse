import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, RefreshCw, RotateCcw, Send, Sparkles, Type, Wand2, X } from 'lucide-react'
import { useObjectUrl } from './UI'
import { ImageEditorModal } from './ImageEditorModal'

export function CameraCreateModal({ open, onClose, onPostPhoto, onAddStory, onError }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const [facing, setFacing] = useState('environment')
  const [cameraError, setCameraError] = useState('')
  const [capturedFile, setCapturedFile] = useState(null)
  const [caption, setCaption] = useState('')
  const [busyMode, setBusyMode] = useState('') // '' | 'post' | 'story'
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorMode, setEditorMode] = useState('story')
  const [editorBlank, setEditorBlank] = useState(false)
  const previewUrl = useObjectUrl(capturedFile)

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const startCamera = useCallback(async (mode) => {
    stopStream()
    setCameraError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access requires HTTPS or localhost. Choose a photo from your device below.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode } },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})
      }
    } catch (error) {
      setCameraError(
        error?.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or pick a photo from your device.'
          : 'No camera detected. Pick a photo from your device below.',
      )
    }
  }, [stopStream])

  useEffect(() => {
    if (!open) {
      stopStream()
      setCapturedFile(null)
      setCaption('')
      setBusyMode('')
      setCameraError('')
      setEditorOpen(false)
      setEditorBlank(false)
      return undefined
    }
    if (!capturedFile && !editorOpen) startCamera(facing)
    return () => stopStream()
  }, [open, facing, capturedFile, editorOpen, startCamera, stopStream])

  if (!open) return null

  const capturePhoto = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    if (facing === 'user') {
      ctx.translate(canvas.width, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) return
      const file = new File([blob], `socialpulse-${Date.now()}.jpg`, { type: 'image/jpeg' })
      stopStream()
      setCapturedFile(file)
    }, 'image/jpeg', 0.92)
  }

  const pickFile = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      onError?.('Choose an image or short video file.')
      return
    }
    stopStream()
    setCapturedFile(file)
  }

  const handlePublish = async (mode) => {
    if (!capturedFile || busyMode) return
    setBusyMode(mode)
    try {
      const ok = mode === 'story'
        ? await onAddStory(capturedFile, caption)
        : await onPostPhoto(capturedFile, caption)
      if (ok) {
        stopStream()
        onClose()
      }
    } finally {
      setBusyMode('')
    }
  }

  const handleClose = () => {
    stopStream()
    onClose()
  }

  return (
    <div className="camera-modal-backdrop" role="dialog" aria-modal="true" aria-label="Camera and create">
      <div className="camera-modal-sheet">
        <header className="camera-topbar">
          <button type="button" className="camera-icon-btn" onClick={handleClose} aria-label="Close camera">
            <X size={22} />
          </button>
          <strong>{capturedFile ? 'Share moment' : 'Camera'}</strong>
          {!capturedFile ? (
            <button
              type="button"
              className="camera-icon-btn"
              aria-label="Flip camera"
              onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
            >
              <RefreshCw size={20} />
            </button>
          ) : (
            <button type="button" className="camera-icon-btn" aria-label="Retake" onClick={() => setCapturedFile(null)}>
              <RotateCcw size={20} />
            </button>
          )}
        </header>

        <div className="camera-stage">
          {capturedFile ? (
            previewUrl ? (
              capturedFile.type.startsWith('video/') ? (
                <video src={previewUrl} controls autoPlay playsInline className="camera-preview-media" />
              ) : (
                <img src={previewUrl} alt="Captured preview" className="camera-preview-media" />
              )
            ) : null
          ) : cameraError ? (
            <div className="camera-fallback">
              <Camera size={40} />
              <p>{cameraError}</p>
              <label className="btn btn-primary">
                <ImagePlus size={17} /> Choose photo or video
                <input type="file" hidden accept="image/*,video/mp4,video/webm" onChange={pickFile} />
              </label>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`camera-preview-media${facing === 'user' ? ' mirrored' : ''}`}
            />
          )}
        </div>

        <footer className="camera-controls">
          {capturedFile ? (
            <div className="camera-share-panel">
              {!capturedFile.type.startsWith('video/') && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm camera-edit-btn"
                  onClick={() => {
                    setEditorBlank(false)
                    setEditorMode('story')
                    setEditorOpen(true)
                  }}
                >
                  <Wand2 size={15} /> Edit: Filters, Fonts &amp; Stickers
                </button>
              )}
              <input
                className="camera-caption-input"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={500}
                placeholder="Write a caption (optional)…"
              />
              <div className="camera-share-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={Boolean(busyMode)}
                  onClick={() => handlePublish('story')}
                >
                  {busyMode === 'story' ? <span className="btn-spinner" /> : <Sparkles size={16} />}
                  {busyMode === 'story' ? 'Sharing…' : 'Set on story'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={Boolean(busyMode)}
                  onClick={() => handlePublish('post')}
                >
                  {busyMode === 'post' ? <span className="btn-spinner" /> : <Send size={16} />}
                  {busyMode === 'post' ? 'Posting…' : 'Post photo'}
                </button>
              </div>
            </div>
          ) : (
            <div className="camera-shutter-row">
              <label className="camera-gallery-btn" aria-label="Choose from gallery" title="Choose from gallery">
                <ImagePlus size={22} />
                <input type="file" hidden accept="image/*,video/mp4,video/webm" onChange={pickFile} />
              </label>
              <button
                type="button"
                className="camera-shutter-btn"
                aria-label="Capture photo"
                disabled={Boolean(cameraError)}
                onClick={capturePhoto}
              >
                <span />
              </button>
              <button
                type="button"
                className="camera-gallery-btn"
                aria-label="Create text story or post"
                title="Create styled text story or post"
                onClick={() => {
                  stopStream()
                  setEditorBlank(true)
                  setEditorMode('story')
                  setEditorOpen(true)
                }}
              >
                <Type size={20} />
              </button>
            </div>
          )}
        </footer>
      </div>
      <ImageEditorModal
        open={editorOpen}
        file={editorBlank ? null : capturedFile}
        mode={editorMode}
        title={editorBlank ? 'Create with Text & Gradients' : 'Edit Photo'}
        onClose={() => { setEditorOpen(false); setEditorBlank(false) }}
        onDone={(editedFile) => {
          setCapturedFile(editedFile)
          setEditorOpen(false)
          setEditorBlank(false)
        }}
      />
    </div>
  )
}
