/** An error with a status and a stable code that is safe to send to the client. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** A data provider failed or answered with something unusable. */
export class UpstreamError extends Error {
  constructor(
    readonly source: string,
    message: string,
    readonly upstreamStatus?: number
  ) {
    super(`${source}: ${message}`);
    this.name = "UpstreamError";
  }
}

export const notFound = (message: string) => new ApiError(404, "NOT_FOUND", message);
