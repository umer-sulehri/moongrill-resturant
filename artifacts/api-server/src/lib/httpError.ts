/** An expected problem whose message is safe and useful to show to the person. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
