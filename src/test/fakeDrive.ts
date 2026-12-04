// Drive simulé : une petite arborescence avec des fichiers autorisés et des fichiers à protéger.
const FOLDER = 'application/vnd.google-apps.folder'

export const PHOTOS_ROOT = 'racine-photos'
export const VIDEOS_ROOT = 'racine-videos'

type FakeFile = {
  mimeType?: string
  parents?: string[]
  trashed?: boolean
  size?: string
  thumbnailLink?: string
}

export const DRIVE_TREE: Record<string, FakeFile> = {
  'mon-drive': { mimeType: FOLDER },
  [PHOTOS_ROOT]: { mimeType: FOLDER, parents: ['mon-drive'] },
  [VIDEOS_ROOT]: { mimeType: FOLDER, parents: ['mon-drive'] },

  'photos-lot-01': { mimeType: FOLDER, parents: [PHOTOS_ROOT] },
  'photo-du-site': { mimeType: 'image/jpeg', parents: ['photos-lot-01'], thumbnailLink: 'https://thumb.example/photo-du-site' },
  'photo-du-site-2': { mimeType: 'image/png', parents: ['photos-lot-01'] },
  'photo-corbeille': { mimeType: 'image/jpeg', parents: ['photos-lot-01'], trashed: true },
  'photo-a-la-racine': { mimeType: 'image/jpeg', parents: [PHOTOS_ROOT] },
  'photos-sous-sous-dossier': { mimeType: FOLDER, parents: ['photos-lot-01'] },
  'photo-trop-profonde': { mimeType: 'image/jpeg', parents: ['photos-sous-sous-dossier'] },
  'photos-lot-jete': { mimeType: FOLDER, parents: [PHOTOS_ROOT], trashed: true },
  'photo-dossier-jete': { mimeType: 'image/jpeg', parents: ['photos-lot-jete'] },

  'videos-lot-01': { mimeType: FOLDER, parents: [VIDEOS_ROOT] },
  'video-du-site': { mimeType: 'video/quicktime', parents: ['videos-lot-01'], size: '2048' },
  'video-sans-type': { parents: ['videos-lot-01'] },

  'dossier-candidats': { mimeType: FOLDER, parents: ['mon-drive'] },
  'dossier-un-candidat': { mimeType: FOLDER, parents: ['dossier-candidats'] },
  'piece-identite': { mimeType: 'application/pdf', parents: ['dossier-un-candidat'], thumbnailLink: 'https://thumb.example/piece' },
  'bail-signe': { mimeType: 'application/pdf', parents: ['mon-drive'] },
  'partage-sans-parent': { mimeType: 'application/pdf' },
  'parent-invisible': { mimeType: 'application/pdf', parents: ['dossier-d-un-tiers'] },
}

export function driveError(status: number, message: string): Error {
  return Object.assign(new Error(message), { status })
}

export async function fakeFilesGet({ fileId }: { fileId: string }) {
  const file = DRIVE_TREE[fileId]
  if (!file) throw driveError(404, `File not found: ${fileId}`)
  return { data: { id: fileId, ...file } }
}
