/** Somewhere to tell a taxi or a map app. `name` is what to search for. */
export type Place = {
  name: string
  address?: string
}

/**
 * How firmly a time holds.
 * - `fixed`: a departure or a booked slot. Miss it and the booking is lost.
 * - `planned`: when we mean to do it. Slipping costs something later in the day.
 */
export type Tier = 'fixed' | 'planned'

/** A point on the day with a clock time. */
export type Stop = {
  kind: 'stop'
  id: string
  tier: Tier
  /** Local wall-clock time, `HH:MM`. */
  time: string
  /** The end of a booked slot, when the booking is a window and not an instant. */
  until?: string
  title: string
  /** What must already be true by `time`, e.g. "be at the pier by 09:00". Shown as prominently as the time. */
  lead?: string
  /** One line that is always visible. */
  summary?: string
  /** The easy mistake at this stop. Always visible. */
  warning?: string
  /** Always visible on a fixed stop; behind a tap on a planned one. */
  notes?: string[]
  place?: Place
  phone?: Phone
  /** Later departures that also work, for a stop that can be missed. */
  alternatives?: string[]
}

export type Phone = {
  label: string
  /** Digits only, as dialled. */
  number: string
}

/** Something to do inside a free stretch. It has a rough length, never a clock time. */
export type FreeItem = {
  id: string
  title: string
  minutes?: number
  /** One line that is always visible. */
  summary?: string
  /** Behind a tap. */
  notes?: string[]
  place?: Place
  /** `keep`: worth queueing for. `skip`: the first thing to drop when short of time. */
  mark?: 'keep' | 'skip'
}

/** A stretch between two stops whose contents can be reordered, shortened or dropped. */
export type FreeBlock = {
  kind: 'free'
  id: string
  /** Local wall-clock times, `HH:MM`. */
  start: string
  end: string
  title: string
  summary?: string
  items: FreeItem[]
}

export type Entry = Stop | FreeBlock

export type Weather = {
  sky: 'sun' | 'showers'
  low: number
  high: number
  text: string
}

export type Day = {
  /** `YYYY-MM-DD` in the trip's time zone. */
  date: string
  title: string
  weather: Weather
  /** Walking for the day, as a phrase. */
  walk: string
  entries: Entry[]
  map?: DayMap
}

/** `[longitude, latitude]` in WGS-84, as OpenStreetMap gives it. Never mix in GCJ-02 from a Chinese map app. */
export type LonLat = [number, number]

export type MapPoint = {
  id: string
  /** The stop, free block or free item this point stands for; tapping the point leads there. */
  entry?: string
  /** Short enough to sit beside a marker: at most about six characters. */
  label: string
  at: LonLat
  /**
   * `eat` and `see` are things to do; `hotel`, `airport`, `pier` and `gate` are where a move starts or ends.
   * `area` appears only in the whole view and stands for the close-up: tapping it zooms in.
   */
  kind: 'eat' | 'see' | 'hotel' | 'airport' | 'pier' | 'gate' | 'area'
  /** A time that cannot move and happens here, e.g. "09:45 开船". Drawn in the ticket colour. */
  fixed?: string
  /** Which side of the marker the label sits on; `nudge` then shifts it by screen pixels. */
  labelAt?: 'right' | 'left' | 'above' | 'below'
  nudge?: [number, number]
  /** Shifts the flag that carries `fixed`, in screen pixels. */
  flagNudge?: [number, number]
}

export type MapLeg = {
  from: string
  to: string
  mode: 'taxi' | 'ferry' | 'walk' | 'lift'
  /** How long the move takes, e.g. "约 40 分". Only moves long enough to plan around carry one. */
  label?: string
  /** Sideways bow of the line as a fraction of its length; the sign picks the side. Keeps legs that share an end apart. */
  bend?: number
  /** Shifts the label off the line, in screen pixels: a short leg has no room for it. */
  labelNudge?: [number, number]
}

export type MapView = {
  /** West, south, east, north. */
  bounds: [number, number, number, number]
  points: MapPoint[]
  /** In the order travelled. */
  legs: MapLeg[]
}

/** A day on the map at two distances. */
export type DayMap = {
  /** Everything the day touches, with the long moves between its parts. */
  whole: MapView
  /** The part of the day where the stops crowd together, drawn large. `area` is the id of the `area` point that stands for it in the whole view. */
  close?: MapView & { area: string }
}

/** What the map is drawn on. Generated from OpenStreetMap; see `scripts/trip-geometry.mjs`. */
export type MapGeometry = {
  /** Closed rings of land. */
  land: LonLat[][]
  /** Lakes and reservoirs inside the land. */
  water: LonLat[][]
  /** Outlines of parks worth showing in a close-up. */
  parks: LonLat[][]
  /** Streets that help someone find their place in a close-up. */
  roads: { name?: string; line: LonLat[] }[]
  /** Aerial lifts. */
  lifts: LonLat[][]
}

export type Booking = {
  id: string
  label: string
  title: string
  lines: string[]
  place?: Place
}

export type Reminder = {
  id: string
  text: string
  phone?: Phone
}

export type Trip = {
  id: string
  city: string
  /** One line under the city: length and party. */
  summary: string
  /** IANA zone the times are written in. */
  timeZone: string
  /** China administrative code, which scopes map searches to the city. */
  adcode: string
  /** Which header illustration to draw. */
  motif: 'sea'
  /** `YYYY-MM-DD`: the day the forecast was read. */
  weatherAsOf: string
  days: Day[]
  geometry?: MapGeometry
  bookings: Booking[]
  /** Tickets to buy on the spot. */
  onSite: Reminder[]
  /** To settle before leaving home. */
  confirm: Reminder[]
  packing: Reminder[]
}
