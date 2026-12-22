import { getDemoApiResponse } from "@/lib/demo-api";
import { upload as uploadToBlob } from "@vercel/blob/client";

export type DocumentStatus =
  | "MISSING"
  | "PENDING_VERIFICATION"
  | "VERIFIED"
  | "REJECTED"
  | "REPLACEMENT_REQUESTED";

export type ApplicationDocumentStatus =
  | "DOCUMENT_REVIEW_PENDING"
  | "DOCUMENTS_VERIFIED"
  | "DOCUMENTS_AWAITING_REPLACEMENT"
  | "DOCUMENTS_INCOMPLETE"
  | "DOCUMENTS_REJECTED";

export type ApplicationWorkflowStage =
  "DOCUMENT_VERIFICATION" | "FIELD_VERIFICATION" | "FINAL_REVIEW" | "COMPLETED";

export type DocumentCategory =
  | "IDENTITY_PROOF"
  | "RATION_CARD"
  | "INCOME_DECLARATION"
  | "RESIDENCE_PROOF"
  | "SUPPORTING_INCOME"
  | "CASTE_CERTIFICATE"
  | "OTHER";

export type VerificationQueueItem = {
  applicationId: string;
  applicantName: string;
  village: string;
  submissionDate: string;
  documentCount: number;
  verifiedCount: number;
  pendingCount: number;
  replacementCount: number;
  missingCount: number;
  status: ApplicationDocumentStatus;
  assignedOfficer: { id: string; name: string } | null;
  workflowStage: ApplicationWorkflowStage;
  lastUpdated: string | null;
};

export type VerificationOfficer = { id: string; name: string; role: string };

export type VerificationQueue = {
  items: VerificationQueueItem[];
  summary: {
    documentsReceived: number;
    pending: number;
    verified: number;
    replacementRequested: number;
    missing: number;
  };
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type DocumentVersion = {
  id: string;
  version: number;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  uploadedAt: string;
  uploadedBy: { id: string; name: string };
  verifiedBy: { id: string; name: string } | null;
  verifiedAt: string | null;
  remarks: string | null;
  rejectionReason: string | null;
  replacementReason: string | null;
};

export type ApplicationDocumentRecord = {
  id: string | null;
  applicationId: string;
  category: DocumentCategory;
  label: string;
  required: boolean;
  status: DocumentStatus;
  requiredReason: string | null;
  requestedAt: string | null;
  versions: DocumentVersion[];
  currentVersion: DocumentVersion | null;
  isVirtual?: boolean;
};

export type ApplicationDocuments = {
  application: {
    id: string;
    applicantName: string;
    village: string;
    submissionDate: string;
    assignedOfficer: { id: string; name: string } | null;
    status: ApplicationDocumentStatus;
    workflowStage: ApplicationWorkflowStage;
  };
  documents: ApplicationDocumentRecord[];
  requirements: {
    category: DocumentCategory;
    label: string;
    required: boolean;
  }[];
};

export type ApplicationQueueItem = {
  id: string;
  applicantName: string;
  village: string;
  submissionDate: string;
  serviceType: string;
  status: ApplicationDocumentStatus;
  decisionStatus: "APPROVED" | "REJECTED" | "RETURNED_FOR_CORRECTION" | null;
  workflowStage: ApplicationWorkflowStage;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  assignedOfficer: { id: string; name: string; role: string } | null;
};

export type ApplicationList = {
  items: ApplicationQueueItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type VerifyDocumentResult = {
  document: string;
  version: {
    id: string;
    status: DocumentStatus;
    verifiedAt: string | null;
    remarks: string | null;
  };
  application: {
    id: string;
    status: ApplicationDocumentStatus;
    workflowStage: ApplicationWorkflowStage;
  };
};

export type DocumentActivity = {
  id: string;
  applicationId: string;
  documentId: string | null;
  action: string;
  previousStatus: DocumentStatus | null;
  newStatus: DocumentStatus | null;
  officerId: string;
  timestamp: string;
  remarks: string | null;
  officer: { id: string; name: string; role: string };
  document: {
    id: string;
    category: DocumentCategory;
    label: string;
  } | null;
};

export class DocumentApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "DocumentApiError";
  }
}

