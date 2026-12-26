// The phone's screen that arrived with the current message, and the pictures he took of it. Memory
// only, unless he sends a picture to the Project Manager. Every ask replaces the screen, so a message
// from anywhere else clears the old one; pictures stay a while, for "send that to the PM" said next.
import type { Jpeg } from "../shared/contract";

const PHOTOS_KEPT_MS = 30 * 60_000;

export interface PhonePicture extends Jpeg {
  /** The open app's name, from Android. */
  app?: string;
}

export class PhoneScreen {
  private picture: PhonePicture | null = null;
  private taken: { photos: Jpeg[]; at: number } = { photos: [], at: 0 };
  /** Pictures came with the current message, so they are what it is about. */
  attached = false;

  constructor(private readonly now: () => number = Date.now) {}

  set(picture: PhonePicture | null, photos: Jpeg[] = []): void {
    this.picture = picture;
    this.attached = photos.length > 0;
    if (this.attached) this.taken = { photos, at: this.now() };
  }

  get(): PhonePicture | null {
    return this.picture;
  }

  photos(): Jpeg[] {
    return this.now() - this.taken.at < PHOTOS_KEPT_MS ? this.taken.photos : [];
  }
}

export interface PhoneContext {
  screen: boolean;
  app?: { package: string; label: string };
  control: boolean;
  photos?: number;
}

/** Any app chooses its own name, so it cannot close the bracket or add a line. */
export const appLabel = (text: string) => text.replace(/[^\p{L}\p{N}.&+'-]+/gu, " ").trim();

/** Prefixes a message from the phone so the model knows what it may look at and use. */
export function phoneText(
  text: string,
  { screen, app, control, photos = 0 }: PhoneContext,
): string {
  const facts = ["From Bruno's phone."];
  if (app)
    facts.push(`Open app, told by Android: ${appLabel(app.label)} (${appLabel(app.package)}).`);
  facts.push(
    screen
      ? "You have not seen its screen, and it changed since the last message: for anything about it, call am_look_at_phone first."
      : "Its screen was not sent.",
  );
  if (photos > 0)
    facts.push(
      `He attached ${photos === 1 ? "a picture" : `${photos} pictures`} of the phone's screen to this message: look at it with am_look_at_phone, what "photos", and send it along when he asks the Project Manager for something.`,
    );
  if (control) facts.push("am_phone_read and am_phone_do use its apps.");
  return `[${facts.join(" ")}]\n\n${text}`;
}
