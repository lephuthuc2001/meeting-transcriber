import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
  Context,
} from "aws-lambda";

type ApiHandler = (
  event: APIGatewayProxyEvent,
  context: Context,
  callback: () => void
) => Promise<APIGatewayProxyResult> | void;

export const lambdaContext = (remainingMs = 900_000) =>
  ({ getRemainingTimeInMillis: () => remainingMs }) as unknown as Context;

/** Calls an API Gateway handler and parses its JSON body. */
export async function callApi(
  handler: ApiHandler,
  event: {
    httpMethod?: string;
    body?: unknown;
    query?: Record<string, string>;
  }
) {
  const result = (await handler(
    {
      httpMethod: event.httpMethod ?? "POST",
      body: event.body === undefined ? null : JSON.stringify(event.body),
      queryStringParameters: event.query ?? null,
    } as APIGatewayProxyEvent,
    lambdaContext(),
    () => {}
  )) as APIGatewayProxyResult;
  return {
    statusCode: result.statusCode,
    body: result.body ? JSON.parse(result.body) : undefined,
  };
}

/** An S3 GetObject Body as the SDK returns it. */
export const s3Body = (text: string) =>
  ({ transformToString: async () => text }) as never;

export const awsError = (name: string) =>
  Object.assign(new Error(name), { name });