const requestTimeoutMs = 15_000;
const uploadTimeoutMs = 60_000;

function getOfficerAuthHeaders(initial?: HeadersInit): Headers {
  const headers = new Headers(initial);
  if (isDocumentDemoAuthEnabled()) {
    headers.set("X-Janaseva-Demo-Auth", "enabled");
  }
  return headers;
}

export function isDocumentDemoAuthEnabled() {
  return (
    isDemoModeEnabled() ||
    (process.env.NODE_ENV !== "production" &&
      process.env.NEXT_PUBLIC_DOCUMENT_VERIFICATION_DEMO_AUTH !== "false")
  );
}

export function isDemoModeEnabled() {
  return process.env.NEXT_PUBLIC_DEMO_MODE !== "false";
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  responseType: "json" | "blob" = "json",
  timeoutMs = requestTimeoutMs,
): Promise<T> {
  let response: Response;
  const headers = getOfficerAuthHeaders(init.headers);
  if (!(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers,
      credentials: "same-origin",
      signal: controller.signal,
    });

    if (!response.ok) {
      let message = "";
      let code: string | undefined;
      let retryAfterSeconds: number | undefined;
      try {
        const body: unknown = await response.json();
        if (typeof body === "object" && body !== null) {
          if ("message" in body && typeof body.message === "string") {
            message = body.message;
          }
          if ("code" in body && typeof body.code === "string") {
            code = body.code;
          }
          if (
            "retryAfterSeconds" in body &&
            typeof body.retryAfterSeconds === "number" &&
            Number.isFinite(body.retryAfterSeconds)
          ) {
            retryAfterSeconds = Math.max(
              0,
              Math.min(86_400, Math.floor(body.retryAfterSeconds)),
            );
          }
        }
      } catch {
        message = "";
      }
      throw new DocumentApiError(
        message || "request",
        response.status,
        code,
        retryAfterSeconds,
      );
    }
    if (response.status === 204) return undefined as T;
    if (responseType === "blob") return (await response.blob()) as T;
    try {
      return (await response.json()) as T;
    } catch {
      if (controller.signal.aborted) {
        throw new DocumentApiError("timeout", 408);
      }
      throw new DocumentApiError("invalidResponse", 502);
    }
  } catch (cause) {
    if (cause instanceof DocumentApiError) {
      const readOnlyRequest = (init.method ?? "GET").toUpperCase() === "GET";
      if (
        isDemoModeEnabled() &&
        readOnlyRequest &&
        (cause.status === 0 || cause.status === 401 || cause.status >= 500)
      ) {
        if (responseType === "blob") {
          return new Blob(["Janaseva AI offline demonstration export."]) as T;
        }
        const demoResponse = getDemoApiResponse(path, init);
        if (demoResponse !== null) return demoResponse as T;
      }
      throw cause;
    }
    if (
      isDemoModeEnabled() &&
      (init.method ?? "GET").toUpperCase() === "GET" &&
      !controller.signal.aborted
    ) {
      const demoResponse = getDemoApiResponse(path, init);
      if (demoResponse !== null) return demoResponse as T;
    }
    if (controller.signal.aborted) {
      throw new DocumentApiError("timeout", 408);
    }
    throw new DocumentApiError("Could not reach the document API.", 0);
  } finally {
    clearTimeout(timeout);
  }
}

export function requestOfficerApi<T>(
  path: string,
  init: RequestInit = {},
  responseType: "json" | "blob" = "json",
  timeoutMs = requestTimeoutMs,
) {
  return request<T>(path, init, responseType, timeoutMs);
}

