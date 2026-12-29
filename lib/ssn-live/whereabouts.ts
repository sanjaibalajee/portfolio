/** Which of PLACES_TO_BE a room of the interior host is. No three.js and no DOM. */
import { ROOM_ID } from '../ssn-world/common-room-plan'
import { COMMON_ROOM, MY_ROOM } from './protocol'

/** Any room not named here is private, so a new one can't give anybody away by being forgotten. */
const SHARED = new Map<string | null, number>([[null, 0], ['library', 1], [ROOM_ID, COMMON_ROOM]])

export const placeOf = (room: string | null) => SHARED.get(room) ?? MY_ROOM
