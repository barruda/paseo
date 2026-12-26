// The phone screen that arrived with the current message. Memory only: never written to disk,
// never logged. Every ask replaces it, so a message from anywhere else clears the old picture.
export interface PhonePicture {
  mimeType: "image/jpeg";
  /** The JPEG bytes, base64. */
  data: string;
  /** The open app's name, from Android. */
  app?: string;
}

export class PhoneScreen {
  private picture: PhonePicture | null = null;

  set(picture: PhonePicture | null): void {
    this.picture = picture;
  }

  get(): PhonePicture | null {
    return this.picture;
  }
}

export interface PhoneContext {
  screen: boolean;
  app?: { package: string; label: string };
  control: boolean;
}

/** Any app chooses its own name, so it cannot close the bracket or add a line. */
export const appLabel = (text: string) => text.replace(/[^\p{L}\p{N}.&+'-]+/gu, " ").trim();

/** Prefixes a message from the phone so the model knows what it may look at and use. */
export function phoneText(text: string, { screen, app, control }: PhoneContext): string {
  const facts = ["From Bruno's phone."];
  if (app)
    facts.push(`Open app, told by Android: ${appLabel(app.label)} (${appLabel(app.package)}).`);
  facts.push(
    screen
      ? "You have not seen its screen, and it changed since the last message: for anything about it, call am_look_at_phone first."
      : "Its screen was not sent.",
  );
  if (control) facts.push("am_phone_read and am_phone_do use its apps.");
  return `[${facts.join(" ")}]\n\n${text}`;
}
