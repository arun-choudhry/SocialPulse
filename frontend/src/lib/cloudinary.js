const CLOUDINARY_UPLOAD_URL = 'https://api.cloudinary.com/v1_1'

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const videoTypes = new Set(['video/mp4', 'video/webm'])
const uploadFolders = new Set(['avatars', 'posts', 'stories'])

const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim()
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET?.trim()

export const cloudinaryConfigured = Boolean(cloudName && uploadPreset)

function validateUpload(file, folder, userId) {
  if (!cloudinaryConfigured) {
    throw new Error('Set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in frontend/.env.local, then restart the app.')
  }
  if (!uploadFolders.has(folder)) throw new Error('That upload location is not allowed.')
  if (typeof userId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(userId)) throw new Error('Sign in again before uploading a file.')
  if (!file || !Number.isFinite(file.size) || file.size <= 0) throw new Error('Choose a non-empty file to upload.')

  const isVideo = videoTypes.has(file.type)
  const allowedType = imageTypes.has(file.type) || (folder !== 'avatars' && isVideo)
  if (!allowedType) {
    throw new Error(folder === 'avatars'
      ? 'Profile photos must be JPG, PNG, WebP, or GIF files.'
      : 'Choose a JPG, PNG, WebP, GIF, MP4, or WebM file.')
  }

  const maxBytes = folder === 'avatars'
    ? 5 * 1024 * 1024
    : isVideo ? 50 * 1024 * 1024 : 10 * 1024 * 1024
  if (file.size > maxBytes) {
    throw new Error(`That file is too large. The limit is ${Math.round(maxBytes / (1024 * 1024))} MB.`)
  }
}

export async function uploadCloudinaryFile(file, folder, userId) {
  validateUpload(file, folder, userId)

  const uploadData = new FormData()
  uploadData.append('file', file)
  uploadData.append('upload_preset', uploadPreset)
  uploadData.append('folder', `socialpulse/${folder}/${userId}`)

  let response
  try {
    response = await fetch(`${CLOUDINARY_UPLOAD_URL}/${encodeURIComponent(cloudName)}/auto/upload`, {
      method: 'POST',
      body: uploadData,
    })
  } catch {
    throw new Error('Could not reach Cloudinary. Check your connection and try again.')
  }

  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(result.error?.message || 'Cloudinary could not upload that file. Check the unsigned upload preset and try again.')
  }

  let secureUrl
  try { secureUrl = new URL(result.secure_url) } catch { secureUrl = null }
  if (!secureUrl || secureUrl.protocol !== 'https:' || secureUrl.hostname !== 'res.cloudinary.com') {
    throw new Error('Cloudinary returned an invalid media URL. Please try again.')
  }
  return secureUrl.href
}