export function getVerificationQueue(parameters: URLSearchParams) {
  return request<unknown>(
    `/document-verification?${parameters.toString()}`,
  ).then((value) => {
    if (
      typeof value !== "object" ||
      value === null ||
      !("items" in value) ||
      !Array.isArray(value.items) ||
      !("summary" in value) ||
      typeof value.summary !== "object" ||
      value.summary === null ||
      !("page" in value) ||
      typeof value.page !== "number" ||
      !("pageSize" in value) ||
      typeof value.pageSize !== "number" ||
      !("total" in value) ||
      typeof value.total !== "number" ||
      !("totalPages" in value) ||
      typeof value.totalPages !== "number"
    ) {
      throw new DocumentApiError("invalidResponse", 502);
    }
    return value as VerificationQueue;
  });
}

export function getVerificationOfficers() {
  return request<VerificationOfficer[]>("/document-verification/officers");
}

export function getApplications(parameters: URLSearchParams) {
  return request<unknown>(`/applications?${parameters.toString()}`).then(
    (value) => {
      if (
        typeof value !== "object" ||
        value === null ||
        !("items" in value) ||
        !Array.isArray(value.items) ||
        !("page" in value) ||
        typeof value.page !== "number" ||
        !("pageSize" in value) ||
        typeof value.pageSize !== "number" ||
        !("total" in value) ||
        typeof value.total !== "number" ||
        !("totalPages" in value) ||
        typeof value.totalPages !== "number"
      ) {
        throw new DocumentApiError("invalidResponse", 502);
      }
      return value as ApplicationList;
    },
  );
}

export function getApplicationDocuments(applicationId: string) {
  return request<unknown>(
    `/applications/${encodeURIComponent(applicationId)}/documents`,
  ).then((value) => {
    if (
      typeof value !== "object" ||
      value === null ||
      !("application" in value) ||
      typeof value.application !== "object" ||
      value.application === null ||
      !("documents" in value) ||
      !Array.isArray(value.documents) ||
      !("requirements" in value) ||
      !Array.isArray(value.requirements)
    ) {
      throw new DocumentApiError("invalidResponse", 502);
    }
    return value as ApplicationDocuments;
  });
}

export function getApplicationHistory(applicationId: string) {
  return request<unknown>(
    `/applications/${encodeURIComponent(applicationId)}/document-history`,
  ).then((value) => {
    if (!Array.isArray(value)) {
      throw new DocumentApiError("invalidResponse", 502);
    }
    return value as DocumentActivity[];
  });
}

