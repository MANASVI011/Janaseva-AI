import { afterEach, describe, expect, it, vi } from "vitest";
import { upload } from "@vercel/blob/client";
import { uploadApplicationDocument } from "@/lib/document-verification-api";

vi.mock("@vercel/blob/client", () => ({
  upload: vi.fn(),
}));

describe("private document uploads", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses a private direct upload and then finalizes through the officer API", async () => {
    vi.stubEnv("NEXT_PUBLIC_DOCUMENT_STORAGE_PROVIDER", "vercel_blob");
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubGlobal("crypto", {
      randomUUID: () => "550e8400-e29b-41d4-a716-446655440000",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({ documentId: "synthetic-document" }),
      }),
    );
    vi.mocked(upload).mockResolvedValue({
      pathname: "documents/550e8400-e29b-41d4-a716-446655440000.pdf",
      url: "https://private.blob.vercel-storage.com/document.pdf",
      downloadUrl: "https://private.blob.vercel-storage.com/document.pdf",
      contentType: "application/pdf",
      contentDisposition: "attachment",
      etag: "synthetic-etag",
    });
    const file = new File(["%PDF-synthetic"], "identity.pdf", {
      type: "application/pdf",
    });
    const onProgress = vi.fn();

    await expect(
      uploadApplicationDocument(
        "SYNTHETIC-APP-001",
        file,
        "IDENTITY_PROOF",
        "",
        onProgress,
      ),
    ).resolves.toEqual({ documentId: "synthetic-document" });

    const [pathname, uploadedFile, options] = vi.mocked(upload).mock.calls[0]!;
    expect(pathname).toBe("documents/550e8400-e29b-41d4-a716-446655440000.pdf");
    expect(uploadedFile).toBe(file);
    expect(options).toMatchObject({
      access: "private",
      handleUploadUrl:
        "/api/applications/SYNTHETIC-APP-001/documents/upload-token",
      clientPayload: expect.stringContaining(
        '"applicationId":"SYNTHETIC-APP-001"',
      ),
    });
    expect(new Headers(options.headers).get("X-Janaseva-Demo-Auth")).toBe(
      "enabled",
    );
    expect(fetch).toHaveBeenCalledWith(
      "/api/applications/SYNTHETIC-APP-001/documents/complete",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
