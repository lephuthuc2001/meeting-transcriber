import type { Page, Route } from "@playwright/test";
import { CURRENT_REPORT } from "../../lib/__fixtures__/reports";
import outputs from "../fixtures/amplify_outputs.json";

// An in-memory stand-in for everything the browser talks to: Cognito
// Identity (guest credentials), AppSync (MeetingJob), S3 (audio + reports)
// and the REST API (/transcribe, /status, /process, /cancel, /delete).
// See docs/adr/0001-mocked-backend-for-e2e.md.

export type JobStatus = "UPLOADING" | "TRANSCRIBING" | "PROCESSING" | "COMPLETED" | "FAILED";

export interface FakeJob {
  id: string;
  title: string;
  autoTitle?: boolean;
  status: JobStatus;
  audioKey: string;
  reportKey?: string | null;
  fileName: string;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What GET /status currently returns for a job. */
export interface StatusReply {
  status: string;
  reportReady?: boolean;
  report?: string;
  title?: string;
  errorMessage?: string;
}

export const NEW_JOB_ID = "job-new";
export const REPORT_TEXT = CURRENT_REPORT;

const API = outputs.custom.apiUrl;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,PUT,POST,DELETE,HEAD,OPTIONS",
  "access-control-expose-headers": "ETag, x-amz-request-id, x-amz-version-id",
};

export function makeJob(overrides: Partial<FakeJob> & { id: string }): FakeJob {
  const createdAt = overrides.createdAt ?? "2026-12-01T02:30:00.000Z";
  return {
    title: `Họp chi bộ ${overrides.id}`,
    autoTitle: false,
    status: "COMPLETED",
    audioKey: `audio/${overrides.id}.m4a`,
    reportKey: overrides.status && overrides.status !== "COMPLETED" ? null : `reports/${overrides.id}.txt`,
    fileName: `${overrides.id}.m4a`,
    errorMessage: null,
    updatedAt: createdAt,
    ...overrides,
    createdAt,
  };
}

export class FakeBackend {
  jobs = new Map<string, FakeJob>();
  objects = new Map<string, string>();
  /**
   * What GET /status returns per job. Both the processing card and the
   * history list poll it, so tests move a job along by changing its state
   * rather than scripting replies per call.
   */
  statuses = new Map<string, StatusReply>();
  failUpload = false;
  failTranscribe = false;
  /** Every REST call, for assertions: "POST /cancel", "GET /status?jobId=…" */
  calls: { method: string; path: string; body?: unknown }[] = [];

  constructor(jobs: FakeJob[] = []) {
    for (const job of jobs) {
      this.jobs.set(job.id, job);
      if (job.reportKey) this.objects.set(job.reportKey, REPORT_TEXT);
    }
  }

  setStatus(jobId: string, reply: StatusReply) {
    this.statuses.set(jobId, reply);
    return this;
  }

  async install(page: Page) {
    // Registered first because Playwright tries the newest route first:
    // anything else on AWS means the fake is incomplete, so fail loudly.
    await page.route(/amazonaws\.com/, (r) => {
      console.error(`Unmocked AWS request: ${r.request().method()} ${r.request().url()}`);
      return r.abort();
    });
    await page.route(/cognito-identity\..*amazonaws\.com/, (r) => this.cognito(r));
    await page.route(outputs.data.url, (r) => this.appsync(r));
    await page.route(/e2e-bucket\.s3\..*amazonaws\.com/, (r) => this.s3(r));
    await page.route(`${API}/**`, (r) => this.rest(r));
    return this;
  }

  private json(route: Route, body: unknown, status = 200, contentType = "application/json") {
    return route.fulfill({ status, headers: { ...CORS, "content-type": contentType }, body: JSON.stringify(body) });
  }

  private preflight(route: Route) {
    return route.fulfill({ status: 204, headers: CORS });
  }

