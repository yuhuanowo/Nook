import { isCustomScene } from "@/lib/scenes/types";

/*
 * A custom scene is a picture on this device only (its id is longer than a room allows, and nobody else has the
 * bytes). It is never sent to a room, and a room never replaces it: the person keeps their own view.
 */

/** The sceneId to put in a join: nothing for a custom scene (the room keeps its own place). */
export const sceneForJoin = (mine: string): string | undefined => (isCustomScene(mine) ? undefined : mine);

/** Should the host's change of scene be told to the room? */
export const shareScene = (mine: string) => !isCustomScene(mine);

/** Should this person's screen follow the room's place? Not when they are looking at one of their own pictures. */
export const followRoomScene = (room: string, mine: string) => room !== mine && !isCustomScene(mine);
