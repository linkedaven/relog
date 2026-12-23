export type Kind = 'movie' | 'series' | 'anime'
export type Status = 'completed' | 'watching' | 'planned' | 'on_hold' | 'dropped'

export interface Title {
  key: string
  source: string
  kind: Kind
  title: string
  original?: string
  year?: number
  poster?: string
  backdrop?: string
  rating?: number
  genres?: string[]
  episodes?: number
  seasons?: number
  runtime?: number
  synopsis?: string
  tagline?: string
  format?: string
  status?: string
  released?: string
  network?: string
  makers?: string[]
  makersLabel?: string
  cast?: string[]
  castLabel?: string
  franchiseName?: string
  homepage?: string
  sourceUrl?: string
  detailed?: boolean
}

export interface Entry {
  id: string | number
  key: string
  title: Title
  status: Status
  rating: number
  startedOn?: string
  finishedOn?: string
  progress: number
  season: number
  rewatches: number
  favourite: boolean
  tags: string[]
  notes?: string
  franchise?: { id: string; name: string; count: number }
}

export interface User {
  username: string
  display: string
  bio: string
  country: string
  visibility: 'private' | 'friends' | 'public'
  created: string
}

export interface Person {
  username: string
  display: string
}

/** A short form of a title, used in lists on the stats page, profiles and comparisons. */
export interface Mini {
  id?: string | number
  key: string
  kind: Kind
  title: string
  year?: number
  poster?: string
  rating?: number
  rewatches?: number
  hours?: number
}

export interface Config {
  tmdb: boolean
  anilist: boolean
  signup: boolean
}