export function uploadApplicationDocument(
  applicationId: string,
  file: File,
  category: DocumentCategory,
  label: string,
  onProgress: (progress: number) => void,
): Promise<unknown> {
  if (process.env.NEXT_PUBLIC_DOCUMENT_STORAGE_PROVIDER === "vercel_blob") {
    return uploadApplicationDocumentToBlob(
      applicationId,
      file,
      category,
      label,
      onProgress,
    );
  }

  const form = new FormData();
  form.set("file", file);
  form.set("category", category);
  if (label) form.set("label", label);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/api/applications/${encodeURIComponent(applicationId)}/documents`,
    );
    let headers: Headers;
    try {
      headers = getOfficerAuthHeaders();
    } catch (cause) {
      reject(cause);
      return;
    }
    headers.forEach((value, name) => xhr.setRequestHeader(name, value));
    xhr.timeout = uploadTimeoutMs;
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    xhr.addEventListener("load", () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        let message = "request";
        try {
          const body: unknown = JSON.parse(xhr.responseText);
          if (
            typeof body === "object" &&
            body !== null &&
            "message" in body &&
            typeof body.message === "string"
          ) {
            message = body.message;
          }
        } catch {
          message = "request";
        }
        reject(new DocumentApiError(message, xhr.status));
        return;
      }
      try {
        resolve(JSON.parse(xhr.responseText) as unknown);
      } catch {
        reject(new DocumentApiError("response", xhr.status));
      }
    });
    xhr.addEventListener("error", () =>
      reject(new DocumentApiError("Could not reach the document API.", 0)),
    );
    xhr.addEventListener("timeout", () =>
      reject(new DocumentApiError("timeout", 408)),
    );
    xhr.send(form);
  });
}

async function uploadApplicationDocumentToBlob(
  applicationId: string,
  file: File,
  category: DocumentCategory,
  label: string,
  onProgress: (progress: number) => void,
): Promise<unknown> {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !["pdf", "jpg", "jpeg", "png"].includes(extension)) {
    throw new DocumentApiError("The uploaded filename is invalid.", 400);
  }

  const pathname = `documents/${crypto.randomUUID()}.${extension === "jpeg" ? "jpg" : extension}`;
  const applicationPath = encodeURIComponent(applicationId);
  const blob = await uploadToBlob(pathname, file, {
    access: "private",
    handleUploadUrl: `/api/applications/${applicationPath}/documents/upload-token`,
    clientPayload: JSON.stringify({
      applicationId,
      originalFilename: file.name,
      mimeType: file.type,
      category,
      label,
    }),
    headers: Object.fromEntries(getOfficerAuthHeaders()),
    onUploadProgress: ({ percentage }) => onProgress(percentage),
  });

  try {
    return await request(
      `/applications/${applicationPath}/documents/complete`,
      {
        method: "POST",
        body: JSON.stringify({
          pathname: blob.pathname,
          originalFilename: file.name,
          mimeType: file.type,
          category,
          label,
        }),
      },
      "json",
      uploadTimeoutMs,
    );
  } catch (cause) {
    try {
      await request(
        `/applications/${applicationPath}/documents/pending-upload?pathname=${encodeURIComponent(blob.pathname)}`,
        { method: "DELETE" },
      );
    } catch (cleanupError) {
      throw new AggregateError(
        [cause, cleanupError],
        "The upload failed and temporary document cleanup also failed.",
      );
    }
    throw cause;
  }
}

export function verifyDocument(documentId: string, remarks?: string) {
  return request<VerifyDocumentResult>(
    `/documents/${encodeURIComponent(documentId)}/verify`,
    {
      method: "POST",
      body: JSON.stringify({ remarks }),
    },
  );
}

export function rejectDocument(
  documentId: string,
  reason: string,
  remarks?: string,
) {
  return request(`/documents/${encodeURIComponent(documentId)}/reject`, {
    method: "POST",
    body: JSON.stringify({ reason, remarks }),
  });
}

export function requestDocumentReplacement(
  documentId: string,
  reason: string,
  details?: string,
) {
  return request(
    `/documents/${encodeURIComponent(documentId)}/request-replacement`,
    { method: "POST", body: JSON.stringify({ reason, details }) },
  );
}

export function requestMissingDocuments(
  applicationId: string,
  documents: { category: DocumentCategory; label?: string; reason: string }[],
) {
  return request(
    `/applications/${encodeURIComponent(applicationId)}/request-missing-documents`,
    { method: "POST", body: JSON.stringify({ documents }) },
  );
}

export function markDocumentRequired(documentId: string, reason: string) {
  return request(`/documents/${encodeURIComponent(documentId)}/required`, {
    method: "PATCH",
    body: JSON.stringify({ required: true, reason }),
  });
}

export async function fetchDocumentBlob(
  documentId: string,
  versionId?: string,
  download = false,
) {
  const query = new URLSearchParams();
  if (versionId) query.set("version", versionId);
  if (download) query.set("download", "1");
  return requestBlob(
    `/documents/${encodeURIComponent(documentId)}/preview?${query.toString()}`,
  );
}

async function requestBlob(path: string) {
  let response: Response;
  const headers = getOfficerAuthHeaders();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), uploadTimeoutMs);
  try {
    response = await fetch(`/api${path}`, {
      headers,
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!response.ok) {
      let message = "";
      try {
        const body: unknown = await response.json();
        if (
          typeof body === "object" &&
          body !== null &&
          "message" in body &&
          typeof body.message === "string"
        ) {
          message = body.message;
        }
      } catch {
        message = "";
      }
      throw new DocumentApiError(message || "request", response.status);
    }
    return await response.blob();
  } catch (cause) {
    if (cause instanceof DocumentApiError) throw cause;
    if (controller.signal.aborted) {
      throw new DocumentApiError("timeout", 408);
    }
    throw new DocumentApiError("Could not reach the document API.", 0);
  } finally {
    clearTimeout(timeout);
  }
}