  private cognito(route: Route) {
    if (route.request().method() === "OPTIONS") return this.preflight(route);
    const target = route.request().headers()["x-amz-target"] ?? "";
    const identityId = `${outputs.auth.aws_region}:11111111-1111-4111-8111-111111111111`;
    const type = "application/x-amz-json-1.1";
    if (target.endsWith("GetId")) return this.json(route, { IdentityId: identityId }, 200, type);
    return this.json(
      route,
      {
        IdentityId: identityId,
        Credentials: {
          AccessKeyId: "ASIAE2EFAKEKEY000000",
          SecretKey: "e2e-fake-secret",
          SessionToken: "e2e-fake-session",
          Expiration: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      200,
      type
    );
  }

  private appsync(route: Route) {
    if (route.request().method() === "OPTIONS") return this.preflight(route);
    const { query, variables } = route.request().postDataJSON() as {
      query: string;
      variables: { input?: Partial<FakeJob> & { id: string } };
    };
    const item = (job: FakeJob) => ({ __typename: "MeetingJob", ...job });

    if (query.includes("listMeetingJobs")) {
      return this.json(route, {
        data: {
          listMeetingJobs: {
            __typename: "ModelMeetingJobConnection",
            items: Array.from(this.jobs.values()).map(item),
            nextToken: null,
          },
        },
      });
    }
    const input = variables.input!;
    const existing = this.jobs.get(input.id);
    if (query.includes("updateMeetingJob") && existing) {
      const updated = { ...existing, ...input, updatedAt: new Date().toISOString() };
      this.jobs.set(input.id, updated);
      return this.json(route, { data: { updateMeetingJob: item(updated) } });
    }
    if (query.includes("deleteMeetingJob")) {
      this.jobs.delete(input.id);
      return this.json(route, { data: { deleteMeetingJob: existing ? item(existing) : null } });
    }
    return this.json(route, { data: null, errors: [{ message: `Unmocked AppSync op: ${query.slice(0, 80)}` }] });
  }

  private s3(route: Route) {
    const req = route.request();
    if (req.method() === "OPTIONS") return this.preflight(route);
    const key = decodeURIComponent(new URL(req.url()).pathname.slice(1));
    if (req.method() === "PUT") {
      if (this.failUpload) {
        // 403, not 5xx: the SDK retries server errors with backoff
        return route.fulfill({
          status: 403,
          headers: { ...CORS, "content-type": "application/xml" },
          body: "<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>",
        });
      }
      this.objects.set(key, "audio");
      return route.fulfill({ status: 200, headers: { ...CORS, etag: '"e2e-etag"' }, body: "" });
    }
    const body = this.objects.get(key);
    if (body === undefined) {
      return route.fulfill({
        status: 404,
        headers: { ...CORS, "content-type": "application/xml" },
        body: "<Error><Code>NoSuchKey</Code></Error>",
      });
    }
    return route.fulfill({
      status: 200,
      headers: { ...CORS, "content-type": "text/plain; charset=utf-8", etag: '"e2e"' },
      body,
    });
  }

  private rest(route: Route) {
    const req = route.request();
    if (req.method() === "OPTIONS") return this.preflight(route);
    const url = new URL(req.url());
    const path = url.pathname.replace(new URL(API).pathname, "");
    const body = req.postDataJSON() ?? undefined;
    this.calls.push({ method: req.method(), path: path + url.search, body });

    switch (path) {
      case "/transcribe": {
        if (this.failTranscribe) return this.json(route, { error: "boom" }, 500);
        const now = new Date().toISOString();
        this.jobs.set(
          NEW_JOB_ID,
          makeJob({
            id: NEW_JOB_ID,
            title: body.title,
            autoTitle: true,
            status: "TRANSCRIBING",
            audioKey: body.s3Key,
            fileName: body.fileName,
            createdAt: now,
          })
        );
        return this.json(route, { jobId: NEW_JOB_ID, status: "TRANSCRIBING" });
      }
      case "/status": {
        const jobId = url.searchParams.get("jobId")!;
        const reply = this.statuses.get(jobId) ?? { status: "IN_PROGRESS" };
        if (reply.reportReady) this.settle(jobId, "COMPLETED", reply);
        if (reply.status === "FAILED") this.settle(jobId, "FAILED", reply);
        return this.json(route, { jobId, reportReady: false, ...reply });
      }
      case "/process":
        return this.json(route, { jobId: body.jobId, status: "PROCESSING" }, 202);
      case "/cancel":
      case "/delete":
        this.jobs.delete(body.jobId);
        return this.json(route, { ok: true });
      default:
        return this.json(route, { error: "not found" }, 404);
    }
  }

  private settle(jobId: string, status: JobStatus, reply: StatusReply) {
    const job = this.jobs.get(jobId);
    if (!job) return;
    const reportKey = `reports/${jobId}.txt`;
    if (reply.report) this.objects.set(reportKey, reply.report);
    this.jobs.set(jobId, {
      ...job,
      status,
      ...(status === "COMPLETED" && { reportKey }),
      ...(reply.title && job.autoTitle && { title: reply.title }),
      ...(reply.errorMessage && { errorMessage: reply.errorMessage }),
    });
  }
}
