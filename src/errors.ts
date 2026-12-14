/** WazooError is a failed call to a Wazoo API, with its HTTP status and error code. */
export class WazooError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "WazooError";
  }
}
